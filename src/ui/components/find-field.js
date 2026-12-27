// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The search field over a list in groups (P-3195), one for every such list: what is written is given to the list, which shows what answers it
 * and tells how many; the field says the number to a screen reader and, for all to see, when nothing was found. Enter is the list's to answer.
 * Escape empties the field when something is written, and is otherwise left to what the field lies in, as a dialog. `hits` ranks things by the
 * words people use (ui/find-words).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/find-field', ['ui/base', 'ui/find-words', 'ui/fields'], (base, words, _fields) => {
    const { h, t, i18n } = base;
    /**
     * How well each thing answers what is written, 0 for not at all, with the words it was found by when its name does not say why (`words.why`).
     * @param {string} query @param {Array<{name: string, lead?: string, words?: string[], more?: string}>} things @returns {Array<{score: number, by: string[]}>}
     */
    function hits(query, things) { const got = things.map((x) => words.rank(query, x)); const scores = words.sift(got); return got.map((g, i) => ({ score: scores[i], by: g.by })); }
    /**
     * @param {{label: string, onFind: (query: string) => number, onEnter?: () => void}} o `onFind` shows the hits and gives their number; '' when the field is emptied, also by Escape
     * @returns {{el: HTMLElement, query: () => string, clear: () => void, tell: (n: number) => void}} `tell`: the number again when the list has changed under the field
     */
    function create(o) {
      const field = /** @type {any} */ (h('dm-input', { type: 'search', label: o.label, 'data-find-field': '' }));
      const said = h('p', { role: 'status', class: 'dm-visually-hidden', 'data-find-said': '' });
      const query = () => String(field.value || '').trim();
      const tell = (/** @type {number} */ n) => {
        const text = !query() ? '' : n ? t('soka.hits', { n: i18n.formatNumber(n) }) : t('help.nohits');
        said.className = text && !n ? 'dm-help' : 'dm-visually-hidden'; if (said.textContent !== text) said.textContent = text;
      };
      const find = () => tell(o.onFind(query()));
      const clear = () => { if (!field.value) return; field.value = ''; find(); };
      field.addEventListener('input', find);
      field.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => {
        if (ev.isComposing) return;
        if (ev.key === 'Enter' && o.onEnter) { ev.preventDefault(); o.onEnter(); }
        if (ev.key === 'Escape' && field.value) { ev.preventDefault(); ev.stopPropagation(); clear(); }
      });
      return { el: h('div', { class: 'dm-stack-xs' }, field, said), query, clear, tell };
    }
    return { create, hits };
  });
})();
