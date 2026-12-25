// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Redo för loggboken in Kontrollera (P-2008): the chain from the model's elements to their events and their waste (analysis/logbook-check) as a list
 * of checks in two parts, Loggbok and Rivning, with what there was nothing to try on. Only looks: nothing is changed in the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/logbook-card', ['ui/base', 'ui/collapsible', 'ui/kinds/check-list', 'analysis/logbook-check', 'data/demolition-materials', 'data/datasets'], (base, _collapsible, checkList, logCheck, demolition, datasets) => {
    const { h, t, i18n } = base;
    const part = (n) => `${i18n.formatNumber(Math.round(n * 100))} %`;
    const detail = (/** @type {any} */ c, /** @type {any} */ x) => (c.id === 'L01' ? t('logcheck.found.none') : c.id === 'W08' ? t('logcheck.found.share', { n: part(x.share), goal: part(x.goal) })
      : x.said !== undefined ? x.said : [x.code ? D.require('data/waste-codes').written(x.code) : '', c.id === 'L04' ? t('logcheck.found.due', { day: x.day }) : x.day || ''].filter(Boolean).join(' · '));
    const word = (/** @type {string} */ id) => `${t('logcheck.' + id)} (${id})`;
    /** What there was nothing to try on, and why. @param {any} r */
    const note = (r) => (r.unread.length ? h('dm-collapsible', { heading: t('logcheck.unread'), count: i18n.formatNumber(r.unread.flatMap((u) => u.checks).length), closed: '', 'data-logcheck-unread': r.unread.map((u) => u.why).join(',') },
      h('div', { class: 'dm-stack-xs' }, r.unread.map((u) => h('p', { class: 'dm-help dm-small', text: t('logcheck.unread.' + u.why, { list: u.checks.map(word).join(' · ') }) })))) : null);

    /** What is torn down by the materials of the Finnish regulation (P-2133), with its source and what is not weighed. @param {any} ctx @param {any} ds @param {any} r */
    function kinds(ctx, ds, r) {
      const m = r.materials; if (!m) return null; const { SOURCE } = demolition; const lang = i18n.language() === 'fi' ? 'fi' : 'sv'; const n = (/** @type {number|null} */ v) => i18n.formatNumber(Number(v), { maximumFractionDigits: 1 });
      const make = async () => { try { const made = await datasets.create(Object.assign({ name: t('demolition.table.name', { name: ds.name }), source: { kind: 'derived', beside: true, demolition: { datasetId: ds.id } } }, demolition.table(m.sums))); ctx.ui.toast.show(t('demolition.table.done', { name: made.name }), { kind: 'ok' }); } catch (err) { ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error' }); } };
      return h('div', { class: 'dm-stack-xs', 'data-logcheck-kinds': '' }, h('h4', { text: t('demolition.title') }), h('p', { class: 'dm-help dm-small' }, t('demolition.help') + ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener noreferrer', text: `${SOURCE.name[lang]} (${SOURCE.number})` }), '. ', t('demolition.source', { from: SOURCE.from, read: SOURCE.read })),
        h('div', { class: 'dm-table-wrap' }, h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, ['kind', 'count', 'mass', 'without'].map((k) => h('th', { scope: 'col', text: t('demolition.col.' + k) })))),
          h('tbody', null, m.sums.map((/** @type {any} */ s) => h('tr', { 'data-logcheck-kind': s.kind || 'unknown' }, h('td', { text: demolition.nameOf(s.kind) }), h('td', { text: i18n.formatNumber(s.elements) }), h('td', { text: s.mass !== null ? n(s.mass) : s.elements ? t('demolition.unknown') : '–' }), h('td', { text: s.elements ? i18n.formatNumber(s.noMass) : '–' })))))),
        m.left ? h('p', { class: 'dm-help dm-small', 'data-logcheck-left': String(m.left), text: t('demolition.left', { n: m.left }) }) : null,
        h('div', { class: 'dm-row-wrap' }, ctx.ui.button({ label: t('demolition.table'), icon: 'table', size: 'sm', title: t('demolition.table.tip'), 'data-logcheck-table': '', onClick: make })));
    }

    /** @param {any} ctx shell context @param {any} ds the chosen model dataset @returns {{el: HTMLElement, state: any, run: () => Promise<void>}|null} null for a model in IFC2X3 */
    const create = (ctx, ds) => (logCheck.offered(ds) ? checkList.create(ctx, ds, { name: 'logcheck', key: 'logcheck', icon: 'book-open', run: (id) => logCheck.run(id), detail, note: (r) => [kinds(ctx, ds, r), note(r)],
      parts: Object.entries(logCheck.PARTS).map(([id, letter]) => ({ id, title: t('logcheck.part.' + id), has: (c) => c.id.startsWith(letter) })),
      summary: (r) => t('logcheck.summary', { events: i18n.formatNumber(r.events), loads: i18n.formatNumber(r.loads) }) }) : null);
    return { create, detail };
  });
})();
