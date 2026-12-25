// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tiles that the plans' patterns and hatches repeat (viz/plan-symbols, viz/op-symbols): one small canvas for each, shared by every
 * map, list and picture, since a browser has only so much memory for canvases.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pattern-tiles', [], () => {
    /** @type {Map<string, HTMLCanvasElement>} */
    const tiles = new Map();
    /**
     * A tile as a fill for a context. Safari refuses a canvas whose memory it has taken back or could not give (InvalidStateError): the
     * tile is then made once more, and after that the area is filled with the plain colour, so that the map goes on drawing. The source
     * is carried by a plan's website too (plan-symbols standalone): it knows nothing but `tiles`.
     * @param {any} ctx @param {string} key @param {number} size device pixels @param {(c: any) => void} draw @param {string} plain a colour
     * @returns {CanvasPattern|string}
     */
    function tileFill(ctx, key, size, draw, plain) {
      for (let turn = 0; turn < 2; turn++) {
        let tile = tiles.get(key);
        if (!tile) {
          tile = document.createElement('canvas'); tile.width = size; tile.height = size;
          const pen = tile.getContext('2d'); if (!pen) return plain;
          draw(pen); tiles.set(key, tile);
        }
        try { const made = ctx.createPattern(tile, 'repeat'); if (made) return made; } catch (_err) { /* the canvas is lost */ }
        tiles.delete(key); tile.width = 0;
      }
      return plain;
    }
    /** A colour (#rrggbb) let through, for the plain fill. @param {string} colour @param {number} alpha */
    function thin(colour, alpha) { const m = /^#([0-9a-f]{6})$/i.exec(String(colour || '')); if (!m) return colour; const n = parseInt(m[1], 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`; }
    return { tileFill, thin, tiles };
  });
})();
