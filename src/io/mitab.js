// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * MapInfo's binary table (PLAN 12 c): a `.tab` of type NATIVE with its `.map` (the objects), `.dat` (the attributes) and `.id`
 * (each row's object in the `.map`), read without MapInfo. The `.tab` names the fields and the charset. The `.dat` is dBase-like,
 * with numbers, dates and times stored as binary values; a deleted record is passed over. The `.map` header gives the coordinate
 * system (written as a CoordSys clause, so that io/importers/mif knows it as it knows a MIF's), the integer scale and origin of
 * the coordinates, and the block size. Each object is read where the `.id` points: its type byte, then its fields, with the
 * coordinates of the compressed types as 16-bit offsets from the object block's centre or the object's own origin, and the
 * vertices of lines, regions and multipoints in chained coordinate blocks after their section headers. Points, lines, polylines,
 * regions, multipoints, arcs, rectangles, rounded rectangles, ellipses, texts and collections are read as plain shapes, which
 * io/importers/mif turns into GeoJSON as it does a MIF's objects. The records and objects are read in slices, so that the page
 * is never held long. Written from the file layout as the open MITAB library describes it (MIT); no code is taken from it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/mitab', [], () => {
    /** MapInfo's distance unit codes as a CoordSys clause names them. */
    const UNITS = { 0: 'mi', 1: 'km', 2: 'in', 3: 'ft', 4: 'yd', 5: 'mm', 6: 'cm', 7: 'm', 8: 'survey ft', 9: 'nmi', 13: 'degree', 30: 'li', 31: 'ch', 32: 'rd' };
    /** How many projection parameters a CoordSys clause gives after the unit, by projection type (the rest are unused). */
    const PARAMS = { 1: 0, 2: 3, 3: 6, 4: 2, 5: 2, 6: 4, 7: 4, 8: 5, 9: 6, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1, 17: 1, 18: 4, 19: 6, 20: 5, 21: 5, 22: 4, 24: 5, 25: 2, 26: 1, 27: 2, 28: 4, 29: 2, 30: 5, 31: 5, 32: 6, 33: 4, 34: 4, 35: 7 };
    const POINTS = new Set([0x01, 0x02, 0x28, 0x29, 0x2b, 0x2c]);
    const LINES = new Set([0x04, 0x05]);
    const PLINES = new Set([0x07, 0x08]);
    const MULTI_PLINES = new Set([0x25, 0x26, 0x31, 0x32, 0x40, 0x41]);
    const REGIONS = new Set([0x0d, 0x0e, 0x2e, 0x2f, 0x3d, 0x3e]);
    const MULTI_POINTS = new Set([0x34, 0x35, 0x43, 0x44]);
    const COLLECTIONS = new Set([0x37, 0x38, 0x46, 0x47]);
    /** The object version a type belongs to (section headers and counts grow with it). */
    const versionOf = (type) => (type < 0x2e ? 300 : type < 0x34 ? 450 : type < 0x3a ? 650 : 800);
    const compressed = (type) => type % 3 === 1;
    const SLICE_MS = 25;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** A pause now and then, when a slice has run for SLICE_MS. */
    function pacer() {
      let since = performance.now();
      return async (i) => { if ((i & 255) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); } };
    }

    /**
     * The `.tab` text's definition: its type, charset and fields.
     * @param {string} text @returns {{type: string, charset: string, fields: Array<{name: string, type: string, width: number, decimals: number}>}}
     */
    function readTab(text) {
      const lines = text.split(/\r\n|\n|\r/);
      if (!/^\s*!table/i.test(lines[0] || '')) throw new Error(D.t('import.err.mapinfo.tab.notable'));
      let type = ''; let charset = ''; const fields = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        let m = /^!charset\s+(\S+)/i.exec(line);
        if (m) { charset = charset || m[1]; continue; }
        m = /^type\s+"?(\w+)"?(?:\s+charset\s+"([^"]*)")?/i.exec(line);
        if (m) { type = m[1].toUpperCase(); if (m[2]) charset = m[2]; continue; }
        m = /^fields\s+(\d+)/i.exec(line);
        if (!m) continue;
        for (let k = 0; k < Number(m[1]); k++) {
          const f = /^\s*("?)([^"]+?|[^\s"]+)\1\s+(char|integer|smallint|largeint|decimal|float|date|time|datetime|logical)\b\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?/i.exec(lines[++i] || '');
          if (!f) throw new Error(D.t('import.err.mapinfo.tab.fields', { line: i + 1 }));
          fields.push({ name: f[2], type: f[3].toLowerCase(), width: Number(f[4] || 0), decimals: Number(f[5] || 0) });
        }
      }
      return { type, charset, fields };
    }

    /**
     * The `.dat` records: a row of values per record in the fields' order (null where the record is deleted).
     * @param {Uint8Array} bytes @param {Array<{name: string, type: string}>} fields @param {(b: Uint8Array) => string} decode
     * @returns {Promise<Array<any[]|null>>}
     */
    async function readDat(bytes, fields, decode) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes.length < 32) throw new Error(D.t('import.err.mapinfo.tab.dat'));
      const count = dv.getUint32(4, true); const first = dv.getUint16(8, true); const size = dv.getUint16(10, true);
      const lengths = [];
      for (let at = 32; at + 32 <= first && bytes[at] !== 0x0d; at += 32) lengths.push(bytes[at + 16]);
      if (lengths.length < fields.length || size < 1 || first + count * size > bytes.length + 1) throw new Error(D.t('import.err.mapinfo.tab.dat'));
      const two = (n) => String(n).padStart(2, '0');
      const time = (ms) => { const s = Math.floor(ms / 1000); const rest = ms % 1000; return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${rest ? '.' + String(rest).padStart(3, '0') : ''}`; };
      const date = (at) => { const y = dv.getInt16(at, true); const mo = bytes[at + 2]; const d = bytes[at + 3]; return y || mo || d ? `${String(y).padStart(4, '0')}-${two(mo)}-${two(d)}` : null; };
      const rows = []; const pace = pacer();
      for (let r = 0; r < count; r++) {
        await pace(r);
        const start = first + r * size;
        if (bytes[start] !== 0x20) { rows.push(null); continue; }
        const row = []; let at = start + 1;
        fields.forEach((f, k) => {
          const len = lengths[k];
          switch (f.type) {
            case 'integer': row.push(dv.getInt32(at, true)); break;
            case 'smallint': row.push(dv.getInt16(at, true)); break;
            case 'largeint': { const v = dv.getBigInt64(at, true); row.push(v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : String(v)); break; }
            case 'float': row.push(dv.getFloat64(at, true)); break;
            case 'date': row.push(date(at)); break;
            case 'time': { const ms = dv.getInt32(at, true); row.push(ms < 0 ? null : time(ms)); break; }
            case 'datetime': { const d = date(at); const ms = dv.getInt32(at + 4, true); row.push(d ? d + 'T' + time(Math.max(0, ms)) : null); break; }
            case 'logical': { const b = bytes[at]; row.push(b === 1 || b === 0x54 || b === 0x74 ? 1 : b === 0 || b === 0x46 || b === 0x66 || b === 0x20 ? 0 : null); break; }
            case 'decimal': { const s = decode(bytes.subarray(at, at + len)).trim(); row.push(s === '' ? null : Number.isFinite(Number(s)) ? Number(s) : s); break; }
            default: {
              let end = at + len;
              while (end > at && (bytes[end - 1] === 0x20 || bytes[end - 1] === 0)) end--;
              const s = decode(bytes.subarray(at, end));
              row.push(s === '' ? null : s);
            }
          }
          at += len;
        });
        rows.push(row);
      }
      return rows;
    }

    /**
     * The `.map` header: the coordinate system as a CoordSys clause, and how integer coordinates become the system's.
     * @param {Uint8Array} bytes
     */
    function readHeader(bytes) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes.length < 512 || dv.getInt32(0x100, true) !== 42424242) throw new Error(D.t('import.err.mapinfo.tab.map'));
      const version = dv.getInt16(0x104, true); const blockSize = dv.getInt16(0x106, true);
      const quadrant = bytes[0x161];
      const datumId = version >= 500 ? dv.getInt16(0x16a, true) : 0;
      const projId = bytes[0x16d]; const ellipsoidId = bytes[0x16e]; const unitId = bytes[0x16f];
      let xScale = dv.getFloat64(0x170, true); let yScale = dv.getFloat64(0x178, true);
      let xDispl = dv.getFloat64(0x180, true); let yDispl = dv.getFloat64(0x188, true);
      if (version <= 100) { xScale = yScale = 10 ** bytes[0x160]; xDispl = yDispl = 0; }
      if (!xScale || !yScale || blockSize < 512) throw new Error(D.t('import.err.mapinfo.tab.map'));
      const params = Array.from({ length: 6 }, (_x, i) => dv.getFloat64(0x190 + i * 8, true));
      const shift = [0, 1, 2].map((i) => dv.getFloat64(0x1c0 + i * 8, true));
      // A datum written before MapInfo 7.8 is 0; WGS 84's ellipsoid without a shift is WGS 84.
      const datum = datumId || (ellipsoidId === 28 && shift.every((v) => v === 0) ? 104 : 0);
      const unit = UNITS[unitId] || 'm';
      const round = (v) => Number(v.toPrecision(15));
      const coordsys = projId === 0 ? `NonEarth Units "${unit}"`
        : projId === 1 ? `Earth Projection 1, ${datum}`
          : `Earth Projection ${projId}, ${datum}, "${unit}"` + params.slice(0, PARAMS[projId] === undefined ? 6 : PARAMS[projId]).map((v) => ', ' + round(v)).join('');
      const xPrec = 10 ** Math.round(Math.log10(xScale)); const yPrec = 10 ** Math.round(Math.log10(yScale));
      const flipX = quadrant === 2 || quadrant === 3 || quadrant === 0;
      const flipY = quadrant === 3 || quadrant === 4 || quadrant === 0;
      /** Integer coordinates in the system's units, rounded to the file's precision. */
      const xy = (x, y) => {
        const dx = flipX ? -(x + xDispl) / xScale : (x - xDispl) / xScale;
        const dy = flipY ? -(y + yDispl) / yScale : (y - yDispl) / yScale;
        return [Math.round(dx * xPrec) / xPrec, Math.round(dy * yPrec) / yPrec];
      };
      return { version, blockSize, coordsys, xy, swapArc: !(quadrant === 1 || quadrant === 3 || quadrant === 0) };
    }

    /**
     * The `.map` objects, one per `.id` entry: a plain shape ({kind, …} in the units of the file's system), null for a row without
     * an object, or {kind: 'unknown', type} for a type the reader does not know.
     * @param {Uint8Array} map @param {Uint8Array} ids @param {(b: Uint8Array) => string} decode
     * @returns {Promise<{coordsys: string, objects: any[]}>}
     */
    async function readObjects(map, ids, decode) {
      const head = readHeader(map);
      const dv = new DataView(map.buffer, map.byteOffset, map.byteLength);
      const idv = new DataView(ids.buffer, ids.byteOffset, ids.byteLength);
      const bad = () => new Error(D.t('import.err.mapinfo.tab.map'));
      const need = (at, n) => { if (at < 0 || at + n > map.length) throw bad(); };
      /** A reader over the object block that holds `at`. */
      function objectReader(at) {
        const block = at - (at % head.blockSize);
        need(block, 20);
        if (map[block] !== 2) throw bad();
        const cx = dv.getInt32(block + 4, true); const cy = dv.getInt32(block + 8, true);
        let p = at;
        const r = {
          byte: () => { need(p, 1); return map[p++]; },
          i16: () => { need(p, 2); const v = dv.getInt16(p, true); p += 2; return v; },
          i32: () => { need(p, 4); const v = dv.getInt32(p, true); p += 4; return v; },
          skip: (n) => { p += n; },
          /** A coordinate, compressed ones from the block's centre. */
          coord: (c) => (c ? [r.i16() + cx, r.i16() + cy] : [r.i32(), r.i32()]),
        };
        return r;
      }
      /** A reader over a chain of coordinate blocks from `at`, compressed coordinates from `origin`. */
      function coordReader(at, origin) {
        let block = at - (at % head.blockSize);
        let p = at;
        const check = () => { need(block, 8); if (map[block] !== 3) throw bad(); };
        // The first block may begin with the object's data anywhere in it.
        check();
        let end = block + 8 + dv.getInt16(block + 2, true);
        /** On to the next block of the chain when this one is read. */
        const advance = () => {
          if (p < end) return;
          const next = dv.getInt32(block + 4, true);
          if (next <= 0) throw bad();
          block = next; check(); p = block + 8; end = block + 8 + dv.getInt16(block + 2, true);
          if (end > map.length || p >= end) throw bad();
        };
        // A value may begin in one block and end in the next.
        const r = {
          bytes: (n) => { const out = new Uint8Array(n); for (let k = 0; k < n;) { advance(); const take = Math.min(n - k, end - p); out.set(map.subarray(p, p + take), k); k += take; p += take; } return out; },
          i16: () => { advance(); if (p + 2 <= end) { const v = dv.getInt16(p, true); p += 2; return v; } const b = r.bytes(2); return ((b[0] | (b[1] << 8)) << 16) >> 16; },
          i32: () => { advance(); if (p + 4 <= end) { const v = dv.getInt32(p, true); p += 4; return v; } const b = r.bytes(4); return b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24); },
          coord: (c) => (c ? [r.i16() + origin[0], r.i16() + origin[1]] : [r.i32(), r.i32()]),
        };
        return r;
      }
      const pts = (list) => list.map((c) => head.xy(c[0], c[1]));
      /** Sections (with their headers) from a coordinate reader: an array of vertex lists. */
      function sections(cr, c, version, n) {
        const headers = [];
        for (let k = 0; k < n; k++) {
          const count = version >= 450 ? cr.i32() : cr.i16();
          if (version >= 800) cr.i32(); else cr.i16();
          cr.coord(c); cr.coord(c);
          const offset = cr.i32();
          if (count < 0) throw bad();
          headers.push({ count, offset });
        }
        const total = headers.reduce((s, h) => s + h.count, 0);
        if (total * (c ? 4 : 8) > map.length) throw bad();
        const vertices = Array.from({ length: total }, () => cr.coord(c));
        const size = (version >= 450 ? 28 : 24) * n;
        return headers.map((h) => { const from = Math.max(0, (h.offset - size) / 8); return pts(vertices.slice(from, from + h.count)); });
      }
      /** The label and box before each part of a collection. */
      const labelAndBox = (cr, c) => { cr.coord(c); cr.coord(c); cr.coord(c); };

      function object(at) {
        const r = objectReader(at);
        const type = r.byte();
        const id = r.i32();
        if (type === 0 || (id & 0x40000000)) return null;
        const c = compressed(type); const version = versionOf(type);
        if (POINTS.has(type)) {
          if (type === 0x28 || type === 0x29) r.skip(1 + 1 + 2 + 3 + 3 + 2);
          else if (type === 0x2b || type === 0x2c) r.skip(2);
          return { kind: 'point', point: pts([r.coord(c)])[0] };
        }
        if (LINES.has(type)) return { kind: 'line', points: pts([r.coord(c), r.coord(c)]) };
        if (type === 0x0a || type === 0x0b) {
          const a = r.i16() / 10; const b = r.i16() / 10;
          const [p1, p2] = pts([r.coord(c), r.coord(c)]);
          const [from, to] = head.swapArc ? [b, a] : [a, b];
          return { kind: 'arc', a: p1, b: p2, from, to };
        }
        if (type === 0x13 || type === 0x14 || type === 0x16 || type === 0x17 || type === 0x19 || type === 0x1a) {
          if (type === 0x16 || type === 0x17) r.skip(c ? 4 : 8);
          const [a, b] = pts([r.coord(c), r.coord(c)]);
          return { kind: type <= 0x14 ? 'rect' : type <= 0x17 ? 'roundrect' : 'ellipse', a, b };
        }
        if (type === 0x10 || type === 0x11) {
          const ptr = r.i32(); const len = r.i16();
          r.skip(2 + 2 + 2 + 6);
          r.coord(c); r.skip(c ? 2 : 4); r.skip(1);
          const [a, b] = pts([r.coord(c), r.coord(c)]);
          const text = len > 0 ? decode(coordReader(ptr, [0, 0]).bytes(len)) : '';
          return { kind: 'text', a, b, text };
        }
        if (PLINES.has(type) || MULTI_PLINES.has(type) || REGIONS.has(type)) {
          const ptr = r.i32(); const size = r.i32() & 0x7fffffff;
          let n = 1;
          if (version >= 800) { n = r.i32(); r.skip(33); } else if (!PLINES.has(type)) n = r.i16();
          let origin = [0, 0];
          if (c) { r.skip(4); origin = [r.i32(), r.i32()]; }
          const cr = coordReader(ptr, origin);
          if (PLINES.has(type)) {
            const count = Math.floor(size / (c ? 4 : 8));
            return { kind: 'pline', sections: [pts(Array.from({ length: count }, () => cr.coord(c)))] };
          }
          const parts = sections(cr, c, version, n);
          return REGIONS.has(type) ? { kind: 'region', rings: parts } : { kind: 'pline', sections: parts };
        }
        if (MULTI_POINTS.has(type)) {
          const ptr = r.i32(); const count = r.i32();
          r.skip(12 + 3 + (version >= 800 ? 33 : 0) + 2);
          let origin = [0, 0];
          if (c) { r.skip(4); origin = [r.i32(), r.i32()]; }
          if (count < 0 || count * (c ? 4 : 8) > map.length) throw bad();
          const cr = coordReader(ptr, origin);
          return { kind: 'multipoint', points: pts(Array.from({ length: count }, () => cr.coord(c))) };
        }
        if (COLLECTIONS.has(type)) {
          const ptr = r.i32(); const points = r.i32(); r.i32(); r.i32();
          const regionSections = version >= 800 ? r.i32() : r.i16();
          const plineSections = version >= 800 ? r.i32() : r.i16();
          if (version >= 800) r.skip(1);
          r.skip(12 + 3 + 1 + 1 + 1 + 1 + 1);
          let origin = [0, 0];
          if (c) origin = [r.i32(), r.i32()];
          const cr = coordReader(ptr, origin);
          const parts = [];
          const inner = version >= 800 ? 800 : 450;
          if (regionSections > 0) { if (version >= 800) cr.i32(); labelAndBox(cr, c); parts.push({ kind: 'region', rings: sections(cr, c, inner, regionSections) }); }
          if (plineSections > 0) { if (version >= 800) cr.i32(); labelAndBox(cr, c); parts.push({ kind: 'pline', sections: sections(cr, c, inner, plineSections) }); }
          if (points > 0) { labelAndBox(cr, c); parts.push({ kind: 'multipoint', points: pts(Array.from({ length: points }, () => cr.coord(c))) }); }
          return { kind: 'collection', parts };
        }
        return { kind: 'unknown', type };
      }

      const out = []; const pace = pacer();
      for (let i = 0; i + 4 <= ids.length; i += 4) {
        await pace(i >> 2);
        const at = idv.getInt32(i, true);
        out.push(at > 0 ? object(at) : null);
      }
      return { coordsys: head.coordsys, objects: out };
    }

    return { readTab, readDat, readHeader, readObjects };
  });
})();
