// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Command palette (Ctrl+K): one search box for modes, datasets, charts, dashboards and actions. Modes
 * contribute commands through providers registered with `register(() => commands)`; a command is
 * `{id, label, hint?, group?, icon?, keywords?, words?, lead?, place?, run}` (`words`: people's own words for it, `lead`: the group's name its label begins with, `place`: among the most common; ui/find-words). Recently run commands float to the top. A command that cannot be used now has
 * `off`, the reason in words, in place of being left out (P-915): it is listed grey with the reason, after the others, and does not run.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/command-palette', ['ui/base', 'ui/icons', 'platform/storage/idb', 'ui/find-words'], (base, icons, idb, findWords) => {
    const { h, t, replace, uid } = base;
    const RECENT = 'palette:recent';
    const MAX = 40;

    /** What a command answers to what is written (ui/find-words): its name, people's own words for it, and the explanation. */
    const answer = (/** @type {any} */ cmd, /** @type {string} */ query) => findWords.rank(query, { name: cmd.label, lead: cmd.lead, words: cmd.words, more: [cmd.hint || ''].concat(cmd.keywords || []).join(' ') });
    /** Match score: 0 = no match; prefix of the label beats a word start, which beats any substring. */
    function score(cmd, query) { return String(query || '').trim() ? answer(cmd, query).score : 1; }

    /** @param {{log: Function, toast?: Function}} shell */
    function create(shell) {
      const providers = [];
      // Option ids are unique per palette, as aria-activedescendant points to them.
      const optPrefix = uid('dm-palette-opt') + '-';
      let dlg = null; let input = null; let listEl = null;
      let items = []; let filtered = []; let active = 0; let more = 0; let opening = false;

      function register(provider) { providers.push(provider); return () => { const i = providers.indexOf(provider); if (i >= 0) providers.splice(i, 1); }; }

      async function collect() {
        const out = [];
        for (const provider of providers) {
          try { const list = await provider(); if (Array.isArray(list)) out.push(...list.filter((c) => c && c.id && c.label && (c.off || typeof c.run === 'function'))); } catch (err) { console.error(err); }
        }
        let recent = [];
        try { recent = (await idb.getSetting(RECENT, [])) || []; } catch (_err) { recent = []; }
        const rank = (c) => { const i = recent.indexOf(c.id); return (c.off ? recent.length + 1 : 0) + (i < 0 ? recent.length : i); };
        return out.sort((a, b) => rank(a) - rank(b));
      }

      /** The commands collected again while the palette is open, for providers added since it opened (modes loaded later). */
      async function refresh() {
        if (!dlg) return;
        const next = await collect();
        if (!dlg) return;
        // The one under the arrow keys stays chosen when others come in.
        const at = active > 0 && filtered[active] ? filtered[active].id : null;
        items = next;
        update(at);
      }

      function close() { if (!dlg) return; const d = dlg; dlg = null; input = null; listEl = null; try { d.close(); } catch (_e) { /* ignore */ } d.remove(); }

      async function open() {
        if (dlg) { close(); return; }
        if (opening) return; // a second press while the commands are collected
        opening = true;
        try { items = await collect(); } finally { opening = false; }
        dlg = h('dialog', { class: 'dm-dialog dm-palette', 'data-size': 'md', 'aria-label': t('palette.title') });
        input = h('input', { class: 'dm-palette-input', type: 'search', placeholder: t('palette.placeholder'), 'aria-label': t('palette.title'), autocomplete: 'off', spellcheck: 'false' });
        listEl = h('ul', { class: 'dm-palette-list', role: 'listbox', 'aria-label': t('palette.title') });
        dlg.append(h('div', { class: 'dm-palette-head' }, icons.icon('search', 16), input), listEl, h('p', { class: 'dm-palette-hint', text: t('palette.hint') }));
        input.addEventListener('input', () => update());
        input.addEventListener('keydown', onKey);
        dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
        let began = /** @type {any} */ (dlg);
        dlg.addEventListener('pointerdown', (e) => { began = e.target; });
        dlg.addEventListener('click', (e) => { if (e.target === dlg && began === dlg) close(); });
        document.body.appendChild(dlg);
        dlg.showModal();
        update();
        input.focus();
      }

      /** Every command with its score for what is written. @param {string} q */
      function ranked(q) { const scores = findWords.sift(items.map((c) => answer(c, q))); return items.map((c, i) => ({ c, s: scores[i] })); }

      function update(keep = null) {
        const q = input ? input.value : '';
        const hits = q.trim() ? ranked(q).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || Number(!!a.c.off) - Number(!!b.c.off) || (a.c.place === undefined ? 99 : a.c.place) - (b.c.place === undefined ? 99 : b.c.place)).map((x) => x.c) : items;
        filtered = hits.slice(0, MAX); more = hits.length - filtered.length;
        active = Math.max(0, keep ? filtered.findIndex((c) => c.id === keep) : 0);
        renderList();
      }

      function renderList() {
        if (!listEl) return;
        replace(listEl, filtered.length
          ? filtered.map((c, i) => h('li', { role: 'option', class: 'dm-palette-item', id: optPrefix + i, 'aria-selected': i === active ? 'true' : 'false', 'aria-disabled': c.off ? 'true' : null, 'data-palette-off': c.off ? c.id : null, onclick: () => run(c), onmousemove: () => { if (active !== i) { active = i; renderList(); } } },
            icons.icon(c.icon || 'chevron-right', 16),
            h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: c.label }), c.off || c.hint ? h('span', { class: c.off ? 'dm-list-sub' : 'dm-list-sub dm-truncate', text: c.off || c.hint }) : null),
            c.group ? h('span', { class: 'dm-palette-group', text: c.group }) : null))
          : h('li', { class: 'dm-palette-empty', text: t('palette.empty') }),
        more ? h('li', { class: 'dm-palette-empty', role: 'presentation', 'data-palette-more': String(more), text: t('palette.more', { n: more }) }) : null);
        const q = input ? input.value.trim() : '';
        if (q) filtered.forEach((c, i) => { const why = c.words && c.words.length ? findWords.why(answer(c, q).by) : ''; const main = why && listEl.children[i].querySelector('.dm-list-main'); if (main) main.append(h('span', { class: 'dm-list-sub dm-find-why', text: why })); });
        const activeEl = listEl.children[active];
        if (activeEl && typeof activeEl.scrollIntoView === 'function') activeEl.scrollIntoView({ block: 'nearest' });
        if (input) input.setAttribute('aria-activedescendant', activeEl && filtered.length ? activeEl.id : '');
      }

      function onKey(e) {
        if (e.key === 'ArrowDown') { active = Math.min(filtered.length - 1, active + 1); renderList(); e.preventDefault(); }
        else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); renderList(); e.preventDefault(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) run(filtered[active]); }
        else if (e.key === 'Escape') { e.preventDefault(); close(); }
      }

      async function run(cmd) {
        if (cmd.off) return;
        close();
        try {
          await idb.changeSetting(RECENT, [], (was) => [cmd.id].concat((was || []).filter((/** @type {string} */ id) => id !== cmd.id)).slice(0, 20));
        } catch (_err) { /* remembering is optional */ }
        try { await cmd.run(); } catch (err) { const said = String((err && err.message) || err); shell.log(said, 'error'); if (typeof shell.toast === 'function') shell.toast(said, { kind: 'error' }); }
      }

      return { open, close, register, collect, refresh, score, run, isOpen: () => !!dlg, current: () => filtered.slice() };
    }
    return { create, score };
  });
})();
