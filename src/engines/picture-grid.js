// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the two picture workers share, the orthophotos' (api/orthophoto-cog) and the rasters' (engines/raster): the level of a
 * pyramid to read, and the warp of a mosaic into the map's grid. Both functions are standalone, since the workers get their source
 * (`source`) before their own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The level to read for a pixel size: the coarsest whose pixels are at most √2 times the size asked for (the nearest on a scale
   * of halvings), and the full image when even that is too coarse.
   * @param {Array<{res: number}>} levels finest first @param {number} target
   */
  function chooseLevel(levels, target) {
    let pickIndex = 0;
    levels.forEach((l, i) => { if (l.res <= target * Math.SQRT2) pickIndex = i; });
    return pickIndex;
  }

  /**
   * The mosaic warped into the output grid: each output pixel's place in the mosaic, interpolated between the page's exactly
   * computed control points `step` pixels apart; `empty` counts the pixels without a picture.
   * @param {Uint8ClampedArray} mosaic RGBA @param {number} Wm @param {number} Hm
   * @param {{W: number, H: number, step: number, nx: number, ny: number, U: Float64Array, V: Float64Array}} spec
   */
  function warp(mosaic, Wm, Hm, spec) {
    const { W, H, step, nx, ny, U, V } = spec;
    const out = new Uint8ClampedArray(W * H * 4);
    const px = (a) => Math.min(a * step, W); const py = (b) => Math.min(b * step, H);
    let empty = 0;
    for (let j = 0; j < H; j++) {
      const yc = j + 0.5; const b = Math.min(ny - 2, Math.floor(yc / step)); const fy = (yc - py(b)) / (py(b + 1) - py(b));
      for (let i = 0; i < W; i++) {
        const xc = i + 0.5; const a = Math.min(nx - 2, Math.floor(xc / step)); const fx = (xc - px(a)) / (px(a + 1) - px(a));
        const k = b * nx + a;
        const u = (U[k] * (1 - fx) + U[k + 1] * fx) * (1 - fy) + (U[k + nx] * (1 - fx) + U[k + nx + 1] * fx) * fy;
        const v = (V[k] * (1 - fx) + V[k + 1] * fx) * (1 - fy) + (V[k + nx] * (1 - fx) + V[k + nx + 1] * fx) * fy;
        const sx = Math.floor(u); const sy = Math.floor(v);
        if (sx < 0 || sy < 0 || sx >= Wm || sy >= Hm) { empty++; continue; }
        const s = (sy * Wm + sx) * 4; const d = (j * W + i) * 4;
        out[d] = mosaic[s]; out[d + 1] = mosaic[s + 1]; out[d + 2] = mosaic[s + 2]; out[d + 3] = mosaic[s + 3];
        if (!mosaic[s + 3]) empty++;
      }
    }
    return { pixels: out, empty };
  }

  D.define('engines/picture-grid', [], () => ({ chooseLevel, warp, source: chooseLevel.toString() + '\n' + warp.toString() + '\n' }));
})();
