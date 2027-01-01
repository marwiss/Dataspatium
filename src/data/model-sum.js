// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The SHA-256 of each open model's file, counted once for as long as nothing may have altered it (the engine's `filed`): of a large one it takes
 * longer than the change (P-3167). Of an approved file it is known when the file has been written (data/ifc-ops `take`), so neither the next change
 * nor the view counts it again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-sum', ['platform/digest'], (digest) => {
    /** @type {WeakMap<object, {at: number, size: number, sum: Promise<string>}>} */ const sums = new WeakMap();
    /** @param {any} engine @param {number} at the engine's `filed` when the file was asked for @param {number} size @param {Promise<string>} sum @returns {Promise<string>} */
    function keep(engine, at, size, sum) {
      const x = { at, size, sum }; const drop = () => { if (sums.get(engine) === x) sums.delete(engine); }; sums.set(engine, x); sum.then((got) => { if (!got) drop(); }, drop); return sum;
    }
    /** The sum that is known of the file as it is, null when none is. @param {any} engine @param {number} at @param {number} size @returns {Promise<string>|null} */
    function known(engine, at, size) { const had = sums.get(engine); return had && had.at === at && engine.filed === at && had.size === size ? had.sum : null; }
    /** @param {any} engine @param {any} bytes its file @param {number} at the engine's `filed`, asked for before the file was read: an alteration in between then gives a sum that nobody asks for again */
    function of(engine, bytes, at) { return known(engine, at, bytes.byteLength) || keep(engine, at, bytes.byteLength, digest.sha256Hex(bytes)); }
    return { keep, known, of };
  });
})();
