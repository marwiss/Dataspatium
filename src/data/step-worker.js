// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A worker of the app's IFC reader (data/ifc-step) and the questions under way in it. A worker that is stopped answers nobody, so every question it
 * still had is refused, and never left waiting: a step that read the tables of a model used to stop the worker the climate had just asked, which
 * then waited for ever (P-2597). What is read piece by piece has a worker of its own, since the worker keeps where it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/step-worker', ['platform/worker-parts'], (workerParts) => {
    /**
     * @param {() => Promise<string>} sourceOf the worker's source @param {() => void} [onStop] the worker is gone, with the files it held
     * @returns {{call: (msg: any, onProgress?: ((share: number) => void)|null, transfer?: Transferable[]) => Promise<any>, stop: () => void, alive: () => boolean, idle: () => boolean}}
     *   `idle` whether nobody waits for it
     */
    function open(sourceOf, onStop) {
      /** @type {any} */ let worker = null; /** @type {Promise<any>|null} */ let ready = null; let seq = 0; let asked = 0;
      /** @type {Map<number, any>} */ const pending = new Map(); /** @type {((err: Error) => void)|null} */ let notStarted = null;
      function start() {
        if (ready) return ready;
        const mine = /** @type {Promise<any>} */ (new Promise((resolve, reject) => {
          notStarted = reject;
          sourceOf().then((source) => {
            // Stopped while the source was on its way.
            if (ready !== mine) return;
            const w = worker = D.workers.create({ namespace: 'ifc-step', source, name: 'ifc-step' });
            w.onmessage = (/** @type {any} */ ev) => {
              const msg = ev.data || {};
              if (msg.ready) { resolve(w); return; }
              const p = pending.get(msg.id);
              if (!p) return;
              if (msg.progress !== undefined) { if (p.onProgress) p.onProgress(msg.progress); return; }
              if (msg.add) { workerParts.take(p, msg); return; }
              pending.delete(msg.id);
              if (msg.tables) p.resolve(msg);
              else if (msg.ok) p.resolve(workerParts.whole(p, msg.result));
              else p.reject(msg.error === 'notifc' ? new Error(D.t('model.err.notifc')) : new Error(msg.error));
            };
            w.onerror = (/** @type {any} */ ev) => { if (worker === w) end(new Error(String((ev && ev.message) || 'IFC reader'))); };
          }).catch(reject);
        }));
        ready = mine;
        // A source that did not come is tried again by the next call.
        mine.catch(() => { if (ready === mine) ready = null; });
        return mine;
      }
      function end(/** @type {Error} */ err) {
        if (worker) worker.terminate();
        worker = null; ready = null; if (notStarted) notStarted(err); notStarted = null;
        for (const p of pending.values()) p.reject(err);
        pending.clear(); if (onStop) onStop();
      }
      async function call(/** @type {any} */ msg, /** @type {any} */ onProgress, /** @type {Transferable[]} */ transfer = []) {
        asked++;
        try {
          const w = await start(); if (w !== worker) throw new Error('stopped');
          return await new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject, onProgress }); w.postMessage(Object.assign({ id }, msg), transfer); });
        } finally { asked--; }
      }
      return { call, stop: () => end(new Error('stopped')), alive: () => !!worker, idle: () => !asked };
    }
    return { open };
  });
})();
