// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the tools of Analysera's tab Geo answer, as tables: the panel (ui/analysis/geo-panel) shows them and run_analysis
 * (data/analysis-runs) gives them, so that both have the same rows, as analysis/tool-tables does for the other tabs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/geo-tables', ['ui/i18n', 'analysis/geo', 'analysis/terrain'], (i18n, geo, terrain) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);

    /**
     * A tool of the tab Geo. @param {string} id @param {string} tool
     * @param {any} s the form: other (a dataset's id or `boundary:<id>`), mode, valueColumn, countName, radius, op, column, tolerance, cell, interval
     * @param {{onProgress?: (done: number, total: number) => void}} [o] @returns {Promise<any>} {columns, rows, note, truncated, sourceColumns, failed?, matched?, grid?}
     */
    async function geoTable(id, tool, s, o = {}) {
      const { onProgress } = o; await geo.ensure(); const src = await geo.featuresOfDataset(id); const n = (/** @type {number} */ v) => i18n.formatNumber(v);
      const other = () => (s.other.startsWith('boundary:') ? geo.featuresOfBoundary(s.other.slice('boundary:'.length)) : geo.featuresOfDataset(s.other)); let out;
      if (tool === 'measure') out = await geo.measure(src, { onProgress });
      else if (tool === 'points') out = await geo.pointsInPolygons(src, await other(), { density: true, mode: s.mode, valueColumn: s.valueColumn || null, countName: s.countName, onProgress });
      else if (tool === 'nearest') out = await geo.nearest(src, await other(), { onProgress });
      else if (tool === 'buffer') out = await geo.buffer(src, s.radius, { onProgress });
      else if (tool === 'overlay') out = await geo.overlay(src, await other(), { op: s.op, onProgress });
      else if (tool === 'dissolve') out = await geo.dissolve(src, s.column || null, { onProgress });
      else if (tool === 'terrain') out = await terrainOf(src, s);
      else out = await geo.simplify(src, s.tolerance, { onProgress });
      return Object.assign(out, { sourceColumns: src.columns, truncated: src.truncated, note: out.note || (tool === 'overlay' && !out.rows.length && !out.failed ? t('geo.overlay.none') + ' ' : '') + t('geo.result.note', { rows: n(out.rows.length), features: n(src.features.length) }) + (out.matched !== undefined ? ' · ' + t('geo.points.matched', { n: n(out.matched) }) : '') + (src.truncated ? ' · ' + t('map.truncated', { n: n(geo.MAX_ROWS) }) : '') });
    }
    /**
     * Höjdmodell och höjdkurvor: the terrain model over the dataset's extent (on the person's press, with the key and the consent of
     * Höjd ur markhöjdmodellen), its contours as rows for a map layer, and its picture kept for a raster.
     */
    async function terrainOf(src, o) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (c) => { if (Array.isArray(c) && typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else if (Array.isArray(c)) c.forEach(walk); };
      for (const f of src.features) if (f.geometry) walk(f.geometry.coordinates);
      if (!Number.isFinite(box[0])) throw new Error(t('geo.err.nogeometry', { name: src.meta.name }));
      // A margin of a tenth, at least 50 m, so that a point or a line has ground around it.
      const padX = Math.max((box[2] - box[0]) * 0.1, 0.001); const padY = Math.max((box[3] - box[1]) * 0.1, 0.0005);
      const area = [box[0] - padX, box[1] - padY, box[2] + padX, box[3] + padY];
      const heights = await D.ensure(['api'], () => D.require('api/heights'));
      const grid = await heights.grid(area, { cell: o.cell });
      const r = terrain.range(grid.z);
      if (!r) throw new Error(t('geo.terrain.none'));
      const step = Number(String(o.interval).replace(',', '.')) > 0 ? Number(String(o.interval).replace(',', '.')) : terrain.interval(r.min, r.max);
      const rows = terrain.features(grid, terrain.contours(grid, step)).map((f) => [f.hojd, JSON.stringify(f.geometry)]);
      return { columns: [{ name: 'hojd', type: 'number', label: t('geo.terrain.height') }, { name: 'geometry', type: 'text', label: 'geometry' }], rows, grid, step, range: r,
        note: t('geo.terrain.note', { n: i18n.formatNumber(rows.length), step: i18n.formatNumber(step), min: i18n.formatNumber(Math.round(r.min * 10) / 10), max: i18n.formatNumber(Math.round(r.max * 10) / 10), cell: i18n.formatNumber(grid.cell) }) };
    }

    return { geoTable };
  });
})();
