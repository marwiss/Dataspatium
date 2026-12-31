// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Draws IFC models with three.js, for Bearbeta, Visualisera, dashboards and exports. The meshes of one model at a time
 * are kept in memory. One draw call per surface colour, whatever the number of elements: picking renders the same
 * buffers with element ids as colours into one pixel, highlighting draws the element's index ranges again, and hiding
 * rebuilds the index buffers from the ranges of the visible elements. A point cloud's batch (`points`, engines/gltf) is drawn
 * as points of POINT_SIZE pixels in their own colours, and the same ranges pick, mark, colour and hide its classes. WebGL may be missing: render() then throws an
 * error with a message the view can show, and the tables still work.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-draw', ['data/datasets', 'data/model', 'engines/ifc', 'viz/theme', 'viz/export', 'viz/model-rays', 'viz/model-looks', 'viz/model-walk', 'viz/model-sun', 'viz/model-explode', 'viz/model-sides', 'viz/model-flow', 'viz/model-shells', 'viz/terrain-color', 'viz/sun-path', 'viz/model-faces', 'viz/model-splats', 'viz/model-xr', 'data/model-surfaces', 'platform/turns', 'viz/model-upload', 'data/left-open', 'viz/model-joined', 'platform/digest', 'viz/model-handed', 'viz/sight', 'data/model-size'], (datasets, model, ifc, theme, vizExport, rays, modelLooks, modelWalk, modelSun, modelExplode, modelSides, modelFlow, modelShells, terrainColor, sunPaths, modelFaces, modelSplats, modelXr, surfaces, turns, modelUpload, leftOpen, modelJoined, digest, modelHanded, sights, sizes) => {
    const THREE_MODULE = '/three@0.187.0/es2022/three.mjs';
    /** @type {any} */ let three = null;
    /** @type {any} */ let controlsLib = null;
    /** @type {{key: string, state: string, stop: AbortController, asking: number, meshes: Promise<any>}|null} */ let cache = null;
    /** The width of a drawn point in CSS pixels (a point cloud, io/importers/las). */
    const POINT_SIZE = 2;
    /** The sign of a fault over an element, across, in CSS pixels. */
    const FAULT_SIGN = 26;
    /** Mät i 3D (F622 a): how near the pointer, in pixels, a corner or an edge of the element draws the point. */
    const SNAP_3D_PX = 10;

    /** The three.js module and OrbitControls, loaded once. */
    async function ensureThree() {
      if (three) return three;
      controlsLib = await D.assets.importGraph('three');
      three = await D.assets.importGraph('three', THREE_MODULE);
      return three;
    }

    /**
     * The meshes of a model dataset, computed once per version of the dataset; a candidate file (`bytes`, the preview of a change set)
     * is meshed every time and never kept.
     * @param {string} datasetId @param {{onProgress?: (elements: number) => void, bytes?: Uint8Array|ArrayBuffer|null, quick?: boolean, signal?: AbortSignal, left?: {key: string, ids: number[]}|null}} [options] quick: a change is drawn of what it reached (`quickly`), which only the view asks for; left: the elements not
     *   drawn when a part of the model is opened (ui/bearbeta/part-open); only the view gives it, all else counts on every element; signal: the one
     *   who asks no longer waits; the meshing stops when nobody else does (P-251)
     */
    async function meshesOf(datasetId, options = {}) {
      // A glTF drawn on its own (a type's picture from the server, SA-362), meshed every time and never kept.
      if (options.gltf) return D.ensure(['families'], () => D.require('engines/gltf')).then((g) => g.meshes(options.gltf)).then(indexed);
      const quick = options.quick ? await quickly(datasetId, options) : null; if (quick) return quick;
      if (options.bytes) return surfaces.meshed(options.bytes, datasetId || null, (b) => ifc.meshes(b, { engine: chosenOf(datasetId), onProgress: options.onProgress, signal: options.signal, leave: options.left ? options.left.ids : null }).catch((err) => failed(err, datasetId, b))).then((m) => { ifc.release(); return indexed(m); });
      const meta = await datasets.get(datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      // The IFC engine (with IFClite's detail) is part of the key, so that a model is drawn again when another is chosen (F561 a).
      const key = keyOf(datasetId, meta.updatedAt, await ifc.engineKey(), options.left);
      if (cache && cache.key === key) return shared(cache, options.signal);
      const state = await datasets.version(datasetId); const file = await model.original(datasetId);
      // A large model from the server (data/model-server) has no IFC file: its glTF is read instead (engines/gltf). Both are part of
      // the group 'cde' (src/boot.js), loaded for such a model only.
      const server = file ? null : await D.ensure(['cde'], () => D.require('data/model-server').geometry(datasetId));
      if (!file && !server) throw new Error(D.t('model.err.nofile'));
      const thorough = file && geometryOf(datasetId) === 'ifcopenshell';
      const stop = new AbortController();
      const meshes = file
        ? (thorough ? openShellMeshes(file.bytes, options, datasetId).catch((err) => failed(err, datasetId, file.bytes)) : surfaces.meshed(file.bytes, datasetId, (b) => ifc.meshes(b, { engine: chosenOf(datasetId), onProgress: options.onProgress, signal: stop.signal, leave: options.left ? options.left.ids : null }).catch((err) => failed(err, datasetId, b))).then((m) => { ifc.release(); return indexed(m); }))
        : D.ensure(['cde'], () => D.require('engines/gltf').meshes(server.bytes, { onProgress: options.onProgress })).then(indexed);
      cache = { key, meshes, stop, asking: 0, state };
      meshes.catch(() => { if (cache && cache.meshes === meshes) cache = null; });
      return shared(cache, options.signal);
    }
    const keyOf = (/** @type {string} */ id, /** @type {any} */ updatedAt, /** @type {string} */ engine, /** @type {any} */ left) => id + '|' + updatedAt + '|' + geometryOf(id) + '|' + engine + (left ? '|' + left.key : '');
    /**
     * What the view draws of a change at once (P-3178): `laid` the candidate drawn last, and `approved` the version of the dataset that such a one became,
     * until the whole file is meshed. Only who asks for them (`quick`) gets them: what measures and checks has the whole file meshed.
     * `sum` is the file's SHA-256, and `state` the dataset's content when it was last found to be that file.
     * @typedef {{id: string, how: string, sum: string|Promise<string>, meshes: any, state?: string}} Quick
     * @type {(Quick & {bytes: any})|null}
     */ let laid = null;
    /** @type {Quick|null} */ let approved = null;
    /**
     * The meshes of a candidate made of the dataset's own and of what the change reached, or of the version it became; null when they are to be made of the whole file.
     * @param {string} id @param {any} options as meshesOf's @returns {Promise<any|null>}
     */
    async function quickly(id, options) {
      try {
        const engine = await ifc.engineKey(); if (!engine.startsWith('ifclite') || geometryOf(id) !== 'engine') return null;
        const how = engine + '|' + (options.left ? options.left.key : ''); const mine = (/** @type {Quick|null} */ x) => (x && x.id === id && x.how === how ? x : null);
        if (!options.bytes) {
          const meta = await datasets.get(id); const state = await datasets.version(id); const some = [mine(approved), mine(laid)].filter(Boolean); laid = null;
          if (!meta || !some.length || cache && cache.key === keyOf(id, meta.updatedAt, engine, options.left) && cache.state === state) { approved = null; return null; }
          let is = some.find((x) => /** @type {Quick} */ (x).state === state) || null; approved = null;
          if (!is) {
            const file = await model.original(id); const sum = file ? await digest.sha256Hex(file.bytes) : null; if (!sum || await datasets.version(id) !== state) return null;
            for (const x of some) if (await /** @type {Quick} */ (x).sum === sum) is = x;
          }
          if (!is) return null;
          approved = { id, how, sum: is.sum, meshes: is.meshes, state }; return is.meshes;
        }
        if (laid && mine(laid) && laid.bytes === options.bytes) return laid.meshes;
        const change = modelJoined.of(options.bytes); if (!change || change.id !== id) return null;
        // What the change was made in is what the meshes before are of: by the file's sum, or the dataset has not altered since they were made.
        const kept = mine(approved); let base = null;
        if (kept && await kept.sum === change.was) base = kept.meshes; else if (cache && cache.state === change.state && cache.key === keyOf(id, change.updatedAt, engine, options.left)) base = await cache.meshes;
        if (!modelJoined.takes(base)) return null;
        const hidden = new Set(options.left ? options.left.ids : []); const only = change.ids.filter((x) => !hidden.has(x)); let few = null;
        if (change.file.length && only.length) {
          few = await indexed(await surfaces.meshed(change.file, id, (/** @type {Uint8Array} */ b) => ifc.meshes(b, { engine: 'ifclite', only, at: base.coordination, signal: options.signal })));
          if (few.surfaces || few.stats.size && !few.cull) return null;
        }
        const meshes = await framed(await modelJoined.joined(base, change.ids, few)); laid = { id, how, bytes: options.bytes, sum: change.sum, meshes }; return meshes;
      } catch (err) { if (err && /** @type {any} */ (err).name === 'AbortError') throw err; D.log('model-draw', 'a change was not drawn by its parts', err); return null; }
    }
    /** Meshes with the box around them and what the camera aims at. @param {any} m */
    async function framed(m) {
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }; const pace = turns.pace();
      for (const s of m.stats.values()) for (let k = 0; k < 3; k++) { if (s.min[k] < box.min[k]) box.min[k] = s.min[k]; if (s.max[k] > box.max[k]) box.max[k] = s.max[k]; }
      if (pace.due()) await pace.rest();
      return Object.assign(m, { box, focus: await turns.through(focusing(m.stats, box)) });
    }
    /** The meshes on their way, for one more who waits; the meshing stops when all who can stop have, and nobody else waits. */
    async function shared(entry, signal) {
      entry.asking++;
      if (!signal) return entry.meshes;
      let over = () => {};
      const stopping = new Promise((_resolve, reject) => {
        over = () => {
          reject(new DOMException('stopped', 'AbortError'));
          if (--entry.asking === 0) { if (cache === entry) cache = null; entry.stop.abort(); }
        };
        if (signal.aborted) over(); else signal.addEventListener('abort', over, { once: true });
      });
      try { return await Promise.race([entry.meshes, stopping]); } finally { signal.removeEventListener('abort', over); }
    }
    /**
     * Which program makes a model's triangles (IB-02): the IFC engine (engines/ifc), or IfcOpenShell in Python for what the engine
     * misses (`failed` in its meshes). Kept for the session only, since Python starts only on the person's own action. One IFC engine
     * by name is the person's choice for a model that the engine set for the app could not draw (P-3280), and holds as long.
     */
    const geometryChoice = new Map();
    /** @param {string} datasetId @returns {'engine'|'ifcopenshell'|'ifclite'|'web-ifc'} */
    function geometryOf(datasetId) { return geometryChoice.get(datasetId) || 'engine'; }
    /** @param {string} datasetId @param {'engine'|'ifcopenshell'|'ifclite'|'web-ifc'} which */
    function setGeometry(datasetId, which) { if (which === 'ifcopenshell' || ifc.ENGINES.includes(which)) geometryChoice.set(datasetId, which); else geometryChoice.delete(datasetId); }
    /** The IFC engine chosen for this model alone, for a call to engines/ifc; undefined for the app's. @param {string|null|undefined} id */
    const chosenOf = (id) => { const which = id ? geometryOf(id) : 'engine'; return ifc.ENGINES.includes(which) ? which : undefined; };
    /** What the engines are called. @param {string} which */
    const nameOf = (which) => (which === 'ifclite' ? 'IFClite' : which === 'ifcopenshell' ? 'IfcOpenShell' : which);
    /** Whether a file has bodies along an alignment, which web-ifc draws wrongly (P-1893). @param {Uint8Array} bytes */
    async function alongCurve(bytes) {
      const PART = 1 << 20; const word = 'IFCSECTIONEDSOLIDHORIZONTAL'; const text = new TextDecoder('latin1'); const pace = turns.pace();
      for (let at = 0; at < bytes.length; at += PART) { if (text.decode(bytes.subarray(at, at + PART + word.length)).includes(word)) return true; if (pace.due()) await pace.rest(); }
      return false;
    }
    /**
     * An engine that could not make the model's triangles, thrown on in the app's words (P-3280): `engine` which one, `full` whether it was the memory, and
     * `other` the engine that may be tried instead, null when that would draw the model wrongly. What the engine said is in the console. A stop, a no to the internet and
     * what the app itself says of Python go on as they are, the last with the way back. @param {any} err @param {string|null|undefined} id @param {Uint8Array} bytes @returns {Promise<never>}
     */
    async function failed(err, id, bytes) {
      if (!err || err.name === 'AbortError' || err.name === 'ConsentError') throw err;
      const which = id ? geometryOf(id) : 'engine'; const python = which === 'ifcopenshell'; const set = await ifc.engine();
      console.warn('[model-draw]', python ? which : chosenOf(id) || set, err); ifc.release();
      const told = sizes.told(err, bytes.byteLength); const full = /** @type {any} */ (told).code === 'model.large'; const own = python && !/Traceback|^\w*(Error|Exception)\b/.test(String(err.message));
      const curve = !python && await alongCurve(bytes).catch(() => true); const engine = python ? which : curve && !chosenOf(id) ? 'ifclite' : chosenOf(id) || set;
      const other = python ? set : curve ? null : ifc.ENGINES.find((/** @type {string} */ x) => x !== engine) || null;
      throw Object.assign(new Error(told !== err ? told.message : own ? String(err.message) : D.t('model.err.draw', { engine: nameOf(engine) })), { cause: err, engine, full, other });
    }
    /**
     * IfcOpenShell's triangles (the wheel's `_ifc_meshes`: the header's length, the header, the vertices in float64 and the indices in
     * uint32, element by element) without the elements a part of the model leaves out (G347). @param {Uint8Array} bin @param {number[]|null} ids
     */
    function leftOut(bin, ids) {
      if (!ids || !ids.length) return bin;
      const gone = new Set(ids); const size = new DataView(bin.buffer, bin.byteOffset, 4).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + size)));
      const pad = (n) => n + ((8 - (n % 8)) % 8);
      let v = pad(4 + size); let k = v + head.elements.reduce((n, x) => n + x[1], 0) * 24;
      /** @type {any[]} */ const elements = []; /** @type {Uint8Array[]} */ const verts = []; /** @type {Uint8Array[]} */ const index = [];
      for (const x of head.elements) {
        const nv = x[1] * 24; const nk = x[2].reduce((/** @type {number} */ n, /** @type {number[]} */ p) => n + p[0], 0) * 4;
        if (!gone.has(x[0])) { elements.push(x); verts.push(bin.subarray(v, v + nv)); index.push(bin.subarray(k, k + nk)); }
        v += nv; k += nk;
      }
      const text = new TextEncoder().encode(JSON.stringify({ elements, failed: head.failed.filter((/** @type {number} */ x) => !gone.has(x)) }));
      const parts = verts.concat(index); let at = pad(4 + text.length);
      const out = new Uint8Array(at + parts.reduce((n, p) => n + p.length, 0));
      new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4);
      for (const p of parts) { out.set(p, at); at += p.length; }
      return out;
    }
    /**
     * IfcOpenShell's triangles (data/python-bridge `runIfcMeshes`) packed in the IFC worker, with the IFC engine's of the elements
     * it could not make (P-1790); `failed` lists what neither could.
     */
    async function openShellMeshes(bytes, options, id) {
      const m = await surfaces.meshed(bytes, id, async (b) => ifc.filled(await ifc.packed(leftOut((await D.ensure(['engines'], () => D.require('data/python-bridge').bridge.runIfcMeshes(D.require('engines/ifc/csg-solids').written(D.require('engines/ifc/ground-voids').without(b))))).bin, options.left ? options.left.ids : null), { onProgress: options.onProgress }), b, { signal: options.signal }));
      ifc.release();
      return indexed(m);
    }
    /** Whether the triangles of a dataset are kept here. @param {string} id */
    const keeps = (id) => !!cache && cache.key.startsWith(id + '|');
    /** @param {string[]} ids */ const dropQuick = (ids) => { if (laid && ids.includes(laid.id)) laid = null; if (approved && ids.includes(approved.id)) approved = null; };
    // They go with the dataset, when it is removed and when it is let go of after it was left: a large model's are hundreds of megabytes.
    datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if ((type === 'deleted' || type === 'trashed') && x && (x.ids || [x.id]).some(keeps)) cache = null; if (type === 'deleted' || type === 'trashed') dropQuick(x && (x.ids || [x.id])); });
    leftOpen.onGone((/** @type {string} */ id) => { if (keeps(id)) cache = null; dropQuick([id]); });
    /** Forget the kept meshes (whatever they are of); a glTF worker runs only once its group has loaded. */
    function clearCache() { cache = null; laid = null; approved = null; ifc.terminate(); if (D.has('engines/gltf')) D.require('engines/gltf').terminate(); }

    /**
     * Details and culling on the graphics card (PLAN AJ): every element's bounding sphere in a float texture, read in the vertex
     * shader by the element's number (the engines' per-vertex `elems`), so that an element smaller on screen than a number of
     * pixels is moved out of view for each picture without any work on the main thread. The drawing and the picking share it.
     */
    const CULL_WIDTH = 1024;
    /** The detail levels: the smallest size in CSS pixels an element is drawn at. */
    const DETAIL = { all: 0, fewer: 2, coarse: 6 };
    /** A model with more triangles than this starts without its smallest parts. */
    const DETAIL_AUTO = 2000000;
    const CULL_DECL = 'attribute float elemIndex;\nuniform highp sampler2D cullSpheres;\nuniform float cullScale;\nuniform float cullPixels;\nuniform float cullPersp;\n';
    const CULL_CODE = '\nif (cullPixels > 0.0) {\n  int ci = int(elemIndex + 0.5);\n  vec4 sph = texelFetch(cullSpheres, ivec2(ci % ' + CULL_WIDTH + ', ci / ' + CULL_WIDTH + '), 0);\n' +
      '  vec4 cv = modelViewMatrix * vec4(sph.xyz, 1.0);\n  float depth = cullPersp > 0.5 ? max(-cv.z, 0.0001) : 1.0;\n' +
      '  if (sph.w * cullScale / depth < cullPixels) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}\n';
    /** The spheres of the elements by their number, or null when the meshes lack the numbers (meshes of other formats). */
    function* cullSpheres(m) {
      if (!m.stats.length || m.stats.some((s) => typeof s[6] !== 'number')) return null;
      if (m.batches.some((b) => !b.points && !(b.elems && b.elems.length * 3 === b.positions.length))) return null;
      yield; let count = 0;
      for (const s of m.stats) count = Math.max(count, s[6] + 1);
      const rows = Math.max(1, Math.ceil(count / CULL_WIDTH));
      const data = new Float32Array(CULL_WIDTH * rows * 4);
      let n = 0; yield;
      // An element in a batch with an origin has its sphere counted from it, as its corners are (P-1892).
      const origins = new Map(); if (m.batches.some((b) => b.origin)) for (let i = 0; i < m.ranges.length; i += 4) { const { origin } = m.batches[m.ranges[i + 1]]; if (origin) origins.set(m.ranges[i], origin); }
      for (const s of m.stats) {
        if ((++n & 1023) === 0) yield;
        const o = s[6] * 4; const from = origins.get(s[0]) || [0, 0, 0]; const [a, b] = [s[3], s[4]].map((p) => p.map((v, k) => v - from[k]));
        if (!(b[0] >= a[0])) continue;
        data[o] = (a[0] + b[0]) / 2; data[o + 1] = (a[1] + b[1]) / 2; data[o + 2] = (a[2] + b[2]) / 2;
        data[o + 3] = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2;
      }
      return { data, width: CULL_WIDTH, height: rows, count };
    }


    /** The meshes with their elements looked up, in turns: a large model or several together have tens of thousands (P-893). @param {any} m @returns {Promise<any>} */
    async function indexed(m) {
      // The worker's answer has already taken time to unpack: the lookup is a turn of its own.
      await turns.next();
      const pace = turns.pace();
      /** @type {Map<number, number[]>} element -> flat [batch, first index, index count] */
      const byElement = new Map();
      const r = m.ranges;
      for (let i = 0; i < r.length; i += 4) {
        if ((i & 4095) === 0 && pace.due()) await pace.rest();
        let list = byElement.get(r[i]);
        if (!list) { list = []; byElement.set(r[i], list); }
        list.push(r[i + 1], r[i + 2], r[i + 3]);
      }
      // s[5]: the take-off measures [plan area, side area, length, height] (engines/ifc, engines/gltf), absent in meshes kept from before.
      const statsById = new Map(); let n = 0;
      for (const s of m.stats) {
        if ((++n & 1023) === 0 && pace.due()) await pace.rest();
        statsById.set(s[0], { area: s[1], volume: s[2], min: s[3], max: s[4], plan: s[5] ? s[5][0] : null, side: s[5] ? s[5][1] : null, length: s[5] ? s[5][2] : null, height: s[5] ? s[5][3] : null });
      }
      if (pace.due()) await pace.rest();
      let triangles = 0; let points = 0;
      for (const b of m.batches) { if (b.points) points += b.index.length; else triangles += b.index.length / 3; }
      const { box, focus } = await framed({ stats: statsById });
      if (pace.due()) await pace.rest();
      const cull = await turns.through(cullSpheres(m));
      return { batches: m.batches, byElement, stats: statsById, elements: m.elements, triangles, points, box, focus, coordination: m.coordination || null, cull, surfaces: m.surfaces || null, failed: m.failed || [], filled: m.filled || 0 };
    }
    /**
     * Federation (B-199, PLAN 17 h): a model's meshes and those of the models linked to it as one set of meshes, so that the linked
     * elements are drawn, picked, marked, coloured and hidden as the model's own. An element of a linked model has the id
     * slot × FEDERATION_SLOT + its STEP id (data/federation), the model's own keep theirs; each linked model is moved where its own
     * coordinates put it in the model's (as setLinks), or, with `geo` (data/federation mapMatrix, Y up), where both models' map
     * placements put it: the link's coordination undone, `geo`, then the host's coordination. The per-vertex pick colours become
     * numbers into `pickIds`, since the ids no longer fit in 24 bits, and the elements' numbers for culling follow on from one model
     * to the next. Yields between batches.
     * @param {any} host meshesOf's meshes of the model
     * @param {Array<{slot: number, meshes: any, geo?: number[]|null, id?: string}>} links meshesOf's meshes of each linked model, by its slot (1 and up); id its dataset
     * @returns {Promise<any>} meshes as meshesOf gives them, with `pickIds` and `slots` (the slots drawn)
     */
    async function federate(host, links) {
      const SLOT = FEDERATION_SLOT;
      const pace = turns.pace();
      const hostCoord = host.coordination && host.coordination.length === 16 ? host.coordination : null;
      const parts = [{ slot: 0, meshes: host, place: null }].concat((links || []).filter((l) => l && l.meshes && Array.isArray(l.meshes.batches) && l.slot > 0).map((l) => {
        const own = l.meshes.coordination && l.meshes.coordination.length === 16 ? invert4(l.meshes.coordination) : null;
        const geo = Array.isArray(l.geo) && l.geo.length === 16 ? l.geo : IDENTITY4;
        return { slot: l.slot, meshes: l.meshes, place: mul4(hostCoord || IDENTITY4, mul4(geo, own || IDENTITY4)) };
      }));
      const batches = []; const ranges = []; const stats = [];
      /** @type {number[]} */ const pickIds = [0]; const pickOf = new Map();
      /** @type {Map<number, number>} */ const elemOf = new Map();
      let elemBase = 0; let elements = 0; let cullable = true;
      for (const part of parts) {
        const m = part.meshes; const P = part.place; const off = part.slot * SLOT;
        const fid = (id) => (part.slot ? off + id : id);
        const batchBase = batches.length;
        let elemTop = 0;
        for (const b of m.batches) {
          const n = b.positions.length / 3;
          // Linked far away: in double precision, with an origin of its own (as engines/ifc gives what stands far off, P-1892): where the
          // batch's own, or the linked view's, comes to lie, the same for all the parts of an element.
          const [ox, oy, oz] = b.origin || [0, 0, 0]; const moved = P && !b.points ? [0, 1, 2].map((k) => P[k] * ox + P[4 + k] * oy + P[8 + k] * oz + P[12 + k]) : null;
          const origin = moved && moved.some((v) => Math.abs(v) > FAR) ? moved.map((v) => Math.round(v)) : null;
          const positions = P ? new (origin ? Float64Array : Float32Array)(n * 3) : b.positions;
          const normals = P && b.normals ? new Float32Array(b.normals.length) : b.normals;
          const ids = new Uint8Array(n * 3);
          const elems = b.elems ? new Float32Array(n) : null;
          if (!b.points && !(b.elems && b.elems.length === n)) cullable = false;
          let lastId = NaN; let k = /** @type {any} */ (0);
          for (let v = 0, o = 0; v < n; v++, o += 3) {
            // A batch may have millions of corners: read in turns.
            if (v && (v & 16383) === 0 && pace.due()) await pace.rest();
            if (P) {
              const x = b.positions[o]; const y = b.positions[o + 1]; const z = b.positions[o + 2];
              positions[o] = P[0] * x + P[4] * y + P[8] * z + P[12]; positions[o + 1] = P[1] * x + P[5] * y + P[9] * z + P[13]; positions[o + 2] = P[2] * x + P[6] * y + P[10] * z + P[14];
              if (normals) { const a = b.normals[o]; const c = b.normals[o + 1]; const d = b.normals[o + 2]; normals[o] = P[0] * a + P[4] * c + P[8] * d; normals[o + 1] = P[1] * a + P[5] * c + P[9] * d; normals[o + 2] = P[2] * a + P[6] * c + P[10] * d; }
            }
            const id = fid((b.ids[o] << 16) | (b.ids[o + 1] << 8) | b.ids[o + 2]);
            // The vertices of an element follow each other: its number is looked up once.
            if (id !== lastId) { k = pickOf.get(id); if (k === undefined) { k = pickIds.length; pickIds.push(id); pickOf.set(id, k); } lastId = id; }
            ids[o] = (k >>> 16) & 255; ids[o + 1] = (k >>> 8) & 255; ids[o + 2] = k & 255;
            if (elems) {
              const e = b.elems[v];
              if (e + 1 > elemTop) elemTop = e + 1;
              elems[v] = elemBase + e;
              if (!elemOf.has(id)) elemOf.set(id, elemBase + e);
            }
          }
          batches.push(Object.assign({}, b, { positions, normals, ids, elems: elems || b.elems }, P ? { origin } : {}, b.splats && P ? { splatPlace: P } : {}));
          if (pace.due()) await pace.rest();
        }
        let n = 0;
        for (const [id, list] of m.byElement) { if (!(++n & 1023) && pace.due()) await pace.rest(); for (let i = 0; i < list.length; i += 3) ranges.push(fid(id), batchBase + list[i], list[i + 1], list[i + 2]); }
        for (const [id, st] of m.stats) {
          if (!(++n & 1023) && pace.due()) await pace.rest();
          const box = P ? boxMoved(P, st.min, st.max) : { min: st.min, max: st.max };
          stats.push([fid(id), st.area, st.volume, box.min, box.max, st.plan === null && st.side === null && st.length === null && st.height === null ? undefined : [st.plan, st.side, st.length, st.height], undefined]);
        }
        elemBase += elemTop;
        elements += m.elements || m.byElement.size;
      }
      // Every element gets a number for culling: its own from the vertices, or a new one past them.
      let next = elemBase;
      if (pace.due()) await pace.rest();
      for (let i = 0; i < stats.length; i++) { const row = stats[i]; if ((i & 4095) === 4095 && pace.due()) await pace.rest(); row[6] = elemOf.has(row[0]) ? elemOf.get(row[0]) : next++; }
      if (pickIds.length > 0xffffff) throw new Error(D.t('model.federation.toomany'));
      const merged = await indexed({ batches, ranges, stats, elements, coordination: host.coordination || null });
      if (!cullable) merged.cull = null;
      return Object.assign(merged, { pickIds, slots: parts.map((x) => x.slot), files: (links || []).filter((l) => l && l.id).map((l) => ({ slot: l.slot, id: l.id })), failed: host.failed, filled: host.filled, surfaces: host.surfaces });
    }
    /** How far a sheet without a thickness is lifted from what it lies on, by its slope: little, or its edge shows over what is above it (P-2486). */
    const SHEET_SLOPE = -0.1;
    /** Metres from the view's origin beyond which single precision is coarser than a millimetre. */
    const FAR = 10000;
    /** The id that separates the models of a federation (data/federation SLOT). */
    const FEDERATION_SLOT = 100000000;
    const IDENTITY4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    /** The product of two column-major 4×4 matrices. @param {number[]} a @param {number[]} b */
    function mul4(a, b) {
      const out = new Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return out;
    }
    /** A box's eight corners moved by a matrix, and the box around them. */
    function boxMoved(P, min, max) {
      const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const x = i & 1 ? max[0] : min[0]; const y = i & 2 ? max[1] : min[1]; const z = i & 4 ? max[2] : min[2];
        const q = [P[0] * x + P[4] * y + P[8] * z + P[12], P[1] * x + P[5] * y + P[9] * z + P[13], P[2] * x + P[6] * y + P[10] * z + P[14]];
        for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
      }
      return { min: lo, max: hi };
    }
    /** What the camera aims at: the elements without the odd one far away (a site marker can be hundreds of metres off). */
    /** The inverse of a column-major 4×4 matrix, or null when it has none. @param {number[]} m @returns {number[]|null} */
    function invert4(m) {
      const inv = new Array(16);
      inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
      inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
      inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
      inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
      inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
      inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
      inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
      inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
      inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
      inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
      inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
      inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
      inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
      inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
      inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
      inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
      const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
      if (!det) return null;
      return inv.map((v) => v / det);
    }
    /**
     * A point of the 3D view in the model's own coordinates. The engine moved the model near the origin with its coordination matrix
     * (column-major 4×4) and gives Y up, while IFC and BCF have Z up: the matrix is undone, then (x, y, z) becomes (x, -z, y).
     * @param {number[]|null} m the coordination matrix @param {number[]} p @returns {number[]}
     */
    function toIfc(m, p) { return undone(m && m.length === 16 ? invert4(m) : null, p); }
    /** toIfc with the matrix inverted already, for many points (P-893). @param {number[]|null} inv @param {number[]} p */
    function undone(inv, p) {
      let w = p;
      if (inv) w = [inv[0] * p[0] + inv[4] * p[1] + inv[8] * p[2] + inv[12], inv[1] * p[0] + inv[5] * p[1] + inv[9] * p[2] + inv[13], inv[2] * p[0] + inv[6] * p[1] + inv[10] * p[2] + inv[14]];
      return [w[0], -w[2], w[1]];
    }
    /**
     * The box of some elements of a model's meshes (or of the model without odd ones) in the model's own coordinates.
     * @param {any} meshes @param {number[]|null} [ids] @param {number} [turn] measured along axes turned by so many degrees (turnedTo)
     * @returns {{min: number[], max: number[]}}
     */
    function boundsOf(meshes, ids, turn = 0) {
      if (turn) return turnedBounds(meshes, ids, turn);
      const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      const boxes = ids && ids.length ? ids.map((id) => meshes.stats.get(id)).filter(Boolean) : [meshes.focus];
      const m = meshes.coordination; const inv = m && m.length === 16 ? invert4(m) : null;
      for (const b of boxes) {
        for (let i = 0; i < 8; i++) {
          const p = undone(inv, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
          for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
        }
      }
      return Number.isFinite(min[0]) ? { min, max } : { min: [-1, -1, -1], max: [1, 1, 1] };
    }
    /**
     * boundsOf along turned axes, by the elements' own points, for a box of a box stands out from a house at an angle. An element whose
     * box already lies within is not read. The three axes are read as sums of x, y and z, without an array per point: a large model has
     * a million of them (P-1674). @param {any} meshes @param {number[]|null|undefined} ids @param {number} turn
     */
    function turnedBounds(meshes, ids, turn) {
      const f = meshes.focus; const m = meshes.coordination; const inv = (m && m.length === 16 ? invert4(m) : null) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const a = turn * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a);
      // undone and turnedTo in one: each axis as what x, y, z and the move give to it.
      const [ax, ay, az, at] = [0, 4, 8, 12].map((k) => c * inv[k] - s * inv[k + 2]); const [bx, by, bz, bt] = [0, 4, 8, 12].map((k) => -c * inv[k + 2] - s * inv[k]); const [cx, cy, cz, ct] = [1, 5, 9, 13].map((k) => inv[k]);
      let a0 = Infinity; let a1 = -Infinity; let b0 = Infinity; let b1 = -Infinity; let c0 = Infinity; let c1 = -Infinity;
      const own = ids && ids.length ? ids : [...meshes.stats.keys()].filter((id) => { const b = meshes.stats.get(id); return [0, 1, 2].every((k) => b.min[k] >= f.min[k] - 1e-6 && b.max[k] <= f.max[k] + 1e-6); });
      // How far each element's box reaches at most: its middle and half its size along each axis.
      const reach = new Float64Array(own.length * 6); const far = [0, 1, 2, 3, 4, 5].map(() => -1);
      for (let i = 0; i < own.length; i++) {
        const box = meshes.stats.get(own[i]); const r = i * 6; if (!box) { reach.fill(NaN, r, r + 6); continue; }
        const x = (box.min[0] + box.max[0]) / 2; const y = (box.min[1] + box.max[1]) / 2; const z = (box.min[2] + box.max[2]) / 2; const hx = box.max[0] - x; const hy = box.max[1] - y; const hz = box.max[2] - z;
        const p = ax * x + ay * y + az * z + at; const q = bx * x + by * y + bz * z + bt; const u = cx * x + cy * y + cz * z + ct;
        const dp = Math.abs(ax) * hx + Math.abs(ay) * hy + Math.abs(az) * hz; const dq = Math.abs(bx) * hx + Math.abs(by) * hy + Math.abs(bz) * hz; const du = Math.abs(cx) * hx + Math.abs(cy) * hy + Math.abs(cz) * hz;
        reach[r] = p + dp; reach[r + 1] = q + dq; reach[r + 2] = u + du; reach[r + 3] = dp - p; reach[r + 4] = dq - q; reach[r + 5] = du - u;
        for (let k = 0; k < 6; k++) if (far[k] < 0 || reach[r + k] > reach[far[k] * 6 + k]) far[k] = i;
      }
      const take = (/** @type {number} */ i) => {
        const r = i * 6; if (Number.isNaN(reach[r]) || (reach[r] <= a1 && reach[r + 1] <= b1 && reach[r + 2] <= c1 && -reach[r + 3] >= a0 && -reach[r + 4] >= b0 && -reach[r + 5] >= c0)) return;
        const list = meshes.byElement.get(own[i]) || [];
        for (let n = 0; n + 2 < list.length; n += 3) {
          const { positions: pos, index } = meshes.batches[list[n]]; const end = list[n + 1] + list[n + 2];
          for (let k = list[n + 1]; k < end; k++) {
            const v = index[k] * 3; const x = pos[v]; const y = pos[v + 1]; const z = pos[v + 2];
            const p = ax * x + ay * y + az * z + at; const q = bx * x + by * y + bz * z + bt; const u = cx * x + cy * y + cz * z + ct;
            if (p < a0) a0 = p; if (p > a1) a1 = p; if (q < b0) b0 = q; if (q > b1) b1 = q; if (u < c0) c0 = u; if (u > c1) c1 = u;
          }
        }
      };
      // Those that reach furthest go first, so that the rest lie within.
      for (const i of far) if (i >= 0) take(i);
      for (let i = 0; i < own.length; i++) take(i);
      return Number.isFinite(a0) ? { min: [a0, b0, c0], max: [a1, b1, c1] } : { min: [-1, -1, -1], max: [1, 1, 1] };
    }
    /** toIfc for many points: what turns a point of the 3D view into the model's own coordinates. @param {number[]|null} m the coordination matrix @returns {(x: number, y: number, z: number) => number[]} */
    function toModel(m) { const inv = m && m.length === 16 ? invert4(m) : null; return (x, y, z) => undone(inv, [x, y, z]); }
    /**
     * The inverse of toIfc: a point in the model's own coordinates (Z up) as a point of the 3D view.
     * @param {number[]|null} m the coordination matrix @param {number[]} p @returns {number[]}
     */
    function fromIfc(m, p) {
      const w = [p[0], p[2], -p[1]];
      if (!(m && m.length === 16)) return w;
      return [m[0] * w[0] + m[4] * w[1] + m[8] * w[2] + m[12], m[1] * w[0] + m[5] * w[1] + m[9] * w[2] + m[13], m[2] * w[0] + m[6] * w[1] + m[10] * w[2] + m[14]];
    }
    /** A direction in the model's own coordinates as a direction of the 3D view (the matrix without its move). */
    function fromIfcDir(m, d) {
      const w = [d[0], d[2], -d[1]];
      if (!(m && m.length === 16)) return w;
      return [m[0] * w[0] + m[4] * w[1] + m[8] * w[2], m[1] * w[0] + m[5] * w[1] + m[9] * w[2], m[2] * w[0] + m[6] * w[1] + m[10] * w[2]];
    }
    /**
     * The standard views as directions from what is shown to the camera, in the model's own axes (X east, Y north, Z up); the top
     * and bottom views lean a hair to the south so that north stays up on the screen. The keys 1–7 follow this order.
     */
    const VIEWS = { top: [0, -0.001, 1], front: [0, -1, 0], right: [1, 0, 0], back: [0, 1, 0], left: [-1, 0, 0], bottom: [0, -0.001, -1], iso: [0.6, -0.62, 0.5] };
    const VIEW_ORDER = ['top', 'front', 'right', 'back', 'left', 'bottom', 'iso'];
    /** A point, or a direction, in axes turned by so many degrees counter-clockwise about Z; by the negative angle it is back in the model's. @param {number[]} p @param {number} turn */
    function turnedTo(p, turn) {
      if (!turn) return p.slice();
      const a = turn * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a);
      return [c * p[0] + s * p[1], c * p[1] - s * p[0], p[2]];
    }
    /**
     * A section box in the model's own coordinates as six BCF clipping planes: a location on the plane and a direction that points
     * to the side cut away (BCF-XML: "the Direction vector points in the invisible direction"). A box with `turn` (P-1461) stands along
     * axes turned by so many degrees about Z, and its min and max are measured along them (turnedTo).
     * @param {{min: number[], max: number[], turn?: number}} box @returns {Array<{location: number[], direction: number[]}>}
     */
    function boxPlanes(box) {
      const centre = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2); const back = -(box.turn || 0);
      const out = [];
      for (let k = 0; k < 3; k++) {
        const at = (v) => turnedTo(centre.map((c, i) => (i === k ? v : c)), back);
        const axis = (s) => turnedTo([0, 1, 2].map((i) => (i === k ? s : 0)), back);
        out.push({ location: at(box.min[k]), direction: axis(-1) }, { location: at(box.max[k]), direction: axis(1) });
      }
      return out;
    }
    /**
     * The box of clipping planes that all stand across an axis of the model, or null for planes at other angles; an axis without a
     * plane takes the bounds given. Four upright planes square to each other at another angle, with or without a level top and bottom,
     * are a turned box: `turn` in degrees within (-45, 45].
     * @param {Array<{location: number[], direction: number[]}>} planes @param {{min: number[], max: number[]}} bounds
     * @returns {{min: number[], max: number[], turn?: number}|null}
     */
    function boxOfPlanes(planes, bounds) {
      const box = { min: bounds.min.slice(), max: bounds.max.slice() };
      for (const c of planes || []) {
        const d = c.direction; const len = Math.hypot(d[0], d[1], d[2]) || 1;
        const k = [0, 1, 2].find((i) => Math.abs(Math.abs(d[i] / len) - 1) < 1e-6);
        if (k === undefined) return turnedBox(planes, bounds);
        if (d[k] < 0) box.min[k] = c.location[k]; else box.max[k] = c.location[k];
      }
      return box;
    }
    /** The turned box of planes (boxOfPlanes), or null. @param {Array<{location: number[], direction: number[]}>} planes @param {{min: number[], max: number[]}} bounds */
    function turnedBox(planes, bounds) {
      const first = planes.find((c) => Math.abs(c.direction[2]) < 1e-6 && Math.min(Math.abs(c.direction[0]), Math.abs(c.direction[1])) > 1e-6); if (!first) return null;
      let turn = Math.atan2(first.direction[1], first.direction[0]) * 180 / Math.PI;
      while (turn > 45 + 1e-6) turn -= 90; while (turn <= -45 + 1e-6) turn += 90;
      turn = Math.round(turn * 1e6) / 1e6; // the same angle back from the planes made of it
      const box = { min: [NaN, NaN, bounds.min[2]], max: [NaN, NaN, bounds.max[2]], turn };
      for (const c of planes) {
        const d = turnedTo(c.direction, turn); const len = Math.hypot(d[0], d[1], d[2]) || 1; const at = turnedTo(c.location, turn);
        const k = [0, 1, 2].find((i) => Math.abs(Math.abs(d[i] / len) - 1) < 1e-6);
        if (k === undefined) return null;
        if (d[k] < 0) box.min[k] = at[k]; else box.max[k] = at[k];
      }
      return box.min.concat(box.max).every(Number.isFinite) ? box : null;
    }
    /**
     * The one element that stands by itself, further from all the others than they together are large (a cube at sea level to place
     * the file by), or null. @param {any[]} list boxes ({min, max})
     */
    function* loneOf(list) {
      if (list.length < 5) return null;
      const ends = new Set();
      for (let k = 0; k < 3; k++) { let lo = list[0]; let hi = list[0]; for (let i = 0; i < list.length; i++) { const s = list[i]; if ((i & 8191) === 8191) yield; if (s.min[k] < lo.min[k]) lo = s; if (s.max[k] > hi.max[k]) hi = s; } ends.add(lo); ends.add(hi); yield; }
      for (const one of ends) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        for (const s of list) if (s !== one) for (let k = 0; k < 3; k++) { if (s.min[k] < min[k]) min[k] = s.min[k]; if (s.max[k] > max[k]) max[k] = s.max[k]; }
        yield;
        const gap = Math.hypot(...[0, 1, 2].map((k) => Math.max(min[k] - one.max[k], one.min[k] - max[k], 0)));
        if (gap > Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])) return one;
      }
      return null;
    }
    /** The box a view shows first: the model's without the elements far from the rest. @param {Map<number, any>} stats @param {any} whole the box of all */
    const focusBox = (stats, whole) => turns.whole(focusing(stats, whole));
    /** The same in steps (platform/turns). @param {Map<number, any>} stats @param {any} whole @returns {Generator<void, any>} */
    function* focusing(stats, whole) {
      const all = []; let n = 0; for (const s of stats.values()) { if ((++n & 4095) === 0) yield; if (Number.isFinite(s.min[0])) all.push(s); }
      const lone = yield* loneOf(all);
      yield;
      const list = lone ? all.filter((s) => s !== lone) : all;
      if (list.length < 20) return lone ? { min: [0, 1, 2].map((k) => Math.min(...list.map((s) => s.min[k]))), max: [0, 1, 2].map((k) => Math.max(...list.map((s) => s.max[k]))) } : whole;
      /** @type {Float64Array[]} */ const centres = []; for (const k of [0, 1, 2]) {
        const c = new Float64Array(list.length); for (let i = 0; i < c.length; i++) { if ((i & 4095) === 4095) yield; c[i] = (list[i].min[k] + list[i].max[k]) / 2; }
        yield; centres.push(c.sort()); yield;
      }
      const bounds = centres.map((c) => {
        const lo = c[Math.floor(c.length * 0.02)]; const hi = c[Math.ceil(c.length * 0.98) - 1];
        const margin = Math.max((hi - lo) * 0.25, 1);
        return [lo - margin, hi + margin];
      });
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const s of list) {
        if ((++n & 4095) === 0) yield;
        let inside = true;
        for (let k = 0; k < 3; k++) { const c = (s.min[k] + s.max[k]) / 2; if (c < bounds[k][0] || c > bounds[k][1]) inside = false; }
        if (!inside) continue;
        for (let k = 0; k < 3; k++) { if (s.min[k] < box.min[k]) box.min[k] = s.min[k]; if (s.max[k] > box.max[k]) box.max[k] = s.max[k]; }
      }
      return Number.isFinite(box.min[0]) ? box : whole;
    }

    /** The index ranges of some elements in one batch, as a new index array. */
    function indexFor(meshes, batchNo, ids) {
      const source = meshes.batches[batchNo].index;
      let size = 0;
      const picks = [];
      for (const id of ids) {
        const list = meshes.byElement.get(id);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 3) if (list[i] === batchNo) { picks.push(list[i + 1], list[i + 2]); size += list[i + 2]; }
      }
      const out = new Uint32Array(size);
      let at = 0;
      for (let i = 0; i < picks.length; i += 2) { out.set(source.subarray(picks[i], picks[i] + picks[i + 1]), at); at += picks[i + 1]; }
      return out;
    }

    /** The index ranges of some elements in every batch, the elements read once (a filter over tens of thousands). @returns {Uint32Array[]} */
    function indexesFor(meshes, ids) {
      const picks = meshes.batches.map(() => []); const sizes = meshes.batches.map(() => 0);
      for (const id of ids) {
        const list = meshes.byElement.get(id);
        for (let i = 0; list && i < list.length; i += 3) { picks[list[i]].push(list[i + 1], list[i + 2]); sizes[list[i]] += list[i + 2]; }
      }
      return meshes.batches.map((b, no) => {
        const out = new Uint32Array(sizes[no]);
        for (let i = 0, at = 0, p = picks[no]; i < p.length; at += p[i + 1], i += 2) out.set(b.index.subarray(p[i], p[i] + p[i + 1]), at);
        return out;
      });
    }

    /**
     * Draws a model into a container.
     * @param {HTMLElement} container
     * @param {{datasetId: string, visible?: number[]|null, selected?: number[], view?: any, colors?: Array<{color: string, ids: number[]}>|null, bytes?: Uint8Array|ArrayBuffer|null}} def
     * @param {{onSelect?: (id: number|null) => void, onProgress?: (elements: number) => void, navigation?: boolean, label?: string,
     *   signal?: AbortSignal, onTogether?: () => void, onProjection?: (kind: string) => void, onSection?: (planes: any[]) => void, pixelRatio?: number}} [options] `navigation` adds the keys and the double click of an interactive view;
     *   `pixelRatio` draws at that many pixels per CSS pixel instead of the screen's (1 for pictures of a set size)
     * @returns {Promise<any>} handle: info, select(ids, {fit}), setVisible(ids), fit(ids, dir), standardView(name),
     *   setProjection(kind), projection(), pivotAt(x, y), setViewpoint(vp), onView(fn), view(), png(scale), resize(), destroy(), and
     *   `adapter`, the callbacks of dm-view-bar (pan, dolly, fit to all, turn about the vertical)
     */
    async function render(container, def, options = {}) {
      const THREE = await ensureThree();
      const read = (await def.meshes) || await meshesOf(def.datasetId, { onProgress: options.onProgress, bytes: def.bytes || null, quick: !!def.quick, gltf: def.gltf || null, signal: options.signal, left: def.left || null });
      // Reading the meshes ends in a turn of its own (P-1906).
      await turns.next();
      // The view's own shallow copy: the storeys drawn apart (setApart) have other positions than the meshes read, which others share.
      const meshes = Object.assign({}, read, { batches: read.batches.map((b) => Object.assign({}, b)) });
      // The drawing before of the same model hands over what the graphics card has of it (viz/model-handed).
      const handed = options.from ? options.from.take(!!options.preserve) : null; let renderer = handed && handed.renderer;
      if (!renderer) try {
        renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: !!options.preserve });
      } catch (_err) { throw new Error(D.t('model.err.webgl')); }
      const tk = theme.tokens();
      const width = () => Math.max(1, container.clientWidth || options.width || 800);
      const height = () => Math.max(1, container.clientHeight || options.height || 500);
      renderer.setPixelRatio(options.pixelRatio || Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.localClippingEnabled = true;
      renderer.setSize(width(), height());
      const canvas = renderer.domElement;
      canvas.classList.add('dm-model-canvas');
      // A federation's linked files drawn as part of the model (federate).
      if (meshes.slots && meshes.slots.length > 1) canvas.setAttribute('data-model-links', String(meshes.slots.length - 1));
      container.appendChild(canvas);
      await turns.next();

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(tk.background);
      const sky = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2);
      scene.add(sky);
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(1, 2, 1.5);
      scene.add(sun);
      const persp = new THREE.PerspectiveCamera(45, width() / height(), 0.1, 1000);
      /** The orthographic camera, made the first time it is chosen. @type {any} */ let ortho = null;
      /** The camera in use: one of the two. @type {any} */ let camera = persp;
      const controls = new controlsLib.OrbitControls(camera, canvas);
      controls.enableDamping = false;
      controls.zoomToCursor = true;

      const pickScene = new THREE.Scene();
      pickScene.background = new THREE.Color(0, 0, 0);
      // Picking cuts where the drawing cuts, so that a section never gives an element that is not shown.
      const pickMaterial = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        clipping: true,
        vertexShader: 'attribute vec3 pickColor; varying vec3 vPick;\n#include <clipping_planes_pars_vertex>\nvoid main() { vPick = pickColor;\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\n}',
        fragmentShader: 'varying vec3 vPick;\n#include <clipping_planes_pars_fragment>\nvoid main() {\n#include <clipping_planes_fragment>\ngl_FragColor = vec4(vPick, 1.0); }',
      });
      // Points (a point cloud's batch, engines/gltf) are drawn a few pixels wide whatever the distance, and picked the same way.
      const ratio = () => renderer.getPixelRatio();
      const pickPointMaterial = new THREE.ShaderMaterial({
        clipping: true,
        uniforms: { size: { value: (POINT_SIZE + 2) * ratio() } },
        vertexShader: 'uniform float size; attribute vec3 pickColor; varying vec3 vPick;\n#include <clipping_planes_pars_vertex>\nvoid main() { vPick = pickColor;\n#include <begin_vertex>\n#include <project_vertex>\ngl_PointSize = size;\n#include <clipping_planes_vertex>\n}',
        fragmentShader: pickMaterial.fragmentShader,
      });
      // Culling on the graphics card (PLAN AJ): the uniforms the drawing and the picking share.
      const cullU = meshes.cull ? {
        cullSpheres: { value: Object.assign(new THREE.DataTexture(meshes.cull.data, meshes.cull.width, meshes.cull.height, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true }) },
        cullScale: { value: 1 }, cullPixels: { value: 0 }, cullPersp: { value: 1 },
      } : null;
      const culled = (vertexShader) => CULL_DECL + vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + CULL_CODE);
      const pickCullMaterial = cullU ? new THREE.ShaderMaterial({ side: THREE.DoubleSide, clipping: true, uniforms: cullU, vertexShader: culled(pickMaterial.vertexShader), fragmentShader: pickMaterial.fragmentShader }) : null;
      let detail = !cullU ? 'all' : meshes.triangles > DETAIL_AUTO ? 'fewer' : 'all';
      if (cullU) canvas.setAttribute('data-model-detail', detail);
      /** The cull uniforms for the camera in use: pixels per metre at one metre's depth (perspective) or on the screen (orthographic). */
      function updateCull() {
        if (!cullU) return;
        const px = canvas.clientHeight || height();
        if (camera.isOrthographicCamera) { cullU.cullScale.value = px * camera.zoom / Math.max(1e-6, camera.top - camera.bottom); cullU.cullPersp.value = 0; }
        else { cullU.cullScale.value = px / (2 * Math.tan((camera.fov * Math.PI) / 360)); cullU.cullPersp.value = 1; }
        cullU.cullPixels.value = typeof detail === 'number' ? detail : DETAIL[detail] || 0;
      }
      // Textures (P-524, engines/gltf; an IFC file's own, data/model-surfaces): a picture is decoded once by the browser, and the surface shows its plain colour until then
      // (also when it cannot be decoded). WRAPS are glTF's numbers for how a picture goes on past its edge.
      const WRAPS = { 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping };
      /** @type {Map<any, Promise<any>>} */ const pictures = new Map(); /** @type {any[]} */ const maps = []; /** @type {Promise<void>[]} */ const painting = []; let textured = 0;
      const decoded = (picture) => {
        if (!pictures.has(picture)) {
          pictures.set(picture, (async () => {
            const image = await createImageBitmap(picture.type === 'rgba' ? new ImageData(new Uint8ClampedArray(picture.bytes), picture.width, picture.height) : new Blob([picture.bytes], { type: picture.type }));
            const most = Math.min(4096, renderer.capabilities.maxTextureSize); const size = Math.max(image.width, image.height);
            if (size <= most) return image;
            const small = await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(image.width * most / size)), resizeHeight: Math.max(1, Math.round(image.height * most / size)), resizeQuality: 'high' });
            image.close();
            return small;
          })());
        }
        return pictures.get(picture);
      };
      async function paintTexture(material, texture) {
        try {
          const image = await decoded(texture.picture);
          if (destroyed) return;
          const map = new THREE.Texture(image);
          // glTF's V runs down from the picture's top, as the rows of the picture: nothing is turned.
          map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
          map.wrapS = WRAPS[texture.wrapS] || THREE.RepeatWrapping; map.wrapT = WRAPS[texture.wrapT] || THREE.RepeatWrapping;
          map.needsUpdate = true; maps.push(map);
          material.map = map; material.alphaTest = texture.cutoff || 0;
          // The picture instead of the surface's colour, not over it, as IFC has it.
          if (texture.alone) { material.color.setRGB(1, 1, 1); if (!texture.blend) { material.transparent = false; material.opacity = 1; material.depthWrite = true; } }
          if (texture.blend) { material.transparent = true; material.depthWrite = false; }
          material.needsUpdate = true;
          canvas.setAttribute('data-model-textures', String(++textured));
          schedule();
        } catch (err) { console.warn('model-draw: a texture could not be read', err); }
      }
      /** @type {any[]} */ const splats = [];
      // Each batch's sphere from its elements' boxes: three.js else reads every corner of it, in one go (P-893).
      const reach = meshes.batches.map(() => new THREE.Box3());
      // A batch of surfaces without thickness, as markings on a road, is drawn in front of what it lies on (core 1.110.0).
      const sheet = meshes.batches.map(() => true);
      const pace = turns.pace(); let seen = 0;
      for (const [id, list] of meshes.byElement) {
        if (!(++seen & 1023) && pace.due()) await pace.rest();
        const at = meshes.stats.get(id); const thin = !!at && at.volume <= at.area * 1e-4; if (!thin) for (let i = 0; i < list.length; i += 3) sheet[list[i]] = false;
        if (!at || !(at.max[0] >= at.min[0])) continue;
        for (let i = 0; i < list.length; i += 3) { const { min, max } = reach[list[i]]; for (let k = 0; k < 3; k++) { const c = 'xyz'[k]; if (at.min[k] < min[c]) min[c] = at.min[k]; if (at.max[k] > max[c]) max[c] = at.max[k]; } }
      }
      /** A drawn thing set at its batch's origin, from which its corners are counted (P-1892). */
      const placed = (thing, origin) => { if (origin) thing.position.fromArray(origin); return thing; };
      /** @type {Float32Array[]} */ const corners = []; const before = meshes.batches.map((b) => (handed ? handed.find(b) : null)); for (const [no, b] of meshes.batches.entries()) corners.push(before[no] ? before[no].corners : await modelExplode.nearInTurns(b.positions, b.origin, pace));
      const parts = meshes.batches.map((b, no) => {
        const geometry = new THREE.BufferGeometry(); const old = before[no] && before[no].geometry;
        if (old) {
          for (const name of ['position', 'normal', 'pickColor'].concat(cullU ? ['elemIndex'] : [])) if (old.getAttribute(name)) geometry.setAttribute(name, old.getAttribute(name));
          if (old.index && old.index.array === b.index) geometry.setIndex(old.index);
          handed.keep(Object.values(geometry.attributes).concat(geometry.index || []));
        }
        if (!geometry.getAttribute('position')) geometry.setAttribute('position', new THREE.BufferAttribute(corners[no], 3));
        if (cullU && !b.points && !geometry.getAttribute('elemIndex')) geometry.setAttribute('elemIndex', new THREE.BufferAttribute(b.elems, 1));
        if (!b.points) { if (!geometry.getAttribute('normal')) geometry.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3)); }
        else geometry.setAttribute('color', new THREE.BufferAttribute(b.colors, 3, true));
        if (!geometry.getAttribute('pickColor')) geometry.setAttribute('pickColor', new THREE.BufferAttribute(b.ids, 3, true));
        if (!geometry.index) geometry.setIndex(new THREE.BufferAttribute(b.index, 1));
        if (b.points) {
          const material = new THREE.PointsMaterial({ vertexColors: true, size: POINT_SIZE, sizeAttenuation: false });
          const mesh = new THREE.Points(geometry, material);
          scene.add(mesh);
          pickScene.add(new THREE.Points(geometry, pickPointMaterial));
          // Gaussian splats (P-436, viz/model-splats) are drawn in the points' place; the points stay for picking and colouring.
          const soft = b.splats ? modelSplats.create({ THREE, renderer, batch: b, shown: () => geometry.index.count > 0, redraw: () => schedule() }) : null;
          if (soft) { material.visible = false; scene.add(soft.mesh); splats.push(soft); canvas.setAttribute('data-model-splats', String(soft.count)); }
          return { geometry, material, mesh, points: true };
        }
        const color = new THREE.Color().setRGB(b.color[0], b.color[1], b.color[2], THREE.SRGBColorSpace);
        const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: b.color[3] < 0.99, opacity: b.color[3], depthWrite: b.color[3] >= 0.99, polygonOffset: sheet[no], polygonOffsetFactor: SHEET_SLOPE, polygonOffsetUnits: -4 });
        if (cullU) {
          material.onBeforeCompile = (shader) => { Object.assign(shader.uniforms, cullU); shader.vertexShader = culled(shader.vertexShader); };
          material.customProgramCacheKey = () => 'dataspatium-cull';
        }
        // A see-through one keeps three.js' own: they are drawn in the order of their centres.
        if (!reach[no].isEmpty() && b.color[3] >= 0.99 && !(b.texture && b.texture.blend)) { geometry.boundingSphere = reach[no].getBoundingSphere(new THREE.Sphere()); if (b.origin) geometry.boundingSphere.center.sub(new THREE.Vector3(...b.origin)); }
        if (b.uv && b.texture) { geometry.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2)); painting.push(paintTexture(material, b.texture)); }
        const mesh = placed(new THREE.Mesh(geometry, material), b.origin);
        scene.add(mesh);
        pickScene.add(placed(new THREE.Mesh(geometry, pickCullMaterial || pickMaterial), b.origin));
        return { geometry, material, mesh, points: false };
      });
      // The choice lies above the colours of a preview or Färga efter, so that what is chosen always shows (P-43). Both draw the very triangles
      // of the model again, so a few steps of the depth are enough: an offset by the slope lifts a wall's side over its own top where it is
      // seen edge-on, as hairlines from straight above (P-2486).
      const highlightMaterial = new THREE.MeshLambertMaterial({ color: new THREE.Color(tk.accent), emissive: new THREE.Color(tk.accent), emissiveIntensity: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 });
      const highlightPoints = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: POINT_SIZE + 1, sizeAttenuation: false });
      /** A batch's chosen points or triangles (an index of its own over the batch's buffers), drawn in a material. */
      const drawnPart = (no, index, material, pointMaterial) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', parts[no].geometry.getAttribute('position'));
        if (!parts[no].points) geometry.setAttribute('normal', parts[no].geometry.getAttribute('normal'));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        if (parts[no].geometry.boundingSphere) geometry.boundingSphere = parts[no].geometry.boundingSphere;
        const part = parts[no].points ? new THREE.Points(geometry, pointMaterial) : new THREE.Mesh(geometry, material);
        part.receiveShadow = !parts[no].points && sunlight.on(); part.userData.batch = no;
        return placed(part, meshes.batches[no].origin);
      };
      /**
       * Lets go of a part made by drawnPart. Its buffers are the batch's: three.js frees every buffer of a geometry it disposes,
       * so they are taken off first and only the part's own index is freed; the batch is otherwise drawn and picked without them.
       */
      const dropPart = (part) => {
        part.geometry.deleteAttribute('position'); part.geometry.deleteAttribute('normal');
        part.geometry.dispose();
      };
      // Colour groups: elements drawn again in a colour of their own (an issue's status, a class), under the highlight.
      const colored = new THREE.Group();
      scene.add(colored);
      /** What a check found a fault in, over its colour: its edges and a sign at its middle, both seen through what stands before them. */
      const faultLayer = new THREE.Group();
      scene.add(faultLayer);
      /** @type {Map<string, any>} */
      const colorMaterials = new Map();
      const highlight = new THREE.Group();
      scene.add(highlight);
      /** The placement of the object that Objekt shows (P-2638), drawn as its three axes: the standard views and the way it is fitted follow its own front. */
      const ownAxes = new THREE.Group(); scene.add(ownAxes); let ownTurn = 0;
      /** The elements a filter leaves out, drawn see-through when it asks for it: neither picked nor counted when the view fits. */
      const ghosts = new THREE.Group();
      scene.add(ghosts);
      const ghostMaterial = new THREE.MeshLambertMaterial({ color: new THREE.Color(tk.muted), transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
      const ghostPoints = new THREE.PointsMaterial({ color: new THREE.Color(tk.muted), size: POINT_SIZE, sizeAttenuation: false, transparent: true, opacity: 0.2 });
      /** What covers the coloured elements when they are to be seen through it (setThrough): drawn see-through, and picked as before. */
      const faints = new THREE.Group(); scene.add(faints); /** @type {Set<number>|null} */ let through = null;
      const pickTarget = new THREE.WebGLRenderTarget(1, 1);

      /** The sun's light and its shadows (P-329, viz/model-sun). */
      const sunlight = modelSun.create({ THREE, renderer, scene, light: sun, sky, meshes, parts, groups: [colored, highlight, ghosts, faints], redraw: () => schedule() });

      let destroyed = false; let scheduled = false;
      /** Something has changed since the last picture; and the first picture is not drawn before its shaders are compiled (below). */
      let stale = false; let starting = true;
      /** @type {Set<(camera: any) => void>} */ const viewListeners = new Set();
      /** The session of a pair of VR glasses while they show the view (viz/model-xr). @type {any} */ let glasses = null;
      const draw = (exact) => { if (destroyed || renderer.xr.isPresenting) return; stale = false; sharpen(); updateCull(); for (const x of splats) x.prepare(camera, exact || options.preserve); renderer.render(scene, camera); canvas.setAttribute('data-model-looks', looks.draw()); for (const fn of viewListeners) fn(camera); };
      const schedule = () => { stale = true; if (scheduled || destroyed || starting) return; scheduled = true; requestAnimationFrame(() => { scheduled = false; if (stale && !away()) draw(); }); };
      /** The view is not on the page (2D shows, the step file shows): nothing is drawn until it is back, which the observer of its size tells (P-893). */
      const away = () => container.isConnected && !container.getClientRects().length;
      // Light or dark chosen while the model shows: the ground and what is drawn in the text's colours follow.
      const offTheme = D.require('ui/theme').onChange(() => {
        const now = theme.tokens(); scene.background.set(now.background); tintDraft(now); looks.repaint();
        for (const [material, key] of /** @type {any[]} */ ([[gridLine, 'muted'], [wholeLine, 'accent'], [otherLine, 'muted'], [dimLine, 'text'], [dimChosen, 'accent'], [sketchLine, 'accent'], [sketchDash, 'accent'], [sketchPoint, 'accent'], [draftLine, 'accent'], [draftPoint, 'accent']])) material.color.set(now[key]);
        siteLayer.traverse((x) => { const key = x.material && x.material.userData.token; if (key) x.material.color.set(now[key]); }); sunPath.repaint(); drawFaults();
        schedule();
      });
      controls.addEventListener('change', schedule);

      /** The elements a filter or an isolation leaves, or null when all are shown. @type {number[]|null} */
      let visibleIds = null;
      let shells = /** @type {any} */ (null); let ground = /** @type {any} */ (null); let strip = /** @type {any} */ (null);
      /** Contours, shading and filled sections (P-354, viz/model-looks). */
      const looks = modelLooks.create({ THREE, renderer, meshes, parts, pickScene, highlight, camera: () => camera, planes: () => clipPlanes, visible: () => visibleIds, cull: cullU, culled,
        reach: Math.min(3, Math.max(0.4, Math.hypot(...[0, 1, 2].map((k) => meshes.focus.max[k] - meshes.focus.min[k])) * 0.015)) || 0.4,
        colors: () => { const c = theme.tokens(); return { line: c.text, accent: c.accent, cap: c.cut }; }, indexesFor: (ids) => indexesFor(meshes, ids), redraw: () => schedule(),
        bare: async () => {
          const out = []; if (!await D.require('data/datasets').get(def.datasetId)) return out;
          for (const f of [{ slot: 0, id: def.datasetId }].concat(meshes.files || [])) for (const id of await D.require('data/model-drawings').asksOf(f.id)) out.push(f.slot * FEDERATION_SLOT + id);
          return out;
        } });
      /** The storeys drawn apart (P-431, viz/model-explode): the lines, rooms and tools' marks, which stand where the file has them, hide meanwhile. */
      const explode = modelExplode.create({ THREE, meshes, parts, cull: cullU, focusOf: focusBox, moved: () => {
        solid = rays.create(meshes); featureEdges.clear(); looks.changed(); sunlight.changed();
        for (const g of [colored, highlight, ghosts, faints]) for (const m of g.children) m.geometry.boundingSphere = parts[m.userData.batch || 0].geometry.boundingSphere;
        for (const layer of [roomLayer, faultLayer, sketchLayer, draftLayer, draftParts, markLayer, gridLayer, dimLayer, siteLayer, linkLayer, overlayLayer, flow.group, shells.group, ground.group, strip.group, sunPath.group, chosenFaces.group]) layer.visible = !explode.apart();
        container.toggleAttribute('data-model-apart', explode.apart());
        sides.changed(); schedule();
      } });
      /**
       * The nearest that anything is allowed to be drawn: what the view, the walk or a saved view asks for. sharpen draws from further
       * away than that when nothing is near, since how fine the depths are is given by the near plane alone: with it at a thousandth
       * of the model, two faces a few millimetres apart come out as one a hundred metres away, and flicker.
       */
      let nearest = 0.1;
      const drawnFrom = (v) => { nearest = v; persp.near = v; };
      /** The box of a geometry's points, kept until they change. @type {WeakMap<any, {at: any, version: number, box: any}>} */
      const boxes = new WeakMap();
      function boxOfPoints(geometry) {
        const at = geometry.getAttribute('position'); if (!at || !at.count) return null;
        const had = boxes.get(geometry); if (had && had.at === at && had.version === at.version) return had.box;
        const box = new THREE.Box3().setFromBufferAttribute(at); boxes.set(geometry, { at, version: at.version, box }); return box;
      }
      /** How far from the camera the nearest of all that is drawn can be, at least: by the boxes; 0 inside one. */
      function clearance() {
        const p = camera.position;
        const out = (b) => Math.hypot(Math.max(b.min[0] - p.x, 0, p.x - b.max[0]), Math.max(b.min[1] - p.y, 0, p.y - b.max[1]), Math.max(b.min[2] - p.z, 0, p.z - b.max[2]));
        let d = out(meshes.box);
        // Within the model's box but by none of its elements (above a low part, between two buildings): the elements' own boxes.
        if (!d) { d = Infinity; for (const b of meshes.stats.values()) { d = Math.min(d, out(b)); if (!d) break; } if (d === Infinity) d = 0; }
        const one = new THREE.Box3();
        for (const layer of [roomLayer, sketchLayer, draftLayer, markLayer, gridLayer, dimLayer, siteLayer, linkLayer, overlayLayer, flow.group, shells.group, ground.group, strip.group, sunPath.group, chosenFaces.group]) {
          if (!d) break;
          if (!layer.visible || !layer.children.length) continue;
          layer.updateMatrixWorld();
          layer.traverseVisible((x) => { const b = d && x.geometry ? boxOfPoints(x.geometry) : null; if (b) d = Math.min(d, one.copy(b).applyMatrix4(x.matrixWorld).distanceToPoint(p)); });
        }
        return d;
      }
      /** The near plane as far out as what is drawn lets it be, before every picture and every pick; a corner of the picture sees nearest along the view. */
      function sharpen() {
        if (camera !== persp) return;
        const t2 = Math.tan(persp.fov * Math.PI / 360) ** 2 * (1 + persp.aspect ** 2);
        const near = explode.apart() ? nearest : Math.max(nearest, Math.min(clearance() * 0.9 / Math.sqrt(1 + t2), persp.far / 4));
        if (Math.abs(near - persp.near) <= near * 1e-3) return;
        persp.near = near; persp.updateProjectionMatrix();
      }
      // An empty model has no box: without a size of its own the camera would look infinitely far, and draw nothing of the steps laid in it (P-905).
      const empty = !Number.isFinite(meshes.box.min[0]);
      const wholeSize = empty ? 0 : Math.hypot(meshes.box.max[0] - meshes.box.min[0], meshes.box.max[1] - meshes.box.min[1], meshes.box.max[2] - meshes.box.min[2]);
      const focusRadius = empty ? 10 : Math.max(0.5, Math.hypot(meshes.focus.max[0] - meshes.focus.min[0], meshes.focus.max[1] - meshes.focus.min[1], meshes.focus.max[2] - meshes.focus.min[2]) / 2);
      /** Anpassa till allt pressed again: all of the model, also what stands far from the building (fitAll). */
      let wide = false;
      /** The box of some elements, of the shown ones when a filter narrows the view, or of the model without odd ones. */
      function boxShown(ids, among) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        const take = (s) => { for (let k = 0; k < 3; k++) { if (s.min[k] < min[k]) min[k] = s.min[k]; if (s.max[k] > max[k]) max[k] = s.max[k]; } };
        const list = ids && ids.length ? ids : visibleIds;
        if (list && list.length) for (const id of list) { const s = among ? among.get(id) : meshes.stats.get(id) || (rooms.has(id) ? rooms.get(id).box : null); if (s) take(s); }
        if (!Number.isFinite(min[0])) take(wide ? meshes.box : meshes.focus);
        if (!Number.isFinite(min[0])) { min[0] = min[1] = min[2] = -1; max[0] = max[1] = max[2] = 1; }
        return { min, max };
      }
      /** The centre and radius of the same. */
      function sphereOf(ids, among) {
        const { min, max } = boxShown(ids, among);
        return { centre: new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2), radius: Math.max(0.5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2) };
      }
      /** The same from other sides, in small pictures beside the view (P-431, viz/model-sides). */
      const sides = modelSides.create({ THREE, renderer, scene, cull: cullU, size: () => [width(), height()], box: () => boxShown(null), direction: (name) => fromIfcDir(meshes.coordination, VIEWS[name]), redraw: () => draw(), busy: () => destroyed || starting || renderer.xr.isPresenting });
      /** The object's own origin where it lies in the view (setOwnPlacement). */ let ownAt = /** @type {number[]|null} */ (null);
      /** How many times its radius an object's origin may lie away and still be in the picture from the start (P-2725). */ const ORIGIN_NEAR = 8;
      /** The sphere round a sphere and the own origin, when that lies outside it and at most `reach` radii away. @param {{centre: any, radius: number}} s @param {number} reach */
      function sphereWithOrigin(s, reach) {
        if (!ownAt || !reach) return s; const to = new THREE.Vector3().fromArray(ownAt).sub(s.centre); const away = to.length();
        if (away <= s.radius || away > reach * s.radius) return s; const radius = (away + s.radius) / 2;
        return { centre: s.centre.clone().addScaledVector(to, (radius - s.radius) / away), radius };
      }
      /** Whether the own origin lies too far away to be in the picture from the start. @param {number[]} ids */
      const originFar = (ids) => { if (!ownAt) return false; const s = sphereOf(ids); return new THREE.Vector3().fromArray(ownAt).distanceTo(s.centre) > ORIGIN_NEAR * s.radius; };
      /** The frustum of the orthographic camera for a height of the view in metres; the zoom is left as it is. */
      function frameOrtho(viewHeight) {
        const aspect = width() / height();
        ortho.top = viewHeight / 2; ortho.bottom = -viewHeight / 2; ortho.left = -viewHeight * aspect / 2; ortho.right = viewHeight * aspect / 2;
        ortho.updateProjectionMatrix();
      }
      /**
       * Aims the camera at some elements, or at what is shown, from a direction of the view (from what is shown towards the camera;
       * by default from above in the south-east).
       * @param {number[]|null} [ids] @param {number[]} [dir] @param {Map<number, {min: number[], max: number[]}>} [among] the boxes of
       *   elements that are not this model's (fitOverlay)
       * @param {boolean} [origin] with the own origin of the object shown by itself, however far away it lies
       */
      function fit(ids, dir, among, origin = false) {
        const { centre, radius } = sphereWithOrigin(sphereOf(ids, among), ids && ids.length && !among ? (origin ? Infinity : ORIGIN_NEAR) : 0);
        const towards = new THREE.Vector3().fromArray(dir || [0.6, 0.5, 0.62]); if (!dir && ownTurn) towards.applyAxisAngle(new THREE.Vector3(0, 1, 0), ownTurn);
        towards.normalize();
        const aspect = width() / height();
        const margin = aspect < 1 ? 1.1 / aspect : 1.05;
        const distance = radius / Math.sin((persp.fov * Math.PI / 180) / 2) * margin;
        if (camera === ortho) {
          ortho.zoom = 1;
          frameOrtho(2 * radius * margin);
          const back = Math.max(distance, radius * 4);
          ortho.position.copy(centre).addScaledVector(towards, back);
          ortho.near = 0.01; ortho.far = Math.max((back + radius) * 4, wholeSize * 4);
        } else {
          drawnFrom(Math.max(radius / 1000, 0.01));
          persp.far = Math.max((distance + radius) * 20, wholeSize * 4);
          persp.position.copy(centre).addScaledVector(towards, distance);
        }
        camera.updateProjectionMatrix();
        controls.target.copy(centre);
        controls.update();
        fitted = { camera, at: camera.position.clone(), zoom: camera.zoom, args: [ids, dir, among, origin], narrow: aspect < 1 };
        schedule();
      }
      /** The last fit's camera: while nobody has moved it, a view that turns narrower or wider is fitted anew, not cut (resize). */
      let fitted = /** @type {any} */ (null);
      /** Whether nobody has moved the camera since the last fit. */
      const stillFitted = () => { const f = fitted; return !!f && f.camera === camera && f.zoom === camera.zoom && f.at.distanceTo(camera.position) < 1e-6 * (1 + f.at.length()); };
      /** Anpassa till allt: the building, and pressed again where it stands so already all that the model has, and back. */
      function fitAll() {
        const again = stillFitted() && !fitted.args[0] && !fitted.args[1] && !fitted.args[2];
        wide = again && !wide;
        fit();
      }
      /**
       * The object shown by itself stands in its own placement (P-2638): its axes at its origin, as long as a quarter of it, and the views
       * turned about the vertical with its x axis; one that stands along the vertical (a column's) turns nothing. null: the model's again.
       * A view nobody has moved is fitted anew. `better`, in its own coordinates, is where the app proposes that the origin lies: a cross (P-2707).
       * A dashed line shows the way to an origin outside the object (P-2725).
       * @param {{o: number[], x: number[], y: number[], z: number[]}|null} own @param {number[]} [ids] @param {number[]|null} [better]
       */
      function setOwnPlacement(own, ids, better = null) {
        for (const l of ownAxes.children.splice(0)) { const x = /** @type {any} */ (l); x.geometry.dispose(); x.material.dispose(); }
        const was = ownTurn; ownTurn = own && Math.hypot(own.x[0], own.x[1]) > 1e-6 ? Math.atan2(own.x[1], own.x[0]) : 0; if (Math.abs(ownTurn) < 1e-9) ownTurn = 0;
        const stood = ownAt; ownAt = own ? fromIfc(meshes.coordination, own.o) : null;
        if (own) {
          const { centre, radius } = sphereOf(ids || null); const at = /** @type {number[]} */ (ownAt); const tk = theme.tokens();
          const away = centre.distanceTo(new THREE.Vector3().fromArray(at)); canvas.toggleAttribute('data-model-own-away', away > radius);
          if (away > radius) {
            const way = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), centre.clone().sub(new THREE.Vector3().fromArray(at))]), new THREE.LineDashedMaterial({ color: new THREE.Color(tk.text), dashSize: radius / 8, gapSize: radius / 8, depthTest: false, transparent: true, opacity: 0.6 }));
            way.computeLineDistances(); way.position.fromArray(at); way.renderOrder = 11; ownAxes.add(way);
          }
          [own.x, own.y, own.z].forEach((d, i) => {
            const to = fromIfcDir(meshes.coordination, d); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, ...to.map((v) => v * radius / 4)], 3));
            const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(tk.palette[[3, 2, 0][i]]), depthTest: false, transparent: true })); line.position.fromArray(at); line.renderOrder = 12; ownAxes.add(line);
          });
          const dot = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]), new THREE.PointsMaterial({ color: new THREE.Color(tk.text), size: 7, sizeAttenuation: false, depthTest: false, transparent: true })); dot.position.fromArray(at); dot.renderOrder = 13; ownAxes.add(dot);
          if (better) {
            const [bx, by, bz] = better; const there = fromIfc(meshes.coordination, [0, 1, 2].map((k) => own.o[k] + bx * own.x[k] + by * own.y[k] + bz * own.z[k])); const arm = radius / 8;
            const ends = [own.x, own.y, own.z].flatMap((d) => { const to = fromIfcDir(meshes.coordination, d).map((v) => v * arm); return [to.map((v) => -v), to].map((v) => new THREE.Vector3().fromArray(v)); });
            const cross = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends), new THREE.LineBasicMaterial({ color: new THREE.Color(tk.text), depthTest: false, transparent: true })); cross.position.fromArray(there); cross.renderOrder = 13; ownAxes.add(cross);
            canvas.setAttribute('data-model-own-better', better.map((v) => Math.round(v * 1000) / 1000 + 0).join(' '));
          } else canvas.removeAttribute('data-model-own-better');
          canvas.setAttribute('data-model-own-placement', [...own.o, ownTurn * 180 / Math.PI].map((v) => Math.round(v * 1000) / 1000).join(' '));
        } else { canvas.removeAttribute('data-model-own-placement'); canvas.removeAttribute('data-model-own-better'); canvas.removeAttribute('data-model-own-away'); }
        const moved = !!ownAt && (!stood || ownAt.some((v, k) => Math.abs(v - /** @type {number[]} */ (stood)[k]) > 1e-6));
        if (stillFitted() && fitted.args[0] && (moved || (was !== ownTurn && !fitted.args[1]))) fit(...fitted.args); else schedule();
      }
      /** How the camera is turned against the axes the standard views follow, for the view cube. @param {any} cam @returns {number[]} */
      const orientation = (cam) => (ownTurn ? cam.matrixWorldInverse.clone().multiply(new THREE.Matrix4().makeRotationY(ownTurn)).elements : cam.matrixWorldInverse.elements);
      /** One of the standard views of what is shown (top, front, right, back, left, bottom, iso); straight at a section it is without perspective (P-1461). */
      function standardView(name) {
        const d = VIEWS[name];
        if (!d) return false;
        if (section.length && name !== 'iso') setProjection('orthographic');
        const c = Math.cos(ownTurn); const sn = Math.sin(ownTurn);
        fit(null, fromIfcDir(meshes.coordination, ownTurn ? [d[0] * c - d[1] * sn, d[0] * sn + d[1] * c, d[2]] : d));
        return true;
      }
      const projection = () => (camera === ortho ? 'orthographic' : 'perspective');
      /**
       * Changes between the perspective and the orthographic camera from the same place: what is shown keeps its size. `height`
       * sets the height of an orthographic view in metres (a BCF viewpoint, a saved chart).
       * @param {string} kind perspective|orthographic @param {{height?: number}} [opts] @returns {string} the projection in use
       */
      function setProjection(kind, opts = {}) {
        if (kind !== 'orthographic' && kind !== 'perspective') return projection();
        if (kind === projection() && !(opts.height > 0)) return kind;
        const target = controls.target.clone();
        const offset = camera.position.clone().sub(target);
        const dist = Math.max(offset.length(), 1e-3);
        const dir = offset.normalize();
        const shown = camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom : 2 * dist * Math.tan(persp.fov * Math.PI / 360);
        if (kind === 'orthographic') {
          if (!ortho) ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
          ortho.zoom = 1;
          frameOrtho(opts.height > 0 ? opts.height : shown);
          const back = Math.max(dist, focusRadius * 2);
          ortho.position.copy(target).addScaledVector(dir, back);
          ortho.near = 0.01; ortho.far = Math.max((back + focusRadius) * 4, wholeSize * 4);
          camera = ortho;
        } else {
          const d = Math.max(shown / (2 * Math.tan(persp.fov * Math.PI / 360)), 0.05);
          persp.position.copy(target).addScaledVector(dir, d);
          drawnFrom(Math.max(d / 1000, 0.01)); persp.far = Math.max((d + focusRadius) * 20, wholeSize * 4);
          camera = persp;
        }
        camera.updateProjectionMatrix();
        camera.lookAt(target);
        controls.object = camera;
        controls.update();
        schedule();
        if (options.onProjection) options.onProjection(projection());
        return projection();
      }
      /**
       * A BCF viewpoint's camera, perspective or orthographic, in the model's own coordinates: the view goes there and turns about
       * the point ahead of it that is nearest the model. Returns false when the viewpoint has no camera.
       * @param {any} vp
       */
      function setViewpoint(vp) {
        // The viewpoint's lines (a saved view's measurements) are drawn also when it has no camera.
        setLines(vp && Array.isArray(vp.lines) ? vp.lines : []);
        const pc = vp && vp.perspective_camera; const oc = vp && vp.orthogonal_camera;
        const c = pc || oc;
        const xyz = (p) => { const v = p ? [Number(p.x), Number(p.y), Number(p.z)] : []; return v.length === 3 && v.every(Number.isFinite) ? v : null; };
        const at = c ? xyz(c.camera_view_point) : null; const towards = c ? xyz(c.camera_direction) : null;
        if (!at || !towards || !Math.hypot(towards[0], towards[1], towards[2])) return false;
        const pos = new THREE.Vector3().fromArray(fromIfc(meshes.coordination, at));
        const dir = new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, towards)).normalize();
        const { centre, radius } = sphereOf(null);
        const ahead = Math.max(centre.clone().sub(pos).dot(dir), radius * 0.1, 0.5);
        const target = pos.clone().addScaledVector(dir, ahead);
        controls.target.copy(target);
        if (oc) {
          camera.position.copy(pos);
          const scale = Number(oc.view_to_world_scale);
          setProjection('orthographic', { height: scale > 0 ? scale : radius * 2 });
        } else {
          if (camera === ortho) setProjection('perspective');
          const fov = Number(pc.field_of_view);
          if (fov >= 10 && fov <= 120) persp.fov = fov;
          persp.position.copy(pos);
          drawnFrom(Math.max(ahead / 1000, 0.01)); persp.far = Math.max((ahead + radius) * 20, wholeSize * 4);
          persp.updateProjectionMatrix();
        }
        setSection(Array.isArray(vp.clipping_planes) ? vp.clipping_planes.map((c) => ({ location: xyz(c.location), direction: xyz(c.direction) })) : []);
        controls.update();
        schedule();
        return true;
      }
      /**
       * The camera at a point, looking a way, both in the model's own coordinates (a ride along a line, viz/line-drive): in perspective,
       * near enough to see what stands beside it, and turning about the point just ahead. The section and the lines stay as they are.
       * @param {number[]} at @param {number[]} dir @param {{ahead?: number, fov?: number, height?: number, near?: number}} [how] the film between
       *   views (viz/view-film): metres to the point it turns about, the angle in degrees, the height of an orthographic view, and how near things are drawn
       */
      function lookFrom(at, dir, how = {}) {
        if (nav !== 'orbit') setNavigation('orbit');
        if (how.ahead > 0) {
          const from = new THREE.Vector3().fromArray(fromIfc(meshes.coordination, at)); const to = new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, dir)).normalize();
          controls.target.copy(from).addScaledVector(to, how.ahead);
          if (how.height > 0) { camera.position.copy(from); setProjection('orthographic', { height: how.height }); return; }
          if (camera === ortho) setProjection('perspective');
          if (how.fov > 0) persp.fov = how.fov;
          persp.position.copy(from); drawnFrom(Math.max(how.near || 0, how.ahead / 1000, 0.01)); persp.far = Math.max((how.ahead + wholeSize) * 4, wholeSize * 4); persp.updateProjectionMatrix();
          controls.update(); schedule(); return;
        }
        if (camera === ortho) setProjection('perspective');
        const pos = new THREE.Vector3().fromArray(fromIfc(meshes.coordination, at)); const way = new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, dir)).normalize();
        persp.position.copy(pos); controls.target.copy(pos).addScaledVector(way, 5);
        drawnFrom(0.05); persp.far = Math.max(persp.far, wholeSize * 4); persp.updateProjectionMatrix();
        controls.update(); schedule();
      }
      /** The section as three.js planes (the side kept is where the distance is positive). @type {any[]} */
      let clipPlanes = [];
      /** The section in BCF's form, in the model's own coordinates. @type {Array<{location: number[], direction: number[]}>} */
      let section = [];
      /** The materials of the linked models (setLinks), cut by the section as the model is. @type {any[]} */
      const linkMaterials = [];
      /** The materials of another version's elements drawn in (setOverlay), cut by the section too. @type {any[]} */
      const overlayMaterials = [];
      /**
       * Cuts the view with clipping planes in BCF's form in the model's own coordinates (a section box is six of them); an empty
       * list takes the section away. Returns the number of planes.
       * @param {Array<{location: number[]|null, direction: number[]|null}>|null} list
       */
      function setSection(list) {
        const ok = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
        section = (list || []).filter((c) => c && ok(c.location) && ok(c.direction) && Math.hypot(c.direction[0], c.direction[1], c.direction[2]) > 0)
          .map((c) => ({ location: c.location.slice(), direction: c.direction.slice() }));
        clipPlanes = section.map((c) => new THREE.Plane().setFromNormalAndCoplanarPoint(
          new THREE.Vector3().fromArray(fromIfcDir(meshes.coordination, c.direction)).normalize().negate(),
          new THREE.Vector3().fromArray(fromIfc(meshes.coordination, c.location))));
        const planes = clipPlanes.length ? clipPlanes : null; sides.changed();
        for (const part of parts) part.material.clippingPlanes = planes;
        highlightMaterial.clippingPlanes = planes; highlightPoints.clippingPlanes = planes;
        pickMaterial.clippingPlanes = planes; pickPointMaterial.clippingPlanes = planes;
        if (pickCullMaterial) pickCullMaterial.clippingPlanes = planes;
        for (const m of colorMaterials.values()) m.clippingPlanes = planes;
        ghostMaterial.clippingPlanes = planes; ghostPoints.clippingPlanes = planes;
        for (const m of linkMaterials) m.clippingPlanes = planes;
        for (const c of faultLayer.children) if (!c.material.map) c.material.clippingPlanes = planes;
        for (const x of splats) x.clip(planes);
        for (const m of overlayMaterials) m.clippingPlanes = planes;
        if (shells) shells.clip(planes);
        if (ground) ground.clip(planes); if (strip) strip.clip(planes);
        for (const c of siteLayer.children) if (c.material.map) c.material.clippingPlanes = planes;
        schedule();
        if (options.onSection) options.onSection(section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() })));
        return section.length;
      }
      /**
       * The box of some elements (or of the model without odd ones) in the model's own coordinates, for the section's sliders.
       * @param {number[]|null} [ids] @param {boolean} [strict] null when none of the elements is drawn; a room whose shape is read counts
       * @param {number} [turn] measured along axes turned by so many degrees @returns {any}
       */
      function boundsIfc(ids, strict, turn = 0) {
        if (!strict || !ids) return boundsOf(meshes, ids, turn);
        if (turn) return turnedStrict(ids, turn);
        const stats = new Map(); for (const id of ids) { const box = meshes.stats.get(id) || (rooms.has(id) ? rooms.get(id).box : null); if (box) stats.set(id, box); }
        return stats.size ? boundsOf({ stats, coordination: meshes.coordination }, [...stats.keys()]) : null;
      }
      /** The box of elements along an object's own axes, from its origin (P-2707), by their own points; null when none is drawn. @param {number[]} ids @param {{o: number[], x: number[], y: number[], z: number[]}} own */
      function boundsAlong(ids, own) {
        const read = toModel(meshes.coordination); const axes = [own.x, own.y, own.z]; const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        for (const id of ids) {
          const list = meshes.byElement.get(id) || [];
          for (let n = 0; n + 2 < list.length; n += 3) {
            const { positions: pos, index } = meshes.batches[list[n]]; const end = list[n + 1] + list[n + 2];
            for (let k = list[n + 1]; k < end; k++) {
              const v = index[k] * 3; const p = read(pos[v], pos[v + 1], pos[v + 2]); const [a, b, c] = [p[0] - own.o[0], p[1] - own.o[1], p[2] - own.o[2]];
              for (let i = 0; i < 3; i++) { const d = a * axes[i][0] + b * axes[i][1] + c * axes[i][2]; if (d < min[i]) min[i] = d; if (d > max[i]) max[i] = d; }
            }
          }
        }
        return Number.isFinite(min[0]) ? { min, max } : null;
      }
      /** The strict box along turned axes: the elements drawn, and the rooms read by their own points. @param {number[]} ids @param {number} turn */
      function turnedStrict(ids, turn) {
        const drawn = ids.filter((id) => meshes.stats.has(id)); const shapes = ids.filter((id) => !meshes.stats.has(id) && rooms.has(id));
        if (!drawn.length && !shapes.length) return null;
        const list = drawn.length ? [boundsOf(meshes, drawn, turn)] : []; const read = toModel(meshes.coordination);
        for (const id of shapes) { const a = rooms.get(id).geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) { const p = turnedTo(read(a.getX(i), a.getY(i), a.getZ(i)), turn); list.push({ min: p, max: p }); } }
        return { min: [0, 1, 2].map((k) => list.reduce((v, b) => Math.min(v, b.min[k]), Infinity)), max: [0, 1, 2].map((k) => list.reduce((v, b) => Math.max(v, b.max[k]), -Infinity)) };
      }
      // The rooms (IfcSpace, B-189), drawn further down (setRooms): declared here, before the choice and the colours use them.
      const roomLayer = new THREE.Group();
      scene.add(roomLayer);
      /** @type {Map<number, {geometry: any, edges: any, box: {min: number[], max: number[]}}>} */
      const rooms = new Map();
      /** How the rooms show when nothing marks them: 'hidden', 'fill' (see-through) or 'edges'. */
      let roomMode = 'hidden';
      /** @type {Set<number>} */ let roomsMarked = new Set();
      /** @type {Map<number, string>} */ let roomColors = new Map();
      /** The ids last chosen and the colours last given, kept so that rooms read later take them (setRooms). */
      /** @type {number[]} */ let chosenIds = [];
      /** @type {Array<{color: string, ids: number[], fault?: boolean}>} */ let colorGroups = [];
      /** @type {number[]} */
      let marked = [];
      /** The elements that keep their own colours while just they, or `self` among them, are marked: the object that Objekt shows (P-2638). @type {Set<number>|null} */ let ownColours = null; let ownSelf = /** @type {number|null} */ (null);
      function setOwnColours(/** @type {number[]|null} */ ids, /** @type {number|null} */ self = null) { ownSelf = self; const next = ids ? new Set(ids.filter((id) => meshes.byElement.has(id))) : null; if (!next && !ownColours) return; ownColours = next; select(chosenIds); }
      /** Marks elements; `fit` aims the camera at them too. */
      function select(ids, opts = {}) {
        marked = (ids || []).filter((id) => meshes.byElement.has(id)); sides.changed();
        // The rooms among them (B-189) are drawn see-through in the choice's colour.
        const roomsBefore = roomsMarked.size;
        chosenIds = (ids || []).slice();
        roomsMarked = new Set((ids || []).filter((id) => rooms.has(id)));
        if (roomsMarked.size || roomsBefore) drawRooms();
        paintDims();
        while (highlight.children.length) dropPart(highlight.children.pop());
        const list = marked; const plain = !!ownColours && list.length > 0 && (list.length === ownColours.size || (ownSelf !== null && list.includes(ownSelf))) && list.every((id) => ownColours && ownColours.has(id));
        canvas.toggleAttribute('data-model-own-colours', plain);
        if (list.length && !plain) {
          indexesFor(meshes, list).forEach((index, no) => { if (index.length) highlight.add(drawnPart(no, index, highlightMaterial, highlightPoints)); });
        }
        if (opts.fit && (list.length || roomsMarked.size)) fit(list.concat(Array.from(roomsMarked))); else schedule();
        return list.length + roomsMarked.size;
      }
      const clearFaults = () => { while (faultLayer.children.length) { const c = faultLayer.children.pop(); c.geometry.dispose(); if (c.material.map) c.material.map.dispose(); c.material.dispose(); } };
      /** The sign of a fault: an exclamation mark on a disc with a ring, in the theme's own colours. */
      function faultSign() {
        const now = theme.tokens(); const c = document.createElement('canvas'); c.width = c.height = 64; const g = /** @type {any} */ (c.getContext('2d'));
        g.beginPath(); g.arc(32, 32, 27, 0, 2 * Math.PI); g.fillStyle = now.error; g.fill(); g.lineWidth = 6; g.strokeStyle = now.background; g.stroke();
        g.fillStyle = now.background; g.fillRect(28, 15, 8, 21); g.fillRect(28, 41, 8, 8); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; return map;
      }
      /** The faults among the colour groups, marked so that they are found without the colour too. */
      function drawFaults() {
        clearFaults(); const at = /** @type {any[]} */ ([]);
        for (const id of colorGroups.filter((g) => g.fault).flatMap((g) => g.ids)) {
          const ends = edgesOf(id); if (!ends.length) continue;
          const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < ends.length; i++) { lo[i % 3] = Math.min(lo[i % 3], ends[i]); hi[i % 3] = Math.max(hi[i % 3], ends[i]); }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(ends, (v, i) => v - lo[i % 3]), 3));
          const edges = placed(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(theme.tokens().text), transparent: true, depthTest: false, clippingPlanes: clipPlanes.length ? clipPlanes : null })), lo);
          edges.renderOrder = 10; faultLayer.add(edges); at.push(new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2));
        }
        if (at.length) {
          const signs = new THREE.Points(new THREE.BufferGeometry().setFromPoints(at), new THREE.PointsMaterial({ map: faultSign(), size: FAULT_SIGN, sizeAttenuation: false, transparent: true, depthTest: false }));
          signs.renderOrder = 11; faultLayer.add(signs);
        }
        canvas.setAttribute('data-model-faults', String(at.length));
      }
      /**
       * Colours groups of elements: [{color: '#rrggbb', ids: [...]}]. An empty list takes the colours away. Returns the
       * number of meshes drawn in colour. A group with `fault` is marked with its edges and a sign as well.
       * @param {Array<{color: string, ids: number[], fault?: boolean}>} groups
       */
      function setColors(groups) {
        while (colored.children.length) dropPart(colored.children.pop());
        sides.changed();
        const hadRoomColors = roomColors.size;
        const marked = colorGroups.some((g) => g.fault); colorGroups = groups || [];
        if (marked || colorGroups.some((g) => g.fault)) drawFaults();
        roomColors = new Map();
        for (const g of groups || []) for (const id of g.ids || []) if (g.color && rooms.has(id)) roomColors.set(id, g.color);
        if (roomColors.size || hadRoomColors) drawRooms();
        for (const g of groups || []) {
          const drawn = (g.ids || []).filter((id) => meshes.byElement.has(id));
          if (!drawn.length || !g.color) continue;
          const over = through ? drawn.filter((id) => !through || !through.has(id)) : []; const ids = over.length ? drawn.filter((id) => through && through.has(id)) : drawn;
          if (over.length) {
            let veil = colorMaterials.get(g.color + ' through');
            if (!veil) { veil = new THREE.MeshLambertMaterial({ color: new THREE.Color(g.color), side: THREE.DoubleSide, transparent: true, opacity: 0.3, depthWrite: false, clippingPlanes: clipPlanes.length ? clipPlanes : null }); colorMaterials.set(g.color + ' through', veil); }
            indexesFor(meshes, over).forEach((index, no) => { if (index.length) colored.add(drawnPart(no, index, veil, ghostPoints)); });
          }
          if (!ids.length) continue;
          let material = colorMaterials.get(g.color);
          if (!material) {
            material = new THREE.MeshLambertMaterial({ color: new THREE.Color(g.color), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4, clippingPlanes: clipPlanes.length ? clipPlanes : null });
            colorMaterials.set(g.color, material);
          }
          let pointMaterial = colorMaterials.get(g.color + ' points');
          if (!pointMaterial) {
            pointMaterial = new THREE.PointsMaterial({ color: new THREE.Color(g.color), size: POINT_SIZE, sizeAttenuation: false, clippingPlanes: clipPlanes.length ? clipPlanes : null });
            colorMaterials.set(g.color + ' points', pointMaterial);
          }
          indexesFor(meshes, ids).forEach((index, no) => { if (index.length) colored.add(drawnPart(no, index, material, pointMaterial)); });
        }
        schedule();
        // How many coloured parts are drawn, for the GUI runs and tests (Jämför versioner's red, yellow and green).
        canvas.setAttribute('data-model-colored', String(colored.children.length));
        return colored.children.length;
      }
      /**
       * Shows only these elements (null = all); with {ghost: true} the others are drawn see-through instead of hidden (PLAN 25 T1),
       * with a list only those of them (Objekt, P-2638). @param {number[]|null} ids @param {{ghost?: boolean|number[]}} [options]
       */
      function setVisible(ids, options) {
        visibleIds = ids ? ids.slice() : null;
        looks.changed(); sunlight.changed(); sides.changed(); if (shells) shells.show(visibleIds); if (ground) ground.show(visibleIds);
        const indexes = ids ? indexesFor(meshes, ids) : null;
        meshes.batches.forEach((b, no) => parts[no].geometry.setIndex(new THREE.BufferAttribute(indexes ? indexes[no] : b.index, 1)));
        while (ghosts.children.length) dropPart(ghosts.children.pop());
        let ghosted = 0;
        if (ids && options && options.ghost) {
          const kept = new Set(ids); const only = Array.isArray(options.ghost) ? new Set(options.ghost) : null;
          const rest = Array.from(meshes.byElement.keys()).filter((id) => !kept.has(id) && (!only || only.has(id)));
          ghosted = rest.length;
          indexesFor(meshes, rest).forEach((index, no) => { if (index.length) ghosts.add(drawnPart(no, index, ghostMaterial, ghostPoints)); });
        }
        canvas.setAttribute('data-model-ghosts', String(ghosted));
        canvas.setAttribute('data-model-shown', ids ? String(ids.length) : 'all');
        if (through) drawFaints();
        schedule();
      }
      /** The shown elements that setThrough does not keep, see-through; the model's own meshes are not drawn meanwhile. */
      function drawFaints() {
        while (faints.children.length) dropPart(faints.children.pop());
        for (const p of parts) p.mesh.visible = !through;
        if (through) indexesFor(meshes, shownIds().filter((id) => !(through && through.has(id)))).forEach((index, no) => { if (index.length) faints.add(drawnPart(no, index, ghostMaterial, ghostPoints)); });
      }
      /**
       * Makes everything but these coloured elements see-through (null: nothing): what an AI has changed inside the house shows (P-3118). The rest
       * is still shown, and picked, as it was. @param {number[]|null} ids
       */
      function setThrough(ids) {
        if (!ids && !through) return;
        through = ids ? new Set(ids) : null; canvas.setAttribute('data-model-through', String(ids ? ids.length : 0));
        drawFaints(); setColors(colorGroups);
      }
      /** How many points of a small picture from where the camera stands each element has: of all that is shown, or of these alone. @param {number[]|null} ids @returns {Map<number, number>} */
      function pointsOf(ids) {
        const w = 400; const hgt = Math.max(1, Math.round(w * height() / width())); const target = new THREE.WebGLRenderTarget(w, hgt); const alone = new THREE.Scene(); alone.background = pickScene.background;
        if (ids) indexesFor(meshes, ids).forEach((index, no) => { if (!index.length) return; const p = drawnPart(no, index, pickMaterial, pickPointMaterial); p.geometry.setAttribute('pickColor', parts[no].geometry.getAttribute('pickColor')); alone.add(p); });
        const background = renderer.getRenderTarget(); const px = new Uint8Array(w * hgt * 4); const out = new Map();
        sharpen(); updateCull();
        try { renderer.setRenderTarget(target); renderer.render(ids ? alone : pickScene, camera); renderer.readRenderTargetPixels(target, 0, 0, w, hgt, px); } finally { renderer.setRenderTarget(background); target.dispose(); }
        for (const p of /** @type {any[]} */ (alone.children.slice())) { alone.remove(p); p.geometry.deleteAttribute('pickColor'); dropPart(p); }
        for (let i = 0; i < px.length; i += 4) { const n = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]; if (n) { const id = meshes.pickIds ? meshes.pickIds[n] || 0 : n; out.set(id, (out.get(id) || 0) + 1); } }
        return out;
      }
      /**
       * Which of the marked elements are to be seen through the rest from here: none (null) when each is seen, all of them when something else covers one, and only the
       * new ones when the changed cover one. Covered is less than a quarter of what would be seen of it. @param {number[]} added @param {number[]} changed @returns {number[]|null}
       */
      function coveredFrom(added, changed) {
        const shown = new Set(shownIds()); const fresh = added.filter((id) => shown.has(id) && meshes.stats.has(id)); const marks = fresh.concat(changed.filter((id) => shown.has(id) && meshes.stats.has(id)));
        if (!marks.length || explode.apart()) return null;
        camera.updateMatrixWorld(); const all = pointsOf(null); const alone = pointsOf(marks);
        const less = (/** @type {Map<number, number>} */ seen, /** @type {Map<number, number>} */ whole) => (/** @type {number} */ id) => (whole.get(id) || 0) >= 4 && (seen.get(id) || 0) * 4 < (whole.get(id) || 0);
        if (fresh.length && fresh.length < marks.length && fresh.some(less(alone, pointsOf(fresh)))) return fresh;
        return marks.some(less(all, alone)) ? marks : null;
      }
      /** The element under a point of the canvas (CSS pixels from its top left), or null. */
      function pickAt(x, y) {
        const ratio = renderer.getPixelRatio();
        const w = canvas.width; const h = canvas.height;
        const previous = camera.view ? Object.assign({}, camera.view) : null;
        sharpen();
        camera.setViewOffset(w, h, Math.round(x * ratio), Math.round(y * ratio), 1, 1);
        const background = renderer.getRenderTarget();
        renderer.setRenderTarget(pickTarget);
        updateCull();
        renderer.render(pickScene, camera);
        const pixel = new Uint8Array(4);
        renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pixel);
        renderer.setRenderTarget(background);
        camera.clearViewOffset();
        if (previous && previous.enabled) camera.setViewOffset(previous.fullWidth, previous.fullHeight, previous.offsetX, previous.offsetY, previous.width, previous.height);
        const n = (pixel[0] << 16) | (pixel[1] << 8) | pixel[2];
        // A federation's colours are numbers into its ids (federate).
        const id = meshes.pickIds ? meshes.pickIds[n] || 0 : n;
        // A room drawn filled is chosen only where no element is (B-189), as in the plan.
        return id || roomAt(x, y);
      }
      const raycaster = new THREE.Raycaster();
      /** Rays on the processor (viz/model-rays), and the ray through a point of the canvas with what cuts it. */
      let solid = rays.create(meshes);
      const cutPlanes = () => clipPlanes.map((pl) => [pl.normal.x, pl.normal.y, pl.normal.z, pl.constant]);
      function rayAt(x, y) {
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const perPixel = camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom / height() : 2 * Math.tan(persp.fov * Math.PI / 360) / height();
        return { o: raycaster.ray.origin.toArray(), d: raycaster.ray.direction.toArray(), cut: cutPlanes(), reach: (POINT_SIZE + 2) * perPixel, spread: camera !== ortho };
      }
      /** Where a ray through a point of the canvas meets an element, against the element's own triangles; null when it misses. */
      function pointAt(x, y, id) {
        const r = rayAt(x, y); const t = solid.along(id, r.o, r.d, r);
        return Number.isFinite(t) ? raycaster.ray.at(t, new THREE.Vector3()) : null;
      }
      /** The elements drawn now: the ones shown (setVisible), not those drawn see-through. */
      const shownIds = () => (visibleIds ? visibleIds : Array.from(meshes.byElement.keys()));
      /** An element's box in the view's coordinates (from the meshes' stats), or null. @param {number} id */
      function boxOf(id) {
        const st = meshes.stats.get(id);
        return st ? new THREE.Box3(new THREE.Vector3().fromArray(st.min), new THREE.Vector3().fromArray(st.max)) : null;
      }
      /**
       * Every element shown at a point of the canvas, through the whole depth of the model as a section would show it, the one
       * nearest the eye first: [{id, point}] with the point where the ray first meets it (in the view's coordinates). What Markera
       * lists in the inspector; the section cuts here as in the picture. @param {number} x @param {number} y
       */
      function elementsAt(px, py) {
        // Through the middle of the pixel that pickAt reads, so that the element it gives is met here too.
        const ratio = renderer.getPixelRatio();
        const x = (Math.round(px * ratio) + 0.5) / ratio; const y = (Math.round(py * ratio) + 0.5) / ratio;
        // The camera as it stands now, also before the next drawing (a standard view just chosen).
        camera.updateMatrixWorld();
        const r = rayAt(x, y);
        return solid.meets(r.o, r.d, Object.assign(r, { list: visibleIds })).map((m) => ({ id: m.id, point: r.o.map((v, k) => v + r.d[k] * m.t) }));
      }
      /** Whether an element is drawn at the detail level in use: not one the graphics card leaves out as too small on the screen. */
      function largeEnough(id) {
        const st = meshes.stats.get(id);
        if (!cullU || !st) return true;
        updateCull();
        const v = new THREE.Vector3((st.min[0] + st.max[0]) / 2, (st.min[1] + st.max[1]) / 2, (st.min[2] + st.max[2]) / 2).applyMatrix4(camera.matrixWorldInverse);
        const radius = Math.hypot(st.max[0] - st.min[0], st.max[1] - st.min[1], st.max[2] - st.min[2]) / 2;
        return radius * cullU.cullScale.value / (camera === ortho ? 1 : Math.max(-v.z, 0.0001)) >= cullU.cullPixels.value;
      }
      /**
       * Every element shown that a rectangle of the canvas meets (CSS pixels, any two corners), through the whole depth: one of its
       * triangles, lines' or points' within the rectangle and in front of the eye, on the side a section keeps. The nearest the eye
       * first ([{id, point}], the point the nearest corner of its box). Long models are read in parts, so that the page stays
       * responsive. @param {number[]} rect [x0, y0, x1, y1] @returns {Promise<Array<{id: number, point: number[]}>>}
       */
      async function elementsIn(rect) {
        const x0 = Math.min(rect[0], rect[2]); const x1 = Math.max(rect[0], rect[2]);
        const y0 = Math.min(rect[1], rect[3]); const y1 = Math.max(rect[1], rect[3]);
        const w = width(); const hgt = height();
        camera.updateMatrixWorld();
        const view = camera.matrixWorldInverse; const proj = camera.projectionMatrix;
        const v = new THREE.Vector3();
        /** A point in canvas pixels, or null behind the eye. */
        const screen = (px, py, pz) => {
          v.set(px, py, pz).applyMatrix4(view);
          if (v.z >= 0 && camera !== ortho) return null;
          v.applyMatrix4(proj);
          return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * hgt];
        };
        const inside = (p) => p && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const segsMeet = (a, b, c, d) => { const d1 = cross(c, d, a); const d2 = cross(c, d, b); const d3 = cross(a, b, c); const d4 = cross(a, b, d); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); };
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        const inTri = (p, a, b, c) => { const s1 = cross(a, b, p); const s2 = cross(b, c, p); const s3 = cross(c, a, p); return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0); };
        /** Whether a triangle on the canvas meets the rectangle. */
        const meets = (a, b, c) => {
          if (inside(a) || inside(b) || inside(c)) return true;
          if (corners.some((q) => inTri(q, a, b, c))) return true;
          const edges = [[a, b], [b, c], [c, a]];
          for (let k = 0; k < 4; k++) { const q = corners[k]; const r = corners[(k + 1) % 4]; if (edges.some((e) => segsMeet(e[0], e[1], q, r))) return true; }
          return false;
        };
        const kept = (px, py, pz) => !clipPlanes.length || !clipPlanes.some((pl) => pl.distanceToPoint(v.set(px, py, pz)) < 0);
        const found = [];
        let started = performance.now();
        for (const id of shownIds()) {
          if (performance.now() - started > 15) { await new Promise((r) => setTimeout(r, 0)); started = performance.now(); camera.updateMatrixWorld(); }
          const box = boxOf(id);
          if (!box) continue;
          // The box's corners on the canvas first: an element whose box lies wholly outside the rectangle is not read.
          const pts = [];
          for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) pts.push(screen(cx, cy, cz));
          const front = pts.filter(Boolean);
          if (front.length === 8 && (Math.max(...front.map((p) => p[0])) < x0 || Math.min(...front.map((p) => p[0])) > x1 || Math.max(...front.map((p) => p[1])) < y0 || Math.min(...front.map((p) => p[1])) > y1)) continue;
          if (!front.length) continue;
          const list = meshes.byElement.get(id);
          let hit = false;
          for (let i = 0; i < list.length && !hit; i += 3) {
            const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
            const end = list[i + 1] + list[i + 2];
            if (batch.points) {
              for (let k = list[i + 1]; k < end && !hit; k++) { const q = index[k] * 3; if (kept(pos[q], pos[q + 1], pos[q + 2]) && inside(screen(pos[q], pos[q + 1], pos[q + 2]))) hit = true; }
              continue;
            }
            for (let k = list[i + 1]; k < end && !hit; k += 3) {
              const qa = index[k] * 3; const qb = index[k + 1] * 3; const qc = index[k + 2] * 3;
              if (!kept(pos[qa], pos[qa + 1], pos[qa + 2]) && !kept(pos[qb], pos[qb + 1], pos[qb + 2]) && !kept(pos[qc], pos[qc + 1], pos[qc + 2])) continue;
              const a = screen(pos[qa], pos[qa + 1], pos[qa + 2]); const b = screen(pos[qb], pos[qb + 1], pos[qb + 2]); const c = screen(pos[qc], pos[qc + 1], pos[qc + 2]);
              if (a && b && c && meets(a, b, c)) hit = true;
            }
          }
          if (hit) { const near = box.clampPoint(camera.position, new THREE.Vector3()); found.push({ id, point: near.toArray(), d: near.distanceTo(camera.position) }); }
        }
        found.sort((a, b) => a.d - b.d);
        return found.map((o) => ({ id: o.id, point: o.point }));
      }
      /**
       * Elements in the order the eye sees them now, the nearest first: by the point each was met at, else by its box. A list made
       * at one camera stays right after the camera has moved. @param {Array<{id: number, point?: number[]|null}>} items
       */
      function nearestFirst(items) {
        const eye = camera.position;
        const dist = (it) => { if (it.point) return eye.distanceTo(new THREE.Vector3().fromArray(it.point)); const b = boxOf(it.id); return b ? b.distanceToPoint(eye) : Infinity; };
        return items.map((it) => ({ it, d: dist(it) })).sort((a, b) => a.d - b.d).map((x) => x.it);
      }
      // ---- Markera med rektangel: the next drag draws a rectangle over the view instead of turning it ----------------------
      let boxMode = null; let dragBox = null;
      /**
       * Markera med rektangel on (`onBox(rect, add)` gets the rectangle in canvas pixels and whether Shift was held) or off (null):
       * while on, a drag draws the rectangle and the view does not turn. @param {((rect: number[], add: boolean) => void)|null} onBox
       */
      function setBoxMode(onBox) {
        boxMode = onBox || null;
        controls.enabled = !boxMode && nav === 'orbit';
        canvas.toggleAttribute('data-model-box-mode', !!boxMode);
        if (!boxMode && dragBox) { dragBox.el.remove(); dragBox = null; }
      }
      const onBoxDown = (ev) => {
        // Two fingers never mark: the second one gives the rectangle up (F878 a).
        if (dragBox && ev.pointerType === 'touch' && ev.pointerId !== dragBox.pointer) { onBoxCancel(); return; }
        if (!boxMode || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
        const r = canvas.getBoundingClientRect();
        const el = document.createElement('div');
        el.className = 'dm-model-dragbox';
        el.setAttribute('data-model-dragbox', '');
        container.appendChild(el);
        dragBox = { pointer: ev.pointerId, x: ev.clientX - r.left, y: ev.clientY - r.top, el, ox: canvas.offsetLeft, oy: canvas.offsetTop };
        try { canvas.setPointerCapture(ev.pointerId); } catch (_e) { /* a pointer made by a test cannot be captured */ }
        placeBox(dragBox.x, dragBox.y);
      };
      const placeBox = (x, y) => {
        const b = dragBox; if (!b) return;
        Object.assign(b.el.style, { left: (b.ox + Math.min(b.x, x)) + 'px', top: (b.oy + Math.min(b.y, y)) + 'px', width: Math.abs(x - b.x) + 'px', height: Math.abs(y - b.y) + 'px' });
      };
      const onBoxMove = (ev) => { if (!dragBox) return; const r = canvas.getBoundingClientRect(); placeBox(ev.clientX - r.left, ev.clientY - r.top); };
      const onBoxCancel = () => { if (dragBox) { dragBox.el.remove(); dragBox = null; } };
      const onBoxUp = (ev) => {
        if (!dragBox) return;
        const r = canvas.getBoundingClientRect();
        const b = dragBox; dragBox = null; b.el.remove();
        const x = ev.clientX - r.left; const y = ev.clientY - r.top;
        // A click without a drag chooses as a click does.
        if (Math.hypot(x - b.x, y - b.y) <= (ev.pointerType === 'touch' ? 10 : 4) || !boxMode) return;
        boxDragged = true;
        boxMode([b.x, b.y, x, y], !!ev.shiftKey);
      };
      let boxDragged = false;
      canvas.addEventListener('pointerdown', onBoxDown);
      canvas.addEventListener('pointermove', onBoxMove);
      canvas.addEventListener('pointerup', onBoxUp);
      canvas.addEventListener('pointercancel', onBoxCancel);
      /** The point under a point of the canvas becomes the centre the view turns about (a double click). Returns the element or null. */
      function pivotAt(x, y) {
        const id = pickAt(x, y);
        const p = id ? pointAt(x, y, id) : null;
        if (!p) return null;
        controls.target.copy(p);
        controls.update();
        schedule();
        return id;
      }
      // ---- drawing with the mouse (AD): a tool takes the clicks, and a sketch is drawn over the model ----------------------
      /** The tool that takes the clicks instead of the selection: {click(x, y, ev), move?(x, y, ev), key?(ev)}, or null. */
      let tool = null;
      /** The ray through a point of the canvas in the model's own coordinates (Z up): {origin, direction}, the direction a unit vector. */
      function rayIfc(x, y) {
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const o = raycaster.ray.origin; const d = raycaster.ray.direction;
        const a = toIfc(meshes.coordination, [o.x, o.y, o.z]);
        const b = toIfc(meshes.coordination, [o.x + d.x, o.y + d.y, o.z + d.z]);
        const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const n = Math.hypot(dir[0], dir[1], dir[2]) || 1;
        return { origin: a, direction: [dir[0] / n, dir[1] / n, dir[2] / n] };
      }
      /** Where a point in the model's own coordinates is on the canvas, in CSS pixels from its top left (the snap's mark). @param {number[]} p */
      function screenOf(p) {
        camera.updateMatrixWorld();
        const v = new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0])).project(camera);
        return [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height()];
      }
      /** The same for many points as the camera stands now, which is read once: a point, and its place in the view when it is known. @returns {(p: number[], v?: number[]) => number[]} */
      function screens() {
        camera.updateMatrixWorld(); const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements; const w = width(); const h = height();
        return (p, v = fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0])) => {
          const at = (/** @type {number} */ k) => m[k] * v[0] + m[k + 4] * v[1] + m[k + 8] * v[2] + m[k + 12]; const d = at(3);
          return [(at(0) / d + 1) / 2 * w, (1 - at(1) / d) / 2 * h];
        };
      }
      /** An element's feature edges (EdgesGeometry, 25°) as segment ends in the view's coordinates, read once (Mät i 3D, F622 a). */
      const featureEdges = new Map();
      function edgesOf(id) {
        if (featureEdges.has(id)) return featureEdges.get(id);
        const list = meshes.byElement.get(id);
        const pts = [];
        for (let i = 0; list && i < list.length; i += 3) {
          const batch = meshes.batches[list[i]];
          if (batch.points) continue;
          const pos = batch.positions; const index = batch.index;
          for (let k = list[i + 1], end = list[i + 1] + list[i + 2]; k < end; k++) { const v = index[k] * 3; pts.push(pos[v], pos[v + 1], pos[v + 2]); }
        }
        /** @type {Float32Array|Float64Array} */ let out = new Float32Array(0);
        if (pts.length) {
          // Counted from the element's first corner, so that one far away keeps its millimetres.
          const from = pts.slice(0, 3); const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pts.map((v, i) => v - from[i % 3]), 3));
          const e = new THREE.EdgesGeometry(g, 25);
          out = Float64Array.from(e.getAttribute('position').array, (v, i) => v + from[i % 3]);
          g.dispose(); e.dispose();
        }
        featureEdges.set(id, out);
        return out;
      }
      /**
       * Mät i 3D (F622 a, PLAN 28): the point under a point of the canvas on the element there, drawn to a corner of the element
       * within px pixels, else to a point on one of its edges, else where the ray meets its face (opts.snap false: the face always).
       * A corner or an edge behind the element's own front, or cut away by a section, is not taken.
       * @param {number} x @param {number} y @param {{snap?: boolean, px?: number}} [opts]
       * @returns {{at: number[], kind: 'corner'|'edge'|'face', id: number}|null} at in the model's own coordinates
       */
      function snapIn3d(x, y, opts = {}) {
        const id = pickAt(x, y);
        if (!id) return null;
        const p = pointAt(x, y, id);
        if (!p) return null;
        camera.updateMatrixWorld();
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const ray = raycaster.ray.clone();
        const perPixel = camera === ortho ? (ortho.top - ortho.bottom) / ortho.zoom / height() : 2 * Math.tan(persp.fov * Math.PI / 360) / height() * p.distanceTo(ray.origin);
        const reach = (opts.px || SNAP_3D_PX) * perPixel;
        const cut = (q) => clipPlanes.some((pl) => pl.distanceToPoint(q) < 0);
        // Seen: the element's own front, where the ray through the candidate first meets it, is not nearer the eye than the candidate.
        const seen = (q) => {
          const v = q.clone().project(camera);
          const front = pointAt((v.x + 1) / 2 * width(), (1 - v.y) / 2 * height(), id);
          return !front || front.distanceTo(ray.origin) >= q.distanceTo(ray.origin) - Math.max(reach, 0.005);
        };
        // Nearest the pointer by whole pixels, then nearest the eye: a corner straight behind another (the far side of a wall seen
        // head on) lies on the same pixel, and the near one is meant.
        const pick = (list) => {
          const px = (c) => Math.round(Math.sqrt(c.d) / perPixel);
          const depth = (c) => c.q.clone().sub(ray.origin).dot(ray.direction);
          list.sort((a, b) => px(a) - px(b) || depth(a) - depth(b));
          for (const c of list.slice(0, 8)) if (!cut(c.q) && seen(c.q)) return c.q;
          return null;
        };
        let at = p; let kind = /** @type {'corner'|'edge'|'face'} */ ('face');
        if (opts.snap !== false) {
          const seg = edgesOf(id);
          const a = new THREE.Vector3(); const b = new THREE.Vector3(); const onSeg = new THREE.Vector3();
          const corners = []; const edges = []; const r2 = reach * reach;
          for (let i = 0; i + 5 < seg.length; i += 6) {
            a.fromArray(seg, i); b.fromArray(seg, i + 3);
            for (const c of [a, b]) { const d = ray.distanceSqToPoint(c); if (d <= r2) corners.push({ q: c.clone(), d }); }
            const d = ray.distanceSqToSegment(a, b, undefined, onSeg);
            if (d <= r2) edges.push({ q: onSeg.clone(), d });
          }
          const corner = pick(corners);
          const edge = corner ? null : pick(edges);
          if (corner) { at = corner; kind = 'corner'; } else if (edge) { at = edge; kind = 'edge'; }
        }
        return { at: toIfc(meshes.coordination, [at.x, at.y, at.z]), kind, id };
      }
      /** The corner of an element nearest a point in the model's own coordinates, within reach metres; null when none is. */
      function cornerNear(id, p, reach) {
        const list = meshes.byElement.get(id);
        if (!list) return null;
        let best = reach * reach; let out = null;
        for (let i = 0; i < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; const pos = batch.positions; const index = batch.index;
          for (let k = list[i + 1], end = list[i + 1] + list[i + 2]; k < end; k++) {
            const v = index[k] * 3;
            const q = toIfc(meshes.coordination, [pos[v], pos[v + 1], pos[v + 2]]);
            const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
            if (d < best) { best = d; out = q; }
          }
        }
        return out;
      }
      const sketchLayer = new THREE.Group();
      sketchLayer.renderOrder = 10;
      scene.add(sketchLayer);
      const sketchLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.accent), depthTest: false, transparent: true });
      const sketchDash = new THREE.LineDashedMaterial({ color: new THREE.Color(tk.accent), depthTest: false, transparent: true, dashSize: 0.15, gapSize: 0.1 });
      const sketchPoint = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: 9, sizeAttenuation: false, depthTest: false, transparent: true });
      /**
       * Draws a sketch over the model, replacing the one before: lines through points and handles at points, in the model's own
       * coordinates, and Mät's dimensions as labels. @param {{lines?: number[][][], guides?: number[][][], handles?: number[][], labels?: Array<{at: number[], text: string, total?: boolean}>}} sketch
       */
      function setSketch(sketch) {
        while (sketchLayer.children.length) sketchLayer.children.pop().geometry.dispose();
        const at = (p) => fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0]);
        for (const line of (sketch && sketch.lines) || []) {
          if (!Array.isArray(line) || line.length < 2) continue;
          const g = new THREE.BufferGeometry().setFromPoints(line.map((p) => new THREE.Vector3(...at(p))));
          sketchLayer.add(new THREE.Line(g, sketchLine));
        }
        // The dashed lines a point is snapped along (an extension, a tracking), and the guide lines (P-541).
        for (const line of (sketch && sketch.guides) || []) {
          if (!Array.isArray(line) || line.length < 2) continue;
          const g = new THREE.BufferGeometry().setFromPoints(line.map((p) => new THREE.Vector3(...at(p))));
          const one = new THREE.Line(g, sketchDash); one.computeLineDistances(); sketchLayer.add(one);
        }
        const handles = (sketch && sketch.handles) || [];
        if (handles.length) sketchLayer.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(handles.map((p) => new THREE.Vector3(...at(p)))), sketchPoint));
        // Mät's dimensions over the canvas, placed again each time the view is drawn.
        sketchLabels = ((sketch && sketch.labels) || []).filter((l) => l && Array.isArray(l.at) && l.text);
        if (sketchLabels.length && !labelBox) {
          labelBox = document.createElement('div');
          labelBox.className = 'dm-model-dims';
          labelBox.setAttribute('aria-hidden', 'true');
          container.appendChild(labelBox);
        }
        if (labelBox) {
          labelBox.replaceChildren(...sketchLabels.map((l) => {
            const e = document.createElement('span');
            e.className = 'dm-model-dim';
            if (l.total) e.setAttribute('data-total', '');
            e.textContent = String(l.text);
            return e;
          }));
          placeLabels();
        }
        schedule();
      }
      /** @type {Array<{at: number[], text: string, total?: boolean}>} */ let sketchLabels = [];
      /** @type {HTMLElement|null} */ let labelBox = null;
      /**
       * The dimensions where their points are on the canvas now; one behind the camera is hidden, and so is one that would cover a
       * dimension already placed (the sums first), as a map leaves out labels that collide.
       */
      function placeLabels() {
        if (!labelBox) return;
        camera.updateMatrixWorld();
        const placed = [];
        const order = sketchLabels.map((l, i) => i).sort((a, b) => Number(!!sketchLabels[b].total) - Number(!!sketchLabels[a].total));
        for (const i of order) {
          const l = sketchLabels[i];
          const e = /** @type {HTMLElement} */ (labelBox.children[i]);
          if (!e) continue;
          const v = new THREE.Vector3(...fromIfc(meshes.coordination, [l.at[0], l.at[1], l.at[2] || 0])).project(camera);
          const x = (v.x + 1) / 2 * width(); const y = (1 - v.y) / 2 * height();
          e.style.left = `${Math.round(x)}px`;
          e.style.top = `${Math.round(y)}px`;
          const w = e.offsetWidth || 60; const hgt = e.offsetHeight || 18;
          const box = [x - w / 2, (l.total ? y + hgt / 2 : y - hgt / 2), w, hgt];
          const covers = placed.some((p) => box[0] < p[0] + p[2] && p[0] < box[0] + box[2] && box[1] < p[1] + p[3] && p[1] < box[1] + box[3]);
          e.hidden = v.z > 1 || v.z < -1 || covers;
          if (!e.hidden) placed.push(box);
        }
      }
      viewListeners.add(placeLabels);
      /** The dimensions the sketch shows now, as text (tests). */
      const sketchTexts = () => sketchLabels.map((l) => String(l.text));
      // ---- the steps not previewed yet (P-40, viz/model-draft): dashed edges, and the elements they change or remove in colour ----
      const draftLayer = new THREE.Group();
      draftLayer.renderOrder = 8;
      scene.add(draftLayer);
      const draftParts = new THREE.Group();
      scene.add(draftParts);
      const draftSize = Math.max(0.05, Math.min(0.3, focusRadius / 40));
      const draftLine = new THREE.LineDashedMaterial({ color: new THREE.Color(tk.accent), dashSize: draftSize, gapSize: draftSize * 0.6, depthTest: false, transparent: true });
      const draftPoint = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: 7, sizeAttenuation: false, depthTest: false, transparent: true });
      const draftMaterials = { changed: draftMaterial(tk.warn), removed: draftMaterial(tk.error) };
      // What the steps draw as solids (P-979, viz/draft-bodies), and the doors and windows in them, in tints of the accent.
      const draftFaces = { body: new THREE.MeshLambertMaterial(), fill: new THREE.MeshLambertMaterial() };
      for (const m of Object.values(draftFaces)) Object.assign(m, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const tintDraft = (now) => { draftFaces.body.color.set(now.background).lerp(new THREE.Color(now.accent), 0.2); draftFaces.fill.color.set(now.background).lerp(new THREE.Color(now.accent), 0.75); };
      tintDraft(tk);
      /** A colour laid over an element, see-through, above Färga efter's and under the choice's. @param {string} color */
      function draftMaterial(color) { return new THREE.MeshLambertMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }); }
      /** @type {any} */ let draftMoves = null;
      /**
       * Marks the steps of a change set not previewed yet, replacing those before; null clears them.
       * @param {{lines?: number[][][], points?: number[][], changed?: number[], removed?: number[], body?: number[], fill?: number[], moves?: Map<number, {at: (p: number[]) => number[], turn: number[]}>|null}|null} marks viz/model-draft's marksOf, with viz/draft-bodies' solids;
       *   moves: where elements of the model stand after the steps (data/wall-follow movers), in the model's own coordinates; the same map as before moves nothing
       * @returns {number} how many lines, points and coloured parts are drawn
       */
      function setDraft(marks) {
        while (draftLayer.children.length) draftLayer.children.pop().geometry.dispose();
        while (draftParts.children.length) dropPart(draftParts.children.pop());
        const m = marks || {};
        if ((m.moves || null) !== draftMoves) {
          draftMoves = m.moves || null; const inv = meshes.coordination && meshes.coordination.length === 16 ? invert4(meshes.coordination) : null;
          explode.place(draftMoves && new Map(Array.from(draftMoves, ([id, x]) => [id, { at: (p) => fromIfc(meshes.coordination, x.at(undone(inv, p))), turn: x.turn, turnAt: x.turnAt ? (p) => x.turnAt(undone(inv, p)) : undefined, over: x.over }])));
        }
        const at = (p) => new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0]));
        for (const key of ['body', 'fill']) {
          const flat = m[key] || []; if (!flat.length) continue;
          const pts = []; for (let i = 0; i + 2 < flat.length; i += 3) pts.push(at([flat[i], flat[i + 1], flat[i + 2]]));
          const geometry = new THREE.BufferGeometry().setFromPoints(pts); geometry.computeVertexNormals();
          draftLayer.add(new THREE.Mesh(geometry, draftFaces[key]));
        }
        for (const line of m.lines || []) {
          const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(line.map(at)), draftLine);
          l.computeLineDistances();
          draftLayer.add(l);
        }
        if ((m.points || []).length) draftLayer.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(m.points.map(at)), draftPoint));
        for (const key of ['changed', 'removed']) {
          const ids = (m[key] || []).filter((id) => meshes.byElement.has(id));
          if (ids.length) meshes.batches.forEach((b, no) => { const index = indexFor(meshes, no, ids); if (index.length) draftParts.add(drawnPart(no, index, draftMaterials[key], draftPoint)); });
        }
        const n = draftLayer.children.length + draftParts.children.length;
        if (n) canvas.setAttribute('data-model-draft', String(n)); else canvas.removeAttribute('data-model-draft');
        schedule();
        return n;
      }
      const markLayer = new THREE.Group();
      markLayer.renderOrder = 11;
      scene.add(markLayer);
      const markLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.warn), depthTest: false, transparent: true });
      const markPoint = new THREE.PointsMaterial({ color: new THREE.Color(tk.warn), size: 7, sizeAttenuation: false, depthTest: false, transparent: true });
      /**
       * Draws a viewpoint's lines over the model (BCF lines, as the measurements of a saved view), replacing those before, in the
       * model's own coordinates. Empty clears them. Returns how many were drawn.
       * @param {Array<{start_point: {x: number, y: number, z: number}, end_point: {x: number, y: number, z: number}}>} lines
       */
      function setLines(lines) {
        while (markLayer.children.length) markLayer.children.pop().geometry.dispose();
        const at = (p) => { const v = p ? [Number(p.x), Number(p.y), Number(p.z)] : []; return v.length === 3 && v.every(Number.isFinite) ? new THREE.Vector3(...fromIfc(meshes.coordination, v)) : null; };
        const ends = [];
        for (const l of Array.isArray(lines) ? lines : []) {
          const a = at(l && l.start_point); const b = at(l && l.end_point);
          if (!a || !b) continue;
          markLayer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), markLine));
          ends.push(a, b);
        }
        if (ends.length) markLayer.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(ends), markPoint));
        canvas.setAttribute('data-model-lines', String(ends.length / 2));
        schedule();
        return ends.length / 2;
      }
      /** The installations' flow and open ends (P-722, viz/model-flow). */
      const flow = modelFlow.create({ THREE, tokens: tk, place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      /** The insulation that parts only have in their material (P-1809, viz/model-shells). */
      shells = modelShells.create({ THREE, tokens: tk, place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      shells.group.visible = !explode.apart(); scene.add(shells.group); if (clipPlanes.length) shells.clip(clipPlanes); if (visibleIds) shells.show(visibleIds);
      /** The ground's colours by height, slope or difference (Väg 20, viz/terrain-color). */
      ground = terrainColor.create({ THREE, place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      ground.group.visible = !explode.apart(); scene.add(ground.group); if (clipPlanes.length) ground.clip(clipPlanes); if (visibleIds) ground.show(visibleIds);
      /** A road's line coloured by a check (P-1945, viz/line-strip): over the parts, so no filter hides it, and faintly through the ground where the line lies under it. */
      strip = terrainColor.create({ THREE, through: true, place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      strip.group.visible = !explode.apart(); scene.add(strip.group); if (clipPlanes.length) strip.clip(clipPlanes);
      flow.group.visible = !explode.apart();
      scene.add(flow.group);
      /** The sun's path on a day (P-970, viz/sun-path). */
      const sunPath = sunPaths.create({ THREE, tokens: () => theme.tokens(), place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      sunPath.group.visible = !explode.apart();
      scene.add(sunPath.group);
      /** Faces chosen one by one on an element (ui/bearbeta/face-colours). */
      const chosenFaces = modelFaces.create({ THREE, tokens: tk, place: (p) => fromIfc(meshes.coordination, p), changed: () => schedule() });
      chosenFaces.group.visible = !explode.apart();
      scene.add(chosenFaces.group);
      // ---- the model's grids (Rutnät, PLAN 27 d): dashed, with their tags in bubbles at both ends -------------------------------
      const gridLayer = new THREE.Group();
      gridLayer.renderOrder = 9;
      scene.add(gridLayer);
      const gridLine = new THREE.LineDashedMaterial({ color: new THREE.Color(tk.muted), dashSize: 0.8, gapSize: 0.3, depthTest: false, transparent: true, opacity: 0.7 });
      const wholeLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.accent), depthTest: false, transparent: true }); const otherLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.muted), depthTest: false, transparent: true });
      /** @type {Array<{at: number[], text: string, from?: number[]}>} */ let gridTags = [];
      /** @type {HTMLElement|null} */ let gridBox = null; /** Where the bubbles stand now: [x, y, width, height]. @type {number[][]} */ let gridPlaces = [];
      /**
       * Draws the grids' axes over the model, replacing those before: each a dashed line through its points in the model's own
       * coordinates (Z up, at its storey's height; an arc of a radial grid by its points sampled along it) and its tag in a bubble at
       * both ends, once on a closed circle. Empty clears them. Returns how many were drawn. A line with `solid` (accent or muted) is
       * drawn whole in that colour, with its `marks` in bubbles: an alignment and its stations, a space boundary (ui/bearbeta/detail-sections).
       * @param {Array<{tag?: string, pts: number[][], solid?: string, marks?: Array<{at: number[], text: string}>}>} lines
       */
      function setGrids(lines) {
        while (gridLayer.children.length) gridLayer.children.pop().geometry.dispose();
        gridTags = [];
        for (const l of Array.isArray(lines) ? lines : []) {
          if (!l || !Array.isArray(l.pts) || l.pts.length < 2) continue;
          const ends = [l.pts[0], l.pts[l.pts.length - 1]];
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.pts.map((p) => new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0])))), l.solid === 'accent' ? wholeLine : l.solid ? otherLine : gridLine);
          if (l.marks) gridTags.push(...l.marks);
          line.computeLineDistances();
          gridLayer.add(line);
          const closed = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1], (ends[1][2] || 0) - (ends[0][2] || 0)) < 1e-9;
          // from: the point of the line next to the end, which says which way a tag that would cover another moves.
          if (l.tag) gridTags.push(...(closed ? [{ at: ends[0] }] : [{ at: ends[0], from: l.pts[1] }, { at: ends[1], from: l.pts[l.pts.length - 2] }]).map((x) => Object.assign(x, { text: String(l.tag) })));
        }
        if (gridTags.length && !gridBox) {
          gridBox = document.createElement('div');
          gridBox.className = 'dm-model-dims';
          gridBox.setAttribute('aria-hidden', 'true');
          container.appendChild(gridBox);
        }
        if (gridBox) {
          gridBox.replaceChildren(...gridTags.map((x) => { const e = document.createElement('span'); e.className = 'dm-model-grid-tag'; e.textContent = x.text; return e; }));
          placeGridTags(); placeDimTags();
        }
        canvas.setAttribute('data-model-grids', String(gridLayer.children.length));
        schedule();
        return gridLayer.children.length;
      }
      /** How many times its own size a grid's tag may move out along its line to be free of another. */
      const TAG_STEPS = 3;
      /** The grids' bubbles where their points are on the canvas now, none over another (moved out along its line, else hidden); one behind the camera is hidden. */
      function placeGridTags() {
        if (!gridBox) return;
        camera.updateMatrixWorld();
        const placed = gridPlaces = /** @type {number[][]} */ ([]);
        gridTags.forEach((x, i) => {
          const e = /** @type {HTMLElement} */ (gridBox.children[i]);
          if (!e) return;
          const v = new THREE.Vector3(...fromIfc(meshes.coordination, [x.at[0], x.at[1], x.at[2] || 0])).project(camera);
          const px = (v.x + 1) / 2 * width(); const py = (1 - v.y) / 2 * height();
          e.style.left = `${Math.round(px)}px`; e.style.top = `${Math.round(py)}px`;
          const out = v.z > 1 || v.z < -1;
          e.hidden = out;
          if (out) return;
          // Its own size: a tag is as wide as its text. One that would cover another moves out along its line, a few steps at most.
          const w = (e.offsetWidth || 22) + 2; const hg = (e.offsetHeight || 22) + 2;
          const covers = (cx, cy) => placed.some((p) => Math.abs(p[0] - cx) < (p[2] + w) / 2 && Math.abs(p[1] - cy) < (p[3] + hg) / 2);
          let cx = px; let cy = py; let free = !covers(cx, cy);
          if (!free && x.from) {
            const f = new THREE.Vector3(...fromIfc(meshes.coordination, [x.from[0], x.from[1], x.from[2] || 0])).project(camera);
            const dx = px - (f.x + 1) / 2 * width(); const dy = py - (1 - f.y) / 2 * height(); const l = Math.hypot(dx, dy);
            if (l > 1 && f.z <= 1 && f.z >= -1) {
              // As far as it takes to be past the last along the line's own direction on the screen.
              const step = Math.min(Math.abs(dx) > 1e-6 ? w * l / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? hg * l / Math.abs(dy) : Infinity);
              for (let i = 1; i <= TAG_STEPS && !free; i++) { cx = px + dx / l * step * i; cy = py + dy / l * step * i; free = !covers(cx, cy); }
            }
          }
          e.hidden = !free;
          if (!free) return;
          e.style.left = `${Math.round(cx)}px`; e.style.top = `${Math.round(cy)}px`;
          placed.push([cx, cy, w, hg]);
        });
      }
      viewListeners.add(placeGridTags);
      // ---- the model's dimensions (IfcAnnotation DIMENSION, F623 a): solid lines with their lengths, as Mät draws a measurement ---
      const dimLayer = new THREE.Group();
      dimLayer.renderOrder = 9;
      scene.add(dimLayer);
      const dimLine = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.text), depthTest: false, transparent: true, opacity: 0.85 });
      const dimChosen = new THREE.LineBasicMaterial({ color: new THREE.Color(tk.accent), depthTest: false, transparent: true });
      /** @type {Array<{id: number|undefined, pts: number[][], dots?: boolean}>} */ let dimLines = [];
      const dimDot = new THREE.PointsMaterial({ color: new THREE.Color(tk.text), size: 6, sizeAttenuation: false, depthTest: false, transparent: true, opacity: 0.85 }); const dimDotChosen = new THREE.PointsMaterial({ color: new THREE.Color(tk.accent), size: 8, sizeAttenuation: false, depthTest: false, transparent: true });
      const paintDims = () => dimLayer.children.forEach((l, i) => { const on = dimLines[i].id !== undefined && chosenIds.includes(dimLines[i].id); l.material = dimLines[i].dots ? (on ? dimDotChosen : dimDot) : on ? dimChosen : dimLine; });
      /** @type {Array<{at: number[], text: string, id?: number, over?: boolean}>} */ let dimTags = [];
      /** @type {HTMLElement|null} */ let dimBox = null;
      /**
       * Draws the model's dimensions, replacing those before: each a line through its points in the model's own coordinates (Z up)
       * and its labels (a stretch's length at its middle, written by the caller in the person's language). Returns how many.
       * One with its STEP id is chosen by a click within a few pixels of its line (P-477).
       * One of `dots` is its points, each by itself, and a label `over` stands over its point and gives way to one placed before it.
       * @param {Array<{id?: number, pts: number[][], dots?: boolean, labels?: Array<{at: number[], text: string, over?: boolean}>}>} dims
       * @param {Array<{id: number, at: number[], text: string}>} [names] words at elements of the model, in the middle of their shape, such as a sign's code: only where the element is shown, and none over another
       */
      function setDimensions(dims, names = []) {
        while (dimLayer.children.length) dimLayer.children.pop().geometry.dispose();
        dimTags = []; dimLines = [];
        for (const d of Array.isArray(dims) ? dims : []) {
          if (!d || !Array.isArray(d.pts) || d.pts.length < (d.dots ? 1 : 2)) continue;
          const shape = new THREE.BufferGeometry().setFromPoints(d.pts.map((p) => new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0]))));
          dimLayer.add(d.dots ? new THREE.Points(shape, dimDot) : new THREE.Line(shape, dimLine));
          dimLines.push({ id: d.id, pts: d.pts, dots: !!d.dots });
          for (const l of d.labels || []) if (l && Array.isArray(l.at) && l.text) dimTags.push(Object.assign({ at: l.at, text: String(l.text) }, l.over ? { over: true } : {}));
        }
        dimTags.push(...names);
        if (dimTags.length && !dimBox) {
          dimBox = document.createElement('div');
          dimBox.className = 'dm-model-dims';
          dimBox.setAttribute('aria-hidden', 'true');
          container.appendChild(dimBox);
        }
        if (dimBox) {
          dimBox.replaceChildren(...dimTags.map((x) => { const e = document.createElement('span'); e.className = 'dm-model-dim'; if (x.id !== undefined) e.setAttribute('data-model-name-of', String(x.id)); e.textContent = x.text; return e; }));
          placeDimTags();
        }
        paintDims();
        canvas.setAttribute('data-model-dimensions', String(dimLayer.children.length));
        schedule();
        return dimLayer.children.length;
      }
      /** The dimensions' lengths where their middles are on the canvas now; one behind the camera is hidden. A name (a sign's code) that a station's bubble would cover stands over or under it, else beside it. */
      function placeDimTags() {
        if (!dimBox) return;
        camera.updateMatrixWorld();
        const named = /** @type {number[][]} */ ([]); const seen = visibleIds && dimTags.some((x) => x.id !== undefined) ? new Set(visibleIds) : null;
        dimTags.forEach((x, i) => {
          const e = /** @type {HTMLElement} */ (dimBox.children[i]);
          if (!e) return;
          const box = x.id !== undefined ? boxOf(x.id) : null;
          const v = (box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(...fromIfc(meshes.coordination, [x.at[0], x.at[1], x.at[2] || 0]))).project(camera);
          const [px, py] = [Math.round((v.x + 1) / 2 * width()), Math.round((1 - v.y) / 2 * height())];
          e.style.left = `${px}px`; e.style.top = `${py}px`;
          e.hidden = v.z > 1 || v.z < -1;
          if (x.over && !e.hidden) { const box = [px, py - 16, x.text.length * 8 + 12, 20]; e.hidden = named.some((p) => Math.abs(p[0] - box[0]) < (p[2] + box[2]) / 2 && Math.abs(p[1] - box[1]) < (p[3] + box[3]) / 2); if (!e.hidden) { e.style.top = `${box[1]}px`; named.push(box); } return; }
          if (x.id === undefined || e.hidden) return;
          const size = [x.text.length * 8 + 12, 20]; const covers = (/** @type {number[]} */ q, /** @type {number[][]} */ all) => all.some((p) => Math.abs(p[0] - q[0]) < (p[2] + size[0]) / 2 && Math.abs(p[1] - q[1]) < (p[3] + size[1]) / 2);
          e.hidden = (!!seen && !seen.has(x.id)) || covers([px, py], named); if (e.hidden) return;
          const under = gridPlaces.find((p) => covers([px, py], [p])); const at = !under ? [px, py] : [[px, under[1] - (under[3] + size[1]) / 2], [px, under[1] + (under[3] + size[1]) / 2], [under[0] - (under[2] + size[0]) / 2, py], [under[0] + (under[2] + size[0]) / 2, py]].find((q) => !covers(q, gridPlaces) && !covers(q, named));
          e.hidden = !at; if (!at) return;
          e.style.left = `${Math.round(at[0])}px`; e.style.top = `${Math.round(at[1])}px`; named.push([at[0], at[1], size[0], size[1]]);
        });
      }
      viewListeners.add(placeDimTags);
      /** The model's dimension whose line runs within 6 pixels of a point of the canvas, by its STEP id; null when none does. */
      function dimensionAt(x, y) {
        let best = null; let dist = 6;
        camera.updateMatrixWorld();
        for (const d of dimLines) {
          if (d.id === undefined) continue;
          const at = d.pts.map((p) => { const v = new THREE.Vector3(...fromIfc(meshes.coordination, [p[0], p[1], p[2] || 0])).project(camera); return [(v.x + 1) / 2 * width(), (1 - v.y) / 2 * height(), v.z]; });
          for (let i = d.dots ? 0 : 1; i < at.length; i++) {
            const [a, b] = d.dots ? [at[i], at[i]] : [at[i - 1], at[i]];
            if (Math.abs(a[2]) > 1 || Math.abs(b[2]) > 1) continue;
            const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len2 = dx * dx + dy * dy;
            const k = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0;
            const near = Math.hypot(a[0] + k * dx - x, a[1] + k * dy - y);
            if (near <= dist) { dist = near; best = d.id; }
          }
        }
        return best;
      }
      /** The grids' bubbles shown now (tests). */
      const gridTagsShown = () => (gridBox ? Array.from(gridBox.children).filter((e) => !(/** @type {HTMLElement} */ (e)).hidden).length : 0);
      // ---- the plan at the model's place (PLAN 25 step 8 P1 d, data/plan-site): its height volumes and the ground ----------------
      const siteLayer = new THREE.Group();
      scene.add(siteLayer);
      const clearSite = () => { while (siteLayer.children.length) { const c = siteLayer.children.pop(); c.geometry.dispose(); if (c.material.map) c.material.map.dispose(); c.material.dispose(); } };
      /**
       * Draws the plan at the model's place over the model, replacing what was drawn before: each volume from its bottom to its top
       * in the plan's colour, translucent, the ground as a grid of heights, and a picture on the model's own terrain (its triangles
       * with each corner's place in the image, 0–1 to the east and north), and the map layers' outlines as lines, all in the model's own coordinates
       * (Z up). None is chosen by a click nor counted when the view fits. Null clears it.
       * @param {{volumes?: Array<{rings: number[][][], bottom: number, top: number, color?: string|null}>, ground?: {x0: number, y0: number, x1: number, y1: number, n: number, z: number[]}|null, picture?: {points: number[], triangles: number[], uv: Float32Array, image: HTMLImageElement}|null, lines?: Array<{kind: string, points: number[][]}>}|null} site
       * @returns {{volumes: number, ground: boolean, picture: boolean, lines: number}}
       */
      function setSite(site) {
        clearSite();
        const shown = { volumes: 0, ground: false, picture: false, lines: 0 };
        const m = meshes.coordination;
        const toView = (geometry) => {
          const pos = geometry.attributes.position;
          for (let k = 0; k < pos.count; k++) { const p = fromIfc(m, [pos.getX(k), pos.getY(k), pos.getZ(k)]); pos.setXYZ(k, p[0], p[1], p[2]); }
          pos.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingSphere();
          return geometry;
        };
        const pts = (r) => r.slice(0, -1).map((p) => new THREE.Vector2(p[0], p[1]));
        for (const v of (site && site.volumes) || []) {
          if (!(v.top > v.bottom) || !v.rings || !v.rings[0] || v.rings[0].length < 4) continue;
          const shape = new THREE.Shape(pts(v.rings[0]));
          for (const hole of v.rings.slice(1)) shape.holes.push(new THREE.Path(pts(hole)));
          const g = new THREE.ExtrudeGeometry(shape, { depth: v.top - v.bottom, bevelEnabled: false });
          g.translate(0, 0, v.bottom);
          toView(g);
          const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: new THREE.Color().setStyle(v.color || tk.muted, THREE.SRGBColorSpace), transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
          mesh.renderOrder = 6;
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: new THREE.Color(theme.tokens().text), userData: { token: 'text' }, transparent: true, opacity: 0.45 }));
          edges.renderOrder = 7;
          siteLayer.add(mesh, edges);
          shown.volumes++;
        }
        const gr = site && site.ground;
        if (gr && gr.n >= 2 && gr.z && gr.z.length === gr.n * gr.n) {
          // PlaneGeometry's vertices run row by row from the top (north), left to right, as the grid.
          const g = new THREE.PlaneGeometry(1, 1, gr.n - 1, gr.n - 1);
          const pos = g.attributes.position;
          for (let k = 0; k < pos.count; k++) { const i = k % gr.n; const j = Math.floor(k / gr.n); pos.setXYZ(k, gr.x0 + (gr.x1 - gr.x0) * i / (gr.n - 1), gr.y1 - (gr.y1 - gr.y0) * j / (gr.n - 1), gr.z[k]); }
          toView(g);
          const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: new THREE.Color(theme.tokens().grid), userData: { token: 'grid' }, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
          mesh.renderOrder = 5;
          siteLayer.add(mesh);
          shown.ground = true;
        }
        const pic = site && site.picture;
        if (pic && pic.triangles.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pic.points), 3));
          g.setAttribute('uv', new THREE.BufferAttribute(pic.uv, 2));
          g.setIndex(pic.triangles);
          const map = new THREE.Texture(pic.image);
          map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
          // The picture as it is, just in front of the terrain it lies on, and cut with it by a section.
          siteLayer.add(new THREE.Mesh(toView(g), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: clipPlanes.length ? clipPlanes : null })));
          shown.picture = true;
        }
        for (const building of [false, true]) {
          const ends = [];
          for (const l of (site && site.lines) || []) if ((l.kind === 'building') === building) { shown.lines++; for (let k = 1; k < l.points.length; k++) ends.push(...fromIfc(m, l.points[k - 1]), ...fromIfc(m, l.points[k])); }
          if (!ends.length) continue;
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ends, 3));
          const drawn = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(theme.tokens()[building ? 'muted' : 'text']), userData: { token: building ? 'muted' : 'text' }, clippingPlanes: clipPlanes.length ? clipPlanes : null }));
          drawn.renderOrder = 7; siteLayer.add(drawn);
        }
        canvas.setAttribute('data-model-site-lines', String(shown.lines));
        canvas.toggleAttribute('data-model-site-picture', shown.picture);
        canvas.setAttribute('data-model-site', `${shown.volumes} ${shown.ground ? 'ground' : 'flat'}`);
        if (!site) canvas.removeAttribute('data-model-site');
        schedule();
        return shown;
      }
      // ---- the rooms (IfcSpace, B-189): hidden unless chosen, coloured or shown by the view's choice -----------------------------
      // (the rooms' state is declared with the choice, above)
      const roomMaterials = new Map();
      const roomMaterial = (color, edges) => {
        const key = color + (edges ? ' edges' : '');
        let m = roomMaterials.get(key);
        if (!m) {
          m = edges ? new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.8, clippingPlanes: clipPlanes.length ? clipPlanes : null })
            : new THREE.MeshLambertMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clipPlanes.length ? clipPlanes : null });
          roomMaterials.set(key, m);
        }
        return m;
      };
      /** Draws the rooms again as the mode, the choice and the colours say: a chosen or coloured room filled and edged in its colour. */
      function drawRooms() {
        while (roomLayer.children.length) roomLayer.children.pop();
        let shown = 0;
        for (const [id, r] of rooms) {
          const color = roomsMarked.has(id) ? tk.accent : roomColors.get(id) || (roomMode === 'hidden' ? null : tk.muted);
          if (!color) continue;
          const own = roomsMarked.has(id) || roomColors.has(id);
          if (own || roomMode === 'fill') { const mesh = new THREE.Mesh(r.geometry, roomMaterial(color, false)); mesh.renderOrder = 8; mesh.userData.room = id; roomLayer.add(mesh); }
          const edges = new THREE.LineSegments(r.edges, roomMaterial(color, true)); edges.renderOrder = 9; roomLayer.add(edges);
          shown++;
        }
        canvas.setAttribute('data-model-rooms', `${rooms.size} ${roomMode} ${shown}`);
        schedule();
        return shown;
      }
      /** One room's shape in the view's coordinates, with its edges and its box; null for a room without a form. @param {any} r */
      function roomBody(r) {
        if (!r || !Array.isArray(r.pos) || !Array.isArray(r.ix) || !r.ix.length) return null;
        const pos = new Float32Array(r.pos.length);
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        for (let k = 0; k < r.pos.length; k += 3) {
          const p = fromIfc(meshes.coordination, [r.pos[k], r.pos[k + 1], r.pos[k + 2]]);
          pos[k] = p[0]; pos[k + 1] = p[1]; pos[k + 2] = p[2];
          for (let a = 0; a < 3; a++) { if (p[a] < min[a]) min[a] = p[a]; if (p[a] > max[a]) max[a] = p[a]; }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geometry.setIndex(r.ix.slice());
        geometry.computeVertexNormals(); geometry.computeBoundingSphere();
        return { geometry, edges: new THREE.EdgesGeometry(geometry, 25), box: { min, max } };
      }
      /**
       * The rooms' shapes (engines/ifc `spaces` with `solid`: x, y, z in the model's own coordinates and triangles), replacing those
       * given before; they are drawn only when chosen, coloured or shown by setRoomMode. Returns how many were read.
       * @param {Array<{id: number, pos?: number[], ix?: number[]}>|null} list
       */
      function setRooms(list) {
        for (const r of rooms.values()) { r.geometry.dispose(); r.edges.dispose(); }
        rooms.clear();
        for (const r of list || []) { const body = roomBody(r); if (body) rooms.set(Number(r.id), body); }
        roomsMarked = new Set(chosenIds.filter((id) => rooms.has(id)));
        roomColors = new Map();
        for (const g of colorGroups) for (const id of g.ids || []) if (g.color && rooms.has(id)) roomColors.set(id, g.color);
        drawRooms();
        return rooms.size;
      }
      /** How the rooms show when nothing marks them: 'hidden' (the default), 'fill' or 'edges'. @param {string} mode */
      function setRoomMode(mode) {
        roomMode = mode === 'fill' || mode === 'edges' ? mode : 'hidden';
        return drawRooms();
      }
      /** The room a ray through a point of the canvas meets first, when rooms are drawn filled there; null otherwise. */
      function roomAt(x, y) {
        const fills = roomLayer.children.filter((c) => c.userData && c.userData.room);
        if (!fills.length) return null;
        raycaster.setFromCamera(new THREE.Vector2(x / width() * 2 - 1, 1 - y / height() * 2), camera);
        const hit = raycaster.intersectObjects(fills, false).find((h) => !clipPlanes.some((pl) => pl.distanceToPoint(h.point) < 0));
        return hit ? hit.object.userData.room : null;
      }
      // Linked models (data/model-links): other models drawn faint beside this one, neither picked nor counted when the view fits.
      const linkLayer = new THREE.Group();
      scene.add(linkLayer);
      function clearLinks() {
        while (linkLayer.children.length) { const c = linkLayer.children.pop(); c.geometry.dispose(); }
        while (linkMaterials.length) linkMaterials.pop().dispose();
      }
      /**
       * Draws linked models' meshes (as meshesOf gives them) where their own coordinates put them in this model's: each is moved by
       * this model's coordination matrix after its own is undone. They are grey and see-through, under the section as the model is.
       * Replaces what was drawn before; an empty list clears it.
       * @param {Array<{meshes: any}>|null} links @returns {number} the number of models drawn
       */
      function setLinks(links) {
        clearLinks();
        const host = new THREE.Matrix4();
        if (meshes.coordination && meshes.coordination.length === 16) host.fromArray(meshes.coordination);
        let shown = 0;
        for (const link of links || []) {
          const m = link && link.meshes;
          if (!m || !Array.isArray(m.batches)) continue;
          const own = new THREE.Matrix4();
          if (m.coordination && m.coordination.length === 16) own.fromArray(m.coordination);
          const place = host.clone().multiply(own.invert());
          const material = new THREE.MeshLambertMaterial({ color: new THREE.Color().setStyle(tk.muted, THREE.SRGBColorSpace), transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clipPlanes.length ? clipPlanes : null });
          linkMaterials.push(material);
          for (const b of m.batches) {
            if (b.points || !b.index || !b.index.length) continue;
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(modelExplode.near(b.positions, b.origin), 3));
            geometry.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
            geometry.setIndex(new THREE.BufferAttribute(b.index, 1));
            const mesh = new THREE.Mesh(geometry, material);
            mesh.matrixAutoUpdate = false;
            mesh.matrix.copy(b.origin ? place.clone().multiply(new THREE.Matrix4().makeTranslation(...b.origin)) : place);
            mesh.renderOrder = 4;
            linkLayer.add(mesh);
          }
          shown++;
        }
        canvas.setAttribute('data-model-links', String(shown));
        if (!shown) canvas.removeAttribute('data-model-links');
        schedule();
        return shown;
      }
      // Another version's elements drawn into this one (Jämför versioner: what a version added, over the version it came from).
      const overlayLayer = new THREE.Group();
      scene.add(overlayLayer);
      /** The box of each element drawn in, for fitOverlay. */
      const overlayBoxes = new Map();
      function clearOverlay() {
        overlayBoxes.clear();
        while (overlayLayer.children.length) overlayLayer.children.pop().geometry.dispose();
        while (overlayMaterials.length) overlayMaterials.pop().dispose();
      }
      /**
       * Draws some elements of another model's meshes (as meshesOf gives them) into this view, each group in its colour, where that
       * model's own coordinates put them in this one's (as setLinks); they are neither picked nor counted when the view fits. Replaces
       * what was drawn before; null or an empty list clears it. `rooms` are the group's rooms, whose shapes the meshes leave out
       * (engines/ifc `spaces` with `solid`): drawn see-through with their edges, as this model's own rooms are (P-282).
       * @param {Array<{meshes: any, color: string, ids: number[], rooms?: Array<{id: number, pos: number[], ix: number[]}>}>|null} groups
       * @returns {number} the number of elements drawn
       */
      function setOverlay(groups) {
        clearOverlay();
        const host = new THREE.Matrix4();
        if (meshes.coordination && meshes.coordination.length === 16) host.fromArray(meshes.coordination);
        let shown = 0;
        for (const g of groups || []) {
          shown += drawOverlayRooms(g);
          const m = g && g.meshes;
          if (!m || !Array.isArray(m.batches) || !m.byElement || !(g.ids || []).length) continue;
          const own = new THREE.Matrix4();
          if (m.coordination && m.coordination.length === 16) own.fromArray(m.coordination);
          const place = host.clone().multiply(own.invert());
          const material = new THREE.MeshLambertMaterial({ color: new THREE.Color().setStyle(g.color, THREE.SRGBColorSpace), transparent: true, opacity: 0.9, side: THREE.DoubleSide, clippingPlanes: clipPlanes.length ? clipPlanes : null });
          overlayMaterials.push(material);
          for (const id of g.ids) {
            if (!m.byElement.has(id)) continue;
            shown++;
            const st = m.stats && m.stats.get(id);
            if (!st) continue;
            const box = new THREE.Box3(new THREE.Vector3().fromArray(st.min), new THREE.Vector3().fromArray(st.max)).applyMatrix4(place);
            overlayBoxes.set(id, { min: box.min.toArray(), max: box.max.toArray() });
          }
          m.batches.forEach((b, no) => {
            if (b.points || !b.index || !b.index.length) return;
            const index = indexFor(m, no, g.ids);
            if (!index.length) return;
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(modelExplode.near(b.positions, b.origin), 3));
            geometry.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
            geometry.setIndex(new THREE.BufferAttribute(index, 1));
            const mesh = new THREE.Mesh(geometry, material);
            mesh.matrixAutoUpdate = false;
            mesh.matrix.copy(b.origin ? place.clone().multiply(new THREE.Matrix4().makeTranslation(...b.origin)) : place);
            mesh.renderOrder = 3;
            overlayLayer.add(mesh);
          });
        }
        canvas.setAttribute('data-model-overlay', String(shown));
        if (!shown) canvas.removeAttribute('data-model-overlay');
        schedule();
        return shown;
      }
      /** The rooms of a group drawn in (setOverlay), given in the model's own coordinates. @param {any} g @returns {number} */
      function drawOverlayRooms(g) {
        let n = 0;
        for (const r of (g && g.rooms) || []) {
          const body = roomBody(r);
          if (!body) continue;
          const mesh = new THREE.Mesh(body.geometry, roomMaterial(g.color, false)); mesh.renderOrder = 8; overlayLayer.add(mesh);
          const edges = new THREE.LineSegments(body.edges, roomMaterial(g.color, true)); edges.renderOrder = 9; overlayLayer.add(edges);
          overlayBoxes.set(Number(r.id), body.box);
          n++;
        }
        return n;
      }
      /** Aims the camera at an element drawn in from the other version. @param {number} id @returns {boolean} whether it is drawn */
      function fitOverlay(id) {
        if (!overlayBoxes.has(id)) return false;
        fit([id], undefined, overlayBoxes);
        return true;
      }
      /**
       * Aims the camera at points in the model's coordinates; `top` straight from above, in parallel, as a plan.
       * @param {number[][]} points @param {{top?: boolean}} [opts]
       */
      function fitPoints(points, opts = {}) {
        const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
        for (const p of points) { const q = fromIfc(meshes.coordination, p); for (let k = 0; k < 3; k++) { if (q[k] < min[k]) min[k] = q[k]; if (q[k] > max[k]) max[k] = q[k]; } }
        if (!Number.isFinite(min[0])) return false;
        const from = opts.towards || VIEWS[opts.top ? 'top' : opts.view];
        if (from) setProjection('orthographic');
        fit([-1], from ? fromIfcDir(meshes.coordination, from) : undefined, new Map([[-1, { min, max }]]));
        return true;
      }
      // A click that did not drag selects what is under the pointer, or goes to the tool.
      let downAt = null;
      /** The fingers on the view: two turn or zoom it, and lifting them chooses nothing and gives no point. */
      const fingers = new Set();
      const onDown = (ev) => { if (ev.isPrimary) fingers.clear(); fingers.add(ev.pointerId); downAt = fingers.size > 1 ? null : [ev.clientX, ev.clientY]; };
      const onCancel = (ev) => { fingers.delete(ev.pointerId); downAt = null; };
      /** A finger rolls some pixels where a mouse stands still. */
      const still = (ev) => !!downAt && Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) <= (ev.pointerType === 'touch' ? 10 : 4);
      /** What a click at a point chooses, with every element under it; a dimension of the model has no such list. @param {number} x @param {number} y @returns {{id: any, stack: any[]|null}} */
      function clickedAt(x, y) {
        // A dimension of the model is drawn over everything, and so it is taken first; it is no element of the list.
        const dim = dimensionAt(x, y); if (dim !== null) return { id: dim, stack: null };
        // Read from the elements' own triangles, never from a picture drawn for it, which holds a large model's page (P-609).
        const stack = elementsAt(x, y).filter((e) => largeEnough(e.id));
        return { id: stack.length ? stack[0].id : roomAt(x, y), stack };
      }
      const onUp = (ev) => {
        fingers.delete(ev.pointerId);
        if (boxDragged) { boxDragged = false; downAt = null; return; }
        // A right click and a finger held still are the menu's (ui/bearbeta/view-menu), which chooses what lies there itself.
        if (sight.took() || (options.menuTook && options.menuTook())) { downAt = null; return; }
        if (!still(ev)) { downAt = null; return; }
        downAt = null;
        const box = canvas.getBoundingClientRect();
        if (tool) { tool.click(ev.clientX - box.left, ev.clientY - box.top, ev); return; }
        const x = ev.clientX - box.left; const y = ev.clientY - box.top;
        const { id, stack } = clickedAt(x, y);
        if (!stack) { select([id]); if (options.onSelect) options.onSelect(id, {}); return; }
        // The chooser decides what is marked: the element on top, and every element under the point listed (Markera's list).
        if (options.onSelect) options.onSelect(id, Object.assign({ stack, toggle: !!(ev.shiftKey || ev.ctrlKey || ev.metaKey) }, id ? {} : { at: [x, y] }));
        else select(id ? [id] : []);
      };
      const onToolMove = (ev) => { if (!tool || !tool.move || ev.buttons) return; const box = canvas.getBoundingClientRect(); tool.move(ev.clientX - box.left, ev.clientY - box.top, ev); };
      const onToolKey = (ev) => { if (tool && tool.key) tool.key(ev); };
      // A finger held still with a tool in hand aims (viz/sight).
      const sight = sights.attach(container, { surface: () => canvas, tool: () => (tool && tool.click && !boxMode && nav === 'orbit' && (!tool.aims || tool.aims()) ? tool : null) });
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('pointermove', onToolMove);
      canvas.addEventListener('keydown', onToolKey);
      // An interactive view: a double click sets the centre to turn about, and the keys move the camera while the view has focus.
      // The holder may take it first (going into a whole, ui/bearbeta/whole-mode): true when it did, or a promise of it.
      const onDouble = (ev) => {
        const box = canvas.getBoundingClientRect(); const at = [ev.clientX - box.left, ev.clientY - box.top]; const taken = !tool && options.onDouble ? options.onDouble() : false;
        if (taken && typeof taken.then === 'function') taken.then((yes) => { if (!yes && !destroyed) pivotAt(at[0], at[1]); }, (err) => D.log('model-draw', err));
        else if (!taken) pivotAt(at[0], at[1]);
      };
      // ---- walking and flying (F-V): the camera at eye height over the floor below it, or free ---------------------------
      /** Eye height over the floor in metres, and the speeds in metres a second (walking; Shift runs; flying). */
      const EYE = 1.6; const WALK = 1.4; const RUN = 4; const FLY = 6;
      let nav = 'orbit'; let yaw = 0; let pitch = 0; let loop = 0; let last = 0;
      const keys = new Set();
      /** The body that walks: what stops it and the floor below it (P-439, viz/model-walk). */
      const walker = modelWalk.create({ solid: () => solid, visible: () => visibleIds, cut: () => cutPlanes(), eye: EYE });
      /** The floor under a point of the scene: the highest surface below its head height, or null. */
      const floorUnder = (p) => walker.floor([p.x, p.y, p.z], 0.5);
      /**
       * The middle of what is shown on the ground, for a walk that starts outside: the median of the shown elements' centres, so that
       * a few far elements (a site's marker, a lost object) do not put it in the empty space between them and the building.
       */
      function middleShown() {
        const xs = []; const zs = [];
        const list = visibleIds && visibleIds.length ? visibleIds : Array.from(meshes.stats.keys());
        for (const id of list) { const s = meshes.stats.get(id); if (s) { xs.push((s.min[0] + s.max[0]) / 2); zs.push((s.min[2] + s.max[2]) / 2); } }
        if (!xs.length) return sphereOf(null).centre;
        const median = (a) => { a.sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
        return new THREE.Vector3(median(xs), 0, median(zs));
      }
      /** Put the camera at eye height over the floor below it (walking), when there is one. */
      function settle() { const y = floorUnder(camera.position); if (y !== null) camera.position.y = y + EYE; }
      const look = () => { camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, 0); camera.updateMatrixWorld(); };
      /**
       * The way the view moves: 'orbit' (OrbitControls, the default), 'walk' (at eye height over the floor below, the keys and a drag
       * to look) or 'fly' (free, also up and down). Walking starts where the camera is, or on the floor at the middle of what is shown.
       * @param {'orbit'|'walk'|'fly'} mode
       */
      function setNavigation(mode) {
        const next = mode === 'walk' || mode === 'fly' ? mode : 'orbit';
        if (next === nav) return nav;
        if (next !== 'orbit' && camera !== persp) setProjection('perspective');
        if (nav === 'orbit' && next !== 'orbit') {
          const dir = new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
          yaw = Math.atan2(-dir.x, -dir.z); pitch = next === 'walk' ? 0 : Math.asin(Math.max(-1, Math.min(1, dir.y)));
          if (next === 'walk') {
            // From outside the building, walking starts on the lowest floor under the middle of what is shown (middleShown: the building,
            // not the empty space between it and a far element); inside, where it is.
            const b = meshes.box; const p = camera.position;
            const inside = p.x >= b.min[0] && p.x <= b.max[0] && p.y >= b.min[1] && p.y <= b.max[1] && p.z >= b.min[2] && p.z <= b.max[2];
            if (inside) settle();
            else {
              const centre = middleShown();
              const below = floorUnder(new THREE.Vector3(centre.x, b.min[1] + EYE, centre.z));
              camera.position.set(centre.x, (below === null ? b.min[1] : below) + EYE, centre.z);
            }
            drawnFrom(0.05); persp.updateProjectionMatrix();
            walker.begin(camera.position.toArray());
          }
          look();
        }
        if (next === 'orbit') {
          const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
          controls.target.copy(camera.position).addScaledVector(dir, 5);
          controls.update();
        }
        nav = next;
        controls.enabled = nav === 'orbit' && !boxMode;
        keys.clear();
        canvas.classList.toggle('dm-model-walking', nav !== 'orbit');
        schedule();
        return nav;
      }
      /** The way the camera looks now, for the view cube and Anpassa till allt turn it too while one walks. */
      function headed() {
        const dir = camera.getWorldDirection(new THREE.Vector3());
        if (Math.hypot(dir.x, dir.z) > 0.01) yaw = Math.atan2(-dir.x, -dir.z);
        pitch = Math.max(-1.45, Math.min(1.45, Math.asin(Math.max(-1, Math.min(1, dir.y)))));
      }
      /** One step of a walk or a flight: `dt` seconds of the keys held. Returns true when the camera moved. */
      function stepBy(dt) {
        if (nav === 'orbit') return false;
        const speed = nav === 'fly' ? FLY : keys.has('Shift') ? RUN : WALK;
        let fwd = 0; let side = 0; let up = 0; let turn = 0;
        if (keys.has('w') || keys.has('ArrowUp')) fwd += 1;
        if (keys.has('s') || keys.has('ArrowDown')) fwd -= 1;
        if (keys.has('d')) side += 1;
        if (keys.has('a')) side -= 1;
        if (keys.has('ArrowLeft')) turn += 1;
        if (keys.has('ArrowRight')) turn -= 1;
        if (nav === 'fly' && keys.has('e')) up += 1;
        if (nav === 'fly' && keys.has('q')) up -= 1;
        if (!fwd && !side && !up && !turn) return false;
        yaw += turn * dt * 1.5;
        const ahead = nav === 'fly' ? new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')) : new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const by = ahead.multiplyScalar(fwd * speed * dt).addScaledVector(right, side * speed * dt);
        if (nav === 'walk') { if (fwd || side) camera.position.fromArray(walker.move(camera.position.toArray(), by.x, by.z)); } else { camera.position.add(by); camera.position.y += up * speed * dt; }
        look();
        schedule();
        return true;
      }
      const tick = (now) => {
        loop = 0;
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
        last = now;
        if (stepBy(dt) || keys.size) loop = requestAnimationFrame(tick); else last = 0;
      };
      const NAV_KEYS = /^(w|a|s|d|q|e|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Shift)$/;
      const keyName = (k) => (k.length === 1 ? k.toLowerCase() : k);
      /** A key of the walk held or let go, from the keyboard or a button on the screen. @param {string} k @param {boolean} held */
      function press(k, held) { if (!held) keys.delete(k); else if (nav !== 'orbit') { if (!keys.size) headed(); keys.add(k); if (!loop) loop = requestAnimationFrame(tick); } }
      const onNavDown = (ev) => {
        if (nav === 'orbit' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = keyName(ev.key);
        if (!NAV_KEYS.test(k)) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        press(k, true);
      };
      const onNavUp = (ev) => { keys.delete(keyName(ev.key)); };
      // A drag looks around while walking or flying; a click still chooses (onDown and onUp).
      let dragFrom = null;
      const onNavPointerDown = (ev) => { if (nav !== 'orbit') { headed(); dragFrom = { x: ev.clientX, y: ev.clientY }; } };
      const onNavPointerMove = (ev) => {
        if (nav === 'orbit' || !dragFrom || !(ev.buttons & 1)) return;
        yaw -= (ev.clientX - dragFrom.x) * 0.004; pitch = Math.max(-1.45, Math.min(1.45, pitch - (ev.clientY - dragFrom.y) * 0.004));
        dragFrom = { x: ev.clientX, y: ev.clientY };
        look(); schedule();
      };
      const onNavPointerUp = () => { dragFrom = null; };
      const onBlur = () => keys.clear();
      canvas.addEventListener('pointerdown', onNavPointerDown);
      canvas.addEventListener('pointermove', onNavPointerMove);
      canvas.addEventListener('pointerup', onNavPointerUp);
      canvas.addEventListener('blur', onBlur);

      const onKey = (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const k = ev.key;
        // In the canvas the arrows are OrbitControls' small steps (listenToKeyEvents); the view bar's third of the view is its buttons.
        if (/^Arrow(Left|Right|Up|Down)$/.test(k)) { ev.stopPropagation(); return; }
        let done = true;
        if (k === '+' || k === '=') adapter.zoomIn();
        else if (k === '-' || k === '_') adapter.zoomOut();
        else if (k === 'f' || k === 'F') fit(marked.length ? marked : null);
        else if (k === 'Home') fit();
        else if (k === 'o' || k === 'O') setProjection(projection() === 'orthographic' ? 'perspective' : 'orthographic');
        else if (/^[1-7]$/.test(k)) standardView(VIEW_ORDER[Number(k) - 1]);
        else done = false;
        if (done) { ev.preventDefault(); ev.stopPropagation(); schedule(); }
      };
      if (options.navigation) {
        canvas.tabIndex = 0;
        if (options.label) canvas.setAttribute('aria-label', options.label);
        // Walking and flying take their keys first; OrbitControls then has none of them.
        canvas.addEventListener('keydown', onNavDown);
        canvas.addEventListener('keyup', onNavUp);
        controls.listenToKeyEvents(canvas);
        canvas.addEventListener('keydown', onKey);
        canvas.addEventListener('dblclick', onDouble);
      }
      let drawnSize = width() + 'x' + height(); let hiddenSince = false;
      /** Whether every corner of what is shown lies in the picture. */
      function wholeSeen() {
        const { min, max } = boxShown(null); camera.updateMatrixWorld();
        for (let k = 0; k < 8; k++) { const p = new THREE.Vector3(k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]).project(camera); if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) return false; }
        return true;
      }
      /** Whether any of the elements lies in the picture, as its box tells; true when none of them is drawn. @param {number[]} ids */
      function anySeen(ids) {
        const own = ids.map((id) => meshes.stats.get(id)).filter(Boolean); if (!own.length) return true;
        camera.updateMatrixWorld(); const seen = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        return own.some((s) => seen.intersectsBox(new THREE.Box3(new THREE.Vector3(...s.min), new THREE.Vector3(...s.max))));
      }
      /** The way from what is looked at to the camera, as `fit` takes it. */
      const towards = () => camera.position.clone().sub(controls.target).toArray();
      function resize() {
        if (destroyed) return;
        if (away()) { hiddenSince = true; return; }
        // The observer also tells of the size there was from the start.
        const size = width() + 'x' + height();
        if (size === drawnSize) { if (hiddenSince || stale) { hiddenSince = false; schedule(); } return; }
        hiddenSince = false;
        drawnSize = size;
        persp.aspect = width() / height();
        persp.updateProjectionMatrix();
        if (ortho) frameOrtho(ortho.top - ortho.bottom);
        const f = fitted; const still = stillFitted();
        if (still && (f.narrow || persp.aspect < 1) && container.clientWidth && container.clientHeight) fit(...f.args);
        renderer.setSize(width(), height());
        if (starting) stale = true; else draw();
      }
      // ---- the view bar's adapter (dm-view-bar, F146): the only place that knows OrbitControls ------------------------
      // A third of the view a step, as on the plan map; the turn is about the point the camera looks at, a twelfth of a half turn.
      const TURN = Math.PI / 12;
      // While one walks or flies the same buttons take a step that way and turn the head: OrbitControls would lift the eye off the floor.
      const step = (/** @type {string} */ k) => { headed(); const held = new Set(keys); keys.clear(); keys.add(k); for (let i = 0; i < 10; i++) stepBy(0.05); keys.clear(); held.forEach((x) => keys.add(x)); };
      const turned = (/** @type {number} */ by) => { headed(); yaw += by; look(); schedule(); };
      const either = (/** @type {() => void} */ still, /** @type {() => void} */ walking) => () => { if (nav === 'orbit') still(); else walking(); };
      const adapter = {
        panLeft: either(() => controls.pan(canvas.clientWidth / 3, 0), () => step('a')), panRight: either(() => controls.pan(-canvas.clientWidth / 3, 0), () => step('d')),
        panUp: either(() => controls.pan(0, canvas.clientHeight / 3), () => step('w')), panDown: either(() => controls.pan(0, -canvas.clientHeight / 3), () => step('s')),
        zoomIn: either(() => controls.dollyIn(0.8), () => step('w')), zoomOut: either(() => controls.dollyOut(0.8), () => step('s')), fit: () => fitAll(),
        rotate: either(() => controls.rotateLeft(-TURN), () => turned(-TURN)), rotateBack: either(() => controls.rotateLeft(TURN), () => turned(TURN)),
      };
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
      if (observer) observer.observe(container);

      if (def.view && def.view.position) {
        // `coordination` (a view kept from a drawing whose origin was another): the same place in the model.
        const at = 'coordination' in def.view ? (p) => fromIfc(meshes.coordination, toIfc(def.view.coordination, p)) : (p) => p;
        camera.position.fromArray(at(def.view.position));
        controls.target.fromArray(at(def.view.target));
        drawnFrom(def.view.near || nearest); camera.far = def.view.far || camera.far;
        camera.updateProjectionMatrix();
        // A model that has grown since (a preview, an approved step) is not cut at the far plane of the smaller one.
        camera.far = Math.max(camera.far, wholeSize * 4);
        camera.updateProjectionMatrix();
        controls.update();
        if (def.view.projection === 'orthographic') setProjection('orthographic', { height: Number(def.view.height) || 0 });
        if (Array.isArray(def.view.section) && def.view.section.length) setSection(def.view.section);
        if (def.view.looks) looks.set(def.view.looks);
      } else fit();
      if (Array.isArray(def.visible)) setVisible(def.visible);
      if (Array.isArray(def.selected) && def.selected.length) select(def.selected);
      if (Array.isArray(def.colors) && def.colors.length) setColors(def.colors);
      // The browser compiles the shaders beside the page where it can (P-440), and the page draws and answers before the first picture.
      await renderer.compileAsync(scene, camera).catch((err) => D.log('model-draw', err));
      await turns.next();
      // A large model's corners go to the graphics card in turns (P-1906), not all in the first picture.
      const pieces = await modelUpload.upload({ THREE, renderer, geometries: parts.map((p) => p.geometry), held: handed ? handed.used : null, stopped: () => destroyed }).catch((err) => { D.log('model-draw', err); return 0; });
      if (pieces) canvas.setAttribute('data-model-uploaded', String(pieces));
      starting = false;
      if (away()) stale = true;
      else {
        // A large model's first picture is made while the canvas does not show, and shown when it is done: a browser that reads the
        // picture back to lay it on the page would else hold the page until the last triangle (P-2042).
        const apart = (pieces > 0 || !!handed && meshes.triangles > 100000) && !options.preserve; if (apart) canvas.style.visibility = 'hidden';
        try { draw(); if (apart) await modelUpload.settled(renderer.getContext(), () => destroyed); } finally { if (apart) canvas.style.removeProperty('visibility'); }
        await turns.next();
      }
      if (handed) { handed.rest(); canvas.setAttribute('data-model-handed', String(before.filter(Boolean).length)); }

      const api = {
        kind: 'model',
        info: { elements: meshes.elements, triangles: meshes.triangles, points: meshes.points, colors: meshes.batches.length, failed: meshes.failed ? meshes.failed.length : 0, failedIds: meshes.failed || [], filled: meshes.filled || 0 },
        meshes, renderer, scene,
        /** The camera in use. */
        get camera() { return camera; },
        /**
         * The detail level: 'all', 'fewer' (without parts under 2 pixels), 'coarse' (under 6) or a number of pixels; elements smaller on
         * the screen are left out by the graphics card in every picture, drawn and picked alike (PLAN AJ). A model whose meshes lack the
         * elements' numbers keeps every detail.
         */
        setDetail(level) {
          if (!cullU) return false;
          detail = typeof level === 'number' && level >= 0 ? level : Object.prototype.hasOwnProperty.call(DETAIL, level) ? level : 'all';
          canvas.setAttribute('data-model-detail', String(detail));
          schedule();
          return true;
        },
        /** A cloud's points in other colours (viz/cloud-colors), or in their own again: the view's own copy, the kept meshes stay. @param {number} no the batch @param {Uint8Array|null} colors */
        setPointColors(no, colors) {
          const b = meshes.batches[no]; if (!b || !b.points) return;
          const at = parts[no].geometry.getAttribute('color'); at.array = colors || b.colors; at.needsUpdate = true;
          canvas.toggleAttribute('data-model-point-colors', !!colors); schedule();
        },
        /** A strip along a road's line (viz/line-strip `paintOf`), or none with null. @param {any} paint */
        setStrip(paint) { const n = strip.set(paint); if (n) canvas.setAttribute('data-model-line-strip', String(n)); else canvas.removeAttribute('data-model-line-strip'); },
        /** The ground in other colours (viz/terrain-color `paintOf`), or in its own again with null. @param {any} paint */
        setTerrain(paint) { const n = ground.set(paint); if (n) canvas.setAttribute('data-model-terrain-color', String(n)); else canvas.removeAttribute('data-model-terrain-color'); },
        /** The detail level in use, or null when the model cannot leave out details. */
        detail: () => (cullU ? detail : null),
        fit, wholeSeen, anySeen, towards, select, setOwnColours, setOwnPlacement, originFar, boundsAlong, orientation, setVisible, setColors, setThrough, coveredFrom, /** How many elements are seen through the rest now, for the view that asks again. */ through: () => (through ? through.size : 0),  dimensionAt, pickAt, clickedAt, pointAt, pivotAt, elementsAt, elementsIn, shownIds, nearestFirst, setBoxMode, resize, redraw: draw, adapter, setNavigation, stepBy,
        rayIfc, screenOf, screens, cornerNear, snapIn3d, setSketch, sketchLabels: sketchTexts, setDraft, setLines, setFlow: flow.set, setShells: (/** @type {any[]|null} */ list) => shells.set(list), setSunPath: sunPath.set, /** Single faces in the choice's colour (viz/model-faces), over the element's own colour while they are chosen (G452); null when it is over. */ setFaces: (/** @type {any} */ list) => { highlight.visible = !list; return chosenFaces.set(list); }, setGrids, gridTagsShown, setDimensions, setSite, setLinks, setOverlay, fitOverlay, fitPoints, setRooms, setRoomMode,
        /** Whether the rooms' shapes are read (setRooms), and how many. */
        rooms: () => rooms.size,
        /** The tool that takes the clicks (ui/bearbeta/model-tools), or null for the selection. */
        setTool(next) { tool = next || null; if (tool) { explode.set(null); if (options.onTogether) options.onTogether(); } canvas.toggleAttribute('data-drawing', !!tool); if (!tool) setSketch(null); },
        /** The tool that takes the clicks now, or null (viz/model-handles hands it a handle's drag). */
        tool: () => tool,
        /** The way the view moves now: 'orbit', 'walk' or 'fly'. */
        navigation: () => nav,
        /** The keys held while walking or flying (tests press them without a keyboard). */
        keys, press,
        /** What a walk may pass (doors), by id, and whether walls stop it (viz/model-walk). */
        setPassable: walker.setPassable, solidWalls: walker.solid,
        standardView, setProjection, projection, setViewpoint, lookFrom, setSection, boundsIfc,
        /** Contours, shading and filled sections: what is on, and turned on and off (viz/model-looks). */
        looks: looks.state, setLooks: looks.set, ready: looks.ready,
        /**
         * Groups of elements moved apart, each its own way in the model's axes (Z up, metres), and some moved away from their common
         * centre; null lays them back. @param {Array<{ids: number[], shift: number[]}>|null} groups @param {{ids: number[], by: number}|null} [spread]
         */
        setApart: (groups, spread) => explode.set(groups ? groups.map((g) => ({ ids: g.ids, shift: fromIfcDir(meshes.coordination, g.shift) })) : null, spread),
        /** Small pictures of what is shown from other sides, drawn on canvases of the caller's (viz/model-sides). */
        setSides: sides.set,
        apart: explode.apart,
        /** The sun from a direction in the model's own axes (Z up; data/sun towards), with shadows; null for the view's own light. @param {number[]|null} dir */
        setSun: (dir) => { canvas.toggleAttribute('data-model-sun', !!dir); sides.changed(); return sunlight.set(dir ? fromIfcDir(meshes.coordination, dir) : null); },
        /** The section in BCF's form (empty without one). */
        section: () => section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() })),
        /** Calls fn with the camera after each drawing (the view cube follows it); returns the function that stops it. */
        onView(fn) { viewListeners.add(fn); fn(camera); return () => viewListeners.delete(fn); },
        marked: () => marked.slice(),
        /** The elements shown (setVisible), the same list until another is; null when all are. */
        visibleIds: () => visibleIds,
        view: () => {
          const v = { position: camera.position.toArray(), target: controls.target.toArray(), near: camera === persp ? nearest : camera.near, far: camera.far, projection: projection() };
          if (camera === ortho) v.height = (ortho.top - ortho.bottom) / ortho.zoom;
          if (section.length) v.section = section.map((c) => ({ location: c.location.slice(), direction: c.direction.slice() }));
          const l = looks.state();
          if (l.contours || l.shade || !l.caps) v.looks = l;
          return v;
        },
        /** A point of the view in the model's own coordinates (Z up, not moved to the origin), as BCF and other tools use them. */
        toIfc: (p) => toIfc(meshes.coordination, p),
        /**
         * The current picture as an image of its own (a 2D canvas over the container), which a view shows while the next drawing of the
         * model is made, instead of an empty view (P-41).
         */
        still: () => {
          draw(true);
          const c = document.createElement('canvas');
          c.className = 'dm-model-still';
          c.setAttribute('aria-hidden', 'true');
          c.width = canvas.width; c.height = canvas.height;
          const g = c.getContext('2d');
          if (g) g.drawImage(canvas, 0, 0);
          return c;
        },
        /** The view shown in VR glasses, straight from the person's press (viz/model-xr). */
        async enterVr() {
          if (camera === ortho) setProjection('perspective');
          // In the glasses the head moves by itself, towards what is near.
          drawnFrom(nearest); persp.updateProjectionMatrix();
          glasses = await modelXr.enter({ THREE, renderer, scene, camera: persp, before: (cam) => { updateCull(); for (const x of splats) x.prepare(cam); }, done: () => { glasses = null; if (!destroyed) { resize(); schedule(); } } });
        },
        /** The current picture as a PNG data URL. */
        png: () => { draw(true); return canvas.toDataURL('image/png'); },
        /** The current picture as a Blob of a type (PNG by default), encoded off the main thread where the browser can. */
        blob: (type, quality) => new Promise((resolve) => { draw(true); canvas.toBlob(resolve, type || 'image/png', quality); }),
        destroy() { api.end(false); },
        /**
         * Lets go of the drawing for a new one of the same model, which is given the answer as `from`: what the graphics card has is used again there (viz/model-handed).
         * Who gets it frees it when no drawing came. Null when there is nothing to hand over: pictures on surfaces, points, glasses.
         * @returns {{take: (preserve: boolean) => any, free: () => void}|null}
         */
        handOver: () => api.end(!glasses && !splats.length && !painting.length && !parts.some((p) => p.points)),
        /** @param {boolean} keep */
        end(keep) {
          sight.off();
          if (destroyed) return null;
          destroyed = true; offTheme();
          if (glasses) glasses.end().catch(() => {});
          delete /** @type {any} */ (container)._dmModel;
          for (const m of colorMaterials.values()) m.dispose();
          while (colored.children.length) dropPart(colored.children.pop());
          clearFaults();
          if (observer) observer.disconnect();
          canvas.removeEventListener('pointerdown', onBoxDown);
          canvas.removeEventListener('pointermove', onBoxMove);
          canvas.removeEventListener('pointerup', onBoxUp);
          canvas.removeEventListener('pointercancel', onBoxCancel);
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointercancel', onCancel);
          canvas.removeEventListener('pointermove', onToolMove);
          canvas.removeEventListener('keydown', onToolKey);
          while (sketchLayer.children.length) sketchLayer.children.pop().geometry.dispose();
          setDraft(null); draftLine.dispose(); draftPoint.dispose(); draftFaces.body.dispose(); draftFaces.fill.dispose(); draftMaterials.changed.dispose(); draftMaterials.removed.dispose();
          looks.dispose(); sunlight.dispose(); explode.dispose(); sides.dispose(); flow.dispose(); shells.dispose(); ground.dispose(); strip.dispose(); sunPath.dispose(); chosenFaces.dispose(); container.removeAttribute('data-model-apart'); clearSite(); clearLinks(); clearOverlay(); setRooms(null); for (const m of roomMaterials.values()) m.dispose();
          sketchLine.dispose(); sketchDash.dispose(); sketchPoint.dispose();
          canvas.removeEventListener('keydown', onKey);
          canvas.removeEventListener('keydown', onNavDown);
          canvas.removeEventListener('keyup', onNavUp);
          canvas.removeEventListener('pointerdown', onNavPointerDown);
          canvas.removeEventListener('pointermove', onNavPointerMove);
          canvas.removeEventListener('pointerup', onNavPointerUp);
          canvas.removeEventListener('blur', onBlur);
          if (loop) cancelAnimationFrame(loop);
          canvas.removeEventListener('dblclick', onDouble);
          viewListeners.clear();
          controls.dispose();
          while (highlight.children.length) dropPart(highlight.children.pop());
          while (ghosts.children.length) dropPart(ghosts.children.pop());
          while (faints.children.length) dropPart(faints.children.pop());
          if (!keep) for (const p of parts) { p.geometry.dispose(); p.material.dispose(); }
          for (const x of splats) x.dispose();
          for (const m of maps) m.dispose();
          for (const p of pictures.values()) p.then((image) => image.close(), () => {});
          highlightMaterial.dispose(); highlightPoints.dispose(); pickMaterial.dispose(); pickPointMaterial.dispose(); pickTarget.dispose();
          if (labelBox) labelBox.remove();
          canvas.remove();
          if (!keep) { renderer.dispose(); return null; }
          // The graphics card's room lives on: what is left in the scenes is let go of piece by piece, and not with it.
          const own = new Set(parts.flatMap((p) => [p.geometry, p.material])); const buffers = new Set(parts.flatMap((p) => Object.values(p.geometry.attributes)));
          for (const all of [scene, pickScene]) all.traverse((/** @type {any} */ x) => { for (const y of [x.geometry].concat(x.material || [])) if (y && !own.has(y)) { own.add(y); for (const name of Object.keys(y.attributes || {})) if (buffers.has(y.attributes[name])) y.deleteAttribute(name); y.dispose(); } });
          if (cullU) cullU.cullSpheres.value.dispose();
          return modelHanded.hand({ renderer, preserve: !!options.preserve, batches: read.batches, parts, corners });
        },
      };
      // The handle stays on the canvas's container, for the tests and the GUI rounds (as the plan's _dmStorey).
      /** @type {any} */ (container)._dmModel = api;
      // A picture is taken at once: its textures are decoded first.
      if (options.preserve) await Promise.all(painting);
      return api;
    }

    /** Whether a saved picture shows one of the model's drawings (`model.drawing`, its place in the definition) and not the 3D view. @param {any} chart */
    async function drawingIn(chart) {
      const def = chart.model || {};
      return Number.isInteger(def.drawing) && def.drawing >= 0 && !model.isDxf(await datasets.get(def.datasetId || chart.datasetId));
    }
    /** The drawing a saved picture shows, as its sheet: the PDF in its paper's size and scale, the PNG `width` pixels wide times `scale`. */
    async function sheetBlob(chart, format, opts = {}) {
      const def = chart.model; const id = def.datasetId || chart.datasetId;
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      if (format === 'pdf') return sheets.pdfOf(id, { only: def.drawing });
      const svg = await sheets.svgOf(id, { only: def.drawing });
      if (format !== 'png') return svg;
      const text = await svg.text();
      return vizExport.svgToPng(text, { scale: (opts.width || 1200) * (opts.scale || 1) / vizExport.svgSize(text).width });
    }
    /**
     * A picture of a model without showing it: PNG, or SVG and PDF around the same picture.
     * @param {{datasetId: string, model?: any}} chart @param {string} format png|svg|pdf @param {{width?: number, height?: number}} [opts]
     */
    async function toBlob(chart, format, opts = {}) {
      if (await drawingIn(chart)) return sheetBlob(chart, format, opts);
      const width = opts.width || 1200; const height = opts.height || 750;
      const def = chart.model || {};
      const id = def.datasetId || chart.datasetId;
      if (model.isDxf(await datasets.get(id))) {
        const text = await drawingSvg(id, def, width, height);
        if (format === 'png') return vizExport.svgToPng(text, { scale: opts.scale || 1 });
        if (format === 'pdf') return vizExport.svgToPdf(text, { title: chart.name });
        return new Blob([text], { type: 'image/svg+xml' });
      }
      const url = await pictureOf(chart, width, height, opts);
      if (format === 'svg') return new Blob([svgAround(url, width, height)], { type: 'image/svg+xml' });
      if (format === 'pdf') return vizExport.svgToPdf(svgAround(url, width, height), { title: chart.name });
      const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
      return new Blob([bytes], { type: 'image/png' });
    }
    /**
     * Pictures of a model from BCF viewpoints, drawn off screen in one view: for each shot the camera goes to the viewpoint (or frames
     * the selected elements when it has none), the elements are coloured (or marked, without colours), and the picture is a PNG data URL of the given
     * size (1200 by 750 by default, the aspect of the cameras the app writes), within BCF's 1500 px. For the snapshots of findings.
     * @param {string} datasetId @param {Array<{viewpoint?: any, selected?: number[], colors?: Array<{color: string, ids: number[]}>}>} shots
     * @param {{width?: number, height?: number}} [opts] @returns {Promise<string[]>}
     */
    async function pictures(datasetId, shots, opts = {}) {
      const width = Math.min(opts.width || 1200, 1500); const height = Math.min(opts.height || 750, 1500);
      return offscreen(datasetId, width, height, async (hd) => { const out = []; for (const shot of shots) { aim(hd, shot); await hd.ready(); out.push(hd.png()); } return out; });
    }
    /**
     * One picture of a model drawn off screen as the 3D view draws it, for the AI's picture tools (ai/view-tools): a shot as in
     * `pictures`, which may also give the elements shown (`visible`), a section in BCF's form, the projection and the direction of
     * the view in the model's own axes (from what is shown towards the camera). JPEG by default, its quality stepped down until it
     * is at most `maxBytes`; the main thread gets a break between the steps, and the encoding runs where the browser puts it.
     * @param {string} datasetId
     * @param {{visible?: number[]|null, selected?: number[], section?: Array<{location: number[], direction: number[]}>, projection?: string, direction?: number[], viewpoint?: any}} shot
     * @param {{width?: number, height?: number, type?: string, maxBytes?: number, meshes?: any}} [opts] `meshes`: meshes made already, such as
     * those of a change set's candidate (meshesOf with bytes), drawn instead of the dataset's
     * @returns {Promise<{url: string, mediaType: string, bytes: number, width: number, height: number, view: any}>}
     */
    async function picture(datasetId, shot, opts = {}) {
      const width = Math.min(opts.width || 1024, 1500); const height = Math.min(opts.height || 768, 1500);
      const type = opts.type || 'image/jpeg';
      const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
      return offscreen(datasetId, width, height, async (hd) => {
        await pause();
        aim(hd, shot);
        await hd.ready(); await pause();
        let quality = 0.85; let blob = await hd.blob(type, quality);
        while (blob && opts.maxBytes && blob.size > opts.maxBytes && type === 'image/jpeg' && quality > 0.4) { quality -= 0.15; await pause(); blob = await hd.blob(type, quality); }
        if (!blob) throw new Error(D.t('model.err.webgl'));
        const url = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
        return { url, mediaType: blob.type || type, bytes: blob.size, width, height, view: hd.view() };
      }, opts.meshes || null);
    }
    /**
     * An off-screen view of a model of a set size for `fn`, taken down afterwards with its WebGL context let go at once, so that
     * pictures in a row never push out the context of the view on screen.
     */
    async function offscreen(datasetId, width, height, fn, meshes = null) {
      const host = document.createElement('div');
      host.style.cssText = `position:absolute;left:-20000px;top:0;width:${width}px;height:${height}px;`;
      document.body.appendChild(host);
      let hd = null;
      try {
        hd = await render(host, meshes ? { datasetId, meshes } : { datasetId }, { preserve: true, width, height, pixelRatio: 1 });
        return await fn(hd);
      } finally {
        if (hd) { hd.destroy(); try { hd.renderer.forceContextLoss(); } catch (_e) { /* the context is gone already */ } }
        host.remove();
      }
    }
    /** A shot in an off-screen view: what is shown, marked, coloured and cut, the projection, and the camera. */
    function aim(hd, shot) {
      const selected = shot.selected || [];
      if (Array.isArray(shot.visible)) hd.setVisible(shot.visible);
      // Coloured elements are not also marked, so that their colour shows.
      hd.select(shot.colors && shot.colors.length ? [] : selected);
      hd.setColors(shot.colors || []);
      if (Array.isArray(shot.section)) hd.setSection(shot.section);
      if (shot.projection) hd.setProjection(shot.projection);
      // `frame` (when given) chooses what the camera frames instead of the marked elements: none, the whole drawing.
      const framed = Array.isArray(shot.frame) ? shot.frame : selected;
      if (!(shot.viewpoint && hd.setViewpoint(shot.viewpoint))) hd.fit(framed.length ? framed : null, shot.direction ? fromIfcDir(hd.meshes.coordination, shot.direction) : undefined);
    }
    /** A DXF drawing as a standalone SVG: its size, a background, and only the chosen layers. */
    async function drawingSvg(id, def, width, height) {
      const text = await model.drawing(id);
      if (!text) throw new Error(D.t('model.err.nofile'));
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const svg = doc.documentElement;
      svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
      const hidden = new Set(def.hiddenLayers || []);
      const only = def.filter && def.filter.lager ? def.filter.lager : '';
      for (const g of Array.from(svg.querySelectorAll('[data-layer]'))) {
        const name = g.getAttribute('data-layer');
        if (hidden.has(name) || (only && only !== name)) g.remove();
      }
      const box = String(svg.getAttribute('viewBox') || '0 0 1 1').split(/\s+/);
      const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', box[0]); rect.setAttribute('y', box[1]); rect.setAttribute('width', box[2]); rect.setAttribute('height', box[3]);
      rect.setAttribute('fill', '#ffffff'); rect.setAttribute('stroke', 'none');
      svg.insertBefore(rect, svg.firstChild);
      svg.setAttribute('color', '#000000');
      return new XMLSerializer().serializeToString(svg);
    }
    /** The elements a batch group or a shared filter leaves, or null when nothing narrows them. */
    async function visibleFor(chart, def, options) {
      const filters = options.extraFilters || [];
      if (!filters.length) return def.visible || null;
      const handle = await datasets.ensureOpen(def.datasetId || chart.datasetId);
      const known = filters.filter((f) => handle.columns.some((c) => c.name === f.field) && f.op === '=');
      if (!known.length) return def.visible || null;
      const where = known.map((f) => `"${String(f.field).replace(/"/g, '""')}" = ?`).join(' and ');
      const r = await handle.engine.exec(`select id from data where ${where}`, known.map((f) => f.value));
      const ids = (r[0] ? r[0].values : []).map((row) => Number(row[0]));
      return def.visible ? ids.filter((x) => def.visible.includes(x)) : ids;
    }
    async function pictureOf(chart, width, height, options = {}) {
      const host = document.createElement('div');
      host.style.cssText = `position:absolute;left:-20000px;top:0;width:${width}px;height:${height}px;`;
      document.body.appendChild(host);
      try {
        const def = chart.model || {};
        const hd = await render(host, { datasetId: def.datasetId || chart.datasetId, visible: await visibleFor(chart, def, options), view: def.view || null, colors: def.colors || null }, { preserve: true, width, height });
        await hd.ready();
        const url = hd.png();
        hd.destroy();
        return url;
      } finally { host.remove(); }
    }
    const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    function svgAround(url, width, height) {
      return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image width="${width}" height="${height}" xlink:href="${url}"/></svg>`;
    }
    /** A text's UTF-8 bytes as base64, for a data: address. */
    const base64Of = (textValue) => D.require('platform/text').base64Of(new TextEncoder().encode(textValue));
    /**
     * The picture as an inline image for dashboards and published pages (no WebGL or data in the page). A DXF drawing is an
     * image too, from a data:image/svg+xml address, never SVG in the page: a page that others open has no content policy, and
     * nothing in an image can run or load. A legend's colours are kept only when they are colours.
     */
    async function htmlFor(_id, chart, opts = {}) {
      const width = Number(opts.width) || 1000; const height = Number(opts.height) || 625;
      const def = chart.model || {};
      if (await drawingIn(chart)) {
        const svg = await (await sheetBlob(chart, 'svg')).text();
        return `<img src="data:image/svg+xml;base64,${base64Of(svg)}" alt="${escapeHtml(chart.name || '')}" width="${width}" style="max-width:100%;height:auto">`;
      }
      if (model.isDxf(await datasets.get(def.datasetId || chart.datasetId))) {
        const svg = await drawingSvg(def.datasetId || chart.datasetId, def, width, height);
        return `<img src="data:image/svg+xml;base64,${base64Of(svg)}" alt="${escapeHtml(chart.name || '')}" width="${width}" height="${height}" style="max-width:100%;height:auto">`;
      }
      const url = await pictureOf(chart, width, height, opts);
      // The colours of the issues' statuses: the chart keeps the status as the project writes it, and the picture says its word (P-2473).
      const statusWord = (/** @type {any} */ v, /** @type {any[]} */ all) => (D.has('data/bcf-words') ? D.require('data/bcf-words').word('topic_status', v, all.map((x) => x && x.status)) : String(v || ''));
      const legend = Array.isArray(def.legend) && def.legend.length
        ? `<p style="font-size:0.85em;margin:0.4em 0 0">${def.legend.map((l) => `<span style="display:inline-block;width:0.8em;height:0.8em;border-radius:2px;background:${escapeHtml(theme.cssColor(l && l.color) || 'transparent')};vertical-align:middle;margin-right:0.3em"></span>${escapeHtml(statusWord(l.status, def.legend))} (${Number(l.n) || 0})`).join(' &nbsp; ')}</p>`
        : '';
      return `<img src="${url}" alt="${escapeHtml(chart.name || '')}" width="${width}" height="${height}" style="max-width:100%;height:auto">${legend}`;
    }

    return { ensureThree, meshesOf, indexed, federate, FEDERATION_SLOT, geometryOf, setGeometry, nameOf, leftOut, clearCache, keeps, render, toBlob, htmlFor, pictures, picture, drawingSvg, toIfc, fromIfc, fromIfcDir, boundsOf, turnedTo, toModel, VIEWS, VIEW_ORDER, boxPlanes, boxOfPlanes };
  });
})();
