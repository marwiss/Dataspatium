// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * FlatGeobuf 3 (`.fgb`, PLAN 12 c) as a map layer: one row per feature with the header's columns and the geometry as GeoJSON,
 * in the system of the header's `crs` (an EPSG code as "EPSG:<code>"). The file is FlatBuffers read by hand: the magic bytes
 * (`fgb`, the version 3, `fgb`, the patch), the header's length and the header, the packed Hilbert R-tree skipped by its size
 * (counted from the number of features and the node size, as the format's own readers count it), and then the features, each
 * with its length first. Points, lines, polygons, their multi forms and collections are read (Z as a third coordinate); curves,
 * polyhedral surfaces and TINs give no geometry. The features are read in slices so that the page is never held long.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/fgb', [], () => {
    const EXT = /\.fgb$/i;
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** The row's own columns; a property with one of these names is `properties.<name>`. */
    const TAIL = ['geometry_type', 'geometry'];
    const TYPES = [null, 'Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection'];
    /** @type {WeakMap<File, Promise<any>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return EXT.test(String((file && file.name) || '')); }
    /** Whether bytes start as a FlatGeobuf file: `fgb`, a version byte, `fgb`. @param {Uint8Array} b */
    const sniff = (b) => b.length >= 8 && b[0] === 0x66 && b[1] === 0x67 && b[2] === 0x62 && b[4] === 0x66 && b[5] === 0x67 && b[6] === 0x62;

    // ---- FlatBuffers ----
    /**
     * A table at `pos` of a DataView: `field(i)` is the absolute place of field i, or 0 when it is absent; the readers follow
     * offsets to strings, vectors and tables.
     */
    function table(dv, pos) {
      const vt = pos - dv.getInt32(pos, true);
      const vtSize = dv.getUint16(vt, true);
      const field = (i) => { const at = 4 + 2 * i; if (at >= vtSize) return 0; const off = dv.getUint16(vt + at, true); return off ? pos + off : 0; };
      const ref = (i) => { const at = field(i); return at ? at + dv.getUint32(at, true) : 0; };
      return {
        u8: (i, d = 0) => { const at = field(i); return at ? dv.getUint8(at) : d; },
        u16: (i, d = 0) => { const at = field(i); return at ? dv.getUint16(at, true) : d; },
        i32: (i, d = 0) => { const at = field(i); return at ? dv.getInt32(at, true) : d; },
        u64: (i, d = 0) => { const at = field(i); return at ? Number(dv.getBigUint64(at, true)) : d; },
        str: (i) => { const at = ref(i); return at ? utf8(dv, at + 4, dv.getUint32(at, true)) : null; },
        /** A vector: its length and the place of its first element. */
        vec: (i) => { const at = ref(i); return at ? { n: dv.getUint32(at, true), at: at + 4 } : { n: 0, at: 0 } },
        /** A vector of tables. */
        tables: (i) => { const at = ref(i); if (!at) return []; const n = dv.getUint32(at, true); const out = []; for (let k = 0; k < n; k++) { const e = at + 4 + 4 * k; out.push(table(dv, e + dv.getUint32(e, true))); } return out; },
        sub: (i) => { const at = ref(i); return at ? table(dv, at) : null; },
      };
    }
    const decoder = new TextDecoder('utf-8');
    const utf8 = (dv, at, n) => decoder.decode(new Uint8Array(dv.buffer, dv.byteOffset + at, n));
    const doubles = (dv, v) => { const out = new Array(v.n); for (let k = 0; k < v.n; k++) out[k] = dv.getFloat64(v.at + 8 * k, true); return out; };
    const uints = (dv, v) => { const out = new Array(v.n); for (let k = 0; k < v.n; k++) out[k] = dv.getUint32(v.at + 4 * k, true); return out; };

    /** The size of the packed Hilbert R-tree in bytes: every level's nodes of 40 bytes (FlatGeobuf's calcTreeSize). */
    function treeSize(count, nodeSize) {
      if (!count || !nodeSize) return 0;
      const size = Math.min(Math.max(nodeSize, 2), 65535);
      let n = count; let nodes = n;
      do { n = Math.ceil(n / size); nodes += n; } while (n !== 1);
      return nodes * 40;
    }

    /** The system of the header's crs: "EPSG:<code>", CRS84 as EPSG:4326, else another organisation's code or the name; '' without. */
    function crsOf(crs) {
      if (!crs) return '';
      const org = String(crs.str(0) || 'EPSG'); const code = crs.i32(1); const text = String(crs.str(5) || '');
      if (/^epsg$/i.test(org) && code > 0) return 'EPSG:' + code;
      if (/CRS:?84/i.test(text) || (/^ogc$/i.test(org) && code === 84)) return 'EPSG:4326';
      if (code > 0) return org + ':' + code;
      return String(crs.str(2) || text || '');
    }

    /** A geometry table as GeoJSON, with the header's type where the feature's own says nothing; null for curves and the like. */
    function geometryOf(dv, g, headerType, hasZ) {
      if (!g) return null;
      const type = g.u8(6) || headerType;
      if (type === 6 || type === 7) {
        const parts = g.tables(7).map((p) => geometryOf(dv, p, type === 6 ? 3 : 0, hasZ)).filter(Boolean);
        if (type === 7) return parts.length ? { type: 'GeometryCollection', geometries: parts } : null;
        const polys = parts.flatMap((p) => (p.type === 'Polygon' ? [p.coordinates] : p.type === 'MultiPolygon' ? p.coordinates : []));
        return polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
      }
      const xy = doubles(dv, g.vec(1));
      const z = hasZ ? doubles(dv, g.vec(2)) : [];
      const pts = [];
      for (let k = 0; k + 1 < xy.length; k += 2) pts.push(z.length > k / 2 ? [xy[k], xy[k + 1], z[k / 2]] : [xy[k], xy[k + 1]]);
      const ends = uints(dv, g.vec(0));
      /** The points cut at the ends (each the index after its part's last point). */
      const split = () => { if (!ends.length) return [pts]; const out = []; let from = 0; for (const e of ends) { out.push(pts.slice(from, e)); from = e; } return out; };
      switch (type) {
        case 1: return pts.length ? { type: 'Point', coordinates: pts[0] } : null;
        case 2: return pts.length >= 2 ? { type: 'LineString', coordinates: pts } : null;
        case 3: { const rings = split().filter((r) => r.length >= 4); return rings.length ? { type: 'Polygon', coordinates: rings } : null; }
        case 4: return pts.length ? { type: 'MultiPoint', coordinates: pts } : null;
        case 5: { const lines = split().filter((l) => l.length >= 2); return lines.length ? { type: 'MultiLineString', coordinates: lines } : null; }
        default: return null;
      }
    }

    /** A property value of a column type at `at`; its value and the place after it. */
    function valueAt(dv, type, at) {
      switch (type) {
        case 0: return [dv.getInt8(at), at + 1];
        case 1: return [dv.getUint8(at), at + 1];
        case 2: return [dv.getUint8(at) !== 0, at + 1];
        case 3: return [dv.getInt16(at, true), at + 2];
        case 4: return [dv.getUint16(at, true), at + 2];
        case 5: return [dv.getInt32(at, true), at + 4];
        case 6: return [dv.getUint32(at, true), at + 4];
        case 7: { const v = dv.getBigInt64(at, true); return [Number.isSafeInteger(Number(v)) ? Number(v) : String(v), at + 8]; }
        case 8: { const v = dv.getBigUint64(at, true); return [Number.isSafeInteger(Number(v)) ? Number(v) : String(v), at + 8]; }
        case 9: return [dv.getFloat32(at, true), at + 4];
        case 10: return [dv.getFloat64(at, true), at + 8];
        case 11: case 12: case 13: { const n = dv.getUint32(at, true); return [utf8(dv, at + 4, n), at + 4 + n]; }
        case 14: {
          const n = dv.getUint32(at, true); let s = '';
          const bytes = new Uint8Array(dv.buffer, dv.byteOffset + at + 4, n);
          for (let k = 0; k < n; k += 8192) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(k, k + 8192)));
          return [btoa(s), at + 4 + n];
        }
        default: throw new Error('column type ' + type);
      }
    }

    /**
     * A FlatGeobuf file read: its columns, its rows (the properties and the geometry), the system and the title.
     * @param {ArrayBuffer} buffer @returns {Promise<{columns: string[], rows: any[][], crs: string, title: string, count: number}>}
     */
    async function read(buffer) {
      const dv = new DataView(buffer);
      const b = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength));
      if (!sniff(b) || buffer.byteLength < 12) throw new Error(D.t('import.err.fgb'));
      if (b[3] !== 3) throw new Error(D.t('import.err.fgb.version', { version: b[3] }));
      let columns; let headerType; let hasZ; let count; let nodeSize; let crs; let title; let headerEnd;
      try {
        const length = dv.getUint32(8, true);
        if (12 + length > buffer.byteLength) throw new Error('header');
        const hv = new DataView(buffer, 12, length);
        const header = table(hv, hv.getUint32(0, true));
        headerEnd = 12 + length;
        columns = header.tables(7).map((c) => ({ name: String(c.str(0) || ''), type: c.u8(1) }));
        headerType = header.u8(2); hasZ = header.u8(3) !== 0;
        count = header.u64(8); nodeSize = header.u16(9, 16);
        crs = crsOf(header.sub(10));
        title = String(header.str(11) || header.str(0) || '');
      } catch (_e) { throw new Error(D.t('import.err.fgb')); }
      const names = columns.map((c) => (TAIL.includes(c.name) ? 'properties.' + c.name : c.name));
      const rows = [];
      let at = headerEnd + treeSize(count, nodeSize);
      let since = performance.now();
      while (at + 4 <= buffer.byteLength && (!count || rows.length < count)) {
        const size = dv.getUint32(at, true);
        if (!size) break;
        if (at + 4 + size > buffer.byteLength) throw new Error(D.t('import.err.fgb.feature', { n: rows.length + 1 }));
        const fv = new DataView(buffer, at + 4, size);
        let row;
        try {
          const f = table(fv, fv.getUint32(0, true));
          const own = f.tables(2).map((c) => ({ name: String(c.str(0) || ''), type: c.u8(1) }));
          const cols = own.length ? own : columns;
          row = new Array(names.length + 2).fill(null);
          const props = f.vec(1);
          for (let p = props.at, end = props.at + props.n; p + 2 <= end;) {
            const i = fv.getUint16(p, true);
            if (!cols[i]) throw new Error('column ' + i);
            const [v, next] = valueAt(fv, cols[i].type, p + 2);
            if (own.length) { const k = names.indexOf(cols[i].name); if (k >= 0) row[k] = v; } else row[i] = v;
            p = next;
          }
          const g = geometryOf(fv, f.sub(0), headerType, hasZ);
          row[names.length] = g ? g.type : null;
          row[names.length + 1] = g ? JSON.stringify(g) : null;
        } catch (_e) { throw new Error(D.t('import.err.fgb.feature', { n: rows.length + 1 })); }
        rows.push(row);
        at += 4 + size;
        if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
      if (!rows.length) throw new Error(D.t('import.err.fgb.empty'));
      return { columns: names.concat(TAIL), rows, crs, title, count: rows.length };
    }
    /** The file read once for its preview and its import. @param {File} file */
    function readFile(file) {
      let p = cache.get(file);
      if (!p) { p = file.arrayBuffer().then(read); cache.set(file, p); }
      return p;
    }
    /** @param {File} file @param {{previewRows?: number}} [options] */
    async function preview(file, options = {}) {
      const got = await readFile(file);
      return { kind: 'fgb', header: true, columns: got.columns, dataRows: got.rows.slice(0, options.previewRows || 100), totalRows: got.rows.length, crs: got.crs };
    }
    /** @param {File} file */
    async function parse(file) {
      const got = await readFile(file);
      return { columns: got.columns, rows: got.rows, meta: Object.assign({ format: 'fgb' }, got.crs ? { crs: got.crs } : {}, got.title ? { title: got.title } : {}) };
    }

    return { id: 'fgb', detect, sniff, preview, parse, read, treeSize };
  });
})();
