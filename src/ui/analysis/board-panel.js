// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Instrumentpanel among the model tools in Analysera (P-431): a card for each area with its key figures (analysis/model-board) and a
 * button to where the figures come from. Every card fills in when its figures are read; the whole can be saved as a dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/board-panel', ['ui/base', 'analysis/model-board'], (base, board) => {
    const { h, t, i18n, replace } = base;
    const digits = (v) => (Math.abs(v) < 100 && !Number.isInteger(v) ? 1 : 0);
    const textOf = (l) => (l.text ? l.text : l.value === null || l.value === undefined ? '–' : i18n.formatNumber(l.value, { maximumFractionDigits: digits(l.value) }) + (l.unit ? ' ' + l.unit : ''));
    const labelOf = (l) => l.label || t('board.line.' + l.key);

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, open: (card: string) => void, save: (out: any) => void}} hooks open: go to where a card's figures come from
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; const ids = board.cardsFor(); const got = new Map();
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', disabled: true, title: t('board.save.hint'), 'data-board-save': '',
        onClick: () => hooks.save(Object.assign(board.tableOf(ids.map((id) => got.get(id)).filter(Boolean), t), { name: `${ds.name}: ${t('model.tool.board')}`, note: t('board.note') })) });
      const bodies = new Map(ids.map((id) => [id, h('div', { class: 'dm-stack-sm' }, h('dm-progress', { indeterminate: true, label: t('model.loading') }))]));
      replace(host, h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-help dm-grow', text: t('board.note') }), save),
        h('div', { class: 'dm-board', 'data-model-board': ds.id }, ids.map((id) => h('section', { class: 'dm-card dm-stack-sm', 'data-board-card': id, 'aria-label': t('board.card.' + id) },
          h('div', { class: 'dm-row-wrap' }, h('h3', { class: 'dm-grow', text: t('board.card.' + id) }),
            ui.button({ label: t('board.open'), size: 'sm', variant: 'ghost', title: t('board.open.' + id), 'data-board-open': id, onClick: () => hooks.open(id) })), bodies.get(id)))));
      const fill = async (/** @type {string} */ id) => {
        const body = bodies.get(id);
        try {
          const card = await board.card(ds, id);
          if (!hooks.isCurrent()) return;
          got.set(id, card);
          if (card.missing) { body.setAttribute('data-board-missing', card.missing); replace(body, h('p', { class: 'dm-help dm-small', text: t('board.missing.' + card.missing) })); return; }
          const [first, ...rest] = card.lines;
          const kv = /** @type {any} */ (h('dm-kv')); kv.items = rest.map((l) => ({ label: labelOf(l), value: textOf(l) }));
          replace(body, h('div', { class: 'dm-stat' }, h('span', { class: 'dm-stat-value' + (first.warn ? ' dm-warn' : ''), 'data-board-value': id, text: textOf(first) }), h('span', { class: 'dm-stat-label', text: labelOf(first) })),
            rest.length ? kv : null, card.note ? h('p', { class: 'dm-help dm-small', text: t('board.note.' + card.note.key, card.note.values) }) : null);
        } catch (err) {
          D.log('model-board', id, err);
          if (hooks.isCurrent()) replace(body, h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }));
        }
      };
      // The climate is counted anew by itself once the walls have been read behind the page (analysis/climate-external).
      if (ids.includes('climate')) D.require('analysis/climate-external').watch(ds.id, host, { alive: () => hooks.isCurrent() && host.isConnected, done: () => { void fill('climate'); } });
      await Promise.all(ids.map(fill));
      if (hooks.isCurrent()) save.toggleAttribute('disabled', !Array.from(got.values()).some((c) => c.lines.length));
    }
    return { show };
  });
})();
