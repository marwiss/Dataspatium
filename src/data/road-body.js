// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A road's body across its line (P-82): its layers from the surface down, each a polygon that the core sweeps along the alignment
 * (create_element's shape.alignment). The surface falls from its middle to both sides, or all to one, every layer falls as it does,
 * and the body widens downwards with its sides. Pure: metres, x to the left of the line and y up from its height.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-body', [], () => {
    /** The layers from the top, each with the thickness it begins with. */
    const LAYERS = { wearing: 0.05, base: 0.15, subbase: 0.4 };
    /** The look in 3D of each layer's material and its category (IfcMaterial.Category), for a material the model does not have. */
    const MATERIALS = { wearing: { colour: '#3F3F44', category: null }, base: { colour: '#8C8881', category: 'stone' }, subbase: { colour: '#A3988A', category: 'stone' } };
    /** How the surface falls across the line. */
    const FALLS = ['both', 'left', 'right', 'none'];
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;

    /**
     * @param {{width: number, layers: Record<string, number>, fall: number, way: string, side: number, out?: number}} o width: the surface's, over the line's
     *   middle; layers: thicknesses, 0 for none; fall: metres a metre, on the way of FALLS; side: how far out the sides go per metre down; out: the right side's own
     * @returns {Array<{layer: string, outline: number[][], area: number}>} from the top; area in square metres, which is cubic metres a metre of road.
     *   Empty when a side as flat as the surface's own fall would never reach the layer under it.
     */
    function layersOf(o) {
      const w = o.width / 2; const slope = o.way === 'none' ? 0 : Math.max(0, o.fall || 0);
      // The fall outwards on each side: against it where the surface rises to that side.
      return bodyOf({ left: { w, fall: o.way === 'right' ? -slope : slope }, right: { w, fall: o.way === 'left' ? -slope : slope, side: o.out === undefined ? o.side : o.out }, crown: o.way === 'both' && slope > 0, side: o.side, layers: o.layers });
    }
    /** The area an outline encloses. @param {number[][]} outline */
    const areaOf = (outline) => Math.abs(outline.reduce((sum, p, i) => { const q = outline[(i + 1) % outline.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    /**
     * The layers of one section, each side with its own width from the line and its own fall outwards, and its own slope of the layers' sides when it says one. @param {{left: {w: number, fall: number, side?: number}, right: {w: number, fall: number, side?: number}, crown: boolean, side: number, layers: Record<string, number>}} o
     *   crown: a corner on the line in every boundary @returns {Array<{layer: string, outline: number[][], area: number}>} as layersOf
     */
    function bodyOf(o) {
      const sideOf = (/** @type {any} */ x) => Math.max(0, (x.side === undefined ? o.side : x.side) || 0);
      if (!(o.left.w > 0) || !(o.right.w > 0) || o.left.fall * sideOf(o.left) >= 1 || o.right.fall * sideOf(o.right) >= 1) return [];
      /** Where a layer's boundary, so far under the surface, meets the side. @param {number} depth @param {{w: number, fall: number, side?: number}} x */
      const edge = (depth, x) => { const side = sideOf(x); const down = depth / (1 - x.fall * side); return [x.w + side * down, -x.fall * x.w - down]; };
      const line = (depth) => { const a = edge(depth, o.left); const b = edge(depth, o.right); return [[a[0], a[1]]].concat(o.crown ? [[0, -depth]] : [], [[-b[0], b[1]]]); };
      const out = []; let depth = 0;
      for (const layer of Object.keys(LAYERS)) {
        const thick = Number(o.layers[layer]) || 0;
        if (!(thick > 0)) continue;
        const outline = line(depth + thick).reverse().concat(line(depth)).map((p) => p.map(tidy));
        out.push({ layer, outline, area: areaOf(outline) }); depth += thick;
      }
      return out;
    }
    return { layersOf, bodyOf, areaOf, LAYERS, MATERIALS, FALLS };
  });
})();
