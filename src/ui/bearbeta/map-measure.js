// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Mät* in the map views that are no plan (P-418): a table's map, a raster's and orthophoto's (ui/bearbeta/map-view) and the map
 * layers' (ui/bearbeta/layers-view). The tool is the plan view's (ui/bearbeta/plan-measure); this file gives it the map's own grid,
 * the layers to snap to, and the ground size of a pixel of the picture measured in, which no measure is finer than. Under it stands
 * what the shape measured says about the ground and the roads (ui/bearbeta/map-ground, P-438): slope, sight, volumes and the way.
 * Schakt och fyllning (ui/bearbeta/map-earthworks, P-413) stands beside them: the volumes of whole layers and models.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/map-measure', ['ui/base', 'data/geo', 'ui/bearbeta/plan-measure'], (base, geo, planMeasure) => {
    const { t } = base;
    /** Sweden's part of the degrees, where SWEREF 99 TM is the grid when a dataset names none. */
    const SWEDEN = [10, 55, 24.5, 69.5];
    /**
     * The grid a map's points are given in: the map's own when it is drawn in one, else the dataset's, else SWEREF 99 TM in Sweden
     * and ETRS89 / UTM by the longitude elsewhere in the Nordic countries. @param {any} hd the map's handle @param {any} ds @returns {number}
     */
    function gridOf(hd, ds) {
      const own = [hd && hd.code, geo.crsCode(geo.crsOfMeta(ds))].find((c) => c && c !== 3857 && c !== 4326 && c !== 4258 && geo.fromWgs84(18, 60, c));
      if (own) return own;
      const [lon, lat] = hd ? hd.toLonLat(hd.map.getView().getCenter()) : [18, 60];
      if (lon >= SWEDEN[0] && lon <= SWEDEN[2] && lat >= SWEDEN[1] && lat <= SWEDEN[3]) return 3006;
      return Math.max(25832, Math.min(25835, 25800 + Math.floor((lon + 180) / 6) + 1));
    }
    /** The ground size in metres of a pixel of the pictures in the map: a raster's coarsest file, else the picture read under the map; null without any. @param {any} hd @param {any} ds @returns {number|null} */
    function pixelOf(hd, ds) {
      const files = ds && ds.raster && Array.isArray(ds.raster.files) ? ds.raster.files.map((f) => Number(f.resolution)).filter((x) => x > 0) : [];
      if (files.length) return Math.max(...files);
      const read = hd && hd.info && hd.info.basemapImage ? Number(hd.info.basemapImage.resolution) : 0;
      return read > 0 ? read : null;
    }
    /**
     * @param {any} ctx @param {{handle: () => any, dataset: () => any, sources?: () => any[], before?: () => void, changed?: () => void}} api
     * @returns {any} ui/bearbeta/plan-measure's tool with `ground` (ui/bearbeta/map-ground) and `sections()` for the inspector
     */
    function create(ctx, api) {
      const tool = planMeasure.create(ctx, { map: true, handle: api.handle, grid: () => gridOf(api.handle(), api.dataset()), snapSources: api.sources, before: api.before, name: () => String((api.dataset() || {}).name || ''), origin: () => [(api.dataset() || {}).id].filter(Boolean), changed: api.changed, measured: () => later(), pixel: () => pixelOf(api.handle(), api.dataset()) });
      const ground = D.require('ui/bearbeta/map-ground').create(ctx, { handle: api.handle, measured: () => tool.kept(), name: () => String((api.dataset() || {}).name || ''), origin: () => (api.dataset() || {}).id || '' });
      const earthworks = D.require('ui/bearbeta/map-earthworks').create(ctx, { dataset: api.dataset, measured: () => tool.kept() });
      // A shape drawn is in its layer only once the drawing's own event is over, so the ground follows a moment after.
      let timer = 0;
      const later = () => { clearTimeout(timer); timer = window.setTimeout(ground.refresh, 0); };
      const { mapDrawn, destroy } = tool;
      return Object.assign(tool, {
        ground, earthworks,
        mapDrawn() { mapDrawn(); ground.mapDrawn(); },
        destroy() { clearTimeout(timer); ground.destroy(); earthworks.destroy(); destroy(); },
        sections: () => [{ id: 'measure', title: t('measure.title'), tip: t('measure.start.map'), content: tool.block() }, ground.section(), earthworks.section()],
      });
    }
    return { create, gridOf, pixelOf };
  });
})();
