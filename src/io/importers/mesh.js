// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Triangle meshes (PLAN 12 c): Wavefront OBJ and STL, ASCII and binary, as model datasets that open in 3D (data/mesh-model).
 * OBJ: an element per object (`o`), or per group (`g`) when the file has no objects, else one; its faces with more than three
 * corners are triangulated in their plane, negative indices count back from the last vertex, and the materials named by
 * `usemtl` are listed in the column material (the .mtl file with their colours is not read). OBJ has Y up, as glTF, and is
 * drawn as it is. STL: an element per `solid` of an ASCII file, one for a binary file (whose size is 84 bytes and 50 per
 * triangle, whatever its header says); STL has Z up. Neither format has units: the numbers are kept as they are (STL from
 * 3D printing is often in millimetres). Normals, texture coordinates, lines and points are not read.
 * glTF 2.0, as JSON (`.gltf`) or binary (`.glb`): an element per node with a mesh (its children's meshes belong to it), named by
 * the node's name, with its `extras` as properties and its class from `extras.class` when it has one. The file's buffers are the
 * GLB's own chunk or `data:` URIs inside the file; a buffer in a file of its own (a `.bin` beside it) is refused, since the app
 * fetches nothing for a file. Meshes compressed by Draco or meshopt are refused too. The nodes' transforms are applied by
 * engines/gltf in its worker, glTF has Y up as the view, and the colours are the materials' base colours
 * and their base colour textures (P-524): a picture inside the file (a `data:` URI or the buffer), as PNG, JPEG or WebP. A picture in a file
 * of its own is not fetched: the surface keeps its colour, and the preview says how many are missing.
 * USD (`.usdz`, `.usd`, `.usda`, `.usdc`), COLLADA (`.dae`) and 3MF are read by io/importers/mesh-scene (the group 'scenes').
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/mesh', ['data/mesh-model'], (mesh) => {
    const EXT = /\.(obj|stl|gltf|glb|usdz|usd[ac]?|dae|3mf)$/i;
    /** Extensions that change how a mesh's numbers are stored, which engines/gltf does not read. */
    const PACKED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return EXT.test(String((file && file.name) || '')); }
    /** Whether bytes are a binary STL: 80 bytes of header, a count, and 50 bytes per triangle. @param {Uint8Array} b @param {number} size */
    function isBinaryStl(b, size) {
      if (size < 84 || b.length < 84) return false;
      const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(80, true);
      return size === 84 + 50 * n;
    }

    /** A part's corners kept in their own buffer: global vertex indices become local ones. */
    function partBuilder(id, guid, cls) {
      const local = new Map(); const positions = []; const index = [];
      return {
        id, guid, cls, materials: new Set(), index, positions,
        at(V, g) { let k = local.get(g); if (k === undefined) { k = positions.length / 3; local.set(g, k); positions.push(V[g * 3], V[g * 3 + 1], V[g * 3 + 2]); } return k; },
      };
    }

    /**
     * An OBJ text as parts (see the head of the file).
     * @param {string} text @returns {Promise<{parts: any[], vertices: number}>}
     */
    async function readObj(text) {
      const lines = String(text || '').split(/\r?\n/);
      const byObject = /^o\s/m.test(text);
      const V = [];
      const parts = []; let part = null; let material = '';
      const start = (name) => { part = partBuilder(parts.length + 1, name || String(parts.length + 1), byObject ? 'Object' : 'Group'); parts.push(part); };
      let since = performance.now();
      for (let n = 0; n < lines.length; n++) {
        const line = lines[n].trim();
        if (!line || line[0] === '#') continue;
        const sp = line.search(/\s/);
        const key = sp < 0 ? line : line.slice(0, sp);
        const rest = sp < 0 ? '' : line.slice(sp + 1).trim();
        if (key === 'v') { const v = rest.split(/\s+/).map(Number); if (v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) throw new Error(D.t('import.err.obj', { line: n + 1 })); V.push(v[0], v[1], v[2]); } else if (key === 'o' || (key === 'g' && !byObject)) start(rest);
        else if (key === 'usemtl') material = rest;
        else if (key === 'f') {
          if (!part) start('');
          const count = V.length / 3;
          const corners = rest.split(/\s+/).map((tok) => { const i = parseInt(tok, 10); return i < 0 ? count + i : i - 1; });
          if (corners.length < 3 || corners.some((i) => !(i >= 0 && i < count))) throw new Error(D.t('import.err.obj', { line: n + 1 }));
          const local = corners.map((g) => part.at(V, g));
          if (local.length === 3) part.index.push(local[0], local[1], local[2]);
          else {
            const ring = local.map((k) => [part.positions[k * 3], part.positions[k * 3 + 1], part.positions[k * 3 + 2]]);
            for (const k of mesh.triangulate([ring])) part.index.push(local[k]);
          }
          if (material) part.materials.add(material);
        }
        if ((n & 4095) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      return { parts: parts.filter((p) => p.index.length), vertices: V.length / 3 };
    }

    /**
     * An STL file as parts: ASCII by its words, binary by its size (see the head of the file).
     * @param {Uint8Array} bytes @returns {Promise<{parts: any[], binary: boolean, name: string}>}
     */
    async function readStl(bytes) {
      if (isBinaryStl(bytes, bytes.length)) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const n = dv.getUint32(80, true);
        const positions = new Float64Array(n * 9);
        for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) positions[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true);
        const header = new TextDecoder('latin1').decode(bytes.subarray(0, 80)).replace(/\0[\s\S]*$/, '').replace(/^solid\s*/i, '').trim();
        const index = new Uint32Array(n * 3).map((_v, i) => i);
        return { parts: n ? [{ id: 1, guid: header || '1', cls: 'Solid', materials: new Set(), positions, index }] : [], binary: true, name: header };
      }
      const text = new TextDecoder('utf-8').decode(bytes);
      if (!/^\s*solid\b/i.test(text)) throw new Error(D.t('import.err.stl'));
      const parts = []; let part = null;
      const re = /\b(solid|vertex|endsolid)\b([^\n]*)/gi;
      let m; let since = performance.now(); let count = 0;
      while ((m = re.exec(text))) {
        const word = m[1].toLowerCase();
        if (word === 'solid') { part = { id: parts.length + 1, guid: m[2].trim() || String(parts.length + 1), cls: 'Solid', materials: new Set(), positions: [], index: [] }; parts.push(part); } else if (word === 'endsolid') part = null;
        else {
          const v = m[2].trim().split(/\s+/).map(Number);
          if (!part || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) throw new Error(D.t('import.err.stl'));
          part.index.push(part.positions.length / 3);
          part.positions.push(v[0], v[1], v[2]);
        }
        if ((++count & 8191) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      for (const p of parts) p.index.length -= p.index.length % 3;
      return { parts: parts.filter((p) => p.index.length), binary: false, name: parts[0] ? parts[0].guid : '' };
    }

    // ---- glTF --------------------------------------------------------------------------------------------------------------
    /** Whether bytes are a binary glTF (the magic `glTF`, version 2). @param {Uint8Array} b */
    const isGlb = (b) => b.length >= 20 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46 && (b[4] | (b[5] << 8)) === 2;
    /** The bytes of a `data:` URI, base64 or percent-encoded. @param {string} uri @returns {Uint8Array} */
    function dataUri(uri) {
      const comma = uri.indexOf(',');
      const head = uri.slice(0, comma); const body = uri.slice(comma + 1);
      if (/;base64$/i.test(head)) {
        const bin = atob(body.replace(/\s+/g, ''));
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      const out = [];
      for (let i = 0; i < body.length; i++) {
        if (body[i] === '%' && /^[0-9a-f]{2}$/i.test(body.slice(i + 1, i + 3))) { out.push(parseInt(body.slice(i + 1, i + 3), 16)); i += 2; } else out.push(body.charCodeAt(i) & 255);
      }
      return Uint8Array.from(out);
    }
    /** A glTF JSON and its one binary buffer packed as a GLB. @param {any} json @param {Uint8Array} bin */
    function pack(json, bin) {
      const head = new TextEncoder().encode(JSON.stringify(json));
      const headLen = head.length + ((4 - (head.length % 4)) % 4); const binLen = bin.length + ((4 - (bin.length % 4)) % 4);
      const total = 28 + headLen + binLen;
      const out = new Uint8Array(total); const view = new DataView(out.buffer);
      view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, total, true);
      view.setUint32(12, headLen, true); view.setUint32(16, 0x4e4f534a, true);
      out.set(head, 20); out.fill(0x20, 20 + head.length, 20 + headLen);
      view.setUint32(20 + headLen, binLen, true); view.setUint32(24 + headLen, 0x004e4942, true);
      out.set(bin, 28 + headLen);
      return out;
    }
    /**
     * A glTF file (JSON or GLB) as its JSON and one GLB with every buffer in its BIN chunk, which engines/gltf reads; refused when
     * it is not glTF 2.0, when a buffer lies in a file of its own and when its meshes are compressed (see the head of the file).
     * @param {Uint8Array} bytes @returns {{json: any, glb: Uint8Array, binary: boolean, missing: number}} missing: the pictures that lie outside the file
     */
    function gltfOf(bytes) {
      const binary = isGlb(bytes);
      let json = null; let bin = null;
      try {
        if (binary) {
          const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          const length = Math.min(dv.getUint32(8, true), bytes.length);
          for (let at = 12; at + 8 <= length;) {
            const len = dv.getUint32(at, true); const type = dv.getUint32(at + 4, true);
            if (type === 0x4e4f534a && !json) json = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(at + 8, at + 8 + len)));
            else if (type === 0x004e4942 && !bin) bin = bytes.subarray(at + 8, at + 8 + len);
            at += 8 + len;
          }
        } else json = JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''));
      } catch (_err) { json = null; }
      if (!json || typeof json !== 'object' || !json.asset || typeof json.asset !== 'object') throw new Error(D.t('import.err.gltf'));
      const version = String(json.asset.version || '');
      if (!/^2\./.test(version)) throw new Error(D.t('mesh.err.gltfVersion', { version: version || '?' }));
      const packed = (Array.isArray(json.extensionsRequired) ? json.extensionsRequired : []).filter((n) => PACKED.includes(n));
      if (packed.length) throw new Error(D.t('mesh.err.gltfPacked', { names: packed.join(', ') }));
      const buffers = (Array.isArray(json.buffers) ? json.buffers : []).map((b, i) => {
        if (b && b.uri === undefined && i === 0 && bin) return bin;
        const uri = String((b && b.uri) || '');
        if (!/^data:/i.test(uri)) throw new Error(D.t('mesh.err.gltfExternal', { uri: uri.slice(0, 120) || '?' }));
        return dataUri(uri);
      });
      const starts = []; let total = 0;
      for (const b of buffers) { starts.push(total); total += b.length + ((4 - (b.length % 4)) % 4); }
      const all = new Uint8Array(total);
      buffers.forEach((b, i) => all.set(b, starts[i]));
      // The pictures inside the file go along in the one buffer; one in a file of its own stays without a buffer and is counted.
      const views = (json.bufferViews || []).map((v) => Object.assign({}, v, { buffer: 0, byteOffset: (v.byteOffset || 0) + (starts[v.buffer || 0] || 0) }));
      const extra = []; let missing = 0;
      const images = (Array.isArray(json.images) ? json.images : []).map((image) => {
        if (image && image.bufferView !== undefined) return { bufferView: image.bufferView };
        let bytes = null;
        try { bytes = image && /^data:/i.test(String(image.uri || '')) ? dataUri(String(image.uri)) : null; } catch (_err) { bytes = null; }
        if (!bytes || !bytes.length) { missing++; return {}; }
        views.push({ buffer: 0, byteOffset: total, byteLength: bytes.length });
        extra.push({ at: total, bytes }); total += bytes.length + ((4 - (bytes.length % 4)) % 4);
        return { bufferView: views.length - 1 };
      });
      const whole = extra.length ? new Uint8Array(total) : all;
      if (extra.length) { whole.set(all); for (const x of extra) whole.set(x.bytes, x.at); }
      const shaped = Object.assign({}, json, { buffers: [{ byteLength: total }], images, bufferViews: views });
      return { json, glb: pack(shaped, whole), binary, missing };
    }
    /** A property's value as text (an object or a list as JSON). */
    const valueOf = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v));
    /**
     * A glTF file as parts: an element per node with a mesh, its triangles taken out of engines/gltf's batches in the view's
     * frame (Y up, the nodes' transforms applied), with the node's name, class and extras.
     * @param {Uint8Array} bytes @returns {Promise<{parts: any[], binary: boolean, version: string, generator: string, missing: number, textures: number}>}
     */
    async function readGltf(bytes) {
      const got = gltfOf(bytes);
      // engines/gltf loads with the group 'families' (src/boot.js), as it does for a model from the server.
      const gltf = await D.ensure(['families'], () => D.require('engines/gltf'));
      const m = await gltf.meshes(got.glb, { sequential: true });
      /** @type {Map<number, any[]>} */
      const pieces = new Map();
      let since = performance.now();
      for (let r = 0; r < m.ranges.length; r += 4) {
        const id = m.ranges[r]; const batch = m.batches[m.ranges[r + 1]]; const first = m.ranges[r + 2]; const count = m.ranges[r + 3];
        // Points (a glTF point cloud) make no surface of an element here; a LAS file is read by io/importers/las.
        if (count < 3 || batch.points) continue;
        const local = new Map(); const positions = []; const index = []; const uv = [];
        for (let k = first; k < first + count; k++) {
          const g = batch.index[k];
          let l = local.get(g);
          if (l === undefined) { l = positions.length / 3; local.set(g, l); positions.push(batch.positions[g * 3], batch.positions[g * 3 + 1], batch.positions[g * 3 + 2]); if (batch.uv) uv.push(batch.uv[g * 2], batch.uv[g * 2 + 1]); }
          index.push(l);
        }
        if (!pieces.has(id)) pieces.set(id, []);
        pieces.get(id).push(Object.assign({ color: Array.from(batch.color), positions, index }, batch.uv ? { uv, texture: batch.texture } : {}));
        if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      const nodes = Array.isArray(got.json.nodes) ? got.json.nodes : [];
      const parts = m.nodes.filter((n) => pieces.has(n.id)).map((n) => {
        const node = nodes[n.node] || {};
        const extras = node.extras && typeof node.extras === 'object' && !Array.isArray(node.extras) ? node.extras : {};
        const name = typeof node.name === 'string' ? node.name : '';
        return { id: n.id, guid: name || String(n.id), name, cls: typeof extras.class === 'string' && extras.class ? extras.class : 'Node', extras, materials: new Set(), pieces: pieces.get(n.id) };
      });
      return { parts, binary: got.binary, version: String(got.json.asset.version), generator: String(got.json.asset.generator || ''), missing: got.missing,
        textures: new Set(m.batches.filter((b) => b.texture).map((b) => b.texture.picture)).size };
    }

    /** The file read once: its format, its parts and its facts. @param {File} file */
    function read(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (isGlb(bytes) || /\.(gltf|glb)$/i.test(file.name) || (/\.json$/i.test(file.name) && D.require('io/sniff').gltfJson(new TextDecoder('utf-8').decode(bytes.subarray(0, 65536))))) {
            const got = await readGltf(bytes);
            return { format: got.binary ? 'glb' : 'gltf', schema: 'glTF ' + got.version, binary: got.binary, generator: got.generator, textures: got.textures, missing: got.missing, up: /** @type {'y'} */ ('y'), parts: got.parts, bytes, type: got.binary ? 'model/gltf-binary' : 'model/gltf+json' };
          }
          if (/\.(usdz|usd[ac]?|dae|3mf)$/i.test(file.name)) {
            const scene = await D.ensure(['scenes'], () => D.require('io/importers/mesh-scene'));
            const got = /\.dae$/i.test(file.name) ? await scene.readDae(new TextDecoder('utf-8').decode(bytes)) : /\.3mf$/i.test(file.name) ? await scene.read3mf(file) : await scene.readUsd(file);
            return Object.assign(got, { bytes });
          }
          if (/\.obj$/i.test(file.name)) {
            const got = await readObj(new TextDecoder('utf-8').decode(bytes));
            return { format: 'obj', schema: 'OBJ', up: /** @type {'y'} */ ('y'), parts: got.parts, bytes, type: 'model/obj' };
          }
          const got = await readStl(bytes);
          return { format: 'stl', schema: 'STL', binary: got.binary, up: /** @type {'z'} */ ('z'), parts: got.parts, bytes, type: 'model/stl' };
        })();
        cache.set(file, p);
      }
      return p;
    }
    const trianglesOf = (part) => (part.pieces ? part.pieces.reduce((n, x) => n + Math.floor(x.index.length / 3), 0) : Math.floor(part.index.length / 3));
    const baseName = (name) => String(name || D.t('model.name.default')).replace(/\.[^.]+$/, '');

    /** Preview for Inhämta: the facts, and a row per element (type, name, triangles). @param {File} file */
    async function preview(file) {
      const got = await read(file);
      if (!got.parts.length) throw new Error(D.t('mesh.err.empty'));
      const triangles = got.parts.reduce((n, p) => n + trianglesOf(p), 0);
      const rows = got.parts.map((p) => [p.cls, p.name || p.guid, trianglesOf(p)]);
      return { kind: 'model', format: got.format, model: { schema: got.schema, format: got.format, geometry: 'mesh', up: got.up, elements: got.parts.length, triangles, textures: got.textures || 0, texturesMissing: got.missing || 0, left: got.left || null },
        header: true, columns: ['typ', 'namn', 'trianglar'], declaredTypes: ['text', 'text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, datasetName: baseName(file.name) };
    }
    /** The elements as a plain table (when someone insists on a table). @param {File} file */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: p.format, declaredTypes: p.declaredTypes } };
    }
    /** The formats that do not say which axis is up: the person can (G461). */
    const UNSAID = ['obj', 'stl'];
    /** @param {any} got read's @param {any} up the person's choice @returns {'y'|'z'} */
    const upOf = (got, up) => (UNSAID.includes(got.format) && (up === 'y' || up === 'z') ? up : got.up);
    const drawn = (got) => got.parts.map((p) => ({ id: p.id, guid: p.guid, cls: p.cls, pieces: p.pieces || [{ positions: p.positions, index: p.index }] }));
    /** Another axis up in a model taken in: its shapes are made again of the file kept, turned. @param {string} id @param {'y'|'z'} up @returns {Promise<any>} the dataset's meta */
    async function turnUp(id, up) {
      const src = await mesh.source(id); if (!src) throw new Error(D.t('meshifc.err.source'));
      const got = await read(new File([/** @type {any} */ (src.bytes)], src.name));
      const datasets = D.require('data/datasets'); const files = D.require('data/dataset-files'); const handle = await datasets.ensureOpen(id);
      const bytes = mesh.glb(drawn(got), { up: upOf(got, up), origin: handle.meta.model.origin });
      const facts = Object.assign({}, handle.meta.model, { up: upOf(got, up) });
      // In one call to the engine: who reads the file meanwhile gets the old one or the new one, never none.
      await handle.engine.execMany([`delete from ${files.TABLE} where kind = 'geometry'`,
        { sql: `insert into ${files.TABLE} (name, kind, type, size, bytes) values (?, ?, ?, ?, ?)`, params: [mesh.GEOMETRY_FILE, 'geometry', 'model/gltf-binary', bytes.byteLength, bytes] }]);
      handle.meta.model = facts;
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(facts)]);
      return datasets.save(id);
    }
    /** One file, one model dataset in 3D with the file kept. `options.up`: the axis that is up, for a format that does not say. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const got = await read(file);
      const rows = got.parts.map((p) => mesh.row({ id: p.id, guid: p.guid, typ: p.cls, namn: p.name || p.guid, material: Array.from(p.materials).join(', ') }));
      const properties = got.parts.map((p) => [p.id, got.schema, 'trianglar', String(trianglesOf(p)), trianglesOf(p), null, got.format.toUpperCase()]);
      // glTF: the node's name and its extras, a property each (numbers also as numbers).
      for (const p of got.parts) {
        if (p.name) properties.push([p.id, got.schema, 'namn', p.name, null, null, got.format.toUpperCase()]);
        for (const [key, v] of Object.entries(p.extras || {})) if (v !== null && v !== undefined) properties.push([p.id, 'extras', key, valueOf(v), typeof v === 'number' && Number.isFinite(v) ? v : null, null, got.format.toUpperCase()]);
      }
      return mesh.create({
        name: name || baseName(file.name), format: got.format, schema: got.schema, fileName: file.name, bytes: got.bytes, type: got.type,
        parts: drawn(got), rows, properties, up: upOf(got, options && options.up),
        facts: got.format === 'stl' ? { binary: !!got.binary } : got.format === 'glb' || got.format === 'gltf' ? Object.assign({ binary: !!got.binary, generator: got.generator }, got.textures ? { textures: got.textures } : {}, got.missing ? { texturesMissing: got.missing } : {}) : got.left && Object.values(got.left).some(Boolean) ? { left: got.left } : {},
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: got.format },
      });
    }

    return { id: 'mesh', kind: 'model', detect, preview, parse, importFile, UNSAID, turnUp, read, readObj, readStl, readGltf, isBinaryStl, isGlb };
  });
})();
