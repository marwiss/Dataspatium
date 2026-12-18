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
 * that IFClite (MPL-2.0) stands beside web-ifc and can later replace it (F558, F561 a). IFClite runs in a worker of its own, whose
 * source begins with IFClite's classic script (made from its ES modules by tools/wrap_assets.py, F557 a); its WebAssembly is a
 * component fetched after consent and pinned by SHA-256. The engine is chosen under Hantera → Komponenter (the setting
 * `ifc.engine`), by `?ifc=ifclite` for a whole test run, or per call with `engine`; a chosen IFClite that is not fetched falls back
 * to web-ifc. The IFC graph (`graph`) reads web-ifc's own schema tables and is not part of the interface.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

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
        // The IIFE build starts with "use strict", so its `var WebIFC` stays inside an eval: take it as the eval's value.
        starting = fetch('dataspatium-asset://web-ifc/web-ifc-api-iife.js').then(function (r) { return r.text(); }).then(function (text) {
          var lib = (0, eval)(text + '\n;WebIFC;');
          LIB = lib;
          api = new lib.IfcAPI();
          if (typeof lib.IFCSPACE === 'number') SPACE = lib.IFCSPACE;
          api.SetWasmPath('dataspatium-asset://web-ifc/', true);
          return api.Init(undefined, true);
        });
        return starting;
      },
      open: function (bytes, toOrigin) {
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
     */
    var liteBinary = null;
    var liteStarting = null;
    /** The detail of curved surfaces (`setTessellationQuality`): null for the engine's own, or 'low' and the other levels. */
    var liteDetail = null;
    /** The file and pre-pass a primary worker keeps between `litePrepass` and its own `litePart`. */
    var liteHeld = null;
    var LITE_SKIP = { IFCSPACE: true, IFCOPENINGELEMENT: true, IFCOPENINGSTANDARDCASE: true };
    var LITE_CHUNK = 400;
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
      open: function (bytes, toOrigin, given) {
        var api = new self.IfcLiteWasm.IfcAPI();
        if (liteDetail && api.setTessellationQuality) api.setTessellationQuality(liteDetail);
        api.setSourceBytes(bytes);
        // A helper worker gets the pre-pass another worker made, so the file is read through once (PLAN 14 d).
        var pp = given || api.buildPrePassOnce(bytes);
        if (!pp || !(given || pp.jobs)) { api.free(); throw new Error('IFClite could not open the file'); }
        if (pp.styleFinishes && api.setStyleFinishes) api.setStyleFinishes(pp.styleIds, pp.styleFinishes);
        var o = pp.rtcOffset || [0, 0, 0];
        // Far from the origin the engine moves the model by its RTC offset (IFC's axes, metres); without toOrigin nothing moves.
        var shift = !!toOrigin && !!pp.needsShift;
        return { api: api, pp: pp, bytes: bytes, rtc: shift ? [o[0], o[1], o[2]] : [0, 0, 0], shift: shift };
      },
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
      /** Meshes for some jobs, a few hundred at a time; each element's placed geometries go to `onElement`. */
      run: function (model, keep, onElement) {
        var pp = model.pp; var r = model.rtc;
        for (var s = 0; s < keep.length; s += LITE_CHUNK * 3) {
          var col = model.api.processGeometryBatchFromSource(new Uint32Array(Array.prototype.slice.call(keep, s, s + LITE_CHUNK * 3)), pp.unitScale, r[0], r[1], r[2], model.shift, pp.voidKeys, pp.voidCounts, pp.voidValues, pp.styleIds, pp.styleColors, pp.planeAngleToRadians, pp.materialElementIds, pp.materialColorCounts, pp.materialColors);
          var byId = new Map();
          try {
            for (var i = 0; i < col.length; i++) {
              var mesh = col.get(i);
              if (!mesh) continue;
              try {
                var id = mesh.expressId; var c = mesh.color || [0.8, 0.8, 0.8, 1]; var or = mesh.origin;
                var placed = byId.get(id);
                if (!placed) { placed = []; byId.set(id, placed); }
                placed.push({ p: mesh.positions, n: mesh.normals, ix: mesh.indices, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, or && or.length === 3 ? or[0] : 0, or && or.length === 3 ? or[1] : 0, or && or.length === 3 ? or[2] : 0, 1], color: { x: c[0], y: c[1], z: c[2], w: c[3] } });
              } finally { if (mesh.free) mesh.free(); }
            }
          } finally { col.free(); }
          byId.forEach(function (placed, id) { onElement(id, placed); });
        }
      },
      // The view's frame is the model's own Y-up frame less the RTC offset, (x, y, z) in IFC's axes being (x, z, -y) in the view's.
      coordination: function (model) { var r = model.rtc; return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -r[0], -r[2], r[1], 1]; },
      close: function (model) { if (model.api.clearPrePassCache) model.api.clearPrePassCache(); model.api.free(); model.pp = null; model.bytes = null; },
      memory: function () { try { return self.IfcLiteWasm.get_memory().buffer.byteLength; } catch (_e) { return null; } }
    };
    /** The drivers by name; the message's `engine` picks one, web-ifc when it names none. */
    var DRIVERS = { 'web-ifc': webIfc, 'ifclite': ifcLite };
    function driverOf(msg) {
      var d = DRIVERS[(msg && msg.engine) || 'web-ifc'];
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
    function newBatch(color) {
      return { color: color, vertices: 0, indices: 0, positions: new Float32Array(30000), normals: new Float32Array(30000), ids: new Uint8Array(30000), elems: new Float32Array(10000), index: new Uint32Array(30000) };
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
      var key = Math.round(col.x * 255) + ',' + Math.round(col.y * 255) + ',' + Math.round(col.z * 255) + ',' + Math.round(col.w * 100);
      var bi = acc.byColor.get(key);
      if (bi === undefined) { bi = acc.batches.length; acc.byColor.set(key, bi); acc.batches.push(newBatch([col.x, col.y, col.z, col.w])); }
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
        if (!st.ref) st.ref = [wx, wy, wz];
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
        var ax = pos[a * 3]; var ay = pos[a * 3 + 1]; var az = pos[a * 3 + 2];
        var bx = pos[c * 3]; var by = pos[c * 3 + 1]; var bz = pos[c * 3 + 2];
        var cx = pos[d * 3]; var cy = pos[d * 3 + 1]; var cz = pos[d * 3 + 2];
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
    /** @param {any} driver @param {Uint8Array} bytes @param {(done: number) => void} report */
    function meshes(driver, bytes, report) {
      var model = driver.open(bytes, true);
      var acc = newAcc(); var seen = 0;
      driver.each(model, null, function (id, placed) {
        for (var g = 0; g < placed.length; g++) addPlaced(acc, id, placed[g]);
        seen++;
        if (seen % 200 === 0) report(seen);
      });
      // What the engine did to move the model near the origin, so that points in the view can be given back in the model's own
      // coordinates (a BCF camera, for example).
      var coordination = driver.coordination(model);
      driver.close(model);
      var out = finish(acc, seen, coordination);
      out.result.engine = driver.name;
      out.result.memory = driver.memory();
      return out;
    }
    /** The buffers of a `finish` result, to transfer it. */
    function transferOf(result) {
      var t = [];
      for (var k = 0; k < result.batches.length; k++) { var b = result.batches[k]; t.push(b.positions.buffer, b.normals.buffer, b.ids.buffer, b.elems.buffer, b.index.buffer); }
      t.push(result.ranges.buffer);
      return t;
    }
    /**
     * IFClite's meshes for a part of the jobs (PLAN 14 d): with the file and pre-pass this worker keeps from `litePrepass`, or
     * with the file and a pre-pass another worker made. The result has `meshes`' form, for `mergeParts`.
     */
    function litePart(msg, report) {
      var model;
      if (msg.held) {
        if (!liteHeld) throw new Error('IFClite has no file open in this worker');
        model = liteHeld; liteHeld = null;
      } else model = ifcLite.open(new Uint8Array(msg.bytes), true, msg.pp);
      try {
        var acc = newAcc(); var seen = 0;
        ifcLite.run(model, msg.jobs, function (id, placed) {
          for (var g = 0; g < placed.length; g++) addPlaced(acc, id, placed[g]);
          seen++;
          if (seen % 200 === 0) report(seen);
        });
        var out = finish(acc, seen, ifcLite.coordination(model));
        out.result.engine = 'ifclite';
        out.result.memory = ifcLite.memory();
        return out;
      } finally { ifcLite.close(model); }
    }
    /** The batch key `addPlaced` uses for a colour [r, g, b, a]. */
    function colorKey(c) { return Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + Math.round(c[3] * 100); }
    /**
     * Several workers' meshes as one: the batches of one colour joined, the element numbers (for the culling) and the ranges
     * renumbered; an element met in two parts gets its areas and volumes added and its boxes joined.
     */
    function mergeParts(parts) {
      var byColor = new Map(); var sizes = [];
      for (var p = 0; p < parts.length; p++) {
        for (var b = 0; b < parts[p].batches.length; b++) {
          var bb = parts[p].batches[b]; var key = colorKey(bb.color); var at = byColor.get(key);
          if (at === undefined) { at = sizes.length; byColor.set(key, at); sizes.push({ color: bb.color, v: 0, x: 0 }); }
          sizes[at].v += bb.positions.length / 3; sizes[at].x += bb.index.length;
        }
      }
      var out = sizes.map(function (z) { return { color: z.color, positions: new Float32Array(z.v * 3), normals: new Float32Array(z.v * 3), ids: new Uint8Array(z.v * 3), elems: new Float32Array(z.v), index: new Uint32Array(z.x), v: 0, x: 0 }; });
      var rows = new Map(); var statRows = []; var ranges = []; var seen = 0; var memory = 0;
      for (var q = 0; q < parts.length; q++) {
        var part = parts[q];
        seen += part.elements; memory += part.memory || 0;
        var nmap = [];
        for (var s = 0; s < part.stats.length; s++) {
          var st = part.stats[s]; var had = rows.get(st[0]);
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
          var src = part.batches[c]; var dst = out[byColor.get(colorKey(src.color))];
          var base = dst.v; var nv = src.positions.length / 3;
          dst.positions.set(src.positions, base * 3); dst.normals.set(src.normals, base * 3); dst.ids.set(src.ids, base * 3);
          for (var i = 0; i < nv; i++) dst.elems[base + i] = nmap[src.elems[i]];
          for (var t = 0; t < src.index.length; t++) dst.index[dst.x + t] = src.index[t] + base;
          local.push(byColor.get(colorKey(src.color))); first.push(dst.x);
          dst.v += nv; dst.x += src.index.length;
        }
        var r = part.ranges;
        for (var j = 0; j < r.length; j += 4) ranges.push(r[j], local[r[j + 1]], r[j + 2] + first[r[j + 1]], r[j + 3]);
      }
      var batches = out.map(function (o) { return { color: o.color, positions: o.positions, normals: o.normals, ids: o.ids, elems: o.elems, index: o.index }; });
      var result = { batches: batches, ranges: new Uint32Array(ranges), stats: statRows, elements: seen, coordination: parts.length ? parts[0].coordination : null, engine: 'ifclite', memory: memory, workers: parts.length };
      return { result: result, transfer: transferOf(result) };
    }
    /**
     * Triangles made elsewhere (IfcOpenShell, data/python-bridge `runIfcMeshes`; the wheel's `_ifc_meshes` writes the format, float64) packed
     * as `meshes` packs web-ifc's: IFC's axes (Z up) become the view's (x, z, -y), each triangle gets its own corners and normal, and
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
      out.result.failed = head.failed || [];
      return out;
    }
    /**
     * The triangles of chosen elements for clash detection: in IFC's own axes (Z up) and metres, not moved to the origin, so
     * that two models from one project line up and the points mean the same to other BCF clients. web-ifc gives Y up, so
     * (x, y, z) becomes (x, -z, y). One part per placed geometry.
     */
    function elementsOf(driver, bytes, wanted, report) {
      var model = driver.open(bytes, false);
      var byId = new Map(); var seen = 0;
      driver.each(model, null, function (id, placed) {
        var parts = byId.get(id) || [];
        for (var g = 0; g < placed.length; g++) {
          var v = placed[g].p || placed[g].v; var sp = placed[g].p ? 3 : 6; var ix = placed[g].ix; var m = placed[g].m;
          var n = v.length / sp;
          var pos = new Float64Array(n * 3);
          for (var i = 0; i < n; i++) {
            var x = v[i * sp]; var y = v[i * sp + 1]; var z = v[i * sp + 2];
            pos[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
            pos[i * 3 + 1] = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
            pos[i * 3 + 2] = m[1] * x + m[5] * y + m[9] * z + m[13];
          }
          if (n && ix.length) parts.push({ pos: pos, idx: new Uint32Array(ix) });
        }
        if (parts.length) byId.set(id, parts);
        seen++;
        if (seen % 200 === 0) report({ phase: 'geometry', done: seen });
      }, wanted);
      driver.close(model);
      return byId;
    }
    // ---- the IFC graph in the browser (IB-07) --------------------------------------------------------------------------------
    // The graph IFC-DB keeps in a server's database, worked out here from web-ifc's own schema tables: every instance that is no
    // geometry becomes a node with its class and all its supertypes as labels, every reference a relationship named after its
    // attribute in upper case with underscores (with `position`), every inverse attribute a relationship the other way. A reference
    // to geometry, which stays out, keeps its STEP id in `<attribute>__step`. An IfcOwnerHistory is linked from the IfcProject only.
    function snakeOf(name) { return String(name).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toUpperCase(); }
    function schemaTables(name) {
      for (var i in LIB.SchemaNames) if (LIB.SchemaNames[i] && LIB.SchemaNames[i].indexOf(name) >= 0) return { index: Number(i), ns: LIB[LIB.SchemaNames[i][0]], canonical: LIB.SchemaNames[i][0] };
      throw new Error('web-ifc does not know the schema ' + name);
    }
    /** Per type code: the class's name, its supertypes (names and codes) and its attributes in order. */
    function classTable(ns) {
      var out = {}; var named = new Map();
      Object.keys(ns).forEach(function (key) { if (typeof ns[key] === 'function') named.set(ns[key], key); });
      Object.keys(ns).forEach(function (key) {
        var C = ns[key];
        if (typeof C !== 'function' || !/^Ifc/.test(key)) return;
        var inst;
        try { inst = new C(); } catch (_e) { return; }
        if (!inst || typeof inst.type !== 'number' || inst.type < 1000 || inst.name !== undefined) return;
        var attrs = Object.keys(inst).filter(function (k) { return k !== 'type' && k !== 'expressID'; });
        var up = []; var upCodes = [];
        for (var P = Object.getPrototypeOf(C); P && named.has(P); P = Object.getPrototypeOf(P)) {
          up.push(named.get(P));
          try { upCodes.push(new P().type); } catch (_e) { /* abstract classes construct as well */ }
        }
        out[inst.type] = { name: key, up: up, upCodes: upCodes, attrs: attrs };
      });
      return out;
    }
    /** A literal of the raw line as the graph keeps it: {value, type?} (a typed value carries `label` or `typecode`); a list of numbers stays a list, a list of lists JSON text. */
    function literal(v) {
      if (v === null || v === undefined || v === '') return null;
      if (Array.isArray(v)) {
        var items = v.map(literal);
        if (items.some(function (x) { return x === null; })) return null;
        var plain = items.every(function (x) { return !x.type && (typeof x.value === 'number' || typeof x.value === 'string' || typeof x.value === 'boolean'); });
        if (plain) return { value: items.map(function (x) { return x.value; }) };
        var nested = items.every(function (x) { return x.json; });
        if (nested) return { value: JSON.stringify(items.map(function (x) { return JSON.parse(x.value); })), json: true };
        return { value: JSON.stringify({ $json: items.map(function (x) { return x.type ? { type: x.type, value: x.value } : x.value; }) }), json: true, tagged: true };
      }
      if (typeof v !== 'object') return { value: v };
      if (v.type === 5) return null;
      var val = v.value !== undefined ? v.value : v.internalValue;
      if (val && typeof val === 'object' && !Array.isArray(val)) val = val.value !== undefined ? val.value : val.internalValue;
      if (v.type === 3 && (val === 'T' || val === 'F')) val = val === 'T';
      if (v.label) return { value: val, type: String(v.label) };
      if (v.typecode) return { value: val, type: String(api.GetNameFromTypeCode(v.typecode)).toUpperCase() };
      return { value: val };
    }
    /** The references in a raw value: [{ref, position}] with the index in a list, [row, column] in a list of lists. */
    function refsIn(v) {
      if (v && !Array.isArray(v) && typeof v === 'object' && v.type === 5) return [{ ref: v.value, position: 0 }];
      if (!Array.isArray(v)) return [];
      var out = [];
      v.forEach(function (item, i) {
        if (item && !Array.isArray(item) && typeof item === 'object' && item.type === 5) out.push({ ref: item.value, position: i });
        else if (Array.isArray(item)) item.forEach(function (sub, j) { if (sub && typeof sub === 'object' && sub.type === 5) out.push({ ref: sub.value, position: [i, j] }); });
      });
      return out;
    }
    function graphOf(bytes, options, report) {
      var model = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
      if (model < 0) throw new Error('web-ifc could not open the file');
      try {
        var schemaName = api.GetModelSchema(model);
        var tables = schemaTables(schemaName);
        var classes = classTable(tables.ns);
        var inverses = LIB.InversePropertyDef[tables.index] || {};
        var geometry = {};
        (options.geometry || []).forEach(function (g) { geometry[g] = true; });
        var modelId = String(options.modelId || 'model');
        var isGeometry = function (c) { return !c || geometry[c.name] || c.up.some(function (u) { return geometry[u]; }); };
        var all = api.GetAllLines(model);
        var n = all.size();
        var ids = []; var codeOf = {};
        for (var i = 0; i < n; i++) { var id = all.get(i); var code = api.GetLineType(model, id); codeOf[id] = code; if (!isGeometry(classes[code])) ids.push(id); }
        var keep = {}; ids.forEach(function (x) { keep[x] = true; });
        var nodes = []; var edges = []; var forward = [];
        var nodeId = function (x) { return modelId + ':' + x; };
        var skipped = n - ids.length; var unknown = 0;
        for (var k = 0; k < ids.length; k += 2000) {
          var batch = ids.slice(k, k + 2000);
          var raws = api.GetRawLinesData(model, batch);
          for (var r = 0; r < raws.length; r++) {
            var raw = raws[r]; var sid = raw.ID; var cls = classes[raw.type];
            var props = { id: nodeId(sid), model_id: modelId, step_id: sid };
            if (!cls) { unknown++; props.ifc_class = api.GetNameFromTypeCode(raw.type); props.ifc_args = JSON.stringify(raw.arguments); nodes.push({ id: nodeId(sid), labels: ['Entity'], props: props }); continue; }
            props.ifc_class = cls.name;
            var args = raw.arguments || [];
            for (var a = 0; a < args.length && a < cls.attrs.length; a++) {
              var attr = cls.attrs[a]; var v = args[a];
              var refs = refsIn(v);
              if (refs.length) {
                if (attr === 'OwnerHistory' && cls.name !== 'IfcProject') continue;
                var blocked = [];
                refs.forEach(function (x) {
                  if (keep[x.ref]) { edges.push({ source: nodeId(sid), target: nodeId(x.ref), type: snakeOf(attr), props: { position: x.position } }); forward.push([sid, a, x.ref]); }
                  else blocked.push(x.ref);
                });
                if (blocked.length) props[attr + '__step'] = Array.isArray(v) ? blocked : blocked[0];
                continue;
              }
              var lit = literal(v);
              if (!lit || lit.value === null || lit.value === undefined) continue;
              props[attr] = lit.value;
              if (lit.type) props[attr + '__type'] = lit.type;
              if (lit.tagged) props[attr + '__type'] = '$json';
            }
            nodes.push({ id: nodeId(sid), labels: ['Entity', cls.name].concat(cls.up), props: props });
          }
          if (report) report({ phase: 'graph', done: Math.min(k + 2000, ids.length), total: ids.length });
        }
        // Inverse attributes: a reference from a (attribute number k) to b is b's inverse when b's class names a's class (or a
        // supertype of it) and that attribute number; the relationship runs from b to a, without a position.
        var memo = {};
        forward.forEach(function (f) {
          var ca = codeOf[f[0]]; var cb = codeOf[f[2]];
          var key = cb + ':' + f[1] + ':' + ca;
          var names = memo[key];
          if (!names) {
            var A = classes[ca];
            var family = [ca].concat(A ? A.upCodes : []);
            names = memo[key] = (inverses[cb] || []).filter(function (d) { return d[2] === f[1] && family.indexOf(d[1]) >= 0; }).map(function (d) { return snakeOf(d[0]); });
          }
          names.forEach(function (t) { edges.push({ source: nodeId(f[2]), target: nodeId(f[0]), type: t, props: {} }); });
        });
        return { schema: tables.canonical, fileSchema: schemaName, nodes: nodes, edges: edges, lines: n, skipped: skipped, unknown: unknown };
      } finally { api.CloseModel(model); }
    }
    /**
     * The rooms (IfcSpace, which StreamAllMeshes leaves out) as seen from above: per room the triangles of its shape that are not
     * edge-on, as x, y pairs in IFC's own axes and metres, not moved to the origin (as for clash detection), and its lowest and
     * highest z. For the light drawing of a storey's plan and the room a point lies in (data/photo-camera).
     */
    function spacesOf(driver, bytes) {
      var model = driver.open(bytes, false);
      var out = [];
      driver.each(model, ['IFCSPACE'], function (id, placed) {
        var tris = []; var low = Infinity; var high = -Infinity;
        for (var g = 0; g < placed.length; g++) {
          var v = placed[g].p || placed[g].v; var sp = placed[g].p ? 3 : 6; var ix = placed[g].ix; var m = placed[g].m;
          var n = v.length / sp; var xy = new Float64Array(n * 2);
          for (var i = 0; i < n; i++) {
            var x = v[i * sp]; var y = v[i * sp + 1]; var z = v[i * sp + 2];
            xy[i * 2] = m[0] * x + m[4] * y + m[8] * z + m[12];
            xy[i * 2 + 1] = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
            var up = m[1] * x + m[5] * y + m[9] * z + m[13];
            if (up < low) low = up; if (up > high) high = up;
          }
          for (var k = 0; k < ix.length; k += 3) {
            var a = ix[k] * 2; var b = ix[k + 1] * 2; var c = ix[k + 2] * 2;
            var area = (xy[b] - xy[a]) * (xy[c + 1] - xy[a + 1]) - (xy[c] - xy[a]) * (xy[b + 1] - xy[a + 1]);
            if (area > 1e-6) tris.push(xy[a], xy[a + 1], xy[b], xy[b + 1], xy[c], xy[c + 1]);
          }
        }
        if (tris.length) out.push({ id: id, z: [low, high], tris: tris });
      });
      driver.close(model);
      return out;
    }
    /**
     * The core's elements of each file, all moved by one origin (the first vertex read) so that the files line up and the
     * arithmetic keeps its precision. `wantedOf(file)` gives the ids to read from a file, or null for every element.
     */
    function build(driver, core, files, wantedOf, report) {
      var models = []; var origin = null; var drawn = [];
      for (var f = 0; f < files.length; f++) {
        var list = [];
        var byId = elementsOf(driver, new Uint8Array(files[f].bytes), wantedOf(files[f]), report);
        byId.forEach(function (parts, id) {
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
      return { models: models, origin: origin || [0, 0, 0], drawn: drawn };
    }
    /** Set A against set B over one or two files, with the core from analysis/clash-core (its source comes first). */
    function clashes(driver, msg, report) {
      var core = dataspatiumClashCore();
      var setA = []; var setB = [];
      var sets = msg.files.map(function (file) { return { a: file.a === null ? null : new Set(file.a || []), b: file.b === null ? null : new Set(file.b || []) }; });
      var loaded = build(driver, core, msg.files, function (file) {
        var s = sets[msg.files.indexOf(file)];
        return s.a === null || s.b === null ? null : new Set(Array.from(s.a).concat(Array.from(s.b)));
      }, report);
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
      for (var c = 0; c < res.clashes.length; c++) {
        var pt = res.clashes[c].point;
        res.clashes[c].point = [pt[0] + origin[0], pt[1] + origin[1], pt[2] + origin[2]];
      }
      return { pairs: res.pairs, clashes: res.clashes, a: setA.length, b: setB.length, drawn: drawn };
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
        try { var merged = mergeParts(msg.parts); self.postMessage({ id: msg.id, ok: true, result: merged.result }, merged.transfer); } catch (err) { fail(err); }
        return;
      }
      if (msg.type === 'litePrepass' || msg.type === 'litePart') {
        ifcLite.start().then(function () {
          if (msg.type === 'litePart') { var part = litePart(msg, report); self.postMessage({ id: msg.id, ok: true, result: part.result }, part.transfer); return; }
          // The file is read through once here; this worker keeps it for its own part and hands the pre-pass to the others.
          if (liteHeld) { ifcLite.close(liteHeld); liteHeld = null; }
          var model = ifcLite.open(new Uint8Array(msg.bytes), true);
          var jobs = new Uint32Array(ifcLite.jobs(model, null, null));
          var pp = {};
          for (var key in model.pp) if (key !== 'jobs') pp[key] = model.pp[key];
          liteHeld = model;
          self.postMessage({ id: msg.id, ok: true, result: { pp: pp, jobs: jobs } }, [jobs.buffer]);
        }).catch(fail);
        return;
      }
      if (msg.type !== 'pack') {
        try { driver = msg.type === 'graph' ? webIfc : driverOf(msg); } catch (err) { fail(err); return; }
      }
      if (msg.type === 'clash' || msg.type === 'duplicates') {
        driver.start().then(function () {
          self.postMessage({ id: msg.id, ok: true, result: msg.type === 'clash' ? clashes(driver, msg, report) : duplicateJob(driver, msg, report) });
        }).catch(fail);
        return;
      }
      if (msg.type === 'graph') {
        // The graph reads web-ifc's own schema tables, whatever engine draws the geometry.
        webIfc.start().then(function () { self.postMessage({ id: msg.id, ok: true, result: graphOf(new Uint8Array(msg.bytes), msg.options || {}, report) }); }).catch(fail);
        return;
      }
      if (msg.type === 'spaces') {
        driver.start().then(function () { self.postMessage({ id: msg.id, ok: true, result: spacesOf(driver, new Uint8Array(msg.bytes)) }); }).catch(fail);
        return;
      }
      if (msg.type === 'pack') {
        try {
          var packed = pack(new Uint8Array(msg.bytes), function (n) { self.postMessage({ id: msg.id, progress: n }); });
          self.postMessage({ id: msg.id, ok: true, result: packed.result }, packed.transfer);
        } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
        return;
      }
      if (msg.type !== 'meshes') return;
      driver.start().then(function () {
        var done = meshes(driver, new Uint8Array(msg.bytes), function (n) { self.postMessage({ id: msg.id, progress: n }); });
        self.postMessage({ id: msg.id, ok: true, result: done.result }, done.transfer);
      }).catch(fail);
    };
    self.postMessage({ ready: true });
  }

  D.define('engines/ifc', ['analysis/clash-core', 'platform/components', 'platform/storage/idb'], (clashCore, components, idb) => {
    /**
     * IFClite's WebAssembly (the core build), a component fetched after consent and pinned by SHA-256 (F561 a). Its version is
     * the one of IFClite's classic script in vendor/vendor.json; a test holds the two together.
     */
    const LITE_VERSION = '17.0.0';
    const LITE_WASM = { id: 'ifc-lite-wasm', version: LITE_VERSION, urls: ['https://cdn.jsdelivr.net/npm/@ifc-lite/wasm@' + LITE_VERSION + '/pkg-core/ifc-lite_bg.wasm'], sha256: '8883a35d216993718c1adef53932c61a5dd0c4456f81e6f38acd10cc48ffaa4c', size: 6854989 };
    /** The engines, web-ifc first: it draws until IFClite is chosen and fetched (F561 a). */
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
    /** @type {Map<string, {worker: any, ready: Promise<any>}>} */
    const workers = new Map();
    /** @type {Map<number, {resolve: Function, reject: Function, onProgress?: Function, engine: string}>} */
    const pending = new Map();
    let seq = 0;
    /** @type {string|null} */ let fellBack = null;

    /** `?ifc=ifclite` runs every IFC call with IFClite (the whole test suite against it); it fetches the component when missing. */
    function fromUrl() {
      try { const q = new URLSearchParams(String((globalThis.location && globalThis.location.search) || '')).get('ifc'); return ENGINES.includes(q) ? q : null; } catch (_e) { return null; }
    }
    /** The engine every call uses unless it names one. @returns {Promise<string>} */
    async function engine() {
      const url = fromUrl();
      if (url) return url;
      let saved = null;
      try { saved = await idb.getSetting(SETTING, null); } catch (_e) { /* the default */ }
      return ENGINES.includes(saved) ? saved : 'web-ifc';
    }
    /**
     * Choose the engine for later calls; IFClite is fetched first (after consent), so call this only on the user's action.
     * @param {string} name @param {{onProgress?: Function}} [options]
     */
    async function setEngine(name, options = {}) {
      if (!ENGINES.includes(name)) throw new Error('Unknown IFC engine: ' + name);
      if (name === 'ifclite') await prepare(options);
      await idb.setSetting(SETTING, name);
    }
    /** Fetch IFClite's WebAssembly after consent, when missing; only on the user's action. @param {{onProgress?: Function}} [options] */
    async function prepare(options = {}) {
      await components.ensure(Object.assign({ label: D.t('ifc.engine.component') }, LITE_WASM), options);
    }
    /** Whether IFClite is fetched (and still the pinned file). */
    async function ready() { return !!(await components.verified(LITE_WASM)); }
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
      return name === 'ifclite' ? name + ':' + (await detail()) : name;
    }
    /**
     * How many workers IFClite meshes a file in: one below POOL_FROM, otherwise as many as the processor's cores less one and the
     * device's memory allow, at most four; each worker holds a copy of the file and about twice its size in WebAssembly memory.
     * @param {number} size the file's bytes @returns {number}
     */
    function poolSize(size) {
      if (size < POOL_FROM) return 1;
      const nav = /** @type {any} */ (globalThis.navigator || {});
      const cores = Math.max(1, (nav.hardwareConcurrency || 2) - 1);
      // deviceMemory is missing in Firefox and Safari: 4 GB is assumed; the browser itself is given half.
      const budget = (nav.deviceMemory || 4) * 1024 * 1024 * 1024 / 2;
      const each = size * 3 + 150 * 1024 * 1024;
      return Math.max(1, Math.min(4, cores, Math.floor(budget / each)));
    }

    function ensureWorker(name) {
      const have = workers.get(name);
      if (have) return have.ready;
      // IFClite's helpers are named 'ifclite:1', 'ifclite:2' …; they run IFClite like the first.
      const lite = name.split(':')[0] === 'ifclite';
      const record = { worker: null, ready: null };
      workers.set(name, record);
      record.ready = (async () => {
        let source = clashCore.source + '\n' + D.workers.functionSource(dataspatiumIfcWorker);
        let wasm = null;
        if (lite) {
          // IFClite's classic script goes first in the worker's own source, as the clash core does: nothing is evaluated.
          wasm = (await components.verified(LITE_WASM)) || (await components.ensure(Object.assign({ label: D.t('ifc.engine.component') }, LITE_WASM)));
          source = (await D.assets.loadText('ifc-lite/ifc-lite.js')) + '\n' + source;
        } else {
          D.workers.provider('web-ifc', { initial: async () => ['web-ifc/web-ifc-api-iife.js', 'web-ifc/web-ifc.wasm'] });
        }
        // The clash core is a named function without outer references; its source comes first, so the worker can call it.
        const worker = D.workers.create({ namespace: lite ? 'ifc-lite' : 'web-ifc', source, name: lite ? 'ifc-lite' : 'ifc' });
        if (workers.get(name) !== record) { worker.terminate(); throw new Error('The IFC engine was stopped while it started'); }
        record.worker = worker;
        await new Promise((resolve) => {
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { resolve(true); return; }
            const p = pending.get(msg.id);
            if (!p) return;
            if (msg.progress !== undefined) { if (p.onProgress) p.onProgress(msg.progress); return; }
            pending.delete(msg.id);
            if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
          };
          worker.onerror = (ev) => {
            for (const [id, p] of pending) if (p.worker === name) { p.reject(new Error(String((ev && ev.message) || 'IFC worker'))); pending.delete(id); }
            stop(name);
          };
        });
        if (wasm) await send(name, { type: 'lite', wasm }, [wasm]);
        return true;
      })();
      record.ready.catch(() => { if (workers.get(name) === record) workers.delete(name); });
      return record.ready;
    }
    function send(name, message, transfer, onProgress) {
      const record = workers.get(name);
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject, onProgress, worker: name });
        record.worker.postMessage(Object.assign({ id, engine: name.split(':')[0] }, message), transfer || []);
      });
    }
    /**
     * The engine a call runs with: its own choice or the chosen one. IFClite without its WebAssembly falls back to web-ifc with a
     * log line, so that a model is still drawn (the component may have been removed); `?ifc=ifclite` fetches it instead.
     */
    async function pick(options) {
      const name = (options && options.engine) || (await engine());
      if (!ENGINES.includes(name)) throw new Error('Unknown IFC engine: ' + name);
      if (name !== 'ifclite' || workers.has('ifclite') || fromUrl() === 'ifclite' || (options && options.engine) || (await ready())) { fellBack = null; return name; }
      fellBack = 'ifclite';
      D.log('ifc', 'IFClite is chosen but not fetched; web-ifc draws');
      return 'web-ifc';
    }
    /** Run one job in the worker of the engine `options.engine`, or of the chosen one. */
    async function run(message, transfer, options = {}, onProgress) {
      const name = await pick(options);
      await ensureWorker(name);
      return send(name, name === 'ifclite' ? Object.assign({ detail: await detail() }, message) : message, transfer, onProgress);
    }
    /** Stop an engine's worker, or every one, and free their memory; the next call starts a new one. @param {string} [name] */
    function stop(name) {
      for (const [key, record] of Array.from(workers)) {
        if (name && key !== name) continue;
        if (record.worker) record.worker.terminate();
        workers.delete(key);
      }
    }
    function terminate() { stop(); }
    /** Frees the engines' memory, which never shrinks by itself, unless another model is on its way. */
    function release() { if (!pending.size) stop(); }

    /**
     * The geometry of an IFC file.
     * @param {Uint8Array} bytes the file (a copy is sent to the worker)
     * @param {{onProgress?: (elements: number) => void, engine?: string}} [options] `engine`: 'web-ifc' or 'ifclite' instead of the chosen one
     * @returns {Promise<{batches: Array<{color: number[], positions: Float32Array, normals: Float32Array, ids: Uint8Array, index: Uint32Array}>, ranges: Uint32Array, stats: any[], elements: number}>}
     *   `ids` holds each vertex's element id as three bytes; `ranges` is flat: id, batch, first index, index count.
     */
    async function meshes(bytes, options = {}) {
      const name = await pick(options);
      const n = name === 'ifclite' ? (options.workers || poolSize(bytes.length)) : 1;
      if (n > 1) return pooled(bytes, n, options);
      await ensureWorker(name);
      const copy = bytes.slice().buffer;
      return send(name, name === 'ifclite' ? { type: 'meshes', bytes: copy, detail: await detail() } : { type: 'meshes', bytes: copy }, [copy], options.onProgress);
    }
    /**
     * IFClite's meshes in `n` workers (PLAN 14 d): the first reads the file through once and keeps it for its share, the others get
     * a copy of the file and the pre-pass, the jobs are dealt out in turn, and the first joins the parts. The helpers stop when done.
     */
    async function pooled(bytes, n, options) {
      await ensureWorker('ifclite');
      const level = await detail();
      const counts = new Array(n).fill(0);
      const tell = (k) => (done) => { counts[k] = done; if (options.onProgress) options.onProgress(counts.reduce((a, b) => a + b, 0)); };
      const first = bytes.slice().buffer;
      const pre = await send('ifclite', { type: 'litePrepass', bytes: first, detail: level }, [first]);
      const all = pre.jobs; const jobs = all.length / 3;
      const shares = [];
      for (let k = 0; k < Math.min(n, Math.max(1, jobs)); k++) {
        const share = new Uint32Array(Math.ceil((jobs - k) / n) * 3);
        for (let j = k, at = 0; j < jobs; j += n, at += 3) { share[at] = all[j * 3]; share[at + 1] = all[j * 3 + 1]; share[at + 2] = all[j * 3 + 2]; }
        shares.push(share);
      }
      const helpers = [];
      try {
        const parts = await Promise.all(shares.map(async (share, k) => {
          if (k === 0) return send('ifclite', { type: 'litePart', held: true, jobs: share, detail: level }, [share.buffer], tell(0));
          const name = 'ifclite:' + k;
          helpers.push(name);
          await ensureWorker(name);
          const copy = bytes.slice().buffer;
          return send(name, { type: 'litePart', bytes: copy, pp: pre.pp, jobs: share, detail: level }, [copy, share.buffer], tell(k));
        }));
        const buffers = [];
        for (const p of parts) { for (const b of p.batches) buffers.push(b.positions.buffer, b.normals.buffer, b.ids.buffer, b.elems.buffer, b.index.buffer); buffers.push(p.ranges.buffer); }
        return await send('ifclite', { type: 'merge', parts }, buffers);
      } finally { for (const name of helpers) stop(name); }
    }
    /**
     * Triangles from IfcOpenShell (the wheel's `_ifc_meshes`) packed as `meshes` gives an engine's, so that the 3D view can draw a
     * model the engine draws wrongly (IB-02). `failed` lists the elements IfcOpenShell could not make.
     * @param {Uint8Array} bin the wheel's file (a copy is sent to the worker)
     * @param {{onProgress?: (elements: number) => void}} [options]
     * @returns {Promise<{batches: any[], ranges: Uint32Array, stats: any[], elements: number, coordination: number[]|null, failed: number[]}>}
     */
    async function packed(bin, options = {}) {
      const copy = bin.slice().buffer;
      return run({ type: 'pack', bytes: copy }, [copy], { engine: 'web-ifc' }, options.onProgress);
    }
    /**
     * Clash detection in the worker: set A against set B, in one file or across two (analysis/clash-core).
     * @param {Array<{bytes: Uint8Array, a: number[]|null|undefined, b: number[]|null|undefined}>} files a and b list the element ids of
     *   each set in that file; null means every element with geometry, a missing list means none
     * @param {{mode?: string, tolerance?: number, clearance?: number}} options metres
     * @param {{onProgress?: (p: {phase: string, done: number, total?: number}) => void, engine?: string}} [hooks]
     * @returns {Promise<{pairs: number, clashes: any[], a: number, b: number}>} points in the model's coordinates, Z up, metres
     */
    async function clash(files, options, hooks = {}) {
      const sent = files.map((f) => ({ bytes: f.bytes.slice().buffer, a: f.a === undefined ? [] : f.a, b: f.b === undefined ? [] : f.b }));
      return run({ type: 'clash', files: sent, options: options || {} }, sent.map((f) => f.bytes), hooks, hooks.onProgress);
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
      const sent = files.map((f) => ({ bytes: f.bytes.slice().buffer, ids: f.ids || [], groups: f.groups || [], guids: f.guids || [] }));
      return run({ type: 'duplicates', files: sent, options: options || {} }, sent.map((f) => f.bytes), hooks, hooks.onProgress);
    }
    /**
     * The rooms of an IFC file seen from above (IfcSpace, which `meshes` leaves out), in the model's own coordinates, Z up, metres.
     * @param {Uint8Array} bytes the file (a copy is sent to the worker) @param {{engine?: string}} [options]
     * @returns {Promise<Array<{id: number, z: number[], tris: number[]}>>} `tris` holds x, y pairs, three per triangle
     */
    async function spaces(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return run({ type: 'spaces', bytes: copy }, [copy], options);
    }
    /**
     * The IFC graph of a file as IFC-DB keeps it in a server's database (IB-07): nodes with all their labels and properties, and
     * relationships named after their attributes, forward with `position` and inverse without; geometry is left out. It reads
     * web-ifc's schema tables, whatever engine draws.
     * @param {Uint8Array} bytes the file (a copy is sent to the worker)
     * @param {{modelId?: string, geometry?: string[], onProgress?: (p: {phase: string, done: number, total: number}) => void}} [options]
     *   `geometry`: the classes left out with their subclasses (data/ifc-graph GEOMETRY_LABELS)
     * @returns {Promise<{schema: string, fileSchema: string, nodes: Array<{id: string, labels: string[], props: any}>, edges: Array<{source: string, target: string, type: string, props: any}>, lines: number, skipped: number, unknown: number}>}
     */
    async function graph(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return run({ type: 'graph', bytes: copy, options: { modelId: options.modelId || '', geometry: options.geometry || [] } }, [copy], { engine: 'web-ifc' }, options.onProgress);
    }
    /** Whether the last call fell back to web-ifc because IFClite was chosen but not fetched. */
    const fallback = () => fellBack;
    return { meshes, packed, spaces, graph, clash, duplicates, terminate, release, engine, setEngine, prepare, ready, fallback, detail, setDetail, engineKey, poolSize, ENGINES, LITE_DETAILS, LITE_WASM, LITE_VERSION };
  });
})();
