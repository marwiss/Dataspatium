// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Vattnets väg (Väg 28): where water runs on a model's ground (data/ifc-step `grounds`), where it gathers and how much ground leads
 * there. The surface is worked out once in a worker (analysis/runoff-core), which stays to answer the places asked for until another
 * surface is asked about. Only the form of the surface counts: no pipes, no drains, nothing that soaks in, no rain. Nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/runoff', ['data/model', 'data/ifc-step', 'analysis/runoff-core'], (model, ifcStep, core) => {
    /** The depth of a hollow that is filled and passed, in metres: the app's own value, which the person can change. */
    const FILL = 0.1;
    /** The most triangles of a surface that is tried. */
    const MOST = 1000000;

    /** A model's grounds. @param {string} id @returns {Promise<{terrains: any[], unread: number}>} */
    async function groundsOf(id) {
      const file = await model.original(id); if (!file) throw new Error(D.t('clash.err.nofile', { name: id }));
      return ifcStep.grounds(file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes));
    }

    let running = /** @type {any} */ (null);
    const stop = () => { if (running) { running.terminate(); running = null; } };
    /**
     * Works out a surface. The one before it is let go, unless this one stands apart, as a command's does. @param {{points: ArrayLike<number>, triangles: ArrayLike<number>}} ground @param {{fill?: number, width?: number, apart?: boolean}} [o] metres, and the picture's longer side in points
     * @returns {Promise<{build: any, at: (x: number, y: number) => Promise<any>, close: () => void}>} as analysis/runoff-core
     */
    async function open(ground, o = {}) {
      if (ground.triangles.length / 3 > MOST) throw new Error(D.t('runoff.err.large', { n: D.require('ui/i18n').formatNumber(MOST) }));
      if (!o.apart) stop();
      const worker = D.workers.create({ namespace: 'runoff', name: 'runoff', net: 'none', source: `${core.source}
var dmWater = null;
self.onmessage = function (ev) {
  var m = ev.data; var r;
  try { if (m.input) { m.input.weld = ${core.weld}; dmWater = ${core.name}(m.input); r = { id: m.id, ok: true, result: dmWater.build }; } else if (m.at) r = { id: m.id, ok: true, result: dmWater.at(m.at[0], m.at[1]) }; else return; }
  catch (err) { r = { id: m.id, ok: false, error: String((err && err.message) || err) }; }
  self.postMessage(r);
};` });
      if (!o.apart) running = worker; let open = true; let last = 0; const waiting = /** @type {Map<number, {resolve: (v: any) => void, reject: (e: any) => void}>} */ (new Map());
      worker.onmessage = (/** @type {any} */ ev) => { const m = ev.data || {}; const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.ok) w.resolve(m.result); else w.reject(new Error(m.error)); };
      worker.onerror = (/** @type {any} */ ev) => { for (const w of waiting.values()) w.reject(new Error(String((ev && ev.message) || 'worker'))); waiting.clear(); };
      const ask = (/** @type {any} */ msg, /** @type {ArrayBuffer[]} */ transfer = []) => (!open || (!o.apart && running !== worker) ? Promise.reject(new Error('closed')) : new Promise((resolve, reject) => { const id = ++last; waiting.set(id, { resolve, reject }); worker.postMessage(Object.assign({ id }, msg), transfer); }));
      const points = Float64Array.from(ground.points); const triangles = Uint32Array.from(ground.triangles);
      const build = await ask({ input: { points, triangles, fill: o.fill === undefined ? FILL : o.fill, width: o.width || 800 } }, [points.buffer, triangles.buffer]);
      return { build, at: (x, y) => ask({ at: [x, y] }), close: () => { open = false; if (running === worker) stop(); else if (o.apart) worker.terminate(); } };
    }
    return { FILL, MOST, groundsOf, open, stop };
  });
})();
