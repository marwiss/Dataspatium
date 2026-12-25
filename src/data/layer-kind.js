// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which datasets are map layers whose features can be drawn (P-1506), told from the dataset's record alone, so that the lists and the
 * modes can ask without opening it: a layer made in the app (Nytt kartlager), and a table read from a map file (GeoJSON, KML, GPX,
 * Shapefile, FlatGeobuf, GML, MapInfo, OpenStreetMap). What the table holds is read by data/layer-new when it is opened to draw in.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/layer-kind', [], () => {
    /** The formats of the map files' importers whose rows are features, one a row, with GeoJSON in the column `geometry`. */
    const FORMATS = ['geo', 'shapefile', 'fgb', 'gml', 'mif', 'mapinfotab', 'osm', 'osmpbf', 'osmbz2'];
    /** Whether it is a layer made in the app. @param {any} ds */
    const isOwn = (ds) => !!(ds && ds.source && ds.source.kind === 'new' && ds.source.format === 'kartlager');
    /** Whether it is a table read from a map file, or pasted as one. A JSON file is one when its importer said so, or its name does. @param {any} ds */
    function isImported(ds) {
      const from = ds && (!ds.kind || ds.kind === 'table') ? ds.source : null;
      if (!from || !/^(file|paste)$/.test(from.kind)) return false;
      return FORMATS.includes(from.format) || (from.format === 'json' && (!!(ds.importOptions && ds.importOptions.features) || /\.geojson$/i.test(String(from.fileName || ''))));
    }
    /** @param {any} ds */
    const isLayer = (ds) => isOwn(ds) || isImported(ds);
    return { FORMATS, isOwn, isImported, isLayer };
  });
})();
