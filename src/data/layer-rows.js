// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The features of the kind `layers` (map layers from a GeoPackage) changed one at a time (P-1278), as data/layer-new does for a layer
 * made in the app: a new feature in the layer chosen, a new shape or place, its attributes, one removed. The rows hold GeoJSON in
 * WGS 84 and the attributes as JSON in `egenskaper`, so every change is one recipe step (add_row, edit_cell, delete_row) that the
 * app's undo takes back. A new feature follows its layer: the next whole number as its id, the MULTI form where the layer has it; a
 * changed shape keeps its own type and its heights. So data/geo-edit writes the layers back to a GeoPackage as they were.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/layer-rows', ['data/datasets', 'data/geo', 'data/layer-new'], (datasets, geo, layerNew) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const q = (n) => '"' + n.replace(/"/g, '""') + '"';
    /** The most attributes shown as fields. */
    const MAX_FIELDS = 80;

    /** 'point', 'line' or 'polygon' of a geometry type in any case, or null. @param {any} type */
    const familyOf = (type) => layerNew.KINDS.find((k) => layerNew.TYPES[k].some((x) => x.toLowerCase() === str(type).toLowerCase())) || null;
    const typeOf = (row) => { if (familyOf(row.geometrityp)) return row.geometrityp; const g = geo.parseGeometry(row.geometri); return g ? g.type : ''; };
    /**
     * The kind of geometry a layer holds; null when its features are of several or of none known, so that what to draw is not given.
     * @param {{typ?: any, rows: any[]}} layer @returns {string|null}
     */
    function kindOf(layer) {
      const found = new Set(layer.rows.filter((r) => r.geometrityp || r.geometri).map((r) => familyOf(typeOf(r))));
      return found.size > 1 ? null : found.size ? Array.from(found)[0] : familyOf(layer.typ);
    }
    /** Whether a layer's new features take the MULTI form. */
    const isMulti = (layer) => (familyOf(layer.typ) ? /^multi/i.test(str(layer.typ)) : layer.rows.length > 0 && layer.rows.every((r) => /^multi/i.test(typeOf(r))));

    /** Apply an edit as a recipe step and save the dataset at once. */
    async function run(id, op, params) {
      const result = await D.require('data/recipes').apply(id, op, params);
      await datasets.flushSaves();
      return result;
    }
    async function layersOf(id) {
      const handle = await datasets.ensureOpen(id);
      if (handle.meta.kind !== 'layers') throw new Error(D.t('newlayer.err.notlayer'));
      return handle;
    }
    /** One value or more from the dataset's rows. */
    async function first(handle, sql, bind) { const r = await handle.engine.exec(sql, bind); return r[0] && r[0].values[0] ? r[0].values[0] : null; }
    async function cellOf(handle, rowid, column) {
      const v = await first(handle, `select ${q(column)} from data where rowid = ?`, [Number(rowid)]);
      if (!v) throw new Error(D.t('op.err.rowid', { rowid: String(rowid) }));
      return v[0];
    }

    /**
     * A new feature in a layer. @param {string} id @param {{namn: string, fil: string, typ?: any, rows: any[]}} layer
     * @param {any} geometry GeoJSON in WGS 84 @returns {Promise<number>} its rowid
     */
    async function addFeature(id, layer, geometry) {
      const handle = await layersOf(id); const kind = kindOf(layer);
      if (!kind) throw new Error(D.t('layers.draw.mixed'));
      let g = layerNew.check(geometry, kind);
      if (isMulti(layer) && !/^Multi/.test(g.type)) g = { type: 'Multi' + g.type, coordinates: [g.coordinates] };
      const has = (n) => handle.columns.some((c) => c.name === n);
      const row = { lager: layer.namn, fil: layer.fil, geometrityp: g.type, geometri: JSON.stringify(g), egenskaper: '{}' };
      if (has('objektid')) {
        const whole = "objektid != '' and objektid not glob '*[^0-9]*'";
        const v = await first(handle, `select count(*), coalesce(sum(${whole}), 0), max(case when ${whole} then cast(objektid as integer) end), (select coalesce(max(rowid), 0) from data) from data where coalesce(lager, '') = ?${has('fil') ? " and coalesce(fil, '') = ?" : ''}`, has('fil') ? [layer.namn, layer.fil] : [layer.namn]);
        const [count, numbered, last, rowid] = (v || [0, 0, 0, 0]).map(Number);
        row.objektid = count && !numbered ? 'ny-' + (rowid + 1) : String((last || 0) + 1);
      }
      if (has('ordning')) row.ordning = Number((await first(handle, 'select coalesce(max(ordning), -1) + 1 from data'))[0]);
      for (const k of Object.keys(row)) if (!has(k)) delete row[k];
      return (await run(id, 'add_row', { values: JSON.stringify(row) })).rowid;
    }

    /** A feature's new shape or place, of the type it has. @param {string} id @param {number} rowid @param {any} geometry WGS 84 */
    async function setGeometry(id, rowid, geometry) {
      const was = geo.parseGeometry(await cellOf(await layersOf(id), rowid, layerNew.GEOMETRY)); const kind = was && familyOf(was.type);
      if (!kind) throw new Error(D.t('newlayer.err.geometry'));
      const g = layerNew.check(geometry, kind);
      if (g.type !== was.type) throw new Error(D.t('newlayer.err.kind', { kind: D.t('newlayer.geometry.' + kind) }));
      return run(id, 'edit_cell', { rowid: Number(rowid), column: layerNew.GEOMETRY, value: JSON.stringify(layerNew.withHeights(g, was)) });
    }
    /** Remove a feature. @param {string} id @param {number} rowid */
    const deleteFeature = (id, rowid) => run(id, 'delete_row', { rowid: Number(rowid) });

    /** A row's attributes from `egenskaper`, or {}. @param {any} row @returns {Record<string, any>} */
    function attributes(row) {
      try { const o = row.egenskaper ? JSON.parse(row.egenskaper) : {}; return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_e) { return {}; }
    }
    /**
     * The attributes a layer's features have, in the order they come, with the type their values share; those holding lists or
     * objects are left out. The attributes the layer had in its file come first, in its order; one without
     * values has the file's type.
     * @param {{rows: any[], kolumner?: Array<{name: string, type: string}>}} layer @returns {Array<{name: string, type: string}>}
     */
    function fieldsOf(layer) {
      const known = new Map((layer.kolumner || []).map((c) => [c.name, /^(integer|number)$/.test(c.type) ? 'number' : c.type === 'boolean' ? 'boolean' : 'string']));
      /** @type {Map<string, Set<string>>} */ const types = new Map(Array.from(known.keys(), (k) => [k, new Set()]));
      for (const r of layer.rows) for (const [k, v] of Object.entries(attributes(r))) { if (!types.has(k)) types.set(k, new Set()); if (v !== null && v !== '') types.get(k).add(typeof v); }
      for (const [k, type] of known) { const s = /** @type {Set<string>} */ (types.get(k)); if (!s.size) s.add(type); }
      return Array.from(types).filter(([, s]) => !s.has('object')).slice(0, MAX_FIELDS).map(([name, s]) => ({ name, type: s.size === 1 && !s.has('string') ? Array.from(s)[0] : 'text' }));
    }
    /** A value typed, as its field's type keeps it; null for an empty one. */
    function valueOf(text, type) {
      const s = str(text);
      if (s.trim() === '') return null;
      if (type === 'number') { const n = Number(s.replace(/\s/g, '').replace(',', '.')); if (Number.isFinite(n)) return n; } else if (type === 'boolean') { if (/^(true|false)$/i.test(s.trim())) return /^true$/i.test(s.trim()); } else return s;
      throw new Error(D.t('op.err.value.type', { value: s, type }));
    }
    /**
     * New values for some of a feature's attributes, as one step; an empty one is taken away, as the import leaves out what has no
     * value. @param {string} id @param {number} rowid @param {Record<string, any>} texts by name @param {Array<{name: string, type: string}>} fields
     */
    async function setValues(id, rowid, texts, fields) {
      const own = attributes({ egenskaper: await cellOf(await layersOf(id), rowid, 'egenskaper') });
      for (const [name, text] of Object.entries(texts)) {
        const v = valueOf(text, (fields.find((f) => f.name === name) || { type: 'text' }).type);
        if (v === null) delete own[name]; else own[name] = v;
      }
      return run(id, 'edit_cell', { rowid: Number(rowid), column: 'egenskaper', value: JSON.stringify(own) });
    }

    return { familyOf, kindOf, isMulti, addFeature, setGeometry, deleteFeature, attributes, fieldsOf, setValues };
  });
})();
