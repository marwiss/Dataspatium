// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sök i (B-439): where a search looks, for the command palette and for the mode Söka: the app's functions, every dataset, the one
 * chosen, or those ticked. The choices are a row of radio chips (arrow keys go between them) and the datasets a list of tick boxes.
 * The datasets ticked are the same in both places and are remembered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/search-scope', ['ui/base', 'platform/storage/idb', 'data/kinds'], (base, idb, kinds) => {
    const { h, t, replace, uid } = base;
    const TICKED = 'search:datasets';
    /** More datasets than this have a field that narrows the list. */
    const MANY = 10;
    const LABELS = { app: 'soka.scope.app', all: 'soka.scope.all', selected: 'soka.scope.selected', some: 'soka.scope.some' };
    /** The datasets ticked last. @returns {Promise<string[]>} */
    const ticked = async () => { try { const x = await idb.getSetting(TICKED, []); return Array.isArray(x) ? x.filter((id) => typeof id === 'string') : []; } catch (_err) { return []; } };

    /**
     * @param {{choices: string[], where: string, ids: string[], datasets: () => any[], selectedId: () => string|null, onChange: () => void}} o
     *   `ids`: those ticked from the start; `onChange` once the choice is another
     * @returns {{el: HTMLElement, where: () => string, ids: () => string[], sync: (where: string, ids?: string[]) => void}} `ids()`: the datasets
     *   that the choice means, in the list's order and the one chosen first
     */
    function create(o) {
      let where = o.choices.includes(o.where) ? o.where : o.choices[0]; let marked = new Set(o.ids); let words = '';
      const name = uid('dm-scope'); const row = h('div', { class: 'dm-chips dm-scope-ways', role: 'radiogroup', 'aria-labelledby': name }); const list = h('div', { class: 'dm-scope-list', role: 'group', 'aria-label': t('soka.scope.some'), hidden: '' });
      const el = h('div', { class: 'dm-scope', 'data-search-scope': '' }, h('div', { class: 'dm-scope-row' }, h('span', { class: 'dm-label', id: name, text: t('soka.scope') }), row), list);
      const there = () => { const all = o.datasets(); const now = o.selectedId(); return all.filter((d) => d.id === now).concat(all.filter((d) => d.id !== now)); };
      const count = () => there().filter((d) => marked.has(d.id)).length;
      const label = (/** @type {string} */ id) => t(LABELS[id]) + (id === 'some' && where === 'some' && count() ? ` (${count()})` : '');
      function choose(/** @type {string} */ next, focus = false) {
        const changed = next !== where; where = next;
        // The one chosen in the app is the first to be ticked.
        if (changed && where === 'some' && !count() && o.selectedId()) { marked = new Set([/** @type {string} */ (o.selectedId())]); keep(); }
        draw(); if (focus) { const b = /** @type {HTMLElement|null} */ (row.querySelector('[aria-checked="true"]')); if (b) b.focus(); }
        if (changed) o.onChange();
      }
      const keep = () => { idb.setSetting(TICKED, Array.from(marked)).catch(() => {}); };
      function drawWays() {
        replace(row, o.choices.map((id) => h('button', { type: 'button', class: 'dm-chip', role: 'radio', 'data-scope': id, 'aria-checked': String(id === where), tabindex: id === where ? '0' : '-1', text: label(id), onclick: () => choose(id, true),
          onkeydown: (/** @type {KeyboardEvent} */ e) => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return;
            e.preventDefault(); e.stopPropagation(); choose(o.choices[(o.choices.indexOf(where) + step + o.choices.length) % o.choices.length], true);
          } })));
      }
      function draw() {
        drawWays(); list.hidden = where !== 'some'; if (where !== 'some') { replace(list); return; }
        const all = there(); if (!all.length) { replace(list, h('p', { class: 'dm-help dm-small', text: t('shell.no.datasets.hint') })); return; }
        const rows = all.map((d) => h('label', { class: 'dm-scope-item', 'data-scope-dataset': d.id }, h('input', { type: 'checkbox', checked: marked.has(d.id) ? '' : null, onchange: (/** @type {any} */ e) => { if (e.target.checked) marked.add(d.id); else marked.delete(d.id); keep(); drawWays(); o.onChange(); } }), h('span', { class: 'dm-truncate', text: kinds.nameAmong(d, all) })));
        const narrow = () => { const w = words.trim().toLocaleLowerCase('sv'); for (const x of rows) x.hidden = !!w && !String(x.textContent).toLocaleLowerCase('sv').includes(w); };
        const field = all.length > MANY ? h('input', { type: 'search', class: 'dm-scope-find', 'aria-label': t('soka.scope.find'), placeholder: t('soka.scope.find'), value: words, oninput: (/** @type {any} */ e) => { words = e.target.value; narrow(); }, onkeydown: (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } } }) : null;
        narrow(); replace(list, field, h('div', { class: 'dm-scope-items' }, rows));
      }
      draw();
      return {
        el, where: () => where,
        ids: () => there().filter((d) => where === 'all' || (where === 'selected' ? d.id === o.selectedId() : where === 'some' && marked.has(d.id))).map((d) => d.id),
        sync(next, ids) { where = o.choices.includes(next) ? next : where; if (ids) marked = new Set(ids); draw(); },
      };
    }
    return { create, ticked };
  });
})();
