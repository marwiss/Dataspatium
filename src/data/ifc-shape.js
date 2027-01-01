// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How an element's body is made (P-75), read from the model's file in data/ifc-step's worker, which holds the file by its key as the
 * graph does: the items of its Body (an extrusion with its profile, a sweep, a revolution, a boolean with its cuts, a B-rep, a
 * tessellation, a type's shape mapped, a primitive) with their measures in metres and the STEP ids that hold them, and what decides
 * whether the core can change them (data/shape-edit): how many use each record, the type and its layers, the openings, the whole,
 * the plane its moves are given in, a slab's openings (P-696), and for an opening, a door or a window its place in its wall. For a curtain wall, or a part of
 * one, the parts are read the same way (data/curtain-grid). The worker part stands alone and is added to data/ifc-step's source.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcShapeWorker() {
    'use strict';
    var S = self.IfcStepGraph;
    var MOST_PARTS = 4000;
    // The parameterised profiles: the kind, and each size's place among the attributes.
    var PARAM = {
      IFCRECTANGLEPROFILEDEF: ['rectangle', { x: 3, y: 4 }], IFCROUNDEDRECTANGLEPROFILEDEF: ['rounded', { x: 3, y: 4, radius: 5 }],
      IFCRECTANGLEHOLLOWPROFILEDEF: ['rectangle_hollow', { x: 3, y: 4, wall: 5 }], IFCCIRCLEPROFILEDEF: ['circle', { radius: 3 }],
      IFCCIRCLEHOLLOWPROFILEDEF: ['circle_hollow', { radius: 3, wall: 4 }], IFCELLIPSEPROFILEDEF: ['ellipse', { x: 3, y: 4 }],
      IFCISHAPEPROFILEDEF: ['i', { x: 3, y: 4, wall: 5, flange: 6 }], IFCUSHAPEPROFILEDEF: ['u', { y: 3, x: 4, wall: 5, flange: 6 }],
      IFCTSHAPEPROFILEDEF: ['t', { y: 3, x: 4, wall: 5, flange: 6 }], IFCLSHAPEPROFILEDEF: ['l', { y: 3, x: 4, wall: 5 }],
      IFCCSHAPEPROFILEDEF: ['c', { y: 3, x: 4, wall: 5 }], IFCZSHAPEPROFILEDEF: ['z', { y: 3, x: 4, wall: 5, flange: 6 }],
    };
    var PRIMITIVES = { IFCBLOCK: { x: 1, y: 2, height: 3 }, IFCSPHERE: { radius: 1 }, IFCRIGHTCIRCULARCYLINDER: { height: 1, radius: 2 }, IFCRIGHTCIRCULARCONE: { height: 1, radius: 2 }, IFCRECTANGULARPYRAMID: { x: 1, y: 2, height: 3 } };

    function answer(h, msg) {
      var f = h.f; var ix = S.index(h);
      if (!h.shapeUnits) { var u = S.projectUnits(f, S.rootedIndex(f).of); h.shapeUnits = { L: u.factors.LENGTHUNIT || 1, angle: u.angle || 1 }; }
      var L = h.shapeUnits.L;
      var tidy = function (v) { return Math.round(v * 1e9) / 1e9 || 0; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var num = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'number' && isFinite(v) ? v : null; };
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : ''; };
      var ent = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? null : { id: id, k: k, n: f.typeNames[f.types[k]], a: S.argsOf(f, k) }; };
      /** The records that refer to one, each once. */
      var from = function (id) {
        var k = id === null || id === undefined ? -1 : f.indexOf[id]; var out = []; var seen = {};
        if (k === undefined || k < 0) return out;
        for (var i = ix.inStart[k]; i < ix.inStart[k + 1]; i++) { var j = ix.from[i]; if (!seen[j]) { seen[j] = 1; out.push({ id: f.ids[j], n: f.typeNames[f.types[j]] }); } }
        return out;
      };
      var users = function (id) { return from(id).length; };
      /** The other side of the relationships of a class that hold an id at `mine`: the refs at `other`. */
      var related = function (id, name, mine, other) {
        var out = [];
        from(id).forEach(function (r) {
          if (r.n !== name) return;
          var a = ent(r.id).a; var at = Array.isArray(a[mine]) ? refs(a[mine]) : [ref(a[mine])];
          if (at.indexOf(id) >= 0) out = out.concat(Array.isArray(a[other]) ? refs(a[other]) : [ref(a[other])]);
        });
        return out.filter(function (x) { return x !== null; });
      };

      var vec = function (r, fallback) { var e = ent(r); var c = e ? e.a[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : fallback; };
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
      /** A placement (2D or 3D) as its origin in metres and its axes; none is its parent's own frame. */
      var frame = function (id) {
        var e = ent(id);
        if (!e) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var o = vec(ref(e.a[0]), [0, 0, 0]).map(function (v) { return v * L; });
        if (e.n === 'IFCAXIS2PLACEMENT2D') { var q = unit(vec(ref(e.a[1]), [1, 0, 0])) || [1, 0, 0]; return { o: o, x: q, y: [-q[1], q[0], 0], z: [0, 0, 1] }; }
        var z = unit(vec(ref(e.a[1]), [0, 0, 1])) || [0, 0, 1]; var r = vec(ref(e.a[2]), [1, 0, 0]);
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2];
        var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || unit(Math.abs(z[0]) < 0.9 ? [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]] : [-z[1] * z[0], 1 - z[1] * z[1], -z[1] * z[2]]);
        return { o: o, x: x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z: z };
      };
      /** An object placement's full frame in the model's world, in metres; null for one the reader cannot follow. */
      var placed = function (v) { var m = S.placementMatrix(f, v); return m ? { o: m.o.map(function (x) { return tidy(x * L); }), x: m.x, y: m.y, z: m.z } : null; };

      /** A curve's points in metres with the records that hold them, and whether it runs straight between them; null for another curve. */
      var curve = function (id) {
        var e = ent(id);
        if (!e) return null;
        var xy = function (c) { return [tidy((Number(c[0]) || 0) * L), tidy((Number(c[1]) || 0) * L)]; };
        if (e.n === 'IFCPOLYLINE') {
          var ids = refs(e.a[0]);
          return { pts: ids.map(function (r) { return xy(vec(r, [0, 0, 0])); }), ids: ids, list: null, straight: true, users: Math.max(users(id), ids.reduce(function (m, r) { return Math.max(m, users(r)); }, 1)) };
        }
        if (e.n !== 'IFCINDEXEDPOLYCURVE') return null;
        var lk = ent(ref(e.a[0])); var coords = lk && Array.isArray(lk.a[0]) ? lk.a[0] : null;
        if (!coords) return null;
        var straight = true; var order = [];
        if (Array.isArray(e.a[1]) && e.a[1].length) {
          e.a[1].forEach(function (seg) {
            if (!seg || seg.t !== 'IFCLINEINDEX') straight = false;
            (seg && Array.isArray(seg.v) ? seg.v : []).forEach(function (i) { if (order[order.length - 1] !== i) order.push(i); });
          });
        } else for (var i = 0; i < coords.length; i++) order.push(i + 1);
        return { pts: order.map(function (j) { return xy(coords[Number(j) - 1] || [0, 0]); }), ids: null, order: order.map(Number), list: lk.id, coords: coords.length, straight: straight, users: Math.max(users(id), users(lk.id)) };
      };
      /**
       * The circle a closed curve is, as its middle and radius in metres: a circle, or arcs alone that all lie on one, which is how
       * many programs write a round pipe or duct; null for another curve.
       */
      var circleOf = function (id) {
        var e = ent(id); if (!e) return null;
        if (e.n === 'IFCCIRCLE') { var r0 = num(e.a[1]); return r0 > 0 ? { o: frame(ref(e.a[0])).o.slice(0, 2), r: r0 * L } : null; }
        var same = function (p, q) { return !!p && !!q && Math.hypot(p.o[0] - q.o[0], p.o[1] - q.o[1]) <= 0.001 * p.r && Math.abs(p.r - q.r) <= 0.001 * p.r; };
        if (e.n === 'IFCCOMPOSITECURVE') {
          var all = refs(e.a[0]).map(function (x) { var s = ent(x); var c = s ? ent(ref(s.a[2])) : null; return c && c.n === 'IFCTRIMMEDCURVE' && (ent(ref(c.a[0])) || {}).n === 'IFCCIRCLE' ? circleOf(ref(c.a[0])) : null; });
          return all.length && all.every(function (c) { return same(all[0], c); }) ? all[0] : null;
        }
        var segs = e.n === 'IFCINDEXEDPOLYCURVE' && Array.isArray(e.a[1]) ? e.a[1] : []; var lk = segs.length ? ent(ref(e.a[0])) : null; var coords = lk && Array.isArray(lk.a[0]) ? lk.a[0] : null;
        if (!coords || !segs.every(function (s) { return s && s.t === 'IFCARCINDEX' && Array.isArray(s.v) && s.v.length === 3; })) return null;
        var at = segs.map(function (s) { return s.v.map(function (i) { var c = coords[Number(i) - 1] || [0, 0]; return [Number(c[0]) || 0, Number(c[1]) || 0]; }); });
        // Each arc begins where the one before it ends, and the first where the last does.
        if (!at.every(function (p, i) { var q = at[(i || at.length) - 1][2]; return Math.hypot(p[0][0] - q[0], p[0][1] - q[1]) * L < 1e-6; })) return null;
        var circles = at.map(function (p) {
          var bx = p[1][0] - p[0][0]; var by = p[1][1] - p[0][1]; var cx = p[2][0] - p[0][0]; var cy = p[2][1] - p[0][1]; var d = 2 * (bx * cy - by * cx); if (Math.abs(d) < 1e-12) return null;
          var u = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d; var v = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d; return { o: [(p[0][0] + u) * L, (p[0][1] + v) * L], r: Math.hypot(u, v) * L };
        });
        return circles.every(function (c) { return same(circles[0], c); }) ? circles[0] : null;
      };
      /** A hole's edge in a profile as corners in metres, its arcs and circles as chords; null for a curve that cannot be read. */
      var edgeOf = function (id) {
        var c = circleOf(id); var k; if (c) { var all = []; for (k = 0; k < 48; k++) all.push([tidy(c.o[0] + c.r * Math.cos(k * Math.PI / 24)), tidy(c.o[1] + c.r * Math.sin(k * Math.PI / 24))]); return all; }
        var line = curve(id); if (!line) return null; var pts = line.pts;
        if (!line.straight) {
          var e = ent(id); var coords = ent(ref(e.a[0])).a[0]; pts = []; var xy = function (i) { var p = coords[Number(i) - 1] || [0, 0]; return [(Number(p[0]) || 0) * L, (Number(p[1]) || 0) * L]; };
          e.a[1].forEach(function (seg) {
            var p = (seg && Array.isArray(seg.v) ? seg.v : []).map(xy); if (!seg || seg.t !== 'IFCARCINDEX' || p.length !== 3) { pts = pts.concat(p); return; }
            var bx = p[1][0] - p[0][0]; var by = p[1][1] - p[0][1]; var cx = p[2][0] - p[0][0]; var cy = p[2][1] - p[0][1]; var d = 2 * (bx * cy - by * cx); if (Math.abs(d) < 1e-12) { pts = pts.concat(p); return; }
            var u = p[0][0] + (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d; var v = p[0][1] + (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d; var r = Math.hypot(p[0][0] - u, p[0][1] - v);
            var at = p.map(function (q) { return Math.atan2(q[1] - v, q[0] - u); }); var turn = ((at[2] - at[0]) * (d > 0 ? 1 : -1) + 4 * Math.PI) % (2 * Math.PI) * (d > 0 ? 1 : -1); var n = Math.max(2, Math.ceil(Math.abs(turn) / (Math.PI / 24)));
            for (var i = 0; i <= n; i++) pts.push([u + r * Math.cos(at[0] + turn * i / n), v + r * Math.sin(at[0] + turn * i / n)]);
          });
        }
        var out = pts.map(function (p) { return p.map(tidy); }).filter(function (p, i, list) { return !i || Math.hypot(p[0] - list[i - 1][0], p[1] - list[i - 1][1]) > 1e-6; });
        if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
        return out.length > 2 ? out : null;
      };
      /** The corners of a parameterised profile about its position, for the sketch (a rounded or a thin one by its outer box). */
      var ringOf = function (kind, s) {
        if (kind === 'circle' || kind === 'circle_hollow' || kind === 'ellipse') {
          var out = []; var rx = s.radius || s.x; var ry = s.radius || s.y;
          for (var i = 0; i < 24; i++) out.push([rx * Math.cos(i * Math.PI / 12), ry * Math.sin(i * Math.PI / 12)]);
          return out;
        }
        var x = s.x / 2; var y = s.y / 2;
        if (kind === 'i' && s.wall && s.flange) { var w = s.wall / 2; var q = y - s.flange; return [[-x, -y], [x, -y], [x, -q], [w, -q], [w, q], [x, q], [x, y], [-x, y], [-x, q], [-w, q], [-w, -q], [-x, -q]]; }
        return [[-x, -y], [x, -y], [x, y], [-x, y]];
      };
      var profile = function (id, depth) {
        var e = ent(id);
        if (!e || depth > 4) return null;
        var out = { id: id, ifc: S.className(e.n), name: text(e.a[1]), kind: 'other', sizes: {}, ring: null, holes: 0, users: users(id), typed: from(id).some(function (r) { return r.n === 'IFCMATERIALPROFILE'; }) };
        var p = PARAM[e.n];
        if (p) {
          out.kind = p[0];
          Object.keys(p[1]).forEach(function (key) { var v = num(e.a[p[1][key]]); if (v !== null) out.sizes[key] = tidy(v * L); });
          if (out.kind === 'l' && out.sizes.x === undefined) out.sizes.x = out.sizes.y;
          var at = frame(ref(e.a[2])); out.at = { o: at.o.slice(0, 2), x: at.x.slice(0, 2), y: at.y.slice(0, 2) };
          var ring = out.sizes.radius || (out.sizes.x && out.sizes.y) ? ringOf(out.kind, out.sizes) : null;
          out.ring = ring && ring.map(function (q) { return [tidy(at.o[0] + at.x[0] * q[0] + at.y[0] * q[1]), tidy(at.o[1] + at.x[1] * q[0] + at.y[1] * q[1])]; });
        } else if (e.n === 'IFCARBITRARYCLOSEDPROFILEDEF' || e.n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
          out.kind = 'arbitrary';
          var c = curve(ref(e.a[2]));
          if (c) {
            var last = c.pts.length - 1;
            var closed = last > 2 && Math.hypot(c.pts[0][0] - c.pts[last][0], c.pts[0][1] - c.pts[last][1]) < 1e-6;
            out.ring = closed ? c.pts.slice(0, last) : c.pts;
            out.curve = { id: ref(e.a[2]), ids: c.ids, order: c.order || null, list: c.list, all: c.pts, closed: closed, straight: c.straight, users: c.users };
          }
          if (e.n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') { out.holes = refs(e.a[3]).length; var voids = refs(e.a[3]).map(edgeOf); out.voids = voids.every(Boolean) ? voids : null; out.bentVoid = refs(e.a[3]).some(function (r) { var v = circleOf(r) ? null : curve(r); return !v || !v.straight; }); }
          var round = circleOf(ref(e.a[2]));
          if (round) {
            out.round = { o: round.o.map(tidy), radius: tidy(round.r), wall: 0 };
            // One round hole about the same middle is what the pipe holds, and what is around it its wall.
            var inner = out.holes === 1 ? circleOf(refs(e.a[3])[0]) : null;
            if (inner && inner.r < round.r && Math.hypot(inner.o[0] - round.o[0], inner.o[1] - round.o[1]) <= 0.01 * round.r) out.round.wall = tidy(round.r - inner.r);
          }
        } else if (e.n === 'IFCDERIVEDPROFILEDEF' || e.n === 'IFCMIRROREDPROFILEDEF') { out.kind = 'derived'; out.of = profile(ref(e.a[2]), depth + 1); }
        else if (e.n === 'IFCCOMPOSITEPROFILEDEF') { out.kind = 'composite'; out.parts = refs(e.a[2]).length; }
        return out;
      };
      /**
       * A face set that is a layer under a surface of triangles, as the core's create_surface_layer writes it: the surface's points first, the underside's as many after them and
       * the same triangles on both. {points, triangles, thickness} in metres in the element's own frame, thickness null when the underside does not lie as far straight below everywhere; null for another.
       */
      var layerOf = function (rows, a) {
        var n = rows.length / 2; if (n < 3 || n % 1 || n > 20000 || (a[4] !== null && a[4] !== undefined) || !a[2] || a[2] === false || a[2].e === 'F' || !Array.isArray(a[3])) return null;
        var pts = rows.map(function (p) { return p.map(function (v) { return tidy((Number(v) || 0) * L); }); }); var faces = a[3].map(function (t) { return t.map(function (i) { return Number(i) - 1; }); });
        var top = faces.filter(function (t) { return Math.max.apply(null, t) < n; }); var key = function (t) { return t.slice().sort(function (x, y) { return x - y; }).join(); }; var under = {};
        faces.forEach(function (t) { if (Math.min.apply(null, t) >= n) under[key(t.map(function (i) { return i - n; }))] = 1; });
        if (!top.length || Object.keys(under).length !== top.length || !top.every(function (t) { return under[key(t)]; }) || !pts.every(function (p, i) { return i >= n || p[2] > pts[i + n][2]; })) return null;
        var deep = pts[0][2] - pts[n][2]; var even = pts.every(function (p, i) { return i >= n || (Math.abs(p[0] - pts[i + n][0]) < 2e-6 && Math.abs(p[1] - pts[i + n][1]) < 2e-6 && Math.abs(p[2] - pts[i + n][2] - deep) < 2e-6); });
        return { points: pts.slice(0, n), triangles: top, thickness: even ? tidy(deep) : null };
      };
      /**
       * Whether a body of flat faces has a level underside and a top that is not, as the core's create_slab draws falls over a level underside (P-2954): where two corners
       * stand over each other the lowest are all as low as the body gets. A drain in the top has none under it.
       */
      var levelUnder = function (shell) {
        var e = ent(shell); var at = {}; var low = Infinity; if (!e) return false;
        refs(e.a[0]).forEach(function (f) { refs((ent(f) || { a: [] }).a[0]).forEach(function (b) { refs((ent(ref((ent(b) || { a: [] }).a[0])) || { a: [] }).a[0]).forEach(function (p) {
          var v = vec(p, null); if (!v) return; var z = v[2] * L; var key = Math.round(v[0] * L * 1e5) + ' ' + Math.round(v[1] * L * 1e5); var was = at[key]; low = Math.min(low, z);
          if (was) { was[0] = Math.min(was[0], z); was[1] = Math.max(was[1], z); } else at[key] = [z, z];
        }); }); });
        var all = Object.keys(at).map(function (k) { return at[k]; }); var pairs = all.filter(function (z) { return z[1] - z[0] > 1e-5; }); var high = all.reduce(function (m, z) { return Math.max(m, z[1]); }, -Infinity);
        return pairs.length > 2 && pairs.every(function (z) { return z[0] - low < 1e-5; }) && all.some(function (z) { return high - z[1] > 1e-5; });
      };
      var facesOf = function (shell) { var e = ent(shell); return e ? refs(e.a[0]).length : 0; };
      /** The whole plane a body is cut along from above, as the core cuts a wall under a roof (extend_walls): {at, up} in the body's coordinates; null for another cut. */
      var planeOf = function (cur, cut) {
        var base = cur.n === 'IFCBOOLEANCLIPPINGRESULT' && cur.a[0] && cur.a[0].e === 'DIFFERENCE' && cut && cut.n === 'IFCHALFSPACESOLID' ? ent(ref(cut.a[0])) : null;
        if (!base || base.n !== 'IFCPLANE' || cut.a[1] === true || (cut.a[1] && cut.a[1].e === 'T')) return null;
        var at = frame(ref(base.a[0])); return at.z[2] >= 0.05 ? { at: at.o, up: at.z } : null;
      };
      /** One item of a body, with what it is made of. */
      var item = function (id, depth) {
        var e = ent(id);
        if (!e) return null;
        var n = e.n; var a = e.a;
        var out = { id: id, ifc: S.className(n), kind: 'other', users: users(id) };
        if (depth > 8) return out;
        if (n === 'IFCEXTRUDEDAREASOLID' || n === 'IFCEXTRUDEDAREASOLIDTAPERED') {
          out.kind = 'extrusion'; out.profile = profile(ref(a[0]), 0); out.frame = frame(ref(a[1]));
          out.dir = unit(vec(ref(a[2]), [0, 0, 1])) || [0, 0, 1]; out.depth = tidy((num(a[3]) || 0) * L); out.tapered = n === 'IFCEXTRUDEDAREASOLIDTAPERED';
        } else if (n === 'IFCREVOLVEDAREASOLID' || n === 'IFCREVOLVEDAREASOLIDTAPERED') {
          out.kind = 'revolved'; out.profile = profile(ref(a[0]), 0); out.tapered = n === 'IFCREVOLVEDAREASOLIDTAPERED'; out.angle = Math.round((num(a[3]) || 0) * h.shapeUnits.angle * 180 / Math.PI * 1e6) / 1e6;
        } else if (n === 'IFCSWEPTDISKSOLID' || n === 'IFCSWEPTDISKSOLIDPOLYGONAL') { out.kind = 'disk'; out.radius = tidy((num(a[1]) || 0) * L); out.inner = num(a[2]) === null ? null : tidy(num(a[2]) * L); }
        else if (/SWEPTAREASOLID$|^IFCSECTIONEDSOLID|^IFCDIRECTRIX/.test(n)) { out.kind = 'sweep'; out.profile = profile(ref(a[0]), 0); }
        else if (n === 'IFCBOOLEANCLIPPINGRESULT' || n === 'IFCBOOLEANRESULT') {
          out.kind = 'boolean'; out.operator = a[0] && a[0].e ? a[0].e : ''; out.cuts = []; out.planes = []; var cur = e; var guard = 0;
          // A chain of cuts of one body is one boolean with several cuts.
          while (cur && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(cur.n) && guard++ < 200) { var cut = ent(ref(cur.a[2])); out.cuts.push(cut ? S.className(cut.n) : ''); out.planes.push(planeOf(cur, cut)); cur = ent(ref(cur.a[1])); }
          out.first = cur ? item(cur.id, depth + 1) : null;
        } else if (/BREP(WITHVOIDS)?$/.test(n)) { out.kind = 'brep'; out.faces = facesOf(ref(a[0])); }
        else if (n === 'IFCTRIANGULATEDFACESET' || n === 'IFCTRIANGULATEDIRREGULARNETWORK' || n === 'IFCPOLYGONALFACESET') {
          var list = ent(ref(a[0]));
          out.kind = 'mesh'; out.points = list && Array.isArray(list.a[0]) ? list.a[0].length : 0; out.faces = Array.isArray(a[n === 'IFCPOLYGONALFACESET' ? 2 : 3]) ? a[n === 'IFCPOLYGONALFACESET' ? 2 : 3].length : 0;
          if (n === 'IFCTRIANGULATEDFACESET' && out.points) out.layer = layerOf(list.a[0], a);
        } else if (n === 'IFCMAPPEDITEM') {
          var map = ent(ref(a[0])); var rep = map ? ent(ref(map.a[1])) : null;
          out.kind = 'mapped'; out.map = map ? map.id : null;
          // Whether the map leaves its shape where it is, so that its items stand in the element's own frame (data/model-analysis).
          var op = ent(ref(a[1])); var from0 = map ? frame(ref(map.a[0])) : null; var same = function (v, w) { return v.every(function (x, i) { return Math.abs(x - w[i]) < 1e-9; }); };
          out.still = !!op && !!from0 && op.n === 'IFCCARTESIANTRANSFORMATIONOPERATOR3D' && same(from0.o, [0, 0, 0]) && same(from0.x, [1, 0, 0]) && same(from0.z, [0, 0, 1]) && same(vec(ref(op.a[2]), [0, 0, 0]), [0, 0, 0])
            && same(vec(ref(op.a[0]), [1, 0, 0]), [1, 0, 0]) && same(vec(ref(op.a[1]), [0, 1, 0]), [0, 1, 0]) && same(vec(ref(op.a[4]), [0, 0, 1]), [0, 0, 1]) && (num(op.a[3]) === null || num(op.a[3]) === 1);
          out.uses = map ? from(map.id).filter(function (r) { return r.n === 'IFCMAPPEDITEM'; }).length : 0;
          out.items = rep ? refs(rep.a[3]).slice(0, 200).map(function (r) { return item(r, depth + 1); }).filter(Boolean) : [];
        } else if (PRIMITIVES[n]) { out.kind = 'primitive'; out.sizes = {}; Object.keys(PRIMITIVES[n]).forEach(function (key) { var v = num(a[PRIMITIVES[n][key]]); if (v !== null) out.sizes[key] = tidy(v * L); }); }
        else if (n === 'IFCCSGSOLID') { var tree = item(ref(a[0]), depth + 1); if (tree) { tree.csg = true; return tree; } }
        else if (n === 'IFCSHELLBASEDSURFACEMODEL' || n === 'IFCFACEBASEDSURFACEMODEL') { out.kind = 'surface'; out.faces = refs(a[0]).reduce(function (m, r) { return m + facesOf(r); }, 0); }
        else if (/^IFC(GEOMETRICSET|GEOMETRICCURVESET|POLYLINE|INDEXEDPOLYCURVE|COMPOSITECURVE|TRIMMEDCURVE|LINE|CIRCLE)$/.test(n)) out.kind = 'curve';
        return out;
      };
      /** The total thickness of a set of layers and its name, or null. */
      var layersOf = function (id) {
        var e = ent(id);
        if (e && e.n === 'IFCMATERIALLAYERSETUSAGE') e = ent(ref(e.a[0]));
        if (!e || e.n !== 'IFCMATERIALLAYERSET') return null;
        return { id: e.id, name: text(e.a[1]), thickness: tidy(refs(e.a[0]).reduce(function (m, r) { var x = ent(r); return m + (x ? num(x.a[1]) || 0 : 0); }, 0) * L) };
      };
      /** The layers of a set, or of its use, in the set's order: their names (the material's when they have none) and thickness in metres; null for another material. */
      var layerRows = function (id) {
        var set = layersOf(id); var e = set ? ent(set.id) : null;
        return e ? refs(e.a[0]).map(ent).filter(Boolean).map(function (x) { var m = ent(ref(x.a[0])); var row = { name: (m ? text(m.a[0]) : '') || text(x.a[3]), thickness: tidy((num(x.a[1]) || 0) * L) };
          // What says what the layer is for: the material's kind, the layer's role and whether air moves in it, each when it is told.
          if (m && text(m.a[2])) row.category = text(m.a[2]); if (text(x.a[5])) row.role = text(x.a[5]); if (x.a[2] && x.a[2].e === 'T') row.air = true;
          return row; }) : null;
      };
      var materialOf = function (id) { return related(id, 'IFCRELASSOCIATESMATERIAL', 4, 5)[0] || null; };
      /** The spatial element an element stands in, itself or through the whole it is a part of or the element it opens. */
      var containerOf = function (id) {
        for (var cur = id, i = 0; cur && i < 16; i++) {
          var c = related(cur, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 4, 5)[0];
          if (c) return c;
          cur = related(cur, 'IFCRELAGGREGATES', 5, 4)[0] || related(cur, 'IFCRELVOIDSELEMENT', 5, 4)[0] || related(cur, 'IFCRELFILLSELEMENT', 5, 4)[0] || null;
        }
        return null;
      };
      /** An element's shape, without what stands around it. */
      var shapeOf = function (id) {
        var e = ent(id);
        if (!e) return null;
        var out = { id: id, guid: text(e.a[0]), type: S.className(e.n), name: text(e.a[2]), placement: placed(e.a[5]), items: [], reps: [], axis: null, shape: ref(e.a[6]), shared: false };
        var ps = ent(out.shape);
        if (!ps || !Array.isArray(ps.a[2])) return out;
        out.shared = from(ps.id).filter(function (r) { return !/^IFCSHAPEASPECT/.test(r.n); }).length > 1;
        refs(ps.a[2]).forEach(function (r) {
          var rep = ent(r);
          if (!rep) return;
          var ident = text(rep.a[1]); var kind = text(rep.a[2]);
          out.reps.push([ident, kind]);
          if (/^axis$/i.test(ident) && !out.axis) {
            var items = refs(rep.a[3]); var line = items.length === 1 ? ent(items[0]) : null;
            if (line && line.n === 'IFCPOLYLINE') {
              var ids = refs(line.a[0]);
              out.axis = { ids: ids, pts: ids.map(function (p) { return vec(p, [0, 0, 0]).map(function (v) { return tidy(v * L); }); }), flat: ids.length ? (ent(ids[0]).a[0] || []).length === 2 : true, users: ids.map(users) };
            } else { out.axis = { ids: null, pts: [], flat: true, users: [] }; var long = line ? lengthOf(line.id, 0) : null; if (long) out.axis.long = tidy(long); }
          } else if (/^body$/i.test(ident) || (!ident && /^(SweptSolid|Clipping|MappedRepresentation|CSG|Brep|AdvancedBrep|Tessellation|SurfaceModel|AdvancedSweptSolid)$/i.test(kind))) refs(rep.a[3]).slice(0, 200).forEach(function (it) { var got = item(it, 0); if (got) out.items.push(got); });
        });
        return out;
      };
      /** The box of an extrusion straight up of a rectangle along its element's x (the core's wall_box), in the element's frame. */
      var boxOf = function (shape) {
        var it = shape && shape.items.length === 1 ? shape.items[0] : null;
        if (it && it.kind === 'boolean') it = it.first;
        if (!it || it.kind !== 'extrusion' || !it.profile || it.profile.kind !== 'rectangle' || !it.profile.ring) return null;
        if (Math.abs(it.dir[2] - 1) > 1e-6 || Math.abs(it.frame.z[2] - 1) > 1e-6 || Math.abs(it.frame.x[0] - 1) > 1e-6 || Math.hypot(it.frame.o[0], it.frame.o[1]) > 1e-6 || Math.abs(it.profile.at.x[0] - 1) > 1e-6) return null;
        var xs = it.profile.ring.map(function (q) { return q[0]; }); var ys = it.profile.ring.map(function (q) { return q[1]; });
        return { x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys), z0: it.frame.o[2], z1: it.frame.o[2] + it.depth };
      };
      /** The points an item's extent is read from, in metres in its own coordinates, as the core's drawn_points; null when a part of it cannot be read. */
      var drawnPoints = function (id, depth) {
        var e = ent(id); if (!e || depth > 7) return null; var a = e.a; var out = [];
        var into = function (F, k, p) { return [0, 1, 2].map(function (i) { return F.o[i] + k * (F.x[i] * p[0] + F.y[i] * p[1] + F.z[i] * p[2]); }); };
        if (e.n === 'IFCMAPPEDITEM') {
          var map = ent(ref(a[0])); var op = ent(ref(a[1])); var rep = map ? ent(ref(map.a[1])) : null; if (!rep || !op || op.n !== 'IFCCARTESIANTRANSFORMATIONOPERATOR3D') return null;
          var x = unit(vec(ref(op.a[0]), [1, 0, 0])); var z = unit(vec(ref(op.a[4]), [0, 0, 1])); if (!x || !z) return null; var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
          var y0 = vec(ref(op.a[1]), y); if (y0[0] * y[0] + y0[1] * y[1] + y0[2] * y[2] < 0) y = y.map(function (v) { return -v; });
          var to = { o: vec(ref(op.a[2]), [0, 0, 0]).map(function (v) { return v * L; }), x: x, y: y, z: z }; var from0 = frame(ref(map.a[0])); var k = num(op.a[3]) === null ? 1 : num(op.a[3]);
          var each = refs(rep.a[3]).map(function (r) { return drawnPoints(r, depth + 1); }); if (!each.length || !each.every(Boolean)) return null;
          each.forEach(function (pts) { pts.forEach(function (p) { out.push(into(to, k, into(from0, 1, p))); }); }); return out;
        }
        if (e.n === 'IFCEXTRUDEDAREASOLID') {
          var it = item(id, 1); if (!it || !it.profile || !it.profile.ring) return null;
          it.profile.ring.forEach(function (q) { [0, it.depth].forEach(function (d) { out.push(into(it.frame, 1, [q[0] + it.dir[0] * d, q[1] + it.dir[1] * d, it.dir[2] * d])); }); }); return out;
        }
        if (e.n === 'IFCTRIANGULATEDFACESET' || e.n === 'IFCPOLYGONALFACESET') { var list = ent(ref(a[0])); return list && Array.isArray(list.a[0]) ? list.a[0].map(function (p) { return p.map(function (v) { return (Number(v) || 0) * L; }); }) : null; }
        var shells = e.n === 'IFCFACETEDBREP' ? [ref(a[0])] : e.n === 'IFCSHELLBASEDSURFACEMODEL' || e.n === 'IFCFACEBASEDSURFACEMODEL' ? refs(a[0]) : []; var seen = {};
        var whole = shells.length > 0 && shells.every(function (s) { return refs((ent(s) || { a: [] }).a[0]).every(function (f0) { return refs((ent(f0) || { a: [] }).a[0]).every(function (b) {
          var loop = ent(ref((ent(b) || { a: [] }).a[0])); if (!loop || loop.n !== 'IFCPOLYLOOP') return false;
          refs(loop.a[0]).forEach(function (p) { if (!seen[p]) { seen[p] = 1; out.push(vec(p, [0, 0, 0]).map(function (v) { return v * L; })); } }); return true;
        }); }); });
        return whole && out.length ? out : null;
      };
      /** A shape's points in a wall's frame, in metres; null when it is turned in the wall or cannot be read. */
      var pointsIn = function (w, shape) {
        var o = shape && shape.placement; if (!o || !shape.items.length) return null; var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
        if (Math.abs(Math.abs(dot(o.x, w.x)) - 1) > 1e-6 || Math.abs(dot(o.z, w.z) - 1) > 1e-6) return null;
        var each = shape.items.map(function (it) { return drawnPoints(it.id, 0); }); if (!each.every(Boolean)) return null;
        return [].concat.apply([], each).map(function (p) { var q = [0, 1, 2].map(function (i) { return o.o[i] + o.x[i] * p[0] + o.y[i] * p[1] + o.z[i] * p[2] - w.o[i]; }); return [dot(q, w.x), dot(q, w.y), dot(q, w.z)]; });
      };
      var extent = function (pts, k) { return pts.reduce(function (m, p) { return [Math.min(m[0], p[k]), Math.max(m[1], p[k])]; }, [Infinity, -Infinity]); };
      /** The body of a wall that stands on one straight-edged outline, wherever its outline is drawn from, as a box in the wall's frame; null for another. */
      var wallBody = function (shape) {
        var it = shape && shape.items.length === 1 ? shape.items[0] : null; var c = it && it.kind === 'extrusion' && it.profile && it.profile.ring && (it.profile.kind === 'rectangle' || (it.profile.curve && it.profile.curve.straight));
        if (!c || Math.abs(it.dir[2] - 1) > 1e-6 || Math.abs(it.frame.z[2] - 1) > 1e-6) return null;
        var pts = drawnPoints(it.id, 0); if (!pts) return null; var b = [0, 1, 2].map(function (k) { return extent(pts, k); });
        return { x0: b[0][0], x1: b[0][1], y0: b[1][0], y1: b[1][1], z0: b[2][0], z1: b[2][1] };
      };
      /** Why a door or a window in a wall cannot be made another size: its parts are its form, or its form is not read so that what would grow is known; '' when the core tries it (core 1.173.0). */
      var stiffOf = function (w, fill, x0, x1) {
        var shape = shapeOf(fill); if (boxOf(shape)) return '';
        if (shape && !shape.items.length && related(fill, 'IFCRELAGGREGATES', 4, 5).length) return 'parts';
        var pts = pointsIn(w, shape); if (!pts) return 'fillform'; var b = extent(pts, 0); return Math.min(b[1], x1) - Math.max(b[0], x0) < 0.5 * (x1 - x0) ? 'fillform' : '';
      };
      /**
       * An opening's place in its wall, for the opening and for what fills it: as the core's opening_frame reads it, or, `drawn`, one that another program drew, whose forms together
       * are one box through a straight wall (the core's drawn_frame); null for another form. `stiff`: why what fills it has the size it has.
       */
      var openingOf = function (id, name) {
        var own = ownOpening(id, name); if (own) return own;
        var opening = /^IFCOPENING/.test(name) ? id : related(id, 'IFCRELFILLSELEMENT', 5, 4)[0]; var wall = opening ? related(opening, 'IFCRELVOIDSELEMENT', 5, 4)[0] : null;
        if (!wall || !/^IFCWALL/.test((ent(wall) || { n: '' }).n)) return null;
        var ws = shapeOf(wall); var w = ws.placement; var wb = boxOf(ws) || wallBody(ws); var pts = w && wb ? pointsIn(w, shapeOf(opening)) : null; if (!pts) return null;
        var x = extent(pts, 0); var z = extent(pts, 2); var off = function (v, b) { return Math.min(v - b[0], b[1] - v) > 1e-4; }; if (pts.some(function (p) { return off(p[0], x) || off(p[2], z); })) return null;
        var stiff = related(opening, 'IFCRELFILLSELEMENT', 4, 5).map(function (f0) { return stiffOf(w, f0, x[0], x[1]); }).filter(Boolean)[0] || '';
        return { opening: opening, wall: wall, frame: w, offset: tidy(x[0]), width: tidy(x[1] - x[0]), sill: tidy(z[0]), height: tidy(z[1] - z[0]),
          x0: tidy(wb.x0), x1: tidy(wb.x1), y0: tidy(wb.y0), y1: tidy(wb.y1), z0: tidy(wb.z0), z1: tidy(wb.z1), stiff: stiff, drawn: true };
      };
      var ownOpening = function (id, name) {
        var opening = /^IFCOPENING/.test(name) ? id : related(id, 'IFCRELFILLSELEMENT', 5, 4)[0];
        var wall = opening ? related(opening, 'IFCRELVOIDSELEMENT', 5, 4)[0] : null;
        var host = ent(wall);
        if (!host || !/^IFCWALL/.test(host.n)) return null;
        var os = shapeOf(opening); var ws = shapeOf(wall); var ob = boxOf(os); var wb = boxOf(ws);
        if (!ob || !wb || !os.placement || !ws.placement) return null;
        var w = ws.placement; var o = os.placement; var d = [o.o[0] - w.o[0], o.o[1] - w.o[1], o.o[2] - w.o[2]];
        var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
        if (Math.abs(dot(o.x, w.x) - 1) > 1e-6 || Math.abs(dot(o.z, w.z) - 1) > 1e-6) return null;
        var at = [dot(d, w.x), dot(d, w.y), dot(d, w.z)];
        var fills = related(opening, 'IFCRELFILLSELEMENT', 4, 5);
        return { opening: opening, wall: wall, frame: w, offset: tidy(at[0] + ob.x0), width: tidy(ob.x1 - ob.x0), sill: tidy(at[2] + ob.z0), height: tidy(ob.z1 - ob.z0),
          x0: tidy(wb.x0), x1: tidy(wb.x1), y0: tidy(wb.y0), y1: tidy(wb.y1), z0: tidy(wb.z0), z1: tidy(wb.z1), stiff: fills.map(function (x) { return stiffOf(w, x, at[0] + ob.x0, at[0] + ob.x1); }).filter(Boolean)[0] || '' };
      };
      /** The openings of a wall along its axis, from the axis' first end and up from the wall's foot. In a wall that leans or curves they are about there: the box round the opening, in the wall's own frame, and of a curved wall `chord`, how far it reaches straight between its ends. */
      var wallOpenings = function (id, shape) {
        var x0 = shape.axis && shape.axis.pts.length ? Math.min.apply(null, shape.axis.pts.map(function (p) { return p[0]; })) : 0;
        return related(id, 'IFCRELVOIDSELEMENT', 4, 5).slice(0, 60).map(function (o) { var one = ownOpening(o, 'IFCOPENINGELEMENT'); return one ? { from: tidy(one.offset - x0), width: one.width, sill: tidy(one.sill - one.z0) } : about(o); }).filter(Boolean);
        function about(/** @type {number} */ o) {
          var own = bodyItems(id); var hole = bodyItems(o); if (!own || !hole) return null; var w = bodyOf(own.ids, 'el' + id, 0); var b = bodyOf(hole.ids, 'el' + o, 0); if (!(w.min[0] <= w.max[0]) || !(b.min[0] <= b.max[0])) return null;
          var from = Infinity; var to = -Infinity; var foot = Infinity; var p = own.s.placement; var q = hole.s.placement;
          for (var c = 0; c < 8; c++) {
            var v = [c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]]; var d = [0, 1, 2].map(function (k) { return q.o[k] + q.x[k] * v[0] + q.y[k] * v[1] + q.z[k] * v[2] - p.o[k]; });
            var x = d[0] * p.x[0] + d[1] * p.x[1] + d[2] * p.x[2]; from = Math.min(from, x); to = Math.max(to, x); foot = Math.min(foot, d[0] * p.z[0] + d[1] * p.z[1] + d[2] * p.z[2]);
          }
          var one = { from: tidy(from - (shape.axis && shape.axis.pts.length ? x0 : w.min[0])), width: tidy(to - from), sill: tidy(foot - w.min[2]) }; if (!(shape.axis && shape.axis.ids)) one.chord = tidy(w.max[0] - w.min[0]); return one;
        }
      };
      /** The other elements whose shape is the same record, or is made of the same body or profile, by their names; at most 20. */
      var sharersOf = function (id, out) {
        var body = out.items[0]; var start = [out.shape].concat(body ? [body.id] : [], body && body.profile && body.profile.id ? [body.profile.id] : []);
        var seen = {}; var queue = start.filter(function (x) { return x !== null; }); var found = {}; var names = []; var steps = 0;
        while (queue.length && steps++ < 400 && names.length < 20) {
          var at = queue.shift();
          from(at).forEach(function (r) {
            if (seen[r.id] || /^IFC(REL|SHAPEASPECT|STYLEDITEM|PRESENTATIONLAYER|MATERIAL)/.test(r.n)) return;
            seen[r.id] = 1; var e = ent(r.id);
            if (text(e.a[0]).length === 22 && e.a.length > 6 && ref(e.a[6]) === at) { if (r.id !== id && !found[r.id]) { found[r.id] = 1; names.push(text(e.a[2]) || S.className(e.n) + ' #' + r.id); } } else if (!/TYPE$|STYLE$/.test(r.n)) queue.push(r.id);
          });
        }
        return names;
      };
      /** An element's shape with what decides how it can change. */
      var factsOf = function (id) {
        var out = shapeOf(id);
        if (!out) return null;
        var name = ent(id).n;
        var type = related(id, 'IFCRELDEFINESBYTYPE', 4, 5)[0] || null; var te = ent(type);
        out.typeId = te ? type : null; out.typeName = te ? text(te.a[2]) : '';
        var own = materialOf(id); var usage = ent(own);
        out.layers = usage && usage.n === 'IFCMATERIALLAYERSETUSAGE' ? layersOf(own) : te ? layersOf(materialOf(type)) : null;
        out.layerRows = layerRows(own) || (te ? layerRows(materialOf(type)) : null);
        out.whole = related(id, 'IFCRELAGGREGATES', 5, 4)[0] || null; var we = ent(out.whole);
        out.wholeType = we ? S.className(we.n) : '';
        out.parts = related(id, 'IFCRELAGGREGATES', 4, 5);
        out.openings = related(id, 'IFCRELVOIDSELEMENT', 4, 5).length;
        out.container = containerOf(id); var ce = ent(out.container);
        out.plane = ce ? placed(ce.a[5]) : null;
        // A wall built up in parts (P-2643): its parts are its body, and its outline and its box are kept, or the solid of one that leans or curves (core 1.151.0).
        if (/^IFCWALL/.test(name)) { var told = out.reps.map(function (r) { return r[0]; }); out.keptForm = !out.items.length && !!out.parts.length && told.indexOf('FootPrint') >= 0 && (told.indexOf('Box') >= 0 || told.indexOf('Reference') >= 0); out.wallOpenings = out.keptForm ? [] : wallOpenings(id, out); }
        // A slab built up in parts: its solid is kept under the name Reference, which is no body, and is read as what the slab is (core 1.138.0).
        if (/^IFCSLAB/.test(name)) {
          var kept = !out.items.length && out.parts.length ? refs((ent(out.shape) || { a: [] }).a[2]).map(ent).filter(function (r) { return r && text(r.a[1]) === 'Reference'; })[0] : null;
          out.keptForm = !!kept && out.reps.some(function (r) { return r[0] === 'FootPrint'; }); if (out.keptForm) out.keptBody = item(refs(kept.a[3])[0], 0);
        }
        if (/^IFCSLAB/.test(name) && out.items.length === 1 && out.items[0].kind === 'brep') out.levelUnder = levelUnder(ref(ent(out.items[0].id).a[0]));
        // The openings in a slab, each with its own body, for the corners of the holes.
        if (/^IFCSLAB/.test(name) && out.openings) out.holes = related(id, 'IFCRELVOIDSELEMENT', 4, 5).slice(0, 60).map(shapeOf).filter(Boolean);
        if (/^IFC(OPENING|DOOR|WINDOW)/.test(name) || (/^IFCWALL/.test(name) && related(id, 'IFCRELFILLSELEMENT', 5, 4).length)) out.opening = openingOf(id, name);
        // A door's and a window's own OverallHeight and OverallWidth, the measures a person asks for (P-2398).
        if (/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/.test(name)) { var high = num(ent(id).a[8]); var wide = num(ent(id).a[9]); out.overall = { width: wide === null ? null : tidy(wide * L), height: high === null ? null : tidy(high * L) }; }
        if (out.shared || (out.items.length === 1 && out.items[0].kind !== 'mapped' && (out.items[0].users > 1 || (out.items[0].profile && out.items[0].profile.users > 1)))) out.sharers = sharersOf(id, out);
        // The length its base quantities tell of a layer, which its shape does not.
        if (out.items && out.items.length === 1 && out.items[0].layer) related(id, 'IFCRELDEFINESBYPROPERTIES', 4, 5).map(ent).forEach(function (q) {
          if (q && q.n === 'IFCELEMENTQUANTITY' && /^Qto_/.test(text(q.a[2]))) refs(q.a[5]).map(ent).forEach(function (x) { if (x && x.n === 'IFCQUANTITYLENGTH' && text(x.a[0]) === 'Length' && num(x.a[3]) > 0) out.length = tidy(num(x.a[3]) * L); });
        });
        return out;
      };
      /** The model's plate types with their layers' thickness, for a panel of another kind. */
      var plateTypes = function () {
        var at = f.typeNames.indexOf('IFCPLATETYPE'); var out = [];
        for (var i = 0; at >= 0 && i < f.types.length && out.length < 500; i++) if (f.types[i] === at) { var e = ent(f.ids[i]); var l = layersOf(materialOf(e.id)); out.push({ id: e.id, name: text(e.a[2]), thickness: l ? l.thickness : 0 }); }
        return out;
      };
      /** How long a curve of arcs and lines is, in metres; an arc of IFC2X3 is a circle trimmed at two points. Null for another curve, and for one trimmed by parameters alone. */
      var lengthOf = function (id, depth) {
        var e = ent(id); if (!e || depth > 4) return null;
        if (e.n === 'IFCTRIMMEDCURVE') {
          var circle = ent(ref(e.a[0])); var p1 = refs(e.a[1])[0]; var p2 = refs(e.a[2])[0]; if (!circle || circle.n !== 'IFCCIRCLE' || p1 === undefined || p2 === undefined) return null;
          var fr = frame(ref(circle.a[0])); var at = function (r) { var p = vec(r, [0, 0, 0]).map(function (v, k) { return v * L - fr.o[k]; }); var on = function (d) { return p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; }; return Math.atan2(on(fr.y), on(fr.x)); };
          var turn = (at(p2) - at(p1)) * (e.a[3] && e.a[3].e === 'F' ? -1 : 1); while (turn <= 1e-9) turn += 2 * Math.PI; return turn * num(circle.a[1]) * L;
        }
        if (e.n === 'IFCCOMPOSITECURVE') return refs(e.a[0]).map(ent).map(function (x) { return x ? lengthOf(ref(x.a[2]), depth + 1) : null; }).reduce(function (n, v) { return n === null || v === null ? null : n + v; }, 0) || null;
        var pts = cornersOf(id, depth); return pts ? pts.reduce(function (n, p, i) { return i ? n + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : n; }, 0) : null;
      };
      /** Where a sweep's line begins and ends, in metres in its own frame, or null for a curve this does not follow. */
      var endsOf = function (id, depth) {
        var e = ent(id); var at = function (r) { return vec(r, [0, 0, 0]).map(function (v) { return v * L; }); };
        if (!e || depth > 4) return null;
        if (e.n === 'IFCPOLYLINE') { var ps = refs(e.a[0]); return ps.length > 1 ? [at(ps[0]), at(ps[ps.length - 1])] : null; }
        if (e.n === 'IFCINDEXEDPOLYCURVE') {
          var list = ent(ref(e.a[0])); var co = list && Array.isArray(list.a[0]) ? list.a[0] : [];
          var seg = Array.isArray(e.a[1]) && e.a[1].length ? e.a[1] : null; var last = seg && seg[seg.length - 1];
          var i0 = seg ? Number(seg[0] && seg[0].v && seg[0].v[0]) : 1; var i1 = seg ? Number(last && last.v && last.v[last.v.length - 1]) : co.length;
          var pick = function (i) { var c = co[i - 1]; return Array.isArray(c) ? [0, 1, 2].map(function (k) { return (Number(c[k]) || 0) * L; }) : null; };
          return pick(i0) && pick(i1) ? [pick(i0), pick(i1)] : null;
        }
        if (e.n === 'IFCCOMPOSITECURVE') {
          var segs = refs(e.a[0]).map(ent).map(function (x) { var q = x ? endsOf(ref(x.a[2]), depth + 1) : null; return q && x.a[1] && x.a[1].e === 'F' ? [q[1], q[0]] : q; });
          return segs.length && segs[0] && segs[segs.length - 1] ? [segs[0][0], segs[segs.length - 1][1]] : null;
        }
        if (e.n === 'IFCTRIMMEDCURVE') {
          var trim = function (v) { var r = refs(v)[0]; return r === undefined ? null : at(r); }; var t1 = trim(e.a[1]); var t2 = trim(e.a[2]);
          return t1 && t2 ? [t1, t2] : null;
        }
        return null;
      };
      /** The corners of a curve of straight lines, an arc by a chord for every five degrees, in the curve's own frame; null for another curve. */
      var cornersOf = function (id, depth) {
        var e = ent(id); if (!e || depth > 4) return null;
        if (e.n === 'IFCPOLYLINE') { var ps = refs(e.a[0]).map(function (r) { return vec(r, [0, 0, 0]).map(function (v) { return v * L; }); }); return ps.length > 1 ? ps : null; }
        if (e.n === 'IFCCOMPOSITECURVE') {
          var whole = []; var segs = refs(e.a[0]);
          for (var s = 0; s < segs.length; s++) { var x = ent(segs[s]); var got = x ? cornersOf(ref(x.a[2]), depth + 1) : null; if (!got) return null; whole = whole.concat(x.a[1] && x.a[1].e === 'F' ? got.slice().reverse() : got); }
          return whole.length > 1 ? whole : null;
        }
        if (e.n !== 'IFCINDEXEDPOLYCURVE') return null;
        var list = ent(ref(e.a[0])); var co = list && Array.isArray(list.a[0]) ? list.a[0] : []; var bad = false; var out = [];
        var pick = function (i) { var c = co[i - 1]; if (!Array.isArray(c)) { bad = true; return [0, 0, 0]; } return [0, 1, 2].map(function (k) { return (Number(c[k]) || 0) * L; }); };
        var parts = Array.isArray(e.a[1]) && e.a[1].length ? e.a[1] : null;
        if (!parts) out = co.map(function (_c, i) { return pick(i + 1); });
        else parts.forEach(function (part) {
          var ix = part && Array.isArray(part.v) ? part.v.map(Number) : []; var pts = ix.map(pick); if (pts.length < 2) { bad = true; return; }
          if (pts.length !== 3 || part.t !== 'IFCARCINDEX') { out = out.concat(pts); return; }
          var A = pts[0]; var sub = function (p, q) { return [p[0] - q[0], p[1] - q[1], p[2] - q[2]]; }; var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
          var u = sub(pts[1], A); var v = sub(pts[2], A); var uu = dot(u, u); var vv = dot(v, v); var uv = dot(u, v); var den = 2 * (uu * vv - uv * uv);
          if (!(den > 1e-12 * uu * vv)) { out = out.concat(pts); return; }
          var a = vv * (uu - uv) / den; var b = uu * (vv - uv) / den; var C = [0, 1, 2].map(function (k) { return A[k] + a * u[k] + b * v[k]; });
          var from = sub(A, C); var R = Math.sqrt(dot(from, from)); var ex = from.map(function (q) { return q / R; }); var side = sub(pts[1], C); var off = dot(side, ex); var ey = side.map(function (q, k) { return q - ex[k] * off; }); var l = Math.sqrt(dot(ey, ey));
          ey = ey.map(function (q) { return q / l; }); var last = sub(pts[2], C); var mid = Math.atan2(dot(side, ey), dot(side, ex)); var turn = Math.atan2(dot(last, ey), dot(last, ex)); if (turn < mid) turn += 2 * Math.PI;
          var n = Math.max(2, Math.ceil(turn / (Math.PI / 36)));
          for (var i = 0; i <= n; i++) { var w = turn * i / n; out.push([0, 1, 2].map(function (k) { return C[k] + R * (Math.cos(w) * ex[k] + Math.sin(w) * ey[k]); })); }
        });
        return bad || out.length < 2 ? null : out;
      };
      /**
       * How many bars a representation's items are: each solid one, but sweeps that meet end to end are the pieces of one bent bar, as
       * are the straights and bends of extrusions and revolutions (a bar has one straight more than its bends); a shape mapped counts what it maps.
       */
      var barsOf = function (ids, depth) {
        var n = 0; var straight = 0; var bends = 0; var ends = [];
        ids.forEach(function (id) {
          var e = ent(id);
          if (!e || depth > 8) return;
          if (e.n === 'IFCMAPPEDITEM') { var map = ent(ref(e.a[0])); var rep = map ? ent(ref(map.a[1])) : null; if (rep) n += barsOf(refs(rep.a[3]), depth + 1); }
          else if (/^IFCSWEPTDISKSOLID/.test(e.n)) ends.push(endsOf(ref(e.a[0]), 0));
          else if (/^IFCEXTRUDEDAREASOLID/.test(e.n)) straight++;
          else if (/^IFCREVOLVEDAREASOLID/.test(e.n)) bends++;
          else if (/SOLID|BREP|FACESET|BOOLEAN|SURFACEMODEL/.test(e.n)) n++;
        });
        // Each piece in its chain; two pieces meet where an end of one is within a millimetre of an end of the other.
        var chain = ends.map(function (_e, i) { return i; }); var root = function (i) { while (chain[i] !== i) i = chain[i]; return i; };
        var cells = {}; var size = 0.002; var cell = function (q) { return q.map(function (v) { return Math.round(v / size); }); };
        ends.forEach(function (pair, i) {
          (pair || []).forEach(function (q) {
            var c = cell(q);
            for (var dx = -1; dx < 2; dx++) for (var dy = -1; dy < 2; dy++) for (var dz = -1; dz < 2; dz++) (cells[(c[0] + dx) + ',' + (c[1] + dy) + ',' + (c[2] + dz)] || []).forEach(function (o) {
              if (Math.hypot(o.q[0] - q[0], o.q[1] - q[1], o.q[2] - q[2]) <= 0.001) chain[root(i)] = root(o.i);
            });
            (cells[c.join(',')] = cells[c.join(',')] || []).push({ i: i, q: q });
          });
        });
        return n + chain.filter(function (r, i) { return r === i; }).length + (straight + bends ? Math.max(1, straight - bends) : 0);
      };
      /** The one profile of a material profile set, or null for another material or a set of several. */
      var setProfile = function (id) {
        var e = ent(id);
        if (e && /^IFCMATERIALPROFILESETUSAGE/.test(e.n)) e = ent(ref(e.a[0]));
        if (e && e.n === 'IFCMATERIALPROFILESET') { var all = refs(e.a[2]); e = all.length === 1 ? ent(all[0]) : null; }
        return e && /^IFCMATERIALPROFILE(WITHOFFSETS)?$/.test(e.n) ? profile(ref(e.a[3]), 0) : null;
      };
      /** A profile's width and height in metres, its middle in its own plane and whether it is round; null for one this does not measure. */
      var sizeOf = function (p) {
        if (!p) return null;
        if (p.kind === 'derived') { var of0 = sizeOf(p.of); return of0 && { w: of0.w, h: of0.h, round: of0.round, mid: null }; }
        var z = p.sizes; var mid = p.at ? p.at.o : [0, 0];
        if (p.kind === 'circle' || p.kind === 'circle_hollow') return z.radius > 0 ? { w: tidy(2 * z.radius), h: tidy(2 * z.radius), round: true, mid: mid } : null;
        if (/^(rectangle|rounded|rectangle_hollow|ellipse)$/.test(p.kind)) return z.x > 0 && z.y > 0 ? { w: z.x, h: z.y, round: false, mid: mid } : null;
        if (p.round) return { w: tidy(2 * p.round.radius), h: tidy(2 * p.round.radius), round: true, mid: p.round.o };
        if (p.kind !== 'arbitrary' || !p.ring || p.ring.length < 3 || !p.curve.straight) return null;
        var xs = p.ring.map(function (q) { return q[0]; }); var ys = p.ring.map(function (q) { return q[1]; });
        var x0 = Math.min.apply(null, xs); var x1 = Math.max.apply(null, xs); var y0 = Math.min.apply(null, ys); var y1 = Math.max.apply(null, ys);
        // Many corners, all as far from the middle, is a circle drawn with lines.
        var c = [(x0 + x1) / 2, (y0 + y1) / 2]; var r = Math.max(x1 - x0, y1 - y0) / 2;
        var circle = p.ring.length >= 8 && p.ring.every(function (q) { return Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - r) <= 0.03 * r; });
        return { w: tidy(circle ? 2 * r : x1 - x0), h: tidy(circle ? 2 * r : y1 - y0), round: circle, mid: c };
      };
      /** The thickness of a hollow profile's wall in metres, 0 for one that says none. */
      var wallOf = function (p) { return !p ? 0 : p.kind === 'derived' ? wallOf(p.of) : p.round ? p.round.wall : (/_hollow$/.test(p.kind) && p.sizes.wall) || 0; };
      /**
       * What a port says of its size, in metres: IFC's own properties for pipes and ducts, in the project's unit, and the profile of
       * its material; null when it says nothing (P-1601).
       */
      var portOf = function (id) {
        var out = { nominal: null, inner: null, outer: null, width: null, height: null, profile: null };
        related(id, 'IFCRELDEFINESBYPROPERTIES', 4, 5).forEach(function (r) {
          var set = ent(r); var kind = set && set.n === 'IFCPROPERTYSET' ? /^Pset_DistributionPortType(Pipe|Duct)$/.exec(text(set.a[2])) : null;
          if (kind) refs(set.a[4]).forEach(function (x) {
            var e = ent(x); if (!e || e.n !== 'IFCPROPERTYSINGLEVALUE' || ref(e.a[3]) !== null) return;
            var key = (kind[1] === 'Pipe' ? { NominalDiameter: 'nominal', InnerDiameter: 'inner', OuterDiameter: 'outer' } : { NominalWidth: 'width', NominalHeight: 'height' })[text(e.a[0])]; var v = num(e.a[2]);
            if (key && v > 0) out[key] = tidy(v * L);
          });
        });
        var p = setProfile(materialOf(id)); var z = sizeOf(p);
        if (z) out.profile = { w: z.w, h: z.h, round: z.round, wall: wallOf(p) };
        return out.profile || out.nominal || out.inner || out.outer || out.width ? out : null;
      };
      /**
       * What flows and what hinders it, where IFC has it (P-1610, P-1611), in SI. Of a bounded value the set point, never its bounds; of a
       * part its own set before its type's. What each place is used for stands in analysis/air-flow, analysis/pressure-drop and
       * analysis/electrical-load.
       */
      var reading = function () {
        /** A unit's factor to SI: a derived unit's elements multiplied, each to its power. */
        var factorOf = function (id) {
          var e = ent(id); if (!e) return null;
          if (e.n !== 'IFCDERIVEDUNIT') { var info = S.unitInfo(f, id); return info && info.factor > 0 ? info.factor : null; }
          return refs(e.a[0]).reduce(function (all, r) { var x = ent(r); var one = x ? factorOf(ref(x.a[0])) : null; return all === null || one === null ? null : all * Math.pow(one, num(x.a[1]) || 0); }, 1);
        };
        // Without a unit in the project a measure is in SI, as IFC says of each.
        var unit = { flow: 1, velocity: 1, pressure: 1, length: L, number: 1, degrees: 1, area: 1, power: 1, voltage: 1, current: 1, frequency: 1 }; var celsius = false; var project = S.rootedIndex(f).of('IFCPROJECT')[0]; var assigned = project === undefined ? null : ent(ref(S.argsOf(f, project)[8]));
        refs(assigned ? assigned.a[0] : null).forEach(function (r) {
          var e = ent(r); var kind = e && e.a[1] && e.a[1].e; if (kind === 'THERMODYNAMICTEMPERATUREUNIT') celsius = !!(e.a[3] && e.a[3].e === 'DEGREE_CELSIUS');
          var key = { VOLUMETRICFLOWRATEUNIT: 'flow', LINEARVELOCITYUNIT: 'velocity', PRESSUREUNIT: 'pressure', AREAUNIT: 'area', POWERUNIT: 'power', ELECTRICVOLTAGEUNIT: 'voltage', ELECTRICCURRENTUNIT: 'current', FREQUENCYUNIT: 'frequency' }[kind]; var v = key ? factorOf(r) : null; if (key && v) unit[key] = v;
        });
        var setsOf = function (id) { return related(id, 'IFCRELDEFINESBYPROPERTIES', 4, 5); };
        var typeOf = function (id) { return ent(related(id, 'IFCRELDEFINESBYTYPE', 4, 5)[0]); };
        /** The property of this name in the first set that has it. */
        var propertyIn = function (sets, name, prop) {
          for (var i = 0; i < sets.length; i++) {
            var set = ent(sets[i]); if (!set || set.n !== 'IFCPROPERTYSET' || !name.test(text(set.a[2]))) continue;
            var found = refs(set.a[4]).map(ent).filter(function (e) { return e && text(e.a[0]) === prop; })[0]; if (found) return found;
          }
          return null;
        };
        /** Its number in SI, or null. */
        var valueIn = function (sets, name, prop, key) {
          var e = propertyIn(sets, name, prop); var bounded = !!e && e.n === 'IFCPROPERTYBOUNDEDVALUE'; if (!e || (!bounded && e.n !== 'IFCPROPERTYSINGLEVALUE')) return null;
          var v = num(e.a[bounded ? 5 : 2]); var by = ref(e.a[bounded ? 4 : 3]); var k = by === null ? unit[key] : factorOf(by); return v !== null && k ? v * k : null;
        };
        /** A table of pressure by flow, by rising flow, or null. */
        var curveIn = function (sets, name, prop) {
          var e = propertyIn(sets, name, prop); if (!e || e.n !== 'IFCPROPERTYTABLEVALUE' || !Array.isArray(e.a[2]) || !Array.isArray(e.a[3]) || e.a[2].length !== e.a[3].length) return null;
          var kx = ref(e.a[5]) === null ? unit.flow : factorOf(ref(e.a[5])); var ky = ref(e.a[6]) === null ? unit.pressure : factorOf(ref(e.a[6]));
          var list = e.a[2].map(function (x, i) { return [num(x) * kx, num(e.a[3][i]) * ky]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); }).sort(function (p, q) { return p[0] - q[0]; });
          return kx && ky && list.length > 1 ? list : null;
        };
        return { unit: unit, celsius: celsius, setsOf: setsOf, typeOf: typeOf, propertyIn: propertyIn, valueIn: valueIn, curveIn: curveIn, factorOf: factorOf, schema: (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(f.header || '') || [])[1] || '' };
      };
      var each = function (ids, make) { var out = []; (ids || []).forEach(function (id) { var x = make(Number(id)); if (x !== null) out.push([Number(id), x]); }); return out; };
      /**
       * What the parts of an electrical installation use, carry and stand, at IFC's own places (P-1612), in SI: watts, volts, amperes, m² and
       * metres. A generic class of IFC2X3 is named by its type. A cable's conductor is the thinnest line conductor among its parts.
       */
      var electricOf = function (ask) {
        var R = reading(); var unit = R.unit; var DEVICE = /^Pset_ElectricalDeviceCommon$/; var CONDUCTOR = /^Pset_CableSegmentTypeConductorSegment$/;
        /** A property's words: what an enumeration, a list or a single value says, or the name of the material it refers to. */
        var wordsIn = function (sets, name, prop) {
          var e = R.propertyIn(sets, name, prop); if (!e) return []; if (e.n === 'IFCPROPERTYREFERENCEVALUE') { var m = ent(ref(e.a[3])); return m ? [text(m.a[0]).toUpperCase()] : []; }
          return (Array.isArray(e.a[2]) ? e.a[2] : [e.a[2]]).map(function (v) { return text(v).toUpperCase(); }).filter(function (v) { return v && !/^(OTHER|NOTKNOWN|UNSET)$/.test(v); });
        };
        var lines = function (sets, name, prop) { return wordsIn(sets, name, prop).map(function (w) { return (/^PHASE_?(L[123])$/.exec(w) || [])[1]; }).filter(Boolean).sort(); };
        /** What something is rated for: the set point, or else the most of a range. */
        var rated = function (sets, name, prop, key) { var v = R.valueIn(sets, name, prop, key); if (v !== null) return v; var e = R.propertyIn(sets, name, prop); var by = e && e.n === 'IFCPROPERTYBOUNDEDVALUE' ? num(e.a[2]) : null; var k = by === null ? null : ref(e.a[4]) === null ? unit[key] : R.factorOf(ref(e.a[4])); return k ? by * k : null; };
        var first = function (list) { return list.filter(function (v) { return v !== null && v !== undefined && v !== ''; })[0]; };
        var metal = function (words) { return words.map(function (w) { return /^(COPPER|KOPPAR|CU)\b/.test(w) ? 'copper' : /^(ALUMINI?UM|AL)\b/.test(w) ? 'aluminium' : ''; }).filter(Boolean)[0] || ''; };
        var setsWith = function (id) { var type = /TYPE$/.test((ent(id) || {}).n || '') ? null : R.typeOf(id); var e = ent(id); return R.setsOf(id).concat(type ? refs(type.a[5]) : e && /TYPE$/.test(e.n) ? refs(e.a[5]) : []); };
        var conductorOf = function (id, depth) {
          var sets = setsWith(id); var area = R.valueIn(sets, CONDUCTOR, 'CrossSectionalArea', 'area'); var made = R.typeOf(id); var m = ent(materialOf(id) || (made ? materialOf(made.id) : null));
          var own = { area: area > 0 ? area : null, metal: metal(wordsIn(sets, CONDUCTOR, 'ConductorMaterial').concat(wordsIn(sets, CONDUCTOR, 'Material'))) , fn: wordsIn(sets, CONDUCTOR, 'Function').concat(wordsIn(sets, CONDUCTOR, 'ElectricalConductorFunction'))[0] || '' };
          // The material of the part itself is its conductor's when it has an area, is the whole cable, or says it is a conductor or a core; a sheath is not.
          var me = ent(id); var says = (made && made.a[9] && made.a[9].e) || (me && ((me.a[8] && me.a[8].e) || (me.a[9] && me.a[9].e))) || '';
          var kept = (own.area || !depth || /^(CONDUCTOR|CORE)SEGMENT$/.test(says)) && m && m.n === 'IFCMATERIAL' ? metal([text(m.a[0]).toUpperCase()]) : '';
          if (own.area || depth > 3) { own.metal = own.metal || kept; return own; }
          var parts = [id].concat(made ? [made.id] : []).reduce(function (all, x) { return all.length ? all : related(x, 'IFCRELAGGREGATES', 4, 5); }, []);
          var found = parts.map(function (x) { return conductorOf(x, depth + 1); }).filter(function (x) { return !/^(NEUTRAL|PROTECTIVE)/.test(x.fn); });
          var sized = found.filter(function (x) { return x.area; }).sort(function (a, b) { return a.area - b.area; })[0]; if (sized) return sized;
          // Without an area the conductors still say what they are made of, where they agree (J168).
          var metals = found.map(function (x) { return x.metal; }).filter(function (v, i, all) { return v && all.indexOf(v) === i; });
          return { area: null, metal: own.metal || (metals.length ? (metals.length === 1 ? metals[0] : '') : kept), fn: own.fn };
        };
        /** How long a line is, in metres, where it is made of straight pieces; null for another. */
        var lengthOf = function (id) {
          var e = ent(id); var p = null; var sum = function (list) { return list.reduce(function (s, v, i) { return i ? s + Math.hypot(v[0] - list[i - 1][0], v[1] - list[i - 1][1], v[2] - list[i - 1][2]) : 0; }, 0) * L; };
          if (e && e.n === 'IFCPOLYLINE') p = refs(e.a[0]).map(function (r) { return vec(r, [0, 0, 0]); });
          else if (e && e.n === 'IFCINDEXEDPOLYCURVE') { var co = ent(ref(e.a[0])); var all = co && Array.isArray(co.a[0]) ? co.a[0].map(function (c) { return [0, 1, 2].map(function (k) { return Number(c[k]) || 0; }); }) : []; var segs = Array.isArray(e.a[1]) ? e.a[1] : []; if (!segs.length) p = all; else if (segs.every(function (s) { return s && s.t === 'IFCLINEINDEX'; })) p = segs.reduce(function (a, s) { return a.concat(s.v.slice(a.length ? 1 : 0)); }, []).map(function (i) { return all[Number(i) - 1]; }); }
          return p && p.length > 1 && p.every(Boolean) ? sum(p) : null;
        };
        var longOf = function (id, sets) {
          var q = sets.map(ent).filter(function (s) { return s && s.n === 'IFCELEMENTQUANTITY' && /^Qto_CableSegmentBaseQuantities$/.test(text(s.a[2])); })[0]; var one = q && refs(q.a[5]).map(ent).filter(function (x) { return x && x.n === 'IFCQUANTITYLENGTH' && text(x.a[0]) === 'Length'; })[0];
          var v = one ? num(one.a[3]) : null; var k = one && ref(one.a[2]) !== null ? R.factorOf(ref(one.a[2])) : L; if (v > 0 && k) return v * k;
          var s = shapeOf(id); var items = s ? (s.items.length === 1 && s.items[0].kind === 'mapped' && s.items[0].still ? s.items[0].items : s.items) : []; return items.length === 1 && items[0].kind === 'disk' ? lengthOf(ref(ent(items[0].id).a[0])) : null;
        };
        var partOf = function (e) {
          var type = R.typeOf(e.id); var sets = setsWith(e.id); var x = {}; var put = function (key, v) { if (v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)) x[key] = v; }; var say = function (v) { return v && v.e && !/^(NOTDEFINED|USERDEFINED)$/.test(v.e) ? v.e : ''; };
          x.what = type && /^IFC(DISTRIBUTIONFLOWELEMENT|FLOW(TERMINAL|SEGMENT|FITTING|CONTROLLER|MOVINGDEVICE|STORAGEDEVICE|TREATMENTDEVICE)|ENERGYCONVERSIONDEVICE)$/.test(e.n) ? type.n.replace(/TYPE$/, '') : e.n;
          put('kind', say(e.a[8]) || (type ? say(type.a[9]) : '')); if (type) put('typeName', text(type.a[2]));
          put('whole', related(e.id, 'IFCRELAGGREGATES', 5, 4)[0]);
          var base = sets.map(ent).filter(function (s) { return s && s.n === 'IFCELECTRICALBASEPROPERTIES'; })[0]; var input = base ? num(base.a[12]) : null;
          put('power', first([R.valueIn(sets, /^Pset_LightFixtureTypeCommon$/, 'TotalWattage', 'power'), R.valueIn(sets, /^Pset_(ElectricalDevice|ChillerType)Common$/, 'NominalPowerConsumption', 'power'), R.valueIn(sets, DEVICE, 'Power', 'power'), input === null ? null : input * unit.power, x.what === 'IFCLAMP' ? R.valueIn(sets, /^Pset_LampTypeCommon$/, 'LightEmitterNominalPower', 'power') : null]));
          put('factor', R.valueIn(sets, DEVICE, 'PowerFactor', 'number')); put('poles', R.valueIn(sets, DEVICE, 'NumberOfPoles', 'number')); put('lines', lines(sets, DEVICE, 'ConductorFunction'));
          put('voltage', rated(sets, DEVICE, 'RatedVoltage', 'voltage')); put('current', first([rated(sets, DEVICE, 'RatedCurrent', 'current'), rated(sets, DEVICE, 'NominalCurrent', 'current')]));
          if (x.what === 'IFCPROTECTIVEDEVICE') put('breaks', first([R.valueIn(sets, /^Pset_ProtectiveDeviceOccurrence$/, 'LongTimeCurrentSetValue', 'current'), x.current, R.valueIn(sets, /^Pset_ProtectiveDeviceTypeFuseDisconnector$/, 'NominalCurrent', 'current')]));
          if (x.what === 'IFCCABLESEGMENT') {
            var c = conductorOf(e.id, 0); put('area', c.area); put('metal', c.metal); put('long', longOf(e.id, sets));
            put('holds', first([R.valueIn(sets, /^Pset_CableSegmentOccurrence$/, 'CurrentCarryingCapacity', 'current'), R.valueIn(sets, /^Pset_CableSegmentOccurrence$/, 'CurrentCarryingCapasity', 'current'), R.valueIn(sets, /^Pset_CableSegmentType(Cable|Conductor)Segment$/, 'CurrentCarryingCapacity', 'current')]));
          }
          return x;
        };
        var PORT = /^Pset_DistributionPortTypeCable$/; var SYSTEM = /^Pset_(DistributionSystemTypeElectrical|ElectricalCircuit)$/;
        return { unit: { power: unit.power, current: unit.current }, schema: R.schema,
          ports: each(ask.ports, function (id) { var sets = R.setsOf(id); var x = { power: R.valueIn(sets, PORT, 'Power', 'power'), voltage: R.valueIn(sets, PORT, 'Voltage', 'voltage'), current: R.valueIn(sets, PORT, 'Current', 'current'), lines: lines(sets, PORT, 'ConductorFunction') }; return x.power === null && x.voltage === null && x.current === null && !x.lines.length ? null : x; }),
          parts: each(ask.parts, function (id) { var e = ent(id); return e ? partOf(e) : null; }),
          systems: each(ask.systems, function (id) { var sets = R.setsOf(id); return { drop: R.valueIn(sets, SYSTEM, 'MaximumAllowedVoltageDrop', 'voltage'), diversity: R.valueIn(sets, SYSTEM, 'Diversity', 'number'), live: R.valueIn(sets, SYSTEM, 'NumberOfLiveConductors', 'number'), phases: R.valueIn(sets, SYSTEM, 'NumberOfPhases', 'number'), origin: related(id, 'IFCRELASSIGNSTOPRODUCT', 4, 6)[0] || null, parent: related(id, 'IFCRELAGGREGATES', 5, 4)[0] || null }; }) };
      };
      /**
       * The sound a part of a ventilation system makes and takes, in octave bands at IFC's own places (P-1613; which they are stands in
       * analysis/duct-sound), and the room it is contained in. `heavy`: the levels are A-weighted; `odd`: a table that cannot be read as
       * octave bands of decibels, which is said and not used.
       */
      var soundOf = function (ask) {
        var R = reading(); var BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
        /** Decibels by octave band out of [frequency, level], or null unless there is one for each. */
        var inBands = function (pairs) { var out = BANDS.map(function (b) { var x = pairs.filter(function (p) { return Math.abs(p[0] / b - 1) < 0.05; })[0]; return x ? x[1] : NaN; }); return out.every(isFinite) ? out : null; };
        var yes = function (v) { v = v && v.t !== undefined ? v.v : v; return !!v && v.e === 'T'; };
        var partOf = function (e) {
          var type = R.typeOf(e.id); var sets = R.setsOf(e.id).concat(type ? refs(type.a[5]) : []); var x = {};
          x.what = type && /^IFC(DISTRIBUTIONFLOWELEMENT|FLOW(TERMINAL|SEGMENT|FITTING|CONTROLLER|MOVINGDEVICE|TREATMENTDEVICE)|ENERGYCONVERSIONDEVICE)$/.test(e.n) ? type.n.replace(/TYPE$/, '') : e.n;
          var kind = [e.a[8], type && type.a[9]].filter(function (k) { return k && k.e && !/^(NOTDEFINED|USERDEFINED)$/.test(k.e); })[0]; if (kind) x.kind = kind.e; if (type && text(type.a[2])) x.typeName = text(type.a[2]);
          var curve = R.propertyIn(sets, /^Pset_SoundGeneration$/, 'SoundCurve');
          if (curve && curve.n === 'IFCPROPERTYTABLEVALUE') {
            // The standard gives the levels in decibels though the measure is a power's: figures below one are watts, and not taken for levels.
            var by = Array.isArray(curve.a[2]) ? curve.a[2] : []; var to = Array.isArray(curve.a[3]) ? curve.a[3] : []; var k = ref(curve.a[5]) === null ? R.unit.frequency : R.factorOf(ref(curve.a[5]));
            var got = k && by.length === to.length && to.some(function (v) { return num(v) >= 1; }) ? inBands(by.map(function (v, i) { return [num(v) * k, num(to[i])]; })) : null; if (got) x.sound = got; else x.odd = true;
          }
          sets.map(ent).forEach(function (s) {
            if (!s || s.n !== 'IFCSOUNDPROPERTIES') return; var scale = s.a[5] && s.a[5].e; var takes = yes(s.a[4]);
            var got = /^DB[ABC]$/.test(scale || '') && (takes || scale === 'DBA') ? inBands(refs(s.a[6]).map(ent).filter(Boolean).map(function (v) { return [num(v.a[5]) * R.unit.frequency, v.a[6] === null ? NaN : num(v.a[6])]; })) : null;
            if (!got) x.odd = true; else if (takes) x.damp = x.damp || got; else if (!x.sound) { x.sound = got; x.heavy = true; }
          });
          if (sets.some(function (id) { var s = ent(id); return !!s && s.n === 'IFCPROPERTYSET' && refs(s.a[4]).some(function (p) { var q = ent(p); return !!q && /^HasSoundAtten/.test(text(q.a[0])) && yes(q.a[2]); }); })) x.has = true;
          var room = ent(related(e.id, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 4, 5)[0]); if (room && room.n === 'IFCSPACE') x.space = room.id;
          return x;
        };
        return each(ask, function (id) { var e = ent(id); return e ? partOf(e) : null; });
      };
      var flowsOf = function (ask) {
        var R = reading(); var unit = R.unit; var celsius = R.celsius; var setsOf = R.setsOf; var typeOf = R.typeOf; var valueIn = R.valueIn; var curveIn = R.curveIn;
        /** Whether a part is swept with the very profile its material gives it, so that another type's profile gives it another size. */
        var drawnBy = function (e) {
          var usage = ent(materialOf(e.id)); var set = usage && /^IFCMATERIALPROFILESETUSAGE/.test(usage.n) ? ent(ref(usage.a[0])) : null; var one = set && refs(set.a[2]).length === 1 ? ent(refs(set.a[2])[0]) : null; var of = one ? ref(one.a[3]) : null;
          var shape = ent(ref(e.a[6])); return of !== null && !!shape && refs(shape.a[2]).some(function (r) { var rep = ent(r); return !!rep && refs(rep.a[3]).some(function (i) { var x = ent(i); return !!x && /^IFC(EXTRUDED|REVOLVED)AREASOLID/.test(x.n) && ref(x.a[0]) === of; }); });
        };
        var partOf = function (e) {
          var type = typeOf(e.id); var sets = setsOf(e.id).concat(type ? refs(type.a[5]) : []); var x = {}; var put = function (key, v) { if (v !== null && v !== undefined && v !== '') x[key] = v; };
          var kind = e.a[8] && e.a[8].e; if (kind && !/^(NOTDEFINED|USERDEFINED)$/.test(kind)) x.kind = kind;
          if (type) { x.type = type.id; put('typeName', text(type.a[2])); }
          var one = function (key, name, prop, as) { put(key, valueIn(sets, name, prop, as)); };
          if (/^IFC(DUCT|PIPE|FLOW)(SEGMENT|FITTING)$/.test(e.n)) {
            one('rough', /^Pset_((Duct|Pipe)SegmentOccurrence|FlowSegment(Duct|Pipe)Segment)$/, 'InteriorRoughnessCoefficient', 'length'); one('factor', /^Pset_PipeFittingTypeCommon$/, 'FittingLossFactor', 'number');
            if (kind === 'OBSTRUCTION' && e.n === 'IFCDUCTFITTING') x.stops = true;
            if (/SEGMENT$/.test(e.n) && drawnBy(e)) x.drawn = true;
          }
          if (e.n === 'IFCAIRTERMINAL' || e.n === 'IFCFLOWTERMINAL') one('design', /^Pset_AirTerminalOccurrence$/, 'AirFlowRate', 'flow');
          if (/^IFC(FAN|DAMPER|AIRTERMINALBOX)$/.test(e.n)) one('nominal', /^Pset_(Fan|Damper|AirTerminalBox)TypeCommon$/, 'NominalAirFlowRate', 'flow');
          if (e.n === 'IFCFAN') one('pressure', /^Pset_FanTypeCommon$/, 'NominalTotalPressure', 'pressure');
          if (e.n === 'IFCDAMPER') one('drop', /^Pset_DamperTypeCommon$/, 'OpenPressureDrop', 'pressure');
          if (e.n === 'IFCVALVE') one('coefficient', /^Pset_ValveTypeCommon$/, 'FlowCoefficient', 'number');
          if (e.n === 'IFCFILTER') { one('nominal', /^Pset_FilterTypeCommon$/, 'NominalFlowrate', 'flow'); one('drop', /^Pset_FilterTypeCommon$/, 'NominalPressureDrop', 'pressure'); put('curve', curveIn(sets, /^Pset_FilterTypeAirParticleFilter$/, 'PressureDropCurve')); }
          if (e.n === 'IFCCOIL') put('curve', curveIn(sets, /^Pset_CoilTypeHydronic$/, 'WaterPressureDropCurve'));
          return Object.keys(x).length ? x : null;
        };
        var PORT = /^Pset_DistributionPortType(Duct|Pipe)$/;
        return { unit: { flow: unit.flow, velocity: unit.velocity }, schema: R.schema,
          ports: each(ask.ports, function (id) {
            var sets = setsOf(id); var x = { flow: valueIn(sets, PORT, 'VolumetricFlowRate', 'flow'), velocity: valueIn(sets, PORT, 'Velocity', 'velocity'), temperature: null };
            var warm = valueIn(sets, PORT, 'Temperature', 'degrees'); if (warm === null) warm = valueIn(sets, PORT, 'DryBulbTemperature', 'degrees'); if (warm !== null) x.temperature = celsius ? warm : warm - 273.15;
            return x.flow === null && x.velocity === null && x.temperature === null ? null : x;
          }),
          parts: each(ask.parts, function (id) { var e = ent(id); return e ? partOf(e) : null; }),
          systems: each(ask.systems, function (id) { return valueIn(setsOf(id), /^Pset_DistributionSystemTypeVentilation$/, 'MaximumVelocity', 'velocity'); }),
          types: ['IFCDUCTSEGMENTTYPE', 'IFCPIPESEGMENTTYPE'].reduce(function (all, cls) {
            return all.concat((S.rootedIndex(f).of(cls) || []).map(function (k) { var id = f.ids[k]; var p = setProfile(materialOf(id)); var z = sizeOf(p); return z ? { id: id, name: text(S.argsOf(f, k)[2]), cls: cls, size: { w: z.w, h: z.h, round: z.round }, wall: wallOf(p) } : null; }).filter(Boolean));
          }, []) };
      };
      /** A body item made of flat faces as its corners in metres and its faces; null for one made in another way. */
      var meshOf = function (id) {
        var e = ent(id); if (!e) return null; var a = e.a;
        if (e.n === 'IFCPOLYGONALFACESET' || e.n === 'IFCTRIANGULATEDFACESET') {
          var list = ent(ref(a[0])); if (!list || !Array.isArray(list.a[0])) return null; var poly = e.n === 'IFCPOLYGONALFACESET'; var by = a[poly ? 3 : 4]; if (!Array.isArray(by)) by = null;
          var faces = poly ? refs(a[2]).map(function (r) { var x = ent(r); return x ? x.a[0] : null; }) : a[3];
          return { pts: list.a[0].map(function (p) { return p.map(function (v) { return (Number(v) || 0) * L; }); }), faces: (Array.isArray(faces) ? faces : []).filter(Array.isArray).map(function (l) { return l.map(function (i) { return (by ? Number(by[Number(i) - 1]) : Number(i)) - 1; }); }) };
        }
        var shells = /^IFC(FACETEDBREP(WITHVOIDS)?)$/.test(e.n) ? [ref(a[0])] : /^IFC(FACE|SHELL)BASEDSURFACEMODEL$/.test(e.n) ? refs(a[0]) : null; if (!shells) return null;
        var pts = []; var at = {}; var out = []; var flat = true;
        shells.map(ent).forEach(function (s) { if (s) refs(s.a[0]).forEach(function (k) {
          var face = ent(k); if (!face || face.n !== 'IFCFACE') { flat = false; return; }
          var bounds = refs(face.a[0]).map(ent).filter(Boolean); var outer = bounds.filter(function (b) { return b.n === 'IFCFACEOUTERBOUND'; });
          // A hole in a face is an edge of its own, seen by what is on its other side.
          (outer.length ? outer.slice(0, 1) : bounds.slice(0, 1)).forEach(function (b) { var loop = ent(ref(b.a[0])); if (!loop || loop.n !== 'IFCPOLYLOOP') { flat = false; return; } out.push(refs(loop.a[0]).map(function (p) { if (at[p] === undefined) { at[p] = pts.length; pts.push(vec(p, [0, 0, 0]).map(function (v) { return v * L; })); } return at[p]; })); });
        }); });
        return flat && out.length ? { pts: pts, faces: out } : null;
      };
      /** What a mapped item does with a place, in metres; null when it is made in a way this does not follow. */
      var mapOf = function (id) {
        var e = ent(id); var map = e ? ent(ref(e.a[0])) : null; var op = e ? ent(ref(e.a[1])) : null; if (!map || !op || !/^IFCCARTESIANTRANSFORMATIONOPERATOR3D/.test(op.n)) return null;
        var g = frame(ref(map.a[0])); var x = unit(vec(ref(op.a[0]), [1, 0, 0])); var y = unit(vec(ref(op.a[1]), [0, 1, 0])); var z = unit(vec(ref(op.a[4]), [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]));
        var o = vec(ref(op.a[2]), [0, 0, 0]).map(function (v) { return v * L; }); var k = num(op.a[3]); if (k === null) k = 1; if (/NONUNIFORM$/.test(op.n) || !x || !y || !z) return null;
        return { rep: ref(map.a[1]), scale: Math.abs(k), of: function (p, way) {
          var d = way ? p : [p[0] - g.o[0], p[1] - g.o[1], p[2] - g.o[2]]; var q = ['x', 'y', 'z'].map(function (n) { return d[0] * g[n][0] + d[1] * g[n][1] + d[2] * g[n][2]; }); var s = way ? 1 : k;
          return [0, 1, 2].map(function (i) { return (way ? 0 : o[i]) + s * (x[i] * q[0] + y[i] * q[1] + z[i] * q[2]); });
        } };
      };
      /** The mouths (data/body-mouths) and the box of some body items, in their own frame, kept for those that many parts share. */
      var bodies = h.bodies || (h.bodies = new Map());
      var bodyOf = function (items, key, depth) {
        if (bodies.has(key)) return bodies.get(key);
        var out = { mouths: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], solid: 0, other: false }; var grow = function (p) { for (var i = 0; i < 3; i++) { out.min[i] = Math.min(out.min[i], p[i]); out.max[i] = Math.max(out.max[i], p[i]); } };
        items.forEach(function (id) {
          var e = ent(id); if (!e) return; var mesh = meshOf(id);
          if (mesh) { mesh.pts.forEach(grow); out.solid++; out.mouths = out.mouths.concat(dataspatiumMouths(mesh.pts, mesh.faces)); return; }
          if (e.n === 'IFCMAPPEDITEM' && depth < 4) {
            var m = mapOf(id); var rep = m ? ent(m.rep) : null; if (!rep) { out.other = true; return; } var got = bodyOf(refs(rep.a[3]), 'rep' + rep.id, depth + 1); out.solid += got.solid; out.other = out.other || got.other;
            if (got.min[0] <= got.max[0]) for (var c = 0; c < 8; c++) grow(m.of([c & 1 ? got.max[0] : got.min[0], c & 2 ? got.max[1] : got.min[1], c & 4 ? got.max[2] : got.min[2]]));
            got.mouths.forEach(function (x) { out.mouths.push({ at: m.of(x.at), way: m.of(x.way, true), w: x.w * m.scale, h: x.h * m.scale, round: x.round, inner: x.inner * m.scale, side: x.side && m.of(x.side, true) }); }); return;
          }
          var it = item(id, 0); out.other = true;
          if (it && it.kind === 'extrusion' && it.profile && it.profile.ring) it.profile.ring.forEach(function (q) { [0, it.depth].forEach(function (d) { grow([0, 1, 2].map(function (k) { return it.frame.o[k] + it.frame.x[k] * (q[0] + it.dir[0] * d) + it.frame.y[k] * (q[1] + it.dir[1] * d) + it.frame.z[k] * it.dir[2] * d; })); }); });
        });
        bodies.set(key, out); return out;
      };
      /** The body items of an element, as shapeOf takes them. */
      var bodyItems = function (id) { var s = shapeOf(id); return s && s.placement ? { s: s, ids: s.items.map(function (x) { return x.id; }) } : null; };
      /** An element's mouths and box in the model's coordinates: the box in the element's own frame. */
      var mouthsAt = function (id) {
        var b = bodyItems(id); if (!b || !b.ids.length) return null; var got = bodyOf(b.ids, 'el' + id, 0); if (got.min[0] > got.max[0]) return null; var f0 = b.s.placement;
        var to = function (p, way) { return [0, 1, 2].map(function (k) { return (way ? 0 : f0.o[k]) + f0.x[k] * p[0] + f0.y[k] * p[1] + f0.z[k] * p[2]; }); };
        return { placement: f0, min: got.min, max: got.max, mouths: got.mouths.map(function (x) { return { at: to(x.at), way: to(x.way, true), w: tidy(x.w), h: tidy(x.h), round: x.round, inner: tidy(x.inner) }; }) };
      };
      /**
       * A straight pipe or duct drawn as surfaces (P-1757): its two mouths of one size opposite each other, when nothing of the body
       * is outside what is between them; null for another body.
       */
      var straightOf = function (id) {
        var b = bodyItems(id); if (!b || !b.ids.length) return null; var got = bodyOf(b.ids, 'el' + id, 0); if (got.solid !== 1 || got.other) return null; var best = null; var ms = got.mouths;
        // The sides of a round pipe are narrow rectangles, so a pair of circles goes first; of a duct's sides those farthest apart are its ends, when it is longer than wide.
        if (ms.some(function (m) { return m.round; })) ms = ms.filter(function (m) { return m.round; });
        for (var i = 0; i < ms.length; i++) for (var j = i + 1; j < ms.length; j++) {
          var p = ms[i]; var q = ms[j]; var d = [0, 1, 2].map(function (k) { return q.at[k] - p.at[k]; }); var far = Math.hypot(d[0], d[1], d[2]); if (far < 0.001 || p.round !== q.round) continue; var u = d.map(function (v) { return v / far; });
          var along = function (v) { return Math.abs(v[0] * u[0] + v[1] * u[1] + v[2] * u[2]); };
          if (along(p.way) < 0.999 || along(q.way) < 0.999 || Math.abs(p.w - q.w) > 0.02 * p.w || Math.abs(p.h - q.h) > 0.02 * p.h) continue; if (!p.round && far <= p.w) continue; if (!best || (p.round && p.w > best.p.w * 1.01) || ((!p.round || p.w > best.p.w * 0.99) && far > best.far)) best = { p: p, q: q, u: u, far: far };
        }
        if (!best) return null; var u0 = best.u; var o = best.p.at; var reach = best.p.round ? best.p.w / 2 : Math.hypot(best.p.w, best.p.h) / 2;
        // The body's box may reach no farther than the pipe between its mouths does.
        for (var k = 0; k < 3; k++) { var r = reach * (best.p.round ? Math.sqrt(Math.max(0, 1 - u0[k] * u0[k])) : 1) + 0.002; if (got.min[k] < Math.min(o[k], o[k] + u0[k] * best.far) - r || got.max[k] > Math.max(o[k], o[k] + u0[k] * best.far) + r) return null; }
        var side = best.p.side || unit(Math.abs(u0[2]) < 0.9 ? [-u0[1], u0[0], 0] : [1 - u0[0] * u0[0], -u0[0] * u0[1], -u0[0] * u0[2]]); var c = [u0[1] * side[2] - u0[2] * side[1], u0[2] * side[0] - u0[0] * side[2], u0[0] * side[1] - u0[1] * side[0]];
        return { size: { w: tidy(best.p.w), h: tidy(best.p.h), round: best.p.round }, wall: best.p.inner ? tidy((best.p.w - best.p.inner) / 2) : 0, reach: reach, item: { kind: 'extrusion', dir: [0, 0, 1], depth: best.far, frame: { o: o, x: side, y: c, z: u0 } } };
      };
      /**
       * A pipe's, a duct's or a cable's own measures: its cross-section, out of its material's profile (its own before its type's) or
       * else out of its body, and the body's pieces along the middle of the profile, as data/run-line reads them, or where a disk
       * swept along a line begins and ends, with the corners between them (`path`) when the line is straight pieces and arcs.
       */
      var runOf = function (id) {
        var s = shapeOf(id);
        if (!s) return null;
        var type = related(id, 'IFCRELDEFINESBYTYPE', 4, 5)[0] || null;
        var items = s.items.length === 1 && s.items[0].kind === 'mapped' && s.items[0].still ? s.items[0].items : s.items;
        var own = setProfile(materialOf(id)); if (!sizeOf(own)) own = type ? setProfile(materialOf(type)) : null;
        var said = sizeOf(own);
        var first = items[0]; var disk = items.length === 1 && first.kind === 'disk' ? first : null;
        var body = disk && disk.radius > 0 ? { w: tidy(2 * disk.radius), h: tidy(2 * disk.radius), round: true, mid: [0, 0] } : first && first.profile ? sizeOf(first.profile) : null;
        var drawn = !body && items.length === 1 && /^(brep|mesh|surface|mapped)$/.test(first.kind) ? straightOf(id) : null;
        if (drawn) return { size: said ? { w: said.w, h: said.h, round: said.round } : drawn.size, wall: said ? wallOf(own) : drawn.wall, reach: drawn.reach, placement: s.placement, items: [drawn.item], ends: null };
        var size = said || body;
        var ends = disk && s.placement ? endsOf(ref(ent(disk.id).a[0]), 0) : null; var f0 = s.placement;
        var drawnBy = disk && ent(disk.id); var way = ends && !num(drawnBy.a[5]) ? cornersOf(ref(drawnBy.a[0]), 0) : null;
        // Only a part of the curve may be swept: then its corners say nothing of where the body is.
        if (way && (num(drawnBy.a[3]) || (num(drawnBy.a[4]) !== null && !(ent(ref(drawnBy.a[0])).n === 'IFCPOLYLINE' && num(drawnBy.a[4]) === way.length - 1)))) way = null;
        var inWorld = function (p) { return [0, 1, 2].map(function (k) { return f0.o[k] + f0.x[k] * p[0] + f0.y[k] * p[1] + f0.z[k] * p[2]; }); };
        /** Whether the body has one section all the way, as a bend has and a transition or a tee has not. */
        var even = !!disk || (!!body && items.every(function (it) { var z = it.tapered ? null : sizeOf(it.profile); return !!z && z.round === body.round && Math.abs(z.w - body.w) < 1e-4 && Math.abs(z.h - body.h) < 1e-4; }));
        return Object.assign(way ? { path: way.map(inWorld) } : {}, { size: size && { w: size.w, h: size.h, round: size.round }, even: even, wall: wallOf(said ? own : first && first.profile), reach: body ? Math.hypot(body.w, body.h) / 2 : 0, placement: f0,
          items: items.map(function (it) {
            if (it.kind !== 'extrusion') return { kind: it.kind, angle: it.angle };
            var own = sizeOf(it.profile); var m = (own && own.mid) || [0, 0]; var g = it.frame;
            return { kind: it.kind, dir: it.dir, depth: it.depth, frame: { o: [0, 1, 2].map(function (k) { return g.o[k] + g.x[k] * m[0] + g.y[k] * m[1]; }), x: g.x, y: g.y, z: g.z } };
          }),
          ends: ends && ends.map(inWorld) });
      };
      if (msg.runs) return msg.runs.map(function (id) { return [Number(id), runOf(Number(id))]; });
      if (msg.mouths) return msg.mouths.map(function (id) { return [Number(id), mouthsAt(Number(id))]; });
      if (msg.flows) return flowsOf(msg.flows);
      if (msg.electric) return electricOf(msg.electric);
      if (msg.sounds) return soundOf(msg.sounds);
      if (msg.ports) return msg.ports.map(function (id) { return [Number(id), portOf(Number(id))]; });
      // The bars in each element's own body: [id, number], 0 for one without a body.
      if (msg.bars) return msg.bars.map(function (id) {
        var e = ent(Number(id)); var ps = e ? ent(ref(e.a[6])) : null; var n = 0;
        refs(ps ? ps.a[2] : null).map(ent).forEach(function (rep) { if (rep && (/^body$/i.test(text(rep.a[1])) || (!text(rep.a[1]) && !/curve|axis|box/i.test(text(rep.a[2]))))) n = Math.max(n, barsOf(refs(rep.a[3]), 0)); });
        return [Number(id), n];
      });
      var facts = factsOf(Number(msg.element));
      if (!facts) throw new Error('no element #' + msg.element);
      // A curtain wall's grid: its own, or that of the curtain wall the element is a part of.
      var cw = /^IfcCurtainWall/.test(facts.type) ? facts : facts.wholeType === 'IfcCurtainWall' ? factsOf(facts.whole) : null;
      if (cw) facts.curtain = { id: cw.id, guid: cw.guid, name: cw.name, placement: cw.placement, plane: cw.plane, count: cw.parts.length, types: plateTypes(), parts: cw.parts.slice(0, MOST_PARTS).map(function (p) {
        var s = shapeOf(p); if (!s) return null;
        var t = related(p, 'IFCRELDEFINESBYTYPE', 4, 5)[0] || null; s.typeId = t; s.typeName = t && ent(t) ? text(ent(t).a[2]) : '';
        return s;
      }).filter(Boolean) };
      facts.unit = L;
      return facts;
    }
    self.IfcStepShape = { answer: answer };
  }

  D.define('data/ifc-shape', ['data/body-mouths'], (mouths) => ({ workerSource: () => '\n' + mouths.source + D.workers.functionSource(dataspatiumIfcShapeWorker) }));
})();
