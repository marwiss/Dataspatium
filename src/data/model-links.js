// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Linked models (G8, B-143; Revit's Link IFC): other model datasets of the workspace shown beside a model in its 3D view, faint and
 * not to be picked, as the other disciplines' models are while one is drawn. A link is kept by the model dataset's id in its own
 * file (`_meta.links`, a viewing aid kept without a new version), never in the IFC file. It lies where both models' georeference
 * puts it when both have one (`placementOf`, data/federation placeLink), else where both models' coordinates put it: the host's
 * and the link's own coordinates are taken as one (origin to origin), as a federated coordination model has them. A link gone from
 * the workspace is left out and said to be missing. The link's meshes are read from its IFC file by the IFC engine, kept while its
 * version holds. A model without an IFC file (a point cloud or another mesh, data/mesh-model; P-353) is linked by its own geometry: its
 * own coordinates are map coordinates when its file names a system or they lie far from zero. `georefOf` (B-201) diagnoses the model's georeference and its links' and sets them against each other.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-links', ['data/datasets', 'data/model', 'viz/model-draw', 'data/georef', 'data/federation', 'data/step-scan'], (datasets, model, draw, georef, fed, scan) => {
    /** The most models linked to one: room for the nine other parts of Simple-Scene (presets.js sampleSets). */
    const MOST = 10;
    /** The meshes of the models linked, by dataset id with its version. @type {Map<string, {at: any, meshes: Promise<any>}>} */
    const cache = new Map();

    /** The ids kept, at most MOST, without the model itself and without repeats. @param {any} list @param {string} self */
    function clean(list, self) {
      return (Array.isArray(list) ? list : []).map(String).filter((x, i, all) => x && x !== self && all.indexOf(x) === i).slice(0, MOST);
    }
    /** The models linked to a model dataset, by id. @param {string} id @returns {Promise<string[]>} */
    async function read(id) {
      const handle = await datasets.ensureOpen(id);
      return clean(handle.meta.links, id);
    }
    /** Keeps the models linked to a model dataset in its file. @param {string} id @param {string[]} ids @returns {Promise<string[]>} */
    async function write(id, ids) {
      const list = clean(ids, id);
      // A viewing aid, as the underlays are: kept without a new version, so that the model is not drawn again.
      await datasets.updateMeta(id, { links: list }, { quiet: true, later: true });
      return list;
    }
    /** Who draws linked models and wants to know that they were changed from outside its own dialog (the dataset tree's Öppna tillsammans). @type {Set<(id: string) => void>} */
    const hearers = new Set();
    /** @param {(id: string) => void} fn @returns {() => void} ends it */
    function subscribe(fn) { hearers.add(fn); return () => hearers.delete(fn); }
    /**
     * Links more models to a model, with those it already has kept. Never drops one: when all do not fit, nothing is written.
     * @param {string} id @param {string[]} ids @returns {Promise<{links: string[]|null, had: number}>} links: null when there is no room
     */
    async function add(id, ids) {
      const had = await read(id);
      const all = Array.from(new Set(had.concat(ids.map(String)))).filter((x) => x && x !== id);
      if (all.length > MOST) return { links: null, had: had.length };
      const links = await write(id, all);
      for (const fn of Array.from(hearers)) fn(id);
      return { links, had: had.length };
    }
    // ---- the place a person gives a linked point cloud, splats or another mesh (P-436) ----
    /** Which way is up in a linked mesh, against how it was read: as read, upside down, or tipped a quarter forwards or backwards. */
    const UPS = ['', 'down', 'front', 'back'];
    const NO_PLACE = { up: '', scale: 1, turn: 0, x: 0, y: 0, z: 0 };
    /** The places given, by the linked dataset's id. @param {string} id @returns {Promise<Record<string, any>>} */
    async function places(id) {
      const kept = (await datasets.ensureOpen(id)).meta.linkPlaces; const out = {};
      for (const [k, v] of Object.entries(kept && typeof kept === 'object' ? kept : {})) if (v && UPS.includes(v.up) && ['scale', 'turn', 'x', 'y', 'z'].every((n) => Number.isFinite(v[n])) && v.scale > 0) out[k] = v;
      return out;
    }
    /** Keeps or forgets (null) the place of a linked mesh: a viewing aid, as the link is. @param {string} id @param {string} linked @param {any} place */
    async function setPlace(id, linked, place) {
      const all = await places(id); if (place) all[linked] = place; else delete all[linked];
      await datasets.updateMeta(id, { linkPlaces: all }, { quiet: true, later: true });
    }
    /**
     * The matrix of a linked mesh with the place given: scaled, tipped and turned about its own zero, laid where its coordinates put it
     * (`base`), then moved in the model's metres. For the view, Y up and column by column. @param {number[]|null} base @param {any} place @returns {number[]}
     */
    function movedMatrix(base, place) {
      const c = Math.cos(place.turn * Math.PI / 180); const s = Math.sin(place.turn * Math.PI / 180); const k = place.scale;
      const [u, v] = { '': [1, 0], down: [-1, 0], front: [0, 1], back: [0, -1] }[place.up];
      // The tip about X (y' = u y - v z, z' = v y + u z), then the turn about the vertical, counter-clockwise from above.
      const m = [c * k, 0, -s * k, 0, s * v * k, u * k, c * v * k, 0, s * u * k, -v * k, c * u * k, 0, 0, 0, 0, 1];
      const b = base || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; const out = new Array(16);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) out[j * 4 + i] = b[i] * m[j * 4] + b[4 + i] * m[j * 4 + 1] + b[8 + i] * m[j * 4 + 2] + b[12 + i] * m[j * 4 + 3];
      out[12] += place.x; out[13] += place.z; out[14] -= place.y;
      return out;
    }
    /** A linked mesh's extent once placed, in the model's own coordinates (Z up). @param {{min: number[], max: number[]}} box in the view's axes @param {number[]|null} base @param {any} place */
    function boxPlaced(box, base, place) {
      const m = movedMatrix(base, place); const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const p = [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]; const at = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
        [at(0), -at(2), at(1)].forEach((v, k) => { if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; });
      }
      return { min, max };
    }
    /** Whether a model has a mesh of its own and no IFC file (data/mesh-model). @param {any} meta */
    const isMesh = (meta) => !!(meta && meta.model && meta.model.geometry === 'mesh');
    /** What a mesh model's file coordinates were moved by to lie near zero, Z up; null when they were not. @param {any} meta */
    const movedBy = (meta) => { const o = meta && meta.model && meta.model.up !== 'y' ? meta.model.origin : null; return Array.isArray(o) && o.some((v) => Number(v)) ? o.map(Number) : null; };
    /** A mesh model's place on the map, as `placementOf` gives a file's: its own coordinates, when they are of a map. */
    function meshPlacement(meta) {
      const o = movedBy(meta); const crs = String((meta.importOptions && meta.importOptions.crs) || meta.model.crs || '');
      return (o || crs) && meta.model.up !== 'y' ? { crs, eastings: o ? o[0] : 0, northings: o ? o[1] : 0, height: o ? o[2] : 0, rotation: 0, scale: 1, scaleZ: 1, vertical: '' } : null;
    }
    /**
     * Where a mesh model linked origin to origin lies: moved back to its file's own coordinates when that puts it nearer the model
     * than where it was drawn (an IFC file whose shapes are in map coordinates has no place on the map either). The matrix is for
     * the view, Y up (data/federation mapMatrix); null where it already lies right.
     * @param {any} meta the linked dataset @param {any} own the model's meshes @param {any} linked its own @returns {number[]|null}
     */
    function meshShift(meta, own, linked) {
      const o = isMesh(meta) ? movedBy(meta) : null;
      if (!o || !own.elements || !linked.elements) return null;
      const middle = (m) => { const b = draw.boundsOf(m); return b.min.map((v, k) => (v + b.max[k]) / 2); };
      const a = middle(own); const c = middle(linked); const far = (p) => Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      return far(c.map((v, k) => v + o[k])) < far(c) ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, o[0], o[2], -o[1], 1] : null;
    }
    /** The model datasets that can be linked to one: the other models of the workspace, point clouds among them. @param {any[]} all @param {string} self */
    function candidates(all, self) {
      return (all || []).filter((d) => d && d.kind === 'model' && d.id !== self && !d.trashed && !model.isDxf(d));
    }
    /**
     * The meshes of a linked model, read from its IFC file (never from the 3D view's cache, which keeps the model drawn), kept while
     * its version holds; null for a model gone or without its file.
     * @param {string} id @param {{signal?: AbortSignal}} [o] signal: stops the reading it begins @returns {Promise<any|null>}
     */
    async function meshesOf(id, o = {}) {
      const meta = await datasets.get(id);
      if (!meta || meta.trashed) return null;
      // An approved change set counts at once, before it is saved (datasets.version).
      const at = await datasets.version(id);
      const hit = cache.get(id);
      if (hit && hit.at === at) return hit.meshes;
      const meshes = (async () => {
        const file = await model.original(id);
        if (file) return draw.meshesOf(id, { bytes: file.bytes, signal: o.signal });
        if (!isMesh(meta)) return null;
        const own = await D.ensure(['cde'], () => D.require('data/model-server').geometry(id));
        return own ? draw.meshesOf(id, { gltf: own.bytes }) : null;
      })();
      cache.set(id, { at, meshes });
      meshes.catch(() => cache.delete(id));
      return meshes;
    }
    /** The statements the georeferences of models are in (data/georef headOf), by dataset id with its version. @type {Map<string, any>} */
    const heads = new Map();
    const stopped = () => new DOMException('stopped', 'AbortError');
    /**
     * The statements the georeference of a file is in (data/georef headOf), from all of the file whatever its size.
     * @param {Uint8Array} bytes @param {{signal?: AbortSignal, onProgress?: (share: number) => void}} [o] onProgress: 0 to 1
     * @returns {Promise<string>}
     */
    async function headOfBytes(bytes, o = {}) {
      if (o.signal && o.signal.aborted) throw stopped();
      if (bytes.length <= scan.HERE) return georef.headOf(new TextDecoder('latin1').decode(bytes));
      return scan.inWorker(bytes, georef.headSource(), o);
    }
    /**
     * The statements of a model's file that its georeference is in, read once from its IFC file and kept while its version holds;
     * null for a model gone or without its file. Those who ask meanwhile share the reading, which stops when all of them have.
     * @param {string} id @param {{signal?: AbortSignal, onProgress?: (share: number) => void}} [o] @returns {Promise<string|null>}
     */
    async function headOf(id, o = {}) {
      const meta = await datasets.get(id);
      if (!meta || meta.trashed) return null;
      const at = await datasets.version(id);
      if (o.signal && o.signal.aborted) throw stopped();
      let entry = heads.get(id);
      if (!entry || entry.at !== at) {
        const all = new AbortController(); const watchers = new Set();
        entry = { at, all, watchers, asking: 0, head: (async () => {
          const file = await model.original(id);
          return file && file.bytes ? headOfBytes(file.bytes, { signal: all.signal, onProgress: (share) => { for (const f of watchers) f(share); } }) : null;
        })() };
        const mine = entry;
        heads.set(id, mine);
        mine.head.catch(() => { if (heads.get(id) === mine) heads.delete(id); });
      }
      if (o.onProgress) entry.watchers.add(o.onProgress);
      entry.asking++;
      let stop = () => {};
      try {
        if (!o.signal) return await entry.head;
        const stopping = new Promise((_resolve, reject) => { stop = () => reject(stopped()); });
        o.signal.addEventListener('abort', stop);
        return await Promise.race([entry.head, stopping]);
      } finally {
        entry.asking--;
        if (o.onProgress) entry.watchers.delete(o.onProgress);
        if (o.signal) o.signal.removeEventListener('abort', stop);
        if (!entry.asking && o.signal && o.signal.aborted) { if (heads.get(id) === entry) heads.delete(id); entry.all.abort(); }
      }
    }
    /**
     * The statements of a file's text that say its site, its roads, its buildings and what each building has under it, after the header.
     * It stands alone: a worker gets it as text (data/step-scan). @param {string} text @returns {string}
     */
    function spatialIn(text) {
      const buildings = new Set(Array.from(text.matchAll(/#(\d+)\s*=\s*IFCBUILDING\s*\(/gi), (m) => m[1]));
      return text.split('\n').filter((x) => { const m = /=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,/i.exec(x); return !m || buildings.has(m[1]); }).join('\n');
    }
    /** The spatial statements of models (spatialIn), by dataset id with its version. @type {Map<string, {at: any, text: Promise<string>}>} */
    const spatial = new Map();
    /**
     * A model's site, roads, buildings and the storeys of each, as the statements of its file that say them, from all of the file whatever
     * its size (P-1444), and kept while its version holds; '' for a model gone or without its file. @param {string} id @returns {Promise<string>}
     */
    async function spatialOf(id) {
      const meta = await datasets.get(id); if (!meta || meta.trashed) return '';
      const at = await datasets.version(id); const had = spatial.get(id); if (had && had.at === at) return had.text;
      const mine = { at, text: (async () => {
        const file = await model.original(id); if (!file || !file.bytes) return '';
        return (await scan.read(file.bytes, { keep: ['IFCSITE', 'IFCROAD', 'IFCBUILDING', 'IFCRELAGGREGATES'] }, { text: [spatialIn] })).text;
      })() };
      spatial.set(id, mine); mine.text.catch(() => { if (spatial.get(id) === mine) spatial.delete(id); });
      return mine.text;
    }
    /**
     * A model's place on the map (data/georef placementOf); from `bytes` when given (a preview's file, not kept). Null for a model
     * without one, gone or without its file. @param {string} id @param {Uint8Array|null} [bytes] @returns {Promise<any|null>}
     */
    async function placementOf(id, bytes) {
      const meta = bytes ? null : await datasets.get(id);
      if (isMesh(meta)) return meta.trashed ? null : meshPlacement(meta);
      const head = bytes ? await headOfBytes(bytes) : await headOf(id);
      return head === null ? null : georef.placementOf(head);
    }
    /** The height a model's IfcSite is placed at, in metres; 0 without one. @param {string} id @returns {Promise<number>} */
    async function siteHeightOf(id) {
      const meta = await datasets.get(id);
      const head = !meta || isMesh(meta) ? null : await headOf(id);
      const site = head === null ? null : georef.diagnose(head).site;
      return site ? Number(site.offset[2]) || 0 : 0;
    }
    /** Where north is in a model (data/georef northOf), from `bytes` when given (a preview's file); null when its file does not say. @param {string} id @param {Uint8Array|null} [bytes] */
    async function northOf(id, bytes) {
      const head = bytes ? await headOfBytes(bytes) : await headOf(id);
      return head === null ? null : georef.northOf(head);
    }
    /**
     * The files of a federation, each with its slot and how it is placed in the model's coordinates (data/federation placeLink): the
     * model first (slot 0), then its links, or the models of `ids`. A linked model has its place in the model's file as its slot, as
     * its federated ids do; a model that is not linked gets one past the links'. The 3D view and the clash check both place by this.
     * @param {string} id @param {{ids?: string[], bytesOf?: (slot: number) => Uint8Array|null}} [o] bytesOf: a preview's file in
     *   place of the one kept, by slot
     * @returns {Promise<Array<{slot: number, id: string, name: string, placed: {how: 'map'|'origin', why: string, crs: string, matrix: number[]|null}}>>}
     */
    async function placedFiles(id, o = {}) {
      const linked = await read(id);
      const placeOf = (fid, slot) => placementOf(fid, o.bytesOf ? o.bytesOf(slot) : null).catch((err) => { D.log('model-links', err); return null; });
      const nameOf = async (fid) => { const meta = await datasets.get(fid); return meta ? meta.name : fid; };
      const host = await placeOf(id, 0);
      /** @type {any[]} */ const out = [{ slot: 0, id, name: await nameOf(id), placed: { how: host ? 'map' : 'origin', why: '', crs: host ? host.crs : '', matrix: null } }];
      let past = MOST;
      for (const fid of (o.ids || linked).filter((x) => x !== id)) {
        const slot = linked.includes(fid) ? linked.indexOf(fid) + 1 : ++past;
        out.push({ slot, id: fid, name: await nameOf(fid), placed: fed.placeLink(host, await placeOf(fid, slot)) });
      }
      return out;
    }
    /** A linked model's extent in its own metres, from the meshes drawn (kept by meshesOf); null when its shapes cannot be read. @param {string} id */
    async function extentOf(id) {
      const meshes = await meshesOf(id).catch((err) => { D.log('model-links', 'extent', err); return null; });
      return meshes && meshes.elements ? draw.boundsOf(meshes) : null;
    }
    /** Whether the site of a model went into its conversion in this app (its log), so that its project coordinates are no longer its links'. */
    async function movedHere(id) {
      return (await datasets.log(id)).some((e) => {
        const d = e.details || {};
        if (e.action !== 'op' || d.op !== 'ifc_changeset' || !/"normalize_georeference"/.test(String((d.params && d.params.changes) || ''))) return false;
        const notes = d.result && d.result.report && d.result.report.notes;
        return !Array.isArray(notes) || notes.some((n) => /placement went into the map conversion/.test(String(n)));
      });
    }
    /**
     * A model's georeference and its links' (B-201): each file's diagnosis (data/georef diagnose) and how they stand to each other
     * (data/federation compareGeoref, in the links' order). A link's `slot` is its place in the model's file, as in the federated view.
     * Null for a model without an IFC file. @param {string} id @param {{bounds?: any, extents?: boolean, ids?: string[], signal?: AbortSignal, onProgress?: (share: number) => void}} [o]
     *   bounds: the model's extent in its own metres; extents: each linked model's extent is read too, for how far its building lies
     *   from its origin (P-597); ids: these models in place of its links; onProgress: how much of the files is read, 0 to 1
     * @returns {Promise<{host: any, links: Array<{slot: number, id: string, name: string, diagnosis: any}>, compare: any}|null>}
     */
    async function georefOf(id, o = {}) {
      const linked = (o.ids || await read(id)).filter((x) => x !== id);
      const reading = (n) => ({ signal: o.signal, onProgress: o.onProgress ? (share) => o.onProgress((n + share) / (linked.length + 1)) : undefined });
      const head = await headOf(id, reading(0));
      if (!head) return null;
      const links = [];
      for (const [i, lid] of linked.entries()) {
        const meta = await datasets.get(lid);
        const own = await headOf(lid, reading(i + 1)).catch((err) => { if (o.signal && o.signal.aborted) throw err; D.log('model-links', err); return null; });
        if (own) links.push({ slot: i + 1, id: lid, name: meta ? meta.name : lid, diagnosis: georef.diagnose(own, { bounds: o.extents ? await extentOf(lid) : null }) });
      }
      const host = georef.diagnose(head, { bounds: o.bounds || null });
      const movedLinks = [];
      if (!host.placement) for (const l of links) movedLinks.push(!!l.diagnosis.placement && await movedHere(l.id));
      return { host, links, compare: fed.compareGeoref(host, links.map((l) => l.diagnosis), { moved: links.length > 0 && await movedHere(id), movedLinks }) };
    }
    /**
     * What is worth a line before a model leaves the app (Exportera, Dela): a georeference that a step can put right, or a linked
     * model on another footing. @param {string} id @returns {Promise<'site'|'turned'|'north'|'mixed'|''>}
     */
    async function georefWarning(id) {
      const got = await georefOf(id);
      if (!got) return '';
      if (got.host.findings.some((f) => f.code === 'map_in_site' || f.code === 'map_in_geometry')) return 'site';
      const codes = got.host.findings.filter((f) => f.fix === 'normalize' && f.level !== 'info').map((f) => f.code);
      if (codes.some((c) => c === 'site_rotated' || c === 'site_offset')) return 'turned';
      if (codes.includes('double_rotation')) return 'north';
      return got.compare.links.some((l) => l.state === 'mixed') ? 'mixed' : '';
    }
    /**
     * The links of a model as the 3D view draws them (viz/model-draw setLinks): each linked model's meshes and name; `missing`
     * the names or ids of those that could not be read.
     * @param {string} id @returns {Promise<{links: Array<{id: string, name: string, meshes: any}>, missing: string[]}>}
     */
    async function linksOf(id) {
      const links = []; const missing = [];
      for (const lid of await read(id)) {
        const meta = await datasets.get(lid);
        try {
          const meshes = await meshesOf(lid);
          if (meshes) links.push({ id: lid, name: meta ? meta.name : lid, meshes }); else missing.push(meta ? meta.name : lid);
        } catch (err) { D.log('model-links', err); missing.push(meta ? meta.name : lid); }
      }
      return { links, missing };
    }
    return { MOST, UPS, NO_PLACE, places, setPlace, movedMatrix, boxPlaced, read, write, add, subscribe, candidates, isMesh, meshShift, meshesOf, headOf, spatialOf, placementOf, siteHeightOf, northOf, headOfBytes, placedFiles, georefOf, georefWarning, linksOf };
  });
})();
