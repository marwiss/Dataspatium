// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Field paths in a change set's refs (P-116): an argument written as `new-3.end` or `new-3.ids.1` is the value that field has in the
 * step that made new-3, at any depth, so that a wall begins where another ends without its coordinates being told again. Lists count
 * from 0, as in JSON: `new-3.end.0` is the end's x and `new-3.ids.1` the second id. `new-3.refs` holds the refs the step gave. The
 * path is read when the step is added and the value itself is written in the step, so the core, a draft and a proposal need know
 * nothing of paths; a change of the earlier step afterwards does not follow.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/ref-paths', ['ai/many-steps'], (/** @type {any} */ many) => {
    const PATH = /^new-([1-9]\d*)((?:\.(?:[a-z][a-z_]*|\d+))+)$/;
    /** What a step keeps that is no field of it. */
    const OWN = ['tool', 'ref', 'app'];
    const isPath = (v) => typeof v === 'string' && v.length <= 200 && PATH.test(v);
    /** Every string in a value, at any depth, through f where it is a path. @param {any} v @param {(path: string) => any} f @returns {any} */
    function map(v, f) {
      if (isPath(v)) return f(v);
      if (Array.isArray(v)) return v.some((x) => holds(x)) ? v.map((x) => map(x, f)) : v;
      if (!v || typeof v !== 'object' || !holds(v)) return v;
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, map(x, f)]));
    }
    /** @param {any} v @returns {boolean} */
    function holds(v) { return isPath(v) || (!!v && typeof v === 'object' && Object.values(v).some(holds)); }

    /**
     * The value a path names among the steps; an unknown step, field or place in a list is an error the AI can mend. The error names
     * the ref, the place in the path and the step's own fields, never the words of the path (docs/en/sakerhet.md). @param {any[]} ops @param {string} path
     */
    function read(ops, path) {
      const [, n, rest] = /** @type {RegExpExecArray} */ (PATH.exec(path));
      const ref = 'new-' + n;
      const op = many.maker(ops, ref);
      if (!op) throw new Error(`a path begins at ${ref}, which no step of this change set makes`);
      let at = /** @type {any} */ (Object.fromEntries(Object.entries(op).filter(([k]) => !OWN.includes(k))));
      let place = 0;
      for (const part of rest.slice(1).split('.')) {
        place++;
        const list = Array.isArray(at);
        if (!at || typeof at !== 'object' || (list ? !/^\d+$/.test(part) : false) || !Object.prototype.hasOwnProperty.call(at, part)) {
          const has = list ? `${at.length} items, counted from 0` : place === 1 ? 'the fields ' + Object.keys(at).join(', ') : 'no such field';
          throw new Error(`a path from ${ref} leads nowhere at its part ${place}: there it has ${has}`);
        }
        at = at[part];
      }
      if (at === null || at === undefined) throw new Error(`a path from ${ref} leads to a value the step did not give`);
      return typeof at === 'object' ? JSON.parse(JSON.stringify(at)) : at;
    }
    /** A step's arguments with every path replaced by its value. @param {any} args @param {any[]} ops @returns {any} */
    const resolve = (args, ops) => map(args, (path) => read(ops, path));
    /** The paths' refs moved on, as rebase moves refs. @param {any} args @param {number} offset @returns {any} */
    const shift = (args, offset) => map(args, (path) => path.replace(/^new-(\d+)/, (_m, n) => `new-${Number(n) + offset}`));
    /** What the AI is told of paths. */
    const GUIDE = 'Any argument may take a value from an earlier step by a path from its ref: new-3.end is the end of the step that made new-3, new-3.end.0 its x (lists count from 0) and new-3.ids.1 the second of its ids; use it to join walls exactly instead of repeating coordinates. The value is read when you add the step.';
    return { resolve, shift, isPath, GUIDE };
  });
})();
