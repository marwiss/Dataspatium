// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a tool has left out since it is not new (P-2483, data/element-standing), folded over the result: how many and why, each status with a way
 * to the elements in the model, and the elements by name. A door or a window that follows its wall for want of a status of its own may be new:
 * how many they are stands on the line that shows also folded, and they are chosen in the model by a button of their own (P-2524). Nothing is
 * drawn when nothing is left out. Which of them are new is said there too (P-2571, ui/analysis/status-new), where the model's schema has Status.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/left-out', ['ui/base', 'ui/basic', 'data/element-standing', 'data/open-in', 'data/draw-status', 'ui/analysis/status-new'], (base, basic, standing, openIn, drawStatus, statusNew) => {
    const { h, t, i18n } = base;
    /** The most elements named; the model shows them all. */ const MOST = 50;
    /**
     * @param {any} ctx the mode's, with store and shell @param {any} ds the model @param {any[]} left climate.decide().left @param {any[]} counted its elements
     * @param {string} [more] what the country's rules say of it @returns {HTMLElement|null}
     */
    function card(ctx, ds, left, counted, more = '') {
      const s = standing.summary(left, counted); if (!s.n) return null;
      const byId = new Map(left.map((e) => [e.id, e])); const said = standing.lines(s);
      const nameOf = (/** @type {any} */ e) => [e.namn || e.typnamn || e.guid, e.typ, e.vaning, e.hosted ? t('standing.hosted.name') : ''].filter(Boolean).join(' · ');
      /** What is said of some of them, and the way to them in the model. */
      const line = (/** @type {string} */ words, /** @type {string} */ which, /** @type {number[]} */ ids, /** @type {any} */ beside) => h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-grow', text: words }), basic.button({ label: t('standing.show'), icon: 'box', size: 'sm', title: t('standing.show.tip'), 'data-left-out-show': which,
        onClick: () => openIn.open(ctx, ds.id, { openElement: { datasetId: ds.id, id: ids[0], ids } }) }), beside || null);
      /** The way to say which of those that follow their wall are new: a button beside the one that shows them (P-2583), or why there is none. */
      const schema = (ds.model && ds.model.schema) || ''; const mayBeSaid = drawStatus.offered(schema);
      const saying = () => { const found = mayBeSaid ? statusNew.candidates(left, counted, schema) : { list: [] };
        return found.list.length ? basic.button({ label: t('standing.new'), icon: 'list-checks', size: 'sm', title: t('standing.new.tip'), 'data-left-out-new': String(found.list.length), onClick: () => { statusNew.choose(ctx, ds, found).catch((err) => D.log('left-out', err)); } }) : null; };
      return /** @type {any} */ (h('details', { class: 'dm-more', 'data-left-out': String(s.n) }, h('summary', { text: t(s.hosted ? 'standing.head.hosted' : 'standing.head', { n: i18n.formatNumber(s.n), m: i18n.formatNumber(s.hosted) }) }),
        h('div', { class: 'dm-stack-sm' }, s.groups.map((g, i) => h('div', { class: 'dm-stack-xs', 'data-left-out-status': g.status },
          line(said[i], g.status, g.ids),
          h('ul', { class: 'dm-stack-xs' }, g.ids.slice(0, MOST).map((id) => h('li', { class: 'dm-small', text: nameOf(byId.get(id)) })), g.n > MOST ? h('li', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(g.n - MOST) }) }) : null))),
          s.hosted ? h('div', { class: 'dm-stack-xs', 'data-left-out-hosted': String(s.hosted) }, line(t('standing.hosted', { n: i18n.formatNumber(s.hosted) }), 'hosted', s.hostedIds, saying()), mayBeSaid ? null : h('p', { class: 'dm-help dm-small', 'data-left-out-old': '', text: t('standing.new.old') })) : null,
          s.unsaid ? h('p', { class: 'dm-small', 'data-left-out-unsaid': String(s.unsaid), text: said[said.length - 1] }) : null,
          more ? h('p', { class: 'dm-help dm-small', 'data-left-out-rule': '', text: more }) : null, h('p', { class: 'dm-help dm-small', text: t('standing.change') }))));
    }
    return { card };
  });
})();
