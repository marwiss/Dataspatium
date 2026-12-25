// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A culvert along a line (P-2218, core 1.120.0): the sections of its walls, an outline with the open inside as its hole, round, a box or
 * a vault, the same all along or going evenly to another size at the end. IFC has a class of its own for it, IfcPipeSegment CULVERT.
 * Pure functions; metres, x to the left of the line and y up from it. The inside's lowest point is its level, as a culvert's height is given.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/culvert', [], () => {
    const FORMS = ['round', 'box', 'vault'];
    const tidy = (/** @type {number} */ v) => Number(v.toFixed(6)) + 0;
    /** The corners of a form so wide and high, `out` metres outside its inside. A corner of four numbers has an arc by the last two to the next. */
    function ring(/** @type {string} */ form, /** @type {number} */ width, /** @type {number} */ height, /** @type {number} */ level, out = 0) {
      const w = width / 2; const x = w + out; const low = level - out;
      if (form === 'round') {
        const c = level + w; const q = x * Math.SQRT1_2;
        return [[x, c, q, c + q], [0, c + x, -q, c + q], [-x, c, -q, c - q], [0, c - x, q, c - q]].map((p) => p.map(tidy));
      }
      if (form === 'box') return [[-x, low], [x, low], [x, level + height + out], [-x, level + height + out]].map((p) => p.map(tidy));
      // The vault is a half circle where the height leaves room for it, else flatter; outside, the same circle's middle, so that the wall is as thick.
      const rise = Math.min(w, height / 2); const r = (w * w + rise * rise) / (2 * rise); const c = level + height - r; const spring = c + Math.sqrt(Math.max(0, (r + out) ** 2 - x * x));
      return [[-x, low], [x, low], [x, spring, 0, level + height + out], [-x, spring]].map((p) => p.map(tidy));
    }
    /**
     * @param {{form: string, width: number, height: number, wall: number, level: number, endwidth: number|null, endheight: number|null, from: number, to: number}} o the inside's measures; those at the end null for the same
     * @returns {Array<{distance: number, outline: number[][], holes: number[][][]}>} none when a measure is missing
     */
    function sectionsOf(o) {
      const ends = [[o.from, o.width, o.height], [o.to, o.endwidth === null ? o.width : o.endwidth, o.endheight === null ? o.height : o.endheight]];
      if (!(o.wall > 0) || !(o.to > o.from) || ends.some(([, w, h]) => !(w > 0) || (o.form !== 'round' && !(h > 0)))) return [];
      return ends.map(([distance, w, h]) => ({ distance: tidy(distance), outline: ring(o.form, w, h, o.level, o.wall), holes: [ring(o.form, w, h, o.level)] }));
    }
    return { FORMS, sectionsOf };
  });
})();
