// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The picture of an overview map on a model's sheet (P-496, viz/sheet-cells): the background map the person last had for the model, else
 * the street map, warped to the grid the model is placed in and toned down in grey as a plan sheet's background is. Made only when
 * the person presses the button, after the consent for background maps, and then kept with the drawing, so that a sheet that is drawn,
 * printed or exported later fetches nothing. Its source and licence stand under the map.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/overview-map', ['viz/sheet-cells', 'viz/model-sheets', 'data/geo'], (cells, sheets, geo) => {
    /** The views whose background map is taken, the first that the person has chosen one in. */
    const VIEWS = ['site', 'map', 'plan'];
    /** Pixels per inch on the paper: street names are read at some 150. */
    const DPI = 150;
    /**
     * @param {any} ds the model dataset @param {number} scale @param {{tileFactory?: Function, groundLayers?: Function}} [stubs] for tests, as
     *   viz/plan-3d groundPicture takes them: what is told of the map's layer instead of fetching it, and what is drawn in its place
     * @returns {Promise<{href: string, crs: string, at: number[], scale: number, about: string}|null>} null when no map was given;
     *   throws for a model that has no place on the map
     */
    async function make(ds, scale, stubs) {
      const place = await sheets.placeOf(ds);
      if (!place) throw new Error(D.t('drawing.also.map.noplace'));
      const view = { grid: /** @type {number} */ (geo.crsCode(place.crs)), cx: place.at[0], cy: place.at[1], scale, frame: { x: 0, y: 0, w: cells.MAP.w, h: cells.MAP.h } };
      return D.ensure(['bearbeta', 'export'], async () => {
        const memory = D.require('ui/viz/basemap-memory'); let kept = null;
        for (const v of VIEWS) { const got = await memory.recall(v, ds.id).catch(() => null); if (!kept && got && got.basemap && got.basemap !== 'none') kept = got; }
        const map = await D.require('io/export-kinds').basemapPicture(ds.id, view, memory, Object.assign({}, kept || { basemap: 'osm' }, stubs ? { stubs } : {}));
        if (!map) return null;
        const maker = D.require('viz/plan-backdrop');
        const got = await maker.make(view, map.files, { dpi: DPI });
        return got ? { href: got.href, crs: place.crs, at: place.at, scale, about: maker.aboutOf([map]).join(', ').slice(0, 200) } : null;
      });
    }
    return { VIEWS, make };
  });
})();
