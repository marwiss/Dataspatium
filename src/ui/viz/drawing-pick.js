// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building element under a click in a drawing's preview (P-1463, P-1464): the smallest whose outline has the point within it or
 * nearest to it, among the lines the sheet has of each, and the way its longest line runs. Pure but for `reader`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-pick', ['data/model-drawings'], (drawings) => {
    /** Whether a point lies within some lines. @param {number[]} s @param {number[]} p */
    function within(s, p) {
      let on = false;
      for (let i = 0; i + 3 < s.length; i += 4) if ((s[i + 1] > p[1]) !== (s[i + 3] > p[1]) && p[0] < s[i] + ((p[1] - s[i + 1]) * (s[i + 2] - s[i])) / (s[i + 3] - s[i + 1])) on = !on;
      return on;
    }
    /** How far a point is from the nearest of some lines. @param {number[]} s @param {number[]} p */
    function farFrom(s, p) {
      let far = Infinity;
      for (let i = 0; i + 3 < s.length; i += 4) {
        const d = [s[i + 2] - s[i], s[i + 3] - s[i + 1]]; const l = d[0] * d[0] + d[1] * d[1]; const u = l ? Math.min(1, Math.max(0, ((p[0] - s[i]) * d[0] + (p[1] - s[i + 1]) * d[1]) / l)) : 0;
        far = Math.min(far, Math.hypot(s[i] + u * d[0] - p[0], s[i + 1] + u * d[1] - p[1]));
      }
      return far;
    }
    /** The element at a point. @param {Array<{id: number, segs: number[]}>} list the sheet's `snaps` @param {number[]} p @param {number} reach in metres @param {(id: number) => boolean} takes @returns {{id: number, segs: number[]}|null} */
    function elementAt(list, p, reach, takes) {
      let best = null; let size = Infinity;
      for (const e of list) {
        if (e.segs.length < 4 || !takes(e.id) || !(within(e.segs, p) || farFrom(e.segs, p) <= reach)) continue;
        const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i + 1 < e.segs.length; i += 2) { b[0] = Math.min(b[0], e.segs[i]); b[1] = Math.min(b[1], e.segs[i + 1]); b[2] = Math.max(b[2], e.segs[i]); b[3] = Math.max(b[3], e.segs[i + 1]); }
        const own = Math.hypot(b[2] - b[0], b[3] - b[1]); if (own < size) { size = own; best = e; }
      }
      return best;
    }
    /** The way the longest line runs, in degrees. @param {number[]} s */
    function wayOf(s) {
      let long = 0; let way = 0;
      for (let i = 0; i + 3 < s.length; i += 4) { const l = Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]); if (l > long) { long = l; way = (Math.atan2(s[i + 3] - s[i + 1], s[i + 2] - s[i]) * 180) / Math.PI; } }
      return way;
    }
    /** The model's elements by id, read at the first need. @param {string} id @returns {() => Promise<{of: (el: number) => {cls: string, guid: string}|null}>} */
    function reader(id) {
      let got = null;
      return () => { got = got || Promise.all([drawings.elementsOf(id), drawings.keysOf(id)]).then(([els, keys]) => ({ of: (el) => (els.has(el) ? { cls: els.get(el).cls.toUpperCase(), guid: (keys.get(el) || {}).guid || '' } : null) })); return got; };
    }
    return { elementAt, wayOf, reader };
  });
})();
