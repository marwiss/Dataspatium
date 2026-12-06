// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The level of information need (LOIN, ISO 7817-1; PLAN 28 step 4, phase 5 of modelling) of an IDS file in the workspace: the
 * information need per object, for the file's purpose, milestone and author (the actor who asks), in the standard's three parts.
 * The alphanumeric part is the IDS specification's requirements, which the IDS check tries; the geometry (detail, dimensionality,
 * location, appearance and parametric behaviour) and the documentation are text in the IDS dataset's columns `geometri` and
 * `dokumentation`, which no file of IDS 1.0 has a place for and a person judges. What a model has achieved is the latest IDS check
 * of it against the same file (data/ifc-validation), per specification by its name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/loin', ['data/datasets', 'data/ifc-validation'], (datasets, validation) => {
    /** The IDS dataset's columns for LOIN's geometry and documentation (io/importers/ids gives them; older datasets get them when first written). */
    const COLUMNS = ['geometri', 'dokumentation'];

    /**
     * The information need of an IDS dataset: its info and per specification what it applies to, how many requirements, the
     * geometry and the documentation.
     * @param {string} idsId
     * `files` are the names an IDS check of the file is recorded under: its original's and the dataset's.
     * @returns {Promise<{name: string, files: string[], purpose: string, milestone: string, actor: string, specs: Array<{nr: number, name: string, applies: string, requirements: number, geometry: string, documentation: string}>}>}
     */
    async function needsOf(idsId) {
      const meta = await datasets.get(idsId);
      const info = (meta && meta.ids) || {};
      const cols = await datasets.columns(idsId);
      const at = (name) => cols.findIndex((c) => c.name === name);
      const rows = await datasets.query(idsId, { orderBy: at('nr') >= 0 ? 'nr' : undefined });
      const get = (row, name) => { const i = at(name); return i < 0 || row[i] === null || row[i] === undefined ? '' : String(row[i]); };
      let original = '';
      try { original = ((await D.require('data/dataset-files').list(idsId, 'original'))[0] || {}).name || ''; } catch (err) { D.log('loin', 'no original', err); }
      const files = [original, meta && meta.source && meta.source.fileName, meta && meta.name].filter(Boolean).map(String);
      return {
        name: (meta && meta.name) || '', files, purpose: String(info.purpose || ''), milestone: String(info.milestone || ''), actor: String(info.author || ''),
        specs: rows.map((row) => ({ nr: Number(get(row, 'nr')) || 0, name: get(row, 'namn'), applies: get(row, 'tillampning').split('\n').filter(Boolean).join('; '),
          requirements: Number(get(row, 'antal_krav')) || 0, geometry: get(row, 'geometri'), documentation: get(row, 'dokumentation') })),
      };
    }

    /**
     * What a model has achieved of the need: per specification the elements that pass and fail in the latest IDS check of the model
     * against this file (`ids.file` is one of `needs.files`), and its state: `met` (none fails), `unmet`, `none` (no element it
     * applies to) or `unchecked` (no check against this file, or the specification not in it).
     * @param {Awaited<ReturnType<typeof needsOf>>} needs @param {any} ids the result `validation.results(model).ids`
     * @returns {{checked: boolean, at: string, specs: Array<{nr: number, pass: number, fail: number, state: string}>}}
     */
    function achieved(needs, ids) {
      const checked = !!(ids && ids.at && needs.files.includes(String(ids.file || '')) && Array.isArray(ids.specifications));
      const byName = new Map(checked ? ids.specifications.map((s) => [String(s.name), s]) : []);
      return {
        checked, at: checked ? String(ids.at) : '',
        specs: needs.specs.map((s) => {
          const r = byName.get(s.name);
          if (!r) return { nr: s.nr, pass: 0, fail: 0, state: 'unchecked' };
          const pass = Number(r.pass) || 0; const fail = Number(r.fail) || 0;
          return { nr: s.nr, pass, fail, state: fail ? 'unmet' : pass ? 'met' : 'none' };
        }),
      };
    }

    /**
     * The need and what a model achieved, side by side, as a table for a new dataset (Spara som tabell).
     * @param {Awaited<ReturnType<typeof needsOf>>} needs @param {ReturnType<typeof achieved>} got @param {string} model the model's name
     * @returns {{columns: Array<{name: string, type: string}>, rows: any[][]}}
     */
    function tableOf(needs, got, model) {
      const columns = [['nr', 'integer'], ['specifikation', 'text'], ['galler', 'text'], ['syfte', 'text'], ['milstolpe', 'text'], ['aktor', 'text'],
        ['antal_krav', 'integer'], ['godkanda', 'integer'], ['underkanda', 'integer'], ['uppnatt', 'text'], ['geometri', 'text'], ['dokumentation', 'text'], ['modell', 'text']]
        .map(([name, type]) => ({ name, type }));
      const rows = needs.specs.map((s, i) => {
        const g = got.specs[i];
        return [s.nr, s.name || null, s.applies || null, needs.purpose || null, needs.milestone || null, needs.actor || null, s.requirements,
          g.state === 'unchecked' ? null : g.pass, g.state === 'unchecked' ? null : g.fail, D.t('loin.state.' + g.state), s.geometry || null, s.documentation || null, model || null];
      });
      return { columns, rows };
    }

    /**
     * The latest IDS check of a model, for `achieved`. @param {string} modelId @returns {Promise<any>}
     */
    async function idsResultOf(modelId) { return ((await validation.results(modelId)) || {}).ids || null; }

    return { COLUMNS, needsOf, achieved, tableOf, idsResultOf };
  });
})();
