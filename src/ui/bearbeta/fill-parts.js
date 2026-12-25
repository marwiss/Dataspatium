// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela upp i delar and Rita som en form (P-2641, core 1.137.0): before a door or window type is divided into frame, leaf or sash, glass and
 * handle, or drawn as one shape again, what that does is told: which parts, how many doors or windows follow, and what would be lost, which
 * the person then says may go (the core's fill_split_facts through data/ifc-ops fillSplitOf). A refusal is told in its place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/fill-parts', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t, i18n } = base;
    /** How many rows a list shows. */ const SHOWN = 12;
    /** The classes of types that the core divides. */ const TYPES = /^Ifc(Door|Window)Type$/i;
    const takes = (/** @type {string} */ cls) => TYPES.test(String(cls || ''));
    /** What the core says it would do, in words. @param {any} got @param {boolean} pending whether steps that wait are counted in @returns {HTMLElement[]} */
    function told(got, pending) {
      const p = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { ['data-fill-parts-' + key]: '', text }); const words = D.require('ai/core-words');
      if (got.refused) return [p('refused', words.wordsOf(got.refused))];
      const back = got.to === 'one'; const n = got.occurrences || 0; const lost = got.lost || [];
      return [p('count', t(back ? 'object.unsplit.count' : 'object.split.count', { n: i18n.formatNumber(n), parts: words.fillPartsOf((got.parts || []).join(', ')) })), back ? null : p('kept', t('object.split.kept')),
        back && got.stay ? p('stay', t('object.unsplit.stay', { n: got.stay })) : null,
        ...(lost.length ? [h('p', { class: 'dm-warn', text: t('object.unsplit.lost') }), h('ul', { 'data-fill-parts-lost': '' }, lost.slice(0, SHOWN).map((/** @type {string} */ x) => h('li', { text: words.lostOf(x) })), lost.length > SHOWN ? h('li', { text: t('core.lost.more', { n: i18n.formatNumber(lost.length - SHOWN) }) }) : null)] : []),
        pending ? h('p', { class: 'dm-help dm-small', text: t('object.follow.pending') }) : null].filter(Boolean);
    }
    /**
     * @param {{name: string, back: boolean, pending: boolean, read: () => Promise<any>}} o back: the type is made of parts and is to be drawn as one
     * @returns {Promise<{lose: boolean}|null>} null when it is not to be done; lose: the person agreed that something is lost
     */
    async function ask(o) {
      const key = o.back ? 'object.unsplit' : 'object.split'; let may = false; let lose = false; let needs = false;
      const body = h('div', { class: 'dm-stack-sm', 'data-fill-parts': 'reading', 'aria-live': 'polite' }, h('p', { class: 'dm-help', text: t('object.split.reading') }));
      const button = () => { const d = body.closest('dialog'); return d ? /** @type {any} */ (d.querySelector('[data-fill-parts-go]')) : null; };
      const ready = () => may && (!needs || lose); const follow = () => { const b = button(); if (b) b.disabled = !ready(); };
      const done = overlays.dialog.open({ title: t(key + '.title', { name: o.name }), size: 'sm', body, actions: [{ label: t('common.cancel'), value: false }, { label: t(key + '.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-fill-parts-go': '', disabled: '' }, check: ready }] });
      const show = (/** @type {string} */ state, /** @type {HTMLElement[]} */ rows) => { body.setAttribute('data-fill-parts', state); body.replaceChildren(...rows); follow(); };
      Promise.all([o.read(), D.ensure(['ai'])]).then(([got]) => {
        may = !got.refused; needs = may && (got.lost || []).length > 0; const rows = told(got, o.pending);
        if (needs) { const sw = /** @type {any} */ (h('dm-switch', { label: t('object.unsplit.lose'), 'data-fill-parts-lose': '' })); sw.addEventListener('change', () => { lose = !!sw.checked; follow(); }); rows.push(sw); }
        show(may ? 'told' : 'refused', rows);
      }).catch((err) => { D.log('fill-parts', err); show('failed', [h('p', { class: 'dm-error', role: 'alert', text: String((err && err.message) || err) })]); });
      return (await done) === true ? { lose } : null;
    }
    return { takes, told, ask };
  });
})();
