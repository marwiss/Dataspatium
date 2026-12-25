// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page's side of the DXF reader (data/dxf): what is asked of the worker whose source is src/data/dxf.js. The source, with
 * data/dxf-more and data/dxf-file, is a group of its own, loaded with the first drawing (P-440).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dxf', [], () => {
    /**
     * A DXF worker: `call(message)` sends one and gives its answer, `stop()` ends it. `source` is code put before the worker's own,
     * the recognition of data/drawing-parts, whose worker holds its drawing.
     * @param {string} [source]
     */
    function createWorker(source = '') {
      let worker = null; let ready = null; let seq = 0; let turn = 0;
      const pending = new Map();
      function ensure() {
        if (ready) return ready;
        const own = ++turn;
        const mine = ready = (async () => {
          const whole = await D.ensure(['dxf'], () => D.require('data/dxf-worker').source(source));
          if (own !== turn) return ensure();  // stopped while the source was on its way
          D.workers.provider('dxf-parser', { initial: async () => ['dxf-parser/dxf-parser.js'] });
          const w = worker = D.workers.create({ namespace: 'dxf-parser', source: whole, name: 'dxf' });
          return new Promise((resolve) => {
            w.onmessage = (ev) => {
              const msg = ev.data || {};
              if (msg.ready) { resolve(true); return; }
              const p = pending.get(msg.id);
              if (!p) return;
              pending.delete(msg.id);
              if (msg.ok) p.resolve(msg.result);
              else p.reject(new Error(/notdxf|emptydxf|Expected code for point/.test(msg.error) ? D.t('model.err.notdxf') : /toobig/.test(msg.error) ? D.t('model.err.dxf.big') : /^crowded$/.test(msg.error) ? D.t('model.err.dxf.crowded') : msg.error));
            };
            w.onerror = (ev) => { for (const p of pending.values()) p.reject(new Error(String((ev && ev.message) || 'DXF worker'))); pending.clear(); stop(); };
          });
        })();
        mine.catch(() => { if (ready === mine) ready = null; });
        return mine;
      }
      function stop() { turn++; if (worker) { worker.terminate(); worker = null; } ready = null; }
      async function call(message) {
        await ensure();
        return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); worker.postMessage(Object.assign({}, message, { id })); });
      }
      return { call, stop };
    }
    const shared = createWorker();

    /**
     * Reads a DXF drawing. The rows are in the file's order, with the `extra` last ones of kinds only data/dxf-more reads; with
     * layouts in the drawing (`summary.layouts`) each row ends with its layout's name, null in the model.
     * @param {string|Uint8Array} file the file as it is (text of any code page, or binary), or its text
     * @returns {Promise<{summary: any, rows: any[][], svg: string, extra: number}>}
     */
    async function read(file) { return shared.call(typeof file === 'string' ? { text: file } : { bytes: file }); }
    /**
     * A DXF drawing's lines, for an underlay in the plan (K5, ui/bearbeta/plan-underlays): every line, polyline, arc, circle,
     * ellipse, spline and solid as a polyline of flat coordinates [x0, y0, x1, y1, …] in the drawing's own units after the block
     * transforms (curves as short segments, a closed one ending where it began); text and hatches are left out. `cut` when the
     * drawing has more than the worker gives (4 million coordinates).
     * @param {string|Uint8Array} file the file as it is, or its text
     * @returns {Promise<{summary: any, lines: number[][], cut: boolean}>}
     */
    async function lines(file) { return shared.call(Object.assign({ lines: true }, typeof file === 'string' ? { text: file } : { bytes: file })); }
    return { read, lines, createWorker, stop: shared.stop };
  });
})();
