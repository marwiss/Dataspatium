// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The quantity list as a recipe on the model (PLAN 28.9, T6; B-106 C4): a take-off saved as a dataset from Analysera's tool Mängder
 * (analysis/model fromFile or fromGeometry) keeps what it was made from in its source: the model, the tool's settings (groups,
 * category, from the file's quantity sets or from the geometry) and the model file's SHA-256. When the model gets a new version the
 * list knows it is out of date (`state`), and `recount` takes the quantities again from the model as it is now, replays the steps the
 * person has added in Bearbeta (data/recipes, as an API table fetched again does) and keeps the list's id, name and log. Quantities
 * exported to a spreadsheet lose their version; this list does not. A schedule (analysis/schedule, K6) is kept and counted again the
 * same way, with its definition as the settings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/quantity-list', ['analysis/model', 'analysis/schedule', 'data/model', 'data/datasets', 'platform/components', 'ui/i18n'], (analysis, schedule, model, datasets, components, i18n) => {
    const TOOL = 'model:quantities';
    /** The tools whose tables are counted from a model and again when it changes: the quantity list and the schedule. */
    const TOOLS = [TOOL, schedule.TOOL];
    const t = (k, p) => i18n.t(k, p);

    /** True when a dataset is a quantity list or a schedule made from a model. @param {any} ds */
    const isList = (ds) => !!(ds && ds.source && ds.source.kind === 'derived' && TOOLS.includes(ds.source.tool) && ds.source.from);
    /** The SHA-256 of a model's file, or '' when it has none. @param {string} modelId */
    async function fingerprint(modelId) {
      const file = await model.original(modelId).catch(() => null);
      return file ? components.sha256Hex(file.bytes) : '';
    }
    /**
     * The settings kept: for a quantity list the two groups, the category and where the quantities come from; for a schedule its
     * definition as analysis/schedule checks it. @param {any} s @param {string} [tool]
     */
    const settingsOf = (s, tool = TOOL) => (tool === schedule.TOOL ? schedule.normalise(s)
      : { groups: (s.groups || []).filter(Boolean).slice(0, 2), category: String(s.category || ''), source: s.source === 'geometry' ? 'geometry' : 'file' });
    /** The take-off (or the schedule) of a model with the settings. @param {string} modelId @param {any} settings @param {string} [tool] */
    async function compute(modelId, settings, tool = TOOL) {
      if (tool === schedule.TOOL) return schedule.run(modelId, settings);
      const s = settingsOf(settings);
      return s.source === 'geometry' ? analysis.fromGeometry(modelId, { groups: s.groups, category: s.category }) : analysis.fromFile(modelId, { groups: s.groups, category: s.category });
    }
    /** The source a list keeps: the model, the tool, the settings and the model file's SHA-256 when it was counted. */
    async function sourceOf(modelId, settings, tool = TOOL) {
      return { kind: 'derived', from: modelId, tool, settings: settingsOf(settings, tool), sha256: await fingerprint(modelId), countedAt: new Date().toISOString() };
    }
    /** A column with its words, as the tool's table shows them. */
    const labelled = (c) => ({ name: c.name, type: c.type, label: c.label && c.label !== c.name ? c.label : (i18n.has('model.col.' + c.name) ? t('model.col.' + c.name) : c.name) });
    /**
     * A new quantity list (or, with the tool `model:schedule`, a schedule) from a model.
     * @param {string} modelId @param {any} settings @param {string} name @param {string} [tool]
     * @returns {Promise<any>} the new dataset's meta
     */
    async function create(modelId, settings, name, tool = TOOL) {
      const out = await compute(modelId, settings, tool);
      return datasets.create({ name, columns: out.columns.map(labelled), rows: out.rows, description: t(tool === schedule.TOOL ? 'schedule.description' : 'qlist.description'), source: await sourceOf(modelId, settings, tool) });
    }
    /**
     * Whether a list is as its model is now: the model (or null when it is gone) and whether the model's file has changed since the
     * list was counted. @param {any} ds the list
     */
    async function state(ds) {
      if (!isList(ds)) return null;
      const m = await datasets.get(ds.source.from).catch(() => null);
      if (!m) return { model: null, stale: false, gone: true };
      const now = await fingerprint(m.id);
      return { model: m, stale: !!now && now !== ds.source.sha256, gone: false };
    }
    /**
     * Count the list again from the model as it is now, replaying the person's steps; on a step that fails the list is as before.
     * @param {string} id the list @returns {Promise<{rows: number, steps: number}>}
     */
    async function recount(id) {
      const ds = await datasets.get(id);
      if (!isList(ds)) throw new Error(t('qlist.err.notlist'));
      const m = await datasets.get(ds.source.from).catch(() => null);
      if (!m) throw new Error(t('qlist.err.gone'));
      const recipes = await D.ensure(['bearbeta'], () => D.require('data/recipes'));
      const steps = await recipes.steps(id);
      const out = await compute(ds.source.from, ds.source.settings || {}, ds.source.tool);
      const before = await datasets.rebuild(id, { columns: out.columns.map(labelled), rows: out.rows, source: await sourceOf(ds.source.from, ds.source.settings || {}, ds.source.tool) });
      let done = 0;
      try {
        for (const step of steps) { await recipes.apply(id, step.op, step.params, { noUndo: true, noLog: true, ask: false }); done++; }
      } catch (err) {
        await datasets.replaceBytes(id, before, null);
        throw new Error(t('qlist.err.replay', { step: steps[done].description, message: (err && err.message) || String(err) }));
      }
      const handle = await datasets.ensureOpen(id);
      await datasets.appendLog(handle, 'refresh', { source: { kind: 'derived', connectorName: m.name }, rows: handle.meta.rowCount, steps: steps.length });
      await datasets.save(id);
      return { rows: handle.meta.rowCount, steps: steps.length };
    }
    return { TOOL, TOOLS, isList, fingerprint, settingsOf, compute, create, state, recount };
  });
})();
