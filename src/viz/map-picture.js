// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A dataset's map drawn off screen as a picture with a place (render_map, P-2861): a detailed plan in its symbols (viz/plan-sheet), a
 * comprehensive plan, a layer or a table with places (viz/leaflet), a raster's pictures, and a DXF drawing (its own drawing, ritning.svg).
 * It is drawn in the metres of a coordinate system with north up, so that a pixel's place follows from the picture's bounds alone; a DXF is
 * drawn in its own units. A raster may lie under the rest, which is then printed on it as ink on paper, so that nothing covers it.
 * Nothing is fetched: a background map from a service is not in the picture.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/map-picture', ['data/geo', 'data/datasets', 'data/dataset-files', 'data/kinds', 'viz/leaflet', 'viz/export', 'viz/theme'], (geo, datasets, dsFiles, kinds, leaflet, vizExport, theme) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** The picture's long side, and how far from square it may be, in pixels. */
    const LONG = 1400; const THIN = 0.4;
    /** A raster's picture is laid in this many pieces a side when it is wider than so many metres, as the two systems' axes differ. */
    const PIECES = 12; const WIDE = 20000;

    /** The projected system places are drawn in: the dataset's own, else SWEREF 99 TM in Sweden, else the UTM zone, else Web Mercator. @param {any} ds @param {number[]|null} at [lon, lat] */
    function gridOf(ds, at) {
      const own = geo.crsCode((ds.plan && ds.plan.crs) || geo.crsOfMeta(ds)); const metres = (/** @type {number} */ c) => { const p = c && geo.fromWgs84(at ? at[0] : 15, at ? at[1] : 60, c); return !!p && Math.abs(p[1]) > 1000; };
      if (own && own !== 3857 && metres(own)) return own;
      if (!at || (at[0] > 10 && at[0] < 25 && at[1] > 55 && at[1] < 69.5)) return 3006;
      const utm = 25800 + Math.floor((at[0] + 180) / 6) + 1; return metres(utm) ? utm : 3857;
    }
    /** Degrees [west, south, east, north] as an extent in a grid. @param {number[]} b @param {number} grid */
    const degreesTo = (b, grid) => D.require('viz/plan-sheet').viewExtent(b, grid);
    /** The extent asked for, in the grid; degrees are taken as they are read. @param {number[]|undefined} asked @param {number|null} grid null: the drawing's own units @returns {number[]|null} */
    function extentOf(asked, grid) {
      if (!asked) return null;
      if (!Array.isArray(asked) || asked.length !== 4 || !asked.every(Number.isFinite) || asked[2] <= asked[0] || asked[3] <= asked[1]) throw new Error(t('pictures.err.bounds'));
      return grid && asked.every((v, i) => Math.abs(v) <= (i % 2 ? 90 : 180)) ? degreesTo(asked, grid) : asked.slice();
    }
    /** An extent with its room around, and the pixels it is drawn in. @param {number[]} ext @param {number} room */
    function framed(ext, room) {
      const w = Math.max(ext[2] - ext[0], 1e-6) * room; const hgt = Math.max(ext[3] - ext[1], 1e-6) * room; const cx = (ext[0] + ext[2]) / 2; const cy = (ext[1] + ext[3]) / 2;
      const W = Math.max(w, hgt * THIN); const H = Math.max(hgt, w * THIN); const k = LONG / Math.max(W, H); const width = Math.round(W * k); const height = Math.round(H * k);
      return { width, height, ext: [cx - width / k / 2, cy - height / k / 2, cx + width / k / 2, cy + height / k / 2] };
    }
    const canvasOf = (/** @type {number} */ w, /** @type {number} */ h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); return { canvas: c, ctx: x }; };
    /** An SVG printed on a canvas. @param {any} on @param {string} svg @param {boolean} ink */
    async function print(on, svg, ink) {
      const bitmap = await createImageBitmap(await vizExport.svgToPng(svg, { scale: on.canvas.width / vizExport.svgSize(svg).width, background: '#ffffff' }));
      on.ctx.globalCompositeOperation = ink ? 'multiply' : 'source-over'; on.ctx.drawImage(bitmap, 0, 0, on.canvas.width, on.canvas.height); on.ctx.globalCompositeOperation = 'source-over'; bitmap.close();
    }

    /** The union of a raster's files that have a place, in degrees, or null. @param {any} ds */
    async function rasterFiles(ds) {
      const listed = await dsFiles.listed(ds.id).catch(() => null);
      return ((ds.raster && ds.raster.files) || []).filter((/** @type {any} */ f) => f && f.preview && Array.isArray(f.preview.bounds) && f.preview.bounds.length === 2 && (!listed || listed.has(String(f.name))));
    }
    const rasterDegrees = (/** @type {any[]} */ files) => (files.length ? [Math.min(...files.map((f) => f.preview.bounds[1][1] < f.preview.bounds[0][1] ? f.preview.bounds[1][1] : f.preview.bounds[0][1])), Math.min(...files.map((f) => Math.min(f.preview.bounds[0][0], f.preview.bounds[1][0]))),
      Math.max(...files.map((f) => Math.max(f.preview.bounds[0][1], f.preview.bounds[1][1]))), Math.max(...files.map((f) => Math.max(f.preview.bounds[0][0], f.preview.bounds[1][0])))] : null);
    /** A raster's pictures laid on the canvas. @param {any} on @param {any} ds @param {number} grid @param {(p: number[]) => number[]} px @returns {Promise<number>} how many were drawn */
    async function layRaster(on, ds, grid, px) {
      let n = 0;
      for (const f of await rasterFiles(ds)) {
        const got = await dsFiles.read(ds.id, f.name, 'preview').catch(() => null); if (!got) continue;
        const bitmap = await createImageBitmap(new Blob([/** @type {any} */ (got.bytes)], { type: got.type || 'image/png' })).catch(() => null); if (!bitmap) continue;
        const [[lat0, lon0], [lat1, lon1]] = f.preview.bounds; const a = geo.fromWgs84(Math.min(lon0, lon1), Math.max(lat0, lat1), 3857); const b = geo.fromWgs84(Math.max(lon0, lon1), Math.min(lat0, lat1), 3857);
        const pieces = b[0] - a[0] > WIDE || a[1] - b[1] > WIDE ? PIECES : 1; const sw = bitmap.width / pieces; const sh = bitmap.height / pieces;
        const at = (/** @type {number} */ i, /** @type {number} */ j) => { const m = geo.mercatorToWgs84(a[0] + (b[0] - a[0]) * i / pieces, a[1] + (b[1] - a[1]) * j / pieces); return px(geo.fromWgs84(m[0], m[1], grid) || [0, 0]); };
        for (let i = 0; i < pieces; i++) {
          for (let j = 0; j < pieces; j++) {
            const o = at(i, j); const u = at(i + 1, j); const v = at(i, j + 1);
            on.ctx.setTransform((u[0] - o[0]) / sw, (u[1] - o[1]) / sw, (v[0] - o[0]) / sh, (v[1] - o[1]) / sh, o[0], o[1]);
            on.ctx.drawImage(bitmap, i * sw, j * sh, sw, sh, 0, 0, sw, sh);
          }
        }
        on.ctx.setTransform(1, 0, 0, 1, 0, 0); bitmap.close(); n++;
      }
      return n;
    }

    /** A DXF drawing's own picture, all of it or a part, in the drawing's units. @param {any} ds @param {any} o */
    async function drawing(ds, o) {
      const got = await dsFiles.read(ds.id, 'ritning.svg', 'preview'); if (!got) throw new Error(t('model.err.nofile'));
      const text = new TextDecoder().decode(got.bytes); const head = /^[^>]*?viewBox="([-\d.e+ ]+)"/.exec(text); if (!head) throw new Error(t('model.err.nofile'));
      const [x, y, w, h] = head[1].split(' ').map(Number); const asked = extentOf(o.bounds, null); const f = framed(asked || [x, -y - h, x + w, -y], 1);
      const svg = text.replace(/viewBox="[^"]*"/, `width="${f.width}" height="${f.height}" viewBox="${f.ext[0]} ${-f.ext[3]} ${f.ext[2] - f.ext[0]} ${f.ext[3] - f.ext[1]}" color="#000000"`);
      const on = canvasOf(f.width, f.height); await print(on, svg, false);
      const facts = (ds.model && ds.model.place) || {};
      return { on, ext: f.ext, crs: null, unit: facts.units || (ds.model && ds.model.units) || null, photo: false, datasets: [ds], note: '' };
    }

    /**
     * @param {any} ds a plan, a layer, a table with places, a raster or a DXF drawing (its record)
     * @param {{bounds?: number[], background?: any, signal?: AbortSignal}} [o] `bounds` [least x, least y, greatest x, greatest y] in the system of the answer, or in degrees; `background` a raster under it (its record)
     * @returns {Promise<{blob: Blob, bounds: number[], crs: string|null, unit: string|null, width: number, height: number, photo: boolean, datasets: any[], note: string}>}
     */
    async function make(ds, o = {}) {
      const isRaster = (/** @type {any} */ x) => kinds.of(x).mapLayer === 'raster';
      if (o.background && !isRaster(o.background)) throw new Error(t('pictures.err.background', { name: o.background.name }));
      const done = async (/** @type {any} */ r) => {
        const blob = await new Promise((resolve, reject) => { r.on.canvas.toBlob((/** @type {Blob|null} */ b) => (b ? resolve(b) : reject(new Error(t('viz.err.png')))), 'image/png'); });
        return { blob, bounds: r.ext.map((/** @type {number} */ v) => Math.round(v * 1000) / 1000), crs: r.crs, unit: r.unit, width: r.on.canvas.width, height: r.on.canvas.height, photo: r.photo, datasets: r.datasets, note: r.note };
      };
      if (kinds.isDxf(ds)) { if (o.background) throw new Error(t('pictures.err.dxf.background')); return done(await drawing(ds, o)); }
      const columns = await datasets.columns(ds.id); const raster = isRaster(ds) ? ds : null; const under = [raster, o.background].filter(Boolean); const notes = /** @type {string[]} */ ([]);
      let plan = null; let prepared = /** @type {any} */ (null); let def = /** @type {any} */ (null); let grid = 0; let ext = /** @type {number[]|null} */ (null);
      if (!raster) {
        if (ds.kind !== 'plan' && !leaflet.mappable(columns)) throw new Error(t(ds.kind === 'model' ? 'pictures.err.model' : 'commands.err.map.places', { name: ds.name }));
        if (ds.kind === 'plan') { await D.ensure(['plan']); def = D.require('viz/plan-map').defOf(ds, columns); } else def = leaflet.defaultMap(columns, ds);
        if (leaflet.isPlan(def)) {
          plan = await D.require('viz/plan-chart').inputOf({ map: def }); const g = D.require('viz/plan-sheet').geometryOf(plan.input); grid = g.grid; if (g.areas.length || g.lines.length) ext = g.ext;
        } else {
          prepared = await leaflet.prepare({ map: def }); const b = prepared.bounds; grid = gridOf(ds, b ? [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2] : null); if (b) ext = degreesTo([b.minX, b.minY, b.maxX, b.maxY], grid);
          const cut = prepared.layers.find((/** @type {any} */ l) => l.truncated); if (cut) notes.push(t('pictures.note.cut', { n: D.require('ui/i18n').formatNumber(cut.features.length) }));
        }
      }
      const degrees = under.length ? rasterDegrees((await Promise.all(under.map(rasterFiles))).flat()) : null;
      if (!grid) grid = gridOf(ds, degrees ? [(degrees[0] + degrees[2]) / 2, (degrees[1] + degrees[3]) / 2] : null);
      if (raster && degrees) ext = degreesTo(degrees, grid);
      const asked = extentOf(o.bounds, grid); if (!asked && !ext) throw new Error(t('pictures.err.empty', { name: ds.name }));
      const f = framed(asked || /** @type {number[]} */ (ext), asked ? 1 : 1.08); const on = canvasOf(f.width, f.height); const k = f.width / (f.ext[2] - f.ext[0]);
      if (o.signal && o.signal.aborted) throw new Error(t('commands.err.cancelled'));
      let laid = 0; for (const r of under) laid += await layRaster(on, r, grid, (p) => [(p[0] - f.ext[0]) * k, (f.ext[3] - p[1]) * k]);
      if (under.length && !laid) notes.push(t('pictures.note.unplaced'));
      if (plan) await print(on, D.require('viz/plan-sheet').picture(plan.input, { width: f.width, height: f.height, extent: f.ext }).svg, laid > 0);
      else if (prepared) await print(on, await theme.onPaper(async () => leaflet.drawSvg(prepared, Object.assign({}, def, { view: null }), { width: f.width, height: f.height, to: (/** @type {number[]} */ c) => { const p = geo.fromWgs84(c[0], c[1], grid) || [0, 0]; return [(p[0] - f.ext[0]) * k, (f.ext[3] - p[1]) * k]; } })), laid > 0);
      return done({ on, ext: f.ext, crs: 'EPSG:' + grid, unit: 'm', photo: laid > 0, datasets: [ds].concat(o.background && laid ? [o.background] : []), note: notes.join(' ') });
    }
    return { make, LONG };
  });
})();
