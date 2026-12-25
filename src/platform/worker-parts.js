// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Large answers and questions between the page and its workers in parts (P-440). A message is packed and unpacked in one go on the
 * page, so tens of thousands of elements in one hold it still; in parts, each is a task of its own and the page answers between.
 *   from a worker  its source begins with `source`, and it answers with `dataspatiumInParts(id, result, post)`: the long lists and
 *                  objects are sent ahead as {id, at, add}, and the page puts them back (`take`, `whole`)
 *   to a worker    `compute` feeds a core (a function without outer references) its `items` a few hundred at a time
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * An answer without its long lists and objects, which `post` has been given in pieces. Looks four levels down; what the worker
   * keeps is never changed. @param {number} id @param {any} result @param {(msg: any) => void} post @returns {any}
   */
  function dataspatiumInParts(id, result, post) {
    var SIZE = 500; // the walls of a storey in a large model are 2 000, and there are many storeys
    function walk(v, at) {
      if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Map || v instanceof Set) return v;
      if (Array.isArray(v)) {
        if (v.length > SIZE) { for (var i = 0; i < v.length; i += SIZE) post({ id: id, at: at, add: v.slice(i, i + SIZE) }); return []; }
        return at.length < 4 && v.length <= 200 ? v.map(function (x, n) { return walk(x, at.concat(n)); }) : v;
      }
      var keys = Object.keys(v); var out = {};
      if (keys.length > SIZE) {
        for (var k = 0; k < keys.length; k += SIZE) { var some = {}; keys.slice(k, k + SIZE).forEach(function (key) { some[key] = v[key]; }); post({ id: id, at: at, add: some }); }
        return out;
      }
      if (at.length >= 4 || keys.length > 200) return v;
      keys.forEach(function (key) { out[key] = walk(v[key], at.concat(key)); });
      return out;
    }
    return walk(result, []);
  }

  D.define('platform/worker-parts', ['platform/turns'], (turns) => {
    const PIECE = 500;
    /** Keeps a piece until its answer has come. @param {{parts?: any[]}} waiting @param {{at: any[], add: any}} msg */
    function take(waiting, msg) { (waiting.parts || (waiting.parts = [])).push(msg); }
    /** The answer with its pieces put back. @param {{parts?: any[]}} waiting @param {any} result @returns {any} */
    function whole(waiting, result) {
      let out = result;
      for (const { at, add } of waiting.parts || []) {
        let to = out;
        for (const key of at) to = to[key];
        if (Array.isArray(to)) for (const x of add) to.push(x); else Object.assign(to, add);
      }
      return out;
    }
    /**
     * A core's answer from a worker of its own, which ends with it. @param {string} name the worker's @param {string} source the core's
     * source @param {string} core its function's name @param {any} input what it is called with, its `items` fed in pieces
     * @param {ArrayBuffer[]} [transfer] @returns {Promise<any>}
     */
    async function compute(name, source, core, input, transfer = []) {
      const worker = D.workers.create({ namespace: name, name, net: 'none', source: `${source}
var dmItems = [];
self.onmessage = function (ev) {
  var m = ev.data; var r;
  if (m.items) { for (var i = 0; i < m.items.length; i++) dmItems.push(m.items[i]); return; }
  try { if (m.fed) m.input.items = dmItems; r = { ok: true, result: ${core}(m.input) }; } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
  self.postMessage(r);
};` });
      try {
        const done = new Promise((resolve, reject) => {
          worker.onmessage = (ev) => { const m = ev.data || {}; if (m.ok === undefined) return; if (m.ok) resolve(m.result); else reject(new Error(m.error)); };
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'worker')));
        });
        done.catch(() => {});
        const { items, ...rest } = input; const left = new Set(transfer); const pace = turns.pace();
        for (let i = 0; items && i < items.length; i += PIECE) {
          const piece = items.slice(i, i + PIECE); const gone = [];
          for (const it of piece) for (const v of Object.values(it)) if (ArrayBuffer.isView(v) && left.delete(/** @type {ArrayBuffer} */ (v.buffer))) gone.push(v.buffer);
          worker.postMessage({ items: piece }, gone);
          if (pace.due()) await pace.rest();
        }
        worker.postMessage({ input: rest, fed: !!items }, Array.from(left));
        return await done;
      } finally { worker.terminate(); }
    }
    return { source: dataspatiumInParts.toString() + '\n', take, whole, compute };
  });
})();
