// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Shapes whose own points lie in map coordinates (P-1791). IFClite 19.0.0 meshes what is swept (along an alignment, or an extruded
 * outline) in single precision at the coordinates its points have, before it moves the model near the origin (18.0.0 the alignment
 * itself too): a course at northing 6 580 000 comes out up to a quarter of a metre wrong. A model that has them may also not be reckoned
 * as far away, and then the terrain (IfcTriangulatedIrregularNetwork) is rounded too. A placement is moved without loss, so the same
 * shape near the origin under a placement far away is drawn right. `find` says how the shapes are to be written so, and `apply`
 * gives the engine's own copy of the bytes with it, never the file: a line or an outline is written once more with its points a
 * whole number of kilometres nearer, what is made from it follows that one, and the elements get a placement that carries them
 * back. Everything else in the model keeps what it refers to.
 *
 * An extruded or revolved outline whose own Position lies far away has that moved instead, whatever way it is turned (P-1866).
 *
 * An element is changed only when all it is drawn from can be moved that way: solids along lines (IfcSectionedSolidHorizontal),
 * extruded outlines, pipes (IfcSweptDiskSolid), what is cut (IfcBooleanResult), lines, shells and faceted pieces. Elements that share a
 * shape are changed together or not at all. An outline with far points in a Position turned another way than its element is moved in that
 * Position, and the solids of a CSG tree by theirs (P-1919). A shape in a type's map is moved with the map's origin, so that its elements
 * keep their placement, also when several types share it (P-1975); one that something else is drawn from too stays as it is.
 *
 * The code is a named function without outer references, since it runs in the IFC worker (engines/ifc puts its source first).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumFarLines() {
    'use strict';
    var CHUNK = 8 * 1024 * 1024;
    /** Metres from the origin beyond which single precision is coarser than a millimetre, and the furthest a moved point may lie. */
    var FAR = 10000; var REACH = 200000;
    var LINES = { IFCGRADIENTCURVE: true, IFCSEGMENTEDREFERENCECURVE: true, IFCCOMPOSITECURVE: true, IFCPOLYLINE: true, IFCINDEXEDPOLYCURVE: true, IFCBOUNDINGBOX: true };
    var FACETS = { IFCPOLYGONALFACESET: true, IFCTRIANGULATEDFACESET: true, IFCTRIANGULATEDIRREGULARNETWORK: true, IFCFACETEDBREP: true, IFCSWEPTDISKSOLID: true, IFCSHELLBASEDSURFACEMODEL: true, IFCFACEBASEDSURFACEMODEL: true, IFCGEOMETRICSET: true, IFCGEOMETRICCURVESET: true };
    /** The solids of a CSG tree, each with its own Position, and the tree. */
    var TREE = ['IFCCSGSOLID', 'IFCBLOCK', 'IFCSPHERE', 'IFCRECTANGULARPYRAMID', 'IFCRIGHTCIRCULARCYLINDER', 'IFCRIGHTCIRCULARCONE']; TREE.forEach(function (n) { FACETS[n] = true; });
    /** Outlines with a Position of their own, and what is cut out of two. */
    var POSED = { IFCEXTRUDEDAREASOLID: true, IFCEXTRUDEDAREASOLIDTAPERED: true, IFCREVOLVEDAREASOLID: true }; var CUT = { IFCBOOLEANRESULT: true, IFCBOOLEANCLIPPINGRESULT: true };
    /** The shapes the engine draws wrong far away; the others follow along in the same element. */
    var WRONG = ['IFCSECTIONEDSOLIDHORIZONTAL', 'IFCGRADIENTCURVE', 'IFCSEGMENTEDREFERENCECURVE', 'IFCTRIANGULATEDIRREGULARNETWORK', 'IFCSWEPTDISKSOLID', 'IFCBOOLEANRESULT', 'IFCBOOLEANCLIPPINGRESULT'].concat(TREE, Object.keys(POSED));
    /** Classes whose first argument leads to the points. */
    var ONWARD = { IFCAXIS1PLACEMENT: true, IFCAXIS2PLACEMENTLINEAR: true, IFCAXIS2PLACEMENT2D: true, IFCAXIS2PLACEMENT3D: true, IFCCOMPOSITECURVE: true, IFCPOLYLINE: true, IFCINDEXEDPOLYCURVE: true, IFCCIRCLE: true, IFCLINE: true, IFCCLOSEDSHELL: true, IFCOPENSHELL: true, IFCCONNECTEDFACESET: true, IFCHALFSPACESOLID: true, IFCPLANE: true, IFCFACE: true, IFCFACEOUTERBOUND: true, IFCFACEBOUND: true, IFCPOLYLOOP: true, IFCBOUNDINGBOX: true };
    /** The argument that leads to an entity's first point. */
    var NEXT = { IFCGRADIENTCURVE: 2, IFCSEGMENTEDREFERENCECURVE: 2, IFCCOMPOSITECURVE: 0, IFCPOLYLINE: 0, IFCINDEXEDPOLYCURVE: 0, IFCCURVESEGMENT: 1, IFCCOMPOSITECURVESEGMENT: 2, IFCTRIMMEDCURVE: 0, IFCCIRCLE: 0, IFCLINE: 0, IFCAXIS2PLACEMENT2D: 0, IFCAXIS2PLACEMENT3D: 0, IFCSECTIONEDSOLIDHORIZONTAL: 0, IFCTRIANGULATEDIRREGULARNETWORK: 0, IFCSWEPTDISKSOLID: 0, IFCBOOLEANRESULT: 1, IFCBOOLEANCLIPPINGRESULT: 1, IFCARBITRARYCLOSEDPROFILEDEF: 2, IFCARBITRARYPROFILEDEFWITHVOIDS: 2 }; TREE.forEach(function (n) { NEXT[n] = 0; });
    /** Profiles given by measures, with a Position of their own that may be the far one (P-1975), and one put together of others. */
    var MEASURED = {}; ['RECTANGLE', 'ROUNDEDRECTANGLE', 'RECTANGLEHOLLOW', 'CIRCLE', 'CIRCLEHOLLOW', 'ELLIPSE', 'TRAPEZIUM', 'ISHAPE', 'ASYMMETRICISHAPE', 'LSHAPE', 'TSHAPE', 'USHAPE', 'CSHAPE', 'ZSHAPE'].forEach(function (n) { MEASURED['IFC' + n + 'PROFILEDEF'] = true; });
    MEASURED.IFCCOMPOSITEPROFILEDEF = true; Object.keys(MEASURED).forEach(function (n) { NEXT[n] = 2; });
    var SOLID = 'IFCSECTIONEDSOLIDHORIZONTAL';
    var isDigit = function (c) { return c >= 48 && c <= 57; };
    var isBlank = function (c) { return c === 32 || c === 10 || c === 13 || c === 9; };
    /**
     * Whether the file has points in the plane far from the origin, or a far terrain: told from the text alone, since most files
     * have none and are not to be read through. A whole number of five digits is far in metres, of eight in millimetres.
     */
    function concerns(bytes) {
      var dec = new TextDecoder('latin1'); var N = '\\s*-?\\d{'; var pair = function (n) { return '(?:' + N + n + ',}[^,()]*,[^,()]*|[^,()]*,' + N + n + ',}[^,()]*)'; };
      var point = function (n) { return new RegExp('IFCCARTESIANPOINT\\s*\\(\\s*\\(' + pair(n) + '\\)|IFCCARTESIANPOINTLIST2D\\s*\\(\\s*\\(\\s*\\(' + pair(n) + '\\)'); };
      var list = function (n) { return new RegExp('IFCCARTESIANPOINTLIST3D\\s*\\(\\s*\\(\\s*\\(' + pair(n) + ','); };
      var place = function (n) { return new RegExp('IFCCARTESIANPOINT\\s*\\(\\s*\\(' + pair(n) + ','); };
      var tests = { point5: point(5), point8: point(8), place5: place(5), place8: place(8), posed: /IFCSWEPTDISKSOLID|IFC(?:EXTRUDED|REVOLVED)AREASOLID|IFCCSGSOLID|IFCBLOCK|IFCSPHERE|IFCRECTANGULARPYRAMID|IFCRIGHTCIRCULARC/, list5: list(5), list8: list(8), ground: /IFCTRIANGULATEDIRREGULARNETWORK/, milli: /\.LENGTHUNIT\.\s*,\s*\.MILLI\./ }; var has = {};
      for (var base = 0; base < bytes.length; base += CHUNK) {
        var s = dec.decode(bytes.subarray(base, Math.min(bytes.length, base + CHUNK + 200)));
        for (var k in tests) if (!has[k] && tests[k].test(s)) has[k] = true;
        if (has.point8 || (has.list8 && (has.ground || has.posed)) || (has.place8 && has.posed)) return true;
      }
      return !has.milli && !!(has.point5 || (has.list5 && (has.ground || has.posed)) || (has.place5 && has.posed));
    }
    /** Each entity's first byte and the byte after its semicolon, by number, the numbers of the classes asked for, and the last ENDSEC. */
    function read(bytes, names) {
      var at = new Map(); var of = {}; var most = 0; var end = -1; names.forEach(function (n) { of[n] = []; });
      for (var i = 0; i < bytes.length; i++) {
        var c = bytes[i];
        if (isBlank(c)) continue;
        var from = i; var id = 0; var name = '';
        if (c === 35) {
          for (i++; isDigit(bytes[i]); i++) id = id * 10 + bytes[i] - 48;
          while (isBlank(bytes[i]) || bytes[i] === 61) i++;
        }
        var word = i; while (i < bytes.length && bytes[i] !== 40 && bytes[i] !== 59 && !isBlank(bytes[i]) && i - word < 60) i++;
        name = String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(word, i)));
        for (var quoted = false; i < bytes.length && (quoted || bytes[i] !== 59); i++) if (bytes[i] === 39) quoted = !quoted;
        if (c !== 35) { if (name === 'ENDSEC') end = from; continue; }
        at.set(id, [from, i + 1]); if (id > most) most = id;
        if (of[name]) of[name].push(id);
      }
      return { at: at, of: of, most: most, end: end };
    }
    /** An entity's class and its arguments as they are written, from its first byte and the byte after its semicolon. */
    function lineAt(bytes, place) {
      var s = new TextDecoder('latin1').decode(bytes.subarray(place[0], place[1])); var open = s.indexOf('('); var args = []; var depth = 0; var quoted = false; var from = open + 1;
      for (var i = open; i < s.length; i++) {
        var c = s[i];
        if (c === "'") quoted = !quoted;
        if (quoted) continue;
        if (c === '(') depth++; else if (c === ')') { if (--depth === 0) { args.push(s.slice(from, i).trim()); break; } } else if (c === ',' && depth === 1) { args.push(s.slice(from, i).trim()); from = i + 1; }
      }
      return { name: s.slice(s.indexOf('=') + 1, open).trim(), args: args };
    }
    /** @param {Uint8Array} bytes @returns {{edits: Array<{from: number, to: number, text: string}>, elements: number}|null} null when nothing is to change */
    function find(bytes) {
      if (!concerns(bytes)) return null;
      var dec = new TextDecoder('latin1');
      var file = read(bytes, WRONG.concat(['IFCSHAPEREPRESENTATION', 'IFCPRODUCTDEFINITIONSHAPE', 'IFCREPRESENTATIONMAP', 'IFCSIUNIT', 'IFCSTYLEDITEM']));
      if (file.end < 0) return null;
      var kept = new Map();
      /** An entity's class and its arguments as they are written. */
      var line = function (id) {
        var got = kept.get(id); if (got) return got;
        var place = file.at.get(id); if (!place) throw new Error('no #' + id);
        got = lineAt(bytes, place); kept.set(id, got); return got;
      };
      var ref = function (s) { var m = /^#(\d+)$/.exec(s || ''); if (!m) throw new Error('no reference'); return Number(m[1]); };
      var refs = function (s) { return (String(s || '').match(/#\d+/g) || []).map(function (r) { return Number(r.slice(1)); }); };
      var milli = file.of.IFCSIUNIT.some(function (id) { return /LENGTHUNIT\.\s*,\s*\.MILLI\./.test(line(id).args.join(',')); }) ? 1000 : 1;

      // The kilometres to take away: those of the first point of the first shape that lies far away.
      var numbers = function (s) { return (String(s).match(/-?\d+\.?\d*(?:E[-+]?\d+)?/gi) || []).map(Number); };
      var first = function (id) {
        var l = line(id); var a = l.args;
        if (l.name === 'IFCCARTESIANPOINT' || /^IFCCARTESIANPOINTLIST/.test(l.name)) return numbers(a[0].slice(0, 200)).slice(0, 2);
        var next = NEXT[l.name];
        if (POSED[l.name]) {
          var pose = a[1] === '$' ? null : first(ref(a[1])); var at = first(ref(a[0]));
          return !far2(at) ? (pose && far2(pose) ? pose : at) : frame(a[1]).at(at).slice(0, 2);
        }
        if (next === undefined || (MEASURED[l.name] && a[2] === '$')) return [0, 0];
        return first(refs(a[next])[0]);
      };
      /** A placement as numbers: its point, the point as many coordinates as it has, and where a point in it lies. @param {string} place a reference, or $ */
      var frame = function (place) {
        var a = place === '$' ? [] : line(ref(place)).args; var flat = place !== '$' && line(ref(place)).name === 'IFCAXIS2PLACEMENT2D';
        var way = function (s, other) { return !s || s === '$' ? other : numbers(line(ref(s)).args[0]); }; var unit = function (v) { var n = Math.hypot(v[0], v[1], v[2] || 0); if (!(n > 0)) throw new Error('no direction'); return [v[0] / n, v[1] / n, (v[2] || 0) / n]; };
        var from = a[0] ? numbers(line(ref(a[0])).args[0]) : [0, 0, 0]; if (from.length < 3) from[2] = 0;
        var z = flat ? [0, 0, 1] : unit(way(a[1], [0, 0, 1])); var x = way(a[flat ? 1 : 2], [1, 0, 0]); var d = x[0] * z[0] + x[1] * z[1] + (x[2] || 0) * z[2];
        x = unit([x[0] - d * z[0], x[1] - d * z[1], (x[2] || 0) - d * z[2]]); var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
        return { flat: flat, args: a, at: function (p) { return [0, 1, 2].map(function (k) { return from[k] + x[k] * p[0] + y[k] * p[1]; }); } };
      };
      var far2 = function (p) { return Math.max(Math.abs(p[0]), Math.abs(p[1])) >= FAR * milli; }; var away = null;
      var kilometres = function (p) { return p.map(function (v) { return Math.round(v / (1000 * milli)) * 1000 * milli; }); };
      var isFar = function (id) {
        try { var p = first(id); if (!far2(p)) return false; if (!away) away = kilometres(p); return true; } catch (_e) { return false; }
      };
      var far = new Set();
      WRONG.forEach(function (n) { file.of[n].forEach(function (id) { if (isFar(id)) far.add(id); if (kept.size > 100000) kept.clear(); }); });
      if (!far.size) return null;

      // Who uses what: the shape of an element, its representations and their items.
      var reps = new Map(); var usedBy = new Map(); var use = function (id, by) { var l = usedBy.get(id); if (l) l.push(by); else usedBy.set(id, [by]); };
      file.of.IFCSHAPEREPRESENTATION.forEach(function (id) { var items = refs(line(id).args[3]); kept.delete(id); if (!items.some(function (r) { return far.has(r); })) return; reps.set(id, items); items.forEach(function (r) { use(r, id); }); });
      var shapes = new Map(); var mapped = new Set();
      file.of.IFCREPRESENTATIONMAP.forEach(function (id) { refs(line(id).args[1]).forEach(function (r) { mapped.add(r); }); });
      file.of.IFCPRODUCTDEFINITIONSHAPE.forEach(function (id) {
        var list = refs(line(id).args[2]); kept.delete(id);
        if (list.some(function (r) { return reps.has(r); })) { shapes.set(id, list); list.forEach(function (r) { use(r, id); if (!reps.has(r)) { reps.set(r, refs(line(r).args[3])); } }); }
      });
      var maps = file.of.IFCREPRESENTATIONMAP.filter(function (id) { return reps.has(refs(line(id).args[1])[0]); });
      if (!shapes.size && !maps.length) return null;
      var owners = new Map();
      if (shapes.size) file.at.forEach(function (place, id) {
        // Only what has a GlobalId can be an element: its first argument is a text.
        var i = place[0]; while (bytes[i] !== 40 && i < place[1]) i++;
        for (i++; isBlank(bytes[i]);) i++;
        if (bytes[i] !== 39) return;
        var l = dec.decode(bytes.subarray(place[0], Math.min(place[1], place[0] + 4096)));
        if (l.indexOf('IFCREL') >= 0 || !/#\d+\s*[,)]/.test(l)) return;
        var shape = refs((l = line(id)).args[6])[0]; kept.delete(id);
        if (shape && shapes.has(shape)) { var who = owners.get(shape); if (who) who.push(id); else owners.set(shape, [id]); }
      });

      var next = Math.pow(10, String(file.most).length); var added = []; var changed = new Map(); var made = new Map(); var latest = [];
      var num = function (v) { var s = String(Math.round(v * 1e9) / 1e9); if (/e/i.test(s)) s = v.toFixed(9); return s.indexOf('.') < 0 ? s + '.' : s; };
      var write = function (name, args) { var id = next++; added.push('#' + id + '=' + name + '(' + args.join(',') + ');'); return id; };
      var nearer = function (x, y) {
        var p = [Number(x) - away[0], Number(y) - away[1]];
        if (!(Math.max(Math.abs(p[0]), Math.abs(p[1])) < REACH * milli)) throw new Error('too far from the others');
        return num(p[0]) + ',' + num(p[1]);
      };
      /** The entity once more with the argument `no` moved; each once. */
      var again = function (id, no, how) { var l = line(id); var args = l.args.slice(); args[no] = how(args[no]); return write(l.name, args); };
      var each = function (s) { return s.replace(/#(\d+)/g, function (_m, r) { return '#' + moved(Number(r)); }); };
      var moved = function (id) {
        var had = made.get(id); if (had) return had;
        var n = line(id).name; var out;
        if (n === 'IFCCARTESIANPOINT' || /^IFCCARTESIANPOINTLIST[23]D$/.test(n)) out = again(id, 0, function (s) { return s.replace(/\(\s*([^(),]+?)\s*,\s*([^(),]+?)\s*(?=[,)])/g, function (_m, x, y) { return '(' + nearer(x, y); }); });
        else if (n === 'IFCGRADIENTCURVE' || n === 'IFCSEGMENTEDREFERENCECURVE' || n === 'IFCCOMPOSITECURVESEGMENT') out = again(id, 2, each);
        else if (n === 'IFCARBITRARYCLOSEDPROFILEDEF' || (MEASURED[n] && line(id).args[2] !== '$')) out = again(id, 2, each);
        else if (n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') { var p = line(id); out = write(n, p.args.map(function (a, k) { return k < 2 ? a : each(a); })); } else if (n === 'IFCCURVESEGMENT') out = again(id, 1, each);
        else if (CUT[n] || POSED[n]) { out = write(n, solid(id)); paint(id, out); }
        else if (n === 'IFCPOLYGONALBOUNDEDHALFSPACE') out = write(n, line(id).args.map(function (a, k) { return k === 0 || k === 2 ? each(a) : a; }));
        else if (ONWARD[n] || FACETS[n]) out = again(id, 0, each);
        else if (n === 'IFCPOINTBYDISTANCEEXPRESSION') out = again(id, 4, each);
        else if (n === 'IFCTRIMMEDCURVE') { var l = line(id); out = write(n, l.args.map(function (a, k) { return k < 3 ? each(a) : a; })); } else throw new Error(n);
        made.set(id, out); latest.push([made, id]); return out;
      };
      /** The placement again with its point where `by` lies in it, less `less`: what lies in it is then moved back by `by`. */
      var carried = function (place, by, less) {
        var f = frame(place); var p = f.at(by); if (less && !(Math.max(Math.abs(p[0] - less[0]), Math.abs(p[1] - less[1])) < REACH * milli)) throw new Error('too far from the others');
        var at = '#' + write('IFCCARTESIANPOINT', ['(' + [p[0] - (less ? less[0] : 0), p[1] - (less ? less[1] : 0)].concat(f.flat ? [] : [p[2]]).map(num).join(',') + ')']);
        return '#' + write(f.flat ? 'IFCAXIS2PLACEMENT2D' : 'IFCAXIS2PLACEMENT3D', [at].concat(place === '$' ? ['$', '$'] : f.args.slice(1)));
      };
      /** What the texts refer to moved by the kilometres `by` instead, each once per move. */
      var others = new Map();
      var movedBy = function (by, texts) {
        var was = [away, made]; var key = by.join(); if (!others.has(key)) others.set(key, new Map());
        away = by; made = others.get(key);
        try { return texts.map(each); } finally { away = was[0]; made = was[1]; }
      };
      /** Whether an extruded outline lies as the element does, so that a move of its points is the same move of the element. */
      var straight = function (place) {
        if (place === '$') return true;
        var args = line(ref(place)).args; var way = function (a, want) { return !a || a === '$' || numbers(line(ref(a)).args[0]).every(function (v, k) { return Math.abs(v - want[k]) < 1e-12; }); };
        return way(args[1], [0, 0, 1]) && way(args[2], [1, 0, 0]);
      };
      /** The arguments of an outline's solid or of a cut one, moved: by the Position when that lies far away, else by the outline's points. */
      var solid = function (id) {
        var l = line(id); if (CUT[l.name]) return l.args.map(function (a, k) { return k ? each(a) : a; });
        var posed = l.args[1] !== '$' && far2(first(ref(l.args[1]))); var drawn = first(ref(l.args[0]));
        // An outline with far points of its own, in a Position that is turned or far away too, is moved in that Position (P-1919).
        if (far2(drawn) && (posed || !(l.name === 'IFCEXTRUDEDAREASOLID' && straight(l.args[1])))) {
          var by = kilometres(drawn); var own = l.name === 'IFCREVOLVEDAREASOLID' ? 2 : l.name === 'IFCEXTRUDEDAREASOLIDTAPERED' ? 4 : 0; var got = movedBy(by, own ? [l.args[0], l.args[own]] : [l.args[0]]); var place = carried(l.args[1], by, away);
          return l.args.map(function (a, k) { return k === 0 ? got[0] : k === 1 ? place : own && k === own ? got[1] : a; });
        }
        if (!posed && !(l.name === 'IFCEXTRUDEDAREASOLID' && straight(l.args[1]))) throw new Error('turned');
        return l.args.map(function (a, k) { return k === (posed ? 1 : 0) ? each(a) : a; });
      };
      /** A solid within a cut one keeps its colour, which the file gives the solid by its number. */
      var styles = null;
      var paint = function (id, to) {
        if (!styles) { styles = new Map(); file.of.IFCSTYLEDITEM.forEach(function (s) { var a = line(s).args; kept.delete(s); if (a[0] !== '$') styles.set(a[0], a); }); }
        var a = styles.get('#' + id); if (a) write('IFCSTYLEDITEM', ['#' + to, a[1], a[2]]);
      };
      /** An item moved: the number of the new one, or its own with the new arguments in `changed`; 0 when it cannot be. */
      var tried = new Map(); var fresh = new Map();
      var tryItem = function (item) {
        if (tried.has(item)) return tried.get(item);
        var was = added.length; var id = next; var out = item; latest = [];
        try {
          var l = line(item); var args = l.args.slice();
          if (LINES[l.name]) out = moved(item);
          else {
            if (CUT[l.name] || POSED[l.name]) args = solid(item);
            else { if (!FACETS[l.name] && l.name !== SOLID) throw new Error(l.name); args[0] = each(args[0]); if (l.name === SOLID) args[2] = each(args[2]); }
            fresh.set(item, { name: l.name, args: args });
          }
        } catch (_e) { added.length = was; next = id; latest.forEach(function (x) { x[0].delete(x[1]); }); out = 0; }
        tried.set(item, out); return out;
      };
      // An element, its representations and their items move together with all that share them, or stay: what cannot move takes the
      // others with it until nothing changes.
      var stay = new Set(); var count = 0; var middle = 0;
      var fails = {
        shape: function (id) { return !owners.has(id) || shapes.get(id).some(function (r) { return stay.has(r); }); },
        rep: function (id) { return mapped.has(id) || reps.get(id).some(function (x) { return !tryItem(x) || stay.has(x); }) || (usedBy.get(id) || []).some(function (s) { return stay.has(s); }); },
      };
      for (var more = true; more;) {
        more = false;
        var leave = function (id) { stay.add(id); more = true; };
        shapes.forEach(function (_list, id) { if (!stay.has(id) && fails.shape(id)) leave(id); });
        reps.forEach(function (items, id) {
          // A representation of no element (a shape aspect's) has no say.
          if (!stay.has(id) && ((usedBy.get(id) || []).length || mapped.has(id)) && fails.rep(id)) leave(id);
          if (stay.has(id)) items.forEach(function (x) { if (fresh.has(x) && !stay.has(x)) leave(x); });
        });
      }
      var redo = function (rep) {
        var items = reps.get(rep); var row = items.map(tryItem); items.forEach(function (x) { if (fresh.has(x)) changed.set(x, fresh.get(x)); });
        if (row.some(function (r, k) { return r !== items[k]; })) { var l = line(rep); changed.set(rep, { name: l.name, args: l.args.slice(0, 3).concat('(' + row.map(function (r) { return '#' + r; }).join(',') + ')') }); }
      };
      // A type's shape with far points of its own (P-1919): the points are moved and the map's origin carries them back, so that the elements
      // are left as they are. The engine places what is mapped at the origin's point, not from it. Types that share a shape, or a part of
      // one, get an origin each and are changed together or not at all (P-1975).
      var typed = new Map(); maps.forEach(function (id) { var r = refs(line(id).args[1])[0]; var l = typed.get(r); if (l) l.push(id); else typed.set(r, [id]); });
      var fits = function (rep) {
        if ((usedBy.get(rep) || []).length || !reps.get(rep).every(function (x) { return tryItem(x) && usedBy.get(x).every(function (r) { return typed.has(r) || !((usedBy.get(r) || []).length || mapped.has(r)); }); })) return false;
        try { typed.get(rep).forEach(function (id) { frame(line(id).args[0]); }); return true; } catch (_e) { return false; } // an origin that cannot be read
      };
      for (var fewer = true; fewer;) { fewer = false; typed.forEach(function (_ids, rep) { if (!fits(rep)) { typed.delete(rep); fewer = true; } }); }
      typed.forEach(function (ids, rep) {
        redo(rep);
        ids.forEach(function (id) { var a = line(id).args; changed.set(id, { name: 'IFCREPRESENTATIONMAP', args: [carried(a[0], away, null), a[1]] }); count++; });
      });
      shapes.forEach(function (list, shape) {
        if (stay.has(shape)) return;
        list.forEach(redo);
        owners.get(shape).forEach(function (id) {
          var e = line(id); var args = e.args.slice();
          if (!middle) middle = write('IFCAXIS2PLACEMENT3D', ['#' + write('IFCCARTESIANPOINT', ['(' + num(away[0]) + ',' + num(away[1]) + ',0.)']), '$', '$']);
          args[5] = '#' + write('IFCLOCALPLACEMENT', [args[5], '#' + middle]);
          changed.set(id, { name: e.name, args: args }); count++;
        });
      });
      if (!count) return null;
      var edits = Array.from(changed, function (x) { var place = file.at.get(x[0]); return { from: place[0], to: place[1], text: '#' + x[0] + '=' + x[1].name + '(' + x[1].args.join(',') + ');' }; });
      edits.push({ from: file.end, to: file.end, text: added.join('\n') + '\n' }); edits.sort(function (a, b) { return a.from - b.from; });
      return { edits: edits, elements: count };
    }
    /** A copy of the bytes with what `find` gave; the bytes themselves when it gave nothing. @param {Uint8Array} bytes @param {any} found @returns {Uint8Array} */
    function apply(bytes, found) {
      if (!found) return bytes;
      var size = found.edits.reduce(function (n, e) { return n + e.text.length - (e.to - e.from); }, bytes.length); var out = new Uint8Array(size); var at = 0; var from = 0;
      found.edits.forEach(function (e) {
        out.set(bytes.subarray(from, e.from), at); at += e.from - from;
        for (var i = 0; i < e.text.length; i++) out[at++] = e.text.charCodeAt(i);
        from = e.to;
      });
      out.set(bytes.subarray(from), at);
      return out;
    }
    return { find: find, apply: apply, read: read, line: lineAt };
  }

  D.define('engines/ifc/far-lines', [], () => ({ source: dataspatiumFarLines.toString(), core: dataspatiumFarLines }));
})();
