// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Uppdatera typen (P-2636): before a type made of parts becomes like one of its occurrences, what that does is told: how many of the others
 * change, which parts, and what they keep because it is their own (the core's type_update_facts through data/ifc-ops typeFollowOf). A
 * refusal is told in its place, and then nothing can be updated.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-follow', ['ui/base', 'ui/overlays'], (base, overlays) => {
    const { h, t, i18n } = base;
    /** How many rows a list shows. */ const SHOWN = 12;
    const n = (/** @type {number} */ v) => i18n.formatNumber(v);
    /** Names, those alike as one with how many. @param {string[]} names @returns {string} */
    function counted(names) {
      const by = new Map(); for (const x of names) by.set(x, (by.get(x) || 0) + 1);
      const all = Array.from(by, ([name, k]) => (k > 1 ? t('object.times', { name, n: n(k) }) : name)); return all.slice(0, SHOWN).join(', ') + (all.length > SHOWN ? ' …' : '');
    }
    /** What the core says it would do, in words. @param {any} got @param {boolean} pending whether steps that wait are counted in @returns {HTMLElement[]} */
    function told(got, pending) {
      const p = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { ['data-type-follow-' + key]: '', text });
      if (got.refused) return [p('refused', D.require('ai/core-words').wordsOf(got.refused))];
      const lists = ['moved', 'retyped', 'removed', 'added'].filter((k) => (got[k] || []).length).map((k) => [t('object.follow.' + k), counted(got[k])]);
      const kept = counted((got.kept || []).map((/** @type {any} */ x) => t('object.follow.kept.row', { name: x.name, why: t('object.follow.why.' + x.why) }))); if (kept) lists.push([t('object.follow.kept'), kept]);
      return [p('count', got.occurrences ? t('object.follow.count', { n: n(got.follow), of: n(got.occurrences) }) : t('object.follow.alone')),
        Object.assign(/** @type {any} */ (h('dm-kv', { 'data-type-follow-lists': '' })), { items: lists.map(([label, value]) => ({ label, value })) }),
        ...((got.untied || []).length ? [p('untied', t('object.follow.untied', { n: got.untied.length }))] : []), ...(pending ? [h('p', { class: 'dm-help dm-small', text: t('object.follow.pending') })] : [])];
    }
    /**
     * `told`, `title`, `reading` and `go` are another question's words (ui/bearbeta/type-update, object-origin); `over` stands above what is told, and calls `again` when it has changed what is asked.
     * @param {{name: string, pending: boolean, read: () => Promise<any>, told?: (got: any, pending: boolean) => HTMLElement[], title?: string, reading?: string, go?: string, over?: (again: () => void) => HTMLElement}} o @returns {Promise<boolean>} whether the type is to be updated
     */
    async function ask(o) {
      const body = h('div', { class: 'dm-stack-sm', 'data-type-follow': 'reading', 'aria-live': 'polite' }, h('p', { class: 'dm-help', text: o.reading || t('object.follow.reading') })); let may = false; let turn = 0;
      const button = () => { const d = body.closest('dialog'); return d ? /** @type {any} */ (d.querySelector('[data-type-follow-go]')) : null; };
      const done = overlays.dialog.open({ title: o.title || t('object.follow.title', { name: o.name }), size: 'sm', body: o.over ? h('div', { class: 'dm-stack-sm' }, o.over(() => read()), body) : body, actions: [{ label: t('common.cancel'), value: false }, { label: o.go || t('object.follow.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-type-follow-go': '', disabled: '' }, check: () => may }] });
      const show = (/** @type {string} */ state, /** @type {HTMLElement[]} */ rows) => { body.setAttribute('data-type-follow', state); body.replaceChildren(...rows); const b = button(); if (b) b.disabled = !may; };
      const read = () => { const my = ++turn; may = false; if (my > 1) show('reading', [h('p', { class: 'dm-help', text: o.reading || t('object.follow.reading') })]); Promise.all([o.read(), D.ensure(['ai'])]).then(([got]) => { if (my !== turn) return; may = !got.refused; show(may ? 'told' : 'refused', (o.told || told)(got, o.pending)); }).catch((err) => { if (my !== turn) return; D.log('type-follow', err); show('failed', [h('p', { class: 'dm-error', role: 'alert', text: String((err && err.message) || err) })]); }); };
      read();
      return (await done) === true;
    }
    return { ask, told, counted };
  });
})();
