// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Point clouds in E57 and PLY (P-433) as the same model of points as a LAS file's (io/importers/las), whose colouring, thinning and
 * grouping it uses: at most BUDGET points shown, every n:th of a larger cloud, while the counts and bounds count every point. An
 * E57 file (io/importers/e57) has a part per scan, named as the scan is, and is coloured by its RGB, else by the intensity, else by
 * height; the intensity follows beside a colour, for the view's own colouring (viz/cloud-colors). A PLY file (io/importers/ply) is one part, or one per class when it has classes; one with faces is a mesh and becomes a
 * model of triangles (data/mesh-model); one of Gaussian splats, as .splat and .spz are, is read by io/importers/splats. Both are taken to have Z up and, as neither says its unit in a way programs keep to, are kept
 * in the file's own numbers, which E57 gives in metres. The file is kept as the source up to las' KEEP_MAX bytes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/cloud', ['data/mesh-model', 'io/importers/las', 'io/importers/e57', 'io/importers/ply', 'io/importers/splats'], (mesh, las, e57, ply, splats) => {
    const EXT = /\.(e57|ply|splat|spz)$/i;
    /** The parts a cloud can have (a byte each); the scans beyond are together in the last. */
    const MOST = 255;
    const { t } = D;
    /** @type {WeakMap<Blob, Promise<any>>} */
    const cache = new WeakMap();
    /** The grey of the points of a scan with neither colour nor intensity, beside scans that have one. */
    const BARE = 128;

    /** @param {File} file */
    function detect(file) { return EXT.test(String((file && file.name) || '')); }

    /**
     * What gathers a cloud's points as io/importers/las' scan does: `put(part, x, y, z, r, g, b, light)` for every point, `done()` for the
     * result. The parts are named by `names`.
     * @param {number} total @param {number} budget
     */
    function gather(total, budget) {
      const step = Math.max(1, Math.ceil(total / budget)); const room = Math.ceil(total / step);
      const pos = new Float32Array(room * 3); const cls = new Uint8Array(room); let rgb = null; let inten = null; let lit = false;
      const parts = new Map(); let origin = null; let seen = 0; let shown = 0;
      return {
        put(part, x, y, z, r, g, b, light) {
          if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) return;
          if (!origin) origin = [x, y, z].map((v) => (Math.abs(v) > mesh.FAR ? Math.round(v) : 0));
          let p = parts.get(part);
          if (!p) { p = { code: part, count: 0, shown: 0, min: [x, y, z], max: [x, y, z] }; parts.set(part, p); }
          p.count++;
          if (x < p.min[0]) p.min[0] = x; if (x > p.max[0]) p.max[0] = x;
          if (y < p.min[1]) p.min[1] = y; if (y > p.max[1]) p.max[1] = y;
          if (z < p.min[2]) p.min[2] = z; if (z > p.max[2]) p.max[2] = z;
          if (seen++ % step || shown >= room) return;
          pos[shown * 3] = x - origin[0]; pos[shown * 3 + 1] = z - origin[2]; pos[shown * 3 + 2] = -(y - origin[1]);
          cls[shown] = part; p.shown++;
          if (r !== undefined) { if (!rgb) rgb = new Uint16Array(room * 3).fill(BARE); rgb[shown * 3] = r; rgb[shown * 3 + 1] = g; rgb[shown * 3 + 2] = b; }
          if (light !== undefined) { if (!inten) inten = new Uint16Array(room); inten[shown] = light; }
          // Points that all say the same have no intensity to show.
          if (inten && inten[shown] !== inten[0]) lit = true;
          shown++;
        },
        done: () => ({ budget, total: seen, step, shown, origin: origin || [0, 0, 0], pos, cls, rgb, rgbMax: rgb ? 255 : 0, inten: lit ? inten : null, classes: Array.from(parts.values()).sort((a, b) => a.code - b.code) }),
      };
    }

    /** The file read once. @param {File} file @param {{budget?: number, onProgress?: Function}} [options] */
    function read(file, options = {}) {
      let p = options.budget ? null : cache.get(file);
      if (!p) {
        p = (async () => {
          const first = new Uint8Array(await file.slice(0, 8).arrayBuffer());
          const budget = Math.max(1, Math.floor(options.budget || las.BUDGET));
          const said = (total) => (done) => { if (options.onProgress) options.onProgress(done, total); };
          if (e57.isE57(first)) {
            const f = await e57.open(file);
            const g = gather(f.total, budget); let before = 0;
            for (const s of f.scans) {
              const part = Math.min(s.index, MOST);
              await e57.points(f, s, (x, y, z, r, gg, b, light) => g.put(part, x, y, z, r, gg, b, light), (done) => said(f.total)(before + done));
              before += s.count;
            }
            const grey = !f.scans.some((s) => s.fields.some((x) => x && x.name === 'colorRed'));
            return { format: 'e57', schema: 'E57 ' + f.version, type: 'model/e57', scan: Object.assign(g.done(), { classed: false }), crs: las.wktCrs(f.wkt), grey, software: f.software, pictures: f.pictures,
              nameOf: (code) => (code === MOST && f.scans.length > MOST + 1 ? t('cloud.scan.rest') : f.scans[code].name || t('cloud.scan', { n: code + 1 })), guidOf: (code) => 'scan-' + (code + 1),
              about: (code) => { const s = f.scans[code]; return code === MOST ? [] : [['sensor', [s.vendor, s.sensor].filter(Boolean).join(' ')]].filter((x) => x[1]); } };
          }
          const soft = async (format, schema, header) => ({ format, schema, type: format === 'ply' ? 'model/ply' : 'application/octet-stream', splats: await splats.read(file, header, { most: options.budget }) });
          if (splats.EXT.test(file.name)) return /\.spz$/i.test(file.name) ? soft('spz', 'SPZ') : soft('splat', 'SPLAT');
          if (!ply.isPly(first)) throw new Error(t('cloud.err.signature'));
          const h = await ply.header(file);
          if (h.face) {
            const m = await ply.mesh(file, h, mesh.triangulate);
            return { format: 'ply', schema: 'PLY', type: 'model/ply', mesh: m };
          }
          if (splats.isSplatPly(h)) return soft('ply', 'PLY', h);
          const at = ply.places(h.vertex.props);
          const g = gather(h.vertex.count, budget);
          await ply.points(file, h, (x, y, z, r, gg, b, c) => g.put(c === undefined ? 0 : c & 255, x, y, z, r, gg, b), said(h.vertex.count));
          return { format: 'ply', schema: 'PLY', type: 'model/ply', scan: Object.assign(g.done(), { classed: at.cls >= 0 }), crs: null, grey: !at.rgb, software: '', pictures: 0,
            nameOf: (code) => (at.cls >= 0 ? las.className(code) : t('cloud.points')), guidOf: (code) => (at.cls >= 0 ? String(code) : 'points'), about: () => [] };
        })();
        if (!options.budget) cache.set(file, p);
        p.catch(() => cache.delete(file));
      }
      return p;
    }
    const baseName = (name) => String(name || 'E57').replace(/\.[^.]+$/, '');
    const factsOf = (got) => Object.assign({ points: got.scan.shown, pointsTotal: got.scan.total, step: got.scan.step, budget: got.scan.budget, software: got.software || '', classes: got.scan.classes.length }, got.crs ? { crs: got.crs } : {}, got.pictures ? { pictures: got.pictures } : {});

    /** What the dataset says of its splats; `splats` are those of the file that can be seen, `points` those kept (data/kinds pointsText). */
    const splatFacts = (got) => ({ points: got.splats.shown, pointsTotal: got.splats.seen, splats: got.splats.total, step: 1, classes: 1 });

    /** Preview for Inhämta: the facts and a row per part. @param {File} file @param {any} [options] */
    async function preview(file, options = {}) {
      const got = await read(file, { budget: options.budget });
      const kept = file.size <= las.KEEP_MAX;
      const base = { kind: 'model', format: got.format, header: true, datasetName: baseName(file.name) };
      if (got.mesh) {
        const triangles = got.mesh.index.length / 3;
        return Object.assign(base, { model: { schema: got.schema, format: got.format, geometry: 'mesh', elements: 1, triangles }, columns: ['typ', 'namn', 'trianglar'], declaredTypes: ['text', 'text', 'integer'], dataRows: [['Mesh', baseName(file.name), triangles]], totalRows: 1 });
      }
      if (got.splats) return Object.assign(base, { model: Object.assign({ schema: got.schema, format: got.format, geometry: 'mesh', elements: 1, triangles: 0 }, splatFacts(got), { kept }), columns: ['namn', 'punkter'], declaredTypes: ['text', 'integer'], dataRows: [[t('cloud.splats'), got.splats.shown]], totalRows: 1 });
      const rows = got.scan.classes.map((c) => [got.nameOf(c.code), c.count]);
      return Object.assign(base, { model: Object.assign({ schema: got.schema, format: got.format, geometry: 'mesh', elements: rows.length, triangles: 0 }, factsOf(got), { kept }), columns: ['namn', 'punkter'], declaredTypes: ['text', 'integer'], dataRows: rows.slice(0, 100), totalRows: rows.length, crs: got.crs });
    }
    /** The parts as a plain table. @param {File} file */
    async function parse(file) {
      const p = await preview(file);
      return { columns: p.columns, rows: p.dataRows, meta: { format: p.format, declaredTypes: p.declaredTypes } };
    }
    /** One file, one model dataset of points, or of triangles for a PLY with faces. */
    async function importFile(file, options = {}, name, progress) {
      if (progress) progress({ step: 'read', file: file.name });
      const got = await read(file, { budget: options.budget });
      const kept = file.size <= las.KEEP_MAX;
      const base = { name: name || baseName(file.name), format: got.format, schema: got.schema, fileName: file.name, type: got.type, bytes: kept ? new Uint8Array(await file.arrayBuffer()) : undefined, up: /** @type {'z'} */ ('z'),
        source: { kind: 'file', fileName: file.name, size: file.size, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null, format: got.format } };
      if (got.mesh) {
        const title = baseName(file.name);
        return mesh.create(Object.assign(base, { parts: [{ id: 1, guid: title, cls: 'Mesh', pieces: [got.mesh] }], rows: [mesh.row({ id: 1, guid: title, typ: 'Mesh', namn: title })],
          properties: [[1, 'PLY', 'trianglar', String(got.mesh.index.length / 3), got.mesh.index.length / 3, null, 'PLY']], facts: { kept } }));
      }
      if (got.splats) {
        const p = got.splats; const title = baseName(file.name); const label = got.schema;
        const properties = [['splats', p.total], ['visade_splats', p.shown], ['farggrad', p.degree]].concat(...['x', 'y', 'z'].map((axis, k) => [[axis + '_min', p.min[k]], [axis + '_max', p.max[k]]]))
          .map(([key, value]) => [1, label, key, String(value), value, null, label]);
        return mesh.create(Object.assign(base, { up: p.up === 'z' ? 'z' : 'y', origin: p.origin, parts: [], properties, facts: Object.assign(splatFacts(got), { kept }),
          glb: mesh.pointsGlb([{ id: 1, guid: title, cls: t('cloud.splats'), positions: p.positions, colors: p.points, splats: { scales: p.scales, turns: p.turns, colors: p.colors }, box: p.box }]),
          rows: [mesh.row({ id: 1, guid: title, typ: t('cloud.splats'), kategori: 'skanning', namn: title })] }));
      }
      const s = got.scan;
      if (!s.shown) throw new Error(t('cloud.err.empty'));
      const { colors, by } = await las.colorsOf(s);
      const label = got.format.toUpperCase();
      const groups = await las.groupsOf(s, colors, got.nameOf, got.guidOf);
      const rows = s.classes.map((c) => mesh.row({ id: c.code + 1, guid: got.guidOf(c.code), typ: s.classed ? got.nameOf(c.code) : t('cloud.points'), kategori: s.classed ? 'punktklass' : 'skanning', namn: got.nameOf(c.code), klassificering: s.classed ? String(c.code) : null }));
      const properties = [];
      for (const c of s.classes) {
        const add = (key, value) => properties.push([c.code + 1, label, key, String(value), typeof value === 'number' ? value : null, null, label]);
        add('punkter', c.count); add('visade_punkter', c.shown);
        ['x', 'y', 'z'].forEach((axis, k) => { add(axis + '_min', c.min[k]); add(axis + '_max', c.max[k]); });
        for (const [key, value] of got.about(c.code)) add(key, value);
      }
      const box = [0, 1, 2].map((k) => [Math.min(...s.classes.map((c) => c.min[k])), Math.max(...s.classes.map((c) => c.max[k]))]);
      return mesh.create(Object.assign(base, { glb: mesh.pointsGlb(groups), origin: s.origin, parts: [], rows, properties,
        facts: Object.assign(factsOf(got), { colorBy: by === 'rgb' && got.grey ? 'intensity' : by, kept, bounds: { min: box.map((v) => v[0]), max: box.map((v) => v[1]) } }),
        importOptions: got.crs && /^EPSG:\d+$/.test(got.crs) ? { crs: got.crs } : undefined }));
    }

    return { id: 'cloud', kind: 'model', detect, read, preview, parse, importFile };
  });
})();
