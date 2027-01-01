// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC geometry with web-ifc (MPL-2.0, unchanged files): the classic IIFE build of its API and the single-threaded
 * WebAssembly build run in one of Dataspatium's shimmed Blob workers. An IFC file comes back as triangle meshes in
 * metres, Y up and moved near the origin: one batch per surface colour with a vertex attribute that says which
 * element a vertex belongs to, a table of each element's index ranges (for highlighting and hiding without one draw
 * call per element), and per element the surface area, volume and bounding box measured on the triangles. The tables
 * of an IFC file come from the app's own STEP reader (data/ifc-step); web-ifc is only asked for geometry.
 *
 * The geometry passes through a driver with one small interface (`start`, `open`, `each`, `coordination`, `close`, `memory`), so
 * that IFClite (MPL-2.0) and web-ifc stand side by side (F558, F561 a); IFClite is the default and web-ifc a choice (F569 b).
 * IFClite runs in a worker of its own, whose source begins with IFClite's classic script (made from its ES modules by
 * tools/wrap_assets.py, F557 a); its WebAssembly comes with the app, like web-ifc's. The engine is chosen under Hantera →
 * Komponenter (the setting `ifc.engine`), by `?ifc=web-ifc` for a whole test run, or per call with `engine`. The IFC graph is made
 * by data/ifc-step from IFClite's schema tables, without either engine.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** How many numbers an element's measures are handed over as (the worker's `handOver`). */
  const STAT = 15;
  /** An element's measures, [id, area, volume, min, max, [plan, side, length, height] or null, number], out of the numbers handed over; the worker has it too. @param {Float64Array} v @param {number} o @returns {any[]} */
  function statRow(v, o) { return [v[o], v[o + 1], v[o + 2], [v[o + 3], v[o + 4], v[o + 5]], [v[o + 6], v[o + 7], v[o + 8]], v[o + 9] ? [v[o + 10], v[o + 11], v[o + 12], v[o + 13]] : null, v[o + 14]]; }
  /** Runs inside the worker. */
  function dataspatiumIfcWorker() {
    'use strict';
    var api = null;
    var LIB = null;
    var starting = null;
    /** web-ifc's type code of IfcSpace (its constant in the build, this value when the build lacks it). */
    var SPACE = 3856911033;
    /**
     * The web-ifc driver. `each(model, types, onElement, wanted)` calls `onElement(id, placed)` once per element with geometry (with
     * `types` a list of IFC type names, only those; with `wanted` a Set of ids, only those, without making the others), where each placed geometry is {v, ix, m, color}: `v` position and normal per vertex
     * (stride 6), `ix` its triangles, `m` a column-major 4×4 that places it in the view's frame (metres, Y up) and `color` {x, y,
     * z, w}. `open(bytes, toOrigin)` moves a model far from the origin near it when `toOrigin` is set, and `coordination(model)`
     * gives that move back as a column-major 4×4.
     */
    var webIfc = {
      name: 'web-ifc',
      start: function () {
        if (starting) return starting;
        starting = fetch('dataspatium-asset://web-ifc/web-ifc-api-iife.js').then(function (r) { return r.text(); }).then(function (text) {
          self.__dataspatium.runScript(text + '\n;self.DataspatiumWebIfc = WebIFC;', 'dataspatium-asset://web-ifc/web-ifc-api-iife.js');
          var lib = self.DataspatiumWebIfc;
          LIB = lib;
          api = new lib.IfcAPI();
          if (typeof lib.IFCSPACE === 'number') SPACE = lib.IFCSPACE;
          api.SetWasmPath('dataspatium-asset://web-ifc/', true);
          return api.Init(undefined, true);
        });
        return starting;
      },
      open: function (bytes, toOrigin) {
        // The bytes are this worker's own copy.
        var solids = dataspatiumCsgSolids(dataspatiumFarLines()); bytes = solids.apply(bytes, solids.find(bytes));
        dataspatiumGroundVoids().apply(bytes, dataspatiumGroundVoids().find(bytes));
        // It would draw the service space of an installation as its body (engines/ifc/clearances); IFClite does not.
        dataspatiumClearances().hide(bytes, dataspatiumClearances().find(bytes));
        // It knows IFC 4.3 by every name but IFC4X3_TC1: one as long that it reads the same way takes its place in this copy.
        var named = /FILE_SCHEMA\s*\(\s*\(\s*'IFC4X3_(?=TC1')/i.exec(String.fromCharCode.apply(null, bytes.subarray(0, 8192)));
        if (named) bytes.set([82, 67, 52], named.index + named[0].length);
        var model = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: !!toOrigin });
        if (model < 0) throw new Error('web-ifc could not open the file');
        return model;
      },
      each: function (model, types, onElement, wanted) {
        var visit = function (mesh) {
          if (wanted && !wanted.has(mesh.expressID)) return;
          var placed = [];
          var count = mesh.geometries.size();
          for (var g = 0; g < count; g++) {
            var one = mesh.geometries.get(g);
            var geom = api.GetGeometry(model, one.geometryExpressID);
            // GetVertexArray and GetIndexArray return copies, so the geometry can be freed at once.
            placed.push({ v: api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize()), ix: api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize()), m: one.flatTransformation, color: one.color });
            geom.delete();
          }
          onElement(mesh.expressID, placed);
        };
        if (types) api.StreamAllMeshesWithTypes(model, types.map(function (t) { return t === 'IFCSPACE' ? SPACE : LIB[t]; }), visit);
        else api.StreamAllMeshes(model, visit);
      },
      coordination: function (model) { return Array.from(api.GetCoordinationMatrix(model)); },
      /** The spaces kept free (`liteFree`), as a Set of ids. */
      free: function (model) {
        var out = new Set(); if (typeof LIB.IFCVIRTUALELEMENT !== 'number') return out;
        var ids = api.GetLineIDsWithType(model, LIB.IFCVIRTUALELEMENT);
        for (var i = 0; i < ids.size(); i++) { var id = ids.get(i); var line = api.GetLine(model, id); if (!line || !line.PredefinedType || line.PredefinedType.value !== 'PROVISIONFORVOID') out.add(id); }
        return out;
      },
      close: function (model) { api.CloseModel(model); },
      /** The engine's WebAssembly memory in bytes, which only grows. */
      memory: function () { var M = (api && api.wasmModule) || {}; var heap = M.HEAPU8 || M.HEAP8; return heap ? heap.buffer.byteLength : (M.wasmMemory ? M.wasmMemory.buffer.byteLength : null); }
    };
    /**
     * The IFClite driver (F558, F561 a), in a worker of its own whose source begins with IFClite's classic script
     * (`self.IfcLiteWasm`, made by tools/wrap_assets.py); the WebAssembly comes as bytes in a `lite` message. The file goes into
     * the engine once (`setSourceBytes`) and the pre-pass runs once, then the jobs a few hundred at a time. Its meshes come
     * in the view's frame (Y up, metres) around their own origin, so each placed geometry is {p, n, ix, m, color}: positions and
     * normals apart, `m` a move to the origin. IfcSpace and openings are left out as web-ifc's StreamAllMeshes leaves them out.
     * Bodies in a context marked 'Plan', which IFClite leaves out, are taken in (engines/ifc/plan-bodies, P-189), and a terrain's
     * triangles marked as taken away are left out by both engines (engines/ifc/ground-voids). Alignments in map coordinates are
     * laid near the origin under a placement that carries them back (engines/ifc/far-lines, P-1791), and the solids of a CSG tree that
     * no engine makes are written as ones it does (engines/ifc/csg-solids, P-1975).
     */
    var liteBinary = null;
    var liteStarting = null;
    /** The detail of curved surfaces (`setTessellationQuality`): null for the engine's own, or 'low' and the other levels. */
    var liteDetail = null;
    /**
     * The files the first worker keeps open, each with its pre-pass, by the number of its meshing (`pooled`): two models may be meshed
     * at once. `liteMissed` lets go of one when its parts are made, and `liteDrop` when they are not to be.
     */
    var liteHeld = new Map();
    /** @param {number} at the meshing's number @returns {any} the file it opened */
    function heldAt(at) { var model = liteHeld.get(at); if (!model) throw new Error('IFClite has no file open in this worker'); return model; }
    /** @param {number} at as `heldAt`'s; one that is gone already is no fault */
    function dropHeld(at) { var model = liteHeld.get(at); if (!model) return; liteHeld.delete(at); ifcLite.letGo(model); ifcLite.close(model); }
    var LITE_SKIP = { IFCSPACE: true, IFCOPENINGELEMENT: true, IFCOPENINGSTANDARDCASE: true };
    var LITE_CHUNK = 400;
    /** Metres from the origin beyond which single precision is coarser than a millimetre. */
    var LITE_FAR = 10000;
    /** Elements beyond it lie in batches with an origin of their own, one for each so many metres (P-1892). */
    var ORIGIN_STEP = 4000;
    /** The entity name a job's bytes start with (`#12=IFCWALL(`), upper case. */
    function liteType(bytes, at) {
      var i = at; var end = Math.min(bytes.length, at + 80);
      while (i < end && bytes[i] !== 61) i++;
      i++;
      while (i < end && bytes[i] === 32) i++;
      var s = '';
      for (; i < end && bytes[i] !== 40 && bytes[i] !== 32; i++) s += String.fromCharCode(bytes[i]);
      return s.toUpperCase();
    }
    /**
     * A space kept free (IfcVirtualElement: a saved swept path, a clearance) is no part of the building and stands over what it is about, so it
     * is drawn see-through (G757); a proposal for a hole is one of that class too, and is looked at as a body.
     */
    function liteFree(bytes, from, to) {
      if (liteType(bytes, from) !== 'IFCVIRTUALELEMENT') return false;
      var s = ''; for (var i = Math.max(from, to - 40); i < to; i++) s += String.fromCharCode(bytes[i]);
      return s.toUpperCase().indexOf('.PROVISIONFORVOID.') < 0;
    }
    /** One element's placed geometries in the colours that a space kept free is drawn in. */
    function seeThrough(placed) { for (var g = 0; g < placed.length; g++) { var c = placed[g].color; placed[g].color = { x: c.x, y: c.y, z: c.z, w: Math.min(c.w, 0.3) }; } }
    /**
     * A wall, slab, roof or covering whose layers' materials have colours of their own is solid when any of its layers is: where the
     * engine does not cut the layers apart it gives the whole body the see-through one's colour, so that one takes the first solid one's (G347).
     */
    function liteSolid(bytes, pp) {
      var ids = pp.materialElementIds; var counts = pp.materialColorCounts; var c = pp.materialColors;
      if (!ids || !ids.length || !counts || !c) return;
      var layered = new Set(); var known = new Set(ids); var ask = [];
      for (var j = 0; j < pp.jobs.length; j += 3) {
        if (!/^IFC(WALL|SLAB|ROOF|COVERING)/.test(liteType(bytes, pp.jobs[j + 1]))) continue;
        layered.add(pp.jobs[j]); if (known.has(pp.jobs[j])) ask.push(pp.jobs[j], pp.jobs[j + 1], pp.jobs[j + 2]);
      }
      // A body with a style of its own keeps it where the engine cuts the layers apart too (P-1933).
      var place = new Map(); for (var s = 0; s < pp.styleIds.length; s++) place.set(pp.styleIds[s], s * 4);
      pp.ownColors = new Map();
      dataspatiumPlanBodies().styled(bytes, ask, new Set(place.keys())).forEach(function (item, id) { pp.ownColors.set(id, Array.from(pp.styleColors.slice(place.get(item), place.get(item) + 4), function (x) { return x / 255; })); });
      for (var i = 0, at = 0; i < ids.length; at += counts[i] * 4, i++) {
        var end = at + counts[i] * 4; var solid = at;
        while (solid < end && c[solid + 3] < 252) solid += 4;
        if (solid >= end || !layered.has(ids[i])) continue;
        for (var k = at; k < end; k += 4) if (c[k + 3] < 252) for (var n = 0; n < 4; n++) c[k + n] = c[solid + n];
      }
    }
    var ifcLite = {
      name: 'ifclite',
      start: function () {
        if (liteStarting) return liteStarting;
        if (!self.IfcLiteWasm || !liteBinary) return Promise.reject(new Error('IFClite is not loaded in this worker'));
        // The engine writes its own progress notes to the console; they go, everything else stays.
        var log = console.log;
        try { console.log = function (first) { if (typeof first === 'string' && first.indexOf('[ifc-lite') === 0) return; log.apply(console, arguments); }; } catch (_e) { /* a console that cannot change keeps its notes */ }
        liteStarting = WebAssembly.compile(liteBinary).then(function (mod) {
          liteBinary = null;
          self.IfcLiteWasm.initSync({ module: mod });
        });
        return liteStarting;
      },
      open: function (bytes, toOrigin, given, at) {
        var api = new self.IfcLiteWasm.IfcAPI();
        if (liteDetail && api.setTessellationQuality) api.setTessellationQuality(liteDetail);
        // The bytes are this worker's own copy; a helper gets the places from the worker that read the file through.
        var solids = dataspatiumCsgSolids(dataspatiumFarLines()); var csg = given ? given.csgSolids : solids.find(bytes); bytes = solids.apply(bytes, csg);
        var lines = given ? given.farLines : dataspatiumFarLines().find(bytes);
        bytes = dataspatiumFarLines().apply(bytes, lines);
        var plan = given ? given.planBodies : dataspatiumPlanBodies().find(bytes);
        dataspatiumPlanBodies().apply(bytes, plan);
        var gone = given ? given.groundVoids : dataspatiumGroundVoids().find(bytes);
        dataspatiumGroundVoids().apply(bytes, gone);
        api.setSourceBytes(bytes);
        // A helper worker gets the pre-pass another worker made, so the file is read through once (PLAN 14 d).
        var pp = given || api.buildPrePassOnce(bytes);
        if (!pp || !(given || pp.jobs)) { api.free(); throw new Error('IFClite could not open the file'); }
        if (!given) liteSolid(bytes, pp);
        if (pp.styleFinishes && api.setStyleFinishes) api.setStyleFinishes(pp.styleIds, pp.styleFinishes);
        var o = pp.rtcOffset || [0, 0, 0];
        // Far from the origin the engine moves the model by its RTC offset (IFC's axes, metres), always, since it otherwise rounds points
        // at map coordinates to a quarter of a metre; without toOrigin `run` moves what it made back, in double precision (P-1865).
        // `at`, the move of another reading (`coordination`), lays a few of a model's elements where they stand among its others (P-3178).
        var shift = at ? !!(at[12] || at[13] || at[14]) : !!pp.needsShift; var rtc = !shift ? [0, 0, 0] : at ? [-at[12], at[14], -at[13]] : [o[0], o[1], o[2]];
        return { api: api, pp: pp, bytes: bytes, plan: plan, gone: gone, lines: lines, csg: csg, rtc: rtc, shift: shift, back: toOrigin ? [0, 0, 0] : [rtc[0], rtc[2], -rtc[1]] };
      },
      /**
       * Walls and slabs made whole, not cut into bands by their material's layers: an empty index of the layers stands in for the file's.
       * The bands have open surfaces between them, which would tell of the layers and not of the shape, and a pipe
       * through them would be outside every one of them (G494).
       */
      whole: function (model) { var none = new Uint32Array(0); var no = new Float64Array(0); model.api.setMaterialLayerIndex(none, none, none, no, no, none, no); },
      /** The spaces kept free (`liteFree`) among some jobs, or all of them. */
      free: function (model, jobs) { var of = jobs || model.pp.jobs; var out = new Set(); for (var j = 0; j < of.length; j += 3) if (liteFree(model.bytes, of[j + 1], of[j + 2])) out.add(of[j]); return out; },
      each: function (model, types, onElement, wanted) { ifcLite.run(model, ifcLite.jobs(model, types, wanted), onElement); },
      /**
       * The jobs (id, first byte, last byte) to mesh: `types` only those, otherwise all but rooms, openings and types (IfcDoorType,
       * IfcWindowStyle …, whose RepresentationMaps the engine meshes at their own origin, though only their occurrences are in the
       * model); `wanted` only those ids.
       */
      jobs: function (model, types, wanted) {
        var jobs = model.pp.jobs; var keep = [];
        for (var j = 0; j < jobs.length; j += 3) {
          if (wanted && !wanted.has(jobs[j])) continue;
          var t = liteType(model.bytes, jobs[j + 1]);
          if (types ? types.indexOf(t) < 0 : (LITE_SKIP[t] || /(TYPE|STYLE)$/.test(t))) continue;
          keep.push(jobs[j], jobs[j + 1], jobs[j + 2]);
        }
        return keep;
      },
      /**
       * Some jobs' placed geometries by element, made with the offset `r` (IFC's axes; none when `shift` is false) and moved by `back` in
       * the view's frame, in double precision.
       */
      make: function (model, jobs, r, shift, back) {
        var pp = model.pp; var byId = new Map();
        var col = model.api.processGeometryBatchFromSource(new Uint32Array(jobs), pp.unitScale, r[0], r[1], r[2], shift, pp.voidKeys, pp.voidCounts, pp.voidValues, pp.styleIds, pp.styleColors, pp.planeAngleToRadians, pp.materialElementIds, pp.materialColorCounts, pp.materialColors);
        try {
          for (var i = 0; i < col.length; i++) {
            var mesh = col.get(i);
            if (!mesh) continue;
            try {
              var id = mesh.expressId; var c = (mesh.materialId !== undefined && pp.ownColors && pp.ownColors.get(id)) || mesh.color || [0.8, 0.8, 0.8, 1]; var or = mesh.origin;
              var placed = byId.get(id);
              if (!placed) { placed = []; byId.set(id, placed); }
              placed.push({ p: mesh.positions, n: mesh.normals, ix: mesh.indices, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (or && or.length === 3 ? or[0] : 0) + back[0], (or && or.length === 3 ? or[1] : 0) + back[1], (or && or.length === 3 ? or[2] : 0) + back[2], 1], color: { x: c[0], y: c[1], z: c[2], w: c[3] } });
            } finally { if (mesh.free) mesh.free(); }
          }
        } finally { col.free(); }
        return byId;
      },
      /**
       * Meshes for some jobs, a few hundred at a time; each element's placed geometries go to `onElement`. When only a few parts of a model
       * stand far away, IFClite gives no offset (needsShift) and rounds those parts' points. With any offset at all it reckons in
       * double precision, so the elements that came out far away are made once more with one of a metre (P-1875).
       */
      run: function (model, keep, onElement) {
        var drawn = new Set(); var back = model.back;
        var isFar = function (g) { return g.p.length > 2 && (Math.abs(g.p[0] + g.m[12]) > LITE_FAR || Math.abs(g.p[1] + g.m[13]) > LITE_FAR || Math.abs(g.p[2] + g.m[14]) > LITE_FAR); };
        for (var s = 0; s < keep.length; s += LITE_CHUNK * 3) {
          var jobs = Array.prototype.slice.call(keep, s, s + LITE_CHUNK * 3);
          var byId = ifcLite.make(model, jobs, model.rtc, model.shift, back);
          if (!model.shift) {
            var again = [];
            for (var j = 0; j < jobs.length; j += 3) if ((byId.get(jobs[j]) || []).some(isFar)) again.push(jobs[j], jobs[j + 1], jobs[j + 2]);
            if (again.length) ifcLite.make(model, again, [1, 0, 0], true, [1, 0, 0]).forEach(function (placed, id) { if (byId.has(id)) byId.set(id, placed); });
          }
          byId.forEach(function (placed, id) {
            if (placed.some(function (g) { return g.ix.length > 0; })) drawn.add(id);
            onElement(id, placed);
          });
        }
        model.missed = [];
        for (var k = 0; k < keep.length; k += 3) if (!drawn.has(keep[k])) model.missed.push(keep[k], keep[k + 1], keep[k + 2]);
      },
      /** The elements of the latest `run` that have a body in the file and gave no triangles: the engine says nothing of them itself. */
      failed: function (model) { return dataspatiumPlanBodies().withBody(model.bytes, model.missed || []); },
      /** The engine has the file in its own memory once it is open: this copy is let go of at once, not when the browser gets to it (P-3274). */
      letGo: function (model) { var b = model.bytes; model.bytes = null; if (b && /** @type {any} */ (b.buffer).transfer) /** @type {any} */ (b.buffer).transfer(0); },
      // The view's frame is the model's own Y-up frame less the RTC offset, (x, y, z) in IFC's axes being (x, z, -y) in the view's; what
      // `run` moves back has the model's own frame.
      coordination: function (model) { var r = model.rtc; var b = model.back; return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, b[0] - r[0], b[1] - r[2], b[2] + r[1], 1]; },
      close: function (model) { if (model.api.clearPrePassCache) model.api.clearPrePassCache(); model.api.free(); model.pp = null; model.bytes = null; },
      memory: function () { try { return self.IfcLiteWasm.get_memory().buffer.byteLength; } catch (_e) { return null; } }
    };
    /** The drivers by name; the message's `engine` picks one, IFClite when it names none. */
    var DRIVERS = { 'web-ifc': webIfc, 'ifclite': ifcLite };
    function driverOf(msg) {
      var d = DRIVERS[(msg && msg.engine) || 'ifclite'];
      if (!d) throw new Error('Unknown IFC engine: ' + msg.engine);
      return d;
    }
    // The take-off measures of an element (PLAN AI), in the mesh's frame (metres, Y up): the plan area is the horizontal projection
    // of the closed surface, half of the projected area of all its triangles; the side area is one side of the main vertical faces,
    // a quarter of the largest eigenvalue of the horizontal normals' tensor weighted by area (a wall's two sides give four times one
    // side); the length is the extent along the main horizontal direction, perpendicular to those faces, read from the extents along
    // 16 fixed directions (at most 0.5 % short); the height is the vertical extent.
    var DIRS = 16; var DCOS = []; var DSIN = [];
    for (var di = 0; di < DIRS; di++) { DCOS.push(Math.cos(di * Math.PI / DIRS)); DSIN.push(Math.sin(di * Math.PI / DIRS)); }
    function newStats() {
      var lo = new Float64Array(DIRS); var hi = new Float64Array(DIRS); lo.fill(Infinity); hi.fill(-Infinity);
      return { area: 0, volume: 0, ref: null, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], plan: 0, sxx: 0, sxz: 0, szz: 0, lo: lo, hi: hi };
    }
    function measureVertex(st, x, z) {
      for (var i = 0; i < DIRS; i++) { var p = x * DCOS[i] + z * DSIN[i]; if (p < st.lo[i]) st.lo[i] = p; if (p > st.hi[i]) st.hi[i] = p; }
    }
    function measureTriangle(st, kx, ky, kz) {
      st.plan += Math.abs(ky) / 4;
      var h = Math.sqrt(kx * kx + kz * kz);
      if (h > 0) { st.sxx += kx * kx / h; st.sxz += kx * kz / h; st.szz += kz * kz / h; }
    }
    /** [plan area, side area, length, height] of an element. */
    function measures(st) {
      if (!(st.max[1] >= st.min[1])) return null;
      var half = (st.sxx + st.szz) / 2; var dev = Math.sqrt((st.sxx - st.szz) * (st.sxx - st.szz) / 4 + st.sxz * st.sxz);
      var side = (half + dev) / 4;
      var length;
      if (st.sxx + st.szz > 0) {
        var along = 0.5 * Math.atan2(2 * st.sxz, st.sxx - st.szz) + Math.PI / 2;
        along = ((along % Math.PI) + Math.PI) % Math.PI;
        var k = Math.round(along / (Math.PI / DIRS)) % DIRS;
        length = st.hi[k] - st.lo[k];
      } else {
        length = 0;
        for (var i = 0; i < DIRS; i++) if (st.hi[i] - st.lo[i] > length) length = st.hi[i] - st.lo[i];
      }
      return [st.plan, side, length, st.max[1] - st.min[1]];
    }
    function grown(arr, need) {
      if (arr.length >= need) return arr;
      var next = new arr.constructor(Math.max(need, Math.ceil(arr.length * 1.6)));
      next.set(arr);
      return next;
    }
    /**
     * The origin of what stands at `p` in the view, null near the view's own. A batch with an origin holds its positions in the view
     * as the others do, but in double precision; who draws or writes them in single precision takes the origin away first (P-1892).
     */
    function originOf(p) {
      if (Math.abs(p[0]) <= LITE_FAR && Math.abs(p[1]) <= LITE_FAR && Math.abs(p[2]) <= LITE_FAR) return null;
      return p.map(function (v) { return Math.round(v / ORIGIN_STEP) * ORIGIN_STEP; });
    }
    /** Room for `n` coordinates of a batch with the origin `origin`, or none. */
    function roomFor(origin, n) { return origin ? new Float64Array(n) : new Float32Array(n); }
    function newBatch(color, origin) {
      return { color: color, origin: origin, vertices: 0, indices: 0, positions: roomFor(origin, 30000), normals: new Float32Array(30000), ids: new Uint8Array(30000), elems: new Float32Array(10000), index: new Uint32Array(30000) };
    }
    function newAcc() { return { batches: [], byColor: new Map(), ranges: [], stats: new Map(), nElem: 0 }; }
    /**
     * One placed geometry `g` into the batches of its colour: `g.v` holds position and normal per vertex (stride 6), or `g.p` and
     * `g.n` hold them apart; `g.m` is a column-major 4×4 that places it in the view's frame (Y up), `g.color` the colour {x, y, z, w}.
     */
    function addPlaced(acc, id, g) {
      var P = g.p || g.v; var N = g.p ? g.n : g.v; var sp = g.p ? 3 : 6; var sn = g.p ? 0 : 3;
      var ix = g.ix; var m = g.m; var col = g.color;
      var st = acc.stats.get(id);
      if (!st) { st = newStats(); st.n = acc.nElem++; acc.stats.set(id, st); }
      // The whole element goes by its first corner, so that its parts of several colours share one origin.
      if (!st.ref && P.length) {
        st.ref = [m[0] * P[0] + m[4] * P[1] + m[8] * P[2] + m[12], m[1] * P[0] + m[5] * P[1] + m[9] * P[2] + m[13], m[2] * P[0] + m[6] * P[1] + m[10] * P[2] + m[14]];
        st.origin = originOf(st.ref);
      }
      var key = batchKey([col.x, col.y, col.z, col.w], st.origin);
      var bi = acc.byColor.get(key);
      if (bi === undefined) { bi = acc.batches.length; acc.byColor.set(key, bi); acc.batches.push(newBatch([col.x, col.y, col.z, col.w], st.origin || null)); }
      var b = acc.batches[bi];
      var n = P.length / sp;
      var base = b.vertices;
      b.positions = grown(b.positions, (base + n) * 3);
      b.normals = grown(b.normals, (base + n) * 3);
      b.ids = grown(b.ids, (base + n) * 3);
      b.elems = grown(b.elems, base + n);
      var pos = b.positions; var nor = b.normals; var ids = b.ids; var elems = b.elems;
      var r = (id >>> 16) & 255; var gr = (id >>> 8) & 255; var bl = id & 255;
      // The placed positions in double precision around the element's first vertex, for its volume (below).
      var w = new Float64Array(n * 3);
      for (var i = 0; i < n; i++) {
        var x = P[i * sp]; var y = P[i * sp + 1]; var z = P[i * sp + 2];
        var nx = N[i * sp + sn]; var ny = N[i * sp + sn + 1]; var nz = N[i * sp + sn + 2];
        var wx = m[0] * x + m[4] * y + m[8] * z + m[12];
        var wy = m[1] * x + m[5] * y + m[9] * z + m[13];
        var wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        var o = (base + i) * 3;
        pos[o] = wx; pos[o + 1] = wy; pos[o + 2] = wz;
        w[i * 3] = wx - st.ref[0]; w[i * 3 + 1] = wy - st.ref[1]; w[i * 3 + 2] = wz - st.ref[2];
        nor[o] = m[0] * nx + m[4] * ny + m[8] * nz;
        nor[o + 1] = m[1] * nx + m[5] * ny + m[9] * nz;
        nor[o + 2] = m[2] * nx + m[6] * ny + m[10] * nz;
        ids[o] = r; ids[o + 1] = gr; ids[o + 2] = bl;
        elems[base + i] = st.n;
        if (wx < st.min[0]) st.min[0] = wx; if (wy < st.min[1]) st.min[1] = wy; if (wz < st.min[2]) st.min[2] = wz;
        if (wx > st.max[0]) st.max[0] = wx; if (wy > st.max[1]) st.max[1] = wy; if (wz > st.max[2]) st.max[2] = wz;
        measureVertex(st, wx, wz);
      }
      var start = b.indices;
      b.index = grown(b.index, start + ix.length);
      // The volume is summed with its sign over all of an element's geometries, around the element's first vertex and in double
      // precision, and made positive at the end (finish): an engine may split a closed element into open pieces, one per colour
      // or layer, whose volumes alone mean nothing, and the placed float32 positions lie far from the origin in a large model.
      var signed = 0;
      for (var t = 0; t < ix.length; t += 3) {
        var pa = ix[t] * 3; var pb = ix[t + 1] * 3; var pc = ix[t + 2] * 3;
        signed += (w[pa] * (w[pb + 1] * w[pc + 2] - w[pb + 2] * w[pc + 1]) - w[pa + 1] * (w[pb] * w[pc + 2] - w[pb + 2] * w[pc]) + w[pa + 2] * (w[pb] * w[pc + 1] - w[pb + 1] * w[pc])) / 6;
      }
      for (var t = 0; t < ix.length; t += 3) {
        var a = ix[t] + base; var c = ix[t + 1] + base; var d = ix[t + 2] + base;
        b.index[start + t] = a; b.index[start + t + 1] = c; b.index[start + t + 2] = d;
        // From the corners in double precision, for what stands far away in the view.
        var qa = ix[t] * 3; var qb = ix[t + 1] * 3; var qc = ix[t + 2] * 3;
        var ax = w[qa]; var ay = w[qa + 1]; var az = w[qa + 2];
        var bx = w[qb]; var by = w[qb + 1]; var bz = w[qb + 2];
        var cx = w[qc]; var cy = w[qc + 1]; var cz = w[qc + 2];
        var ux = bx - ax; var uy = by - ay; var uz = bz - az; var sx = cx - ax; var sy = cy - ay; var sz = cz - az;
        var kx = uy * sz - uz * sy; var ky = uz * sx - ux * sz; var kz = ux * sy - uy * sx;
        st.area += Math.sqrt(kx * kx + ky * ky + kz * kz) / 2;
        measureTriangle(st, kx, ky, kz);
      }
      st.volume += signed;
      b.vertices = base + n; b.indices = start + ix.length;
      acc.ranges.push(id, bi, start, ix.length);
    }
    /** The batches trimmed and made transferable, with the measures per element. */
    function finish(acc, seen, coordination) {
      var transfer = []; var out = [];
      for (var k = 0; k < acc.batches.length; k++) {
        var bb = acc.batches[k];
        var one = { color: bb.color, positions: bb.positions.slice(0, bb.vertices * 3), normals: bb.normals.slice(0, bb.vertices * 3), ids: bb.ids.slice(0, bb.vertices * 3), elems: bb.elems.slice(0, bb.vertices), index: bb.index.slice(0, bb.indices) };
        if (bb.origin) one.origin = bb.origin;
        acc.batches[k] = null;
        transfer.push(one.positions.buffer, one.normals.buffer, one.ids.buffer, one.elems.buffer, one.index.buffer);
        out.push(one);
      }
      var statRows = [];
      acc.stats.forEach(function (st, id) { statRows.push([id, st.area, Math.abs(st.volume), st.min, st.max, measures(st), st.n]); });
      var rangeArray = new Uint32Array(acc.ranges);
      transfer.push(rangeArray.buffer);
      return { result: { batches: out, ranges: rangeArray, stats: statRows, elements: seen, coordination: coordination }, transfer: transfer };
    }
    /** What a driver's `wanted` asks, for all elements but those left out (P-975); null for every one. @param {number[]|null} leave */
    /**
     * One program's meshes with another's of the elements it could not make: these are moved into the first's frame, and the first's
     * list of what failed keeps those neither could make (P-1790).
     */
    function fill(main, extra) {
      var made = new Set(extra.stats.map(function (s) { return s[0]; }));
      var failed = (main.failed || []).filter(function (id) { return !made.has(id); });
      extra.failed = [];
      if (made.size && main.batches.length) {
        var a = main.coordination; var b = extra.coordination; var by = [0, 1, 2].map(function (k) { return (a ? a[12 + k] : 0) - (b ? b[12 + k] : 0); });
        extra.batches.forEach(function (x) {
          var first = [0, 1, 2].map(function (k) { return x.positions[k] + by[k]; }); var origin = x.positions.length ? originOf(first) : null;
          // What the move takes far away, or back, changes its precision with it.
          var to = !!origin === !!x.origin ? x.positions : roomFor(origin, x.positions.length);
          for (var i = 0; i < to.length; i++) to[i] = x.positions[i] + by[i % 3];
          x.positions = to; if (origin) x.origin = origin; else delete x.origin;
        });
        extra.stats.forEach(function (s) { for (var k = 0; k < 3; k++) { s[3][k] += by[k]; s[4][k] += by[k]; } });
      }
      var out = !made.size ? { result: main, transfer: transferOf(main) } : !main.batches.length ? { result: extra, transfer: transferOf(extra) } : mergeParts([main, extra]);
      out.result.failed = failed; out.result.filled = made.size;
      return out;
    }
    /** Only the elements `only` lists, all but those of `leave`, or null for every one. */
    function chosen(msg) { return msg.only ? new Set(msg.only) : allBut(msg.leave); }
    function allBut(leave) { if (!leave || !leave.length) return null; var out = new Set(leave); return { has: function (id) { return !out.has(id); } }; }
    /** @param {any} driver @param {Uint8Array} bytes @param {(done: number) => void} report @param {any} wanted the elements to make, null for all @param {number[]|null} [at] IFClite's alone: laid as another reading's `coordination` says */
    function meshes(driver, bytes, report, wanted, at) {
      var model = driver.open(bytes, true, null, at);
      var acc = newAcc(); var seen = 0; var free = driver.free(model);
      driver.each(model, null, function (id, placed) {
        if (free.has(id)) seeThrough(placed);
        for (var g = 0; g < placed.length; g++) addPlaced(acc, id, placed[g]);
        seen++;
        if (seen % 200 === 0) report(seen);
      }, wanted);
      // What the engine did to move the model near the origin, so that points in the view can be given back in the model's own
      // coordinates (a BCF camera, for example).
      var coordination = driver.coordination(model);
      var failed = driver.failed ? driver.failed(model) : [];
      driver.close(model);
      var out = finish(acc, seen, coordination);
      out.result.failed = failed;
      out.result.engine = driver.name;
      out.result.memory = driver.memory();
      out.result.planBodies = model.plan ? model.plan.bodies : 0;
      return out;
    }
    /**
     * The measures of the elements as numbers after one another, STAT for each, to be handed over instead of copied: tens of thousands of
     * rows in a message held the page for a third of a second, and longer the larger the model (P-2050). `rowsOf` gives the rows again.
     */
    function handOver(done) {
      var rows = done.result.stats; var out = new Float64Array(rows.length * STAT);
      for (var i = 0, o = 0; i < rows.length; i++, o += STAT) {
        var r = rows[i]; var m = r[5]; out[o] = r[0]; out[o + 1] = r[1]; out[o + 2] = r[2];
        for (var k = 0; k < 3; k++) { out[o + 3 + k] = r[3][k]; out[o + 6 + k] = r[4][k]; }
        out[o + 9] = m ? 1 : 0; for (var j = 0; j < 4; j++) out[o + 10 + j] = m ? m[j] : 0;
        out[o + 14] = r[6];
      }
      done.result.stats = out; done.transfer.push(out.buffer);
      return done;
    }
    /** @param {any} stats a part's measures, handed over or rows already */
    function rowsOf(stats) { var out = []; if (!(stats instanceof Float64Array)) return stats; for (var o = 0; o < stats.length; o += STAT) out.push(statRow(stats, o)); return out; }
    /** The buffers of a `finish` result, to transfer it. */
    function transferOf(result) {
      var t = [];
      for (var k = 0; k < result.batches.length; k++) { var b = result.batches[k]; t.push(b.positions.buffer, b.normals.buffer, b.ids.buffer, b.elems.buffer, b.index.buffer); }
      t.push(result.ranges.buffer);
      return t;
    }
    /**
     * IFClite's meshes for a part of the jobs (PLAN 14 d): with the file and pre-pass this worker keeps from `litePrepass`, or
     * with the file and a pre-pass another worker made. The result has `meshes`' form, for `mergeParts`; a file kept stays open.
     */
    function litePart(msg, report) {
      var model = msg.held ? heldAt(msg.held) : ifcLite.open(new Uint8Array(msg.bytes), true, msg.pp);
      try {
        var acc = newAcc(); var seen = 0; var free = ifcLite.free(model, msg.jobs); if (!msg.held) ifcLite.letGo(model);
        ifcLite.run(model, msg.jobs, function (id, placed) {
          if (free.has(id)) seeThrough(placed);
          for (var g = 0; g < placed.length; g++) addPlaced(acc, id, placed[g]);
          seen++;
          if (seen % 200 === 0) report(seen);
        });
        var out = finish(acc, seen, ifcLite.coordination(model));
        // Which of them have a body the worker that keeps the file says of all parts at once (`liteMissed`).
        out.result.failed = []; out.result.missed = model.missed;
        out.result.engine = 'ifclite';
        out.result.memory = ifcLite.memory();
        out.result.planBodies = model.plan ? model.plan.bodies : 0;
        return out;
      } finally { if (!msg.held) ifcLite.close(model); }
    }
    /** The key of the batch for a colour [r, g, b, a] and an origin, null for the view's own. */
    function batchKey(c, origin) { return Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + Math.round(c[3] * 100) + (origin ? '@' + origin.join() : ''); }
    /**
     * Several workers' meshes as one: the batches of one colour joined, the element numbers (for the culling) and the ranges
     * renumbered; an element met in two parts gets its areas and volumes added and its boxes joined.
     */
    function mergeParts(parts) {
      var byColor = new Map(); var sizes = [];
      for (var p = 0; p < parts.length; p++) {
        for (var b = 0; b < parts[p].batches.length; b++) {
          var bb = parts[p].batches[b]; var key = batchKey(bb.color, bb.origin); var at = byColor.get(key);
          if (at === undefined) { at = sizes.length; byColor.set(key, at); sizes.push({ color: bb.color, origin: bb.origin || null, v: 0, x: 0 }); }
          sizes[at].v += bb.positions.length / 3; sizes[at].x += bb.index.length;
        }
      }
      var out = sizes.map(function (z) { return { color: z.color, origin: z.origin, positions: roomFor(z.origin, z.v * 3), normals: new Float32Array(z.v * 3), ids: new Uint8Array(z.v * 3), elems: new Float32Array(z.v), index: new Uint32Array(z.x), v: 0, x: 0 }; });
      var rows = new Map(); var statRows = []; var ranges = []; var seen = 0; var memory = 0;
      for (var q = 0; q < parts.length; q++) {
        var part = parts[q]; var rowsIn = rowsOf(part.stats);
        seen += part.elements; memory += part.memory || 0;
        var nmap = [];
        for (var s = 0; s < rowsIn.length; s++) {
          var st = rowsIn[s]; var had = rows.get(st[0]);
          if (had) {
            had[1] += st[1]; had[2] += st[2];
            for (var k = 0; k < 3; k++) { if (st[3][k] < had[3][k]) had[3][k] = st[3][k]; if (st[4][k] > had[4][k]) had[4][k] = st[4][k]; }
            nmap[st[6]] = had[6];
          } else {
            var row = [st[0], st[1], st[2], st[3].slice(), st[4].slice(), st[5], statRows.length];
            rows.set(st[0], row); statRows.push(row); nmap[st[6]] = row[6];
          }
        }
        var local = []; var first = [];
        for (var c = 0; c < part.batches.length; c++) {
          var src = part.batches[c]; var dst = out[byColor.get(batchKey(src.color, src.origin))];
          var base = dst.v; var nv = src.positions.length / 3;
          dst.positions.set(src.positions, base * 3); dst.normals.set(src.normals, base * 3); dst.ids.set(src.ids, base * 3);
          for (var i = 0; i < nv; i++) dst.elems[base + i] = nmap[src.elems[i]];
          for (var t = 0; t < src.index.length; t++) dst.index[dst.x + t] = src.index[t] + base;
          local.push(byColor.get(batchKey(src.color, src.origin))); first.push(dst.x);
          dst.v += nv; dst.x += src.index.length;
        }
        var r = part.ranges;
        for (var j = 0; j < r.length; j += 4) ranges.push(r[j], local[r[j + 1]], r[j + 2] + first[r[j + 1]], r[j + 3]);
      }
      var batches = out.map(function (o) { return Object.assign({ color: o.color, positions: o.positions, normals: o.normals, ids: o.ids, elems: o.elems, index: o.index }, o.origin ? { origin: o.origin } : {}); });
      var result = { batches: batches, ranges: new Uint32Array(ranges), stats: statRows, elements: seen, coordination: parts.length ? parts[0].coordination : null, engine: 'ifclite', memory: memory, workers: parts.length, planBodies: parts.length ? parts[0].planBodies : 0 };
      result.failed = parts.reduce(function (l, p) { return l.concat(p.failed || []); }, []).sort(function (x, y) { return x - y; });
      return { result: result, transfer: transferOf(result) };
    }
    /**
     * Triangles made elsewhere (IfcOpenShell, data/python-bridge `runIfcMeshes`; the wheel's `_ifc_meshes` writes the format, float64) packed
     * as `meshes` packs an engine's: IFC's axes (Z up) become the view's (x, z, -y), each triangle gets its own corners and normal, and
     * a model far from the origin is moved near it with the move kept as the coordination matrix.
     * @param {Uint8Array} bin @param {(done: number) => void} report
     */
    function pack(bin, report) {
      var dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
      var hl = dv.getUint32(0, true);
      var head = JSON.parse(new TextDecoder('utf-8').decode(bin.subarray(4, 4 + hl)));
      var at = 4 + hl; at += (8 - at % 8) % 8;
      var nv = 0;
      head.elements.forEach(function (e) { nv += e[1]; });
      var verts = new Float64Array(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + nv * 24));
      var index = new Uint32Array(bin.buffer.slice(bin.byteOffset + at + nv * 24, bin.byteOffset + bin.byteLength));
      var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
      for (var q = 0; q < nv; q++) {
        var p = [verts[q * 3], verts[q * 3 + 2], -verts[q * 3 + 1]];
        for (var k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; }
      }
      var far = nv && Math.max(Math.abs(lo[0]), Math.abs(hi[0]), Math.abs(lo[2]), Math.abs(hi[2])) > 10000;
      var shift = far ? [-Math.round((lo[0] + hi[0]) / 2), 0, -Math.round((lo[2] + hi[2]) / 2)] : [0, 0, 0];
      // The move is made in float64 before the corners become float32, so that map coordinates keep their millimetres.
      var m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, shift[0], shift[1], shift[2], 1];
      var IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      var acc = newAcc(); var vAt = 0; var iAt = 0; var seen = 0;
      head.elements.forEach(function (e) {
        e[2].forEach(function (part) {
          var count = part[0]; var v = new Float32Array(count * 6); var ix = new Uint32Array(count);
          for (var t = 0; t < count; t += 3) {
            var c = [];
            for (var j = 0; j < 3; j++) { var w = (vAt + index[iAt + t + j]) * 3; c.push([verts[w] + shift[0], verts[w + 2] + shift[1], -verts[w + 1] + shift[2]]); }
            var ux = c[1][0] - c[0][0]; var uy = c[1][1] - c[0][1]; var uz = c[1][2] - c[0][2];
            var sx = c[2][0] - c[0][0]; var sy = c[2][1] - c[0][1]; var sz = c[2][2] - c[0][2];
            var nx = uy * sz - uz * sy; var ny = uz * sx - ux * sz; var nz = ux * sy - uy * sx;
            var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            for (var j2 = 0; j2 < 3; j2++) {
              var o = (t + j2) * 6;
              v[o] = c[j2][0]; v[o + 1] = c[j2][1]; v[o + 2] = c[j2][2]; v[o + 3] = nx / len; v[o + 4] = ny / len; v[o + 5] = nz / len;
              ix[t + j2] = t + j2;
            }
          }
          addPlaced(acc, e[0], { v: v, ix: ix, m: IDENTITY, color: { x: part[1], y: part[2], z: part[3], w: part[4] } });
          iAt += count;
        });
        vAt += e[1];
        seen++;
        if (seen % 200 === 0) report(seen);
      });
      var out = finish(acc, seen, far ? m : null);
      out.result.failed = head.failed || []; out.result.empty = head.empty || [];
      return out;
    }
    /**
     * The triangles of chosen elements for clash detection: in IFC's own axes (Z up) and metres, not moved to the origin, so
     * that two models from one project line up and the points mean the same to other BCF clients. web-ifc gives Y up, so
     * (x, y, z) becomes (x, -z, y). One part per placed geometry. `place` (data/federation mapMatrix, column-major, Y up) carries
     * a linked model into the host's coordinates, as viz/model-draw federate does with the meshes drawn.
     */
    function elementsOf(driver, bytes, wanted, report, place) {
      var model = driver.open(bytes, false); if (driver.whole) driver.whole(model);
      var byId = trianglesOf(driver, model, null, wanted, report, place);
      driver.close(model);
      return byId;
    }
    /** The same of an open file: `types` only those, as `each` takes them. */
    function trianglesOf(driver, model, types, wanted, report, place) {
      var byId = new Map(); var seen = 0;
      driver.each(model, types, function (id, placed) {
        var parts = byId.get(id) || [];
        for (var g = 0; g < placed.length; g++) {
          var v = placed[g].p || placed[g].v; var sp = placed[g].p ? 3 : 6; var ix = placed[g].ix; var m = placed[g].m;
          var n = v.length / sp;
          var pos = new Float64Array(n * 3);
          for (var i = 0; i < n; i++) {
            var x = v[i * sp]; var y = v[i * sp + 1]; var z = v[i * sp + 2];
            var wx = m[0] * x + m[4] * y + m[8] * z + m[12]; var wy = m[1] * x + m[5] * y + m[9] * z + m[13]; var wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            if (place) {
              var hx = place[0] * wx + place[4] * wy + place[8] * wz + place[12]; var hy = place[1] * wx + place[5] * wy + place[9] * wz + place[13];
              wz = place[2] * wx + place[6] * wy + place[10] * wz + place[14]; wx = hx; wy = hy;
            }
            pos[i * 3] = wx; pos[i * 3 + 1] = -wz; pos[i * 3 + 2] = wy;
          }
          if (n && ix.length) parts.push({ pos: pos, idx: new Uint32Array(ix) });
        }
        if (parts.length) byId.set(id, parts);
        seen++;
        if (seen % 200 === 0) report({ phase: 'geometry', done: seen });
      }, wanted);
      return byId;
    }
    /** What the engines leave out unless it is asked for by class. */
    var ASKED = { IFCSPACE: 1, IFCOPENINGELEMENT: 1, IFCOPENINGSTANDARDCASE: 1 };
    /**
     * Pairs of elements of two versions of a file, each told whether its shape is the same (analysis/shape-compare). IFClite makes some
     * hundred pairs at a time, so that two whole models never lie in the memory as triangles. What `budget` (ms) does not reach is left out.
     */
    function shapeJob(driver, msg, report) {
      var core = dataspatiumShapeCompare(msg.options || {}); var out = []; var until = Date.now() + (msg.budget || 90000);
      var models = [];
      try {
        msg.files.forEach(function (bytes) { models.push(driver.open(new Uint8Array(bytes), false)); });
        if (driver.whole) models.forEach(driver.whole);
        var quiet = function () {};
        [null].concat(Object.keys(ASKED)).forEach(function (type) {
          var pairs = msg.pairs.filter(function (p) { return type ? p.type === type : !ASKED[p.type]; });
          if (type && driver.name === 'web-ifc' && type !== 'IFCSPACE' && typeof LIB[type] !== 'number') return;
          var step = driver.name === 'web-ifc' ? pairs.length : 400;
          for (var i = 0; i < pairs.length && Date.now() < until; i += step) {
            var some = pairs.slice(i, i + step);
            var both = ['a', 'b'].map(function (side, m) { return trianglesOf(driver, models[m], type ? [type] : null, new Set(some.map(function (p) { return p[side]; })), quiet, null); });
            some.forEach(function (p) {
              if (Date.now() >= until) return;
              var r = core.compare(both[0].get(p.a) || null, both[1].get(p.b) || null, p.pa, p.pb);
              out.push(Object.assign(r, { a: p.a }));
            });
            report({ phase: 'shapes', done: out.length, total: msg.pairs.length });
          }
        });
      } finally { models.forEach(function (m) { driver.close(m); }); }
      return out;
    }
    /** The box, area and volume of elements of two versions (analysis/shape-compare `measure`), some hundred at a time; `[[id, measures]]` a side, null for no surface. */
    function measureJob(driver, msg, report) {
      var core = dataspatiumShapeCompare(msg.options || {}); var until = Date.now() + (msg.budget || 60000); var done = 0;
      var total = msg.items.reduce(function (n, list) { return n + list.length; }, 0);
      return msg.files.map(function (bytes, m) {
        var out = []; var model = driver.open(new Uint8Array(bytes), false);
        try {
          if (driver.whole) driver.whole(model);
          [null].concat(Object.keys(ASKED)).forEach(function (type) {
            var ids = msg.items[m].filter(function (p) { return type ? p.type === type : !ASKED[p.type]; }).map(function (p) { return p.id; });
            if (type && driver.name === 'web-ifc' && type !== 'IFCSPACE' && typeof LIB[type] !== 'number') return;
            var step = driver.name === 'web-ifc' ? ids.length : 400;
            for (var i = 0; i < ids.length && Date.now() < until; i += step) {
              // web-ifc makes them all in one go: how far it has come is told along the way.
              var some = ids.slice(i, i + step); var got = trianglesOf(driver, model, type ? [type] : null, new Set(some), function (p) { report({ phase: 'measures', done: done + Math.min(p.done, some.length), total: total }); }, null);
              some.forEach(function (id) { out.push([id, core.measure(got.get(id) || null)]); });
              done += some.length; report({ phase: 'measures', done: done, total: total });
            }
          });
        } finally { driver.close(model); }
        return out;
      });
    }
    /**
     * The rooms (IfcSpace, which StreamAllMeshes leaves out) as seen from above: per room the triangles of its shape that are not
     * edge-on, as x, y pairs in IFC's own axes and metres, not moved to the origin (as for clash detection), and its lowest and
     * highest z. For the light drawing of a storey's plan and the room a point lies in (data/photo-camera). With `solid` each room
     * also has its triangles in three dimensions (`pos` x, y, z in IFC's axes, `ix` three per triangle), for drawing it in 3D (B-189).
     */
    function spacesOf(driver, bytes, solid) {
      var model = driver.open(bytes, false);
      var out = [];
      driver.each(model, ['IFCSPACE'], function (id, placed) {
        var tris = []; var low = Infinity; var high = -Infinity; var pos = []; var all = [];
        for (var g = 0; g < placed.length; g++) {
          var v = placed[g].p || placed[g].v; var sp = placed[g].p ? 3 : 6; var ix = placed[g].ix; var m = placed[g].m;
          var n = v.length / sp; var xy = new Float64Array(n * 2); var base = pos.length / 3;
          for (var i = 0; i < n; i++) {
            var x = v[i * sp]; var y = v[i * sp + 1]; var z = v[i * sp + 2];
            xy[i * 2] = m[0] * x + m[4] * y + m[8] * z + m[12];
            xy[i * 2 + 1] = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
            var up = m[1] * x + m[5] * y + m[9] * z + m[13];
            if (up < low) low = up; if (up > high) high = up;
            if (solid) pos.push(xy[i * 2], xy[i * 2 + 1], up);
          }
          if (solid) for (var q = 0; q < ix.length; q++) all.push(base + ix[q]);
          for (var k = 0; k < ix.length; k += 3) {
            var a = ix[k] * 2; var b = ix[k + 1] * 2; var c = ix[k + 2] * 2;
            var area = (xy[b] - xy[a]) * (xy[c + 1] - xy[a + 1]) - (xy[c] - xy[a]) * (xy[b + 1] - xy[a + 1]);
            if (area > 1e-6) tris.push(xy[a], xy[a + 1], xy[b], xy[b + 1], xy[c], xy[c + 1]);
          }
        }
        if (tris.length) out.push(solid ? { id: id, z: [low, high], tris: tris, pos: pos, ix: all } : { id: id, z: [low, high], tris: tris });
      });
      driver.close(model);
      return out;
    }
    /** The elements of some IFC types as one set of triangles each, in the model's own coordinates, Z up, metres, type by type. */
    function bodiesOf(driver, bytes, types, wanted) {
      var model = driver.open(bytes, false); var out = []; if (driver.whole) driver.whole(model);
      types.forEach(function (type) {
        if (driver.name === 'web-ifc' && type !== 'IFCSPACE' && typeof LIB[type] !== 'number') return;
        var byId = new Map();
        driver.each(model, [type], function (id, placed) {
          var body = byId.get(id) || { pos: [], ix: [] }; byId.set(id, body);
          for (var g = 0; g < placed.length; g++) {
            var v = placed[g].p || placed[g].v; var sp = placed[g].p ? 3 : 6; var ix = placed[g].ix; var m = placed[g].m; var base = body.pos.length / 3;
            for (var i = 0; i + 2 < v.length; i += sp) body.pos.push(m[0] * v[i] + m[4] * v[i + 1] + m[8] * v[i + 2] + m[12], -(m[2] * v[i] + m[6] * v[i + 1] + m[10] * v[i + 2] + m[14]), m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13]);
            for (var k = 0; k < ix.length; k++) body.ix.push(base + ix[k]);
          }
        }, wanted);
        byId.forEach(function (body, id) { if (body.ix.length) out.push({ id: id, type: type, pos: new Float64Array(body.pos), ix: new Uint32Array(body.ix) }); });
      });
      driver.close(model);
      return out;
    }
    /**
     * The core's elements of each file, all moved by one origin (the first vertex read) so that the files line up and the
     * arithmetic keeps its precision. `wantedOf(file)` gives the ids to read from a file, or null for every element; `from` an origin already chosen.
     */
    function build(driver, core, files, wantedOf, report, from) {
      var models = []; var origin = from || null; var drawn = []; var widened = 0; var layered = 0;
      for (var f = 0; f < files.length; f++) {
        var list = [];
        if (!files[f].bytes) { models.push(list); continue; }
        var byId = elementsOf(driver, new Uint8Array(files[f].bytes), wantedOf(files[f]), report, files[f].place || null);
        byId.forEach(function (parts, id) {
          // Insulation that only the profile tells of (engines/ifc/profile-reach).
          var reach = files[f].reach && files[f].reach[id]; if (reach && dataspatiumProfileReach().widen(parts, reach.out, reach.full, reach.bend)) { widened++; if (!reach.full) layered++; }
          if (!origin) origin = [parts[0].pos[0], parts[0].pos[1], parts[0].pos[2]];
          var built = [];
          for (var p = 0; p < parts.length; p++) {
            var pos = parts[p].pos;
            for (var k = 0; k < pos.length; k += 3) { pos[k] -= origin[0]; pos[k + 1] -= origin[1]; pos[k + 2] -= origin[2]; }
            built.push(core.part(pos, parts[p].idx));
          }
          var el = core.element(id, built);
          el.key = f + ':' + id; el.model = f;
          drawn.push(el.key);
          list.push(el);
        });
        models.push(list);
      }
      return { models: models, origin: origin || [0, 0, 0], drawn: drawn, widened: widened, layered: layered };
    }
    /** Set A against set B over one or more files, each with its place in the host's coordinates, with the core from analysis/clash-core (its source comes first). */
    function clashes(driver, msg, report) {
      var core = dataspatiumClashCore();
      var setA = []; var setB = [];
      var sets = msg.files.map(function (file) { return { a: file.a === null ? null : new Set(file.a || []), b: file.b === null ? null : new Set(file.b || []) }; });
      var wanted = function (file) { var s = sets[msg.files.indexOf(file)]; return s.a === null || s.b === null ? null : new Set(Array.from(s.a).concat(Array.from(s.b))); };
      // The service spaces lie in a copy of their own, made before the engine has changed the bytes (engines/ifc/clearances).
      var apart = (msg.options || {}).spaces ? msg.files.map(function (file) {
        var spaces = dataspatiumClearances(); var bytes = new Uint8Array(file.bytes); var found = spaces.find(bytes); if (!found) return null;
        var copy = bytes.slice(); spaces.only(copy, found); return copy;
      }) : [];
      var loaded = build(driver, core, msg.files, wanted, report);
      var origin = loaded.origin; var drawn = loaded.drawn;
      for (var f = 0; f < loaded.models.length; f++) {
        for (var e = 0; e < loaded.models[f].length; e++) {
          var el = loaded.models[f][e];
          if (sets[f].a === null || sets[f].a.has(el.id)) setA.push(el);
          if (sets[f].b === null || sets[f].b.has(el.id)) setB.push(el);
        }
      }
      report({ phase: 'clash', done: 0, total: 0 });
      var res = core.clash(setA, setB, msg.options || {}, function (done, total) { report({ phase: 'clash', done: done, total: total }); });
      if (apart.some(Boolean)) {
        var roomy = build(driver, core, msg.files.map(function (file, i) { return { bytes: apart[i], place: file.place, of: file }; }), function (file) { return wanted(file.of); }, function () {}, origin).models;
        res.clashes = res.clashes.concat(inSpaces(core, roomy, sets, setA, setB, msg.options));
      }
      var passages = []; loaded.models.forEach(function (list, i) { passages = passages.concat(inPassages(core, list, msg.files[i].passages, origin)); });
      var found = res.clashes.concat(res.touches || [], passages);
      for (var c = 0; c < found.length; c++) {
        var pt = found[c].point;
        found[c].point = [pt[0] + origin[0], pt[1] + origin[1], pt[2] + origin[2]];
      }
      return { pairs: res.pairs, clashes: res.clashes, touches: res.touches, passages: passages, a: setA.length, b: setB.length, drawn: drawn, widened: loaded.widened, layered: loaded.layered };
    }
    /** What stands in the free space before a door or a window: each given as a box of eight corners, metres in IFC's axes, bottom first and round, with the elements (`others`) that may stand in it. */
    function inPassages(core, list, passages, origin) {
      var out = []; var by = new Map(list.map(function (e) { return [e.id, e]; }));
      (passages || []).forEach(function (p) {
        var pos = p.box.map(function (v, i) { return v - origin[i % 3]; });
        var free = core.element(p.id, [core.part(pos, [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7])]); free.model = 0;
        core.clash([free], p.others.map(function (id) { return by.get(id); }).filter(Boolean), { mode: 'intersection', tolerance: 0.01 }).clashes.forEach(function (c) { out.push({ a: p.id, b: c.b, depth: c.depth || 0, point: c.point }); });
      });
      return out;
    }
    /**
     * What stands in the service space of another element: `a` has the space and `b` is in it. A space has its element's key, so its own body is
     * never in it, and a space in a space is nothing.
     */
    function inSpaces(core, models, sets, setA, setB, options) {
      var of = function (side) { return [].concat.apply([], models.map(function (list, f) { return list.filter(function (e) { return sets[f][side] === null || sets[f][side].has(e.id); }); })); };
      var how = { mode: 'intersection', tolerance: options.tolerance, across: options.across }; var seen = {};
      return core.clash(of('a'), setB, how).clashes.concat(core.clash(of('b'), setA, how).clashes).filter(function (c) {
        var key = [c.am, c.a, c.bm, c.b].join(' '); if (seen[key]) return false;
        seen[key] = true; c.kind = 'space'; delete c.twin; return true;
      });
    }
    /** The proposals for one clash (analysis/clash-remedy-core, its source before this): the elements named by file and id, a pipe
     *  together with its insulation (`with`) as one body, which then is no hit of its own. */
    function remedyJob(driver, msg, report) {
      var core = dataspatiumClashCore();
      var loaded = build(driver, core, msg.files, function (file) { return new Set(file.ids || []); }, report);
      var made = {}; var merged = new Set();
      var of = function (r) {
        if (!r) return null;
        var key = r.model + ' ' + r.id; if (made[key] !== undefined) return made[key];
        var ids = [r.id].concat(r.with || []); var own = loaded.models[r.model].filter(function (e) { return ids.indexOf(e.id) >= 0; });
        if (own.length < 2) return (made[key] = own[0] || null);
        own.forEach(function (e) { merged.add(e); });
        return (made[key] = Object.assign(core.element(r.id, [].concat.apply([], own.map(function (e) { return e.parts; }))), { model: r.model }));
      };
      var mover = of(msg.pair.mover); var other = of(msg.pair.other);
      if (!mover || !other || mover === other) return { moves: [], opening: null };
      var got = dataspatiumClashRemedy(core, [].concat.apply([], loaded.models).filter(function (e) { return !merged.has(e); }), mover, other, Object.assign({ host: of(msg.pair.host), through: of(msg.pair.through) }, msg.options || {}));
      if (got.opening) got.opening.centre = got.opening.centre.map(function (v, k) { return v + loaded.origin[k]; });
      return got;
    }
    /**
     * Duplicates across federated models: each file's chosen elements with their group and GlobalId, every pair of files against
     * each other with the core; points back in the models' coordinates.
     */
    function duplicateJob(driver, msg, report) {
      var core = dataspatiumClashCore();
      var loaded = build(driver, core, msg.files, function (file) { return new Set(file.ids || []); }, report);
      for (var f = 0; f < loaded.models.length; f++) {
        var file = msg.files[f]; var at = new Map();
        for (var i = 0; i < (file.ids || []).length; i++) at.set(file.ids[i], i);
        for (var e = 0; e < loaded.models[f].length; e++) {
          var el = loaded.models[f][e]; var k = at.get(el.id);
          el.group = k === undefined ? '' : file.groups[k]; el.guid = k === undefined ? '' : file.guids[k];
        }
      }
      report({ phase: 'duplicates', done: 0, total: 0 });
      var res = core.duplicates(loaded.models, msg.options || {}, function (done, total) { report({ phase: 'duplicates', done: done, total: total }); });
      var o = loaded.origin;
      var back = function (x) { x.point = [x.point[0] + o[0], x.point[1] + o[1], x.point[2] + o[2]]; };
      res.duplicates.forEach(back); res.measured.forEach(back);
      return { pairs: res.pairs, duplicates: res.duplicates, measured: res.measured, elements: loaded.models.map(function (m) { return m.length; }), drawn: loaded.drawn };
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var report = function (p) { self.postMessage({ id: msg.id, progress: p }); };
      var fail = function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); };
      var driver;
      if (msg.type === 'lite') { liteBinary = msg.wasm; self.postMessage({ id: msg.id, ok: true, result: true }); return; }
      if (msg.detail !== undefined) liteDetail = msg.detail || null;
      if (msg.type === 'merge') {
        try { var merged = handOver(mergeParts(msg.parts)); self.postMessage({ id: msg.id, ok: true, result: merged.result }, merged.transfer); } catch (err) { fail(err); }
        return;
      }
      if (msg.type === 'liteMissed') {
        try { var asked = heldAt(msg.held); asked.missed = msg.missed; self.postMessage({ id: msg.id, ok: true, result: ifcLite.failed(asked) }); } catch (err) { fail(err); } finally { dropHeld(msg.held); }
        return;
      }
      if (msg.type === 'liteDrop') {
        // In turn after a pre-pass that waits for the engine to start.
        ifcLite.start().then(function () { dropHeld(msg.held); self.postMessage({ id: msg.id, ok: true, result: true }); }).catch(fail);
        return;
      }
      if (msg.type === 'litePrepass' || msg.type === 'litePart') {
        ifcLite.start().then(function () {
          if (msg.type === 'litePart') { var part = handOver(litePart(msg, report)); self.postMessage({ id: msg.id, ok: true, result: part.result }, part.transfer); return; }
          // The file is read through once here; this worker keeps it for its own part and hands the pre-pass to the others.
          var model = ifcLite.open(new Uint8Array(msg.bytes), true);
          var jobs = new Uint32Array(ifcLite.jobs(model, null, chosen(msg)));
          var pp = {};
          for (var key in model.pp) if (key !== 'jobs') pp[key] = model.pp[key];
          pp.planBodies = model.plan; pp.groundVoids = model.gone; pp.farLines = model.lines; pp.csgSolids = model.csg;
          liteHeld.set(msg.held, model);
          self.postMessage({ id: msg.id, ok: true, result: { pp: pp, jobs: jobs } }, [jobs.buffer]);
        }).catch(fail);
        return;
      }
      if (msg.type === 'fill') {
        try { var filled = handOver(fill(msg.main, msg.extra)); self.postMessage({ id: msg.id, ok: true, result: filled.result }, filled.transfer); } catch (err) { fail(err); }
        return;
      }
      if (msg.type !== 'pack') {
        try { driver = driverOf(msg); } catch (err) { fail(err); return; }
      }
      if (msg.type === 'clash' || msg.type === 'duplicates' || msg.type === 'remedy') {
        driver.start().then(function () {
          self.postMessage({ id: msg.id, ok: true, result: msg.type === 'clash' ? clashes(driver, msg, report) : msg.type === 'remedy' ? remedyJob(driver, msg, report) : duplicateJob(driver, msg, report) });
        }).catch(fail);
        return;
      }
      if (msg.type === 'shapes') {
        driver.start().then(function () { self.postMessage({ id: msg.id, ok: true, result: shapeJob(driver, msg, report) }); }).catch(fail);
        return;
      }
      if (msg.type === 'measures') {
        driver.start().then(function () { self.postMessage({ id: msg.id, ok: true, result: measureJob(driver, msg, report) }); }).catch(fail);
        return;
      }
      if (msg.type === 'bodies') {
        driver.start().then(function () { 
          // A few hundred bodies a message, so that the page takes them in turns (platform/worker-parts).
          var got = bodiesOf(driver, new Uint8Array(msg.bytes), msg.types, msg.ids ? new Set(msg.ids) : null);
          for (var b = 0; b < got.length; b += 500) {
            var some = got.slice(b, b + 500);
            self.postMessage({ id: msg.id, at: [], add: some }, some.reduce(function (l, x) { l.push(x.pos.buffer, x.ix.buffer); return l; }, []));
          }
          self.postMessage({ id: msg.id, ok: true, result: [] });
        }).catch(fail);
        return;
      }
      if (msg.type === 'spaces') {
        driver.start().then(function () { self.postMessage({ id: msg.id, ok: true, result: spacesOf(driver, new Uint8Array(msg.bytes), !!msg.solid) }); }).catch(fail);
        return;
      }
      if (msg.type === 'pack') {
        try {
          var packed = handOver(pack(new Uint8Array(msg.bytes), function (n) { self.postMessage({ id: msg.id, progress: n }); }));
          self.postMessage({ id: msg.id, ok: true, result: packed.result }, packed.transfer);
        } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
        return;
      }
      if (msg.type !== 'meshes') return;
      driver.start().then(function () {
        var done = handOver(meshes(driver, new Uint8Array(msg.bytes), function (n) { self.postMessage({ id: msg.id, progress: n }); }, chosen(msg), msg.at || null));
        self.postMessage({ id: msg.id, ok: true, result: done.result }, done.transfer);
      }).catch(fail);
    };
    self.postMessage({ ready: true });
  }

  D.define('engines/ifc', ['analysis/clash-core', 'analysis/clash-remedy-core', 'analysis/shape-compare', 'engines/ifc/plan-bodies', 'engines/ifc/ground-voids', 'engines/ifc/far-lines', 'engines/ifc/csg-solids', 'engines/ifc/clearances', 'engines/ifc/profile-reach', 'platform/storage/idb', 'platform/worker-parts', 'platform/turns'], (clashCore, remedyCore, shapeCompare, planBodies, groundVoids, farLines, csgSolids, clearances, profileReach, idb, workerParts, turns) => {
    /** The files with a copy of their bytes each, for a worker. @param {any[]} files @returns {Promise<any[]>} */
    async function copied(files) { const out = []; for (const f of files) out.push(Object.assign({}, f, { bytes: (await turns.copy(f.bytes)).buffer })); return out; }
    /** IFClite's version, the one in vendor/vendor.json; a test holds the two together. */
    const LITE_VERSION = '20.0.0';
    /** The default engine (F569 b). */
    const DEFAULT = 'ifclite';
    /** The engines, in the order the comparison of the two shows them. */
    const ENGINES = ['web-ifc', 'ifclite'];
    const SETTING = 'ifc.engine';
    /**
     * IFClite's detail of curved surfaces (PLAN 14 d): '' is the engine's own (medium), 'low' coarser and about a fifth faster on a
     * large model. The finer levels change nothing for extruded circles, so they are not offered.
     */
    const LITE_DETAILS = ['', 'low'];
    const DETAIL_SETTING = 'ifc.lite.detail';
    /** IFClite meshes a file of at least this size in several workers, one pre-pass shared (PLAN 14 d). */
    const POOL_FROM = 40 * 1024 * 1024;
    /** `halt` ends the wait for a worker that is stopped before it has answered. @type {Map<string, {worker: any, ready: any, started: boolean, halt: Function|null}>} */
    const workers = new Map();
    /** @type {Map<number, {resolve: Function, reject: Function, onProgress?: Function, engine: string}>} */
    const pending = new Map();
    let seq = 0;

    /** `?ifc=web-ifc` (or `ifclite`) runs every IFC call with that engine, the whole test suite against it. */
    function fromUrl() {
      try { const q = new URLSearchParams(String((globalThis.location && globalThis.location.search) || '')).get('ifc'); return ENGINES.includes(q) ? q : null; } catch (_e) { return null; }
    }
    /** The engine every call uses unless it names one. @returns {Promise<string>} */
    async function engine() {
      const url = fromUrl();
      if (url) return url;
      let saved = null;
      try { saved = await idb.getSetting(SETTING, null); } catch (_e) { /* the default */ }
      return ENGINES.includes(saved) ? saved : DEFAULT;
    }
    /** Choose the engine for later calls. @param {string} name */
    async function setEngine(name) {
      if (!ENGINES.includes(name)) throw new Error('Unknown IFC engine: ' + name);
      await idb.setSetting(SETTING, name);
    }
    /** IFClite's detail of curved surfaces, one of LITE_DETAILS. @returns {Promise<string>} */
    async function detail() {
      let saved = '';
      try { saved = await idb.getSetting(DETAIL_SETTING, ''); } catch (_e) { /* the default */ }
      return LITE_DETAILS.includes(saved) ? saved : '';
    }
    /** Choose IFClite's detail of curved surfaces for later calls. @param {string} level one of LITE_DETAILS */
    async function setDetail(level) {
      if (!LITE_DETAILS.includes(level)) throw new Error('Unknown detail: ' + level);
      await idb.setSetting(DETAIL_SETTING, level);
    }
    /** What decides a model's triangles: the engine, with IFClite's detail; the 3D view keeps its meshes under it. */
    async function engineKey() {
      const name = await engine();
      const level = await detail();
      // web-ifc leaves some files to IFClite (`pick`), so its detail counts there too.
      return name === 'ifclite' || level ? name + ':' + level : name;
    }
    /**
     * How many workers IFClite meshes a file in: one below POOL_FROM, otherwise as many as the processor's cores less one and the
     * device's memory allow, at most four; each worker holds a copy of the file and about twice its size in WebAssembly memory.
     * @param {number} size the file's bytes @param {any} [nav] the browser's navigator @returns {number}
     */
    function poolSize(size, nav = globalThis.navigator || {}) {
      if (size < POOL_FROM) return 1;
      const cores = Math.max(1, (nav.hardwareConcurrency || 2) - 1);
      // deviceMemory is missing in Firefox and Safari: 4 GB is assumed on a computer, and 1 GB on a phone or a tablet, where the
      // system closes a page that takes much more (P-586); the browser itself is given half. An iPad says it is a Mac, with touch.
      const handheld = /iPhone|iPad|iPod|Android|Mobile/.test(nav.userAgent || '') || (/Macintosh/.test(nav.userAgent || '') && nav.maxTouchPoints > 1);
      const budget = (nav.deviceMemory || (handheld ? 1 : 4)) * 1024 * 1024 * 1024 / 2;
      const each = size * 3 + 150 * 1024 * 1024;
      return Math.max(1, Math.min(4, cores, Math.floor(budget / each)));
    }

    /** One job in so many is tried, twice, before helpers are started: the first is slow while the engine warms up, the second tells the pace (P-836). */
    const TRIAL = 32;
    /** So much work, in milliseconds, is worth a worker with a copy of the file. */
    const WORTH = 400;
    /**
     * How many workers share the rest of a file's jobs, by the time they would take in one: neither the file's size nor its number of
     * elements tells it (1 000 elements took from 0.2 to 2 seconds). @param {number} ms @param {number} most as poolSize gives @returns {number}
     */
    const workersFor = (ms, most) => Math.max(1, Math.min(most, Math.round(ms / WORTH)));

    function ensureWorker(name) {
      const have = workers.get(name);
      if (have) return have.ready;
      // IFClite's helpers are named 'ifclite:' and the meshing's number and their own; they run IFClite like the first.
      const lite = name.split(':')[0] === 'ifclite';
      const record = { worker: null, ready: null, started: false, halt: null };
      workers.set(name, record);
      record.ready = (async () => {
        let source = clashCore.source + '\n' + remedyCore.source + '\n' + shapeCompare.source + '\n' + groundVoids.source + '\n' + farLines.source + '\n' + csgSolids.source + '\n' + clearances.source + '\n' + profileReach.source + '\n' + `var STAT = ${STAT};\n${statRow.toString()}\n` + D.workers.functionSource(dataspatiumIfcWorker);
        let wasm = null;
        if (lite) {
          // IFClite's classic script goes first in the worker's own source, as the clash core does: nothing is evaluated. The
          // WebAssembly is copied, so that the transfer leaves the loaded asset whole for the next worker.
          wasm = /** @type {ArrayBuffer} */ (await D.assets.load('ifc-lite/ifc-lite_bg.wasm')).slice(0);
          source = (await D.assets.loadText('ifc-lite/ifc-lite.js')) + '\n' + planBodies.source + '\n' + source;
        } else {
          D.workers.provider('web-ifc', { initial: async () => ['web-ifc/web-ifc-api-iife.js', 'web-ifc/web-ifc.wasm'] });
        }
        // The clash core is a named function without outer references; its source comes first, so the worker can call it.
        const worker = D.workers.create({ namespace: lite ? 'ifc-lite' : 'web-ifc', source, name: lite ? 'ifc-lite' : 'ifc' });
        if (workers.get(name) !== record) { worker.terminate(); throw new Error('The IFC engine was stopped while it started'); }
        record.worker = worker;
        await new Promise((resolve, reject) => {
          record.halt = reject;
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { resolve(true); return; }
            const p = pending.get(msg.id);
            if (!p) return;
            if (msg.progress !== undefined) { if (p.onProgress) p.onProgress(msg.progress); return; }
            if (msg.add) { workerParts.take(p, msg); return; }
            pending.delete(msg.id);
            if (msg.ok) p.resolve(workerParts.whole(p, msg.result)); else p.reject(new Error(msg.error));
          };
          worker.onerror = (ev) => {
            if (/** @type {any} */ (worker).dmFailed) reject(/** @type {any} */ (worker).dmFailed);
            for (const [id, p] of pending) if (p.worker === name) { p.reject(new Error(String((ev && ev.message) || 'IFC worker'))); pending.delete(id); }
            stop(name);
          };
        });
        if (wasm) await send(name, { type: 'lite', wasm }, [wasm]);
        record.started = true;
        return true;
      })();
      record.ready.catch(() => { if (workers.get(name) === record) workers.delete(name); });
      return record.ready;
    }
    const stopped = () => new DOMException('stopped', 'AbortError');
    /** A worker's meshes with the elements' measures as rows again, in turns. @param {any} out @returns {Promise<any>} */
    async function rowed(out) {
      const from = out.stats; if (!(from instanceof Float64Array)) return out;
      const pace = turns.pace(); const rows = [];
      for (let o = 0; o < from.length; o += STAT) { if (o % (STAT * 1024) === 0 && pace.due()) await pace.rest(); rows.push(statRow(from, o)); }
      out.stats = rows; return out;
    }
    /** @param {AbortSignal} [signal] ends the wait, and stops the worker, whose memory is freed, when nobody else waits for it (P-251) */
    function send(name, message, transfer, onProgress, signal) {
      if (signal && signal.aborted) return Promise.reject(stopped());
      const record = workers.get(name);
      return new Promise((resolve, reject) => {
        const id = ++seq;
        const over = () => {
          pending.delete(id); reject(stopped());
          if (!Array.from(pending.values()).some((p) => p.worker === name)) stop(name);
        };
        const end = (fn) => (v) => { if (signal) signal.removeEventListener('abort', over); fn(v); };
        if (signal) signal.addEventListener('abort', over, { once: true });
        pending.set(id, { resolve: end(resolve), reject: end(reject), onProgress, worker: name });
        record.worker.postMessage(Object.assign({ id, engine: name.split(':')[0] }, message), transfer || []);
      });
    }
    /** What web-ifc makes wrongly: in a curve it turns the sections of a solid along an alignment the wrong way (P-1893). */
    const NOT_WEB_IFC = 'IFCSECTIONEDSOLIDHORIZONTAL';
    /** Whether a file has it, read once per file. @type {WeakMap<object, boolean>} */
    const beyond = new WeakMap();
    /** @param {Uint8Array} bytes @returns {Promise<boolean>} */
    async function beyondWebIfc(bytes) {
      if (!beyond.has(bytes)) {
        const PART = 1 << 20; const decoder = new TextDecoder('latin1'); const turn = turns.pace(); let found = false;
        for (let at = 0; !found && at < bytes.length; at += PART) {
          found = decoder.decode(bytes.subarray(at, at + PART + NOT_WEB_IFC.length)).includes(NOT_WEB_IFC);
          if (turn.due()) await turn.rest();
        }
        beyond.set(bytes, found);
      }
      return !!beyond.get(bytes);
    }
    /**
     * The engine a call runs with: its own choice (or the address's), else the chosen one, but IFClite for files web-ifc makes wrongly.
     * @param {any} options @param {Uint8Array[]} [files] the call's files
     */
    async function pick(options, files = []) {
      const name = (options && options.engine) || (await engine());
      if (!ENGINES.includes(name)) throw new Error('Unknown IFC engine: ' + name);
      if (name !== 'web-ifc' || (options && options.engine) || fromUrl()) return name;
      for (const bytes of files) if (await beyondWebIfc(bytes)) return 'ifclite';
      return name;
    }
    /** Run one job in the worker of the engine `options.engine`, or of the chosen one. @param {Uint8Array[]} files the IFC files it reads */
    async function run(files, message, transfer, options = {}, onProgress) {
      const name = await pick(options, files);
      const job = name === 'ifclite' ? Object.assign({ detail: await detail() }, message) : message;
      await ensureWorker(name);
      return send(name, job, transfer, onProgress, options.signal);
    }
    /**
     * Stop an engine's worker, or every one, and free their memory; the next call starts a new one. What waits for a worker stopped
     * ends with an error: its answer never comes. @param {string} [name]
     */
    function stop(name) {
      for (const [key, record] of Array.from(workers)) {
        if (name && key !== name) continue;
        workers.delete(key);
        if (record.worker) record.worker.terminate();
        const stopped = new Error('The IFC engine was stopped');
        if (record.halt) record.halt(stopped);
        for (const [id, p] of Array.from(pending)) if (p.worker === key) { pending.delete(id); p.reject(stopped); }
      }
    }
    function terminate() { stop(); }
    /** Frees the engines' memory, which never shrinks by itself, unless another model is on its way or a worker is starting for one. */
    function release() { if (!pending.size && Array.from(workers.values()).every((record) => record.started)) for (const name of Array.from(workers.keys())) if (name !== FEW) stop(name); }
    /**
     * The worker for the few elements a change reached (P-3178): one of its own, so that it is there for the next change whatever releases the others. It has
     * never held a whole model, so that it is small, and goes when no change has come for FEW_REST milliseconds.
     */
    const FEW = 'ifclite:few'; const FEW_REST = 60000; let resting = 0;
    function rested() { clearTimeout(resting); resting = window.setTimeout(() => { if (Array.from(pending.values()).some((p) => p.worker === FEW)) rested(); else stop(FEW); }, FEW_REST); }

    /**
     * The geometry of an IFC file.
     * @param {Uint8Array} bytes the file (a copy is sent to the worker)
     * @param {{onProgress?: (elements: number) => void, engine?: string, workers?: number, most?: number, leave?: number[]|null, only?: number[]|null, at?: number[]|null, signal?: AbortSignal}} [options] `engine`: 'web-ifc' or 'ifclite' instead of the chosen one;
     *   `workers` so many of IFClite's whatever the file, `most` at most so many instead of poolSize's;
     *   `leave` the elements not made (P-975), new ones in the file are; `only` those made alone, and `at` the `coordination` they are laid
     *   by, of the whole model's meshes made by IFClite (P-3178); `signal` stops the meshing in every worker
     * @returns {Promise<{batches: Array<{color: number[], positions: Float32Array, normals: Float32Array, ids: Uint8Array, index: Uint32Array}>, ranges: Uint32Array, stats: any[], elements: number, failed: number[]}>}
     *   A batch far from the view's origin has `origin` and its positions, still in the view, as a Float64Array (P-1892).
     *   `ids` holds each vertex's element id as three bytes; `ranges` is flat: id, batch, first index, index count; `planBodies` how
     *   many bodies IFClite was given that the file has in a context marked 'Plan'; `failed` the elements with a body that IFClite
     *   made nothing of (always empty from web-ifc, which does not say).
     */
    async function meshes(bytes, options = {}) {
      const picked = await pick(options, [bytes]); const few = !!options.at && picked === 'ifclite'; const name = few ? FEW : picked;
      const n = name === 'ifclite' && !options.only ? (options.workers || options.most || poolSize(bytes.length)) : 1;
      if (n > 1) return pooled(bytes, n, options);
      const level = await detail();
      // Before the worker is asked for: what stops it meanwhile would leave the copy nobody.
      const copy = (await turns.copy(bytes)).buffer;
      await ensureWorker(name); if (few) rested();
      const some = { leave: options.leave || null, only: options.only || null, at: options.at || null };
      return rowed(await send(name, Object.assign({ type: 'meshes', bytes: copy }, some, picked === 'ifclite' ? { detail: level } : {}), [copy], options.onProgress, options.signal));
    }
    /** Numbers the meshings, so that two at once have a file and helpers of their own. */
    let meshings = 0;
    /**
     * IFClite's meshes in up to `most` workers (PLAN 14 d): the first reads the file through once, tries a few of the jobs to see how
     * many workers the rest is worth (P-836) and keeps the file for its share; the others get a copy of the file and the pre-pass, the
     * jobs are dealt out in turn, and the first joins the parts. The helpers stop when done.
     */
    async function pooled(bytes, most, options) {
      const first = (await turns.copy(bytes)).buffer;
      await ensureWorker('ifclite');
      const level = await detail();
      let before = 0; let n = most;
      const counts = new Array(most).fill(0);
      const tell = (k) => (done) => { counts[k] = k ? done : before + done; if (options.onProgress) options.onProgress(counts.reduce((a, b) => a + b, 0)); };
      const held = ++meshings; const helpers = []; let over = false;
      try {
        const pre = await send('ifclite', { type: 'litePrepass', held, bytes: first, detail: level, leave: options.leave || null }, [first], undefined, options.signal);
        const all = pre.jobs; const done = [];
        let rest = Array.from({ length: all.length / 3 }, (_x, j) => j);
        const shareOf = (list) => { const share = new Uint32Array(list.length * 3); list.forEach((j, i) => share.set(all.subarray(j * 3, j * 3 + 3), i * 3)); return share; };
        if (!options.workers && rest.length >= TRIAL * 2) {
          let ms = 0;
          for (const turn of [TRIAL / 4, TRIAL * 3 / 4]) {
            const share = shareOf(rest.filter((j) => j % TRIAL === turn)); const t0 = performance.now();
            const part = await send('ifclite', { type: 'litePart', held, jobs: share, detail: level }, [share.buffer], tell(0), options.signal);
            // The same worker's memory is told with its last part.
            ms = performance.now() - t0; before += part.elements; part.memory = 0; done.push(part);
          }
          rest = rest.filter((j) => j % (TRIAL / 2) !== TRIAL / 4);
          n = workersFor(ms * (TRIAL - 2), most);
        }
        const shares = Array.from({ length: Math.min(n, Math.max(1, rest.length)) }, (_x, k) => shareOf(rest.filter((_j, i) => i % n === k)));
        const parts = await Promise.all(shares.map(async (share, k) => {
          if (k === 0) return send('ifclite', { type: 'litePart', held, jobs: share, detail: level }, [share.buffer], tell(0), options.signal);
          const name = 'ifclite:' + held + '.' + k;
          helpers.push(name);
          const copy = (await turns.copy(bytes)).buffer;
          // Another part failed while the file was copied: nobody would stop a helper that started now.
          if (over) throw stopped();
          await ensureWorker(name);
          const part = await send(name, { type: 'litePart', bytes: copy, pp: pre.pp, jobs: share, detail: level }, [copy, share.buffer], tell(k), options.signal);
          // Its copy of the file and its engine are let go before the parts are joined, which is when most is held (P-3274).
          stop(name);
          return part;
        }));
        parts.unshift(...done);
        // The first worker reads the file once for the elements nothing was made of, and lets go of it before the parts are joined.
        parts[0].failed = await send('ifclite', { type: 'liteMissed', held, missed: parts.flatMap((p) => p.missed) }, [], undefined, options.signal);
        const buffers = [];
        for (const p of parts) { for (const b of p.batches) buffers.push(b.positions.buffer, b.normals.buffer, b.ids.buffer, b.elems.buffer, b.index.buffer); buffers.push(p.ranges.buffer, p.stats.buffer); }
        const out = await rowed(await send('ifclite', { type: 'merge', parts }, buffers, undefined, options.signal));
        out.workers = shares.length;
        return out;
      } catch (err) {
        // The first worker holds the file until it is told that its parts will never be asked for.
        const one = workers.get('ifclite');
        if (one && one.started) send('ifclite', { type: 'liteDrop', held }).catch(() => {});
        throw err;
      } finally { over = true; for (const name of helpers) stop(name); }
    }
    /**
     * Triangles from IfcOpenShell (the wheel's `_ifc_meshes`) packed as `meshes` gives an engine's, so that the 3D view can draw a
     * model the engine draws wrongly (IB-02). `failed` lists the elements IfcOpenShell could not make.
     * @param {Uint8Array} bin the wheel's file (a copy is sent to the worker)
     * @param {{onProgress?: (elements: number) => void, engine?: string}} [options] the chosen engine's worker packs them (P-187)
     * @returns {Promise<{batches: any[], ranges: Uint32Array, stats: any[], elements: number, coordination: number[]|null, failed: number[]}>}
     */
    async function packed(bin, options = {}) {
      const copy = (await turns.copy(bin)).buffer;
      return rowed(await run([], { type: 'pack', bytes: copy }, [copy], options, options.onProgress));
    }
    /**
     * Another program's meshes (`packed`) with this engine's of the elements it could not make or made nothing of (P-1790): what
     * IfcOpenShell cannot sweep along an alignment, a pipe or a rounded profile, is drawn all the same. `filled` counts them, and
     * `failed` keeps those neither could make.
     * @param {any} main @param {Uint8Array} bytes the file @param {{signal?: AbortSignal}} [options]
     */
    async function filled(main, bytes, options = {}) {
      const only = (main.failed || []).concat(main.empty || []);
      if (!only.length) return main;
      const extra = await meshes(bytes, { only, signal: options.signal }).catch((err) => { if (err && err.name === 'AbortError') throw err; D.log('ifc', err); return null; });
      if (!extra || !extra.stats.length) return main;
      const buffers = [main, extra].flatMap((m) => m.batches.flatMap((x) => [x.positions.buffer, x.normals.buffer, x.ids.buffer, x.elems.buffer, x.index.buffer]).concat(m.ranges.buffer));
      return rowed(await run([], { type: 'fill', main, extra }, buffers, options));
    }
    /**
     * Clash detection in the worker: set A against set B, in one file or across several (analysis/clash-core).
     * @param {Array<{bytes: Uint8Array, a: number[]|null|undefined, b: number[]|null|undefined, place?: number[]|null, reach?: Record<number, {out: number, full: number, bend?: number}>|null, passages?: Array<{id: number, box: number[], others: number[]}>|null}>} files a and b
     *   list the element ids of each set in that file; null means every element with geometry, a missing list means none; place the
     *   matrix that carries the file into the first's coordinates (data/federation placeLink); passages the free space before doors and windows, and what may stand in it (analysis/change-clashes), answered in `passages`; reach the pipes and bends whose material has insulation (analysis/profile-insulation), by id
     * @param {{mode?: string, tolerance?: number, clearance?: number, across?: boolean, spaces?: boolean}} options metres; spaces: also what stands in an element's service space, of the kind 'space'; across: only elements of
     *   different files against each other
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string}} [hooks]
     * @returns {Promise<{pairs: number, clashes: any[], passages?: any[], a: number, b: number, widened: number, layered: number}>} layered: of the widened, those whose insulation is told by a layer; points in the model's coordinates, Z up, metres
     */
    async function clash(files, options, hooks = {}) {
      const sent = (await copied(files)).map((f) => ({ bytes: f.bytes, a: f.a === undefined ? [] : f.a, b: f.b === undefined ? [] : f.b, place: f.place || null, reach: f.reach || null, passages: f.passages || null }));
      return run(files.map((f) => f.bytes), { type: 'clash', files: sent, options: options || {} }, sent.map((f) => f.bytes), hooks, hooks.onProgress);
    }
    /**
     * Proposals for one clash in the worker (analysis/clash-remedy-core).
     * @param {Array<{bytes: Uint8Array, ids: number[], place?: number[]|null, reach?: any}>} files the elements a move may meet, by file
     * @param {{mover: any, other: any, host: any, through: any}} pair each {model: the file's number, id, with?: the ids of its insulation} or null
     * @param {{gap?: number, most?: number, tolerance?: number}} options metres
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string}} [hooks]
     * @returns {Promise<{moves: any[], opening: any|null}>} in the first file's coordinates, Z up, metres
     */
    async function remedy(files, pair, options, hooks = {}) {
      const sent = (await copied(files)).map((f) => ({ bytes: f.bytes, ids: f.ids || [], place: f.place || null, reach: f.reach || null }));
      return run(files.map((f) => f.bytes), { type: 'remedy', files: sent, pair, options: options || {} }, sent.map((f) => f.bytes), hooks, hooks.onProgress);
    }
    /**
     * Duplicates across federated models in the worker (analysis/clash-core `duplicates`): every file against every other.
     * @param {Array<{bytes: Uint8Array, ids: number[], groups: string[], guids: string[]}>} files the elements to read from each file,
     *   with each one's group (classes that model the same thing share one) and GlobalId, in the same order
     * @param {{threshold?: number, steps?: number, pairs?: any[][]}} options threshold as a share, 0–1; pairs [file, id, file, id]
     *   to measure whatever they are
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string}} [hooks]
     * @returns {Promise<{pairs: number, duplicates: any[], measured: any[], elements: number[], drawn: string[]}>} points in the
     *   models' coordinates, Z up, metres
     */
    async function duplicates(files, options, hooks = {}) {
      const sent = (await copied(files)).map((f) => ({ bytes: f.bytes, ids: f.ids || [], groups: f.groups || [], guids: f.guids || [] }));
      return run(files.map((f) => f.bytes), { type: 'duplicates', files: sent, options: options || {} }, sent.map((f) => f.bytes), hooks, hooks.onProgress);
    }
    /**
     * Whether elements of two versions of a model have the same shape (analysis/shape-compare, P-1829).
     * @param {Uint8Array} here @param {Uint8Array} there the other version's file
     * @param {Array<{a: number, b: number, type: string, pa: number[]|null, pb: number[]|null}>} pairs the STEP ids here and there, IFC's
     *   name of the class in capitals, and the placements (data/ifc-step)
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string, budget?: number, signal?: AbortSignal}} [hooks] budget: ms; signal stops it
     * @returns {Promise<any[]>} per pair its `a` and shape-compare's answer; the pairs there was no time for are left out
     */
    async function shapes(here, there, pairs, hooks = {}) {
      const files = [(await turns.copy(here)).buffer, (await turns.copy(there)).buffer];
      return run([here, there], { type: 'shapes', files, pairs, budget: hooks.budget || 0 }, files, hooks, hooks.onProgress);
    }
    /**
     * The box, area and volume of elements of two versions of a model, to tell which are one part (data/diff-pairs).
     * @param {Uint8Array} here @param {Uint8Array} there @param {Array<{id: number, type: string}>} a elements of `here`, IFC's name of the class in capitals @param {Array<{id: number, type: string}>} b and of `there`
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string, budget?: number, signal?: AbortSignal}} [hooks] budget: ms; signal stops it
     * @returns {Promise<{here: Map<number, any>, there: Map<number, any>}>} by id {lo, hi, area, volume} in metres, null for no surface; those there was no time for are left out
     */
    async function measures(here, there, a, b, hooks = {}) {
      const files = [(await turns.copy(here)).buffer, (await turns.copy(there)).buffer];
      const got = await run([here, there], { type: 'measures', files, items: [a, b], budget: hooks.budget || 0 }, files, hooks, hooks.onProgress);
      return { here: new Map(got[0]), there: new Map(got[1]) };
    }
    /**
     * The rooms of an IFC file seen from above (IfcSpace, which `meshes` leaves out), in the model's own coordinates, Z up, metres;
     * with `solid` also their triangles in three dimensions, for the rooms in 3D (B-189).
     * @param {Uint8Array} bytes the file (a copy is sent to the worker) @param {{engine?: string, solid?: boolean}} [options]
     * @returns {Promise<Array<{id: number, z: number[], tris: number[], pos?: number[], ix?: number[]}>>} `tris` holds x, y pairs,
     *   three per triangle; `pos` x, y, z and `ix` three per triangle
     */
    async function spaces(bytes, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return run([bytes], { type: 'spaces', bytes: copy, solid: !!options.solid }, [copy], options);
    }
    /**
     * The elements of some IFC types with their triangles in the model's own coordinates, Z up, metres (analysis/design-checks);
     * openings and rooms, which `meshes` leaves out, too when their type is asked for.
     * @param {Uint8Array} bytes the file (a copy is sent to the worker) @param {string[]} types IFC's names in capitals @param {{engine?: string, ids?: number[]}} [options]
     *   ids: only these elements
     * @returns {Promise<Array<{id: number, type: string, pos: Float64Array, ix: Uint32Array}>>}
     */
    async function bodies(bytes, types, options = {}) {
      const copy = (await turns.copy(bytes)).buffer;
      return run([bytes], { type: 'bodies', bytes: copy, types, ids: options.ids || null }, [copy], options);
    }
    return { meshes, packed, filled, spaces, bodies, shapes, measures, clash, remedy, duplicates, terminate, release, engine, engineFor: (files) => pick(null, files), setEngine, detail, setDetail, engineKey, poolSize, workersFor, ENGINES, DEFAULT, LITE_DETAILS, LITE_VERSION };
  });
})();
