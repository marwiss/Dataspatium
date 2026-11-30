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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/mesh', ['data/mesh-model'], (mesh) => {
    const EXT = /\.(obj|stl)$/i;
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

    /** The file read once: its format, its parts and its facts. @param {File} file */
    function read(file) {
      let p = cache.get(file);
      if (!p) {
        p = (async () => {
          const bytes = new Uint8Array(await file.arrayBuffer());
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
    const trianglesOf = (part) => Math.floor(part.index.length / 3);
    const baseName = (name) => String(name || D.t('model.name.default')).replace(/\.[^.]+$/, '');

    /** Preview for Inhämta: the facts, and a row per element (type, name, triangles). @param {File} file */
    async function preview(file) {
      const got = await read(file);
      if (!got.parts.length) throw new Error(D.t('mesh.err.empty'));
      const triangles = got.parts.reduce((n, p) => n + trianglesOf(p), 0);
      const rows = got.parts.map((p) => [p.cls, p.guid, trianglesOf(p)]);
      return { kind: 'model', format: got.format, model: { schema: got.schema, format: got.format, geometry: 'mesh', elements: got.parts.length, triangles },
        header: true, columns: ['typ', 'namn', 'trianglar'], declaredTypes: ['text', 'text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, datasetName: baseName(file.name) };
    }
    /** The elements as a plain table (when someone insists on a table). @param {File} file */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: p.format, declaredTypes: p.declaredTypes } };
    }
    /** One file, one model dataset in 3D with the file kept. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const got = await read(file);
      const rows = got.parts.map((p) => mesh.row({ id: p.id, guid: p.guid, typ: p.cls, namn: p.guid, material: Array.from(p.materials).join(', ') }));
      const properties = got.parts.map((p) => [p.id, got.schema, 'trianglar', String(trianglesOf(p)), trianglesOf(p), null, got.format.toUpperCase()]);
      return mesh.create({
        name: name || baseName(file.name), format: got.format, schema: got.schema, fileName: file.name, bytes: got.bytes, type: got.type,
        parts: got.parts.map((p) => ({ id: p.id, guid: p.guid, cls: p.cls, pieces: [{ positions: p.positions, index: p.index }] })), rows, properties, up: got.up, facts: got.format === 'stl' ? { binary: !!got.binary } : {},
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: got.format },
      });
    }

    return { id: 'mesh', kind: 'model', detect, preview, parse, importFile, readObj, readStl, isBinaryStl };
  });
})();
