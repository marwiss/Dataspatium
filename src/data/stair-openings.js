// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The opening a stair needs in the floor it goes up to (P-3018): the stairs of the storey below in the model, each with what it covers from
 * its first riser to its last with its landings, taken to the storey above and tried against the stair drawn in the plan there. The opening
 * follows the whole stair, so the clear height is right under every step; how much of it may be floored over is for a person to say. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/stair-openings', ['data/drawing-parts', 'data/page-storeys'], (parts, pages) => {
    /** The highest riser reckoned with (m), and the share of a storey a stair must climb to come up through its floor. */
    const RISER = 0.22; const SHARE = 0.6; const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    const middle = (r) => [0, 1].map((k) => (Math.min(...r.map((p) => p[k])) + Math.max(...r.map((p) => p[k]))) / 2);

    /** What some rings cover together, square to a direction: their outline when they leave a corner free, else the box round them. @param {number[][][]} rings @param {number} angle */
    function around(rings, angle) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)]; const own = rings.map((r) => r.map((p) => [c * p[0] + s * p[1], -s * p[0] + c * p[1]])); const back = (p) => [mm(c * p[0] - s * p[1]), mm(s * p[0] + c * p[1])]; const all = own.flat();
      const b = [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))]; const box = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
      const covered = own.reduce((n, r) => n + parts.areaOf(r), 0); if (covered > 0.8 * (b[2] - b[0]) * (b[3] - b[1])) return box.map(back);
      let outer = /** @type {number[][][]} */ ([]); try { outer = parts.areas(own.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]])).filter((x) => Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]) > 1e-4), 0.05).outer.map((x) => x.ring); } catch (_err) { /* the box then */ }
      return (outer.length === 1 && outer[0].length >= 4 ? outer[0] : box).map(back);
    }

    /**
     * The openings the stairs of one storey need in the floor above. @param {any} below data/ifc-step's storey @param {any} above the storey whose floor it is @param {any[]} [drawn] the stairs found in the plan above (data/drawing-parts)
     * @returns {Array<{ring: number[][], signs: string[], why: string[], sure: boolean, said: string}>} in the plane of the storey above
     */
    function needed(below, above, drawn = []) {
      const height = Number(above.elevation) - Number(below.elevation); if (!(height > 1)) return []; const way = pages.between(below, above); const [c, s] = [Math.cos(way.angle), Math.sin(way.angle)];
      const to = (p) => [c * p[0] - s * p[1] + way.at[0], s * p[0] + c * p[1] + way.at[1]]; const stairs = new Map();
      for (const x of below.stairs || []) { if (!/Stair/.test(x.type) || !(x.walk || []).length) continue; const id = x.whole || x.id; const one = stairs.get(id) || { n: 0, walk: x.walk }; one.n += (x.fronts || []).length + 1; stairs.set(id, one); }
      const out = [];
      for (const [id, x] of stairs) {
        const rings = (below.outlines || []).filter((y) => (y.whole || y.id) === id && y.rings && y.rings[0] && /Stair|Slab/.test(y.type)).map((y) => y.rings[0].slice(0, -1).map(to)); if (!rings.length || x.n * RISER < SHARE * height) continue;
        const [a, b] = [to(x.walk[0]), to(x.walk[x.walk.length - 1])]; const ring = around(rings, Math.atan2(b[1] - a[1], b[0] - a[0]));
        // The plan above shows the same stair: seen from there, or its own next flight in the same well.
        const seen = drawn.some((y) => (y.rings || (y.ring ? [y.ring] : [])).some((r) => parts.inside(ring, middle(r)) || parts.inside(r, middle(ring)))); out.push({ ring, signs: ['stairbelow'].concat(seen ? ['stairabove'] : []), why: ['stairwhole'].concat(seen ? [] : ['stairunseen']), sure: false, said: '' });
      }
      return out;
    }
    return { needed };
  });
})();
