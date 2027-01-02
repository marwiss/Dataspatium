// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Söka": find and list without code. Tabs: Sök (full text across datasets with facets to narrow by, and until
 * something is asked the saved lists, which run again and can become datasets) and Fråga (the visual query builder). The
 * inspector shows the selected hit as a record.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/soka', ['ui/base', 'analysis/search', 'data/lists', 'ui/soka/query', 'data/kinds', 'ui/pane-sections', 'ui/tree', 'data/column-names', 'ui/search-scope', 'ui/soka/hits', 'ui/soka/ovk-list', 'data/country'], (base, search, lists, queryTabMod, kinds, paneSections, tree, colNames, scopes, hits, ovkList, country) => {
    const { h, t, i18n, replace } = base;
    const TABS = ['sok', 'fraga'];
    const TAB_ICONS = { sok: 'text-search', fraga: 'filter' };
    /** So many lists are shown at first. */
    const LISTS_SHOWN = 8;

    /** @param {any} ctx */
    function createMode(ctx) {
      const { store, ui, services, shell } = ctx;
      let slots = null;
      let unsubscribe = null;
      let unsubLists = null;
      let tab = 'sok';
      /** The query: text, scope and facet filters per dataset. */
      let text = '';
      let scope = 'all';
      /** The datasets ticked for a search in some (ui/search-scope), read when the mode opens. @type {string[]} */
      let ticked = [];
      let scopeView = /** @type {any} */ (null);
      /** @type {Record<string, Array<{column: string, value: any}>>} */
      let filters = {};
      /** @type {any[]} results of the last search */
      let results = [];
      let searched = false;
      /** The saved lists, the one used last first; null until they are read. @type {any[]|null} */
      let kept = null;
      let allLists = false; let listsEl = /** @type {HTMLElement|null} */ (null);
      /** The ventilation controls of all the models, kept while the mode is open. */
      let ovkEl = /** @type {any} */ (null);
      let running = false;
      /** The search begun last: an earlier one that ends after it says nothing. */
      let run = 0;
      /** The hit chosen, with the words it answered. @type {{datasetId: string, columns: any[], row: any[], text: string}|null} */
      let hit = null;
      /** The area searched in. */
      const place = { type: '' };
      /** The datasets that could not be read in the last search. @type {string[]} */
      let skipped = [];
      /** The tab drawn last: drawn again, it stays where it was scrolled to. */
      let drawn = '';
      let queryInput = null;
      /** The Fråga tab keeps its query while the mode is open. */
      let queryTab = null;
      const fail = (err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); };
      const datasetById = (id) => store.get().datasets.find((d) => d.id === id) || null;

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((state, changed) => {
          if (changed.includes('pendingSearch') && state.pendingSearch) { consumePending(state); return; }
          if (changed.includes('datasets') || changed.includes('selectedId')) render();
        });
        unsubLists = lists.subscribe(() => { readLists().catch(fail); });
        allLists = false; readLists().catch(fail);
        render();
        consumePending(store.get());
        scopes.ticked().then((ids) => { if (!ticked.length && ids.length) { ticked = ids; if (scopeView) scopeView.sync(scope, ids); } });
      }

      /** A search handed over by another part of the app (the course): run it in the selected dataset. */
      function consumePending(state) {
        const pending = state.pendingSearch;
        if (!pending) return;
        store.set({ pendingSearch: null });
        text = String(pending.text || '');
        scope = pending.where || (state.selectedId ? 'selected' : 'all');
        if (pending.ids) ticked = pending.ids;
        if (pending.where) { filters = {}; for (const key of Object.keys(place)) delete place[key]; place.type = ''; }
        tab = 'sok';
        render();
        runSearch();
      }
      function deactivate() { slots = null; if (ovkEl) { ovkEl.destroy(); ovkEl = null; } if (unsubscribe) { unsubscribe(); unsubscribe = null; } if (unsubLists) { unsubLists(); unsubLists = null; } }

      function render() {
        if (!slots) return;
        const state = store.get();
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }) });
        const tabsEl = /** @type {any} */ (h('dm-tabs'));
        tabsEl.tabs = TABS.map((id) => ({ id, label: t('soka.tabs.' + id), icon: TAB_ICONS[id] }));
        tabsEl.active = tab;
        tabsEl.addEventListener('dm-change', (e) => { tab = /** @type {CustomEvent} */ (e).detail.id; render(); });
        const at = drawn === tab ? slots.center.scrollTop : 0;
        // The field written in when the view is drawn again, as when an answer comes, is still the one written in.
        const inField = tab === 'sok' && queryInput && queryInput.contains(document.activeElement) && queryInput.control; const caret = inField ? [queryInput.control.selectionStart, queryInput.control.selectionEnd] : null;
        const back = () => { if (slots && drawn === tab) slots.center.scrollTop = at; };
        drawn = tab;
        const body = h('div', { class: 'dm-stack' });
        replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('text-search', 20), t('soka.title'))), tabsEl, body);
        if (tab === 'sok') { renderSearch(body); back(); if (caret && queryInput.control) { queryInput.focus({ preventScroll: true }); queryInput.control.setSelectionRange(caret[0], caret[1]); } } else renderQuery(body).then(back).catch(fail);
        renderInspector();
      }

      // ---- Fråga ----
      async function renderQuery(body) {
        if (!queryTab) queryTab = queryTabMod.create(ctx);
        replace(body, queryTab.el);
        await queryTab.show();
      }

      // ---- Sök ----
      function renderSearch(body) {
        // An answer of a dataset that has gone to the trash since has no name and nothing to open.
        const gone = results.filter((r) => r.count && !datasetById(r.id)).length; const left = results.filter((r) => r.count && datasetById(r.id));
        queryInput = /** @type {any} */ (h('dm-input', { label: t('soka.query'), placeholder: t('soka.query.placeholder'), title: t('soka.help'), value: text, 'data-course': 'search' }));
        // What is typed stays when the view is drawn again, as when a dataset is chosen in the list.
        queryInput.addEventListener('input', () => { text = String(queryInput.value || ''); if (!text && searched) begin(); });
        queryInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
        scopeView = scopes.create({ choices: ['all', 'selected', 'some'], where: scope, ids: ticked, datasets: () => store.get().datasets, selectedId: () => store.get().selectedId,
          onChange: () => { scope = scopeView.where(); if (scope === 'some') ticked = scopeView.ids(); } });
        const runBtn = ui.button({ title: t('tip.soka.run'), label: t('soka.run'), icon: 'text-search', variant: 'primary', loading: running, onClick: () => runSearch() });
        const form = h('div', { class: 'dm-card dm-stack' },
          queryInput, scopeView.el,
          placeForm(),
          h('div', { class: 'dm-row-wrap' }, runBtn));
        const out = [];
        if (!store.get().datasets.length) out.push(h('dm-empty-state', { icon: 'text-search', heading: t('soka.empty.title'), text: t('shell.no.datasets.hint'), 'data-soka-nothing': '' }, ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', onClick: () => shell.activate('inhamta') })));
        else if (searched && !left.length && !gone) out.push(running ? null : noHits());
        else if (searched) for (const r of results.filter((x) => datasetById(x.id) && (x.count || x.filters.length))) out.push(resultCard(r));
        if (skipped.length && !running) out.push(h('p', { class: 'dm-warn', 'data-soka-skipped': String(skipped.length), text: t('soka.skipped', { names: skipped.map((id) => (datasetById(id) || { name: id }).name).join(', ') }) }));
        if (gone && !running) out.push(h('p', { class: 'dm-help', 'data-soka-gone': String(gone), text: t('soka.gone', { n: i18n.formatNumber(gone) }) }));
        listsEl = h('div', { hidden: true }); showLists(); replace(body, form, ...out, listsEl);
      }
      /** The lists in their place alone, so that what is open or typed above them stays: shown while the field is empty, after the hits of a search for a place. */
      function showLists() {
        if (!listsEl) return; const none = !searched && store.get().datasets.length && kept && !kept.length;
        const ovk = country.shows('card:ventilation') && store.get().datasets.some((d) => d.kind === 'model'); if (ovk && !ovkEl) ovkEl = ovkList.card({ store, shell });
        replace(listsEl, !searched || !text ? listsCard() : null, ovk && !searched ? ovkEl : null, none ? h('dm-empty-state', { icon: 'text-search', heading: t('soka.empty.title'), text: t('soka.empty.query') }) : null); listsEl.hidden = !listsEl.firstChild;
      }
      /** As before anything was asked, with the lists: a search that goes on says nothing. */
      function begin() { run++; running = searched = false; results = []; skipped = []; hit = null; render(); }

      /** Nothing found: the filters still chosen are named, since the cards that show them are gone, and can be taken away. */
      function noHits() {
        const on = Object.entries(filters).filter(([id, list]) => list && list.length && datasetById(id));
        return h('div', { class: 'dm-stack-sm', 'data-soka-nohits': '' },
          h('p', { class: 'dm-help', text: t('soka.nohits') + ' ' + t('soka.help') }),
          on.length ? h('div', { class: 'dm-chips' }, on.flatMap(([id, list]) => filterChips(id, list))) : null,
          on.length ? h('div', null, ui.button({ title: t('tip.soka.clear'), label: t('dash.filter.clear'), icon: 'x', size: 'sm', 'data-soka-clear': '', onClick: () => { filters = {}; if (search.words(text).length || D.require('ui/soka/place-form').complete(place)) runSearch(); else begin(); } })) : null);
      }
      /** The filters on for a dataset, each a chip that takes it away. @param {string} id @param {any[]} active */
      function filterChips(id, active) {
        return active.map((f) => h('button', { type: 'button', class: 'dm-chip', 'aria-pressed': 'true', title: t('soka.filter.clear'), onclick: () => { filters[id] = active.filter((x) => x !== f); runSearch(); } },
          `${filterName(id, f)} = ${f.value === null ? t('common.missing') : f.label || f.value}`, ' ', ui.icon('x', 12)));
      }

      /** The column of a filter as it is read. @param {string} id @param {any} f */
      function filterName(id, f) { const r = results.find((x) => x.id === id); return colNames.labelOf((r && r.columns.find((c) => c.name === f.column)) || { name: f.column }, datasetById(id)); }

      /** Finding by where things are: in a municipality or county, or near a point. */
      function placeForm() {
        const fields = D.require('ui/soka/place-form').create(place, { any: true });
        fields.addEventListener('keydown', (e) => { if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).tagName === 'INPUT') { e.preventDefault(); runSearch(); } });
        return h('details', { class: 'dm-more', open: place.type ? '' : null }, h('summary', { text: t('soka.place.more') }), h('div', { class: 'dm-stack-sm' }, fields, h('p', { class: 'dm-help dm-small', text: t('soka.place.help') })));
      }

      /** What is asked for now, kept while the fields may be changed. */
      const asks = () => ({ text, filters: Object.assign({}, filters), place: Object.assign({}, place) });
      /** A result with what was asked for, which the fields may have left since. @param {any} r @param {{text: string, filters: any, place: any}} q @param {number[]} [within] */
      function asked(r, q, within) { return Object.assign(r, { text: q.text, filters: (q.filters[r.id] || []).slice(), within, place: within ? q.place : undefined }); }

      async function runSearch() {
        if (!slots) return;
        text = queryInput ? String(queryInput.value || '') : text;
        const state = store.get();
        const ids = scope === 'some' ? ticked.filter((id) => datasetById(id)) : scope === 'selected' && state.selectedId && datasetById(state.selectedId) ? [state.selectedId] : state.datasets.map((d) => d.id);
        if (scope === 'some' && !ids.length) { ui.toast.show(t('soka.scope.tick'), { kind: 'info' }); return; }
        const hasFilters = Object.values(filters).some((f) => f && f.length);
        const byPlace = D.require('ui/soka/place-form').complete(place);
        if (!search.words(text).length && !hasFilters && !byPlace && !place.type && searched) { begin(); return; }
        if (!search.words(text).length && !hasFilters && !byPlace) { ui.toast.show(t('soka.empty.query'), { kind: 'info' }); return; }
        if (place.type && !byPlace) { ui.toast.show(t('soka.place.lacks'), { kind: 'info' }); return; }
        if (scope === 'selected' && !datasetById(state.selectedId)) { ui.toast.show(t('shell.select.dataset'), { kind: 'info' }); return; }
        const mine = ++run; const q = asks(); const missed = /** @type {string[]} */ ([]);
        // With filters alone, only the datasets that have one are asked: every row of the others would be a hit.
        const asking = search.words(text).length || byPlace ? ids : ids.filter((id) => (filters[id] || []).length);
        running = true; searched = true; hit = null; skipped = [];
        render();
        const within = new Map();
        if (byPlace) {
          const spatial = D.require('data/spatial-search');
          for (const id of ids) {
            const rows = await spatial.rowsWithin(id, D.require('ui/soka/place-form').areaOf(q.place)).catch((err) => { D.log('search', 'the places of', id, err); missed.push(id); return null; });
            if (rows) within.set(id, rows);
          }
        }
        let found = [];
        try { found = await search.search(asking, q.text, Object.assign({ filters: q.filters, onSkip: (id) => missed.push(id) }, byPlace ? { rowidsFor: within } : {})); }
        catch (err) { if (mine === run) fail(err); }
        if (mine !== run) return;
        results = found.map((r) => asked(r, q, within.get(r.id))); skipped = missed; running = false;
        store.set({ lastSearch: { text: q.text, hits: results.reduce((n, r) => n + r.count, 0), at: Date.now() } });
        render();
      }

      /** The columns as they are shown: one that holds a word asked for and would be out of sight comes first. @returns {number[]} indexes into r.columns */
      function shownOrder(r) {
        const SIGHT = 4;
        const all = r.columns.map((_c, i) => i);
        const asked = search.words(r.text).map((w) => w.toLowerCase());
        if (!asked.length || all.length <= SIGHT) return all;
        const holds = (i) => r.rows.filter((row) => row[i + 1] !== null && asked.some((w) => String(row[i + 1]).toLowerCase().includes(w))).length;
        const counts = all.map(holds);
        const first = Math.max(...counts.slice(0, SIGHT));
        const best = counts.indexOf(Math.max(...counts));
        return best >= SIGHT && counts[best] > first ? [best].concat(all.filter((i) => i !== best)) : all;
      }

      function resultCard(r) {
        const ds = datasetById(r.id);
        const name = ds ? ds.name : r.id;
        const active = filters[r.id] || [];
        const chips = filterChips(r.id, active);
        const facetRows = r.facets.map((facet) => h('div', { class: 'dm-facet' },
          h('span', { class: 'dm-facet-label', text: colNames.labelOf({ name: facet.column, label: facet.label }, ds) + ':' }),
          h('div', { class: 'dm-chips' }, facet.values.map((v) => h('button', {
            type: 'button', class: 'dm-chip', onclick: () => { filters[r.id] = active.concat([{ column: facet.column, value: v.value, label: v.value === null ? '' : D.require('ui/table').formatCell(v.value, (r.columns.find((c) => c.name === facet.column) || {}).type, { key: facet.column }) }]); runSearch(); },
          }, `${v.value === null ? t('common.missing') : D.require('ui/table').formatCell(v.value, (r.columns.find((c) => c.name === facet.column) || {}).type, { key: facet.column })} (${i18n.formatNumber(v.n)})`)))));
        const table = /** @type {any} */ (h('dm-table', { class: 'dm-search-table', 'aria-label': t('soka.hits', { n: i18n.formatNumber(r.count) }) }));
        table.style.setProperty('--dm-rows', String(r.rows.length));
        const order = r.order || (r.order = shownOrder(r));
        // Sorting on a column asks for the hits again: only the first of them are read here.
        const sortOf = (sort) => (sort ? sort.key + ' ' + sort.dir : '');
        const ordered = async (sort) => {
          if (sortOf(sort) !== sortOf(r.sort)) {
            const next = await search.searchDataset(r.id, r.text, r.filters, { sort, facets: false, rowids: r.within });
            r.sort = sort; r.rows = next.rows;
          }
          return r.rows;
        };
        table.setData({
          columns: order.map((i) => r.columns[i]).map((c) => ({ key: c.name, label: colNames.labelOf(c, ds), description: colNames.aboutOf(c, ds), type: c.type })),
          rowCount: r.rows.length,
          rowProvider: async (start, count, sort) => (await ordered(sort)).slice(start, start + count).map((row) => order.map((i) => row[i + 1])),
          sort: r.sort || null,
        });
        table.addEventListener('dm-row', (e) => { const d = /** @type {CustomEvent} */ (e).detail; hit = { datasetId: r.id, columns: r.columns, row: r.rows[d.index], text: r.text }; renderInspector(); });
        const actions = h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('soka.save.list'), title: t('tip.list.save'), icon: 'list-checks', size: 'sm', onClick: () => saveList(r) }),
          ui.button({ label: t('soka.save.dataset'), title: t('tip.hits.save'), icon: 'table', size: 'sm', onClick: () => saveDataset(r) }),
          ui.button({ label: t('selection.use'), icon: 'list-checks', size: 'sm', title: t('selection.use.hint'), onClick: async () => {
            try {
              const w = await search.whereIn(r.id, r.text, r.filters);
              const made = await D.require('data/selection').setFromWhere(r.id, r.within ? `(${w.sql}) and rowid in (${r.within.join(',')})` : w.sql, w.params);
              ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
            } catch (err) { fail(err); }
          } }),
          ui.button({ title: t('tip.open.bearbeta'), label: t('soka.open.bearbeta'), icon: 'wand-sparkles', size: 'sm', onClick: () => { D.require('data/open-in').open({ store, shell }, r.id); } }));
        return h('div', { class: 'dm-card dm-search-result', 'data-dataset': r.id },
          h('div', { class: 'dm-search-head' }, h('h3', { text: name }), h('dm-badge', { kind: 'accent', text: r.truncated ? t('soka.hits.shown', { shown: i18n.formatNumber(r.rows.length), n: i18n.formatNumber(r.count) }) : t('soka.hits', { n: i18n.formatNumber(r.count) }) })),
          chips.length ? h('div', { class: 'dm-chips' }, chips) : null,
          facetRows.length ? h('div', { class: 'dm-stack-sm' }, facetRows) : null,
          r.count ? table : null, r.count ? actions : null);
      }

      /** A name for what was found: the dataset's, with what was asked for. */
      function nameFor(r) {
        const ds = datasetById(r.id);
        return [ds ? ds.name : '', r.text || lists.describe({ filters: r.filters, place: r.place ? lists.placeOf(r.place) : null })].filter(Boolean).join(r.text ? ' ' : ', ');
      }

      async function saveList(r) {
        const name = await ui.dialog.prompt(t('soka.list.name'), { title: t('soka.save.list'), value: r.text || nameFor(r), required: true });
        if (name === null) return;
        try {
          const rec = await lists.save({ name, datasetId: r.id, text: r.text, filters: r.filters, hits: r.count, place: r.place });
          shell.log(t('soka.list.saved', { name: rec.name }), 'ok');
          ui.toast.show(t('soka.list.saved', { name: rec.name }), { kind: 'ok' });
        } catch (err) { fail(err); }
      }

      async function saveDataset(r) {
        const name = await ui.dialog.prompt(t('soka.list.dataset.name'), { title: t('soka.save.dataset'), value: nameFor(r), required: true });
        if (name === null) return;
        try {
          const rec = { id: null, name, datasetId: r.id, text: r.text, filters: r.filters, place: r.place };
          const meta = await lists.toDataset(rec, name);
          shell.log(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), 'ok');
          ui.toast.show(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), { kind: 'ok' });
        } catch (err) { fail(err); }
      }

      // ---- The saved lists, under the search field until something is asked ----
      /** When a list was last saved or run. @param {any} rec */
      const usedAt = (rec) => [rec.updatedAt, rec.lastRunAt].map((x) => String(x || '')).sort().pop() || '';
      async function readLists() {
        kept = (await lists.list()).sort((a, b) => usedAt(b).localeCompare(usedAt(a)));
        if (slots && tab === 'sok') showLists();
      }
      /** The lists used last, with the rest behind Visa alla; null when there are none. */
      function listsCard() {
        if (!kept || !kept.length) return null;
        const shown = allLists ? kept : kept.slice(0, LISTS_SHOWN);
        return h('div', { class: 'dm-card dm-stack-sm', 'data-soka-lists': String(kept.length) }, h('h3', { text: t('soka.lists') }),
          tree.create({ label: t('soka.lists'), nodes: shown.map((rec) => listNode(rec, datasetById(rec.datasetId))), simple: true, wrap: true,
            onActivate: (node) => { if (node.data.ds) runList(node.data.rec); return true; },
            menu: (node) => listActions(node.data.rec, node.data.ds) }).el,
          shown.length < kept.length ? h('div', null, ui.button({ label: t('soka.lists.show', { n: i18n.formatNumber(kept.length) }), title: t('soka.lists.show.tip'), variant: 'ghost', size: 'sm', 'data-soka-lists-all': '', onClick: () => { allLists = true; render(); } })) : null);
      }
      /** A list's row: its name, what it asks for, its hits, Kör, and the rest under Fler alternativ. */
      function listNode(rec, ds) {
        const more = /** @type {any} */ (h('dm-menu-button', { label: t('tree.menu', { name: rec.name }), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost' }));
        more.items = () => listActions(rec, ds);
        return {
          id: 'l:' + rec.id, label: rec.name, icon: rec.kind === 'query' ? 'filter' : 'text-search', data: { rec, ds }, rowAttrs: { 'data-list': rec.id },
          // On a phone the rows have only their names: two of the same name say whose they are.
          rowClass: kept.some((o) => o.id !== rec.id && sameName(o.name, rec.name)) ? 'dm-tree-alike' : '',
          // What it asks for, unless the name says just that.
          sub: [ds ? ds.name : t('soka.lists.missing'), lists.describe(rec) === rec.name ? '' : lists.describe(rec) || t('soka.lists.all'), rec.hits === null ? '' : t('soka.lists.hits', { n: i18n.formatNumber(rec.hits) }), i18n.formatDateTime(rec.updatedAt)].filter(Boolean).join(' · '),
          trailing: h('span', { class: 'dm-row' }, ui.button({ title: t('tip.list.run'), label: t('soka.lists.run'), icon: 'play', size: 'sm', disabled: !ds, onClick: () => runList(rec) }), more),
        };
      }
      function sameName(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
      function listActions(rec, ds) {
        return [
          { label: t('soka.save.dataset'), icon: 'table', disabled: !ds, onSelect: async () => {
            const name = await ui.dialog.prompt(t('soka.list.dataset.name'), { title: t('soka.save.dataset'), value: rec.name, required: true });
            if (name === null) return;
            try { const m = await lists.toDataset(rec, name); shell.log(t('soka.list.dataset.done', { name: m.name, n: i18n.formatNumber(m.rowCount || 0) }), 'ok'); } catch (err) { fail(err); }
          } },
          { label: t('common.rename'), icon: 'pencil', onSelect: async () => {
            const name = await ui.dialog.prompt(t('soka.list.name'), { title: t('common.rename'), value: rec.name, required: true });
            if (name === null) return;
            try { await lists.save(Object.assign({}, rec, { name })); } catch (err) { fail(err); }
          } },
          { label: t('common.delete'), icon: 'trash-2', danger: true, onSelect: async () => {
            if (await ui.dialog.confirm(t('soka.lists.delete.confirm', { name: rec.name }), { okLabel: t('common.delete'), danger: true })) { await lists.remove(rec.id); shell.log(t('soka.lists.deleted', { name: rec.name }), 'ok'); }
          } },
        ];
      }

      /** Run a list: a search shows its hits under the field, a query opens in the Fråga tab. */
      async function runList(rec) {
        if (rec.kind === 'query') {
          tab = 'fraga'; render();
          try { await queryTab.setList(rec); } catch (err) { fail(err); }
          return;
        }
        text = rec.text; scope = 'selected'; filters = { [rec.datasetId]: rec.filters.slice() };
        for (const key of Object.keys(place)) delete place[key];
        Object.assign(place, { type: '' }, rec.place || {});
        store.set({ selectedId: rec.datasetId });
        const mine = ++run; const q = asks();
        tab = 'sok'; searched = true; running = true; hit = null; skipped = [];
        render();
        let got = /** @type {any[]} */ ([]);
        try { const res = await lists.run(rec); got = [asked(res, q, res.within)]; } catch (err) { if (mine === run) fail(err); }
        if (mine !== run) return;
        results = got;
        running = false;
        render();
      }

      // ---- inspector ----
      /**
       * A value that is written for programs, as a person reads it: a shape as what it is and its number of points, and sets of
       * properties a line each. Null for anything else. @param {any} value @returns {Node|string|null}
       */
      function readable(value) {
        if (typeof value !== 'string' || !/^\s*[{[]/.test(value)) return null;
        let data; try { data = JSON.parse(value); } catch (_err) { return null; }
        if (!data || typeof data !== 'object') return null;
        if (typeof data.type === 'string' && Array.isArray(data.coordinates)) {
          if (data.type === 'Point') return t('soka.value.point', { lat: i18n.formatNumber(data.coordinates[1]), lon: i18n.formatNumber(data.coordinates[0]) });
          const points = (c) => (Array.isArray(c) ? (typeof c[0] === 'number' ? 1 : c.reduce((n, x) => n + points(x), 0)) : 0);
          return t(/Polygon/.test(data.type) ? 'soka.value.area' : 'soka.value.line', { n: i18n.formatNumber(points(data.coordinates)) });
        }
        const MAX = 30;
        const lines = [];
        const walk = (v, path) => {
          if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? path : path.concat(k)); return; }
          if (v === null || v === '') return;
          lines.push(`${path.join(': ')}${path.length ? ' = ' : ''}${typeof v === 'number' ? i18n.formatNumber(v) : typeof v === 'boolean' ? t(v ? 'common.yes' : 'common.no') : v}`);
        };
        walk(data, []);
        if (!lines.length) return null;
        return h('div', { class: 'dm-stack-xs' }, lines.slice(0, MAX).map((x) => h('div', { text: x })), lines.length > MAX ? h('div', { class: 'dm-help', text: t('soka.value.more', { n: i18n.formatNumber(lines.length - MAX) }) }) : null);
      }
      /**
       * The inspector (B-154, F589): the hit chosen as one part alone, without a heading (its dataset and row on a line of its own),
       * or one short line whose tip says more (B-151).
       */
      function renderInspector() {
        if (!slots) return;
        const lone = (id, content) => paneSections.render(slots.right, 'pane.right.soka', [{ id, content }]);
        if (tab === 'fraga') { lone('hint', paneSections.hint(t('fraga.right'), t('fraga.inspector'))); return; }
        if (!hit || !datasetById(hit.datasetId)) { lone('hint', paneSections.hint(t('soka.inspector.hint'))); return; }
        const ds = datasetById(hit.datasetId);
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = hit.columns.map((c, i) => ({ label: colNames.labelOf(c, ds), value: hit.row[i + 1] === null ? '' : readable(hit.row[i + 1]) || D.require('ui/table').formatCell(hit.row[i + 1], c.type, { key: c.name }) }));
        // The ways on stand before the values, which can be many.
        lone('hit', [
          h('p', { class: 'dm-small', 'data-soka-hit-where': '', text: [ds ? ds.name : '', t('soka.hit.row', { n: i18n.formatNumber(hit.row[0]) })].filter(Boolean).join(' · ') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.hit.open'), label: t(hits.targetOf(ds, hit).label), icon: hits.targetOf(ds, hit).icon, size: 'sm', onClick: () => hits.open({ store, shell }, ds, hit, hit.text) }), similarMenu(ds, hit)),
          kv]);
      }

      /**
       * Välj lika for a building element found (B-143): every element of the model with the same class, type, material or storey
       * (data/model similarWhere) becomes the selection, which Bearbeta's model view shows; nothing for other hits.
       */
      function similarMenu(ds, found) {
        if (!ds || kinds.of(ds) !== kinds.PROFILES.model || kinds.isDxf(ds) || !kinds.shown(ds)) return null;
        const menu = /** @type {any} */ (h('dm-menu-button', { label: t('model.similar'), icon: 'copy', size: 'sm', title: t('soka.similar.tip'), 'data-soka-similar': '' }));
        const choose = async (by) => {
          try {
            const model = await D.ensure(['model'], () => D.require('data/model'));
            const engine = (await D.require('data/datasets').ensureOpen(ds.id)).engine;
            const res = await engine.exec('select typ, typnamn, material, vaning from data where rowid = ?', [found.row[0]]);
            const v = res[0] && res[0].values[0];
            const like = v ? model.similarWhere({ typ: v[0], typnamn: v[1], material: v[2], vaning: v[3] }, by) : null;
            const made = like ? await D.require('data/selection').setFromWhere(ds.id, like.sql, like.params, t('model.similar')) : null;
            if (!made || !made.rowids.length) { ui.toast.show(t('soka.similar.none'), { kind: 'info' }); return; }
            ui.toast.show(t('selection.made', { n: i18n.formatNumber(made.rowids.length) }), { kind: 'ok', action: { label: t('soka.open.bearbeta'), onClick: () => { D.require('data/open-in').open({ store, shell }, ds.id); } } });
          } catch (err) { fail(err); }
        };
        menu.items = [['class', 'model.similar.class'], ['type', 'model.similar.type'], ['material', 'model.similar.material'], ['container', 'model.similar.container']]
          .map(([by, key]) => ({ id: by, label: t(key), onSelect: () => { void choose(by); } }));
        return menu;
      }

      // Command palette: jump to the search field.
      if (ctx.palette) {
        ctx.palette.register(() => [{ id: 'soka:focus', label: t('soka.palette'), hint: t('mode.soka.desc'), group: t('palette.group.actions'), icon: 'text-search', run: () => { tab = 'sok'; shell.activate('soka'); setTimeout(() => { if (queryInput) queryInput.focus(); }, 0); } }]);
      }

      return { id: 'soka', activate, deactivate, get queryTab() { return queryTab; } };
    }
    return { createMode, TABS };
  });
})();
