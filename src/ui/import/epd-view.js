// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an environmental product declaration says (P-2444): the product, its declared unit, owner, programme and validity, and its climate
 * values per stage, each indicator apart. A stage without a value is said to be missing. Everything out of the file is text.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/epd-view', ['ui/base', 'data/epd-file'], (base, epds) => {
    const { h, t, i18n } = base;
    const number = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumSignificantDigits: 4 });
    const stageName = (/** @type {string} */ s) => s.replace('-', '–');
    /** A unit in words, as the climate tools say it. @param {{id: string, amount: number}|null} unit */
    const unitText = (unit) => (unit ? `${number(unit.amount)} ${unit.id === 'm' ? 'm' : t('impact.unit.' + unit.id)}` : t('epd.unit.unknown'));
    /** What a climate value is called; +A1's single one says so. @param {{code: string, set: string}} x */
    const indicatorName = (x) => (x.code === 'GWP' ? t('epd.gwp.single') : x.code);
    /** @param {any} epd @returns {HTMLElement} */
    function facts(epd) {
      const kv = /** @type {any} */ (h('dm-kv')); const old = epds.expired(epd);
      const name = 'EN 15804+' + epd.standard; const standard = !epd.standard ? t('epd.standard.unknown') : epd.standardBy === 'said' ? name : t('epd.standard.indicators', { name });
      kv.items = [{ label: t('epd.product'), value: epd.name }, { label: t('epd.unit'), value: unitText(epd.unit) }, epd.owner ? { label: t('epd.owner'), value: epd.owner } : null, epd.program ? { label: t('epd.program'), value: epd.program } : null,
        { label: t('epd.number'), value: epd.number }, { label: t('epd.valid'), value: epd.valid || t('epd.valid.unknown') }, { label: t('epd.standard'), value: standard }, epd.kind ? { label: t('epd.kind'), value: t('epd.kind.' + epd.kind) } : null].filter(Boolean);
      const warn = (key, p) => h('p', { class: 'dm-warn dm-small', 'data-epd-warning': key, text: t('epd.warn.' + key, p) });
      const of = (key) => epd.warnings.filter((w) => w.key === key).map((w) => w.value).slice(0, 8).join(', ');
      const unknown = epd.indicators.filter((x) => !x.code);
      return h('div', { class: 'dm-stack-sm', 'data-epd-facts': epd.uuid }, h('div', { class: 'dm-card' }, kv),
        epd.kind === 'generic' ? warn(epd.margin ? 'generic.margin' : 'generic', { n: i18n.formatNumber(epd.margin || 0) }) : null, old ? warn('expired', { day: epd.valid }) : null, epd.clash ? warn('clash', {}) : null, of('unit') ? warn('unit', { list: of('unit') }) : null, of('module') ? warn('module', { list: of('module') }) : null, of('twice') ? warn('twice', { list: of('twice') }) : null,
        unknown.length ? h('p', { class: 'dm-help dm-small', 'data-epd-unknown': String(unknown.length), text: t('epd.unknown.n', { n: unknown.length, list: unknown.slice(0, 5).map((x) => x.name || x.id).join(', ') }) }) : null);
    }
    /** The climate values and the stages the declaration lacks, for a wide place. @param {any} epd */
    function values(epd) {
      const gaps = epds.missing(epd);
      return h('div', { class: 'dm-stack-sm', 'data-epd-values': '' }, stages(epd), gaps.length ? h('p', { class: 'dm-small', 'data-epd-missing': gaps.join(' '), text: t('epd.missing', { list: gaps.map(stageName).join(', ') }) }) : null);
    }
    /** The climate values, a row a stage and a column an indicator. @param {any} epd @param {Record<string, string>} [picked] the scenarios chosen */
    function stages(epd, picked = {}) {
      const list = epds.climate(epd); if (!list.length) return h('p', { class: 'dm-warn dm-small', 'data-epd-stages': '0', text: t('epd.noclimate') });
      const rows = epds.STAGES.filter((s) => list.some((x) => epds.valueOf(epd, x, s, picked) !== null)); const choices = epds.choices(epd);
      const scenario = (s) => { const c = choices.find((g) => g.modules.includes(s)); return c ? picked[c.key] || c.chosen || t('epd.scenario.none') : ''; };
      return h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table', 'data-epd-stages': String(rows.length) }, h('caption', { class: 'dm-small', text: t('epd.stages', { unit: unitText(epd.unit) }) }),
        h('thead', null, h('tr', null, h('th', { scope: 'col', text: t('epd.stage') }), list.map((x) => h('th', { scope: 'col', class: 'dm-num', text: indicatorName(x) })))),
        h('tbody', null, rows.map((s) => h('tr', { 'data-epd-stage': s }, h('th', { scope: 'row', text: stageName(s) + (scenario(s) ? `, ${scenario(s)}` : '') }), list.map((x) => { const v = epds.valueOf(epd, x, s, picked); return h('td', { class: 'dm-num', text: v === null ? t('epd.none') : number(v) }); }))))));
    }
    return { facts, values, stages, unitText, indicatorName, stageName, number };
  });
})();
