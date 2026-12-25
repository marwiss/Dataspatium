// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the tools Luftflöde and Tryckfall in Analysera show alike (P-1610, P-1611): a table of parts that scrolls in its own box and leaves
 * out the columns that say nothing, a part's name with what is said of it below, a folded list with a button that marks its parts, and
 * the steps handed to Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/flow-parts', ['ui/base', 'ai/model-ops', 'ui/collapsible'], (base, catalogue, _collapsible) => {
    const { h, t, i18n } = base;
    const MOST = catalogue.LIMITS.max_steps; const num = { class: 'dm-num' };
    const n = (/** @type {number|null|undefined} */ v, d = 0) => (v === null || v === undefined ? '–' : i18n.formatNumber(Number(v.toFixed(d)) + 0, { maximumFractionDigits: d }));
    const litres = (/** @type {number|null} */ v) => (v === null ? '–' : n(v * 1000, 1));
    const nameOf = (/** @type {any} */ x) => x.namn || `${x.typ} #${x.id}`;
    const fullName = (/** @type {any} */ x) => [nameOf(x), x.system].filter(Boolean).join(' · ');
    const capital = (/** @type {string} */ s) => s.charAt(0).toUpperCase() + s.slice(1);
    /** A part's name with what is said of it below. @param {any} x @param {string} [note] @param {boolean} [bad] */
    const named = (x, note, bad) => [h('div', { text: nameOf(x) }), note ? bad ? h('dm-badge', { kind: 'error', text: note }) : h('div', { class: 'dm-help dm-xs', text: note }) : null];
    /**
     * @param {Record<string, string>} attrs @param {any[]} rows
     * @param {Array<{head: string, right?: boolean, short?: boolean, cell: (x: any) => any}>} columns text or nodes; a column of only '–' is left out; short: kept on one line
     * @param {(x: any) => Record<string, string>} [rowAttrs]
     */
    function table(attrs, rows, columns, rowAttrs = () => ({})) {
      const cells = columns.map((c) => rows.map(c.cell)); const kept = columns.map((_c, i) => i).filter((i) => cells[i].some((v) => v !== '–'));
      return h('div', { class: 'dm-control-scroll' }, h('table', Object.assign({ class: 'dm-columns-table' }, attrs), h('thead', null, h('tr', null, kept.map((i) => h('th', Object.assign({ scope: 'col', text: columns[i].head }, columns[i].right ? num : {}))))),
        h('tbody', null, rows.map((x, r) => h('tr', rowAttrs(x), kept.map((i) => (typeof cells[i][r] === 'string' ? h('td', Object.assign({ text: cells[i][r] }, columns[i].right ? num : columns[i].short ? { class: 'dm-nowrap' } : {})) : h('td', columns[i].right ? num : null, cells[i][r]))))))));
    }
    /** @param {any} ui @param {(ids: number[], label: string) => void} mark @param {string} attr the data attributes' beginning, as 'air' */
    const lists = (ui, mark, attr) => (/** @type {string} */ key, /** @type {string} */ heading, /** @type {string} */ help, /** @type {any[]} */ items, /** @type {(x: any) => string} */ line) => (!items.length ? null
      : h('dm-collapsible', { heading, count: n(items.length), closed: '', [`data-${attr}-${key}`]: String(items.length) }, h('div', { class: 'dm-stack-xs' },
        h('p', { class: 'dm-help dm-small', text: help }), h('ul', { class: 'dm-stack-xs' }, items.slice(0, 50).map((x) => h('li', { class: 'dm-small', text: line(x) }))),
        items.length > 50 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: n(items.length - 50) }) }) : null,
        h('div', null, ui.button({ label: t('modelhealth.mark'), icon: 'scan-line', size: 'sm', title: t('airflow.mark.tip'), [`data-${attr}-mark-${key}`]: '', onClick: () => mark(items.map((x) => x.id), heading) })))));
    /** The steps to Ändringar, as many as go at a time. @param {any} ctx @param {string} id @param {any[]} steps */
    function hand(ctx, id, steps) {
      if (steps.length > MOST) ctx.ui.toast.show(t('airflow.write.part', { n: n(MOST), of: n(steps.length) }), { kind: 'info' });
      D.require('data/open-in').open(ctx, id, { openModelAi: { datasetId: id, mode: 'change', steps: steps.slice(0, MOST) } });
    }
    return { n, litres, nameOf, fullName, capital, named, table, lists, hand };
  });
})();
