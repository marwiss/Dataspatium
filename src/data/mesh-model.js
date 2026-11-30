// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Model datasets from triangle meshes without IFC (PLAN 12 c): OBJ, STL, CityJSON in 3D and LandXML's TIN surfaces. Their
 * elements are written as a binary glTF that is kept with the dataset as `geometry.glb` (kind geometry), the same file a large
 * model from the server keeps (data/model-server), so viz/model-draw draws them through engines/gltf and the export to glTF, the
 * 3D view, picking and hiding work as for any model. The rows have the IFC columns (data/model IFC_COLUMNS), the attributes go
 * to `_properties`, and `_meta.model` says `geometry: 'mesh'` with the format's name as `schema`. The file read is kept as kind
 * `source`, not `original`, so that nothing that reads an IFC file takes it for one. Coordinates far from zero (a CRS's metres)
 * are moved by `origin` before they become 32-bit floats, and the facts keep the move. A point cloud (io/importers/las) comes as
 * a glTF of points made already (`pointsGlb`, one node per class), given to create() as `glb` with its `origin`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/mesh-model', ['data/datasets', 'data/dataset-files', 'data/model'], (datasets, files, model) => {
    const GEOMETRY_FILE = 'geometry.glb';
    /** The surface colours of the formats' own meaning (linear RGBA, as glTF takes them); a mesh without one is grey. */
    const COLORS = { default: [0.8, 0.8, 0.8, 1], roof: [0.72, 0.36, 0.3, 1], wall: [0.88, 0.86, 0.82, 1], ground: [0.55, 0.55, 0.52, 1], terrain: [0.62, 0.68, 0.5, 1], water: [0.45, 0.62, 0.8, 1] };
    /** Coordinates beyond this are moved before they are written as 32-bit floats (a millimetre at a thousand kilometres is lost). */
    const FAR = 10000;

    // ---- triangulation -----------------------------------------------------------------------------------------------------
    /** Newell's normal of a ring of 3D points. */
    function normalOf(ring) {
      const n = [0, 0, 0];
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]; const q = ring[(i + 1) % ring.length];
        n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
      }
      return n;
    }
    const area2 = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    /** Whether two segments cross in their insides (touching at an end does not count). */
    function crosses(a, b, c, d) {
      const d1 = cross(c, d, a); const d2 = cross(c, d, b); const d3 = cross(a, b, c); const d4 = cross(a, b, d);
      return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    }
    const same = (p, q) => p[0] === q[0] && p[1] === q[1];
    /**
     * A polygon in 3D as triangles: the outer ring and its holes are laid on the plane they lie nearest (by Newell's normal), each
     * hole is joined to the outer ring by a bridge to the nearest corner it sees, and ears are clipped. A ring that gives no ear
     * (it crosses itself) is finished as a fan. Indices are into the rings' points in order, outer ring first.
     * @param {number[][][]} rings outer ring first, without the closing point @returns {number[]} triangles as index triples
     */
    function triangulate(rings) {
      const outer = rings[0] || [];
      if (outer.length < 3) return [];
      if (outer.length === 3 && rings.length === 1) return [0, 1, 2];
      const n = normalOf(outer);
      const ax = Math.abs(n[0]); const ay = Math.abs(n[1]); const az = Math.abs(n[2]);
      // Drop the axis of the largest normal component; keep the ring's turn the same as seen from the normal's side.
      const to2 = az >= ax && az >= ay ? (p) => (n[2] >= 0 ? [p[0], p[1]] : [p[1], p[0]]) : ax >= ay ? (p) => (n[0] >= 0 ? [p[1], p[2]] : [p[2], p[1]]) : (p) => (n[1] >= 0 ? [p[2], p[0]] : [p[0], p[2]]);
      let base = 0;
      const flat = rings.map((r) => { const out = r.map((p, i) => ({ p: to2(p), i: base + i })); base += r.length; return out; });
      let poly = flat[0];
      if (area2(poly.map((x) => x.p)) < 0) poly.reverse();
      const holes = flat.slice(1).filter((h) => h.length >= 3).map((h) => (area2(h.map((x) => x.p)) > 0 ? h.slice().reverse() : h));
      holes.sort((a, b) => Math.max(...b.map((x) => x.p[0])) - Math.max(...a.map((x) => x.p[0])));
      for (const hole of holes) {
        let m = 0;
        for (let k = 1; k < hole.length; k++) if (hole[k].p[0] > hole[m].p[0]) m = k;
        const M = hole[m].p;
        const edges = [];
        const ringEdges = (r) => r.forEach((x, k) => edges.push([x.p, r[(k + 1) % r.length].p]));
        ringEdges(poly); holes.forEach(ringEdges);
        let best = -1; let dist = Infinity;
        for (let k = 0; k < poly.length; k++) {
          const P = poly[k].p;
          const d = (P[0] - M[0]) ** 2 + (P[1] - M[1]) ** 2;
          if (d >= dist) continue;
          if (edges.some(([a, b]) => !same(a, P) && !same(b, P) && !same(a, M) && !same(b, M) && crosses(M, P, a, b))) continue;
          best = k; dist = d;
        }
        if (best < 0) continue;
        const loop = hole.slice(m).concat(hole.slice(0, m + 1));
        poly = poly.slice(0, best + 1).concat(loop, poly.slice(best));
      }
      const out = [];
      const list = poly.slice();
      let guard = list.length * list.length + 10;
      while (list.length > 3 && guard-- > 0) {
        let clipped = false;
        for (let k = 0; k < list.length; k++) {
          const a = list[(k + list.length - 1) % list.length]; const b = list[k]; const c = list[(k + 1) % list.length];
          if (cross(a.p, b.p, c.p) <= 0) continue;
          const inside = list.some((x) => x !== a && x !== b && x !== c && !same(x.p, a.p) && !same(x.p, b.p) && !same(x.p, c.p)
            && cross(a.p, b.p, x.p) >= 0 && cross(b.p, c.p, x.p) >= 0 && cross(c.p, a.p, x.p) >= 0);
          if (inside) continue;
          out.push(a.i, b.i, c.i);
          list.splice(k, 1);
          clipped = true;
          break;
        }
        if (!clipped) break;
      }
      if (list.length === 3) out.push(list[0].i, list[1].i, list[2].i);
      else for (let k = 1; k + 1 < list.length; k++) out.push(list[0].i, list[k].i, list[k + 1].i);
      return out;
    }

    // ---- glTF --------------------------------------------------------------------------------------------------------------
    /**
     * @typedef {{color?: number[], positions: ArrayLike<number>, index: ArrayLike<number>}} Piece one colour of an element
     * @typedef {{id: number, guid?: string, cls?: string, pieces: Piece[]}} Part an element: its id (1 to 16 777 215, as the view
     *   picks by colour), its own name (`guid`), its type and its triangles
     */
    /** The move that keeps the coordinates near zero: whole metres, none when they are near already. @param {Part[]} parts */
    function originOf(parts) {
      const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      for (const part of parts) for (const piece of part.pieces) for (let i = 0; i < piece.positions.length; i += 3) for (let k = 0; k < 3; k++) {
        const v = piece.positions[i + k];
        if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v;
      }
      if (!Number.isFinite(min[0])) return [0, 0, 0];
      return [0, 1, 2].map((k) => (Math.max(Math.abs(min[k]), Math.abs(max[k])) > FAR ? Math.round((min[k] + max[k]) / 2) : 0));
    }
    /**
     * The parts as a binary glTF: a node per element named by its `guid` with `extras.step` (the id) and `extras.class`, a
     * primitive per piece and a material per colour. The model's own axes have Z up (`up: 'z'`, as IFC, CityJSON, LandXML and
     * STL) or Y up (`up: 'y'`, as OBJ); glTF and the view have Y up, so Z up is turned: (x, y, z) becomes (x, z, -y).
     * @param {Part[]} parts @param {{up?: 'y'|'z', origin?: number[]}} [options] @returns {Uint8Array}
     */
    function glb(parts, options = {}) {
      const origin = options.origin || [0, 0, 0];
      const zUp = options.up !== 'y';
      const json = { asset: { version: '2.0', generator: 'Dataspatium' }, scene: 0, scenes: [{ nodes: /** @type {number[]} */ ([]) }], nodes: [], meshes: [], materials: [], buffers: [{ byteLength: 0 }], bufferViews: [], accessors: [] };
      const chunks = []; let offset = 0;
      const add = (array, target) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
        chunks.push(bytes); offset += bytes.length;
        return json.bufferViews.length - 1;
      };
      const materials = new Map();
      const material = (c) => {
        const color = [c[0], c[1], c[2], c.length > 3 ? c[3] : 1];
        const key = color.join(',');
        if (!materials.has(key)) {
          json.materials.push({ pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 1 }, alphaMode: color[3] < 1 ? 'BLEND' : 'OPAQUE', doubleSided: true });
          materials.set(key, json.materials.length - 1);
        }
        return materials.get(key);
      };
      for (const part of parts) {
        const primitives = [];
        for (const piece of part.pieces) {
          const count = piece.positions.length / 3;
          if (!count || piece.index.length < 3) continue;
          const pos = new Float32Array(piece.positions.length);
          const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < pos.length; i += 3) {
            const x = piece.positions[i] - origin[0]; const y = piece.positions[i + 1] - origin[1]; const z = piece.positions[i + 2] - origin[2];
            pos[i] = x; pos[i + 1] = zUp ? z : y; pos[i + 2] = zUp ? -y : z;
            for (let k = 0; k < 3; k++) { if (pos[i + k] < min[k]) min[k] = pos[i + k]; if (pos[i + k] > max[k]) max[k] = pos[i + k]; }
          }
          json.accessors.push({ bufferView: add(pos, 34962), componentType: 5126, count, type: 'VEC3', min, max });
          const position = json.accessors.length - 1;
          const index = Uint32Array.from(piece.index);
          json.accessors.push({ bufferView: add(index, 34963), componentType: 5125, count: index.length - (index.length % 3), type: 'SCALAR' });
          primitives.push({ attributes: { POSITION: position }, indices: json.accessors.length - 1, material: material(piece.color || COLORS.default) });
        }
        if (!primitives.length) continue;
        json.meshes.push({ primitives });
        json.nodes.push({ name: String(part.guid || ''), mesh: json.meshes.length - 1, extras: { step: part.id, class: String(part.cls || '') } });
        json.scenes[0].nodes.push(json.nodes.length - 1);
      }
      json.buffers[0].byteLength = offset;
      const head = new TextEncoder().encode(JSON.stringify(json));
      const headLen = head.length + ((4 - (head.length % 4)) % 4);
      const total = 12 + 8 + headLen + 8 + offset;
      const out = new Uint8Array(total);
      const view = new DataView(out.buffer);
      view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
      view.setUint32(12, headLen, true); view.setUint32(16, 0x4e4f534a, true);
      out.set(head, 20); out.fill(0x20, 20 + head.length, 20 + headLen);
      view.setUint32(20 + headLen, offset, true); view.setUint32(24 + headLen, 0x004e4942, true);
      let at = 28 + headLen;
      for (const c of chunks) { out.set(c, at); at += c.length; }
      return out;
    }

    /**
     * Point groups as a binary glTF of points (mode 0): a node per group (a point cloud's class) named by its `guid` with
     * `extras.step` and `extras.class`, its positions as 32-bit floats already in glTF's frame (Y up, moved to near zero) and a
     * colour per point as linear RGBA bytes (COLOR_0, normalised). engines/gltf reads it into one batch of points.
     * @param {Array<{id: number, guid: string, cls: string, positions: Float32Array, colors: Uint8Array, min?: number[], max?: number[]}>} groups
     * @returns {Uint8Array}
     */
    function pointsGlb(groups) {
      const json = { asset: { version: '2.0', generator: 'Dataspatium' }, scene: 0, scenes: [{ nodes: /** @type {number[]} */ ([]) }], nodes: [], meshes: [], buffers: [{ byteLength: 0 }], bufferViews: [], accessors: [] };
      const chunks = []; let offset = 0;
      const add = (array) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 });
        chunks.push(bytes); offset += bytes.length;
        return json.bufferViews.length - 1;
      };
      for (const g of groups) {
        const count = g.positions.length / 3;
        if (!count) continue;
        let min = g.min; let max = g.max;
        if (!min || !max) {
          min = [Infinity, Infinity, Infinity]; max = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < g.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = g.positions[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
        }
        json.accessors.push({ bufferView: add(g.positions), componentType: 5126, count, type: 'VEC3', min, max });
        json.accessors.push({ bufferView: add(g.colors), componentType: 5121, normalized: true, count, type: 'VEC4' });
        json.meshes.push({ primitives: [{ attributes: { POSITION: json.accessors.length - 2, COLOR_0: json.accessors.length - 1 }, mode: 0 }] });
        json.nodes.push({ name: String(g.guid || ''), mesh: json.meshes.length - 1, extras: { step: g.id, class: String(g.cls || '') } });
        json.scenes[0].nodes.push(json.nodes.length - 1);
      }
      json.buffers[0].byteLength = offset;
      const head = new TextEncoder().encode(JSON.stringify(json));
      const headLen = head.length + ((4 - (head.length % 4)) % 4);
      const total = 28 + headLen + offset;
      const out = new Uint8Array(total);
      const view = new DataView(out.buffer);
      view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
      view.setUint32(12, headLen, true); view.setUint32(16, 0x4e4f534a, true);
      out.set(head, 20); out.fill(0x20, 20 + head.length, 20 + headLen);
      view.setUint32(20 + headLen, offset, true); view.setUint32(24 + headLen, 0x004e4942, true);
      let at = 28 + headLen;
      for (const c of chunks) { out.set(c, at); at += c.length; }
      return out;
    }

    // ---- the dataset -------------------------------------------------------------------------------------------------------
    /**
     * A row of the IFC columns from what a mesh format has: id, guid (the element's own name or id in the file), typ, namn and the
     * rest by their column names.
     * @param {Record<string, any>} r @returns {any[]}
     */
    const row = (r) => model.IFC_COLUMNS.map((c) => (c.name === 'kategori' ? r.kategori || 'byggdel' : r[c.name] === undefined || r[c.name] === '' ? null : r[c.name]));
    /** The number of triangles of the parts. @param {Part[]} parts */
    const trianglesOf = (parts) => parts.reduce((n, p) => n + p.pieces.reduce((m, x) => m + Math.floor(x.index.length / 3), 0), 0);

    /**
     * A model dataset from mesh parts (see the head of the file).
     * @param {{name: string, format: string, schema: string, fileName: string, bytes?: Uint8Array, type?: string, parts: Part[],
     *   rows: any[][], properties?: any[][], up?: 'y'|'z', facts?: Record<string, any>, source?: any, importOptions?: any,
     *   glb?: Uint8Array, origin?: number[]}} input
     *   rows in the IFC columns (row()), one per part with the part's id; properties as `_properties` rows; `glb` a geometry made
     *   already (a point cloud's, pointsGlb) with the `origin` it was moved by, in place of `parts`
     * @returns {Promise<any>} the dataset's meta
     */
    async function create(input) {
      if (!input.glb && (!input.parts.length || !trianglesOf(input.parts))) throw new Error(D.t('mesh.err.empty'));
      const origin = input.glb ? input.origin || [0, 0, 0] : originOf(input.parts);
      const bytes = input.glb || glb(input.parts, { up: input.up, origin });
      const handle = await datasets.createEmpty({ name: input.name, columns: model.IFC_COLUMNS, kind: 'model', source: input.source || null, description: '' });
      try {
        const e = handle.engine;
        await e.run('create table _properties (id integer, uppsattning text, namn text, varde text, tal real, enhet text, kalla text)');
        await e.run('create table _quantities (id integer, uppsattning text, namn text, varde real, slag text, enhet text)');
        await e.run('create table _entities (id integer primary key, typ text, attribut text)');
        for (let i = 0; i < input.rows.length; i += 5000) await datasets.appendImportRows(handle, input.rows.slice(i, i + 5000));
        if (input.properties && input.properties.length) await e.insertRows('_properties', ['id', 'uppsattning', 'namn', 'varde', 'tal', 'enhet', 'kalla'], input.properties);
        await e.run('create index _properties_id on _properties (id)');
        await e.run('create index _quantities_id on _quantities (id)');
        const kept = [{ name: GEOMETRY_FILE, kind: 'geometry', type: 'model/gltf-binary', bytes }];
        if (input.bytes) kept.push({ name: input.fileName, kind: 'source', type: input.type || 'application/octet-stream', bytes: input.bytes });
        await files.put(handle, kept);
        const counts = new Map();
        for (const r of input.rows) counts.set(r[2], (counts.get(r[2]) || 0) + 1);
        const summary = Object.assign({
          schema: input.schema, format: input.format, geometry: 'mesh', units: {}, entities: input.rows.length, rows: input.rows.length, elements: input.rows.length, rooms: 0,
          types: Array.from(counts, ([name, count]) => ({ name: String(name || ''), count })).sort((a, b) => b.count - a.count).slice(0, 400),
          storeys: [], properties: input.properties ? input.properties.length : 0, triangles: input.glb ? 0 : trianglesOf(input.parts), origin, up: input.up === 'y' ? 'y' : 'z', file: input.fileName,
        }, input.facts || {});
        handle.meta.model = summary;
        await e.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(summary)]);
        return await datasets.finishImport(handle, input.importOptions ? { importOptions: input.importOptions } : {});
      } catch (err) { datasets.abortImport(handle); throw err; }
    }
    /** Whether a model dataset draws a mesh of its own (not IFC). @param {any} meta */
    const isMesh = (meta) => !!(meta && meta.kind === 'model' && meta.model && meta.model.geometry === 'mesh');
    /** The file a mesh model was read from, or null. @param {string} id @returns {Promise<{name: string, bytes: Uint8Array}|null>} */
    async function source(id) {
      const list = await files.list(id, 'source');
      if (!list.length) return null;
      const f = await files.read(id, list[0].name, 'source');
      return f ? { name: list[0].name, bytes: f.bytes } : null;
    }

    return { GEOMETRY_FILE, COLORS, FAR, triangulate, glb, pointsGlb, originOf, row, create, isMesh, source };
  });
})();
