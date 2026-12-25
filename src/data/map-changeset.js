// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A change set in a map layer or a table with places (P-537): the edits the AI proposes there (ai/map-tools), as data/plan-edit's
 * plan_changeset is for a comprehensive plan. It holds only the table's own hand edits (add_row, edit_cell, delete_row), is tried on
 * a copy of the dataset first (`tryChanges`) and, once approved, applied as the one step map_changeset: one entry in the log with
 * its provenance and one undo, whose inverse is every step's own, taken in turn on a copy and run backwards.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/map-changeset', ['data/operations', 'data/datasets', 'data/plan-edit'], (ops, datasets, planEdit) => {
    const t = (key, params) => D.t(key, params);
    const OP = 'map_changeset';
    /** The edits a change set may hold, and nothing else. */
    const STEPS = ['add_row', 'edit_cell', 'delete_row'];
    /** The steps [{op, params}] from JSON or a list, each one of STEPS. @param {any} v @returns {Array<{op: string, params: Record<string, any>}>} */
    function stepsOf(v) {
      let list = v;
      if (typeof v === 'string') { try { list = JSON.parse(v); } catch (_e) { list = null; } }
      if (!Array.isArray(list)) throw new Error(t('plan.edit.err.steps'));
      return list.map((s, i) => {
        if (!s || typeof s !== 'object' || !STEPS.includes(s.op) || !s.params || typeof s.params !== 'object') throw new Error(t('plan.edit.err.step', { n: i + 1 }));
        return { op: s.op, params: Object.assign({}, s.params) };
      });
    }
    /** The trial of data/plan-edit, where a step that met no row has failed too. */
    async function trial(engine, columns, steps) {
      const done = await planEdit.trial(engine, columns, steps);
      return done.map((d, i) => (d.ok && !(d.result && Number(d.result.rows) > 0) ? { op: d.op, ok: false, error: t('op.err.rowid', { rowid: String(steps[i].params.rowid) }) } : d));
    }
    const words = (p) => { const list = stepsOf(p.steps); return `${t('op.' + OP)}: ${STEPS.map((op) => [op, list.filter((s) => s.op === op).length]).filter((x) => x[1]).map((x) => `${t('op.' + x[0])} (${x[1]})`).join(', ')}`; };
    ops.define({
      id: OP, group: 'rows', manualPreview: true, internal: true,
      params: [{ name: 'steps', type: 'lines', required: true }, { name: 'provenance', type: 'lines' }],
      async inverse(ctx, p) {
        const done = await trial(ctx.engine, ctx.columns, stepsOf(p.steps));
        const bad = done.find((d) => !d.ok);
        if (bad) throw new Error(bad.error);
        return { op: OP, params: { steps: JSON.stringify(done.map((d) => d.inverse).reverse()) } };
      },
      async apply(ctx, p) {
        const steps = stepsOf(p.steps); let rows = 0;
        for (const s of steps) { const r = await ops.get(s.op).apply(ctx, s.params); rows += Number(r && r.rows) || 0; }
        return { rows, steps: steps.length };
      },
      toSQL: (p) => ['-- ' + words(p)],
      toR: (p) => '# ' + words(p),
    });

    /** Try a change set on a copy of the dataset: per step whether it runs, else its error. The dataset is not touched. @param {string} id @param {any} steps */
    async function tryChanges(id, steps) {
      const handle = await datasets.ensureOpen(id);
      return (await trial(handle.engine, handle.columns, stepsOf(steps))).map((d) => (d.ok ? { op: d.op, ok: true } : { op: d.op, ok: false, error: d.error }));
    }
    /** A change set made one step of the dataset's log, saved at once. @param {string} id @param {any} steps @param {Record<string, any>} [provenance] */
    async function applyChanges(id, steps, provenance) {
      const result = await D.require('data/recipes').apply(id, OP, { steps: JSON.stringify(stepsOf(steps)), provenance: JSON.stringify(provenance || {}) });
      await datasets.flushSaves();
      return result;
    }
    return { OP, STEPS, stepsOf, tryChanges, applyChanges, undo: planEdit.undo };
  });
})();
