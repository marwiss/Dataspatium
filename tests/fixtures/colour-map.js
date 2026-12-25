// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up older comprehensive plan's map, painted by the tests pixel by pixel: a forest with a lake in it, housing beside it, work places
 * below with a small housing area in the middle, a road, letters and contours drawn over the colours, a railway in the housing's own
 * colour, and a legend with four boxes under the map. `BOXES` are the answers, in the picture's pixels.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/colour-map', [], () => {
    const WIDTH = 900; const HEIGHT = 640;
    const COLOURS = Object.freeze({ forest: [176, 224, 170], housing: [250, 210, 110], work: [190, 190, 250], water: [185, 225, 252] });
    /** [west, north, east, south] of each area. */
    const BOXES = Object.freeze({ forest: [40, 40, 440, 300], lake: [150, 120, 250, 200], housing: [440, 40, 760, 300], work: [40, 300, 760, 440], island: [300, 340, 380, 400] });
    /** With `pixels(true)`: slanted lines over a part of the work places, and on the bare paper beside the map, with a box of their own in the legend. */
    const HATCHED = Object.freeze({ over: [500, 306, 700, 434], bare: [780, 60, 880, 300] }); const HATCH = Object.freeze({ at: [480, 532], colour: [170, 40, 50], gap: 7 });
    /** The middle of each colour's box in the legend. */
    const LEGEND = Object.freeze({ forest: [80, 532], housing: [180, 532], work: [280, 532], water: [380, 532] });
    /** The map's corners as a raster has them: eight Web Mercator metres to a pixel, near Örebro. */
    const R = 6378137; const BOUNDS = (() => {
      const y = (lat) => R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); const n = 59.3; const w = 15.1;
      return [[n, w], [(Math.atan(Math.exp((y(n) - HEIGHT * 8) / R)) * 2 - Math.PI / 2) * 180 / Math.PI, w + WIDTH * 8 / R * 180 / Math.PI]];
    })();
    /** @param {boolean} [hatched] @returns {Uint8ClampedArray} the picture, RGBA */
    function pixels(hatched) {
      const px = new Uint8ClampedArray(WIDTH * HEIGHT * 4); let seed = 7;
      const box = ([w, n, e, s], c, grain = 0) => { for (let y = n; y < s; y++) for (let x = w; x < e; x++) { seed = (seed * 16807) % 2147483647; const g = grain ? seed % (2 * grain + 1) - grain : 0; const p = (y * WIDTH + x) * 4; px[p] = c[0] + g; px[p + 1] = c[1] + g; px[p + 2] = c[2] + g; px[p + 3] = 255; } };
      box([0, 0, WIDTH, HEIGHT], [250, 250, 246]);
      box(BOXES.forest, COLOURS.forest, 4); box(BOXES.lake, COLOURS.water, 4); box(BOXES.housing, COLOURS.housing, 4); box(BOXES.work, COLOURS.work, 4); box(BOXES.island, COLOURS.housing, 4);
      box([60, 262, 430, 265], COLOURS.housing);
      const ink = [40, 40, 40]; box([40, 80, 760, 84], ink); for (let i = 0; i < 9; i++) { box([500 + i * 22, 200, 503 + i * 22, 218], ink); box([500 + i * 22, 208, 514 + i * 22, 211], ink); }
      for (let x = 60; x < 700; x++) { const y = 380 + Math.round(20 * Math.sin(x / 40)); box([x, y, x + 1, y + 2], [150, 110, 70]); }
      for (const k of Object.keys(LEGEND)) { const [x, y] = LEGEND[k]; box([x - 21, y - 14, x + 21, y + 14], ink); box([x - 20, y - 13, x + 20, y + 13], COLOURS[k], 3); box([x + 26, y - 6, x + 60, y - 3], ink); }
      if (hatched) {
        const lines = ([w, n, e, s]) => { for (let y = n; y < s; y++) for (let x = w; x < e; x++) if ((((x + y) / Math.SQRT2) % HATCH.gap) < 1.6) box([x, y, x + 1, y + 1], HATCH.colour); }; const [x, y] = HATCH.at;
        box([x - 21, y - 14, x + 21, y + 14], ink); box([x - 20, y - 13, x + 20, y + 13], [250, 250, 246]); lines([x - 20, y - 13, x + 20, y + 13]); lines(HATCHED.over); lines(HATCHED.bare);
      }
      return px;
    }
    /** The map as a PNG. @returns {Promise<Blob>} */
    function picture(/** @type {boolean} */ hatched) {
      const c = document.createElement('canvas'); c.width = WIDTH; c.height = HEIGHT; /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).putImageData(new ImageData(/** @type {any} */ (pixels(hatched)), WIDTH, HEIGHT), 0, 0);
      return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));
    }
    /** The map as a raster dataset of the workspace. @param {string} name @param {boolean} [hatched] @returns {Promise<any>} */
    async function raster(name, hatched = false) {
      const r = await D.ensure(['raster'], () => D.require('data/raster'));
      return r.fromView({ blob: await picture(hatched), grid: 3857, bounds: BOUNDS, width: WIDTH, height: HEIGHT, resolution: 4 }, { preset: null, name, fileName: 'op-karta.png', attribution: 'Prov', source: { kind: 'plan-scan', table: '', beside: true } });
    }
    return { WIDTH, HEIGHT, COLOURS, BOXES, HATCHED, HATCH, LEGEND, BOUNDS, pixels, picture, raster };
  });
})();
