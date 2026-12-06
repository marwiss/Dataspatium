// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the drawings of a model read of it (PLAN 13 and 28.6): its meshes, its storeys with their elements, box and floor, its site,
 * its rooms with their names, its north, and the light drawings of the storeys (data/photo-plans) cut 1.2 m above each floor.
 * Foto i modellen and Till telefonen (ui/kinds/photo-place) and the model's drawings (viz/model-sheets) read the model through here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-plans', ['data/datasets', 'data/model', 'data/photo-camera', 'data/photo-plans', 'viz/model-draw', 'engines/ifc', 'data/geo', 'ui/i18n'], (datasets, model, camera, plansMod, draw, ifc, geo, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** The box of some elements (the model without odd ones when null) in the model's own coordinates, Z up. */
    function extentOf(meshes, ids) {
      const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      const boxes = ids ? ids.map((id) => meshes.stats.get(id)).filter(Boolean) : [meshes.focus];
      for (const b of boxes) {
        for (let i = 0; i < 8; i++) {
          const p = draw.toIfc(meshes.coordination, [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]]);
          for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; }
        }
      }
      return Number.isFinite(min[0]) ? { min, max } : { min: [-1, -1, 0], max: [1, 1, 3] };
    }
    /** A storey: its elements with geometry, their box and the floor (its elevation when the elements agree, else their lowest point). */
    function storeyOf(meshes, name, elevation, ids) {
      const box = extentOf(meshes, ids);
      const floor = typeof elevation === 'number' && elevation >= box.min[2] - 1 && elevation <= box.max[2] ? elevation : box.min[2];
      return { name, elevation, ids, box, floor };
    }
    /**
     * What the placement and the phone's drawings read of a model: its meshes, its storeys with their elements, the site and the
     * rooms' names. @param {any} ds
     */
    async function modelOf(ds) {
      const meta = await datasets.get(ds.id);
      const meshes = await draw.meshesOf(ds.id);
      const engine = (await datasets.ensureOpen(ds.id)).engine;
      const rows = async (sql, params) => { try { const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const storeys = [];
      for (const st of (meta && meta.model && Array.isArray(meta.model.storeys) ? meta.model.storeys : [])) {
        const ids = (await rows('select id from data where lower(vaning) = lower(?)', [String(st.name)])).map((r) => Number(r[0])).filter((id) => meshes.byElement.has(id));
        if (ids.length) storeys.push(storeyOf(meshes, String(st.name), st.elevation, ids));
      }
      if (!storeys.length) storeys.push(storeyOf(meshes, t('photo.storey.whole'), null, null));
      const site = await rows("select attribut from _entities where typ = 'IfcSite' limit 1");
      const names = new Map((await rows("select id, namn, tagg from data where typ = 'IfcSpace'")).map((r) => [Number(r[0]), [r[1], r[2]].filter(Boolean).join(' ')]));
      return { meshes, storeys, site: site.length ? camera.siteOf(String(site[0][0])) : null, names };
    }
    /** The rooms of the model (web-ifc does not draw them in 3D), with their names; none for a model without its file. */
    async function roomsOfModel(ds, names) {
      try {
        const file = await model.original(ds.id);
        if (!file) return [];
        return (await ifc.spaces(file.bytes)).map((r) => Object.assign(r, { name: names.get(r.id) || '' }));
      } catch (err) { D.log('model-plans', 'rooms', err); return []; }
    }
    /** The light drawings of the model's storeys for the phone (data/photo-plans). @param {any} ds */
    async function plansFor(ds) {
      const m = await modelOf(ds);
      const rooms = await roomsOfModel(ds, m.names);
      const { north } = await northFor(ds);
      return await plansMod.build({ storeys: m.storeys, meshes: m.meshes, rooms, north: { rotation: north.rotation, from: north.from }, toModel: plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p)) });
    }
    /** The part of a large IFC file read for its north: the whole file up to 64 MB, else its first 16 MB, where exporters write it. */
    const NORTH_WHOLE = 64 * 1024 * 1024;
    const NORTH_HEAD = 16 * 1024 * 1024;
    /**
     * The model's north (data/photo-camera northOf) from its IFC file, and a projection of GPS positions into its map conversion's
     * CRS when the app can convert it (data/geo fromWgs84: SWEREF 99 and its compound codes with RH 2000, the Nordic UTM, TM35FIN and
     * GK zones, RT 90, ISN93, Web Mercator); +Y and no projection for a model without one or in another system.
     * @param {any} ds @returns {Promise<{north: any, project: ((lat: number, lon: number) => number[])|null}>}
     */
    async function northFor(ds) {
      try {
        const file = await model.original(ds.id);
        if (!file) return { north: Object.assign({}, camera.MODEL_NORTH), project: null };
        const bytes = file.bytes.length > NORTH_WHOLE ? file.bytes.subarray(0, NORTH_HEAD) : file.bytes;
        const north = camera.northOf(new TextDecoder('latin1').decode(bytes));
        let code = north.from === 'map' ? geo.crsCode(north.crs) : null;
        if (code && code >= 5845 && code <= 5857) code = code === 5845 ? 3006 : code - 5846 + 3007;
        const project = code && geo.fromWgs84(18, 60, code) ? (lat, lon) => /** @type {number[]} */ (geo.fromWgs84(lon, lat, code)) : null;
        return { north, project };
      } catch (err) { D.log('model-plans', 'north', err); return { north: Object.assign({}, camera.MODEL_NORTH), project: null }; }
    }

    return { extentOf, storeyOf, modelOf, roomsOfModel, plansFor, northFor };
  });
})();
