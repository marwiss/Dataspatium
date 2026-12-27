// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A quantity list against the version before (P-238): what differs between two tables of the same form, one line per group and
 * measure with the value then, the value now and the difference. The groups are the text columns the tables share, the measures
 * their numbers. `against` compares a model's take-off with a saved version of it or with another model of the workspace, in
 * Analysera's tool Mängder; analysis/quantity-list keeps the difference from the count before when a list is counted again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/quantity-diff', ['ui/i18n'], (i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** Less than this is rounding. */
    const EPS = 0.0015;
    const isNumber = (type) => type === 'number' || type === 'integer';
    const round = (v) => Math.round(v * 1000) / 1000;
    const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

    /**
     * @param {{columns: any[], rows: any[][]}} then @param {{columns: any[], rows: any[][]}} now
     * @returns {{columns: any[], rows: any[][], counts: {added: number, gone: number, changed: number}, comparable: boolean}} the groups
     *   that are new, gone or changed, in the order of the table now; not `comparable` when the two share no measure
     */
    function compare(then, now) {
      const at = (table) => new Map(table.columns.map((c, i) => [c.name, i]));
      const a = at(then); const b = at(now);
      const keys = now.columns.filter((c) => !isNumber(c.type) && a.has(c.name));
      const measures = now.columns.filter((c) => isNumber(c.type) && a.has(c.name));
      const byKey = (table, index) => {
        const out = new Map();
        for (const r of table.rows) {
          const key = keys.map((c) => { const v = r[index.get(c.name)]; return v === null || v === undefined ? '' : String(v); });
          // Two rows of one key (a list a person has changed) are told apart by their order.
          let id = JSON.stringify(key); for (let n = 2; out.has(id); n++) id = JSON.stringify(key.concat('\u0000' + n));
          out.set(id, { key, row: r });
        }
        return out;
      };
      const before = byKey(then, a); const after = byKey(now, b);
      const rows = []; const counts = { added: 0, gone: 0, changed: 0 };
      const lines = (kind, key, was, is) => {
        const found = [];
        for (const m of measures) {
          const x = was ? num(was[a.get(m.name)]) : null; const y = is ? num(is[b.get(m.name)]) : null;
          const d = (y || 0) - (x || 0);
          if ((x === null) === (y === null) && Math.abs(d) < EPS) continue;
          if (kind !== 'changed' && Math.abs(d) < EPS) continue;
          found.push([...key, t('quantitydiff.' + kind), m.label || m.name, x, y, round(d), x ? Math.round((1000 * d) / Math.abs(x)) / 10 : null]);
        }
        if (found.length || kind !== 'changed') counts[kind]++;
        rows.push(...found);
      };
      for (const [id, y] of after) { const x = before.get(id); lines(x ? 'changed' : 'added', y.key, x ? x.row : null, y.row); }
      for (const [id, x] of before) if (!after.has(id)) lines('gone', x.key, x.row, null);
      const col = (name, type) => ({ name, type, label: t('quantitydiff.col.' + name) });
      return {
        columns: keys.map((c) => ({ name: c.name, type: 'text', label: c.label || c.name })).concat([col('andring', 'text'), col('mangd', 'text'), col('forra', 'number'), col('nu', 'number'), col('skillnad', 'number'), col('procent', 'number')]),
        rows, counts, comparable: measures.length > 0,
      };
    }
    /** What `compare` found, in one line. @param {{counts: {added: number, gone: number, changed: number}}} diff @returns {string} */
    function summary(diff) {
      const c = diff.counts;
      if (!c.added && !c.gone && !c.changed) return t('quantitydiff.same');
      return t('quantitydiff.summary', { changed: i18n.formatNumber(c.changed), added: i18n.formatNumber(c.added), gone: i18n.formatNumber(c.gone) });
    }
    /** One line of the difference in words, for a card. @param {any[]} row @returns {string} */
    function line(row) {
      const [mangd, forra, nu, skillnad] = row.slice(-5, -1);
      const n = (v) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: 3 }));
      return t('quantitydiff.line', { name: row.slice(0, -6).filter(Boolean).join(' · ') || t('quantitydiff.all'), measure: mangd, then: n(forra), now: n(nu), diff: (skillnad > 0 ? '+' : '') + n(skillnad) });
    }

    /**
     * A model's take-off against another version's. A saved version is read from its own file, so both sides are then the quantities
     * of the files' quantity sets; another model is counted as this one is.
     * @param {string} modelId @param {{datasetId: string, snapshot?: number}} ref as data/model-diff's choices give them
     * @param {{groups: string[], category?: string, source?: string}} settings
     * @returns {Promise<any>} `compare`'s answer, with `fromFile` true when the file's quantities were taken instead of those asked for
     */
    async function against(modelId, ref, settings) {
      const [analysis, lists] = await D.ensure(['draw'], () => [D.require('analysis/model'), D.require('analysis/quantity-list')]);
      const labelled = (out) => ({ columns: out.columns.map((c) => ({ name: c.name, type: c.type, label: c.label && c.label !== c.name ? c.label : i18n.has('model.col.' + c.name) ? t('model.col.' + c.name) : c.name })), rows: out.rows });
      const options = { groups: (settings.groups || []).filter(Boolean), category: settings.category };
      if (!ref.snapshot) {
        const count = (id) => lists.compute(id, settings);
        return Object.assign(compare(labelled(await count(ref.datasetId)), labelled(await count(modelId))), { fromFile: false });
      }
      const other = await D.ensure(['comparing'], () => D.require('data/model-diff')).then((m) => m.openOther(ref));
      try {
        return Object.assign(compare(labelled(await analysis.fromFile(modelId, Object.assign({ engine: other.engine }, options))), labelled(await analysis.fromFile(modelId, options))), { fromFile: (settings.source || 'file') !== 'file' });
      } finally { other.release(); }
    }
    return { compare, summary, line, against };
  });
})();
