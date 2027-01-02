// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which tools Analysera and Kontrollera have for a model, in their groups and with their names: known before the tools themselves
 * (ui/analysis/model-panel, the group analysera) have loaded, for the list of tools and the command palette (A7).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/model-tools', ['ui/base', 'data/model', 'data/country', 'data/ruleset-choice'], (base, model, country, choice) => {
    const { t, i18n } = base;
    const IFC_TOOLS = ['summary', 'board', 'quantities', 'road', 'areas', 'energy', 'building', 'list', 'schedule', 'climate', 'inventory', 'service', 'air', 'pressure', 'sound', 'electric', 'properties', 'entities', 'issues', 'validate', 'ids', 'clash', 'structure', 'psets', 'select', 'geometry', 'graph', 'runoff'];
    /** The tools that try the model against requirements: they open in Kontrollera, not in Analysera (B-143). */
    const CHECK_TOOLS = ['validate', 'ids', 'clash'];
    /** The tools of Analysera in groups (P-1324), as its list of tools has them. */
    const GROUPS = [['overview', ['summary', 'board', 'structure', 'entities', 'issues']], ['amounts', ['quantities', 'road', 'areas', 'list', 'schedule', 'geometry']],
      ['climate', ['energy', 'building', 'air', 'pressure', 'sound', 'electric', 'climate', 'inventory', 'service']], ['ground', ['runoff']], ['data', ['properties', 'psets', 'select', 'graph']]];
    /** The tools that rest on a country's rules, by the subject that tells. Without Swedish rules they have words of their own (B-289). */
    const RULED = { climate: 'climate', inventory: 'waste', energy: 'energy' };
    /** A tool's name, or what it is about ('about.'), as it is in the country in effect. @param {string} id @param {string} [what] */
    const toolText = (id, what = '') => {
      const key = 'model.tool.' + what + id; if (!RULED[id] || choice.ruledBy(RULED[id], 'SE')) return t(key);
      const own = choice.figures(RULED[id]).values && i18n.has(key + '.country') ? '.country' : '.plain'; return t(i18n.has(key + own) ? key + own : key);
    };
    /** The group a tool stands in, or '' for a check. @param {string} id @returns {string} */
    const groupOf = (id) => { const g = GROUPS.find(([, tools]) => tools.includes(id)); return g ? String(g[0]) : ''; };
    /** Whether a model has a road's or a railway's line, which the quantities along it need (analysis/road-quantities). @param {any} ds */
    const lined = (ds) => !!(ds && ds.model && (ds.model.types || []).some((/** @type {any} */ x) => x && x.name === 'IfcAlignment' && x.count > 0));
    const DXF_TOOLS = ['summary', 'quantities', 'entities'];
    /** The tools that have something to do for a model. @param {any} ds @returns {string[]} */
    const shownFor = (ds) => (model.isDxf(ds) ? DXF_TOOLS : IFC_TOOLS.filter((id) => country.shows('model-tool:' + id) && (id !== 'road' || lined(ds))));
    /** Analysera's tools for a model in their groups; a drawing's three need none. @param {any} ds @returns {Array<{id: string, label: string, tools: string[]}>} */
    function groupsFor(ds) {
      const list = shownFor(ds); if (model.isDxf(ds)) return [{ id: 'model', label: t('analysera.tabs.model'), tools: list }];
      return GROUPS.map(([id, tools]) => ({ id: String(id), label: t('model.toolgroup.' + id), tools: /** @type {string[]} */ (tools).filter((x) => list.includes(x)) })).filter((g) => g.tools.length);
    }
    return { CHECK_TOOLS, IFC_TOOLS, DXF_TOOLS, GROUPS, groupsFor, groupOf, toolText, lined, shownFor };
  });
})();
