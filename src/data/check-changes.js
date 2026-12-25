// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks before and after a change of a model (P-822): the checks the person has chosen for its new versions (data/version-watch),
 * else all that every model has, run by data/version-checks on the model and on a changed file of it, finding by finding: those that came,
 * those that went and those that stay. A finding is a check's rule and the element by its GlobalId, or by its STEP id, which a change set
 * keeps. The changed file is read as a dataset that is never listed or saved (data/model `use`), so that every check reads it as it reads
 * a model, also a check added later. Nothing is kept with the model and nothing is changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/check-changes', ['data/version-watch', 'data/version-checks', 'data/datasets', 'data/model', 'analysis/model-health', 'ui/i18n'], (watch, checks, datasets, model, health, i18n) => {
    /**
     * @typedef {{key: string, id: number|null, name: string, text: string}} Finding
     * @typedef {{id: string, severity: string, items: Finding[], capped: boolean}} Group a rule of a check with its findings; id '' for a check without rules of its own
     */
    /** The elements of an open model, {id: [guid, class, name, storey]}. @param {string} datasetId @returns {Promise<Map<number, string[]>>} */
    async function elementsOf(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId);
      const r = await engine.exec('select id, guid, typ, namn, vaning from data');
      return new Map((r[0] ? r[0].values : []).map((x) => [Number(x[0]), x.slice(1).map((v) => String(v || ''))]));
    }
    /** What a design check found in an element, where its text has no numbers. @param {any} c @param {any} x */
    const plainWords = (c, x) => { const key = `designcheck.${c.id}.${x.detail}`; return x.detail && i18n.has(key) ? i18n.t(key) : ''; };
    /** What a check gave, as groups of findings. @param {string} check @param {any} r `answer`'s @param {Map<number, string[]>} elements @returns {Group[]} */
    function groupsOf(check, r, elements) {
      const nameOf = (id) => { const e = elements.get(id); return e ? [e[1], e[2], e[3]].filter(Boolean).join(' · ') : '#' + id; };
      const who = (id) => { const e = elements.get(id); return e && e[0] ? e[0] : '#' + id; };
      /** The same finding twice in an element is two. @param {Finding[]} items */
      const apart = (items) => { const seen = new Map(); for (const x of items) { const n = (seen.get(x.key) || 0) + 1; seen.set(x.key, n); if (n > 1) x.key += '|' + n; } return items; };
      if (check === 'health' || check === 'design') {
        const say = check === 'health' ? health.detailOf : D.require('analysis/design-checks').detailOf || plainWords;
        return r.checks.filter((c) => c.status === 'fail' || c.status === 'info').map((c) => {
          const told = new Map(c.examples.filter((x) => x.id !== null).map((x) => [Number(x.id), x]));
          const items = c.ids.map(Number).map((id) => ({ key: who(id), id, name: nameOf(id), text: told.has(id) ? String(say(c, told.get(id)) || '') : '' }));
          // Something the whole model lacks has no element; a design finding without one of its own is told by its rooms.
          if (check === 'health') for (const x of c.examples) if (x.id === null) items.push({ key: 'model|' + (x.detail || ''), id: null, name: '', text: String(say(c, x) || '') });
          return { id: c.id, severity: c.severity, items: apart(items), capped: c.count > items.length };
        });
      }
      const at = (name) => r.columns.findIndex((c) => c.name === name);
      const byGuid = new Map(); for (const [id, e] of elements) if (e[0]) byGuid.set(e[0], id);
      const cell = (row, name) => { const i = at(name); return i < 0 || row[i] === null || row[i] === undefined ? '' : String(row[i]); };
      if (check === 'schema') {
        const items = r.rows.map((row) => {
          const id = cell(row, 'id') ? Number(cell(row, 'id')) : null;
          return { key: [cell(row, 'regel'), cell(row, 'attribut'), cell(row, 'guid') || (id === null ? '' : '#' + id)].join('|'), id, name: id === null ? '' : elements.has(id) ? nameOf(id) : [cell(row, 'typ'), '#' + id].filter(Boolean).join(' '), text: cell(row, 'meddelande') };
        });
        return items.length ? [{ id: '', severity: 'major', items: apart(items), capped: Number(r.total) > items.length }] : [];
      }
      const items = r.rows.filter((row) => cell(row, 'status') === 'underkänd').map((row) => {
        const guid = cell(row, 'guid'); const id = byGuid.has(guid) ? byGuid.get(guid) : null;
        return { key: [cell(row, 'specifikation'), cell(row, 'krav'), guid].join('|'), id, name: id === null ? guid : nameOf(id), text: [cell(row, 'specifikation'), cell(row, 'krav'), cell(row, 'orsak')].filter(Boolean).join(': ') };
      });
      return items.length ? [{ id: '', severity: 'major', items: apart(items), capped: false }] : [];
    }
    /** The checks of a model as it is, one after the other. @param {string} datasetId @param {string[]} list @returns {Promise<Record<string, {groups: Group[], error: string, python: number, name: string}>>} */
    async function take(datasetId, list) {
      const elements = await elementsOf(datasetId); const out = {};
      for (const check of list) {
        try { const r = await checks.answer(check, datasetId); out[check] = { groups: groupsOf(check, r, elements), error: '', python: (r.summary && r.summary.python) || 0, name: r.name || '' }; } catch (err) { out[check] = { groups: [], error: String((err && err.message) || err), python: 0, name: '' }; }
      }
      return out;
    }
    /**
     * Two takes against each other. @param {Awaited<ReturnType<typeof take>>} before @param {Awaited<ReturnType<typeof take>>} after
     * @returns {{came: number, gone: number, stays: number, checks: Array<{check: string, name: string, error: string, python: number, groups: Array<{id: string, severity: string, came: Finding[], gone: Finding[], stays: number, capped: boolean}>}>}}
     */
    function against(before, after) {
      const sum = { came: 0, gone: 0, stays: 0 };
      const list = Object.keys(after).map((check) => {
        const a = before[check] || { groups: [], error: '', python: 0, name: '' }; const b = after[check]; const error = b.error || a.error;
        const one = { check, name: b.name || a.name, error, python: b.python, groups: /** @type {any[]} */ ([]) };
        // A check that failed on one side says nothing of what came or went.
        if (error) return one;
        for (const id of new Set(b.groups.concat(a.groups).map((g) => g.id))) {
          const was = a.groups.find((g) => g.id === id); const is = b.groups.find((g) => g.id === id);
          const old = new Set(was ? was.items.map((x) => x.key) : []); const now = new Set(is ? is.items.map((x) => x.key) : []);
          const g = { id, severity: (is || /** @type {Group} */ (was)).severity, came: is ? is.items.filter((x) => !old.has(x.key)) : [], gone: was ? was.items.filter((x) => !now.has(x.key)) : [], stays: is ? is.items.filter((x) => old.has(x.key)).length : 0, capped: !!((is && is.capped) || (was && was.capped)) };
          sum.came += g.came.length; sum.gone += g.gone.length; sum.stays += g.stays;
          one.groups.push(g);
        }
        return one;
      });
      return Object.assign(sum, { checks: list });
    }

    /** The latest take of a model as it is, for the next preview of the same file. */
    let kept = { key: '', take: /** @type {any} */ (null) };
    /**
     * The checks of a model against those of a changed file of it. @param {string} datasetId @param {Uint8Array} bytes the changed file
     * @param {string[]} [only] these checks instead of the chosen ones
     * @returns {Promise<ReturnType<typeof against> & {known: Set<number>}>} known: the elements the model has now
     */
    async function compare(datasetId, bytes, only) {
      const meta = await datasets.get(datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const line = watch.lineOf(await watch.lines(), meta);
      const list = only || (line && line.checks.length ? line.checks : checks.CHECKS);
      await datasets.ensureOpen(datasetId);
      const key = [datasetId, datasets.contentMarker(datasetId), list.join()].join('|');
      const before = kept.key === key ? kept.take : await take(datasetId, list);
      if (key === [datasetId, datasets.contentMarker(datasetId), list.join()].join('|')) kept = { key, take: before };
      const after = await model.createIfcDataset({ name: meta.name, fileName: (meta.model && meta.model.file) || 'model.ifc', bytes, use: (id) => take(id, list) });
      return Object.assign(against(before, after), { known: new Set((await elementsOf(datasetId)).keys()) });
    }
    return { groupsOf, against, compare };
  });
})();
