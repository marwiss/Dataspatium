// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * create_elements (core 1.59.0): many elements of one create operation as one step of a change set, `common` holding the fields they
 * share and `items` each one's own, with a ref per item (none for connect_ports). `each` gives a change set's steps with such a step told apart into the ones
 * it stands for, for whoever reads the steps one by one (the plan, the building right meter, a drawing's finds); `gather` lays
 * steps made one by one together again, keeping their order and so their refs. `split` tells a step of copies (copy_elements,
 * array_elements) that makes more than a step may apart into several that make the same ones (P-894). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/many-steps', ['ai/model-ops', 'data/run-steps'], (/** @type {any} */ catalogue, /** @type {any} */ runSteps) => {
    const TOOL = 'create_elements';
    const REPEATED = catalogue.ENUMS.repeated_operations;
    const MOST = catalogue.LIMITS.max_ids;
    /** Whether an operation gives a ref; connect_ports joins what is there and gives none (core 1.89.0). @param {string} tool */
    const gives = (tool) => tool !== 'connect_ports';
    /** The most single values `common` gives the items of a step together, as Dataregium counts them (its MAX_REPEATED). */
    const MOST_VALUES = 25000;
    /** How many single values a value holds, itself counted. @param {any} v @returns {number} */
    const values = (v) => (v && typeof v === 'object' ? Object.values(v).reduce((/** @type {number} */ sum, x) => sum + values(x), 1) : 1);
    /** The most items a step may have with a common. @param {any} common */
    const fits = (common) => Math.min(MOST, Math.floor(MOST_VALUES / values(common)));
    /** The step an item of a create_elements step stands for. @param {any} op @param {number} i */
    const item = (op, i) => Object.assign({ tool: op.operation }, op.common || {}, op.items[i], { ref: (op.refs || [])[i] || null, app: op.app });
    /** A change set's steps, one an element. @param {any[]} ops @returns {any[]} */
    const each = (ops) => (ops || []).flatMap((op) => (op && op.tool === TOOL && Array.isArray(op.items) ? op.items.map((_x, i) => item(op, i)) : op && op.tool === runSteps.TOOL ? runSteps.stepsOf(op) : [op]));
    /** The step that makes a ref, the item's own for a step of many; null for none. @param {any[]} ops @param {string} ref @returns {any} */
    function maker(ops, ref) {
      const op = (ops || []).find((o) => o.ref === ref || (o.refs || []).includes(ref));
      return op ? (op.tool === TOOL ? item(op, op.refs.indexOf(ref)) : op.tool === runSteps.TOOL ? runSteps.stepsOf(op).find((/** @type {any} */ x) => x.ref === ref) || op : op) : null;
    }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /** The steps of a run of n steps of a tool. @param {string} tool @param {number} n */
    const cost = (tool, n) => (REPEATED.includes(tool) ? Math.ceil(n / MOST) : n);
    /**
     * Steps, each {tool, args}, with every run of one repeated operation as one step for as many as it holds (fewer when they share a long outline);
     * a single one stays as it is.
     * @param {Array<{tool: string, args: any}>} steps @returns {Array<{tool: string, args: any}>}
     */
    function gather(steps) {
      const out = [];
      for (let i = 0; i < steps.length;) {
        const { tool } = steps[i]; let end = i + 1;
        if (REPEATED.includes(tool)) while (end < steps.length && steps[end].tool === tool && end - i < MOST) end++;
        let all = []; let common = {};
        // Fewer steps may share more, so what they share is found again until it fits.
        for (let most = end - i; ;) {
          end = i + most; all = steps.slice(i, end).map((x) => x.args); common = {};
          for (const [key, v] of Object.entries(all[0])) if (all.every((x) => key in x && same(x[key], v))) common[key] = v;
          if (most < 2 || most <= fits(common)) break;
          most = Math.max(1, Math.min(most - 1, fits(common)));
        }
        if (end - i < 2) { out.push(steps[i]); i = end; continue; }
        // An item holds a field at least, so items that are all alike keep one of their own.
        if (all.some((x) => Object.keys(x).every((k) => k in common))) { const key = Object.keys(all[0])[0]; delete common[key]; }
        out.push({ tool: TOOL, args: { operation: tool, common, items: all.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !(k in common)))) } });
        i = end;
      }
      return out;
    }
    /** How many copies a step makes, as the core and Dataregium count them; 0 for one that makes none. @param {any} op @returns {number} */
    function copies(op) {
      const n = op && Array.isArray(op.ids) ? op.ids.length : 0;
      return !n ? 0 : op.tool === 'array_elements' ? (Number(op.count) - 1) * n : op.tool === 'copy_elements' ? n * (Array.isArray(op.storeys) && op.storeys.length ? op.storeys.length : 1) : 0;
    }
    /**
     * A step of copies as several of at most `most` copies each, which make the same copies with the same refs and names: a copy to
     * storeys takes some of the storeys at a time, and a row goes on from the last copies of the step before it. The step itself when
     * it is not too large, null when the elements copied together are more than `most` themselves.
     * @param {any} op a step with its refs @param {number} [most] @returns {any[]|null}
     */
    function split(op, most = MOST) {
      if (copies(op) <= most) return [op];
      const n = op.ids.length; const per = Math.floor(most / n); const refs = op.refs || [];
      if (per < 1) return null;
      const row = op.tool === 'array_elements'; const all = copies(op) / n; const out = [];
      for (let from = 0; from < all; from += per) {
        const to = Math.min(all, from + per); const own = { refs: refs.slice(from * n, to * n) };
        // The copies of a part of an assembly are parts of it already.
        out.push(Object.assign({}, op, own, row ? Object.assign({ count: to - from + 1 }, from ? { ids: refs.slice((from - 1) * n, from * n), assembly: null } : {}) : { storeys: op.storeys.slice(from, to) }));
      }
      return out;
    }
    /**
     * The same for a step not yet made: its arguments step by step, each from the refs the step before it gave; null when it is not
     * too large or cannot be split. @param {string} tool @param {any} args @param {number} [most]
     * @returns {Array<(before: string[]) => any>|null}
     */
    function parts(tool, args, most = MOST) {
      const ids = Array.from(new Set((args && args.ids) || []));
      const step = Object.assign({}, args, { tool, ids });
      const list = copies(step) > most ? split(step, most) : null;
      return list && list.map((part, i) => (before) => {
        const { tool: _tool, refs: _refs, ...own } = part;
        return i && tool === 'array_elements' ? Object.assign(own, { ids: before.slice(-ids.length) }) : own;
      });
    }
    return { TOOL, REPEATED, MOST, gives, each, maker, item, fits, cost, gather, copies, split, parts };
  });
})();
