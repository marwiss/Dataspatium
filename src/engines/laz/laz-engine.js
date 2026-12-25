// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Unpacking LAZ point clouds (LASzip-compressed LAS; PLAN 12 c) with laz-perf (Apache-2.0, hobuinc/laz-perf) as a component on
 * demand: its WebAssembly build for workers is fetched from a pinned address after consent, checked against SHA-256 and kept in
 * IndexedDB, and runs unchanged in a classic Blob worker of its own, given the wasm as bytes so that it fetches nothing. The
 * file goes to the worker once (transferred); the points come back unpacked as LAS records, a slice at a time, so that
 * io/importers/las reads them as it reads a LAS file's and never holds them all. Tests give an engine of their own through
 * `setEngine`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /* eslint-disable no-var */
  function dataspatiumLazWorker() {
    var mod = null; var zip = null; var filePtr = 0; var pointPtr = 0; var left = 0; var len = 0;
    async function start(msg) {
      if (mod) return;
      self.__dataspatium.runScript(msg.core + ';self.DataspatiumLazPerf = createLazPerf;', 'laz-perf.js');
      mod = await self.DataspatiumLazPerf({ wasmBinary: new Uint8Array(msg.wasm) });
    }
    function close() {
      if (zip) { zip.delete(); zip = null; }
      if (filePtr) { mod._free(filePtr); filePtr = 0; }
      if (pointPtr) { mod._free(pointPtr); pointPtr = 0; }
      left = 0;
    }
    function open(msg) {
      close();
      var bytes = new Uint8Array(msg.bytes);
      filePtr = mod._malloc(bytes.length);
      if (!filePtr) throw new Error('laz: not enough memory for the file');
      mod.HEAPU8.set(bytes, filePtr);
      zip = new mod.LASZip();
      zip.open(filePtr, bytes.length);
      left = zip.getCount(); len = zip.getPointLength();
      pointPtr = mod._malloc(len);
      return { count: left, length: len, format: zip.getPointFormat() };
    }
    /** One chunk of points on its own (a node of a COPC file), unpacked. */
    function chunk(msg) {
      var bytes = new Uint8Array(msg.bytes);
      var from = mod._malloc(bytes.length); var to = mod._malloc(msg.length);
      mod.HEAPU8.set(bytes, from);
      var decoder = new mod.ChunkDecoder();
      try {
        decoder.open(msg.format, msg.length, from);
        var out = new Uint8Array(msg.count * msg.length);
        for (var i = 0; i < msg.count; i++) { decoder.getPoint(to); out.set(mod.HEAPU8.subarray(to, to + msg.length), i * msg.length); }
        return out.buffer;
      } finally { decoder.delete(); mod._free(from); mod._free(to); }
    }
    function next(msg) {
      var n = Math.min(left, msg.max);
      var out = new Uint8Array(n * len);
      for (var i = 0; i < n; i++) { zip.getPoint(pointPtr); out.set(mod.HEAPU8.subarray(pointPtr, pointPtr + len), i * len); }
      left -= n;
      if (!left) close();
      return out.buffer;
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var work = msg.type === 'start' ? start(msg).then(function () { return true; })
        : msg.type === 'open' ? Promise.resolve().then(function () { return open(msg); })
          : msg.type === 'next' ? Promise.resolve().then(function () { return next(msg); })
            : msg.type === 'chunk' ? Promise.resolve().then(function () { return chunk(msg); })
              : msg.type === 'close' ? Promise.resolve().then(function () { close(); return true; }) : null;
      if (!work) return;
      work.then(function (result) { self.postMessage({ id: msg.id, ok: true, result: result }, result instanceof ArrayBuffer ? [result] : []); }, function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); });
    };
    self.postMessage({ ready: true });
  }
  /* eslint-enable no-var */

  D.define('engines/laz', ['platform/components', 'platform/turns'], (components, turns) => {
    const BASE = 'https://cdn.jsdelivr.net/npm/laz-perf@0.0.7/lib/worker/';
    const CORE = { id: 'laz-perf-js', urls: [BASE + 'laz-perf.js'], sha256: '9c2ac7225aa514430b308aeb1fd38d16ce5a5356205d1d8646498594063e8552', size: 87219 };
    const WASM = { id: 'laz-perf-wasm', urls: [BASE + 'laz-perf.wasm'], sha256: '9c1802bc31b567dd4aa1ce9ab010e7e51e095dc42af8379b474ae6f221a9327f', size: 214351 };
    let worker = null; let ready = null; let seq = 0; let started = false;
    /** @type {Map<number, {resolve: Function, reject: Function}>} */
    const pending = new Map();
    /** @type {any} */ let replacement = null;

    function ensureWorker() {
      if (worker) return ready;
      D.workers.provider('laz', { initial: async () => [] });
      worker = D.workers.create({ namespace: 'laz', source: D.workers.functionSource(dataspatiumLazWorker), name: 'laz' });
      ready = new Promise((resolve) => {
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = pending.get(msg.id);
          if (!p) return;
          pending.delete(msg.id);
          if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error));
        };
        worker.onerror = (ev) => { for (const p of pending.values()) p.reject(new Error(String((ev && ev.message) || 'LAZ worker'))); pending.clear(); };
      });
      return ready;
    }
    function call(message, transfer) {
      return ensureWorker().then(() => new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage(Object.assign({ id }, message), transfer || []);
      }));
    }
    /** Fetch what is missing after consent and start the engine; only on the user's action. @param {{onProgress?: Function}} [options] */
    async function prepare(options = {}) {
      if (replacement || started) return;
      const core = await components.text(Object.assign({ label: D.t('laz.component') }, CORE), options);
      const wasm = await components.ensure(Object.assign({ label: D.t('laz.component') }, WASM), options);
      await call({ type: 'start', core, wasm }, [wasm]);
      started = true;
    }
    /**
     * Open a LAZ file. Resolves with its count, record length and point format; `next(max)` then gives up to `max` points as
     * unpacked LAS records (an ArrayBuffer), and an empty one when all are given.
     * @param {Uint8Array} bytes the whole file @param {{onProgress?: Function}} [options]
     * @returns {Promise<{count: number, length: number, format: number, next: (max: number) => Promise<ArrayBuffer>, close: () => Promise<void>}>}
     */
    async function open(bytes, options = {}) {
      if (replacement) return replacement(bytes, options);
      await prepare(options);
      const copy = (await turns.copy(bytes)).buffer;
      const info = /** @type {any} */ (await call({ type: 'open', bytes: copy }, [copy]));
      return Object.assign({}, info, {
        next: (max) => /** @type {Promise<ArrayBuffer>} */ (call({ type: 'next', max })),
        close: async () => { await call({ type: 'close' }); },
      });
    }
    /**
     * One chunk of `count` points unpacked on its own as LAS records (io/importers/copc). @param {Uint8Array} bytes
     * @param {{count: number, format: number, length: number, onProgress?: Function}} options @returns {Promise<ArrayBuffer>}
     */
    async function chunk(bytes, options) {
      if (replacement) return replacement.chunk(bytes, options);
      await prepare(options);
      const copy = (await turns.copy(bytes)).buffer;
      return /** @type {Promise<ArrayBuffer>} */ (call({ type: 'chunk', bytes: copy, count: options.count, format: options.format, length: options.length }, [copy]));
    }
    /** What may have to be fetched the first time, in bytes. */
    const downloadSize = () => CORE.size + WASM.size;
    /** Free the engine's memory. It starts again when a file is opened. */
    function terminate() { if (worker) { worker.terminate(); worker = null; ready = null; started = false; } }

    return { open, chunk, prepare, downloadSize, terminate, CORE, WASM, setEngine: (fn) => { replacement = fn; } };
  });
})();
