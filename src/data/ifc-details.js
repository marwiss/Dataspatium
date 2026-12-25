// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's file says that its tables do not hold, read in data/ifc-step's worker from the file held by its key:
 *
 * - `alignments`: IfcAlignment (P-82) as its design parameters: the horizontal, vertical and cant segments in order, the placement
 *   and the referents that give the stations. data/alignment makes the line of them.
 * - `layers`: the presentation layers (IfcPresentationLayerAssignment, P-83) with the elements whose shape lies on them.
 * - `boundaries`: the plot's closed property boundaries (IfcAnnotation, P-983) with their names and corners.
 * - `bounds`: the space boundaries of a room or of an element (IfcRelSpaceBoundary, P-83) with their level (first, 2a, 2b), side
 *   and area, and their outlines in the model's coordinates.
 *
 * - `wallfacts`: whether each wall is external and bears load, the hands of doors and windows, and the types (P-2446).
 * - `likeness`: the material and the attributes of its class that each part of an assembly has, for comparing assemblies of a type (P-2446).
 * - `along`: the line each product stands along (IfcRelPositions, P-1935), and where the products asked for are placed, and the stretch of a line each of them is swept along (Väg 15).
 * - `drawn`: the drawn curve of each alignment in plan and profile, segment by segment (P-1937).
 * - `sweptall`: every element swept along a line, with its class and how far to the line's left it lies; the courses of a pavement as the pavement (Väg 30).
 * - `sweeps`: the layers of roads swept along a line, their outlines along it, and the layers that are not (P-1958).
 * - `followers`: what lies along one alignment: swept with its outlines, placed, the markings on it with their faces, its pavements and junctions, and what cannot be read so (P-2203).
 * - `roadparts`: the roads and railways with their parts, their design speed and the objects in them (P-1935), what lies outside them all (P-1936), and their design facts (P-1947).
 *
 * Lengths are in metres, angles in radians, points in the model's coordinates (Z up). The worker part stands alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcDetailsWorker() {
    'use strict';
    var S = self.IfcStepGraph;
    /** The most outlines given for drawing; the areas are of all. */
    var MOST = 5000;

    function answer(h, msg) {
      var f = h.f; var ix = S.index(h); var units = S.projectUnits(f, S.rootedIndex(f).of); var L = units.factors.LENGTHUNIT || 1; var A = units.angle || 1;
      var tidy = function (v) { return Math.round(v * 1e6) / 1e6 || 0; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return (Array.isArray(v) ? v : v ? [v] : []).map(ref).filter(function (x) { return x !== null; }); };
      var num = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'number' && isFinite(v) ? v : null; };
      var len = function (v) { v = num(v); return v === null ? null : v * L; };
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' ? v.trim() : ''; };
      var word = function (v) { if (v && v.t !== undefined) v = v.v; return v && v.e !== undefined ? String(v.e).toUpperCase() : ''; };
      var ent = function (id) { var k = id === null || id === undefined ? -1 : S.indexOfId(f, id); return k === undefined || k < 0 ? null : { id: Number(id), k: k, n: f.typeNames[f.types[k]], a: S.argsOf(f, k) }; };
      var from = function (id) {
        var k = S.indexOfId(f, id); var out = []; var seen = {};
        if (k === undefined || k < 0) return out;
        for (var i = ix.inStart[k]; i < ix.inStart[k + 1]; i++) { var j = ix.from[i]; if (!seen[j]) { seen[j] = 1; out.push({ id: f.ids[j], n: f.typeNames[f.types[j]] }); } }
        return out;
      };
      /** The other side of the relationships of a class that hold the id at `mine`, in the file's order. */
      var related = function (id, name, mine, other) {
        var out = [];
        from(id).forEach(function (r) { if (r.n === name) { var a = ent(r.id).a; if (refs(a[mine]).indexOf(Number(id)) >= 0) out = out.concat(refs(a[other])); } });
        return out;
      };
      var label = function (id) { var e = ent(id); return e ? { id: e.id, guid: text(e.a[0]), name: text(e.a[2]), cls: S.className(e.n) } : null; };
      var vec = function (r) { var e = ent(r); var c = e ? e.a[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
      var frame = function (id) {
        var e = ent(id);
        if (!e) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var o = vec(ref(e.a[0])) || [0, 0, 0];
        if (e.n === 'IFCAXIS2PLACEMENT2D') { var q = unit(vec(ref(e.a[1])) || [1, 0, 0]) || [1, 0, 0]; return { o: o, x: q, y: [-q[1], q[0], 0], z: [0, 0, 1] }; }
        var z = unit(vec(ref(e.a[1])) || [0, 0, 1]) || [0, 0, 1]; var r = vec(ref(e.a[2])) || (Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2]; var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || [0, 1, 0];
        return { o: o, x: x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z: z };
      };
      var put = function (m, p) { return m ? [0, 1, 2].map(function (i) { return m.o[i] + m.x[i] * p[0] + m.y[i] * p[1] + m.z[i] * (p[2] || 0); }) : p; };

      // ---- space boundaries ----------------------------------------------------------------------------------------------------
      /** A curve's points in its own plane or space, in the file's unit; null for a curve that is not made of straight lines. */
      function curve(id, depth) {
        var e = ent(id);
        if (!e || depth > 8) return null;
        if (e.n === 'IFCPOLYLINE') return refs(e.a[0]).map(vec).filter(Boolean);
        if (e.n === 'IFCINDEXEDPOLYCURVE') {
          var list = ent(ref(e.a[0])); var arcs = (Array.isArray(e.a[1]) ? e.a[1] : []).some(function (s) { return s && s.t === 'IFCARCINDEX'; });
          return list && Array.isArray(list.a[0]) && !arcs ? list.a[0].map(function (p) { return [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]; }) : null;
        }
        if (e.n === 'IFCCOMPOSITECURVE' || e.n === 'IFCBOUNDARYCURVE' || e.n === 'IFCOUTERBOUNDARYCURVE' || e.n === 'IFCCOMPOSITECURVEONSURFACE' || e.n === 'IFC2DCOMPOSITECURVE') {
          var all = []; var parts = refs(e.a[0]);
          for (var i = 0; i < parts.length; i++) {
            var s = ent(parts[i]); var p = s ? curve(ref(s.a[2]), depth + 1) : null;
            if (!p) return null;
            all = all.concat(word(s.a[1]) === 'F' ? p.slice().reverse() : p);
          }
          return all;
        }
        return null;
      }
      function ringOf(points) {
        var out = []; var apart = function (p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-9; };
        (points || []).forEach(function (p) { if (!out.length || apart(p, out[out.length - 1])) out.push(p); });
        if (out.length > 1 && !apart(out[0], out[out.length - 1])) out.pop();
        return out.length > 2 ? out : null;
      }
      function areaOf(ring) {
        var n = [0, 0, 0]; var o = ring[0];
        for (var i = 1; i + 1 < ring.length; i++) {
          var u = [ring[i][0] - o[0], ring[i][1] - o[1], ring[i][2] - o[2]]; var v = [ring[i + 1][0] - o[0], ring[i + 1][1] - o[1], ring[i + 1][2] - o[2]];
          n[0] += u[1] * v[2] - u[2] * v[1]; n[1] += u[2] * v[0] - u[0] * v[2]; n[2] += u[0] * v[1] - u[1] * v[0];
        }
        return Math.hypot(n[0], n[1], n[2]) / 2;
      }
      /** The faces of a boundary's surface: {rings, area} in the room's own frame and the file's unit; null for one not read. */
      function surface(id) {
        var e = ent(id);
        if (!e) return null;
        if (e.n === 'IFCCURVEBOUNDEDPLANE') {
          var plane = ent(ref(e.a[0])); var m = frame(plane ? ref(plane.a[0]) : null);
          var outer = ringOf(curve(ref(e.a[1]), 0)); if (!outer) return null;
          var inner = refs(e.a[2]).map(function (x) { return ringOf(curve(x, 0)); }).filter(Boolean);
          return { rings: [outer].concat(inner).map(function (r) { return r.map(function (p) { return put(m, p); }); }), area: areaOf(outer) - inner.reduce(function (sum, r) { return sum + areaOf(r); }, 0) };
        }
        if (e.n === 'IFCSURFACEOFLINEAREXTRUSION') {
          var profile = ent(ref(e.a[0])); var line = profile ? curve(ref(profile.a[2]), 0) : null; var at = frame(ref(e.a[1])); var dir = unit(vec(ref(e.a[2])) || [0, 0, 1]); var depth = num(e.a[3]);
          if (!line || line.length < 2 || !dir || !depth) return null;
          var up = function (p) { return [p[0] + dir[0] * depth, p[1] + dir[1] * depth, p[2] + dir[2] * depth]; };
          var ring = ringOf(line.concat(line.map(up).reverse())); if (!ring) return null;
          var sum = 0;
          for (var i = 1; i < line.length; i++) sum += areaOf([line[i - 1], line[i], up(line[i]), up(line[i - 1])]);
          return { rings: [ring.map(function (p) { return put(at, p); })], area: sum };
        }
        if (e.n === 'IFCFACEBASEDSURFACEMODEL' || e.n === 'IFCSHELLBASEDSURFACEMODEL') {
          var rings = []; var total = 0;
          refs(e.a[0]).forEach(function (set) {
            refs((ent(set) || { a: [[]] }).a[0]).forEach(function (face) {
              var list = refs((ent(face) || { a: [[]] }).a[0]).map(ent).filter(Boolean); var marked = list.some(function (b) { return b.n === 'IFCFACEOUTERBOUND'; });
              list.forEach(function (b, no) {
                var loop = ent(ref(b.a[0])); var r = loop && loop.n === 'IFCPOLYLOOP' ? ringOf(refs(loop.a[0]).map(vec).filter(Boolean)) : null;
                if (r) { rings.push(r); total += ((marked ? b.n === 'IFCFACEOUTERBOUND' : no === 0) ? 1 : -1) * areaOf(r); }
              });
            });
          });
          return rings.length ? { rings: rings, area: total } : null;
        }
        return null;
      }
      function bounds(id) {
        var out = []; var drawn = 0;
        from(id).forEach(function (r) {
          if (!/^IFCRELSPACEBOUNDARY/.test(r.n)) return;
          var a = ent(r.id).a; var space = ref(a[4]); var thing = ref(a[5]);
          if (space !== Number(id) && thing !== Number(id)) return;
          // The levels have classes of their own since IFC4; before, and in many files still, the Name says 2ndLevel and the Description 2a or 2b.
          var says = (text(a[2]) + ' ' + text(a[3])).toLowerCase();
          var level = /2NDLEVEL$/.test(r.n) || /2nd|\b2[ab]\b/.test(says) ? 2 : /1STLEVEL$/.test(r.n) || /1st/.test(says) ? 1 : 0;
          var twin = r.n === 'IFCRELSPACEBOUNDARY2NDLEVEL' ? ref(a[10]) : null;
          var geometry = ent(ref(a[6])); var got = geometry && geometry.n === 'IFCCONNECTIONSURFACEGEOMETRY' ? surface(ref(geometry.a[0])) : null;
          var room = ent(space); var m = got && room ? S.placementMatrix(f, room.a[5]) : null;
          var one = { id: r.id, level: level, type: level !== 2 ? '' : /\b2b\b/.test(says) ? '2b' : /\b2a\b/.test(says) || twin !== null ? '2a' : '', side: word(a[8]), virtual: word(a[7]) === 'VIRTUAL',
            space: label(space), element: thing === null ? null : label(thing), twin: twin, area: got ? tidy(got.area * L * L) : null, rings: [] };
          if (got && m && drawn < MOST) one.rings = got.rings.map(function (ring) { drawn++; return ring.map(function (p) { return put(m, p).map(function (v) { return tidy(v * L); }); }); });
          out.push(one);
        });
        return { bounds: out };
      }

      // ---- presentation layers -------------------------------------------------------------------------------------------------
      /** What a shape's part is never read upwards through to the element: styles, layers, relationships. */
      var STOP = /^IFC(REL|STYLED|PRESENTATIONLAYER|MATERIAL|SHAPEASPECT|INDEXEDCOLOURMAP|OWNERHISTORY)/;
      function layers() {
        var out = []; var kind = {};
        for (var k = 0; k < f.count; k++) {
          var n = f.typeNames[f.types[k]];
          if (n !== 'IFCPRESENTATIONLAYERASSIGNMENT' && n !== 'IFCPRESENTATIONLAYERWITHSTYLE') continue;
          var a = S.argsOf(f, k); var seen = {}; var ids = [];
          var queue = refs(a[2]).map(function (x) { return S.indexOfId(f, x); }).filter(function (x) { return x >= 0; });
          queue.forEach(function (x) { seen[x] = 1; });
          for (var q = 0; q < queue.length; q++) {
            var at = queue[q];
            for (var i = ix.inStart[at]; i < ix.inStart[at + 1]; i++) {
              var j = ix.from[i]; var t = f.types[j]; var name = f.typeNames[t];
              if (seen[j]) continue;
              seen[j] = 1;
              // 0 left alone, 1 a part of a shape, 2 rooted: the element, whose type's shape is found through what maps it.
              if (kind[t] === undefined) kind[t] = STOP.test(name) ? 0 : f.b[f.starts[j] + 1] === 39 && f.b[f.starts[j] + 24] === 39 ? (/(TYPE|STYLE)$/.test(name) ? 0 : 2) : 1;
              if (kind[t] === 2) ids.push(f.ids[j]); else if (kind[t] === 1) queue.push(j);
            }
          }
          out.push({ id: f.ids[k], name: text(a[0]), description: text(a[1]), identifier: text(a[3]), elements: ids,
            // LayerOn and LayerFrozen: how the program that wrote the file showed the layer; null when the file does not say.
            on: n === 'IFCPRESENTATIONLAYERWITHSTYLE' ? word(a[4]) !== 'F' && word(a[5]) !== 'T' : null });
        }
        return { layers: out };
      }

      // ---- alignments ----------------------------------------------------------------------------------------------------------
      function propertiesOf(id) {
        var out = {};
        related(id, 'IFCRELDEFINESBYPROPERTIES', 4, 5).forEach(function (set) {
          var e = ent(set);
          if (e && e.n === 'IFCPROPERTYSET') refs(e.a[4]).forEach(function (p) { var x = ent(p); if (x && x.n === 'IFCPROPERTYSINGLEVALUE') out[text(x.a[0])] = x.a[2]; else if (x && x.n === 'IFCPROPERTYENUMERATEDVALUE') out[text(x.a[0])] = Array.isArray(x.a[2]) ? x.a[2][0] : x.a[2]; });
        });
        return out;
      }
      var nestedOf = function (id) { return related(id, 'IFCRELNESTS', 4, 5).map(ent).filter(Boolean); };
      function segments(whole, name) {
        return !whole ? [] : nestedOf(whole.id).map(function (x) { var d = x.n === 'IFCALIGNMENTSEGMENT' ? ent(ref(x.a[7])) : null; return d && d.n === name ? d.a : null; }).filter(Boolean);
      }
      /** What an IfcReferent of these kinds says of the road (core 1.109.0's set_line_events): the set and the property of its value, and of its transition. */
      var EVENTS = { SUPERELEVATIONEVENT: ['superelevation', 'Superelevation', 'TransitionSuperelevation'], WIDTHEVENT: ['width', 'NominalWidth', 'TransitionWidth'] };
      /** Where a curve at distances from another lies (IfcPointByDistanceExpression): [distance, to the left, up] in metres; null when the distance is no length. */
      function offsets(c) {
        var rows = refs(c.a[1]).map(ent).map(function (p) { return p && p.n === 'IFCPOINTBYDISTANCEEXPRESSION' && !(p.a[0] && p.a[0].t === 'IFCPARAMETERVALUE') && num(p.a[0]) !== null ? [len(p.a[0]), len(p.a[1]) || 0, len(p.a[2]) || 0] : null; });
        return rows.length && rows.every(Boolean) ? rows.sort(function (x, y) { return x[0] - y[0]; }) : null;
      }
      /**
       * The curves an alignment is drawn with, and those they lie on; an edge is one offset from another line's, with its side as the Tag.
       * `offset`: any curve at distances from another, `points`: one of straight pieces, in the alignment's own frame and the file's unit.
       */
      function curvesOf(a) {
        var shape = ent(ref(a[6])); var own = []; var edge = null; var offset = null; var points = null;
        (shape ? refs(shape.a[2]) : []).forEach(function (rep) {
          var r = ent(rep);
          (r ? refs(r.a[3]) : []).forEach(function (item) {
            for (var c = ent(item), n = 0; c && n < 4; n++) {
              if (!n && !points) points = curve(c.id, 0);
              if (c.n === 'IFCOFFSETCURVEBYDISTANCES') { var at = offsets(c); if (at && !offset) offset = { basis: ref(c.a[0]), at: at }; var side = text(c.a[2]); if (side === 'LEFT' || side === 'RIGHT') edge = { side: side, basis: ref(c.a[0]) }; }
              own.push(c.id); c = c.n === 'IFCGRADIENTCURVE' || c.n === 'IFCSEGMENTEDREFERENCECURVE' ? ent(ref(c.a[2])) : null;
            }
          });
        });
        return { own: own, edge: edge, offset: offset, points: points && points.length > 1 ? points : null };
      }
      function alignmentOf(id) {
        var a = ent(id).a; var nested = nestedOf(id); var m = S.placementMatrix(f, a[5]);
        var part = function (name) { return nested.filter(function (x) { return x.n === name; })[0] || null; };
        var plan = part('IFCALIGNMENTHORIZONTAL'); var shared = null;
        if (!plan) {
          // A profile of its own along another alignment's line in plan: the alignment it is a part of holds that line.
          var parent = related(id, 'IFCRELAGGREGATES', 5, 4).map(ent).filter(function (x) { return x && x.n === 'IFCALIGNMENT'; })[0];
          plan = parent ? nestedOf(parent.id).filter(function (x) { return x.n === 'IFCALIGNMENTHORIZONTAL'; })[0] || null : null;
          if (plan) shared = text(parent.a[2]) || '#' + parent.id;
        }
        var curvature = function (v) { v = num(v); return v ? 1 / (v * L) : 0; };
        var cant = part('IFCALIGNMENTCANT'); var had = {};
        var points = nested.concat(related(id, 'IFCRELPOSITIONS', 4, 5).map(ent).filter(Boolean)).filter(function (r) { if (r.n !== 'IFCREFERENT' || had[r.id]) return false; had[r.id] = 1; return true; });
        var crosses = function (r) { return word(r.a[7]) === 'INTERSECTION' && len(propertiesOf(r.id).Station) === null; };
        var distance = function (r) { var place = ent(ref(r.a[5])); var on = place && place.n === 'IFCLINEARPLACEMENT' ? ent(ref(place.a[1])) : null; var point = on ? ent(ref(on.a[0])) : null; return point && point.n === 'IFCPOINTBYDISTANCEEXPRESSION' ? len(point.a[0]) : null; };
        return { id: Number(id), guid: text(a[0]), name: text(a[2]), description: text(a[3]), shared: shared, gauge: cant ? len(cant.a[7]) : null,
          // placed: false for a placement the reader cannot follow, whose line is then given in its own coordinates.
          frame: m ? { o: m.o.map(function (v) { return v * L; }), x: m.x, y: m.y, z: m.z } : null, placed: ref(a[5]) === null || !!m,
          horizontal: segments(plan, 'IFCALIGNMENTHORIZONTALSEGMENT').map(function (s) {
            var p = vec(ref(s[2])) || [0, 0, 0];
            return { x: p[0] * L, y: p[1] * L, direction: (num(s[3]) || 0) * A, k0: curvature(s[4]), k1: curvature(s[5]), length: len(s[6]) || 0, centre: len(s[7]), type: word(s[8]) };
          }),
          vertical: segments(part('IFCALIGNMENTVERTICAL'), 'IFCALIGNMENTVERTICALSEGMENT').map(function (s) {
            return { from: len(s[2]) || 0, length: len(s[3]) || 0, height: len(s[4]) || 0, g0: num(s[5]) || 0, g1: num(s[6]) || 0, type: word(s[8]) };
          }),
          cant: segments(cant, 'IFCALIGNMENTCANTSEGMENT').map(function (s) {
            var end = function (v, start) { v = len(v); return v === null ? len(start) || 0 : v; };
            return { from: len(s[2]) || 0, length: len(s[3]) || 0, left0: len(s[4]) || 0, left1: end(s[5], s[4]), right0: len(s[6]) || 0, right1: end(s[7], s[6]), type: word(s[8]) };
          }),
          // The referents nested in or positioned along the line: the station (Pset_Stationing) and the distance along the line.
          referents: points.filter(function (r) { return !EVENTS[word(r.a[7])] && !crosses(r); }).map(function (r) {
            var p = propertiesOf(r.id);
            return { id: r.id, name: text(r.a[2]), kind: word(r.a[7]), station: len(p.Station), incoming: len(p.IncomingStation), falling: word(p.HasIncreasingStation) === 'F', at: distance(r) };
          }),
          // Where a junction lies on the line: an IfcReferent INTERSECTION without a station of its own (the core's mark_junction).
          junctions: points.filter(crosses).map(function (r) { return { id: r.id, name: text(r.a[2]), at: distance(r) }; }),
          // Where the crossfall (a ratio) and the width (metres) change along the line, as data/line-events has them.
          events: points.filter(function (r) { return EVENTS[word(r.a[7])]; }).map(function (r) {
            var p = propertiesOf(r.id); var k = EVENTS[word(r.a[7])]; var side = p.Side; var change = p[k[2]];
            return { id: r.id, name: text(r.a[2]), kind: k[0], distance: distance(r), side: text(side).toUpperCase(), value: k[0] === 'width' ? len(p[k[1]]) : num(p[k[1]]), transition: text(change).toUpperCase() || null };
          }).sort(function (x, y) { return (x.distance || 0) - (y.distance || 0); }) };
      }
      function alignments() {
        var out = [];
        for (var k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === 'IFCALIGNMENT') out.push(alignmentOf(f.ids[k]));
        // A road's edge says which line it follows (`edge`), and that line which edges it has.
        var drawn = out.map(function (x) { return curvesOf(ent(x.id).a); });
        out.forEach(function (x) { x.edges = []; });
        out.forEach(function (x, i) {
          // A line without a design of its own is drawn as its curve lies: at distances from another line, or through its points.
          x.offset = null; x.space = null;
          if (!x.horizontal.length) {
            var o = drawn[i].offset; var base = o ? drawn.findIndex(function (y, j) { return out[j].horizontal.length > 0 && y.own.indexOf(o.basis) >= 0; }) : -1;
            if (base >= 0) x.offset = { of: out[base].id, name: out[base].name || '#' + out[base].id, at: o.at };
            else if (drawn[i].points) x.space = drawn[i].points.map(function (p) { return put(x.frame, p.map(function (v) { return v * L; })); });
          }
          var e = drawn[i].edge; var at = e ? drawn.findIndex(function (y) { return !y.edge && y.own.indexOf(e.basis) >= 0; }) : -1;
          x.edge = at < 0 ? null : { side: e.side, line: out[at].name || '#' + out[at].id };
          if (at >= 0) out[at].edges.push({ side: e.side, name: x.name });
        });
        // Elements swept along a line with a cant, which the 3D view draws without the lean (engines/ifc/ground-voids).
        var swept = 0;
        for (var i = 0; i < f.count; i++) {
          if (f.typeNames[f.types[i]] !== 'IFCSECTIONEDSOLIDHORIZONTAL') continue;
          var along = ent(ref(S.argsOf(f, i)[0]));
          if (along && along.n === 'IFCSEGMENTEDREFERENCECURVE') swept++;
        }
        return { alignments: out, swept: swept };
      }

      // ---- a road's layers -----------------------------------------------------------------------------------------------------
      /** Each IfcCourse and IfcPavement with its outlines across the line they are swept along: `points` [plus to the left, up] at `at` along it. `left`: those with a shape that is not read so, with why. */
      function sweeps() {
        var out = []; var left = []; var lines = {}; var near = function (m, n) { return ['o', 'x', 'y', 'z'].every(function (k) { return m[k].every(function (v, i) { return Math.abs(v - n[k][i]) < 1e-6; }); }); }; var none = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var bodies = function (a) { var shape = ent(ref(a[6])); return shape ? refs(shape.a[2]).map(ent).filter(function (r) { return r && r.n === 'IFCSHAPEREPRESENTATION'; }) : []; };
        for (var k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === 'IFCALIGNMENT') { var own = S.argsOf(f, k); bodies(own).forEach(function (r) { refs(r.a[3]).forEach(function (i) { lines[i] = { id: f.ids[k], place: ref(own[5]) === null ? none : S.placementMatrix(f, own[5]) }; }); }); }
        /** One solid's line and outlines, or why not. */
        var solid = function (e, m) {
          var line = ent(ref(e.a[0])); var on = refs(e.a[2]); var rings = refs(e.a[1]); if (line && line.n === 'IFCSEGMENTEDREFERENCECURVE') return { why: 'cant' };
          var along = line && line.n === 'IFCGRADIENTCURVE' ? lines[line.id] : null; if (!along || on.length !== rings.length || rings.length < 2) return { why: 'shape' }; if (!m || !along.place || !near(m, along.place)) return { why: 'place' };
          var cuts = rings.map(function (r, i) {
            var profile = ent(r); var place = ent(on[i]); var at = place && place.n === 'IFCAXIS2PLACEMENTLINEAR' && ref(place.a[1]) === null && ref(place.a[2]) === null ? ent(ref(place.a[0])) : null;
            if (!at || at.n !== 'IFCPOINTBYDISTANCEEXPRESSION' || (at.a[0] && at.a[0].t === 'IFCPARAMETERVALUE') || num(at.a[3])) return null;
            var points = profile && profile.n === 'IFCARBITRARYCLOSEDPROFILEDEF' ? curve(ref(profile.a[2]), 0) : null; if (!points) return null; points = points.slice(); var a = points[0]; var b = points[points.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) * L < 1e-6) points.pop();
            var off = len(at.a[1]) || 0; var up = len(at.a[2]) || 0; return points.length < 3 || len(at.a[0]) === null ? null : { at: tidy(len(at.a[0])), points: points.map(function (p) { return [tidy(p[0] * L + off), tidy(p[1] * L + up)]; }) };
          });
          return cuts.every(function (c, i) { return c && c.points.length === cuts[0].points.length && (!i || c.at >= cuts[i - 1].at); }) ? { line: along.id, sections: cuts } : { why: 'shape' };
        };
        for (var i = 0; i < f.count; i++) {
          var n = f.typeNames[f.types[i]]; if (n !== 'IFCCOURSE' && n !== 'IFCPAVEMENT') continue; var el = S.argsOf(f, i); var parts = bodies(el).filter(function (r) { return text(r.a[1]) === 'Body'; }).reduce(function (all, r) { return all.concat(refs(r.a[3])); }, []).map(ent).filter(Boolean); if (!parts.length) continue;
          var m = ref(el[5]) === null ? none : S.placementMatrix(f, el[5]); var name = text(el[2]) || S.className(n); var got = parts.map(function (e) { return e.n === 'IFCSECTIONEDSOLIDHORIZONTAL' ? solid(e, m) : { why: 'shape' }; }); var bad = got.filter(function (x) { return x.why; })[0];
          if (bad) left.push({ why: bad.why, name: name }); got.forEach(function (x) { if (!x.why) out.push({ id: Number(f.ids[i]), guid: text(el[0]), name: name, line: Number(x.line), sections: x.sections }); });
        }
        return { sweeps: out, left: left };
      }

      // ---- roads and railways --------------------------------------------------------------------------------------------------
      function along(ids) {
        var out = []; var had = {};
        /** The alignment a relationship's positioning element is, or the one the station is nested in or positioned by. */
        var lineOf = function (id) {
          var e = ent(id); if (!e || e.n === 'IFCALIGNMENT') return e ? e.id : null;
          return e.n !== 'IFCREFERENT' ? null : related(id, 'IFCRELNESTS', 5, 4).concat(related(id, 'IFCRELPOSITIONS', 5, 4)).filter(function (x) { return (ent(x) || {}).n === 'IFCALIGNMENT'; })[0] || null;
        };
        for (var k = 0; k < f.count; k++) {
          if (f.typeNames[f.types[k]] !== 'IFCRELPOSITIONS') continue;
          var a = S.argsOf(f, k); var line = lineOf(ref(a[4]));
          if (line !== null) refs(a[5]).forEach(function (id) { if (!had[id]) { had[id] = 1; out.push([Number(id), Number(line)]); } });
        }
        // What is asked for and is part of a whole stands along the line its whole does, such as a sign on its post.
        (ids || []).forEach(function (id) {
          if (had[id]) return; var up = id; var line = null;
          for (var n = 0; n < 32 && line === null; n++) { up = related(up, 'IFCRELAGGREGATES', 5, 4)[0]; if (!up) return; if (had[up]) line = (out.filter(function (x) { return x[0] === Number(up); })[0] || [])[1]; }
          if (line) out.push([Number(id), line]);
        });
        // The distance along its line that the file places each at (IfcLinearPlacement, or one only turned or raised from it), or the nearest whole it is part of.
        var linear = function (r) {
          for (var place = ent(r), n = 0; place && n < 32; place = ent(ref(place.a[0])), n++) {
            if (place.n === 'IFCLINEARPLACEMENT') return place; var o = ent(ref(place.a[1])); var p = o ? vec(ref(o.a[0])) : null; if (!p || Math.hypot(p[0], p[1]) * L > 1e-6) return null;
          }
          return null;
        };
        var owner = ownerOf(); var set = (ids || []).map(function (id) {
          for (var at = id, n = 0; at && n < 32; at = related(at, 'IFCRELAGGREGATES', 5, 4)[0], n++) {
            var e = ent(at); var place = e ? linear(ref(e.a[5])) : null; if (!place) continue;
            var on = ent(ref(place.a[1])); var p = on ? ent(ref(on.a[0])) : null; if (!p || p.n !== 'IFCPOINTBYDISTANCEEXPRESSION' || (p.a[0] && p.a[0].t === 'IFCPARAMETERVALUE') || num(p.a[3])) return null;
            var line = owner(ref(p.a[4])); var d = len(p.a[0]); return line === null || d === null ? null : [Number(id), line, tidy(d)];
          }
          return null;
        }).filter(Boolean);
        return { related: out, set: set, origins: (ids || []).map(function (id) {
          var e = ent(id); var m = e && ref(e.a[5]) !== null ? S.placementMatrix(f, e.a[5]) : null; return m ? [Number(id)].concat(m.o.map(function (v) { return v * L; })) : null;
        }).filter(Boolean), swept: sweptOf(ids || []) };
      }
      /** The alignment a curve is the shape of, null for one of none. */
      function ownerOf() {
        var lines = null;
        return function (curve) {
          if (!lines) { lines = {}; for (var k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === 'IFCALIGNMENT') curvesOf(ent(f.ids[k]).a).own.forEach(function (c) { if (lines[c] === undefined) lines[c] = Number(f.ids[k]); }); }
          return lines[curve] === undefined ? null : lines[curve];
        };
      }
      /** The stretch each element is swept along (IfcSectionedSolidHorizontal), [id, the alignment, from, to] by the distance along it; of a whole without a shape its parts' together, when they follow one line. */
      function sweptOf(ids) {
        var owner = ownerOf();
        var one = function (id) {
          var e = ent(id); var shape = e ? ent(ref(e.a[6])) : null; var out = null; var parts = [];
          if (shape) refs(shape.a[2]).forEach(function (r) {
            var rep = ent(r); if (!rep || text(rep.a[1]) !== 'Body') return;
            refs(rep.a[3]).map(ent).forEach(function (x) {
              if (!x || x.n !== 'IFCSECTIONEDSOLIDHORIZONTAL') return; var line = owner(ref(x.a[0])); if (line === null) return;
              parts.push([line].concat(refs(x.a[2]).map(function (p) { var at = ent(ref((ent(p) || { a: [] }).a[0])); return at && at.n === 'IFCPOINTBYDISTANCEEXPRESSION' ? len(at.a[0]) : null; }).filter(function (v) { return v !== null; })));
            });
          }); else if (e) parts = related(id, 'IFCRELAGGREGATES', 4, 5).map(one).filter(Boolean);
          parts.forEach(function (p) { if (p.length < 3) return; var a = Math.min.apply(null, p.slice(1)); var b = Math.max.apply(null, p.slice(1)); out = !out ? [p[0], a, b] : out[0] === p[0] ? [p[0], Math.min(out[1], a), Math.max(out[2], b)] : [null, 0, 0]; });
          return out && out[0] !== null ? out : null;
        };
        return ids.map(function (id) { var got = one(id); return got ? [Number(id)].concat(got) : null; }).filter(Boolean);
      }
      /** Every element swept along a line: {id, line, from, to, kind, left}, left the first section's offset; a pavement in place of its courses. */
      function sweptAll() {
        var had = {}; var ids = along([]).related.map(function (x) { return x[0]; }); var wholes = {};
        ids = ids.map(function (id) { var up = related(id, 'IFCRELAGGREGATES', 5, 4)[0]; if (!up || (ent(up) || {}).n !== 'IFCPAVEMENT') return id; if (wholes[up] === undefined) wholes[up] = sweptOf([up]).length > 0; return wholes[up] ? Number(up) : id; })
          .filter(function (id) { if (had[id]) return false; had[id] = 1; return true; });
        return sweptOf(ids).map(function (x) {
          var e = ent(x[0]); var left = 0; var shape = ent(ref(e.a[6]));
          if (shape) refs(shape.a[2]).forEach(function (r) { var rep = ent(r); if (rep && text(rep.a[1]) === 'Body') refs(rep.a[3]).map(ent).forEach(function (y) { var at = y && y.n === 'IFCSECTIONEDSOLIDHORIZONTAL' ? ent(ref((ent(refs(y.a[2])[0]) || { a: [] }).a[0])) : null; if (at && at.n === 'IFCPOINTBYDISTANCEEXPRESSION') left = len(at.a[1]) || 0; }); });
          return { id: x[0], line: x[1], from: x[2], to: x[3], kind: e.n, left: left };
        });
      }
      /**
       * What lies along the alignment `id`: {swept, left, placed, features, pavements, junctions, turnouts}. A swept element's `sections` have their points to the left of the line and over it, with
       * its own offsets `off` in them; `placed` has what stands along the line by an IfcLinearPlacement as place_along writes it; `features` the element `on` which each marking lies and its faces in the model's coordinates, null for a shape that is not read.
       */
      function followers(id) {
        var line = ent(id); var out = { swept: [], left: [], placed: [], features: [], pavements: [], junctions: [], turnouts: [] }; if (!line || line.n !== 'IFCALIGNMENT') return out;
        var own = {}; curvesOf(line.a).own.forEach(function (c) { own[c] = 1; }); var home = ref(line.a[5]) === null ? null : S.placementMatrix(f, line.a[5]);
        var up = function (from1, names) { return from(from1).filter(function (x) { return names.test(x.n); }).map(function (x) { return x.id; }); }; var PRODUCT = /^IFC(?!TYPE|REL)/;
        var called = function (e) { return text(e.a[2]) || S.className(e.n) + ' #' + e.id; };
        var level = function (m) { return ['o', 'x', 'y', 'z'].every(function (k) { var n = home || { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }; return (m || { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] })[k].every(function (v, i) { return Math.abs(v - n[k][i]) < 1e-6; }); }); };
        /** A solid's sections, or why they are not read. */
        var sectionsOf = function (e) {
          if (ent(ref(e.a[0])).n === 'IFCSEGMENTEDREFERENCECURVE') return { why: 'cant' }; var on = refs(e.a[2]); var off = null;
          var cuts = refs(e.a[1]).map(function (r, i) {
            var profile = ent(r); var place = ent(on[i]); var at = place && place.n === 'IFCAXIS2PLACEMENTLINEAR' && ref(place.a[1]) === null && ref(place.a[2]) === null ? ent(ref(place.a[0])) : null; if (!at || at.n !== 'IFCPOINTBYDISTANCEEXPRESSION' || (at.a[0] && at.a[0].t === 'IFCPARAMETERVALUE') || num(at.a[3]) || !profile) return null;
            var points = null; if (/^IFCARBITRARY(CLOSEDPROFILEDEF|PROFILEDEFWITHVOIDS)$/.test(profile.n)) points = curve(ref(profile.a[2]), 0); else if (profile.n === 'IFCRECTANGLEPROFILEDEF' && ref(profile.a[2]) === null) { var w = num(profile.a[3]) / 2; var h = num(profile.a[4]) / 2; points = [[-w, -h], [w, -h], [w, h], [-w, h]]; }
            if (!points) return null; points = points.slice(); var a = points[0]; var b = points[points.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) * L < 1e-6) points.pop();
            var mine = [len(at.a[1]) || 0, len(at.a[2]) || 0]; if (!off) off = mine; if (Math.hypot(mine[0] - off[0], mine[1] - off[1]) > 1e-6 || points.length < 3 || len(at.a[0]) === null) return null;
            var put1 = function (ps) { return ps.map(function (p) { return [tidy(p[0] * L + mine[0]), tidy(p[1] * L + mine[1])]; }); }; var one = { at: tidy(len(at.a[0])), points: put1(points) }; if (profile.n !== 'IFCARBITRARYPROFILEDEFWITHVOIDS') return one;
            // The open inside of a culvert or a tunnel.
            one.holes = refs(profile.a[3]).map(function (c) { var ps = (curve(c, 0) || []).slice(); var z = ps[ps.length - 1]; if (ps.length > 3 && Math.hypot(ps[0][0] - z[0], ps[0][1] - z[1]) * L < 1e-6) ps.pop(); return put1(ps); }); return one.holes.every(function (ps) { return ps.length > 2; }) ? one : null;
          });
          var corners = function (c) { return [c.points].concat(c.holes || []).map(function (ps) { return ps.length; }).join(); };
          return cuts.length > 1 && cuts.every(function (c) { return c && cuts[0] && corners(c) === corners(cuts[0]); }) ? { off: off, sections: cuts } : { why: 'shape' };
        };
        var seen = {}; var wholes = {}; var hosts = {};
        for (var k = 0; k < f.count; k++) {
          var n = f.typeNames[f.types[k]];
          if (n === 'IFCSECTIONEDSOLIDHORIZONTAL' && own[ref(S.argsOf(f, k)[0])]) up(f.ids[k], /^IFCSHAPEREPRESENTATION$/).forEach(function (r) { up(r, /^IFCPRODUCTDEFINITIONSHAPE$/).forEach(function (s) { up(s, PRODUCT).forEach(function (p) { if (!seen[p] && (ent(p).a[6] || {}).r === Number(s)) { seen[p] = 1; swept(ent(p)); } }); }); });
          else if (n === 'IFCPOINTBYDISTANCEEXPRESSION' && own[ref(S.argsOf(f, k)[4])]) up(f.ids[k], /^IFCAXIS2PLACEMENTLINEAR$/).forEach(function (a) { up(a, /^IFCLINEARPLACEMENT$/).forEach(function (p) { placed(ent(p)); }); });
        }
        /** The turnout an element is a part of, whose diverging track has a line of its own. */
        function panelOf(id1, at) {
          var whole = related(id1, 'IFCRELAGGREGATES', 5, 4)[0]; var e = whole ? ent(whole) : null; if (e && e.n === 'IFCELEMENTASSEMBLY' && !wholes[whole] && [whole].concat(related(whole, 'IFCRELDEFINESBYTYPE', 4, 5)).map(ent).some(function (y) { return y && y.a.some(function (v) { return /TURNOUT/.test(word(v)); }); })) { wholes[whole] = 1; out.turnouts.push({ id: Number(whole), name: called(e), at: at, runs: sweptOf(related(whole, 'IFCRELAGGREGATES', 4, 5)).map(function (x) { return { cls: ent(x[0]).n, kind: word(ent(x[0]).a[8]), line: x[1], from: tidy(x[2]), to: tidy(x[3]) }; }) }); }
        }
        function swept(e) {
          hosts[e.id] = 1; var parts = []; refs(ent(ref(e.a[6])).a[2]).map(ent).forEach(function (r) { if (r && text(r.a[1]) === 'Body') parts = parts.concat(refs(r.a[3]).map(ent)); }); var solids = parts.filter(function (x) { return x && x.n === 'IFCSECTIONEDSOLIDHORIZONTAL'; });
          var got = solids.map(function (x) { return own[ref(x.a[0])] ? sectionsOf(x) : { why: 'shape' }; }); var bad = got.filter(function (x) { return x.why; })[0]; var one = { id: e.id, guid: text(e.a[0]), cls: S.className(e.n), name: called(e) };
          // Beside the solids only the pieces of a mitre, which are drawn anew with them.
          if (!bad && (!got.length || parts.some(function (x) { return !x || !/^IFC(SECTIONEDSOLIDHORIZONTAL|FACETEDBREP)$/.test(x.n); }) || got.some(function (x) { return x.sections[0].points.length !== got[0].sections[0].points.length || (x.sections[0].holes || []).length !== (got[0].sections[0].holes || []).length || Math.hypot(x.off[0] - got[0].off[0], x.off[1] - got[0].off[1]) > 1e-6; }))) bad = { why: 'shape' };
          if (!bad && !level(ref(e.a[5]) === null ? null : S.placementMatrix(f, e.a[5]))) bad = { why: 'place' };
          var whole = related(e.id, 'IFCRELAGGREGATES', 5, 4)[0]; var pave = whole ? ent(whole) : null;
          if (pave && pave.n === 'IFCPAVEMENT' && !wholes[whole]) { wholes[whole] = 1; hosts[whole] = 1; var p = propertiesOf(whole); out.pavements.push({ id: Number(whole), guid: text(pave.a[0]), name: called(pave), courses: related(whole, 'IFCRELAGGREGATES', 4, 5).map(Number), width: len(p.NominalWidth), slope: num(p.StructuralSlope) }); }
          panelOf(e.id, null); if (bad) { one.why = bad.why; out.left.push(one); return; }
          var all = got.reduce(function (list, x) { return list.concat(x.sections); }, []).sort(function (a, b) { return a.at - b.at; }); one.off = got[0].off; one.sections = all.filter(function (x, i) { return !i || x.at - all[i - 1].at > 1e-6; }); out.swept.push(one);
        }
        function placed(pl) {
          var relative = ent(ref(pl.a[1])); var at = relative ? ent(ref(relative.a[0])) : null; if (!at || len(at.a[0]) === null || (at.a[0] && at.a[0].t === 'IFCPARAMETERVALUE')) return; var axis = vec(ref(relative.a[1])); var turn = 0;
          var here = up(pl.id, PRODUCT).filter(function (x) { return ref(ent(x).a[5]) === pl.id; });
          // A turn is a placement of its own beneath the one along the line, which then places nothing itself.
          if (!here.length) up(pl.id, /^IFCLOCALPLACEMENT$/).forEach(function (l) { var x = ent(l); if (ref(x.a[0]) !== pl.id) return; var m = frame(ref(x.a[1])); if (Math.hypot(m.o[0], m.o[1], m.o[2]) > 1e-9) return; turn = Math.atan2(m.x[1], m.x[0]) * 180 / Math.PI; here = here.concat(up(l, PRODUCT).filter(function (y) { return ref(ent(y).a[5]) === Number(l); })); });
          here.map(ent).forEach(function (e) {
            if (e.n === 'IFCREFERENT') { if (word(e.a[7]) === 'INTERSECTION' && len(propertiesOf(e.id).Station) === null) out.junctions.push({ id: e.id, name: called(e), at: tidy(len(at.a[0])) }); return; }
            if (seen[e.id] || /^IFC(ALIGNMENT|ANNOTATION|GRID)/.test(e.n)) return; seen[e.id] = 1; hosts[e.id] = 1;
            out.placed.push({ id: e.id, guid: text(e.a[0]), cls: S.className(e.n), name: called(e), distance: tidy(len(at.a[0])), lateral: tidy(len(at.a[1]) || 0), vertical: tidy(len(at.a[2]) || 0), rotation: tidy(turn), follow: (ent(ref(at.a[4])) || {}).n === 'IFCSEGMENTEDREFERENCECURVE' ? 'cant' : axis && Math.hypot(axis[0], axis[1]) < 1e-9 ? 'plan' : 'profile' }); panelOf(e.id, tidy(len(at.a[0])));
          });
        }
        for (var i = 0; i < f.count; i++) if (f.typeNames[f.types[i]] === 'IFCRELADHERESTOELEMENT') { var rel = S.argsOf(f, i); if (hosts[ref(rel[4])]) refs(rel[5]).map(ent).forEach(function (e) { if (e && e.n === 'IFCSURFACEFEATURE') out.features.push({ id: e.id, on: ref(rel[4]), guid: text(e.a[0]), name: called(e), kind: word(e.a[8]), length: painted(e.id), faces: facesOf(e) }); }); }
        function painted(x) {
          var got = null; related(x, 'IFCRELDEFINESBYPROPERTIES', 4, 5).map(ent).forEach(function (q) { if (q && q.n === 'IFCELEMENTQUANTITY') refs(q.a[5]).map(ent).forEach(function (y) { if (y && y.n === 'IFCQUANTITYLENGTH' && text(y.a[0]) === 'Length') got = len(y.a[3]); }); }); return got;
        }
        function facesOf(e) {
          var m = ref(e.a[5]) === null ? null : S.placementMatrix(f, e.a[5]); var shape = ent(ref(e.a[6])); var faces = []; if (!shape || (ref(e.a[5]) !== null && !m)) return null;
          var fine = refs(shape.a[2]).map(ent).every(function (r) {
            return text(r.a[1]) !== 'Body' || refs(r.a[3]).map(ent).every(function (x) {
              return x && x.n === 'IFCSHELLBASEDSURFACEMODEL' && refs(x.a[0]).map(ent).every(function (s) {
                return refs(s.a[0]).map(ent).every(function (y) {
                  var bounds = refs(y.a[0]); var loop = bounds.length === 1 ? ent(ref(ent(bounds[0]).a[0])) : null; if (!loop || loop.n !== 'IFCPOLYLOOP') return false; var points = refs(loop.a[0]).map(vec); if (points.length < 3 || !points.every(Boolean)) return false;
                  faces.push(points.map(function (p) { return put(m, p).map(function (v) { return tidy(v * L); }); })); return true;
                });
              });
            });
          });
          return fine && faces.length ? faces : null;
        }
        return out;
      }
      /**
       * The junction that the mark `id` (an IfcReferent INTERSECTION) says lies on a line: {id, part, marks, layers}. `marks` has each line and the distance along it; `layers` what of the part is as thick everywhere under a surface of
       * triangles (the core's create_surface_layer), its top alone, with `home` the traffic island among the part's own parts that it stands in; `others` counts the elements drawn otherwise. Of a roundabout `swept` is what lies along its circle, {id, guid, line, from, to}, and the layers in its island have `centre`. Part null when the mark is of none.
       */
      function crossing(id) {
        var part = related(id, 'IFCRELPOSITIONS', 4, 5).map(ent).filter(function (e) { return e && /PART/.test(e.n); })[0]; var out = { id: Number(id), part: null, marks: [], layers: [], swept: [], others: 0 }; if (!part) return out;
        out.part = { id: part.id, guid: text(part.a[0]), name: text(part.a[2]), round: part.a.some(function (v) { return word(v) === 'ROUNDABOUT'; }) };
        related(part.id, 'IFCRELPOSITIONS', 5, 4).map(ent).forEach(function (r) {
          var line = r && r.n === 'IFCREFERENT' ? related(r.id, 'IFCRELNESTS', 5, 4).filter(function (x) { return (ent(x) || {}).n === 'IFCALIGNMENT'; })[0] : null; if (!line) return;
          var place = ent(ref(r.a[5])); var on = place && place.n === 'IFCLINEARPLACEMENT' ? ent(ref(place.a[1])) : null; var at = on ? ent(ref(on.a[0])) : null; at = at && at.n === 'IFCPOINTBYDISTANCEEXPRESSION' ? len(at.a[0]) : null; if (at !== null) out.marks.push({ line: Number(line), at: tidy(at) });
        });
        var within = function (home, own) {
          var held = related(home, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 5, 4); held.concat(held.reduce(function (all, x) { return all.concat(related(x, 'IFCRELAGGREGATES', 4, 5)); }, [])).map(ent).forEach(function (e) {
            if (!e || e.n === 'IFCPAVEMENT') return; var top = topOf(e); if (!top) { var on = out.part.round ? sweptOf([e.id])[0] : null; if (on) out.swept.push({ id: e.id, guid: text(e.a[0]), line: Number(on[1]), from: tidy(on[2]), to: tidy(on[3]) }); else out.others++; return; } out.layers.push(Object.assign({ id: e.id, guid: text(e.a[0]), cls: S.className(e.n), name: text(e.a[2]) }, own, top));
          });
        };
        within(part.id, {});
        related(part.id, 'IFCRELAGGREGATES', 4, 5).map(ent).forEach(function (e) { if (!e || !/PART$/.test(e.n)) return; if (e.a.some(function (v) { return word(v) === 'TRAFFICISLAND'; })) within(e.id, { home: e.id }); else if (out.part.round && e.a.some(function (v) { return word(v) === 'CENTRALISLAND'; })) within(e.id, { centre: true }); else out.others++; });
        return out;
      }
      /** The surface over an element that is as thick everywhere: the first half of its points, as the core writes them, and the triangles between them; `plumb` when its sides stand so, `under` the first point of the underside. */
      function topOf(e) {
        var shape = ent(ref(e.a[6])); var body = (shape ? refs(shape.a[2]) : []).map(ent).filter(function (r) { return r && text(r.a[1]) === 'Body'; })[0]; var items = body ? refs(body.a[3]).map(ent) : []; if (items.length !== 1 || !items[0] || items[0].n !== 'IFCTRIANGULATEDFACESET') return null;
        var list = ent(ref(items[0].a[0])); var rows = list && list.n === 'IFCCARTESIANPOINTLIST3D' && Array.isArray(list.a[0]) ? list.a[0] : []; var m = ref(e.a[5]) === null ? null : S.placementMatrix(f, e.a[5]); var n = rows.length / 2; if (n < 3 || n % 1 || (ref(e.a[5]) !== null && !m) || ref(items[0].a[4]) !== null) return null;
        var points = rows.map(function (p) { return put(m, p.map(num)).map(function (v) { return tidy(v * L); }); }); var top = points.slice(0, n); var under = points.slice(n);
        var triangles = (items[0].a[3] || []).map(function (t) { return t.map(num); }).filter(function (t) { return t.every(function (i) { return i <= n; }); }).map(function (t) { return t.map(function (i) { return i - 1; }); }); if (!triangles.length || !top.every(function (p, i) { return p[2] > under[i][2]; })) return null;
        return { points: top, triangles: triangles, thickness: tidy(top[0][2] - under[0][2]), under: under[0], plumb: top.every(function (p, i) { return Math.hypot(p[0] - under[i][0], p[1] - under[i][1]) < 1e-4; }) };
      }
      /** Where each segment of an alignment's drawn curve begins: the plan's (IfcCompositeCurve) the profile's (IfcGradientCurve, x the distance, y the height) and the cant's (IfcSegmentedReferenceCurve, x the distance, y how far the middle of the track is lifted, `lean` radians its up leans to the left); null where the file has no such curve. */
      function drawn() {
        var out = [];
        // A length told as a parameter is the parent curve's own: an angle on a circle, a share of the vector on a line. A spiral's is written both
        // ways by the programs, so its length is not known (null).
        var lengthOf = function (v, curve) {
          if (!v || v.t !== 'IFCPARAMETERVALUE') return len(v) || 0; var u = num(v); if (!u) return 0; var c = ent(ref(curve));
          if (c && c.n === 'IFCCIRCLE') return u * A * (len(c.a[1]) || 0); if (c && c.n === 'IFCLINE') { var way = ent(ref(c.a[1])); return u * ((way && len(way.a[1])) || L); } return null;
        };
        var segmentsOf = function (list) {
          var got = refs(list).map(function (id) {
            var s = ent(id); var p = s && s.n === 'IFCCURVESEGMENT' ? ent(ref(s.a[1])) : null; var o = p ? vec(ref(p.a[0])) : null; if (!o) return null;
            var d = p.n === 'IFCAXIS2PLACEMENT2D' ? vec(ref(p.a[1])) || [1, 0, 0] : p.n === 'IFCAXIS2PLACEMENT3D' ? vec(ref(p.a[2])) || [1, 0, 0] : null; if (!d) return null;
            var up = p.n === 'IFCAXIS2PLACEMENT3D' ? vec(ref(p.a[1])) || [0, 0, 1] : null;
            return { x: o[0] * L, y: o[1] * L, direction: Math.atan2(d[1], d[0]), length: lengthOf(s.a[3], s.a[4]), lean: up ? Math.atan2(up[1], up[2]) : 0 };
          });
          return got.length && got.every(Boolean) ? got : null;
        };
        for (var k = 0; k < f.count; k++) {
          if (f.typeNames[f.types[k]] !== 'IFCALIGNMENT') continue;
          var one = { id: f.ids[k], plan: null, profile: null, cant: null }; var shape = ent(ref(S.argsOf(f, k)[6]));
          // Many programs hang the cant's curve, and some the others, on the layout (IfcAlignmentCant ...) and not on the line itself.
          var held = refs(shape ? shape.a[2] : null); related(f.ids[k], 'IFCRELNESTS', 4, 5).map(ent).forEach(function (x) { if (x && /^IFCALIGNMENT(HORIZONTAL|VERTICAL|CANT)$/.test(x.n)) { var own = ent(ref(x.a[6])); held = held.concat(refs(own ? own.a[2] : null)); } });
          held.forEach(function (r) {
            refs((ent(r) || { a: [] }).a[3]).forEach(function (item) {
              var c = ent(item);
              if (c && c.n === 'IFCSEGMENTEDREFERENCECURVE') { one.cant = one.cant || segmentsOf(c.a[0]); c = ent(ref(c.a[2])); }
              if (c && c.n === 'IFCGRADIENTCURVE') { one.profile = one.profile || segmentsOf(c.a[0]); c = ent(ref(c.a[2])); }
              if (c && c.n === 'IFCCOMPOSITECURVE') one.plan = one.plan || segmentsOf(c.a[0]);
            });
          });
          out.push(one);
        }
        return { drawn: out };
      }
      /** What one of a unit of speed is in metres a second: derived, or conversion-based on another; null for one that cannot be read. */
      function speedOf(id) {
        var factor = function (u, depth) {
          var e = ent(u); if (!e || depth > 8) return null;
          if (e.n === 'IFCDERIVEDUNIT') return refs(e.a[0]).reduce(function (all, r) { var x = ent(r); var one = x ? factor(ref(x.a[0]), depth + 1) : null; return all === null || one === null ? null : all * Math.pow(one, num(x.a[1]) || 0); }, 1);
          if (e.n === 'IFCCONVERSIONBASEDUNIT') { var m = ent(ref(e.a[3])); var by = m ? factor(ref(m.a[1]), depth + 1) : null; var v = m ? num(m.a[0]) : null; return by === null || !(v > 0) ? null : v * by; }
          var info = S.unitInfo(f, u); return info && info.factor > 0 ? info.factor : null;
        };
        var own = ent(id); return own && word(own.a[1]) === 'LINEARVELOCITYUNIT' ? factor(id, 0) : null;
      }
      /** The metres a second of the project's unit of speed; null where it names none. */
      function speedUnit() {
        var project = S.rootedIndex(f).of('IFCPROJECT')[0]; var assigned = project === undefined ? null : ent(ref(S.argsOf(f, project)[8]));
        var given = refs(assigned ? assigned.a[0] : null).filter(function (r) { var e = ent(r); return e && word(e.a[1]) === 'LINEARVELOCITYUNIT'; })[0];
        return given === undefined ? null : speedOf(given);
      }
      /** The unit the DesignSpeed of a part is in: the property's own (IfcPropertySingleValue.Unit), else the project's. */
      function speedUnitOf(id, project) {
        var out = project;
        related(id, 'IFCRELDEFINESBYPROPERTIES', 4, 5).forEach(function (set) {
          var e = ent(set); if (!e || e.n !== 'IFCPROPERTYSET') return;
          refs(e.a[4]).forEach(function (p) { var x = ent(p); if (x && x.n === 'IFCPROPERTYSINGLEVALUE' && text(x.a[0]) === 'DesignSpeed') out = ref(x.a[3]) === null ? project : speedOf(ref(x.a[3])); });
        });
        return out;
      }
      function roadParts() {
        var out = []; var V = speedUnit();
        for (var k = 0; k < f.count; k++) {
          if (!/^IFC(ROAD|RAILWAY)(PART)?$/.test(f.typeNames[f.types[k]])) continue;
          var id = f.ids[k]; var x = label(id); var p = propertiesOf(id); var v = num(p.DesignSpeed); var U = speedUnitOf(id, V); var part = /PART$/.test(f.typeNames[f.types[k]]);
          out.push({ id: x.id, guid: x.guid, name: x.name, cls: x.cls, kind: word(S.argsOf(f, k)[part ? 10 : 9]), whole: related(id, 'IFCRELAGGREGATES', 5, 4)[0] || null, elements: related(id, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 5, 4), speedUnit: U, speed: v === null || U === null ? null : v * U,
            design: { DesignSpeed: v === null || U === null ? v : v * U, DesignTrafficVolume: num(p.DesignTrafficVolume), RoadDesignClass: text(p.RoadDesignClass) || null, DesignVehicleClass: text(p.DesignVehicleClass) || null, LaneWidth: len(p.LaneWidth), NumberOfThroughLanes: num(p.NumberOfThroughLanes), Crossfall: num(p.Crossfall) } });
        }
        // The parts, layers and earthworks that lie in no road, railway or other facility, by themselves or through what they are part of.
        var within = function (id, n) {
          var e = ent(id); if (!e || n > 32) return false; if (/^IFC(ROAD|RAILWAY|BRIDGE|MARINEFACILITY|FACILITY)$/.test(e.n)) return true;
          return related(id, 'IFCRELAGGREGATES', 5, 4).concat(related(id, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 4, 5), related(id, 'IFCRELNESTS', 5, 4), related(id, 'IFCRELVOIDSELEMENT', 5, 4)).some(function (x) { return within(x, n + 1); });
        };
        var loose = [];
        for (var i = 0; i < f.count; i++) if (/^IFC((ROAD|RAILWAY)PART|COURSE|PAVEMENT|KERB|RAIL|TRACKELEMENT|EARTHWORKS(CUT|FILL|ELEMENT)|REINFORCEDSOIL)$/.test(f.typeNames[f.types[i]]) && !within(f.ids[i], 0)) loose.push(Number(f.ids[i]));
        return { parts: out, loose: loose, speedUnit: V };
      }

      // ---- the plot's lines ---------------------------------------------------------------------------------------------------
      /**
       * The lines of the plot (IfcAnnotation, as create_property_line writes them) in the project's plan: the closed property boundaries
       * (ObjectType PROPERTYLINE), their arcs as data/arc-outline has them, and beside them in `lines` the setback lines and easements, each with the rings it is drawn with (P-1354).
       */
      /** A plot line's corners in its own plane, one with an arc to the next with the point the arc goes by as `by` (P-1992): polylines, and the arcs as the core writes them, indexed or trimmed circles between two points; null for another curve. */
      function plotLine(id, depth) {
        var e = ent(id); if (!e || depth > 8) return null;
        if (e.n === 'IFCINDEXEDPOLYCURVE' && Array.isArray(e.a[1]) && e.a[1].some(function (s) { return s && s.t === 'IFCARCINDEX'; })) {
          var list = ent(ref(e.a[0])); if (!list || !Array.isArray(list.a[0])) return null;
          var at = function (j) { var p = list.a[0][Number(j) - 1]; return Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0] : null; };
          return e.a[1].reduce(function (out, s) {
            var run = out && s ? (Array.isArray(s.v) ? s.v : [s.v]).map(at) : null; if (!run || run.length < 2 || !run.every(Boolean)) return null;
            if (s.t === 'IFCARCINDEX') { if (run.length !== 3) return null; run[0].by = run[1]; run.splice(1, 1); }
            return joinedLine(out, run);
          }, []);
        }
        if (e.n === 'IFCTRIMMEDCURVE') {
          var o = ent(ref(e.a[0])); var pos = o && o.n === 'IFCCIRCLE' ? ent(ref(o.a[0])) : null; var c = pos ? vec(ref(pos.a[0])) : null; var r = o ? num(o.a[1]) : null;
          var ends = [e.a[1], e.a[2]].map(function (x) { return refs(x).map(vec).filter(Boolean)[0]; }); if (!c || !r || !ends[0] || !ends[1]) return null;
          var on = word(e.a[3]) !== 'F'; var a0 = Math.atan2(ends[0][1] - c[1], ends[0][0] - c[0]); var turn = Math.atan2(ends[1][1] - c[1], ends[1][0] - c[0]) - a0; var full = 2 * Math.PI;
          turn = on ? ((turn % full) + full) % full : -(((-turn % full) + full) % full); ends[0].by = [c[0] + r * Math.cos(a0 + turn / 2), c[1] + r * Math.sin(a0 + turn / 2), ends[0][2]]; return ends;
        }
        if (/COMPOSITECURVE$/.test(e.n)) return refs(e.a[0]).reduce(function (out, x) {
          var s = ent(x); var run = out && s ? plotLine(ref(s.a[2]), depth + 1) : null; if (!run) return null;
          if (word(s.a[1]) === 'F') run = run.map(function (p, i) { var q = p.slice(); if (i && run[i - 1].by) q.by = run[i - 1].by; return q; }).reverse();
          return joinedLine(out, run);
        }, []);
        return curve(id, 0);
      }
      function joinedLine(out, run) { var p = out[out.length - 1]; if (!p) return run; if (Math.hypot(p[0] - run[0][0], p[1] - run[0][1]) * L > 1e-3) return null; return out.slice(0, -1).concat(run); }
      function boundaries() {
        var out = []; var lines = []; var KINDS = { SETBACK: 'setback', EASEMENT: 'easement' };
        for (var k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === 'IFCANNOTATION') read(f.ids[k]);
        function read(id) {
          var a = ent(id).a; var type = text(a[4]).toUpperCase(); var kind = KINDS[type]; if (type !== 'PROPERTYLINE' && !kind) return;
          var rings = []; var open = false; var m = S.placementMatrix(f, a[5]); var shape = ent(ref(a[6]));
          refs(shape ? shape.a[2] : null).forEach(function (r) {
            refs((ent(r) || { a: [] }).a[3]).forEach(function (item) {
              var line = plotLine(item, 0); if (!line || line.length < 2) return; var bent = line.some(function (x) { return x.by; });
              var p = line[0]; var q = line[line.length - 1]; var closed = line.length > (bent ? 2 : 3) && Math.hypot(p[0] - q[0], p[1] - q[1]) * L <= 1e-3; if (!closed && !kind) return;
              var ring = (closed ? line.slice(0, -1) : line).map(function (x) { return (x.by ? [x, x.by] : [x]).reduce(function (out, p) { return out.concat(put(m, p).slice(0, 2)); }, []).map(function (v) { return tidy(v * L); }); });
              if (kind) { rings.push(ring); open = open || !closed; } else out.push({ id: Number(id), name: text(a[2]), outline: ring });
            });
          });
          if (rings.length) lines.push({ id: Number(id), name: text(a[2]), kind: kind, rings: rings, open: open });
        }
        return { boundaries: out, lines: lines };
      }
      /**
       * What the walls say of themselves (P-2446): `walls` {id: [IsExternal, LoadBearing]} from Pset_WallCommon, the wall's own before its
       * type's, null where neither says; `hands` {id: a door's or window's way to open} where it states LEFT or RIGHT, itself or by its type; `types` {id: its type}.
       */
      function wallFacts() {
        var walls = {}; var hands = {}; var types = {}; var sets = {};
        var setOf = function (id) {
          if (sets[id] !== undefined) return sets[id];
          var e = ent(id); if (!e || e.n !== 'IFCPROPERTYSET' || !/^Pset_WallCommon$/i.test(text(e.a[2]))) return (sets[id] = null);
          var out = {}; refs(e.a[4]).forEach(function (p) { var x = ent(p); if (x && x.n === 'IFCPROPERTYSINGLEVALUE' && x.a[2] !== null) out[text(x.a[0])] = word(x.a[2]) === 'T' ? true : word(x.a[2]) === 'F' ? false : null; });
          return (sets[id] = out);
        };
        var put2 = function (id, set) { if (!set || !walls[id]) return; ['IsExternal', 'LoadBearing'].forEach(function (n, i) { if (walls[id][i] === null && typeof set[n] === 'boolean') walls[id][i] = set[n]; }); };
        var by = {}; var each = function (re, run) { for (var k = 0; k < f.count; k++) if (re.test(f.typeNames[f.types[k]])) run(ent(f.ids[k])); };
        each(/^IFCWALL(STANDARDCASE|ELEMENTEDCASE)?$/, function (e) { walls[e.id] = [null, null]; });
        each(/^IFCRELDEFINESBYPROPERTIES$/, function (e) { var list = refs(e.a[5]); refs(e.a[4]).forEach(function (x) { if (walls[x]) list.forEach(function (p) { put2(x, setOf(p)); }); }); });
        each(/^IFCRELDEFINESBYTYPE$/, function (e) { var ty = ref(e.a[5]); refs(e.a[4]).forEach(function (x) { by[x] = ty; types[x] = ty; }); });
        Object.keys(walls).forEach(function (x) { var ty = by[x] === undefined ? null : ent(by[x]); if (ty) refs(ty.a[5]).forEach(function (p) { put2(x, setOf(p)); }); });
        var HAND = /(^|_)(LEFT|RIGHT)(_|$)/; var stated = function (e) { return e ? e.a.map(word).filter(function (w) { return HAND.test(w); })[0] || '' : ''; };
        each(/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/, function (e) { var w = stated(e) || (by[e.id] === undefined ? '' : stated(ent(by[e.id]))); if (w) hands[e.id] = w; });
        return { walls: walls, hands: hands, types: types };
      }
      /**
       * What the parts of assemblies are, but for where they lie and their shape (P-2446): `stuff` {id: [the material, how its layers lie]}, its own before
       * its type's, by what it says and not by its STEP id; `own` {id: ObjectType and what its class adds, such as a door's kind and measures}.
       */
      function likeness() {
        var stuff = {}; var own = {}; var typed = {}; var given = {}; var parts = {}; var said = {}; var below = {};
        var each = function (name, run) { for (var k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === name) run(ent(f.ids[k])); };
        var under = function (p, list) { below[p] = (below[p] || []).concat(list); };
        each('IFCRELAGGREGATES', function (e) { under(ref(e.a[4]), refs(e.a[5])); });
        each('IFCRELVOIDSELEMENT', function (e) { under(ref(e.a[4]), refs(e.a[5])); });
        each('IFCRELFILLSELEMENT', function (e) { under(ref(e.a[4]), refs(e.a[5])); });
        var go = []; each('IFCELEMENTASSEMBLY', function (e) { go.push(e.id); }); if (!go.length) return { stuff: stuff, own: own };
        while (go.length) (below[go.pop()] || []).forEach(function (x) { if (!parts[x]) { parts[x] = true; go.push(x); } });
        each('IFCRELDEFINESBYTYPE', function (e) { refs(e.a[4]).forEach(function (x) { if (parts[x]) typed[x] = ref(e.a[5]); }); });
        each('IFCRELASSOCIATESMATERIAL', function (e) { refs(e.a[4]).forEach(function (x) { given[x] = ref(e.a[5]); }); });
        var plain = function (v, deep) {
          if (Array.isArray(v)) return v.map(function (x) { return plain(x, deep); });
          if (typeof v === 'number') return tidy(v);
          if (!v || typeof v !== 'object') return v === undefined ? null : v;
          if (v.t !== undefined) return plain(v.v, deep);
          if (v.e !== undefined) return '.' + v.e;
          if (v.r === undefined || deep > 8) return null;
          if (said[v.r] === undefined) { var e = ent(v.r); said[v.r] = null; said[v.r] = e ? [e.n].concat(plain(e.a, deep + 1)) : null; }
          return said[v.r];
        };
        Object.keys(parts).forEach(function (x) {
          var e = ent(x); if (!e) return; own[x] = JSON.stringify([e.a[4]].concat(e.a.slice(8)).map(function (v) { return plain(v, 0); }));
          var m = given[x] !== undefined ? given[x] : typed[x] === undefined ? undefined : given[typed[x]]; var u = m === undefined ? null : ent(m); if (!u) return;
          var usage = /USAGE$/.test(u.n); stuff[x] = [JSON.stringify(plain({ r: usage ? ref(u.a[0]) : u.id }, 0)), usage ? JSON.stringify(u.a.slice(1).map(function (v) { return plain(v, 0); })) : ''];
        });
        return { stuff: stuff, own: own };
      }
      return msg.what === 'likeness' ? likeness() : msg.what === 'wallfacts' ? wallFacts() : msg.what === 'boundaries' ? boundaries() : msg.what === 'bounds' ? bounds(msg.element) : msg.what === 'layers' ? layers() : msg.what === 'along' ? along(msg.element) : msg.what === 'drawn' ? drawn() : msg.what === 'roadparts' ? roadParts() : msg.what === 'sweeps' ? sweeps() : msg.what === 'followers' ? followers(msg.element) : msg.what === 'crossing' ? crossing(msg.element) : msg.what === 'sweptall' ? sweptAll() : alignments();
    }
    self.IfcStepDetails = { answer: answer };
  }

  D.define('data/ifc-details', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumIfcDetailsWorker) }));
})();
