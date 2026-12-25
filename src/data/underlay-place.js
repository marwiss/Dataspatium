// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DXF drawing under a storey where the two coordinate systems say it lies (P-655): the drawing's, confirmed at its import or named
 * by the file, and the model's map conversion. In the same system the drawing is only turned and moved; from another it is carried
 * over WGS 84 about its own middle, where it lies to the millimetre, with the small turn and scale between the two systems. Nothing
 * is fetched, and neither the drawing nor the IFC file is changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/underlay-place', ['data/datasets', 'data/geo', 'data/georef', 'data/underlays'], (datasets, geo, georef, underlays) => {
    /** A drawing farther than this from the model (metres) lies in the wrong system rather than there. */
    const FAR = 20000;
    /** Half the distance between the two points the placement is taken from (metres). */
    const REACH = 50;

    /** The system a drawing's coordinates are in, as EPSG:<code>, or ''. @param {any} ds the drawing's dataset */
    function crsOf(ds) {
      const facts = (ds && ds.model) || {};
      const code = geo.crsCode(facts.place ? facts.place.crs : facts.crs);
      return code ? 'EPSG:' + code : '';
    }

    /**
     * The placement of a drawing in a storey's plane.
     * @param {any} item the underlay with its units and axes @param {{bounds: number[]}} src data/underlays sourceOf
     * @param {string} crs the drawing's system
     * @param {{crs: string, eastings: number, northings: number, rotation: number}} at the model's map conversion
     * @param {(p: number[]) => number[]} toPlan a point of the model [x, y, z] in the storey's plane
     * @returns {{origin: number[], scale: number, rotation: number}|null} null when a system cannot be converted
     */
    function placement(item, src, crs, at, toPlan) {
      const same = geo.crsCode(crs) === geo.crsCode(at.crs);
      const map = (p) => {
        if (same) return p;
        const w = geo.toWgs84({ type: 'Point', coordinates: p }, crs);
        return w && w.coordinates ? geo.fromWgs84(w.coordinates[0], w.coordinates[1], /** @type {number} */ (geo.crsCode(at.crs))) : null;
      };
      const plan = (p) => { const q = map(p); return q && q.every(Number.isFinite) ? toPlan([...georef.fromMap(at, q[0], q[1]), 0]) : null; };
      // The drawing's own points in metres in its system, and back.
      const own = underlays.transformOf(Object.assign({}, item, { origin: [0, 0], scale: 1, rotation: 0 }));
      const b = src.bounds; const mid = own.to([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
      const ends = [[mid[0] - REACH, mid[1]], [mid[0] + REACH, mid[1]]];
      const to = ends.map(plan); const middle = plan(mid);
      if (!to[0] || !to[1] || !middle) return null;
      const got = underlays.twoPoint(own.from(ends[0]), own.from(ends[1]), to[0], to[1], item.units, item.swapped);
      if (!got) return null;
      const scale = same ? 1 : got.scale;
      // The origin from the middle, with the turn and the scale as they are kept: a map's coordinates are millions of metres.
      const there = underlays.transformOf(Object.assign({}, item, { origin: [0, 0], scale, rotation: got.rotation })).to([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
      return { origin: [0, 1].map((i) => Math.round((middle[i] - there[i]) * 1e4) / 1e4), scale, rotation: got.rotation };
    }

    /**
     * Where the systems put a drawing under a model's storey. `why` says why not: '' the drawing has no known system, 'map' the model
     * has no map conversion in a system the app knows, 'far' they lie `distance` metres apart.
     * @param {string} modelId @param {any} item @param {any} src data/underlays sourceOf @param {(p: number[]) => number[]} toPlan
     * @returns {Promise<{at: {origin: number[], scale: number, rotation: number}|null, why?: ''|'map'|'far', crs: string, distance?: number}>}
     */
    async function find(modelId, item, src, toPlan) {
      const crs = crsOf(await datasets.get(item.dataset));
      if (item.kind !== 'dxf' || !crs) return { at: null, why: '', crs };
      const meta = await datasets.get(modelId);
      const { north, project } = await D.ensure(['kontrollera'], () => D.require('data/model-plans').northFor(meta));
      if (!project || north.from !== 'map') return { at: null, why: 'map', crs };
      const at = placement(item, src, crs, /** @type {any} */ (north), toPlan);
      if (!at) return { at: null, why: 'map', crs };
      const ext = underlays.extentOf(Object.assign({}, item, at), src); const o = toPlan([0, 0, 0]);
      const distance = Math.hypot(Math.max(ext[0] - o[0], 0, o[0] - ext[2]), Math.max(ext[1] - o[1], 0, o[1] - ext[3]));
      return distance > FAR ? { at: null, why: 'far', crs, distance } : { at, crs, distance };
    }
    return { FAR, crsOf, placement, find };
  });
})();
