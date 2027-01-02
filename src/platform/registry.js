// @ts-check
// © Dataspatium. PolyForm Strict License 1.0.0, with the terms in full: https://github.com/marwiss/Dataspatium/blob/main/LICENSE
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Minimal module registry for classic scripts.
 *
 * Every source file registers itself with `Dataspatium.define(name, deps, factory)`; consumers call
 * `Dataspatium.require(name)`. Factories run lazily on first require, so script load order only matters
 * for code that runs at load time (which should be limited to the platform layer).
 */
(function () {
  'use strict';
  /** @type {Map<string, {deps: string[], factory: Function, exports: any, state: 'defined'|'loading'|'ready', file: string|null}>} */
  const modules = new Map();
  const Dataspatium = globalThis.Dataspatium || (globalThis.Dataspatium = {});
  Dataspatium.version = '0.9.5';

  /**
   * Register a module.
   * @param {string} name
   * @param {string[]|Function} deps dependency names, or the factory when there are none
   * @param {Function} [factory] receives resolved dependencies, returns the module exports
   */
  Dataspatium.define = function define(name, deps, factory) {
    if (typeof deps === 'function') { factory = deps; deps = []; }
    if (modules.has(name)) throw new Error('Module already defined: ' + name);
    if (typeof factory !== 'function') throw new Error('Module factory missing: ' + name);
    // The script that defines it, for the start profile's list of what the start loads but does not use.
    const script = typeof document === 'undefined' ? null : /** @type {HTMLScriptElement|null} */ (document.currentScript);
    modules.set(name, { deps: /** @type {string[]} */ (deps), factory, exports: undefined, state: 'defined', file: script ? script.getAttribute('src') : null });
  };

  /**
   * Resolve a module, instantiating it and its dependencies on first use.
   * @param {string} name
   */
  Dataspatium.require = function require(name) {
    const m = modules.get(name);
    if (!m) throw new Error('Unknown module: ' + name);
    if (m.state === 'ready') return m.exports;
    if (m.state === 'loading') throw new Error('Circular dependency while loading ' + name);
    m.state = 'loading';
    // A dependency or the factory that fails leaves the module as it was, so that the next require names the real error again
    // instead of a circular dependency (LD-146).
    try {
      const resolved = m.deps.map((d) => Dataspatium.require(d));
      m.exports = m.factory(...resolved) || {};
    } catch (err) {
      m.state = 'defined';
      throw err;
    }
    m.state = 'ready';
    return m.exports;
  };

  Dataspatium.has = (name) => modules.has(name);
  Dataspatium.moduleNames = () => Array.from(modules.keys());
  /**
   * Every module with the script that defined it (its src attribute, null when none) and whether it has been required.
   * @returns {{name: string, file: string|null, ready: boolean}[]}
   */
  Dataspatium.moduleStates = () => Array.from(modules, ([name, m]) => ({ name, file: m.file, ready: m.state === 'ready' }));

  /** What a module depends on, for a worker that runs it from its text (data/xplan-worker). @param {string} name @returns {string[]} */
  Dataspatium.moduleDeps = (name) => { const m = modules.get(name); return m ? m.deps.slice() : []; };
  /** The text of a module's factory, for a worker that runs it and for tests that look for a way round a shared path. @param {string} name @returns {string} */
  Dataspatium.moduleSource = (name) => { const m = modules.get(name); return m ? String(m.factory) : ''; };

  /** Debug logging with a scope prefix; silent unless Dataspatium.debug is true. */
  Dataspatium.debug = /[?&]debug=1/.test(globalThis.location ? location.search : '');
  Dataspatium.log = function log(scope, ...args) {
    if (Dataspatium.debug) console.debug('[' + scope + ']', ...args);
  };
})();
