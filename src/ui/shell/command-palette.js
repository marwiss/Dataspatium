// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Command palette (Ctrl+K): one search box for modes, datasets, charts, dashboards and actions. Modes
 * contribute commands through providers registered with `register(() => commands)`; a command is
 * `{id, label, hint?, group?, icon?, keywords?, words?, lead?, place?, run}` (`words`: people's own words for it, `lead`: the group's name its label begins with, `place`: among the most common; ui/find-words). Recently run commands float to the top. A command that cannot be used now has
 * `off`, the reason in words, in place of being left out (P-915): it is listed grey with the reason, after the others, and does not run.
 * The words of the language files (`find.cmd.<id>`, with dots for the colons) are added to a command's own.
 * Above the box the person chooses where to look (B-439, ui/search-scope): the app's functions, every dataset or those ticked. What the
 * datasets hold is read only once one of the two has been chosen, by the mode Söka's own search (analysis/search), one dataset after
 * another in their workers; what is found opens where it lives (ui/soka/hits). The choice is remembered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/command-palette', ['ui/base', 'ui/icons', 'platform/storage/idb', 'ui/find-words', 'ui/search-scope'], (base, icons, idb, findWords, scopes) => {
    const { h, t, i18n, replace, uid } = base;
    const RECENT = 'palette:recent';
    const MAX = 40;
    /** Where the palette looked last: 'app', 'all' or 'some'. */
    const WHERE = 'palette:where';
    /** How long to wait after a letter before the datasets are searched, in ms; the fewest letters worth it; and the hits shown of each dataset and in all. */
    const content = { wait: 250, letters: 2, each: 5, most: 100 };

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
      let scope = /** @type {any} */ (null); let said = /** @type {any} */ (null); let looking = /** @type {{stop: () => void}|null} */ (null);
      /** Whether the datasets are searched, and not the app's functions. */
      const inData = () => !!scope && scope.where() !== 'app';

      function register(provider) { providers.push(provider); return () => { const i = providers.indexOf(provider); if (i >= 0) providers.splice(i, 1); }; }

      async function collect() {
        const out = [];
        for (const provider of providers) {
          try { const list = await provider(); if (Array.isArray(list)) out.push(...list.filter((c) => c && c.id && c.label && (c.off || typeof c.run === 'function'))); } catch (err) { console.error(err); }
        }
        for (const c of out) c.words = (c.words || []).concat(findWords.of('cmd', String(c.id).replace(/:/g, '.')));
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
        if (!inData()) update(at);
      }

      function close() { if (!dlg) return; if (looking) looking.stop(); looking = null; scope = null; said = null; const d = dlg; dlg = null; input = null; listEl = null; try { d.close(); } catch (_e) { /* ignore */ } d.remove(); }

      async function open() {
        if (dlg) { close(); return; }
        if (opening) return; // a second press while the commands are collected
        opening = true;
        const store = shell.ctx && shell.ctx.store; let where = 'app'; let ids = /** @type {string[]} */ ([]);
        try { items = await collect(); if (store) [where, ids] = await Promise.all([idb.getSetting(WHERE, 'app').catch(() => 'app'), scopes.ticked()]); } finally { opening = false; }
        if (store) scope = scopes.create({ choices: ['app', 'all', 'some'], where, ids, datasets: () => store.get().datasets, selectedId: () => store.get().selectedId, onChange: () => { keepWhere(); update(); } });
        dlg = h('dialog', { class: 'dm-dialog dm-palette', 'data-size': 'md', 'aria-label': t('palette.title') });
        input = h('input', { class: 'dm-palette-input', type: 'search', placeholder: t('palette.placeholder'), 'aria-label': t('palette.title'), autocomplete: 'off', spellcheck: 'false' });
        listEl = h('ul', { class: 'dm-palette-list', role: 'listbox', 'aria-label': t('palette.title') });
        said = h('p', { class: 'dm-palette-said', role: 'status', hidden: '' });
        dlg.append(...(scope ? [scope.el] : []), h('div', { class: 'dm-palette-head' }, icons.icon('search', 16), input), said, listEl, h('p', { class: 'dm-palette-hint', text: t('palette.hint') }));
        input.addEventListener('input', () => update());
        input.addEventListener('keydown', onKey);
        dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
        let began = /** @type {any} */ (dlg);
        dlg.addEventListener('pointerdown', (e) => { began = e.target; });
        dlg.addEventListener('click', (e) => { if (e.target === dlg && began === dlg) close(); });
        words(); document.body.appendChild(dlg);
        dlg.showModal();
        update();
        input.focus();
      }

      /** The choice of where to look, remembered and said in the box. */
      function keepWhere() { idb.setSetting(WHERE, scope.where()).catch(() => {}); words(); }
      /** What the box asks for, where it looks now. */
      function words() { if (input) input.setAttribute('placeholder', t(inData() ? 'palette.placeholder.data' : 'palette.placeholder')); }
      /** A line over the hits: how far the search has come and what it found. @param {string} text */
      function say(text) { if (said) { said.textContent = text; said.hidden = !text; } }

      /**
       * What is written looked for in the datasets chosen, a moment after the last letter. The hits are listed as each dataset has
       * answered; a search that another letter, choice or Esc has overtaken stops after the dataset it is in.
       */
      function look() {
        if (looking) looking.stop();
        const text = String(input.value || '').trim(); const ids = scope.ids(); const store = shell.ctx.store; const all = store.get().datasets;
        filtered = []; more = 0; active = 0; let live = true; let timer = /** @type {any} */ (0); looking = { stop() { live = false; clearTimeout(timer); } };
        renderList();
        if (!ids.length) { say(t(all.length ? 'soka.scope.tick' : 'shell.no.datasets.hint')); return; }
        if (text.length < content.letters) { say(t('palette.data.start', { n: ids.length })); return; }
        timer = setTimeout(async () => {
          let hits = 0; let found = 0; let failed = 0;
          try {
            const [search, rows] = await D.ensure(['soka'], () => [D.require('analysis/search'), D.require('ui/soka/hits')]);
            for (const [i, id] of ids.entries()) {
              const ds = all.find((/** @type {any} */ d) => d.id === id); if (!live) return; if (!ds) continue;
              say(t('palette.data.running', { at: i + 1, of: ids.length, name: ds.name }));
              let r; try { r = await search.searchDataset(id, text, [], { limit: content.each, facets: false }); } catch (err) { failed += 1; D.log('palette', 'a dataset could not be searched', id, err); continue; }
              if (!live) return; if (!r.count) continue;
              hits += r.count; found += 1;
              if (filtered.length >= content.most) { more += r.count; renderList(); continue; }
              const icon = D.require('data/kinds').lookOf(ds).icon;
              for (const row of r.rows) { const one = { columns: r.columns, row }; filtered.push(Object.assign({ id: `hit:${id}:${row[0]}`, icon, group: ds.name, once: true, run: () => rows.open(shell.ctx, ds, one, text) }, rows.describe(ds, one, text))); }
              if (r.count > r.rows.length) filtered.push({ id: 'hits:' + id, icon: 'text-search', label: t('palette.data.all', { n: i18n.formatNumber(r.count) }), hint: '', group: ds.name, once: true, run: () => { store.set({ selectedId: id, pendingSearch: { text, where: 'selected', at: Date.now() } }); return shell.activate('soka'); } });
              renderList();
            }
          } catch (err) { if (live) say(String((err && err.message) || err)); return; }
          if (live) say([t(hits ? 'palette.data.done' : 'palette.data.none', { n: hits, hits: i18n.formatNumber(hits), datasets: found, of: ids.length }), failed ? t('palette.data.failed', { n: failed }) : ''].filter(Boolean).join(' '));
        }, content.wait);
      }

      /**
       * Every command with its score for what is written. One that cannot be used now gives way to one that can and says nearly as
       * much: a DXF is opened when nothing has the places to be saved as one. @param {string} q
       */
      function ranked(q) { const scores = findWords.sift(items.map((c) => answer(c, q))); return items.map((c, i) => ({ c, s: scores[i] && c.off ? Math.max(0.1, scores[i] - 1.5) : scores[i] })); }

      function update(keep = null) {
        if (looking) { looking.stop(); looking = null; }
        if (inData()) { look(); return; }
        say('');
        const q = input ? input.value : '';
        const hits = q.trim() ? ranked(q).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || Number(!!a.c.off) - Number(!!b.c.off) || (a.c.place === undefined ? 99 : a.c.place) - (b.c.place === undefined ? 99 : b.c.place)).map((x) => x.c) : items;
        filtered = hits.slice(0, MAX); more = hits.length - filtered.length;
        // Nothing among the functions: what was written may stand in the data, which is searched when the person asks for it.
        if (scope && q.trim() && !hits.length && shell.ctx.store.get().datasets.length) filtered = [{ id: 'data:try', icon: 'text-search', label: t('palette.data.try', { text: q.trim() }), hint: '', stay: true, run: () => { scope.sync('all'); keepWhere(); update(); input.focus(); } }];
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
          : inData() ? null : h('li', { class: 'dm-palette-empty', text: t('palette.empty') }),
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
        if (cmd.stay) { cmd.run(); return; }
        close();
        // A row found is no command to have at hand next time.
        if (!cmd.once) try {
          await idb.changeSetting(RECENT, [], (was) => [cmd.id].concat((was || []).filter((/** @type {string} */ id) => id !== cmd.id)).slice(0, 20));
        } catch (_err) { /* remembering is optional */ }
        try { await cmd.run(); } catch (err) { const said = String((err && err.message) || err); shell.log(said, 'error'); if (typeof shell.toast === 'function') shell.toast(said, { kind: 'error' }); }
      }

      return { open, close, register, collect, refresh, score, run, isOpen: () => !!dlg, current: () => filtered.slice() };
    }
    return { create, score, content };
  });
})();
