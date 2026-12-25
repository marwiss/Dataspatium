// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ways for a pipe or a duct from one place to another past the model's elements (P-429), found by analysis/route-core in a worker.
 * It looks near the two ends first and then further round them. A model is what it is drawn from: what the file does not hold, such
 * as a beam another discipline has, is in nobody's way unless its model is linked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/route', ['analysis/route-core'], (core) => {
    /** How far round the ends it looks, sideways and in height, metres: first and then once more. */
    const MARGINS = [[3, 1.5], [7, 3]];
    /** Elements no way needs to keep from: what has no body of its own, and the ground, which a drain lies in. */
    const LEFT_OUT = /^Ifc(OpeningElement|OpeningStandardCase|VirtualElement|Annotation|Grid|Space|SpatialZone|Site|GeographicElement|DistributionPort|EarthworksFill|EarthworksCut)$/i;
    /** What may be passed when the person says so. */
    const WALL = /^Ifc(Wall|CurtainWall)/i; const SLAB = /^Ifc(Slab|Roof|Covering)/i;
    /** The kind of a class: null left out, 1 a wall, 2 a slab, a roof or a covering, 0 the rest. @param {string} typ */
    const kindOf = (typ) => (LEFT_OUT.test(typ) ? null : WALL.test(typ) ? 1 : SLAB.test(typ) ? 2 : 0);

    /**
     * Search for ways. @param {any} input route-core's, with `kinds` as kindOf gives them @param {string} through 'none', 'walls' or 'all': what may be passed
     * @returns {{done: Promise<{ways: Array<{pts: number[][], length: number, bends: number, passes: number}>, why: string}>, stop: () => void}}
     */
    function search(input, through) {
      const kinds = Uint8Array.from(input.kinds || [], (k) => ((k === 1 && through !== 'none') || (k === 2 && through === 'all') ? 1 : 0));
      const source = `${core.source}
self.onmessage = function (ev) { var r; try { var margins = ev.data.margins; for (var i = 0; i < margins.length; i++) { ev.data.input.margin = margins[i]; r = dataspatiumRouteCore(ev.data.input); if (r.why !== 'none') break; } r = { ok: true, result: r }; } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; } self.postMessage(r); };`;
      const worker = D.workers.create({ namespace: 'route', source, name: 'route', net: 'none' });
      const done = new Promise((resolve, reject) => {
        worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ok === undefined) return; worker.terminate(); if (m.ok) resolve(m.result); else reject(new Error(m.error)); };
        worker.onerror = (ev) => { worker.terminate(); reject(new Error(String((ev && ev.message) || 'worker'))); };
        worker.postMessage({ input: Object.assign({}, input, { kinds }), margins: MARGINS }, [input.tri.buffer, kinds.buffer]);
      });
      return { done, stop: () => worker.terminate() };
    }
    return { MARGINS, kindOf, search };
  });
})();
