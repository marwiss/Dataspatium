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

    /** The most Gaussian splats for a device (io/importers/splats, viz/model-splats): by the memory the browser tells of (Chromium, at most 8 GB), else by whether it is a phone. */
    function splatsMost(memory = /** @type {any} */ (navigator).deviceMemory || (matchMedia('(pointer: coarse)').matches ? 3 : 8)) { return memory >= 8 ? 2000000 : memory >= 4 ? 1000000 : memory >= 2 ? 500000 : 200000; }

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
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return false;
      const d1 = cross(c, d, a); const d2 = cross(c, d, b); const d3 = cross(a, b, c); const d4 = cross(a, b, d);
      return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
    }
    const same = (p, q) => p[0] === q[0] && p[1] === q[1];
    /**
     * A polygon in 3D as triangles: the outer ring and its holes are laid on the plane they lie nearest (by Newell's normal), each
     * hole is joined to the outer ring by a bridge to the nearest corner it sees, and ears are clipped. A ring that gives no ear
     * (it crosses itself) is finished as a fan. Indices are into the rings' points in order, outer ring first.
     * It stops now and then, so that one with thousands of corners can be cut in turns; both ways give the same triangles.
     * @param {number[][][]} rings outer ring first, without the closing point @returns {Generator<void, number[], void>} triangles as index triples
     */
    function* cutting(rings) {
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
        // The nearest corner that is seen, tried from the nearest.
        let best = -1; const far = poly.map((x) => (x.p[0] - M[0]) ** 2 + (x.p[1] - M[1]) ** 2);
        for (const k of poly.map((_x, at) => at).sort((a, b) => far[a] - far[b] || a - b)) {
          const P = poly[k].p; yield;
          if (edges.some(([a, b]) => !same(a, P) && !same(b, P) && !same(a, M) && !same(b, M) && crosses(M, P, a, b))) continue;
          best = k; break;
        }
        if (best < 0) continue;
        const loop = hole.slice(m).concat(hole.slice(0, m + 1));
        poly = poly.slice(0, best + 1).concat(loop, poly.slice(best));
      }
      // The corners left, each with the one before and after it. A corner that was no ear is not one until a neighbour or the corner
      // that stood in its way is gone (`why`: -1 not tried, itself when it turns inwards, else the corner in its way).
      const out = []; const m = poly.length; const next = new Int32Array(m); const prev = new Int32Array(m); const why = new Int32Array(m).fill(-1); const gone = new Uint8Array(m); let head = 0; let left = m; let steps = 0;
      for (let k = 0; k < m; k++) { next[k] = (k + 1) % m; prev[k] = (k + m - 1) % m; }
      while (left > 3) {
        let ear = -1; let k = head;
        do {
          if ((++steps & 1023) === 0) yield;
          if (why[k] < 0 || gone[why[k]]) {
            const a = poly[prev[k]].p; const b = poly[k].p; const c = poly[next[k]].p;
            if (cross(a, b, c) <= 0) why[k] = k;
            else {
              const x0 = Math.min(a[0], b[0], c[0]); const x1 = Math.max(a[0], b[0], c[0]); const y0 = Math.min(a[1], b[1], c[1]); const y1 = Math.max(a[1], b[1], c[1]); let way = -1;
              for (let q = next[next[k]]; q !== prev[k]; q = next[q]) {
                const x = poly[q].p; if (x[0] < x0 || x[0] > x1 || x[1] < y0 || x[1] > y1 || same(x, a) || same(x, b) || same(x, c)) continue;
                if (cross(a, b, x) >= 0 && cross(b, c, x) >= 0 && cross(c, a, x) >= 0) { way = q; break; }
              }
              if (way < 0) { ear = k; break; } why[k] = way; steps += 64;
            }
          }
          k = next[k];
        } while (k !== head);
        if (ear < 0) break;
        const a = prev[ear]; const c = next[ear]; out.push(poly[a].i, poly[ear].i, poly[c].i); next[a] = c; prev[c] = a; gone[ear] = 1; why[a] = -1; why[c] = -1; if (ear === head) head = c; left--;
      }
      const list = []; for (let k = head; list.length < left; k = next[k]) list.push(poly[k]);
      if (list.length === 3) out.push(list[0].i, list[1].i, list[2].i);
      else for (let k = 1; k + 1 < list.length; k++) out.push(list[0].i, list[k].i, list[k + 1].i);
      return out;
    }
    /** `cutting` at once. @param {number[][][]} rings @returns {number[]} */
    function triangulate(rings) { const go = cutting(rings); for (;;) { const x = go.next(); if (x.done) return x.value; } }
    /** `cutting` in turns, for outlines with thousands of corners. @param {number[][][]} rings @param {{due: () => boolean, rest: () => Promise<void>}} pace platform/turns' @returns {Promise<number[]>} */
    async function triangulateInTurns(rings, pace) { const go = cutting(rings); for (;;) { const x = go.next(); if (x.done) return x.value; if (pace.due()) await pace.rest(); } }

    // ---- glTF --------------------------------------------------------------------------------------------------------------
    /**
     * @typedef {{color?: number[], positions: ArrayLike<number>, index: ArrayLike<number>, uv?: ArrayLike<number>, texture?: any}} Piece one colour (or texture, engines/gltf) of an element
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
     * primitive per piece and a material per colour, with the piece's texture (engines/gltf) and its coordinates when it has one. The model's own axes have Z up (`up: 'z'`, as IFC, CityJSON, LandXML and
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
      /** @type {Map<any, number>} a picture -> its image */ const images = new Map();
      /** A texture's index: its picture once in the file however many materials show it, padded to four bytes. */
      const textureIndex = (x) => {
        if (!images.has(x.picture)) {
          const size = x.picture.bytes.length;
          const padded = new Uint8Array(size + ((4 - (size % 4)) % 4)); padded.set(x.picture.bytes);
          const view = add(padded); json.bufferViews[view].byteLength = size;
          json.images = (json.images || []).concat({ bufferView: view, mimeType: x.picture.type });
          images.set(x.picture, json.images.length - 1);
        }
        const webp = x.picture.type === 'image/webp';
        json.samplers = (json.samplers || []).concat({ magFilter: 9729, minFilter: 9987, wrapS: x.wrapS, wrapT: x.wrapT });
        const at = { sampler: json.samplers.length - 1 };
        if (webp) json.extensionsUsed = json.extensionsRequired = ['EXT_texture_webp'];
        json.textures = (json.textures || []).concat(webp ? Object.assign(at, { extensions: { EXT_texture_webp: { source: images.get(x.picture) } } }) : Object.assign(at, { source: images.get(x.picture) }));
        return json.textures.length - 1;
      };
      const material = (c, texture) => {
        const color = [c[0], c[1], c[2], c.length > 3 ? c[3] : 1];
        const plain = color.join(',');
        const own = texture ? materials.get(texture) || materials.set(texture, new Map()).get(texture) : materials;
        if (!own.has(plain)) {
          const made = { pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: 0, roughnessFactor: 1 }, alphaMode: color[3] < 1 || (texture && texture.blend) ? 'BLEND' : 'OPAQUE', doubleSided: true };
          if (texture) Object.assign(made.pbrMetallicRoughness, { baseColorTexture: { index: textureIndex(texture) } });
          if (texture && texture.cutoff) Object.assign(made, { alphaMode: 'MASK', alphaCutoff: texture.cutoff });
          json.materials.push(made);
          own.set(plain, json.materials.length - 1);
        }
        return own.get(plain);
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
          const indices = json.accessors.length - 1; const attributes = { POSITION: position };
          const textured = piece.texture && piece.uv && piece.uv.length === count * 2;
          if (textured) {
            json.accessors.push({ bufferView: add(Float32Array.from(piece.uv), 34962), componentType: 5126, count, type: 'VEC2' });
            Object.assign(attributes, { TEXCOORD_0: json.accessors.length - 1 });
          }
          primitives.push({ attributes, indices, material: material(piece.color || COLORS.default, textured ? piece.texture : null) });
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
     * Gaussian splats (P-436) have beside it each splat's scale, turn (x, y, z, w) and sRGB colour with its opacity, as glTF's own names for
     * what an application adds, so that other programs show the centres as points; `box` is where most of the group lies.
     * `intensities` (a scanner's own numbers, P-1097) go beside too, as `_INTENSITY`.
     * @param {Array<{id: number, guid: string, cls: string, positions: Float32Array, colors: Uint8Array, intensities?: Float32Array, min?: number[], max?: number[],
     *   splats?: {scales: Float32Array, turns: Int16Array, colors: Uint8Array}, box?: number[][]}>} groups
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
        if (g.intensities) json.meshes[json.meshes.length - 1].primitives[0].attributes._INTENSITY = json.accessors.push({ bufferView: add(g.intensities), componentType: 5126, count, type: 'SCALAR' }) - 1;
        if (g.splats) {
          const at = json.meshes[json.meshes.length - 1].primitives[0].attributes; const put = (name, array, more) => { at[name] = json.accessors.push(Object.assign({ bufferView: add(array), count }, more)) - 1; };
          put('_SPLAT_SCALE', g.splats.scales, { componentType: 5126, type: 'VEC3' }); put('_SPLAT_TURN', g.splats.turns, { componentType: 5122, normalized: true, type: 'VEC4' });
          put('_SPLAT_COLOR', g.splats.colors, { componentType: 5121, normalized: true, type: 'VEC4' });
        }
        json.nodes.push({ name: String(g.guid || ''), mesh: json.meshes.length - 1, extras: Object.assign({ step: g.id, class: String(g.cls || '') }, g.box ? { box: g.box } : {}) });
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

    return { GEOMETRY_FILE, COLORS, FAR, splatsMost, triangulate, triangulateInTurns, glb, pointsGlb, originOf, row, create, isMesh, source };
  });
})();
