// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The settings as rows (ui/settings/page and Hantera's workspace page, P-3217, P-3270): each setting is one line with its name and what holds now, and folds
 * out under it. `row` makes one, `list` stands them under a field that finds a setting by its name, people's own
 * words for it and what is written in it; and the rows of the app itself, the language and the look.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/rows', ['ui/base', 'ui/basic', 'ui/collapsible', 'ui/find-words', 'ui/theme'], (base, basic, collapsible, findWords, theme) => {
    const { h, t, i18n } = base;
    /** The rows folded out, kept while the app is open: the page is drawn again when a setting changes. @type {Set<string>} */
    const open = new Set();

    /**
     * A setting as a row. Folded out by hand, by something done in it or by `reveal`, it stays so when the page is drawn again.
     * @param {{name: string, title: string, value?: string, warn?: boolean, open?: boolean, actions?: Array<Node|null>, attrs?: Record<string, any>}} o `value` what holds now, `warn` when it asks for attention, `open` folded out from the start
     * @param {...any} content
     * @returns {any}
     */
    function row(o, ...content) {
      const el = /** @type {any} */ (collapsible.create({
        heading: o.title, count: o.value, closed: !(o.open || open.has(o.name)), actions: o.actions,
        attrs: Object.assign({ class: 'dm-setting', rank: '3', 'data-settings': o.name, 'data-warn': o.warn ? '' : null }, o.attrs || {}),
      }, h('div', { class: 'dm-stack' }, content)));
      el.addEventListener('click', (/** @type {any} */ e) => { if (el.summaryEl && el.summaryEl.contains(e.target)) { if (el.open) open.delete(o.name); else open.add(o.name); } });
      el.addEventListener('focusin', (/** @type {any} */ e) => { if (el.bodyEl && el.bodyEl.contains(e.target)) open.add(o.name); });
      const reveal = el.reveal;
      el.reveal = () => { open.add(o.name); if (el.unfilter) el.unfilter(); reveal.call(el); };
      return el;
    }

    /** The rows stand folded the next time they are drawn. @param {string[]} names */
    function forget(names) { for (const name of names) open.delete(name); }

    /** All that is written in a row: its text, and the labels, tips and explanations of its controls. @param {HTMLElement} el */
    function written(el) {
      const said = [el.textContent || ''];
      for (const x of Array.from(el.querySelectorAll('[label], [help], [title], [data-tip], [text], [hint]'))) for (const a of ['label', 'help', 'title', 'data-tip', 'text', 'hint']) said.push(x.getAttribute(a) || '');
      return said.join(' ');
    }

    /**
     * The rows under the field that finds among them, and among what stands elsewhere (`elsewhere`), which is shown only when it is found and leads there.
     * @param {any[]} rows @param {Array<{name: string, title: string, open: () => void}>} [elsewhere] @returns {HTMLElement}
     */
    function list(rows, elsewhere = []) {
      const find = /** @type {any} */ (h('dm-input', { type: 'search', 'aria-label': t('settings.find'), placeholder: t('settings.find'), 'data-settings-find': '' }));
      const none = h('p', { class: 'dm-help', role: 'status', hidden: '', text: t('settings.none') });
      const away = elsewhere.map((x) => h('button', { type: 'button', class: 'dm-list-item', hidden: '', 'data-settings-away': x.name, title: t('settings.away.tip'), onclick: x.open }, h('span', { class: 'dm-list-main' }, h('span', { text: x.title }), h('span', { class: 'dm-list-sub', text: t('settings.away') }))));
      /** The folds as they were before anything was written. @type {Map<any, boolean>|null} */
      let before = null;
      const narrow = () => {
        const query = String(find.value || '').trim();
        const got = rows.map((el) => findWords.rank(query, { name: el.getAttribute('heading') || '', words: findWords.of('setting', el.getAttribute('data-settings')), more: query ? written(el) : '' }));
        const out = elsewhere.map((x) => findWords.rank(query, { name: x.title, words: findWords.of('setting', x.name) }));
        const all = findWords.sift(got.concat(out)); const scores = all.slice(0, rows.length);
        away.forEach((x, i) => { x.hidden = !query || !all[rows.length + i]; });
        if (query && !before) before = new Map(rows.map((el) => [el, el.open]));
        rows.forEach((el, i) => {
          el.hidden = !!query && !scores[i];
          // Found by what is written in it, it folds out; found by its name, it stands as it did.
          if (before) el.open = before.get(el) || (!!query && !!scores[i] && !got[i].named) || (!query && open.has(el.getAttribute('data-settings')));
        });
        if (!query) before = null;
        none.hidden = !query || all.some(Boolean);
      };
      find.addEventListener('input', narrow);
      for (const el of rows) el.unfilter = () => { if (find.value) { find.value = ''; narrow(); } };
      return h('section', { class: 'dm-settings', 'aria-label': t('shell.settings') },
        find, none, h('div', null, rows), h('div', { class: 'dm-list' }, away));
    }

    /** Språk: the languages as they are chosen in the dialog of the top bar. @param {any} shell */
    function languageRow(shell) {
      const now = i18n.LANGUAGES.find((/** @type {any} */ l) => l.code === i18n.language());
      return row({ name: 'language', title: t('lang.title'), value: now ? now.label : '' }, h('p', { class: 'dm-help', text: t('lang.hint') }), shell.languageList((/** @type {string} */ code) => shell.applyLanguage(code)));
    }

    /** The theme as three choices in a row, the one that holds marked (T2). @returns {{el: HTMLElement, sync: () => void}} */
    function themeChoice() {
      const ids = ['light', 'dark', 'auto'];
      const buttons = ids.map((id) => h('button', { type: 'button', class: 'dm-chip', role: 'radio', 'data-theme-choice': id, text: t('settings.theme.' + id), onclick: () => theme.set(id),
        onkeydown: (/** @type {KeyboardEvent} */ e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return;
          e.preventDefault(); const next = (ids.indexOf(id) + step + ids.length) % ids.length; theme.set(ids[next]); buttons[next].focus();
        } }));
      const sync = () => { buttons.forEach((b, i) => { const on = ids[i] === theme.get(); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }); };
      sync();
      return { el: h('div', { class: 'dm-stack-xs' }, h('span', { class: 'dm-label', text: t('settings.theme') }), h('div', { class: 'dm-chips dm-scope-ways', role: 'radiogroup', 'aria-label': t('settings.theme'), 'data-settings-theme': '' }, buttons)), sync };
    }

    /** Utseende: the theme and the text size, the same as in the command palette and following it. @param {any} shell */
    function lookRow(shell) {
      const value = () => t('settings.look.now', { theme: t('settings.theme.' + theme.get()), text: t('settings.text.' + theme.textSize()) });
      const themes = themeChoice();
      const sizes = basic.select(t('shell.textsize'), theme.TEXT_SIZES.map((/** @type {string} */ x) => ({ value: x, label: t('shell.textsize.' + x) })), theme.textSize(), (/** @type {string} */ v) => { theme.setTextSize(v); shell.fitTopbar(); }, { 'data-settings-text': '' });
      const el = row({ name: 'look', title: t('settings.look'), value: value() }, h('div', { class: 'dm-form-grid' }, themes.el, sizes));
      let stood = false;
      const follow = () => {
        if (el.isConnected) stood = true; else if (stood) { off(); window.removeEventListener('resize', follow); return; }
        el.setAttribute('count', value()); themes.sync(); /** @type {any} */ (sizes).value = theme.textSize();
      };
      // A text size chosen elsewhere is told as a change of the window's size (ui/theme).
      const off = theme.onChange(follow); window.addEventListener('resize', follow);
      return el;
    }

    return { row, forget, list, languageRow, lookRow };
  });
})();
