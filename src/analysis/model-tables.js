// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tables of a model that the model tools of Analysera show and the commands analysis.* answer (P-2783): the areas, the quantity
 * list, a schedule from its definition, the values of a property or how far all are filled in, the issues of a saved table, and the
 * quantities along a line with what is said of them. Each gives {columns, rows, note} from the module that reckons it. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/model-tables', ['analysis/model', 'analysis/areas', 'analysis/area-measure', 'analysis/quantity-list', 'analysis/schedule', 'data/issues', 'data/ruleset-choice', 'ui/i18n'], (analysis, areas, areaMeasure, quantityList, schedule, issues, choice, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const n = (/** @type {number} */ v) => i18n.formatNumber(v);
    /** The columns of issues with a list of the project's, whose default values are shown in words while the rows keep them as they are (P-2473). */
    const BCF_LISTS = ['topic_status', 'topic_type', 'priority'];

    /** The ways to sum the areas in the country in effect: the site plan's summary only where the Swedish rules hold, the German living area only where its do. */
    const areaWays = () => ['storeys', 'rooms', 'measured', 'measuredRooms'].concat(choice.ruledBy('area', 'SE') ? ['summary'] : [], choice.ruledBy('area', 'DE') ? ['living'] : []);
    /** @param {string} id @param {string} by one of areaWays() @param {string} [assume] 'warm' or 'none': what a room without a temperature is, when measured */
    async function areasTable(id, by, assume = 'warm') {
      if (by === 'summary') {
        const list = await D.require('data/datasets').list(); const out = await D.ensure(['kontrollera'], () => D.require('ui/kinds/site-plan-sheet').areasFor({ id }, list));
        return Object.assign(out, { note: t('areas.sum.note'), rules: choice.stamp(['area']) });
      }
      if (by === 'living') {
        const living = D.require('analysis/living-area'); const got = living.reckon((await areaMeasure.measure(id, { living: true })).rooms);
        return Object.assign(living.tableOf(got, t), { note: living.noteOf(got, t, n) });
      }
      if (by.startsWith('measured')) {
        const got = await areaMeasure.measure(id, { assume });
        return Object.assign(areaMeasure.tableOf(got, by, t), { note: areaMeasure.noteOf(got, t, n) }, choice.ruledBy('area', 'SE') ? { rules: choice.stamp(['area']) } : {});
      }
      const got = await areas.areasOf(id);
      return Object.assign(areas.tableOf(got, by, t), { note: got.rooms.length ? t(choice.ruledBy('area', 'SE') ? 'areas.note' : 'areas.note.plain', { n: n(got.rooms.length) }) : t('areas.none') });
    }

    /** Every quantity name of the file. @param {string} id */
    async function listTable(id) {
      const out = /** @type {any} */ (await analysis.quantityList(id));
      return Object.assign(out, { note: (out.rows.length ? t('model.list.note') : t('model.source.file.none')) + (out.provisions ? ' ' + t('coverage.provisions', { n: n(out.provisions) }) : '') });
    }

    /** A schedule from its definition as JSON. @param {any} ds @param {string} text */
    async function scheduleTable(ds, text) {
      const out = /** @type {any} */ (await quantityList.compute(ds.id, text, schedule.TOOL));
      // Nothing found with a class named: as in IDS it stands for itself alone, which a wider class such as IfcElement does not show (P-2884).
      const named = out.elements || (out.coverage && out.coverage.provisions) ? [] : (out.definition.applicability || []).flatMap((/** @type {any} */ f) => { const v = f.entity && f.entity.name; return typeof v === 'string' ? [v] : (v && v.enumeration) || []; });
      return Object.assign(out, { note: t('schedule.note', { n: n(out.elements), rows: n(out.rows.length) }) + (named.length ? ' ' + t('schedule.note.exact', { list: named.join(', ') }) : ''), name: `${ds.name}: ${out.definition.name || t('model.tool.schedule')}` });
    }
    /** One of the app's schedules as JSON. @param {string} name a key of schedule.TEMPLATES */
    const templateText = (name) => JSON.stringify(schedule.compact(schedule.template(name)), null, 2);

    /** The issues of a saved table, counted. @param {any} table its record @param {string[]} groups of issues.SUMMARY_GROUPS */
    async function issuesTable(table, groups) {
      const out = /** @type {any} */ (await issues.summary(table.id, groups));
      out.columns = out.columns.map((/** @type {any} */ c, /** @type {number} */ i) => Object.assign({}, c, { label: t(issues.SUMMARY_GROUPS.includes(c.name) ? 'issues.field.' + c.name : 'model.issues.col.' + c.name) },
        BCF_LISTS.includes(c.name) ? { said: new Map(out.rows.map((/** @type {any[]} */ r) => [r[i], D.require('data/bcf-words').word(c.name, r[i], out.rows.map((/** @type {any[]} */ x) => x[i]))])) } : {}));
      return Object.assign(out, { note: t('model.issues.note', { name: table.name }) });
    }
    return { areaWays, areasTable, listTable, scheduleTable, templateText, issuesTable };
  });
})();
