// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A new, empty map layer (Inhämta's Nytt kartlager): a table with the person's own columns and the geometry column `geometri`,
 * GeoJSON text in the layer's own coordinate system (metres in SWEREF 99 TM or a local SWEREF 99 zone, degrees in WGS 84), of
 * points, lines or areas. The system is kept as `importOptions.crs`, as an import keeps a file's, so that the map, the exports and
 * the spatial tools read the layer in its own system; the kind of geometry is `source.geometry`. The features are drawn on the map
 * in Bearbeta (ui/bearbeta/layer-draw), each change a recipe step that the app's undo takes back: add_row for a new feature,
 * edit_cell on `geometri` for a new shape or place, delete_row for one removed. Nothing is fetched.
 *
 * A table read from a map file is drawn in the same way (P-1506, data/layer-kind): `read` tells its geometry column, the column with
 * the type of each shape, the kind its shapes have and the system its numbers are in. A new feature is written as the file's own are,
 * and a shape changed keeps the numbers of the corners that were left alone; no other row is touched. A file that names no system,
 * with metres in it, is not drawn in until the person has said which it is: a guess would put what is drawn in another place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/layer-new', ['data/datasets', 'data/geo', 'data/field-collect', 'data/layer-kind'], (datasets, geo, collect, layerKind) => {
    const GEOMETRY = 'geometri';
    /** The kinds of geometry a layer holds, and the GeoJSON types of each. */
    const KINDS = ['point', 'line', 'polygon'];
    const TYPES = { point: ['Point', 'MultiPoint'], line: ['LineString', 'MultiLineString'], polygon: ['Polygon', 'MultiPolygon'] };
    /** The systems offered: SWEREF 99 TM (the default), the twelve local SWEREF 99 zones and WGS 84. */
    const CRS = [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018, 4326];
    const DEFAULT_CRS = 3006;
    const clean = (v, max = 255) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

    /**
     * The settings of a new layer with the defaults filled in, or an error the person can act on.
     * @param {{name?: string, geometry?: string, crs?: string|number, columns?: string}} input
     * @returns {{name: string, geometry: string, crs: string, columns: Array<{name: string, type: string}>}}
     */
    function settings(input = {}) {
      const code = input.crs === undefined || input.crs === null || input.crs === '' ? DEFAULT_CRS : geo.crsCode(input.crs);
      if (!code || !CRS.includes(code)) throw new Error(D.t('newlayer.err.crs', { crs: String(input.crs) }));
      const geometry = KINDS.includes(String(input.geometry)) ? String(input.geometry) : 'point';
      // The geometry column is the layer's own; a column of the same name among the person's is left out.
      collect.checkTypes(input.columns || '');
      const columns = collect.parseColumns(input.columns || '').filter((c) => c.name.toLowerCase() !== GEOMETRY);
      return { name: clean(input.name) || D.t('newlayer.default.name.' + geometry), geometry, crs: 'EPSG:' + code, columns };
    }

    /**
     * Make the layer as a dataset, with no features yet. Asks nothing and fetches nothing.
     * @param {Parameters<typeof settings>[0] & {beside?: boolean, read?: string[]}} input `beside`: made while something else is looked at, which stays chosen
     * @returns {Promise<any>} the dataset's meta
     */
    async function create(input) {
      const s = settings(input);
      return datasets.create({
        name: s.name, rows: [], columns: s.columns.concat([{ name: GEOMETRY, type: 'text' }]),
        source: Object.assign({ kind: 'new', format: 'kartlager', geometry: s.geometry, crs: s.crs, createdAt: new Date().toISOString() }, input.beside ? { beside: true } : {}, input.read && input.read.length ? { read: input.read } : {}),
        importOptions: { crs: s.crs },
        description: D.t('newlayer.description', { kind: D.t('newlayer.geometry.' + s.geometry), crs: geo.crsText(s.crs) }),
      });
    }

    const { isLayer, isOwn } = layerKind; const q = (/** @type {string} */ n) => '"' + n.replace(/"/g, '""') + '"';
    /** The kind of geometry a layer holds ('point', 'line' or 'polygon'). @param {any} meta */
    const kindOf = (meta) => (meta && meta.source && KINDS.includes(meta.source.geometry) ? meta.source.geometry : 'point');
    /** The layer's coordinate system as EPSG:<code>. @param {any} meta */
    const crsOf = (meta) => 'EPSG:' + (geo.crsCode(geo.crsOfMeta(meta)) || DEFAULT_CRS);

    /**
     * A geometry in WGS 84 (as the map gives it) in the layer's system: metres to the millimetre, degrees to the seventh decimal
     * (about a centimetre); a height as it is.
     * @param {any} geometry @param {string} crs @returns {any}
     */
    function toCrs(geometry, crs) {
      const code = geo.crsCode(crs) || DEFAULT_CRS;
      const round = (v, d) => Math.round(v * d) / d;
      const fine = code === 4326 || code === 4258 ? 1e7 : 1e3;
      return geo.mapCoordinates(geometry, (c) => { const p = geo.fromWgs84(c[0], c[1], code); if (!p) throw new Error(D.t('newlayer.err.crs.write', { crs })); return [round(p[0], fine), round(p[1], fine)].concat(c.length > 2 ? [c[2]] : []); });
    }
    const finite = (c) => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
    const VALID = {
      Point: finite, MultiPoint: (c) => Array.isArray(c) && c.length > 0 && c.every(finite),
      LineString: (c) => Array.isArray(c) && c.length >= 2 && c.every(finite), MultiLineString: (c) => Array.isArray(c) && c.length > 0 && c.every((l) => VALID.LineString(l)),
      Polygon: (c) => Array.isArray(c) && c.length > 0 && c.every((r) => Array.isArray(r) && r.length >= 4 && r.every(finite)), MultiPolygon: (c) => Array.isArray(c) && c.length > 0 && c.every((p) => VALID.Polygon(p)),
    };
    /**
     * A geometry in WGS 84 for a layer of `kind`: of that kind, with usable positions; else an error the person can read.
     * @param {any} value GeoJSON (object or text) @param {string} kind @returns {any} the geometry
     */
    function check(value, kind) {
      const g = geo.parseGeometry(value);
      if (!g || !VALID[g.type] || !VALID[g.type](g.coordinates)) throw new Error(D.t('newlayer.err.geometry'));
      if (!TYPES[kind].includes(g.type)) throw new Error(D.t('newlayer.err.kind', { kind: D.t('newlayer.geometry.' + kind) }));
      return { type: g.type, coordinates: g.coordinates };
    }
    /** 'point', 'line' or 'polygon' of a GeoJSON type, or null. @param {any} type */
    const familyOf = (type) => KINDS.find((k) => TYPES[k].includes(type)) || null;
    /**
     * What a layer holds, for drawing in it. For a table from a map file it is read out of the values:
     *   column  the geometry column, null when the table has none any more
     *   type    the column that names each shape's type (`geometry_type`), or null
     *   kind    the kind its shapes have; null when they are of several or of none the app draws
     *   multi   whether all its shapes are of the MULTI form, which a new one then gets
     *   crs     the system its numbers are in, as EPSG:<code>; '' when it is not known
     *   said    the code of the system when a person said it (`setCrs`), else ''
     *   named   the system the file named that the app cannot write, '' when it named none
     * @param {string} id @returns {Promise<{own: boolean, column: string|null, type: string|null, kind: string|null, multi: boolean, crs: string, said: string, named: string}|null>} null for what is no layer
     */
    async function read(id) {
      const handle = await datasets.ensureOpen(id); const meta = handle.meta;
      if (!isLayer(meta)) return null;
      if (isOwn(meta)) return { own: true, column: GEOMETRY, type: null, kind: kindOf(meta), multi: false, crs: crsOf(meta), said: '', named: '' };
      const has = (/** @type {string} */ name) => { const c = handle.columns.find((/** @type {any} */ x) => x.name.toLowerCase() === name && x.type === 'text'); return c ? c.name : null; };
      const column = has('geometry'); const told = geo.crsOfMeta(meta); const code = geo.crsCode(told);
      const out = { own: false, column, type: has('geometry_type'), kind: /** @type {string|null} */ (null), multi: false, crs: '', said: meta.importOptions && meta.importOptions.crsSaid && code ? String(code) : '', named: '' };
      if (!column) return out;
      const some = `${q(column)} is not null and trim(${q(column)}) != ''`;
      const values = async (/** @type {string} */ sql) => { const r = await handle.engine.exec(sql); return r[0] ? r[0].values.map((/** @type {any[]} */ v) => v[0]) : []; };
      const types = await values(`select distinct case when json_valid(${q(column)}) then json_extract(${q(column)}, '$.type') end from data where ${some}`);
      const kinds = new Set(types.map(familyOf)); out.kind = kinds.size === 1 ? Array.from(kinds)[0] : null;
      out.multi = types.length > 0 && types.every((/** @type {any} */ x) => /^Multi/.test(String(x)));
      const shapes = (await values(`select ${q(column)} from data where ${some} limit 200`)).map(geo.parseGeometry).filter((/** @type {any} */ g) => g && g.coordinates && geo.bounds([g]));
      // Degrees are degrees whatever the file is said to be in, as the map reads them; metres need a name.
      if (shapes.length && !geo.isProjected(shapes)) out.crs = 'EPSG:' + (code === 4258 ? 4258 : 4326);
      else if (code && geo.knownCrs(told)) out.crs = 'EPSG:' + code;
      else out.named = told && geo.crsUnknown(told) ? told : '';
      return out;
    }
    /** The systems a person can say a layer is in: those the app reads and writes. */
    const systems = () => geo.SYSTEMS;
    /**
     * What the person says the layer's system is, kept as an import keeps a file's; the numbers stay as they are.
     * @param {string} id @param {string|number} value one of `systems`
     */
    async function setCrs(id, value) {
      const code = geo.crsCode(value); const meta = await datasets.get(id);
      if (!code || !geo.knownCrs(value)) throw new Error(D.t('newlayer.err.crs.write', { crs: String(value) }));
      return datasets.updateMeta(id, { importOptions: Object.assign({}, meta.importOptions || {}, { crs: 'EPSG:' + code, crsSaid: true }) });
    }
    /** The layer as `read` tells it, refused where it cannot be written in. */
    async function layerOf(id) {
      const layer = await read(id);
      if (!layer || !layer.column) throw new Error(D.t('newlayer.err.notlayer'));
      if (!layer.crs) throw new Error(D.t('newlayer.err.crs.none'));
      return layer;
    }
    /** Apply an edit as a recipe step and save the layer at once. */
    async function run(id, op, params) {
      const result = await D.require('data/recipes').apply(id, op, params);
      await datasets.flushSaves();
      return result;
    }
    /**
     * A new feature: its geometry (WGS 84, as drawn) written in the layer's system, with values for the other columns.
     * @param {string} id @param {any} geometry @param {Record<string, any>} [values] @returns {Promise<number>} its rowid
     */
    async function addFeature(id, geometry, values = {}) {
      const layer = await layerOf(id); if (!layer.kind) throw new Error(D.t('layers.draw.mixed'));
      let g = toCrs(check(geometry, layer.kind), layer.crs);
      if (layer.multi && !/^Multi/.test(g.type)) g = { type: 'Multi' + g.type, coordinates: [g.coordinates] };
      const res = await run(id, 'add_row', { values: JSON.stringify(Object.assign({}, values, layer.type ? { [layer.type]: g.type } : {}, { [String(layer.column)]: JSON.stringify(g) })) });
      return res.rowid;
    }
    /** A feature's new shape or place (WGS 84). @param {string} id @param {number} rowid @param {any} geometry */
    async function setGeometry(id, rowid, geometry) {
      const layer = await layerOf(id); const column = String(layer.column);
      if (layer.own) return run(id, 'edit_cell', { rowid: Number(rowid), column, value: JSON.stringify(toCrs(check(geometry, String(layer.kind)), layer.crs)) });
      const r = await (await datasets.ensureOpen(id)).engine.exec(`select ${q(column)} from data where rowid = ?`, [Number(rowid)]);
      const old = geo.parseGeometry(r[0] && r[0].values[0] ? r[0].values[0][0] : null); const was = old && familyOf(old.type) ? geo.toWgs84(old, layer.crs) : null;
      if (!was) throw new Error(D.t('newlayer.err.geometry'));
      const g = check(geometry, String(familyOf(old.type)));
      if (g.type !== old.type) throw new Error(D.t('newlayer.err.kind', { kind: D.t('newlayer.geometry.' + familyOf(old.type)) }));
      return run(id, 'edit_cell', { rowid: Number(rowid), column, value: JSON.stringify(kept(withHeights(g, was), old, was, layer.crs)) });
    }
    /**
     * The heights of a shape changed on the map: a vertex put in between two others has none of its own (OpenLayers gives it 0) and
     * gets one between theirs. @param {any} g @param {any} was the shape before @returns {any}
     */
    function withHeights(g, was) {
      const key = (c) => c[0].toFixed(8) + ' ' + c[1].toFixed(8); const old = new Set(); let high = false;
      geo.mapCoordinates(was, (c) => { old.add(key(c)); if (c.length > 2) high = true; return c; });
      if (!high) return g;
      const far = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]);
      const line = (list) => {
        const known = list.map((c) => c.length > 2 && (c[2] !== 0 || old.has(key(c))));
        return list.map((c, i) => {
          if (known[i]) return c;
          let a = i; let b = i; let da = 0; let db = 0;
          while (a >= 0 && !known[a]) { if (a > 0) da += far(list[a], list[a - 1]); a--; }
          while (b < list.length && !known[b]) { if (b < list.length - 1) db += far(list[b], list[b + 1]); b++; }
          const za = a >= 0 ? list[a][2] : null; const zb = b < list.length ? list[b][2] : null;
          const z = za === null ? zb : zb === null ? za : da + db > 0 ? za + ((zb - za) * da) / (da + db) : za;
          return [c[0], c[1], Math.round((z || 0) * 1000) / 1000];
        });
      };
      const walk = (c) => (typeof c[0] === 'number' ? line([c])[0] : typeof c[0][0] === 'number' ? line(c) : c.map(walk));
      return { type: g.type, coordinates: walk(g.coordinates) };
    }
    /** A shape in the layer's system with the numbers of the corners it had where they stand. @param {any} g WGS 84 @param {any} old @param {any} was `old` in WGS 84 @param {string} crs */
    function kept(g, old, was, crs) {
      const key = (/** @type {number[]} */ c) => c[0].toFixed(8) + ' ' + c[1].toFixed(8) + (c.length > 2 ? ' ' + c[2] : ''); const had = new Map(); const at = /** @type {string[]} */ ([]);
      geo.mapCoordinates(was, (/** @type {number[]} */ c) => { at.push(key(c)); return c; }); let i = 0;
      geo.mapCoordinates(old, (/** @type {number[]} */ c) => { had.set(at[i++], c); return c; });
      return geo.mapCoordinates(g, (/** @type {number[]} */ c) => had.get(key(c)) || toCrs({ type: 'Point', coordinates: c }, crs).coordinates);
    }
    /** Remove a feature. @param {string} id @param {number} rowid */
    const deleteFeature = (id, rowid) => run(id, 'delete_row', { rowid: Number(rowid) });
    /** Undo the layer's last change with the app's undo, saved at once. @param {string} id @returns {Promise<string>} its label */
    async function undo(id) {
      const label = await D.require('data/recipes').undo(id);
      await datasets.flushSaves();
      return label;
    }
    /** Do again the last change undone. @param {string} id @returns {Promise<string>} its label */
    async function redo(id) {
      const label = await D.require('data/recipes').redo(id);
      await datasets.flushSaves();
      return label;
    }

    return { GEOMETRY, KINDS, TYPES, CRS, DEFAULT_CRS, settings, create, isLayer, kindOf, familyOf, crsOf, toCrs, check, read, systems, setCrs, withHeights, addFeature, setGeometry, deleteFeature, undo, redo };
  });
})();
