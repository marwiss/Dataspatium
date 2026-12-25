// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A step that stands in the change set already is not laid there once more (K23): two cards may propose the same mending (Efter
 * import has a button for the walls drawn as faces and a row for the same walls), and a button may be pressed twice. The core stops
 * at the second one, since the first has done the work.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/same-step', [], () => {
    /** Tools that do their work on an element once and refuse it the second time, whatever their other fields say. */
    const ONCE = new Set(['rebuild_as_extrusion', 'delete_elements']);
    /** The operation without its place in the change set and who laid it. @param {any} op */
    const bare = (op) => { const { ref: _ref, refs: _refs, app: _app, ...own } = op || {}; return JSON.stringify(own); };
    /** The elements an operation is about. @param {any} op */
    const about = (op) => JSON.stringify(op.ids || (op.items || []).map((/** @type {any} */ x) => x.id));
    /**
     * A step's arguments without the elements that a step before takes care of; null when none is left.
     * @param {any[]} ops the change set's steps @param {string} tool @param {any} args @returns {any}
     */
    function rest(ops, tool, args) {
      if (!ONCE.has(tool) || !args || !Array.isArray(args.ids)) return args;
      const taken = new Set(ops.filter((op) => op.tool === tool).flatMap((op) => (op.ids || []).map(String)));
      const ids = args.ids.filter((/** @type {any} */ id) => !taken.has(String(id)));
      return ids.length === args.ids.length ? args : ids.length ? Object.assign({}, args, { ids }) : null;
    }
    /**
     * Whether the last step says what an earlier one says. A step that makes something is never a repetition, and neither is one
     * after another of its own kind that says something else, or quantities computed anew after other steps. @param {any[]} ops
     */
    function repeats(ops) {
      const last = ops[ops.length - 1]; if (!last || last.ref || (last.refs && last.refs.length)) return false;
      const own = bare(last);
      for (let i = ops.length - 2; i >= 0; i--) {
        if (bare(ops[i]) === own) return true;
        if (last.tool === 'compute_quantities' || (ops[i].tool === last.tool && about(ops[i]) === about(last))) return false;
      }
      return false;
    }
    return { rest, repeats };
  });
})();
