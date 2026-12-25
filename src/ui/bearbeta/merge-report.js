// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the merge of a model and its linked models (Slå ihop till en fil, the core's merge_models since 1.56.0) tells beyond the
 * objects added: the materials, material sets, types and classifications merged by name and content, those of one name and
 * different content, which were both kept, and the structural loads in global axes that could not be turned with their model. And,
 * before the new model is made, what the linked files say that the merged file does not (lost, P-1911), and what the model itself said that
 * a linked file's replaces (lost_base, P-2230), each value of a property set by itself since the core's 1.122.0. A unit that a file did
 * not name and got from the other is told too (units_taken, 1.125.0, P-770).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/merge-report', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    const KINDS = ['materials', 'material_sets', 'types', 'classifications'];
    /** The most rows of a list drawn; the rest are counted. */
    const SHOWN = 200;
    /** A list folded behind its heading, unfolded when it is short. @param {string} key @param {string} head @param {string[]} rows */
    function fold(key, head, rows) {
      return h('details', { class: 'dm-more', 'data-merge-list': key, 'data-merge-count': String(rows.length), open: rows.length <= 5 ? true : null }, h('summary', { text: head }),
        h('ul', { class: 'dm-list dm-small' }, rows.slice(0, SHOWN).map((x) => h('li', { text: x }))), rows.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(rows.length - SHOWN) }) }) : null);
    }
    /**
     * @param {any} report merge_models' @param {string[]} names the linked files' names, in the report's order @param {string} [host] the model's own name
     * @returns {HTMLElement|null} null when there is nothing to tell
     */
    function create(report, names, host = '') {
      const inputs = (report && report.inputs) || []; const conflicts = (report && report.named_conflicts) || [];
      const n = i18n.formatNumber;
      const merged = KINDS.map((k) => [k, inputs.reduce((sum, x) => sum + (Number(x[k + '_merged']) || 0), 0)]).filter(([, c]) => c);
      const loads = inputs.flatMap((x, i) => ((x.loads && x.loads.not_turned) || []).map((l) => Object.assign({ file: names[i] || '' }, l)));
      // Who answers for a file's elements in the merged model (core 1.58.0), but for one that answers for the whole already.
      const parties = inputs.flatMap((x, i) => (x.parties || []).filter((p) => !p.base && p.elements).map((p) => Object.assign({ file: names[i] || '' }, p)));
      const taken = [[host, report && report.units_taken]].concat(inputs.map((x, i) => [names[i] || '', x.units_taken])).flatMap(([name, kinds]) => Object.keys(kinds || {}).map((kind) => ({ name, kind, held: !!kinds[kind].held })));
      const untried = (report && report.untried) || []; // what the core could not check of the merged file (core 1.146.1)
      if (!merged.length && !conflicts.length && !loads.length && !parties.length && !taken.length && !untried.length) return null;
      const fileOf = (c) => names[Number(c.input) - 1] || '';
      return h('div', { class: 'dm-stack-sm', 'data-merge-report': '' },
        ...untried.map((x) => h('p', { class: 'dm-warn dm-small', 'data-merge-untried': x, text: t('model.federation.merge.untried.' + x) })),
        merged.length ? h('p', { 'data-merge-named': merged.map(([k, c]) => `${k}:${c}`).join(' '), text: t('model.federation.merge.named.done', { list: merged.map(([k, c]) => t('model.federation.merge.named.' + k, { n: n(Number(c)) })).join(', ') }) }) : null,
        conflicts.length ? fold('conflicts', t('model.federation.merge.named.conflicts', { n: n(conflicts.length) }), conflicts.map((c) => t('model.federation.merge.named.conflict', { name: c.name || c.ifc_class, cls: c.ifc_class, file: fileOf(c), differs: (Array.isArray(c.differs) ? c.differs : [c.differs]).filter(Boolean).join(', ') }) + (c.resolution === 'base' ? ' ' + t('model.federation.merge.named.base') : ''))) : null,
        taken.length ? h('ul', { class: 'dm-list dm-small', 'data-merge-units-taken': String(taken.length) }, taken.map((x) => h('li', { class: x.held ? 'dm-warn' : null, text: t('model.federation.merge.taken' + (x.held ? '.held' : ''), { name: x.name, kind: t('model.federation.merge.unitless.' + x.kind) }) }))) : null,
        parties.length ? h('ul', { class: 'dm-list dm-small', 'data-merge-parties': String(parties.length) }, parties.map((p) => h('li', { text: t('model.federation.merge.party', { organization: p.organization || '–', n: n(Number(p.elements)), file: p.file }) }))) : null,
        loads.length ? h('div', { class: 'dm-stack-xs' }, h('p', { class: 'dm-warn dm-small', text: t('model.federation.merge.loads.help') }),
          fold('loads', t('model.federation.merge.loads', { n: n(loads.length) }), loads.map((l) => `${l.file}: ${l.name || l.global_id} (${l.ifc_class}). ${i18n.has('model.federation.merge.loads.' + l.why) ? t('model.federation.merge.loads.' + l.why) : l.message}`))) : null);
    }
    const LOST = { IfcRelContainedInSpatialStructure: 'place', IfcRelDefinesByType: 'type', IfcRelAssociatesMaterial: 'material', IfcRelDefinesByProperties: 'properties', IfcRelAssociatesClassification: 'classification', IfcRelFillsElement: 'opening' };
    /**
     * What the files say that the merged file does not: each object, what it was related to or a property's value, and what holds instead.
     * @param {any} report merge_models' @param {string[]} names the linked files' names, in the report's order @param {string} [host] the model's own name
     * @returns {HTMLElement|null} null when everything came along
     */
    function lost(report, names, host = '') {
      const inputs = (report && report.inputs) || []; const rows = inputs.flatMap((x, i) => (x.lost || []).map((l) => Object.assign({ file: names[i] || '' }, l)));
      const own = inputs.flatMap((x) => (x.lost_base || []).map((l) => Object.assign({ file: host }, l)));
      if (!rows.length && !own.length) return null;
      const value = (v) => (v === null || v === undefined || v === '' ? '–' : Array.isArray(v) ? v.map(value).join(', ') : typeof v === 'boolean' ? t(v ? 'common.yes' : 'common.no') : typeof v === 'number' ? i18n.formatNumber(v, { maximumFractionDigits: 6 }) : String(v));
      const said = (l) => (l.property ? t('model.federation.merge.lost.value', { file: l.file, name: l.name || l.global_id, cls: l.ifc_class, set: l.to_name || l.to_class, property: l.property, value: value(l.value), kept: value(l.kept_value) }) : related(l));
      const related = (l) => t('model.federation.merge.lost.row', { file: l.file, name: l.name || l.global_id, cls: l.ifc_class,
        what: t('model.federation.merge.lost.' + (LOST[l.relationship] || 'other')), to: l.to_name || l.to_class })
        + ' ' + (l.kept_class ? t('model.federation.merge.lost.kept', { kept: l.kept_name || l.kept_class }) : t('model.federation.merge.lost.none'));
      return h('div', { class: 'dm-stack-sm', 'data-merge-lost': String(rows.length), 'data-merge-lost-base': String(own.length) },
        ...(rows.length ? [h('p', { class: 'dm-warn dm-small', text: t('model.federation.merge.lost.help') }), fold('lost', t('model.federation.merge.lost', { n: i18n.formatNumber(rows.length) }), rows.map(said))] : []),
        ...(own.length ? [h('p', { class: 'dm-warn dm-small', text: t('model.federation.merge.lost.base.help') }), fold('lost-base', t('model.federation.merge.lost.base', { n: i18n.formatNumber(own.length) }), own.map(said))] : []));
    }
    const UNITS = { length: 'length', area: 'area', volume: 'volume', 'plane angle': 'angle' };
    /**
     * Says that a file names no unit of a kind the other has, in the log and in a dialog that stays until it is closed.
     * @param {any} ctx @param {string} error merge_models' @param {string[]} names the files' names, the model's first
     * @returns {Promise<boolean>} false when the refusal is about something else
     */
    async function unitless(ctx, error, names) {
      const m = /\bmodel (\d+) has its ([a-z ]+?) in (\S+) and the base in ([^\s:]+)/.exec(String(error || '')); const kind = m && UNITS[m[2].trim()];
      if (!m || !kind || (m[3] !== 'None' && m[4] !== 'None')) return false;
      const other = names[Number(m[1])] || names[1]; const lacks = m[3] === 'None';
      const text = t('model.federation.merge.unitless', { name: lacks ? other : names[0], host: lacks ? names[0] : other, kind: t('model.federation.merge.unitless.' + kind) });
      ctx.shell.log(text, 'error');
      await ctx.ui.dialog.open({ title: t('model.federation.merge'), body: h('p', { class: 'dm-warn', 'data-merge-unitless': kind, text }), actions: [{ label: t('common.close'), value: null, primary: true }] });
      return true;
    }
    /**
     * Why the merge gave no file, in the app's words: the faults the merged file would have that the files do not have by themselves, the
     * first of them said, or what else the core refuses (P-2273).
     * @param {{error?: string, report?: any}} out runIfcMerge's answer @returns {Promise<string>}
     */
    async function refusal(out) {
      const [core, finding] = await D.ensure(['ai'], () => [D.require('ai/core-words'), D.require('ai/finding-words')]);
      const issues = (out.report && out.report.issues) || [];
      if (issues.length) return t('model.federation.merge.issues', { n: issues.length, first: finding.lineOf(issues[0]) });
      return t('model.federation.merge.failed', { error: core.wordsOf(String(out.error || '')) });
    }
    return { create, lost, unitless, refusal };
  });
})();
