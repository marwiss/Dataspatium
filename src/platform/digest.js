// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The SHA-256 of a file (P-1916). WebCrypto takes a copy of all the bytes before it answers, which for a model of a hundred megabytes holds the
 * page for a tenth of a second; a large file is therefore copied in turns and counted in a worker of its own, which has no internet and is ended
 * after a while without work. Small ones, and all where no worker can be had, are counted by the page's own WebCrypto, with the same answer.
 * What is fetched from the internet and run (platform/components) is never counted here, but on the page.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/digest', ['platform/workers', 'platform/turns'], (workers, turns) => {
    /** Below this many bytes the page does it itself, in a few milliseconds. */
    const LARGE = 4 * 1024 * 1024;
    /** How long the worker is kept for the next file (ms). */ const KEEP = 20000;
    const hex = (/** @type {ArrayBuffer} */ sum) => Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');

    function dataspatiumDigestWorker() {
      self.onmessage = function (ev) {
        var id = ev.data.id;
        Promise.resolve().then(function () { return crypto.subtle.digest('SHA-256', ev.data.bytes); }).then(function (sum) { self.postMessage({ id: id, sum: sum }); }, function (err) { self.postMessage({ id: id, error: String((err && err.message) || err) }); });
      };
    }
    let worker = /** @type {any} */ (null); let seq = 0; let idle = /** @type {any} */ (0); const waiting = new Map();
    function stop(/** @type {string} */ why) {
      if (worker) worker.terminate(); worker = null; clearTimeout(idle);
      for (const p of waiting.values()) p.reject(new Error(why)); waiting.clear();
    }
    /** @param {ArrayBuffer} bytes given away @returns {Promise<ArrayBuffer>} */
    function counted(bytes) {
      clearTimeout(idle);
      if (!worker) {
        const own = worker = workers.create({ namespace: 'digest', source: workers.functionSource(dataspatiumDigestWorker), name: 'digest', net: 'none' });
        own.onmessage = (/** @type {any} */ ev) => {
          const p = ev.data && waiting.get(ev.data.id); if (!p) return; waiting.delete(ev.data.id); if (!waiting.size) idle = setTimeout(() => stop(''), KEEP);
          if (ev.data.sum) p.resolve(ev.data.sum); else p.reject(new Error(ev.data.error));
        };
        own.onerror = (/** @type {any} */ ev) => { if (worker === own) stop(String((ev && ev.message) || 'digest')); };
      }
      return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ id, bytes }, [bytes]); });
    }
    /**
     * The lowercase hex SHA-256 of bytes, which stay with the caller unless they are `given` away. @param {Uint8Array|ArrayBuffer} bytes @param {{given?: boolean}} [options] @returns {Promise<string>}
     */
    async function sha256Hex(bytes, options = {}) {
      if (options.given && bytes.byteLength >= LARGE && bytes instanceof Uint8Array && bytes.byteLength === bytes.buffer.byteLength) return hex(await counted(/** @type {ArrayBuffer} */ (bytes.buffer)));
      if (bytes.byteLength >= LARGE) {
        try { return hex(await counted((await turns.copy(bytes)).buffer)); } catch (err) { D.log('digest', 'counted on the page instead', err); }
      }
      return hex(await crypto.subtle.digest('SHA-256', /** @type {any} */ (bytes)));
    }
    return { LARGE, sha256Hex, /** Ends the worker, if there is one. */ stop: () => stop('') };
  });
})();
