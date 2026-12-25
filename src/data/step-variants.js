// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A step of Ändringar with other values (P-999): which of the steps have a value to vary, a height, a thickness, a length or a type,
 * and the whole change set with one of them. A tool whose steps belong together (Hus ur mått) writes on the first of them (`app.whole`)
 * what they were made from, so that a draft opened again still knows them as one (P-1378), and says how they are made from other values. A variant's step is checked by the write tools as any step; the steps after it stay as they are, so
 * a variant that numbers its elements otherwise is refused while others rest on them. Nothing here changes the change set. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/step-variants', [], () => {
    /** The steps with values to vary, and the values by their field: metres, degrees or a number. */
    const TOOLS = /^(create_(wall|slab|roof|dormer|element|opening|slab_opening|footings|coverings|existing_building|spaces)|edit_element|copy_elements|array_elements|transform_elements|change_type)$/;
    const UNITS = { length: 'm', width: 'm', height: 'm', depth: 'm', thickness: 'm', overhang: 'm', base: 'm', sill: 'm', setback: 'm', offset: 'm', dx: 'm', dy: 'm', dz: 'm', pitch: '°', angle: '°', count: '' };
    /** The most variants beside the step as it is. */
    const MOST = 4;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    /** @typedef {{key: string, unit: string, value: any, label?: string, options?: Array<{ref: any, name: string}>}} Value */
    /** @typedef {{title: string, values: Value[], make: (key?: string, v?: any) => {steps?: Array<{tool: string, args: any}>, data?: any, error?: string}}} Group make: the steps, with one value another when given, and what they are made from */
    /** The tools whose steps are one, by the name their first step's `app.whole` has: `groupOf(data)` gives the Group. */
    const MAKERS = /** @type {Record<string, string>} */ ({ house: 'ui/bearbeta/house-tool' });
    /** The groups by their first step, null for one whose steps are others now. @type {WeakMap<any, {ops: any[], group: Group|null}>} */
    const groups = new WeakMap();

    /** Writes on a step that it begins `n` steps one tool made as one, and from what. @param {any} op @param {string} tool a key of MAKERS @param {number} n @param {any} data plain values only, for the draft keeps them */
    function mark(op, tool, n, data) { op.app = Object.assign({}, op.app, { whole: { tool, n, data: JSON.parse(JSON.stringify(data)) } }); }

    const isPoint = (/** @type {any} */ p) => Array.isArray(p) && p.length >= 2 && p.slice(0, 2).every((x) => typeof x === 'number' && Number.isFinite(x));
    const lengthOf = (/** @type {any} */ op) => (/^(create_wall|edit_element)$/.test(op.tool) && isPoint(op.start) && isPoint(op.end) && !op.through ? tidy(Math.hypot(op.end[0] - op.start[0], op.end[1] - op.start[1])) : 0);
    /** The types an element of a step may have instead: those of the same kind that stand before the step. @param {any[]} ops @param {number} at @param {any[]} types */
    function typesFor(ops, at, types) {
      const own = types.find((x) => String(x.ref) === String(ops[at].type)); if (!own || !own.kind) return [];
      const before = new Set(ops.slice(0, at).map((x) => x.ref).filter(Boolean)); const roof = (/** @type {any} */ x) => x.predefined === 'ROOF' || x.kind === 'roof';
      return types.filter((x) => x.kind === own.kind && roof(x) === roof(own) && x.ref !== own.ref && (!/^new-/.test(String(x.ref)) || before.has(x.ref))).map((x) => ({ ref: x.ref, name: String(x.name || x.ref) }));
    }
    /** What one step has to vary. @param {any[]} ops @param {number} at @param {any[]} types @returns {Value[]} */
    function valuesOf(ops, at, types) {
      const op = ops[at]; if (!op || !TOOLS.test(op.tool)) return [];
      const typed = op.type !== undefined && op.type !== null; const out = /** @type {Value[]} */ ([]); const long = lengthOf(op);
      if (long) out.push({ key: 'length', unit: 'm', value: long });
      for (const [key, unit] of Object.entries(UNITS)) {
        if (key === 'length' && long) continue;
        // A type decides its elements' thickness, and a door's or window's size.
        if (typed && (key === 'thickness' || (op.tool === 'create_opening' && (key === 'width' || key === 'height')))) continue;
        if (typeof op[key] === 'number' && Number.isFinite(op[key]) && !(op[key] === 0 && /^(dx|dy|dz|angle)$/.test(key))) out.push({ key, unit, value: op[key] });
      }
      if (typed) { const options = typesFor(ops, at, types); const own = types.find((x) => String(x.ref) === String(op.type)); if (options.length) out.push({ key: 'type', unit: '', value: op.type, label: String((own && own.name) || op.type), options }); }
      return out;
    }
    /**
     * The steps that have something to vary, in their order; steps made together by one tool are one, as long as all of them stand.
     * @param {any[]} ops @param {any[]} [types] the types the steps may take, {ref, kind, name, predefined}
     * @returns {Array<{at: number, count: number, title: string, group: Group|null, values: Value[]}>} title: the group's own, else ''
     */
    function sources(ops, types = []) {
      const out = [];
      for (let i = 0; i < (ops || []).length; i++) {
        const group = groupAt(ops, i);
        if (group) { const count = ops[i].app.whole.n; out.push({ at: i, count, title: group.title, group, values: group.values }); i += count - 1; continue; }
        const values = valuesOf(ops, i, types); if (values.length) out.push({ at: i, count: 1, title: '', group: null, values });
      }
      return out;
    }
    const refsIn = (/** @type {any} */ op) => (op.refs ? op.refs.length : op.ref ? 1 : 0);
    const refsOf = (/** @type {any} */ op) => op.refs || (op.ref ? [op.ref] : []);
    /** A step's arguments, or what a tool gave as them, with another value. @param {any} args @param {string} key @param {any} v */
    function withValue(args, key, v) {
      const out = Object.assign({}, args);
      if (key === 'type') { out.type = v; if ('thickness' in out) out.thickness = null; return out; }
      if (key !== 'length' || !isPoint(args.start)) { out[key] = v; return out; }
      const [a, b] = [args.start, args.end]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      out.end = [tidy(a[0] + (b[0] - a[0]) * v / l), tidy(a[1] + (b[1] - a[1]) * v / l)]; return out;
    }
    const argsOf = (/** @type {any} */ op) => { const out = Object.assign({}, op); for (const k of ['tool', 'ref', 'refs', 'app']) delete out[k]; return out; };
    /** Steps made by the write tools after others, which are left alone. @param {any[]} before @param {Array<{tool: string, args: any}>} steps @param {any} app */
    function madeAfter(before, steps, app) {
      const writeTools = D.require('ai/write-tools'); const trial = { datasetId: '', ops: before.slice(), refs: before.reduce((n, op) => n + refsIn(op), 0) };
      const refs = /** @type {any[]} */ ([]); let last = /** @type {string[]} */ ([]);
      for (const step of steps) {
        const said = writeTools.call(trial, step.tool, typeof step.args === 'function' ? step.args(refs, last) : step.args, app);
        if (said.error) return { error: String(said.error) };
        refs.push(said.ref || null); last = said.refs || [];
      }
      return { ops: trial.ops.slice(before.length) };
    }
    /** The group a step begins, when the steps after it still are those its tool makes; read once for the same steps. @param {any[]} ops @param {number} i @returns {Group|null} */
    function groupAt(ops, i) {
      const whole = ops[i] && ops[i].app && ops[i].app.whole; if (!whole || !Object.prototype.hasOwnProperty.call(MAKERS, whole.tool) || !(whole.n > 0) || i + whole.n > ops.length) return null;
      const mine = ops.slice(i, i + whole.n); const had = groups.get(ops[i]);
      if (had && had.ops.every((x, k) => mine[k] === x)) return had.group;
      let group = /** @type {Group|null} */ (null);
      try {
        const plain = (/** @type {any[]} */ list) => JSON.stringify(list.map((op) => Object.assign({}, op, { app: undefined })));
        const own = D.require(MAKERS[whole.tool]).groupOf(whole.data); const made = own.make(); const again = made.steps ? madeAfter(ops.slice(0, i), made.steps, null) : {};
        if (again.ops && plain(again.ops) === plain(mine)) group = own;
      } catch (err) { D.log('step-variants', 'the steps are not known as one', err); }
      groups.set(ops[i], { ops: mine, group }); return group;
    }
    /**
     * The change set's steps with a source's value another. @param {{datasetId: string, ops: any[]}} cs never changed
     * @param {{at: number, count: number, group: Group|null}} source @param {string} key @param {any} v
     * @returns {{ops?: any[], error?: string}}
     */
    function variant(cs, source, key, v) {
      const old = cs.ops.slice(source.at, source.at + source.count); const before = cs.ops.slice(0, source.at);
      const one = source.group ? null : old[0]; const made = source.group ? source.group.make(key, v) : { steps: [{ tool: one.tool, args: withValue(argsOf(one), key, v) }] };
      if (made.error || !made.steps) return { error: made.error || '' };
      const app = old[0].app ? Object.assign({}, old[0].app) : undefined; if (app) delete app.whole;
      const got = madeAfter(before, made.steps, app); if (!got.ops) return { error: got.error || '' };
      const next = got.ops; if (made.data) mark(next[0], old[0].app.whole.tool, next.length, made.data); const after = cs.ops.slice(source.at + source.count);
      const same = JSON.stringify(next.flatMap(refsOf)) === JSON.stringify(old.flatMap(refsOf));
      if (!same && after.length) return { error: D.t('variants.err.after') };
      return { ops: before.concat(next, after) };
    }
    /** The numbers a person wrote, apart by semicolons or spaces, with a decimal comma or point; each once. @param {string} text @returns {{list: number[], wrong: string}} */
    function numbers(text) {
      const list = /** @type {number[]} */ ([]); let wrong = '';
      for (const raw of String(text || '').split(/[;\s]+/)) {
        const x = raw.replace(/,$/, '').replace(',', '.'); if (!x) continue;
        if (!/^[-+\u2212]?(\d+\.?\d*|\.\d+)$/.test(x)) { wrong = wrong || raw; continue; }
        const v = Number(x.replace('\u2212', '-')); if (!list.includes(v)) list.push(v);
      }
      return { list, wrong };
    }
    return { MOST, mark, sources, variant, numbers, withValue };
  });
})();
