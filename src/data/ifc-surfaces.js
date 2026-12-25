// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pictures and face colours in an IFC file, read by the app itself and laid on the triangles whichever engine made them, since no
 * engine reads them all: the pictures of a triangulated or polygonal surface (IfcIndexedTriangleTextureMap, IfcIndexedPolygonalTextureMap with an
 * IfcBlobTexture, an IfcPixelTexture or an IfcImageTexture), the colours of its faces (IfcIndexedColourMap, also of polygons) and a B-rep's faces with a
 * style of their own (IfcStyledItem on an IfcFace); in IFC2X3 the pictures laid by an IfcAnnotationSurface with an IfcTextureMap. A picture that is a file beside the IFC file is drawn only when it was taken in
 * with the model, from its folder or ZIP, or pointed out by the person: its address is never fetched.
 *
 * The worker part reads each such face as its corners in the world, in metres, with its colour or its place in the picture. `lay` finds
 * for each of the engine's triangles the face it lies in, so that a wall cut by an opening, or a polygon divided another way, keeps
 * them, and moves those triangles to batches of their own (viz/model-draw draws `uv` and `texture` as a glTF's).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs in a worker after data/ifc-step's, whose reading of the file it uses. */
  function dataspatiumIfcSurfacesWorker() {
    'use strict';
    var S = self.IfcStepGraph; var argsOf = S.argsOf;
    var MOST_PIXELS = 4096 * 4096;
    // What a picture says of the surface besides its colour: not drawn as the colour.
    var OTHER = /^(NORMAL|BUMP|ROUGHNESS|SHININESS|METALLIC.*|SPECULAR|OCCLUSION|OPACITY|EMISSIVE|SELFILLUMINATION|REFLECTION)$/;
    function bytesOf(hex) {
      if (typeof hex !== 'string' || hex.length < 3) return null;
      var out = new Uint8Array((hex.length - 1) >> 1);
      for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(1 + i * 2, 2), 16);
      return out;
    }
    function mul(a, b) {
      var turn = function (v) { return [a.x[0] * v[0] + a.y[0] * v[1] + a.z[0] * v[2], a.x[1] * v[0] + a.y[1] * v[1] + a.z[1] * v[2], a.x[2] * v[0] + a.y[2] * v[1] + a.z[2] * v[2]]; };
      var o = turn(b.o);
      return { o: [a.o[0] + o[0], a.o[1] + o[1], a.o[2] + o[2]], x: turn(b.x), y: turn(b.y), z: turn(b.z) };
    }
    var SAME = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
    var cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };

    /** The addresses of the pictures the file says lie beside it, each with where its text stands in the file, between the quotes. */
    function namesOf(f) {
      var out = [];
      for (var k = 0; k < f.count; k++) {
        if (f.typeNames[f.types[k]] !== 'IFCIMAGETEXTURE') continue;
        var own = argsOf(f, k); var url = own[own.length - 1]; if (typeof url !== 'string' || !url) continue;
        // The address is the last attribute, so the last text of the line.
        var from = -1; var to = -1;
        for (var i = f.starts[k]; i < f.ends[k]; i++) if (f.b[i] === 39) { from = ++i; while (i < f.ends[k] && (f.b[i] !== 39 || f.b[i + 1] === 39)) i += f.b[i] === 39 ? 2 : 1; to = i; }
        out.push({ url: url, from: from, to: to });
      }
      return out;
    }
    /** The corner from which three in a row span the plane best; -1 for a loop without area. */
    function widest(l) {
      var best = -1; var most = 1e-18;
      for (var i = 0; i < l.length; i++) {
        var a = l[i]; var b = l[(i + 1) % l.length]; var c = l[(i + 2) % l.length];
        var n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]); var s = n[0] * n[0] + n[1] * n[1] + n[2] * n[2];
        if (s > most) { most = s; best = i; }
      }
      return best;
    }
    /**
     * A polygon with a place in the picture at every corner, as faces whose first three corners tell the rest: itself, turned to
     * start at its widest corner, when the picture lies evenly on it; else, where no corner turns inwards, triangles from that corner.
     * @returns {Array<{p: any[], uv: number[][]}>|null} null for what is neither
     */
    function evenly(loops, uv) {
      var at = widest(loops[0]); if (at < 0) return null;
      var turned = function (l) { return l.slice(at).concat(l.slice(0, at)); };
      var P = [turned(loops[0])].concat(loops.slice(1)); var U = [turned(uv[0])].concat(uv.slice(1));
      var o = P[0][0]; var sub = function (c) { return [c[0] - o[0], c[1] - o[1], c[2] - o[2]]; }; var dot = function (x, y) { return x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; };
      var a = sub(P[0][1]); var b = sub(P[0][2]); var aa = dot(a, a); var ab = dot(a, b); var bb = dot(b, b); var det = aa * bb - ab * ab; var t = U[0]; var size = 0;
      U.forEach(function (l) { l.forEach(function (c) { size = Math.max(size, Math.abs(c[0] - t[0][0]), Math.abs(c[1] - t[0][1])); }); });
      var even = P.every(function (l, i) {
        return l.every(function (c, k) {
          var d = sub(c); var pa = dot(d, a); var pb = dot(d, b); var v = (pa * bb - pb * ab) / det; var w = (pb * aa - pa * ab) / det;
          return [0, 1].every(function (q) { return Math.abs(t[0][q] + v * (t[1][q] - t[0][q]) + w * (t[2][q] - t[0][q]) - U[i][k][q]) <= 0.002 * size + 1e-6; });
        });
      });
      if (even) return [{ p: P, uv: t.slice(0, 3) }];
      if (P.length > 1) return null;
      var l = P[0]; var n = cross(a, b); var out = [];
      for (var i = 0; i < l.length; i++) {
        var p = l[i]; var c = l[(i + 1) % l.length]; var e = l[(i + 2) % l.length];
        if (dot(cross([c[0] - p[0], c[1] - p[1], c[2] - p[2]], [e[0] - c[0], e[1] - c[1], e[2] - c[2]]), n) < 0) return null;
      }
      for (i = 1; i < l.length - 1; i++) if (widest([l[0], l[i], l[i + 1]]) >= 0) out.push({ p: [[l[0], l[i], l[i + 1]]], uv: [t[0], t[i], t[i + 1]] });
      return out;
    }

    /** @param {any} f the file @param {{id: number, holder: number}} [one] all faces of one element, with their numbers, instead of what has a look of its own
     * @param {number[]} [apart] a body in one colour, by a map alone, is told in `whole` ([element, colour]) without its faces, but for these elements */
    function surfacesOf(f, one, apart) {
      var by = {};
      var WANTED = { IFCINDEXEDTRIANGLETEXTUREMAP: 1, IFCINDEXEDPOLYGONALTEXTUREMAP: 1, IFCTEXTURECOORDINATEGENERATOR: 1, IFCANNOTATIONSURFACE: 1, IFCINDEXEDCOLOURMAP: 1, IFCSTYLEDITEM: 1, IFCSHAPEREPRESENTATION: 1, IFCFACETEDBREP: 1, IFCFACEBASEDSURFACEMODEL: 1, IFCSHELLBASEDSURFACEMODEL: 1 };
      f.typeNames.forEach(function (n) { if (WANTED[n]) by[n] = []; });
      for (var k = 0; k < f.count; k++) { var tn = by[f.typeNames[f.types[k]]]; if (tn) tn.push(k); }
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var j = id === null || id === undefined ? -1 : f.indexOf[id]; return j === undefined || j < 0 ? -1 : j; };
      var type = function (id) { var j = at(id); return j < 0 ? '' : f.typeNames[f.types[j]]; };
      var args = function (id) { var j = at(id); return j < 0 ? [] : argsOf(f, j); };
      var num = function (v, d) { v = v && v.t !== undefined ? v.v : v; return typeof v === 'number' && isFinite(v) ? v : d; };
      var looks = []; var pictures = []; var pictureOf = {}; var unread = 0;
      /** Per item with something of its own: its faces as {p: loops of corners, uv, look}, in the item's coordinates and units. */
      var faces = new Map();
      /** Items that a map gives one colour and no style says otherwise: {color, all: their faces, made when asked for}. */
      var single = new Map(); var whole = []; var wanted = new Set(apart || []);

      var point = function (id) { var c = args(id)[0]; return Array.isArray(c) ? [num(c[0], 0), num(c[1], 0), num(c[2], 0)] : null; };
      /** A B-rep face's loops of corners. */
      var loopsOf = function (face) { return refs(args(face)[0]).map(function (b) { var l = ref(args(b)[0]); return type(l) === 'IFCPOLYLOOP' ? refs(args(l)[0]).map(point).filter(Boolean) : []; }); };
      if (one) return numbered(one.id, one.holder);

      // The colours of a B-rep's faces: the styled items whose item is a face. And those of the face sets that have a colour map too.
      var styled = new Map(); var ownColor = new Map(); var mapped = new Set((by.IFCINDEXEDCOLOURMAP || []).map(function (j) { return ref(argsOf(f, j)[0]); }));
      (by.IFCSTYLEDITEM || []).forEach(function (j) {
        var a = argsOf(f, j); var item = ref(a[0]); var n = type(item); var set = mapped.has(item);
        if (!set && n !== 'IFCFACE' && n !== 'IFCFACESURFACE') return;
        var todo = refs(a[1]);
        while (todo.length) {
          var id = todo.shift(); var t = type(id); var x = args(id);
          if (t === 'IFCPRESENTATIONSTYLEASSIGNMENT') todo = refs(x[0]).concat(todo);
          else if (t === 'IFCSURFACESTYLE') todo = refs(x[2]).concat(todo);
          else if (t === 'IFCSURFACESTYLESHADING' || t === 'IFCSURFACESTYLERENDERING') {
            var c = args(ref(x[0])); var color = [num(c[1], 0.8), num(c[2], 0.8), num(c[3], 0.8), 1 - num(x[1], 0)];
            if (set) ownColor.set(item, color); else styled.set(item, looks.push({ color: color }) - 1);
            break;
          }
        }
      });
      if (styled.size) ['IFCFACETEDBREP', 'IFCFACEBASEDSURFACEMODEL', 'IFCSHELLBASEDSURFACEMODEL'].forEach(function (n) {
        (by[n] || []).forEach(function (j) {
          var list = []; var a = argsOf(f, j)[0];
          (Array.isArray(a) ? refs(a) : refs([a])).forEach(function (shell) {
            refs(args(shell)[0]).forEach(function (face) {
              if (!styled.has(face)) return;
              var loops = loopsOf(face);
              if (loops.length && loops.every(function (l) { return l.length > 2; })) list.push({ p: loops, look: styled.get(face) }); else unread++;
            });
          });
          if (list.length) faces.set(f.ids[j], list);
        });
      });

      /** A face set's corners and its faces as places among them, from 0; a face taken away (a network's negative flag) is null and keeps its number. */
      function faceSet(id) {
        var n = type(id); var tin = n === 'IFCTRIANGULATEDFACESET' || n === 'IFCTRIANGULATEDIRREGULARNETWORK';
        if (!tin && n !== 'IFCPOLYGONALFACESET') return null;
        var a = args(id); var coords = args(ref(a[0]))[0]; if (!Array.isArray(coords)) return null;
        var pn = Array.isArray(tin ? a[4] : a[3]) ? (tin ? a[4] : a[3]) : null;
        var p = function (i) { var c = coords[(pn ? pn[i - 1] : i) - 1]; return c ? [num(c[0], 0), num(c[1], 0), num(c[2], 0)] : null; };
        var flags = n === 'IFCTRIANGULATEDIRREGULARNETWORK' && Array.isArray(a[5]) ? a[5] : [];
        var list = tin ? (a[3] || []).map(function (t, i) { return flags[i] < 0 ? [[]] : [t]; }) : refs(a[2]).map(function (x) { var q = args(x); return [q[0]].concat(type(x) === 'IFCINDEXEDPOLYGONALFACEWITHVOIDS' ? q[1] || [] : []); });
        return { tin: tin, faces: list.map(function (loops) { var out = loops.map(function (l) { return (Array.isArray(l) ? l : []).map(p); }); return out.every(function (l) { return l.length > 2 && l.every(Boolean); }) ? out : null; }), index: tin ? a[3] : null, ids: tin ? null : refs(a[2]) };
      }
      /**
       * Every face of an element's Body as the core numbers them (set_face_style): from 1 through the items' faces, or through those of
       * its type (`holder`) when the element shows the type's shape. @param {number} id @param {number} holder the element itself, or its type
       */
      function numbered(id, holder) {
        var bodies = function (list) { return list.filter(function (r) { return args(r)[1] === 'Body'; }); };
        var own = args(id); var reps = bodies(refs(args(ref(own[6]))[2])); var first = new Map(); var count = 0; var lists = new Map();
        var facesOf = function (item) {
          if (!lists.has(item)) lists.set(item, type(item) === 'IFCFACETEDBREP' ? refs(args(ref(args(item)[0]))[0]).map(function (x) { var l = loopsOf(x); return l.length && l.every(function (y) { return y.length > 2; }) ? l : null; }) : (faceSet(item) || { faces: [] }).faces);
          return lists.get(item);
        };
        (holder === id ? reps : bodies(refs(args(holder)[6]).map(function (m) { return ref(args(m)[1]); }))).forEach(function (r) {
          refs(args(r)[3]).forEach(function (item) { if (!first.has(item)) { first.set(item, count); count += facesOf(item).length; } });
        });
        var where = ref(own[5]) === null ? SAME : S.placementMatrix(f, own[5]); var L = S.projectUnits(f, S.rootedIndex(f).of).factors.LENGTHUNIT || 1;
        var pts = []; var loops = []; var starts = []; var no = [];
        var walk = function (rep, m, depth) {
          refs(args(rep)[3]).forEach(function (item) {
            if (type(item) === 'IFCMAPPEDITEM' && depth < 8) {
              var a = args(item); var src = args(ref(a[0]));
              walk(ref(src[1]), mul(mul(m, operator(args(ref(a[1])), type(ref(a[1])))), axes(ref(src[0]))), depth + 1);
            } else if (first.has(item)) facesOf(item).forEach(function (p, i) {
              if (!p) return;
              starts.push(loops.length); no.push(first.get(item) + i + 1);
              p.forEach(function (l) { loops.push(pts.length / 3); l.forEach(function (c) { for (var k = 0; k < 3; k++) pts.push((m.o[k] + m.x[k] * c[0] + m.y[k] * c[1] + m.z[k] * c[2]) * L); }); });
            });
          });
        };
        if (where) reps.forEach(function (r) { walk(r, where, 0); });
        starts.push(loops.length); loops.push(pts.length / 3);
        return { id: id, count: count, points: new Float64Array(pts), loops: new Uint32Array(loops), faces: new Uint32Array(starts), look: new Uint32Array(no) };
      }
      (by.IFCINDEXEDCOLOURMAP || []).forEach(function (j) {
        var a = argsOf(f, j); var item = ref(a[0]); var colours = args(ref(a[2]))[0]; var alpha = Math.min(1, Math.max(0, num(a[1], 1)));
        // Some programs write a map with one colour, the item's own, on every body: the engine has drawn it so already. Laid once more
        // face by face a house of 80 MB took ten minutes to be shown (P-2457).
        var no = a[3]; var own = ownColor.get(item); var only = Array.isArray(colours) && Array.isArray(no) && no.length && no.every(function (x) { return x === no[0]; }) ? colours[no[0] - 1] : null;
        if (own && only && own.every(function (v, k) { return Math.abs(v - (k < 3 ? num(only[k], 0.8) : alpha)) < 0.002; })) return;
        if (apart && only && !own) {
          var look = looks.push({ color: [num(only[0], 0.8), num(only[1], 0.8), num(only[2], 0.8), alpha] }) - 1; var kept = null;
          single.set(item, { color: looks[look].color, all: function () { var s = kept ? null : faceSet(item); return kept || (kept = (s ? s.faces : []).filter(Boolean).map(function (p) { return { p: p, look: look }; })); } });
          return;
        }
        var set = faceSet(item);
        if (!set || !Array.isArray(colours) || !Array.isArray(a[3])) { unread++; return; }
        var first = looks.length;
        colours.forEach(function (c) { looks.push({ color: [num(c[0], 0.8), num(c[1], 0.8), num(c[2], 0.8), alpha] }); });
        var list = [];
        set.faces.forEach(function (p, i) { var c = a[3][i]; if (p && c >= 1 && c <= colours.length) list.push({ p: p, look: first + c - 1 }); });
        faces.set(item, list);
      });

      /** The picture of a texture as a number in `pictures`, or -1. */
      function pictured(id) {
        if (pictureOf[id] !== undefined) return pictureOf[id];
        // IFC2X3 has no Parameter before what the picture is.
        var n = type(id); var a = args(id); var pic = null; if (a.length === { IFCIMAGETEXTURE: 5, IFCBLOBTEXTURE: 6, IFCPIXELTEXTURE: 8 }[n]) a = a.slice(0, 4).concat([null], a.slice(4));
        if (n === 'IFCIMAGETEXTURE' && typeof a[5] === 'string' && a[5]) pic = { url: a[5] };
        else if (n === 'IFCBLOBTEXTURE') { var b = bytesOf(a[6]); if (b) pic = { bytes: b }; }
        else if (n === 'IFCPIXELTEXTURE') {
          var w = num(a[5], 0); var h = num(a[6], 0); var parts = num(a[7], 0); var px = a[8];
          if (w > 0 && h > 0 && w * h <= MOST_PIXELS && parts >= 1 && parts <= 4 && Array.isArray(px) && px.length === w * h) {
            var rgba = new Uint8Array(w * h * 4);
            for (var i = 0; i < px.length; i++) {
              // As X3D's PixelTexture, which IFC follows: row by row from the lowest.
              var v = bytesOf(px[i]); var o = ((h - 1 - Math.floor(i / w)) * w + i % w) * 4; if (!v || v.length < parts) { rgba = null; break; }
              var grey = parts < 3;
              rgba[o] = v[0]; rgba[o + 1] = v[grey ? 0 : 1]; rgba[o + 2] = v[grey ? 0 : 2]; rgba[o + 3] = parts === 4 ? v[3] : parts === 2 ? v[1] : 255;
            }
            if (rgba) pic = { type: 'rgba', width: w, height: h, bytes: rgba };
          }
        }
        pictureOf[id] = pic ? pictures.push(pic) - 1 : -1;
        return pictureOf[id];
      }
      /** Whether a picture is the surface's colour, not its roughness or relief: Mode, or IFC2X3's TextureType. */
      function colouring(id) { var m = args(id)[2]; m = m && m.e !== undefined ? m.e : m; return !(typeof m === 'string' && OTHER.test(m.toUpperCase())); }
      /** A picture as a look, and where a place in it is once it is moved, turned and scaled (IfcCartesianTransformationOperator2D). */
      function layer(tex, pic) {
        var x = args(tex); var wrap = function (v) { return v && v.e === 'F' ? 33071 : 10497; };
        var tr = ref(x[3]) === null ? null : args(ref(x[3])); var ax = tr ? args(ref(tr[0]))[0] : null; var o = tr ? args(ref(tr[2]))[0] : null; var s = tr ? num(tr[3], 1) : 1;
        ax = ax ? unit([num(ax[0], 1), num(ax[1], 0), 0]) : null; ax = ax || [1, 0, 0]; o = o || [0, 0];
        return { look: looks.push({ picture: pic, wrapS: wrap(x[0]), wrapT: wrap(x[1]) }) - 1,
          place: function (c) { var u = num(c[0], 0) * s; var v = num(c[1], 0) * s; return [num(o[0], 0) + u * ax[0] - v * ax[1], 1 - (num(o[1], 0) + u * ax[1] + v * ax[0])]; } };
      }
      (by.IFCINDEXEDTRIANGLETEXTUREMAP || []).concat(by.IFCINDEXEDPOLYGONALTEXTUREMAP || []).forEach(function (j) {
        var a = argsOf(f, j); var tris = f.typeNames[f.types[j]] === 'IFCINDEXEDTRIANGLETEXTUREMAP'; var item = ref(a[1]); var set = faceSet(item); var uv = args(ref(a[2]))[0];
        var tex = refs(a[0]).filter(colouring)[0];
        var pic = set && set.tin === tris && tex !== undefined && Array.isArray(uv) ? pictured(tex) : -1;
        if (pic < 0) { unread++; return; }
        var laid = layer(tex, pic); var look = laid.look; var place = laid.place;
        var list = [];
        if (!tris) {
          // IFC 4.3's map for polygons: the places of each face's corners, and of its holes', told by the face (IfcTextureCoordinateIndices).
          var of = new Map(); var missed = 0;
          refs(a[3]).forEach(function (id) { var q = args(id); of.set(ref(q[1]), [q[0]].concat(type(id) === 'IFCTEXTURECOORDINATEINDICESWITHVOIDS' ? q[2] || [] : [])); });
          set.faces.forEach(function (p, i) {
            var q = of.get(set.ids[i]); if (!p || !q) return;
            var places = p.map(function (l, k) { return l.map(function (_c, n) { return uv[((q[k] || [])[n] || 0) - 1]; }); });
            var some = places.every(function (l) { return l.every(Boolean); }) ? evenly(p, places.map(function (l) { return l.map(place); })) : null;
            if (some) some.forEach(function (x) { list.push({ p: x.p, look: look, uv: x.uv }); }); else missed = 1;
          });
          unread += missed; if (list.length) faces.set(item, list);
          return;
        }
        var index = Array.isArray(a[3]) ? a[3] : set.index;
        set.faces.forEach(function (p, i) { var q = index[i]; var c = q && [uv[q[0] - 1], uv[q[1] - 1], uv[q[2] - 1]]; if (p && c && c.every(Boolean)) list.push({ p: p, look: look, uv: c.map(place) }); });
        faces.set(item, list);
      });
      // IFC2X3 has the places on an IfcAnnotationSurface over the shape: per face its corners and the picture's (IfcVertexBasedTextureMap).
      // The picture itself is the style's, of the annotation or of what it lies on.
      if ((by.IFCANNOTATIONSURFACE || []).length) {
        var textured = new Map();
        (by.IFCSTYLEDITEM || []).forEach(function (j) {
          var a = argsOf(f, j); var todo = refs(a[1]);
          while (todo.length) {
            var id = todo.shift(); var t = type(id); var x = args(id);
            if (t === 'IFCPRESENTATIONSTYLEASSIGNMENT') todo = refs(x[0]).concat(todo);
            else if (t === 'IFCSURFACESTYLE') todo = refs(x[2]).concat(todo);
            else if (t === 'IFCSURFACESTYLEWITHTEXTURES') { var one = refs(x[0]).filter(colouring)[0]; if (one !== undefined && ref(a[0]) !== null) textured.set(ref(a[0]), one); break; }
          }
        });
        by.IFCANNOTATIONSURFACE.forEach(function (j) {
          var a = argsOf(f, j); var item = ref(a[0]); var map = ref(a[1]); if (map === null || type(map) !== 'IFCTEXTUREMAP') return;
          var tex = textured.has(f.ids[j]) ? textured.get(f.ids[j]) : textured.get(item); var pic = tex === undefined ? -1 : pictured(tex);
          if (pic < 0) { unread++; return; }
          var laid = layer(tex, pic); var list = []; var missed = 0;
          refs(args(map)[0]).forEach(function (m) {
            var x = args(m); var p = refs(x[1]).map(point); var c = refs(x[0]).map(function (v) { return args(v)[0]; });
            var some = p.length > 2 && p.length === c.length && p.every(Boolean) && c.every(Array.isArray) ? evenly([p], [c.map(laid.place)]) : null;
            if (some) some.forEach(function (y) { list.push({ p: y.p, look: laid.look, uv: y.uv }); }); else missed = 1;
          });
          unread += missed;
          if (list.length) { faces.set(item, list); faces.set(f.ids[j], list); }
        });
      }
      // A generator names a way (COORD) without saying which axes or what unit it counts in, so its picture is not laid.
      unread += (by.IFCTEXTURECOORDINATEGENERATOR || []).length;
      if (!faces.size && !single.size) return { elements: [], looks: [], pictures: [], unread: unread, whole: whole };

      // Where each item is shown: the representations it is in, straight or as a shared shape, and the elements they belong to.
      var repOf = new Map(); var maps = new Map();
      var reps = by.IFCSHAPEREPRESENTATION || [];
      /** The wanted items of a representation, each with how it lies. @returns {Array<{item: number, m: any}>} */
      function itemsOf(id, depth) {
        if (repOf.has(id)) return repOf.get(id);
        var out = []; repOf.set(id, out);
        refs(args(id)[3]).forEach(function (item) {
          if (faces.has(item) || single.has(item)) { out.push({ item: item, m: SAME }); return; }
          if (type(item) !== 'IFCMAPPEDITEM' || depth > 8) return;
          var a = args(item); var src = ref(a[0]); if (!maps.has(src)) maps.set(src, itemsOf(ref(args(src)[1]), depth + 1));
          if (!maps.get(src).length) return;
          var t = operator(args(ref(a[1])), type(ref(a[1]))); var from = axes(ref(args(src)[0]));
          maps.get(src).forEach(function (x) { out.push({ item: x.item, m: mul(mul(t, from), x.m) }); });
        });
        return out;
      }
      function axes(id) {
        var a = args(id); var o = point(ref(a[0])) || [0, 0, 0]; var two = type(id) === 'IFCAXIS2PLACEMENT2D';
        var z = two ? [0, 0, 1] : unit(point(ref(a[1])) || [0, 0, 1]) || [0, 0, 1]; var r = point(ref(two ? a[1] : a[2])) || [1, 0, 0];
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2]; var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || [1, 0, 0];
        return { o: o, x: x, y: cross(z, x), z: z };
      }
      function operator(a, n) {
        var s = num(a[3], 1); var non = /NONUNIFORM$/.test(n); var x = unit(point(ref(a[0])) || [1, 0, 0]) || [1, 0, 0]; var z = unit(point(ref(a[4])) || [0, 0, 1]) || [0, 0, 1];
        var given = point(ref(a[1])); var y = cross(z, x);
        // An axis the other way round mirrors the shape.
        if (given && given[0] * y[0] + given[1] * y[1] + given[2] * y[2] < 0) y = [-y[0], -y[1], -y[2]];
        var by3 = function (v, k) { return [v[0] * k, v[1] * k, v[2] * k]; };
        return { o: point(ref(a[2])) || [0, 0, 0], x: by3(x, s), y: by3(y, non ? num(a[5], s) : s), z: by3(z, non ? num(a[6], s) : s) };
      }
      var has = new Set();
      reps.forEach(function (j) { if (itemsOf(f.ids[j], 0).length) has.add(f.ids[j]); });
      var L = S.projectUnits(f, S.rootedIndex(f).of).factors.LENGTHUNIT || 1;
      var shapes = new Map();
      for (k = 0; k < f.count; k++) if (f.typeNames[f.types[k]] === 'IFCPRODUCTDEFINITIONSHAPE') { var own = refs(argsOf(f, k)[2]).filter(function (r) { return has.has(r); }); if (own.length) shapes.set(f.ids[k], own); }
      var elements = []; var transfer = [];
      var product = f.typeNames.map(function (n) { return !/^IFC(REL|PROPERTY|QUANTITY|CARTESIAN|DIRECTION|FACE|POLY|INDEXED|STYLED|SHAPE|PRODUCTDEFINITION|LOCALPLACEMENT|AXIS|MATERIAL|MAPPED|.*(TYPE|STYLE)$)/.test(n); });
      if (shapes.size) S.rootedIndex(f).byType.forEach(function (list, t) {
        if (!product[t]) return;
        list.forEach(function (j) {
          var a = argsOf(f, j); var shape = ref(a[6]); if (!shapes.has(shape)) return;
          var where = ref(a[5]) === null ? SAME : S.placementMatrix(f, a[5]); if (!where) { unread++; return; }
          var pts = []; var loops = []; var starts = []; var look = []; var uv = []; var seen = [];
          shapes.get(shape).forEach(function (r) {
            repOf.get(r).forEach(function (x) {
              // An IFC2X3 picture is read with the shape and with its annotation surface, which an element may both show.
              var one = faces.has(x.item) ? null : single.get(x.item);
              if (one && !wanted.has(f.ids[j])) { whole.push([f.ids[j], one.color]); return; }
              var list = one ? one.all() : faces.get(x.item); var lies = JSON.stringify(x.m); if (seen.some(function (y) { return y.list === list && y.lies === lies; })) return;
              seen.push({ list: list, lies: lies });
              var m = mul(where, x.m);
              list.forEach(function (face) {
                starts.push(loops.length); look.push(face.look);
                face.p.forEach(function (l) {
                  loops.push(pts.length / 3);
                  l.forEach(function (c) { pts.push((m.o[0] + m.x[0] * c[0] + m.y[0] * c[1] + m.z[0] * c[2]) * L, (m.o[1] + m.x[1] * c[0] + m.y[1] * c[1] + m.z[1] * c[2]) * L, (m.o[2] + m.x[2] * c[0] + m.y[2] * c[1] + m.z[2] * c[2]) * L); });
                });
                for (var q = 0; q < 3; q++) uv.push(face.uv ? face.uv[q][0] : NaN, face.uv ? face.uv[q][1] : NaN);
              });
            });
          });
          if (!look.length) return;
          starts.push(loops.length); loops.push(pts.length / 3);
          var one = { id: f.ids[j], points: new Float64Array(pts), loops: new Uint32Array(loops), faces: new Uint32Array(starts), look: new Uint32Array(look), uv: new Float32Array(uv) };
          transfer.push(one.points.buffer, one.loops.buffer, one.faces.buffer, one.look.buffer, one.uv.buffer); elements.push(one);
        });
      });
      pictures.forEach(function (p) { if (p.bytes) transfer.push(p.bytes.buffer); });
      return { result: { elements: elements, looks: looks, pictures: pictures, unread: unread, whole: whole }, transfer: transfer };
    }
    self.onmessage = function (ev) {
      try {
        var f = S.scan(new Uint8Array(ev.data.bytes), function () {});
        if (ev.data.names) { self.postMessage({ result: namesOf(f) }); return; }
        if (ev.data.one) { var all = surfacesOf(f, ev.data.one); self.postMessage({ result: all }, [all.points.buffer, all.loops.buffer, all.faces.buffer, all.look.buffer]); return; }
        var got = surfacesOf(f, undefined, ev.data.apart);
        self.postMessage({ result: got.result || got }, got.transfer || []);
      } catch (err) { self.postMessage({ error: String((err && err.message) || err) }); }
    };
  }

  D.define('data/ifc-surfaces-worker', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumIfcSurfacesWorker) }));
})();
