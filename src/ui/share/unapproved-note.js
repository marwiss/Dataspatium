// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One line wherever a model's file or an answer about it leaves Rita (P-2433, P-3182): that the steps in Ändringar which are not
 * approved are not in it and stay here, with a button to them. `create` is for one model: beside what is sent or saved, or with
 * `{answer: true}` over what is counted, listed and checked. `all` is for several at once (a package, the backup): it names the models.
 * Hidden without any such step, and null for what is no model. It approves nothing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/unapproved-note', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    /** How many models a line names. */
    const NAMED = 3;
    /** The models that have steps which are not approved, and how many in all. @param {any[]} list @returns {Promise<{n: number, those: any[]}>} */
    const counted = (list) => D.ensure(['model'], () => D.require('data/model-drafts').counts(list)).then((/** @type {Map<string, number>} */ by) => ({ n: Array.from(by.values()).reduce((sum, c) => sum + c, 0), those: list.filter((d) => by.has(d.id)) }));
    /** Several models that go together, by name. @param {number} n @param {string[]} names */
    const named = (n, names) => `${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ' …' : ''}: ${t('cde.send.unapproved', { n: i18n.formatNumber(n) })}`;
    /** @param {any} ctx @param {any[]} models @param {(() => void)|null|undefined} show @param {(n: number, names: string[]) => string} say @returns {HTMLElement} */
    function line(ctx, models, show, say) {
      const el = h('div', { class: 'dm-row-wrap', 'data-unapproved-note': '', hidden: true });
      counted(models).then(({ n, those }) => {
        if (!n) return;
        const go = show === undefined ? () => { ctx.store.set({ selectedId: those[0].id }); ctx.shell.activate('rita'); } : show;
        el.setAttribute('data-unapproved-note', String(n));
        el.append(h('span', { class: 'dm-small dm-warn dm-grow', text: say(n, those.map((d) => d.name)) }));
        if (go) el.append(basic.button({ label: t('cde.send.unapproved.show'), icon: 'pen-tool', size: 'sm', title: t('cde.send.unapproved.show.tip'), 'data-unapproved-show': '', onClick: go }));
        el.hidden = false;
      }).catch((/** @type {any} */ err) => D.log('unapproved-note', err));
      return el;
    }
    /**
     * @param {any} ctx the mode's @param {any} ds the dataset @param {(() => void)|null} [show] another way to the changes than from here to Rita; null for none
     * @param {{answer?: boolean}} [as] `answer` when what is shown is counted or checked, not sent @returns {HTMLElement|null}
     */
    function create(ctx, ds, show, as = {}) {
      return ds && ds.kind === 'model' ? line(ctx, [ds], show, (n) => t(as.answer ? 'unapproved.answer' : 'cde.send.unapproved', { n: i18n.formatNumber(n) })) : null;
    }
    /** The models among several datasets that go together, by name. @param {any} ctx @param {any[]} list @param {(() => void)|null} [show] @returns {HTMLElement|null} */
    function all(ctx, list, show) {
      const models = list.filter((d) => d.kind === 'model');
      return models.length ? line(ctx, models, show, named) : null;
    }
    /** The same words for what is saved without a page of its own (the reminder's backup): empty when nothing waits. @param {any[]} list @returns {Promise<string>} */
    async function words(list) {
      const { n, those } = await counted(list);
      return n ? named(n, those.map((d) => d.name)) : '';
    }
    return { create, all, words };
  });
})();
