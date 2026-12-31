// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The IFC engine (engines/ifc) for all that checks, measures and exports: the same calls, and when an engine cannot read a model's
 * shapes the error is in the app's words (P-3280, P-3284). `failed` makes those words, for the 3D view (viz/model-draw) too, and what
 * the engine said is in the console. Only what draws and what chooses engine takes engines/ifc itself (tools/check_groups.py).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('engines/ifc-said', ['engines/ifc', 'data/model-size', 'platform/turns'], (ifc, sizes, turns) => {
    /** What the engines are called. @param {string} which */
    const nameOf = (which) => (which === 'ifclite' ? 'IFClite' : which === 'ifcopenshell' ? 'IfcOpenShell' : which);
    /** Whether a file has bodies along an alignment, which web-ifc draws wrongly (P-1893). @param {Uint8Array} bytes */
    async function alongCurve(bytes) {
      const PART = 1 << 20; const word = 'IFCSECTIONEDSOLIDHORIZONTAL'; const text = new TextDecoder('latin1'); const pace = turns.pace();
      for (let at = 0; at < bytes.length; at += PART) { if (text.decode(bytes.subarray(at, at + PART + word.length)).includes(word)) return true; if (pace.due()) await pace.rest(); }
      return false;
    }
    /**
     * An engine that could not read a model's shapes, thrown on in the app's words: `engine` which one, `full` whether it was the memory, and `other` the
     * engine that may be tried instead, null when that would draw the model wrongly. A stop, a no to the internet, what has its words already and
     * what the app itself says of Python go on as they are, the last with the way back.
     * @param {any} err @param {any[]} files the bytes of the files it read @param {string} [which] the engine the call named, or 'ifcopenshell' @returns {Promise<never>}
     */
    async function failed(err, files, which) {
      if (!err || err.name === 'AbortError' || err.name === 'ConsentError' || err.engine) throw err;
      const python = which === 'ifcopenshell'; const all = files.map((x) => (x instanceof Uint8Array ? x : new Uint8Array(x)));
      const engine = which || await ifc.engineFor(all); console.warn('[ifc]', engine, err); ifc.release();
      const told = /** @type {any} */ (sizes.told(err, Math.max(1, ...all.map((x) => x.byteLength)))); const own = python && !/Traceback|^\w*(Error|Exception)\b/.test(String(err.message));
      let other = python ? await ifc.engine() : ifc.ENGINES.find((/** @type {string} */ x) => x !== engine) || null;
      if (other === 'web-ifc' && !python) for (const x of all) if (other && await alongCurve(x).catch(() => true)) other = null;
      throw Object.assign(new Error(told !== err ? told.message : own ? String(err.message) : D.t('model.err.draw', { engine: nameOf(engine) })), { cause: err, engine, full: told.code === 'model.large', other });
    }
    /** What of a call's arguments are the files it reads. @type {Record<string, (args: any[]) => any[]>} */
    const FILES = { meshes: (a) => [a[0]], spaces: (a) => [a[0]], bodies: (a) => [a[0]], shapes: (a) => [a[0], a[1]], measures: (a) => [a[0], a[1]] };
    for (const name of ['clash', 'remedy', 'duplicates']) FILES[name] = (a) => a[0].map((/** @type {any} */ f) => f.bytes);
    const said = /** @type {any} */ ({ failed, nameOf });
    // Asked of the engine at each call, never copied.
    for (const name of Object.keys(ifc)) if (!FILES[name]) Object.defineProperty(said, name, { enumerable: true, get: () => ifc[name] });
    for (const [name, filesOf] of Object.entries(FILES)) Object.defineProperty(said, name, { enumerable: true, value: async (/** @type {any[]} */ ...args) => {
      try { return await ifc[name](...args); } catch (err) { const named = args[args.length - 1] && args[args.length - 1].engine; return failed(err, filesOf(args), ifc.ENGINES.includes(named) ? named : undefined); }
    } });
    return said;
  });
})();
