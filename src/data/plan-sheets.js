// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The scanned map sheets that come with a plan in an XPlanArchiv, drawn on the map (P-2758): a sheet that says where it lies, a
 * GeoTIFF or a picture with a world file, becomes a raster dataset beside the plan (as a sheet placed by hand does, data/plan-scan),
 * and io/importers/xplan-archive shows it over the plan's map from the start.
 *
 * Where a sheet lies is never guessed: without a place of its own it is not drawn and that is told, and one that does not meet the plan
 * is not drawn either, since its system is then another than the plan's. A world file and a TIFF without a named system are read in
 * the plan's own system, which is what the standard's plans mean by them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-sheets', ['data/geo'], (geo) => {
    /** Sheets drawn from one archive, and the pixels of the largest picture that is unpacked. */
    const LIMITS = { sheets: 12, pixels: 200e6 };
    const TIFF = /\.tiff?$/i; const PICTURE = /\.(png|jpe?g)$/i;
    /** The endings of world files. */
    const WORLD = /\.(tfw|tifw|tiffw|pgw|pngw|jgw|jpgw|jpegw|wld)$/i;
    const drawable = (/** @type {string} */ name) => TIFF.test(name) || PICTURE.test(name);
    const fail = (/** @type {string} */ why) => Object.assign(new Error(why), { why });

    /**
     * A world file as the transformation from a sheet's pixels to the map (data/plan-scan `forward`: the corner of the first pixel is
     * 0, 0), or null when the text is none. The file places the first pixel's centre. @param {string} text @returns {number[]|null}
     */
    function world(text) {
      const v = String(text || '').trim().split(/\s+/).map((x) => Number(x.replace(',', '.')));
      if (v.length !== 6 || !v.every(Number.isFinite)) return null;
      const [a, d, b, e, c, f] = v;
      // On a sheet north is up and v goes down: a picture seen in a mirror is no sheet.
      return a * e - b * d < 0 ? [a, b, c - (a + b) / 2, d, e, f - (d + e) / 2] : null;
    }
    /** The names a sheet's world file may have, the likeliest first. @param {string} name */
    function worldNames(name) {
      const m = /^(.*)\.([^./]+)$/.exec(name); if (!m) return [];
      const [, stem, end] = m;
      return [stem + '.' + end[0] + end[end.length - 1] + 'w', stem + '.' + end + 'w', name + 'w', stem + '.wld'];
    }

    /** A picture's width and height as its head says, or null. @param {Uint8Array} b */
    function sizeOf(b) {
      const at = (/** @type {number} */ i) => (b[i] << 8) | b[i + 1];
      if (b[0] === 0x89 && b[1] === 0x50 && b.length > 24) return [at(16) * 65536 + at(18), at(20) * 65536 + at(22)];
      if (b[0] !== 0xff || b[1] !== 0xd8) return null;
      for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
        const mark = b[i + 1];
        if (mark === 0xff) { i++; continue; }
        if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [at(i + 7), at(i + 5)];
        i += 2 + at(i + 2);
      }
      return null;
    }
    /** The corners [[west, south], [east, north]] in degrees of the places the rows have, or null. @param {any[]} rows */
    function boxOf(rows) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (/** @type {any} */ c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else for (const x of c) walk(x); };
      for (const r of rows || []) { let g = r.geometri; if (typeof g === 'string') { try { g = JSON.parse(g); } catch (_e) { g = null; } } if (g) walk(g.coordinates); }
      return box.every(Number.isFinite) ? box : null;
    }
    /** @param {any} bounds [[north, west], [south, east]] @param {number[]|null} box */
    const meets = (bounds, box) => !!bounds && !!box && bounds[1][0] <= box[3] && bounds[0][0] >= box[1] && bounds[0][1] <= box[2] && bounds[1][1] >= box[0];

    /**
     * One sheet as a raster dataset. Throws with `why`: 'noplace', 'elsewhere', 'large', 'rotated', 'compression' or 'unread'.
     * @param {{name: string, type: string, bytes: Uint8Array, world?: string}} sheet @param {{crs: number, box: number[]|null, title: string, credit: string}} o @returns {Promise<any>} the dataset
     */
    async function draw(sheet, o) {
      const raster = D.require('data/raster');
      const m = sheet.world ? world(sheet.world) : null;
      const source = { kind: 'plan-sheet', table: o.credit, beside: true };
      if (TIFF.test(sheet.name)) {
        const file = new File([/** @type {any} */ (sheet.bytes)], sheet.name.split('/').pop() || sheet.name, { type: 'image/tiff' });
        const place = m && !m[1] && !m[3] ? { origin: [m[2], m[5]], res: [m[0], -m[4]] } : null;
        const how = { place, crs: o.crs };
        try {
          const { bbox, crs } = await raster.check(file, how);
          if (!meets(raster.footprint(bbox, crs.crs).bounds, o.box)) throw fail('elsewhere');
          return await raster.importFiles([file], Object.assign({ source, attribution: o.credit }, how), o.title);
        } catch (err) {
          const e = /** @type {any} */ (err); if (e && e.why) throw e;
          throw Object.assign(fail(e && e.code === 'nogeo' ? 'noplace' : e && (e.code === 'rotated' || e.code === 'compression') ? e.code : e && e.code === 'overviews' ? 'large' : 'unread'), { cause: err });
        }
      }
      if (!m) throw fail('noplace');
      const size = sizeOf(sheet.bytes); if (!size || !(size[0] > 0 && size[1] > 0)) throw fail('unread');
      if (size[0] * size[1] > LIMITS.pixels) throw fail('large');
      const [w, h] = size;
      const corners = geo.toWgs84({ type: 'MultiPoint', coordinates: [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => [m[0] * u + m[1] * v + m[2], m[3] * u + m[4] * v + m[5]]) }, 'EPSG:' + o.crs);
      if (!corners) throw fail('noplace');
      const lon = corners.coordinates.map((/** @type {number[]} */ c) => c[0]); const lat = corners.coordinates.map((/** @type {number[]} */ c) => c[1]);
      if (!meets([[Math.max(...lat), Math.min(...lon)], [Math.min(...lat), Math.max(...lon)]], o.box)) throw fail('elsewhere');
      await D.ensure(['bearbeta']);
      const scan = D.require('data/plan-scan');
      const k = Math.min(1, scan.SIDE / Math.max(w, h)); const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
      try {
        const blob = new Blob([/** @type {any} */ (sheet.bytes)], { type: sheet.type });
        const image = await createImageBitmap(blob, k < 1 ? { resizeWidth: canvas.width, resizeHeight: canvas.height, resizeQuality: 'high' } : undefined);
        /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(image, 0, 0, canvas.width, canvas.height); image.close();
        const kx = w / canvas.width; const ky = h / canvas.height;
        const made = await scan.place(canvas, { m: [m[0] * kx, m[1] * ky, m[2], m[3] * kx, m[4] * ky, m[5]], pixel: Math.sqrt(Math.abs(m[0] * m[4] - m[1] * m[3]) * kx * ky) }, o.crs);
        return await raster.fromView(made, { preset: null, name: o.title, fileName: (sheet.name.split('/').pop() || 'plan').replace(/\.[^.]+$/, '') + (/webp/.test(made.blob.type) ? '.webp' : '.png'), attribution: o.credit, source });
      } catch (err) { throw Object.assign(fail('unread'), { cause: err }); } finally { canvas.width = 0; }
    }

    /**
     * The sheets of an archive drawn: the raster datasets made, and the names of those that were not with why.
     * @param {Array<{name: string, type: string, bytes: Uint8Array, world?: string}>} sheets @param {{crs: any, rows: any[], plan: string, progress?: Function}} o crs: the plan's system
     * @returns {Promise<{made: Array<{fil: string, id: string}>, left: Array<{fil: string, why: string}>}>}
     */
    async function drawAll(sheets, o) {
      const made = []; const left = [];
      if (!sheets.length) return { made, left };
      const crs = geo.crsCode(o.crs); const box = boxOf(o.rows);
      await D.ensure(['raster']);
      for (const [i, sheet] of sheets.entries()) {
        const fil = sheet.name;
        if (i >= LIMITS.sheets) { left.push({ fil, why: 'sheet.many' }); continue; }
        if (!crs || !geo.knownCrs(crs)) { left.push({ fil, why: 'sheet.noplace' }); continue; }
        if (o.progress) o.progress({ step: 'read', file: fil });
        try {
          const ds = await draw(sheet, { crs, box, title: D.t('plan.sheet.name', { plan: o.plan, file: fil.split('/').pop() || fil }), credit: o.plan });
          made.push({ fil, id: ds.id });
        } catch (err) { D.log('plan-sheets', fil, err); left.push({ fil, why: 'sheet.' + (/** @type {any} */ (err).why || 'unread') }); }
      }
      return { made, left };
    }

    return { LIMITS, WORLD, drawable, world, worldNames, sizeOf, boxOf, meets, draw, drawAll };
  });
})();
