// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * LAS point clouds (PLAN 12 c), versions 1.0 to 1.4 and point formats 0 to 10, read by hand as a model dataset that opens in 3D
 * (data/mesh-model). The public header gives the count, the scale and offset and the bounds; the VLRs and, in 1.4, the EVLRs
 * give the coordinate system as GeoKeys (LASF_Projection 34735: ProjectedCSTypeGeoKey, else GeographicTypeGeoKey) or as OGC WKT
 * (2112, preferred when both are there). The points are read from the file in slices of a few megabytes (Blob.slice), never the
 * whole file at once, and the main thread breathes every SLICE_MS.
 *
 * At most BUDGET points are shown: beyond it every n:th point is kept (a regular thinning, said in words in Inhämta and in the
 * facts), while the counts and bounds per class count every point. The points become a binary glTF of points (mode 0,
 * `pointsGlb`) with a node per classification class, so that the 3D view picks, marks, hides and colours a class as it does an
 * element, and the table has a row per class (count, bounds) rather than millions of rows. The colour is the file's RGB when it
 * has any, else the class's colour when the points are classified (more than 0 and 1), else the height on a ramp; each point's intensity
 * follows too, so that the view can change the colour (P-1097, viz/cloud-colors). The positions are
 * turned from LAS's Z up to the view's Y up and moved by whole metres near zero before they become 32-bit floats.
 *
 * LAZ (LASzip-compressed LAS: bit 7 of the point format, or the laszip VLR) is unpacked by engines/laz (laz-perf, a component
 * fetched after consent the first time) up to LAZ_MAX bytes: the whole file goes to its worker, and the points come back as LAS
 * records a slice at a time and are read like a LAS file's. The file itself is kept as the source up to KEEP_MAX bytes; a larger
 * one is not, and the facts say so. A COPC file larger than what is shown is read by its octree's coarser levels (io/importers/copc).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/las', ['data/mesh-model', 'io/importers/copc', 'viz/cloud-colors'], (mesh, copc, { CLASS_COLORS, LINEAR, range, ramp }) => {
    const EXT = /\.(las|laz)$/i;
    /** The most points shown; a file with more is thinned regularly. */
    const BUDGET = 2000000;
    /** The bytes read at a time. */
    const CHUNK = 8 << 20;
    const SLICE_MS = 25;
    /** The largest file kept in the dataset as its source. */
    const KEEP_MAX = 100 * 1024 * 1024;
    /** The largest LAZ file unpacked: it is held whole in the worker's memory while its points are read. */
    const LAZ_MAX = 400 * 1024 * 1024;
    /** The smallest record of each point format. */
    const RECORD = [20, 28, 26, 34, 57, 63, 30, 36, 38, 59, 67];
    /** Where RGB lies in a record of each point format that has it. */
    const RGB_AT = { 2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30 };
    /** The ASPRS classes whose names the app knows (LAS 1.4, R15); 8 and 12 were key-point and overlap before 1.4. */
    const NAMED = 18;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** @type {WeakMap<Blob, Promise<any>>} */
    const cache = new WeakMap();

    /** @param {File} file */
    function detect(file) { return EXT.test(String((file && file.name) || '')); }
    /** Whether bytes begin with LAS's signature. @param {Uint8Array} b */
    const isLas = (b) => b.length >= 4 && b[0] === 0x4c && b[1] === 0x41 && b[2] === 0x53 && b[3] === 0x46;
    const text = (b, from, to) => new TextDecoder('latin1').decode(b.subarray(from, to)).replace(/\0[\s\S]*$/, '').trim();
    /** A 64-bit unsigned number as a JavaScript number (exact below 2^53). */
    const u64 = (dv, at) => dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 4294967296;

    /** A class's name in the app's language. @param {number} code */
    const className = (code) => (code <= NAMED ? D.t('las.class.' + code) : D.t('las.class.other', { code }));

    /**
     * The public header of a LAS file, refused when it is not LAS, is LAZ or a version or point format the app does not read.
     * @param {Uint8Array} b the first bytes (at least the header) @param {number} size the file's size
     */
    function header(b, size) {
      if (!isLas(b) || b.length < 227) throw new Error(D.t('las.err.signature'));
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const major = b[24]; const minor = b[25];
      if (major !== 1 || minor > 4) throw new Error(D.t('las.err.version', { version: major + '.' + minor }));
      const rawFormat = b[104];
      const format = rawFormat & 0x3f;
      if (format > 10) throw new Error(D.t('las.err.format', { format }));
      const recordLength = dv.getUint16(105, true);
      if (recordLength < RECORD[format]) throw new Error(D.t('las.err.record', { format, length: recordLength }));
      const h = {
        version: major + '.' + minor, minor, globalEncoding: dv.getUint16(6, true), software: text(b, 58, 90), system: text(b, 26, 58),
        year: dv.getUint16(92, true), day: dv.getUint16(90, true), headerSize: dv.getUint16(94, true), offset: dv.getUint32(96, true),
        vlrs: dv.getUint32(100, true), format, recordLength, count: dv.getUint32(107, true),
        scale: [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)],
        shift: [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)],
        min: [dv.getFloat64(187, true), dv.getFloat64(203, true), dv.getFloat64(219, true)],
        max: [dv.getFloat64(179, true), dv.getFloat64(195, true), dv.getFloat64(211, true)],
        evlrStart: 0, evlrs: 0, laz: !!(rawFormat & 0xc0),
      };
      // LAS 1.4: the 64-bit count, and the extended VLRs after the points.
      if (minor >= 4 && h.headerSize >= 375 && b.length >= 375) {
        h.evlrStart = u64(dv, 235); h.evlrs = dv.getUint32(243, true);
        const wide = u64(dv, 247);
        if (wide) h.count = wide;
      }
      if (!h.scale.every((s) => Number.isFinite(s) && s !== 0)) throw new Error(D.t('las.err.signature'));
      // A LAZ file's points are packed, so its size says nothing of their count.
      if (h.laz) return h;
      const end = h.evlrStart > h.offset && h.evlrStart <= size ? h.evlrStart : size;
      const room = Math.max(0, Math.floor((end - h.offset) / recordLength));
      if (h.count > room) throw new Error(D.t('las.err.truncated', { n: h.count, m: room }));
      return h;
    }

    /**
     * The EPSG code (as `EPSG:n`) of a coordinate system in WKT, 1 or 2: the identifier of its projected system, else of its
     * geographic one (a compound system's horizontal part wins over the compound's own code); else the system's name.
     * @param {string} wkt @returns {string|null}
     */
    function wktCrs(wkt) {
      const w = String(wkt || '').replace(/\0[\s\S]*$/, '').trim();
      if (!w) return null;
      for (const key of ['PROJCRS', 'PROJCS', 'GEOGCRS', 'GEOGCS', 'GEODCRS']) {
        const m = new RegExp('\\b' + key + '\\s*\\[').exec(w);
        if (!m) continue;
        let depth = 0; let quoted = false; let end = w.length;
        for (let i = m.index + m[0].length - 1; i < w.length; i++) {
          const c = w[i];
          if (c === '"') quoted = !quoted;
          else if (!quoted && c === '[') depth++;
          else if (!quoted && c === ']' && --depth === 0) { end = i; break; }
        }
        const part = w.slice(m.index, end + 1);
        const ids = Array.from(part.matchAll(/\b(?:AUTHORITY|ID)\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?/gi));
        if (ids.length) return 'EPSG:' + ids[ids.length - 1][1];
        const name = /^[A-Z]+\s*\[\s*"([^"]*)"/.exec(part);
        if (name) return name[1];
      }
      return null;
    }
    /** The EPSG code of a GeoKeyDirectory (record 34735). @param {Uint8Array} b @returns {string|null} */
    function geoKeysCrs(b) {
      if (b.length < 8) return null;
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const n = dv.getUint16(6, true);
      const keys = new Map();
      for (let k = 0; k < n && 8 + k * 8 + 8 <= b.length; k++) {
        const at = 8 + k * 8;
        if (dv.getUint16(at + 2, true) === 0) keys.set(dv.getUint16(at, true), dv.getUint16(at + 6, true));
      }
      for (const key of [3072, 2048]) { const v = keys.get(key); if (v > 0 && v < 32767) return 'EPSG:' + v; }
      return null;
    }

    /**
     * The variable-length records that matter: the coordinate system (WKT or GeoKeys) and whether the file is LAZ.
     * @param {Blob} file @param {any} h @param {Uint8Array} head the bytes up to the points
     */
    async function records(file, h, head) {
      const found = { wkt: null, geoKeys: null, laz: false };
      const take = (user, id, payload) => {
        if (user === 'laszip encoded' && id === 22204) found.laz = true;
        if (user !== 'LASF_Projection') return;
        if (id === 2112) found.wkt = wktCrs(new TextDecoder('utf-8').decode(payload));
        else if (id === 34735) found.geoKeys = geoKeysCrs(payload);
      };
      const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
      let at = h.headerSize;
      for (let i = 0; i < h.vlrs && at + 54 <= head.length; i++) {
        const len = dv.getUint16(at + 20, true);
        take(text(head, at + 2, at + 18), dv.getUint16(at + 18, true), head.subarray(at + 54, Math.min(head.length, at + 54 + len)));
        at += 54 + len;
      }
      // Extended VLRs (LAS 1.4) lie after the points; only the projection's are read.
      let e = h.evlrStart;
      for (let i = 0; i < h.evlrs && e > 0 && e + 60 <= file.size; i++) {
        const top = new Uint8Array(await file.slice(e, e + 60).arrayBuffer());
        const tv = new DataView(top.buffer);
        const len = u64(tv, 20); const user = text(top, 2, 18); const id = tv.getUint16(18, true);
        if (user === 'LASF_Projection' && (id === 2112 || id === 34735) && len < (1 << 20)) take(user, id, new Uint8Array(await file.slice(e + 60, e + 60 + len).arrayBuffer()));
        e += 60 + len;
      }
      return { crs: found.wkt || found.geoKeys || null, laz: found.laz };
    }

    /**
     * Every point read, for the counts and bounds per class, and every `step`:th kept, in glTF's frame (Y up, moved by `origin`).
     * The records come from the file, or from `source(n)` (a LAZ file unpacked by engines/laz) when it is given.
     * @param {Blob} file @param {any} h @param {{budget?: number, onProgress?: Function}} options @param {((n: number) => Promise<ArrayBuffer>)|null} [source]
     */
    async function scan(file, h, options, source) {
      const budget = Math.max(1, Math.floor(options.budget || BUDGET));
      const total = h.count;
      const step = Math.max(1, Math.ceil(total / budget));
      const shown = Math.ceil(total / step);
      const origin = [0, 1, 2].map((k) => (Math.max(Math.abs(h.min[k]), Math.abs(h.max[k])) > mesh.FAR ? Math.round((h.min[k] + h.max[k]) / 2) : 0));
      const pos = new Float32Array(shown * 3); const cls = new Uint8Array(shown);
      const rgbAt = RGB_AT[h.format];
      const rgb = rgbAt !== undefined ? new Uint16Array(shown * 3) : null;
      const inten = new Uint16Array(shown); let lit = false;
      const count = new Float64Array(256); const kept = new Uint32Array(256);
      const lo = [new Float64Array(256).fill(Infinity), new Float64Array(256).fill(Infinity), new Float64Array(256).fill(Infinity)];
      const hi = [new Float64Array(256).fill(-Infinity), new Float64Array(256).fill(-Infinity), new Float64Array(256).fill(-Infinity)];
      const [sx, sy, sz] = h.scale; const [ox, oy, oz] = h.shift;
      const len = h.recordLength; const wide = h.format >= 6;
      const per = Math.max(1, Math.floor(CHUNK / len));
      let rgbMax = 0; let since = performance.now();
      for (let start = 0; start < total; start += per) {
        const n = Math.min(per, total - start);
        const buf = source ? await source(n) : await file.slice(h.offset + start * len, h.offset + (start + n) * len).arrayBuffer();
        if (buf.byteLength < n * len) throw new Error(D.t('las.err.laz.read'));
        const dv = new DataView(buf);
        for (let r = 0; r < n; r++) {
          const base = r * len; const i = start + r;
          const x = dv.getInt32(base, true) * sx + ox; const y = dv.getInt32(base + 4, true) * sy + oy; const z = dv.getInt32(base + 8, true) * sz + oz;
          const c = wide ? dv.getUint8(base + 16) : dv.getUint8(base + 15) & 31;
          count[c]++;
          if (x < lo[0][c]) lo[0][c] = x; if (x > hi[0][c]) hi[0][c] = x;
          if (y < lo[1][c]) lo[1][c] = y; if (y > hi[1][c]) hi[1][c] = y;
          if (z < lo[2][c]) lo[2][c] = z; if (z > hi[2][c]) hi[2][c] = z;
          if (i % step === 0) {
            const k = i / step;
            pos[k * 3] = x - origin[0]; pos[k * 3 + 1] = z - origin[2]; pos[k * 3 + 2] = -(y - origin[1]);
            cls[k] = c; kept[c]++; inten[k] = dv.getUint16(base + 12, true); if (inten[k] !== inten[0]) lit = true;
            if (rgb) {
              const R = dv.getUint16(base + rgbAt, true); const G = dv.getUint16(base + rgbAt + 2, true); const B = dv.getUint16(base + rgbAt + 4, true);
              rgb[k * 3] = R; rgb[k * 3 + 1] = G; rgb[k * 3 + 2] = B;
              if (R > rgbMax) rgbMax = R; if (G > rgbMax) rgbMax = G; if (B > rgbMax) rgbMax = B;
            }
          }
          if ((r & 8191) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
        }
        if (options.onProgress) options.onProgress(Math.min(total, start + n), total);
      }
      const classes = [];
      for (let c = 0; c < 256; c++) if (count[c]) classes.push({ code: c, count: count[c], shown: kept[c], min: [lo[0][c], lo[1][c], lo[2][c]], max: [hi[0][c], hi[1][c], hi[2][c]] });
      return { budget, total, step, shown, origin, pos, cls, rgb, rgbMax, inten: lit ? inten : null, classes };
    }

    /** Runs fn(i) for i below n in slices that let the main thread breathe. */
    async function sliced(n, fn) {
      let since = performance.now();
      for (let i = 0; i < n; i++) {
        fn(i);
        if ((i & 65535) === 0 && performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); }
      }
    }

    /**
     * The colour of each point kept, as linear RGBA bytes: RGB from the file, else by class when the points are classified, else by
     * height on the ramp between the 2nd and 98th percentile of a sample.
     * @param {any} s what scan gave @returns {Promise<{colors: Uint8Array, by: 'rgb'|'class'|'height'}>}
     */
    async function colorsOf(s) {
      const colors = new Uint8Array(s.shown * 4);
      const by = s.rgb && s.rgbMax > 0 ? 'rgb' : s.classed !== false && s.classes.some((c) => c.code > 1) ? 'class' : 'height';
      const put = (i, r, g, b) => { colors[i * 4] = LINEAR[r]; colors[i * 4 + 1] = LINEAR[g]; colors[i * 4 + 2] = LINEAR[b]; colors[i * 4 + 3] = 255; };
      if (by === 'rgb') {
        const shift = s.rgbMax > 255 ? 8 : 0;
        await sliced(s.shown, (i) => put(i, s.rgb[i * 3] >> shift, s.rgb[i * 3 + 1] >> shift, s.rgb[i * 3 + 2] >> shift));
      } else if (by === 'class') {
        await sliced(s.shown, (i) => { const c = CLASS_COLORS[s.cls[i]] || CLASS_COLORS[1]; put(i, c[0], c[1], c[2]); });
      } else {
        const [low, high] = range(s.shown, (i) => s.pos[i * 3 + 1]); const span = high - low || 1;
        await sliced(s.shown, (i) => { const c = ramp((s.pos[i * 3 + 1] - low) / span); put(i, c[0], c[1], c[2]); });
      }
      return { colors, by };
    }

    /** The points kept, sorted by class (or another cloud's part, io/importers/cloud) into a group each (an element of the model), with their bounds in glTF's frame. */
    async function groupsOf(s, colors, nameOf = className, guidOf = String) {
      const list = s.classes.filter((c) => c.shown > 0);
      const at = new Uint32Array(256); let sum = 0;
      for (const c of list) { at[c.code] = sum; sum += c.shown; }
      const pos = new Float32Array(sum * 3); const col = new Uint8Array(sum * 4); const light = s.inten ? new Float32Array(sum) : null;
      const min = new Map(list.map((c) => [c.code, [Infinity, Infinity, Infinity]])); const max = new Map(list.map((c) => [c.code, [-Infinity, -Infinity, -Infinity]]));
      await sliced(s.shown, (i) => {
        const c = s.cls[i]; const j = at[c]++;
        const lo = min.get(c); const hi = max.get(c);
        for (let k = 0; k < 3; k++) { const v = s.pos[i * 3 + k]; pos[j * 3 + k] = v; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
        col[j * 4] = colors[i * 4]; col[j * 4 + 1] = colors[i * 4 + 1]; col[j * 4 + 2] = colors[i * 4 + 2]; col[j * 4 + 3] = 255; if (light) light[j] = s.inten[i];
      });
      let from = 0;
      return list.map((c) => {
        const g = { id: c.code + 1, guid: guidOf(c.code), cls: nameOf(c.code), positions: pos.subarray(from * 3, (from + c.shown) * 3), colors: col.subarray(from * 4, (from + c.shown) * 4), intensities: light ? light.subarray(from, from + c.shown) : undefined, min: Array.from(min.get(c.code), Math.fround), max: Array.from(max.get(c.code), Math.fround) };
        from += c.shown;
        return g;
      });
    }

    /**
     * The file read once: its header, coordinate system and points.
     * @param {File} file @param {{budget?: number, onProgress?: Function}} [options]
     */
    function read(file, options = {}) {
      let p = options.budget ? null : cache.get(file);
      if (!p) {
        p = (async () => {
          const first = new Uint8Array(await file.slice(0, 375).arrayBuffer());
          const h = header(first, file.size);
          const head = h.offset <= first.length ? first : new Uint8Array(await file.slice(0, Math.min(h.offset, file.size)).arrayBuffer());
          const { crs, laz } = await records(file, h, head);
          if (!(h.laz || laz)) return { header: h, crs, scan: await scan(file, h, options) };
          // LAZ: unpacked by engines/laz, which fetches laz-perf after consent the first time.
          h.laz = true;
          const mb = (n) => Math.round(n / 1048576) + ' MB';
          const engine = D.require('engines/laz');
          const root = copc.info(head, h.headerSize);
          const most = Math.max(1, Math.floor(options.budget || BUDGET));
          if (root && h.count > most) {
            // Only the levels of the octree that fit are read; the counts per class are of the points read, and the facts say so.
            const picked = await copc.nodes(file, root, most);
            const decode = (bytes, count) => engine.chunk(bytes, { count, format: h.format, length: h.recordLength, onProgress: options.onDownload });
            const s = await scan(file, Object.assign({}, h, { count: picked.count }), options, copc.source(file, picked.nodes, h.recordLength, decode));
            return { header: h, crs, scan: Object.assign(s, { total: h.count, levels: picked.level + 1 }) };
          }
          if (file.size > LAZ_MAX) throw new Error(D.t('las.err.laz.large', { size: mb(file.size), max: mb(LAZ_MAX) }));
          let opened;
          try { opened = await engine.open(new Uint8Array(await file.arrayBuffer()), { onProgress: options.onDownload }); } catch (err) {
            if (err && (err.name === 'ConsentError' || err.integrity || err.aborted || /consent/i.test(String(err.name)))) throw err;
            D.log('las', err);
            throw new Error(D.t('las.err.laz.read'));
          }
          try {
            if (opened.length < RECORD[h.format]) throw new Error(D.t('las.err.record', { format: h.format, length: opened.length }));
            h.recordLength = opened.length;
            h.count = Math.min(h.count || opened.count, opened.count);
            return { header: h, crs, scan: await scan(file, h, options, (n) => opened.next(n)) };
          } finally { await opened.close().catch(() => {}); }
        })();
        if (!options.budget) cache.set(file, p);
        p.catch(() => cache.delete(file));
      }
      return p;
    }
    const baseName = (name) => String(name || 'LAS').replace(/\.[^.]+$/, '');
    const schemaOf = (h) => (h.laz ? 'LAZ (LAS ' + h.version + ')' : 'LAS ' + h.version);
    /** The day the header says the file was made (its day of the year and year), or null. */
    const madeOn = (h) => (h.year >= 1990 && h.year < 2200 && h.day >= 1 && h.day <= 366 ? new Date(Date.UTC(h.year, 0, h.day)).toISOString().slice(0, 10) : null);
    /** What the model facts say about the points (data/kinds pointsText reads it). */
    const factsOf = (got, extra = {}) => Object.assign({
      points: got.scan.shown, pointsTotal: got.scan.total, step: got.scan.step, budget: got.scan.budget, pointFormat: got.header.format, version: got.header.version,
      levels: got.scan.levels, software: got.header.software || '', classes: got.scan.classes.length,
    }, got.crs ? { crs: got.crs } : {}, madeOn(got.header) ? { made: madeOn(got.header) } : {}, extra);

    /** Preview for Inhämta: the facts and a row per class (code, name, points). @param {File} file @param {any} [options] */
    async function preview(file, options = {}) {
      const got = await read(file, { budget: options.budget });
      const rows = got.scan.classes.map((c) => [c.code, className(c.code), c.count]);
      return {
        kind: 'model', format: got.header.laz ? 'laz' : 'las', model: Object.assign({ schema: schemaOf(got.header), format: got.header.laz ? 'laz' : 'las', geometry: 'mesh', elements: rows.length, triangles: 0 }, factsOf(got, { kept: file.size <= KEEP_MAX })),
        header: true, columns: ['klass', 'namn', 'punkter'], declaredTypes: ['integer', 'text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, crs: got.crs, datasetName: baseName(file.name),
      };
    }
    /** The classes as a plain table. @param {File} file */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: 'las', declaredTypes: p.declaredTypes } };
    }
    /** One file, one model dataset of points in 3D (see the head of the file). */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const got = await read(file, { budget: options.budget });
      const s = got.scan;
      if (!s.shown) throw new Error(D.t('las.err.empty'));
      const { colors, by } = await colorsOf(s);
      const groups = await groupsOf(s, colors);
      const glb = mesh.pointsGlb(groups);
      const rows = s.classes.map((c) => mesh.row({ id: c.code + 1, guid: String(c.code), typ: className(c.code), kategori: 'punktklass', namn: className(c.code), klassificering: String(c.code) }));
      const properties = [];
      for (const c of s.classes) {
        const add = (key, value) => properties.push([c.code + 1, 'LAS', key, String(value), value, null, 'LAS']);
        add('punkter', c.count); add('visade_punkter', c.shown);
        ['x', 'y', 'z'].forEach((axis, k) => { add(axis + '_min', c.min[k]); add(axis + '_max', c.max[k]); });
      }
      const kept = file.size <= KEEP_MAX;
      const crsCode = got.crs && /^EPSG:\d+$/.test(got.crs) ? got.crs : null;
      return mesh.create({
        name: name || baseName(file.name), format: got.header.laz ? 'laz' : 'las', schema: schemaOf(got.header), fileName: file.name, type: got.header.laz ? 'application/vnd.laszip' : 'application/vnd.las',
        bytes: kept ? new Uint8Array(await file.arrayBuffer()) : undefined, glb, origin: s.origin, parts: [], rows, properties, up: 'z',
        facts: factsOf(got, { colorBy: by, kept, bounds: { min: got.header.min, max: got.header.max } }),
        importOptions: crsCode ? { crs: crsCode } : undefined,
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: got.header.laz ? 'laz' : 'las' },
      });
    }

    return { id: 'las', kind: 'model', detect, preview, parse, importFile, header, className, colorsOf, groupsOf, wktCrs, geoKeysCrs, isLas, BUDGET, KEEP_MAX, LAZ_MAX };
  });
})();
