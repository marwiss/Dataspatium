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
  D.define('data/model-plans', ['data/datasets', 'data/model', 'data/photo-camera', 'data/photo-plans', 'viz/model-draw', 'engines/ifc', 'data/geo', 'data/georef', 'data/sun', 'data/storey-names', 'ui/i18n'], (datasets, model, camera, plansMod, draw, ifc, geo, georef, sun, storeyNames, i18n) => {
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
    /**
     * A storey: its elements with geometry, their box and the floor (its placement's height in the world, or its
     * elevation, which counts from the building's zero, when the elements agree; else their lowest point). */
    function storeyOf(meshes, name, elevation, ids, frame) {
      const box = extentOf(meshes, ids);
      const own = [frame && Array.isArray(frame.origin) ? frame.origin[2] : null, elevation].find((z) => typeof z === 'number' && z >= box.min[2] - 1 && z <= box.max[2]);
      const floor = own === undefined ? box.min[2] : own;
      return { name, elevation, ids, box, floor };
    }
    /**
     * What the placement and the phone's drawings read of a model: its meshes, its storeys with their elements, the site and the
     * rooms' names. @param {any} ds
     */
    async function modelOf(ds) {
      const meta = await datasets.get(ds.id);
      const meshes = await draw.meshesOf(ds.id);
      const engine = (await datasets.ensureOpen(ds.id)).engine; const named = await storeyNames.of(engine, meta && meta.model);
      const rows = async (sql, params) => { try { const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const storeys = [];
      for (const st of named) {
        const ids = (await rows('select id from data where lower(vaning) = lower(?)', [String(st.name)])).map((r) => Number(r[0])).filter((id) => meshes.byElement.has(id) && (!st.has || st.has(id)));
        if (ids.length) storeys.push(Object.assign(storeyOf(meshes, st.name, st.elevation, ids, st.frame), { id: st.id, label: st.label, guid: st.guid, building: st.building, elsewhere: st.elsewhere }));
      }
      if (!storeys.length) {
        // The whole model in one, but for what has a body and is nothing built: a space kept free would be cut as a wall (P-2450).
        const name = t('photo.storey.whole'); const bare = await D.require('data/model-drawings').asksOf(ds.id); const all = Array.from(meshes.byElement.keys()); const built = bare.size ? all.filter((id) => !bare.has(id)) : all;
        storeys.push(Object.assign(storeyOf(meshes, name, null, built.length && built.length < all.length ? built : null), { label: name, whole: true }));
      }
      const site = await rows("select attribut from _entities where typ = 'IfcSite' limit 1");
      const names = new Map((await rows("select id, namn, tagg from data where typ = 'IfcSpace'")).map((r) => [Number(r[0]), [r[1], r[2]].filter(Boolean).join(' ')]));
      return { meshes, storeys, site: site.length ? camera.siteOf(String(site[0][0])) : null, names };
    }
    /** The rooms of the model (the 3D view's meshes leave them out), with their names; none for a model without its file. */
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
      return await plansMod.build({ storeys: m.storeys, meshes: m.meshes, rooms, north: phoneNorth(north), toModel: plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p)) });
    }
    /** North as the phone needs it: the turn, and roughly (0.1°, some kilometres) where the building stands, for the compass's declination. */
    const phoneNorth = (north) => { const at = north.at; const near = (v) => Math.round(v * 10) / 10; return Object.assign({ rotation: north.rotation, convergence: north.convergence || 0, from: north.from }, at ? { at: { lat: near(at.lat), lon: near(at.lon) } } : {}); };
    /**
     * The model's north from its IFC file (its map conversion, IFC2X3's ePSet_MapConversion or IfcRigidOperation, data/georef mapPlaceOf; else TrueNorth), and a projection of GPS positions into its map conversion's
     * CRS when the app can convert it (data/geo fromWgs84: SWEREF 99 and its compound codes with RH 2000, the Nordic UTM, TM35FIN and
     * GK zones, RT 90, ISN93, Web Mercator). `north.convergence` is how far the map's north lies from true north there, and `north.at`
     * where the building stands (its conversion, else its IfcSite), when the file says it. +Y and no projection for a model without one or in another system.
     * @param {any} ds @returns {Promise<{north: any, project: ((lat: number, lon: number) => number[])|null}>}
     */
    async function northFor(ds) {
      try {
        const head = await D.require('data/model-links').headOf(ds.id);
        if (head === null) return { north: Object.assign({}, camera.MODEL_NORTH), project: null };
        const map = georef.mapPlaceOf(head);
        /** @type {any} */ const north = map ? { rotation: map.rotation, from: 'map', crs: map.crs, eastings: map.eastings, northings: map.northings, height: map.z0, scale: map.scale } : camera.northOf(head);
        // The map's north is not the compass's: the convergence at the model's place, and where that is.
        const place = sun.placeIn(head, georef.placementOf(head));
        if (north.from === 'map') north.convergence = place ? place.convergence : 0;
        if (place && !place.preset) north.at = { lat: place.lat, lon: place.lon };
        let code = north.from === 'map' ? geo.crsCode(north.crs) : null;
        if (code && code >= 5845 && code <= 5857) code = code === 5845 ? 3006 : code - 5846 + 3007;
        const project = code && geo.fromWgs84(18, 60, code) ? (lat, lon) => /** @type {number[]} */ (geo.fromWgs84(lon, lat, code)) : null;
        return { north, project };
      } catch (err) { D.log('model-plans', 'north', err); return { north: Object.assign({}, camera.MODEL_NORTH), project: null }; }
    }

    return { extentOf, storeyOf, modelOf, roomsOfModel, plansFor, northFor };
  });
})();
