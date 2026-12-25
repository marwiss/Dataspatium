// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Söka": find and list without code. Tabs: Sök (full text across datasets with facets to narrow by) and
 * Listor (saved selections that run again and can become datasets). Fråga (the visual query builder) is added
 * in 2.2. The inspector shows the selected hit as a record.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/soka', ['ui/base', 'analysis/search', 'data/lists', 'ui/soka/query', 'data/kinds', 'platform/tier', 'ui/pane-sections', 'ui/tree', 'data/column-names'], (base, search, lists, queryTabMod, kinds, tier, paneSections, tree, colNames) => {
    const { h, t, i18n, replace } = base;
    const TABS = ['sok', 'fraga', 'listor'];
    const TAB_ICONS = { sok: 'text-search', fraga: 'filter', listor: 'list-checks' };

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
      /** @type {Record<string, Array<{column: string, value: any}>>} */
      let filters = {};
      /** @type {any[]} results of the last search */
      let results = [];
      let searched = false;
      let running = false;
      /** The search begun last: an earlier one that ends after it says nothing. */
      let run = 0;
      /** @type {{datasetId: string, columns: any[], row: any[]}|null} */
      let hit = null;
      /** The area searched in, and the rows of each dataset inside it. */
      const place = { type: '' };
      let placeRows = new Map();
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
        unsubLists = lists.subscribe(() => { if (tab === 'listor') render(); });
        render();
        consumePending(store.get());
      }

      /** A search handed over by another part of the app (the course): run it in the selected dataset. */
      function consumePending(state) {
        const pending = state.pendingSearch;
        if (!pending) return;
        store.set({ pendingSearch: null });
        text = String(pending.text || '');
        scope = state.selectedId ? 'selected' : 'all';
        tab = 'sok';
        render();
        runSearch();
      }
      function deactivate() { slots = null; if (unsubscribe) { unsubscribe(); unsubscribe = null; } if (unsubLists) { unsubLists(); unsubLists = null; } }

      function render() {
        if (!slots) return;
        const state = store.get();
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }) });
        const tabsEl = /** @type {any} */ (h('dm-tabs'));
        tabsEl.tabs = TABS.map((id) => ({ id, label: t('soka.tabs.' + id), icon: TAB_ICONS[id] }));
        tabsEl.active = tab;
        tabsEl.addEventListener('dm-change', (e) => { tab = /** @type {CustomEvent} */ (e).detail.id; render(); });
        const at = drawn === tab ? slots.center.scrollTop : 0;
        const back = () => { if (slots && drawn === tab) slots.center.scrollTop = at; };
        drawn = tab;
        const body = h('div', { class: 'dm-stack' });
        replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('text-search', 20), t('soka.title'))), tabsEl, body);
        if (tab === 'sok') { renderSearch(body); back(); } else if (tab === 'fraga') renderQuery(body).then(back).catch(fail); else renderLists(body).then(back).catch(fail);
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
        queryInput = /** @type {any} */ (h('dm-input', { label: t('soka.query'), placeholder: t('soka.query.placeholder'), value: text, 'data-course': 'search' }));
        // What is typed stays when the view is drawn again, as when a dataset is chosen in the list.
        queryInput.addEventListener('input', () => { text = String(queryInput.value || ''); });
        queryInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
        const scopeSel = /** @type {any} */ (h('dm-select', { label: t('soka.scope') }));
        scopeSel.options = [{ value: 'all', label: t('soka.scope.all') }, { value: 'selected', label: t('soka.scope.selected') }];
        scopeSel.value = scope;
        scopeSel.addEventListener('change', () => { scope = scopeSel.value; });
        const runBtn = ui.button({ title: t('tip.soka.run'), label: t('soka.run'), icon: 'text-search', variant: 'primary', loading: running, onClick: () => runSearch() });
        const form = h('div', { class: 'dm-card dm-stack' },
          h('div', { class: 'dm-form-grid' }, queryInput, scopeSel),
          placeForm(),
          h('div', { class: 'dm-row-wrap' }, runBtn, h('span', { class: 'dm-help', text: t('soka.help') })));
        const out = [];
        if (!store.get().datasets.length) out.push(h('dm-empty-state', { icon: 'text-search', heading: t('soka.empty.title'), text: t('shell.no.datasets.hint'), 'data-soka-nothing': '' }, ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', onClick: () => shell.activate('inhamta') })));
        else if (!searched) out.push(h('dm-empty-state', { icon: 'text-search', heading: t('soka.empty.title'), text: t('soka.empty.query') }));
        else if (!left.length && !gone) out.push(noHits());
        else for (const r of left) out.push(resultCard(r));
        if (gone && !running) out.push(h('p', { class: 'dm-help', 'data-soka-gone': String(gone), text: t('soka.gone', { n: i18n.formatNumber(gone) }) }));
        replace(body, form, ...out);
      }

      /** Nothing found: the filters still chosen are named, since the cards that show them are gone, and can be taken away. */
      function noHits() {
        const on = Object.entries(filters).filter(([id, list]) => list && list.length && datasetById(id));
        return h('div', { class: 'dm-stack-sm', 'data-soka-nohits': '' },
          h('p', { class: 'dm-help', text: t('soka.nohits') }),
          on.length ? h('div', { class: 'dm-chips' }, on.flatMap(([id, list]) => filterChips(id, list))) : null,
          on.length ? h('div', null, ui.button({ title: t('tip.soka.clear'), label: t('dash.filter.clear'), icon: 'x', size: 'sm', 'data-soka-clear': '', onClick: () => { filters = {}; if (search.words(text).length || D.require('ui/soka/place-form').complete(place)) runSearch(); else { run++; running = searched = false; render(); } } })) : null);
      }
      /** The filters on for a dataset, each a chip that takes it away. @param {string} id @param {any[]} active */
      function filterChips(id, active) {
        return active.map((f) => h('button', { type: 'button', class: 'dm-chip', 'aria-pressed': 'true', title: t('soka.filter.clear'), onclick: () => { filters[id] = active.filter((x) => x !== f); runSearch(); } },
          `${f.column} = ${f.value === null ? t('common.missing') : f.label || f.value}`, ' ', ui.icon('x', 12)));
      }

      /** Finding by where things are: in a municipality or county, or near a point. */
      function placeForm() {
        const fields = D.require('ui/soka/place-form').create(place, { any: true });
        fields.addEventListener('keydown', (e) => { if (e.key === 'Enter' && /** @type {HTMLElement} */ (e.target).tagName === 'INPUT') { e.preventDefault(); runSearch(); } });
        return h('details', { class: 'dm-more', open: place.type ? '' : null }, h('summary', { text: t('soka.place.more') }), h('div', { class: 'dm-stack-sm' }, fields, h('p', { class: 'dm-help dm-small', text: t('soka.place.help') })));
      }

      /** A result with what was asked for, which the fields may have left since. @param {any} r @param {number[]} [within] */
      function asked(r, within) { return Object.assign(r, { text, filters: (filters[r.id] || []).slice(), within }); }

      async function runSearch() {
        if (!slots) return;
        text = queryInput ? String(queryInput.value || '') : text;
        const state = store.get();
        const ids = scope === 'selected' && state.selectedId && datasetById(state.selectedId) ? [state.selectedId] : state.datasets.map((d) => d.id);
        const hasFilters = Object.values(filters).some((f) => f && f.length);
        const byPlace = D.require('ui/soka/place-form').complete(place);
        if (!search.words(text).length && !hasFilters && !byPlace) { ui.toast.show(t('soka.empty.query'), { kind: 'info' }); return; }
        const mine = ++run;
        running = true; searched = true; hit = null;
        render();
        const within = new Map();
        if (byPlace) {
          const spatial = D.require('data/spatial-search');
          for (const id of ids) {
            const rows = await spatial.rowsWithin(id, D.require('ui/soka/place-form').areaOf(place)).catch(() => null);
            if (rows) within.set(id, rows);
          }
        }
        let found = [];
        try { found = await search.search(ids, text, byPlace ? { filters, rowidsFor: within } : { filters }); }
        catch (err) { if (mine === run) fail(err); }
        if (mine !== run) return;
        results = found.map((r) => asked(r, within.get(r.id))); placeRows = within; running = false;
        store.set({ lastSearch: { text, hits: results.reduce((n, r) => n + r.count, 0), at: Date.now() } });
        render();
      }

      /** The columns as they are shown: one that holds a word asked for and would be out of sight comes first. @returns {number[]} indexes into r.columns */
      function shownOrder(r) {
        const SIGHT = 4;
        const all = r.columns.map((_c, i) => i);
        const asked = search.words(text).map((w) => w.toLowerCase());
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
        table.addEventListener('dm-row', (e) => { const d = /** @type {CustomEvent} */ (e).detail; hit = { datasetId: r.id, columns: r.columns, row: r.rows[d.index] }; renderInspector(); });
        const actions = h('div', { class: 'dm-row-wrap' },
          ui.button({ label: t('soka.save.list'), title: t('tip.list.save'), icon: 'list-checks', size: 'sm', onClick: () => saveList(r) }),
          ui.button({ label: t('soka.save.dataset'), title: t('tip.hits.save'), icon: 'table', size: 'sm', onClick: () => saveDataset(r) }),
          ui.button({ label: t('selection.use'), icon: 'list-checks', size: 'sm', title: t('selection.use.hint'), onClick: async () => {
            const w = await search.whereIn(r.id, text, filters[r.id] || []);
            const within = placeRows.get(r.id);
            const made = await D.require('data/selection').setFromWhere(r.id, within ? `(${w.sql}) and rowid in (${within.join(',')})` : w.sql, w.params);
            ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
          } }),
          ui.button({ title: t('tip.open.bearbeta'), label: t('soka.open.bearbeta'), icon: 'wand-sparkles', size: 'sm', onClick: () => { D.require('data/open-in').open({ store, shell }, r.id); } }));
        return h('div', { class: 'dm-card dm-search-result', 'data-dataset': r.id },
          h('div', { class: 'dm-search-head' }, h('h3', { text: name }), h('dm-badge', { kind: 'accent', text: r.truncated ? t('soka.hits.shown', { shown: i18n.formatNumber(r.rows.length), n: i18n.formatNumber(r.count) }) : t('soka.hits', { n: i18n.formatNumber(r.count) }) })),
          chips.length ? h('div', { class: 'dm-chips' }, chips) : null,
          facetRows.length ? h('div', { class: 'dm-stack-sm' }, facetRows) : null,
          table, actions);
      }

      /** A name for what was found: the dataset's, with what was asked for. */
      function nameFor(r) {
        const ds = datasetById(r.id);
        return [ds ? ds.name : '', text || lists.describe({ filters: filters[r.id] || [], place: r.within ? lists.placeOf(place) : null })].filter(Boolean).join(text ? ' ' : ', ');
      }

      async function saveList(r) {
        const name = await ui.dialog.prompt(t('soka.list.name'), { title: t('soka.save.list'), value: text || nameFor(r), required: true });
        if (name === null) return;
        try {
          const rec = await lists.save({ name, datasetId: r.id, text, filters: filters[r.id] || [], hits: r.count, place: r.within ? place : undefined });
          shell.log(t('soka.list.saved', { name: rec.name }), 'ok');
          ui.toast.show(t('soka.list.saved', { name: rec.name }), { kind: 'ok' });
        } catch (err) { fail(err); }
      }

      async function saveDataset(r) {
        const name = await ui.dialog.prompt(t('soka.list.dataset.name'), { title: t('soka.save.dataset'), value: nameFor(r), required: true });
        if (name === null) return;
        try {
          const rec = { id: null, name, datasetId: r.id, text, filters: filters[r.id] || [], place: r.within ? place : undefined };
          const meta = await lists.toDataset(rec, name);
          shell.log(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), 'ok');
          ui.toast.show(t('soka.list.dataset.done', { name: meta.name, n: i18n.formatNumber(meta.rowCount || 0) }), { kind: 'ok' });
        } catch (err) { fail(err); }
      }

      // ---- Listor ----
      async function renderLists(body) {
        const all = await lists.list();
        if (!slots || tab !== 'listor') return;
        if (!all.length) { replace(body, h('dm-empty-state', { icon: 'list-checks', heading: t('soka.tabs.listor'), text: t('soka.lists.empty') })); return; }
        /** The lists under the dataset they were made from, in the datasets' own order; those whose dataset is gone last. */
        const groups = new Map();
        for (const rec of all) { if (!groups.has(rec.datasetId)) groups.set(rec.datasetId, []); groups.get(rec.datasetId).push(rec); }
        const order = store.get().datasets.map((d) => d.id);
        const at = (id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
        const nodes = Array.from(groups.keys()).sort((a, b) => at(a) - at(b)).map((id) => {
          const ds = datasetById(id);
          return { id: 'd:' + id, label: ds ? ds.name : t('soka.lists.missing'), icon: ds ? kinds.lookOf(ds).icon : 'circle-help', count: groups.get(id).length, children: groups.get(id).map((rec) => listNode(rec, ds)) };
        });
        replace(body, tree.create({ label: t('soka.tabs.listor'), nodes, simple: true, guides: true, wrap: true, memory: 'soka.lists',
          onActivate: (node) => { if (!node.data) return false; if (node.data.ds) runList(node.data.rec); return true; },
          menu: (node) => (node.data ? listActions(node.data.rec, node.data.ds) : []) }).el);
      }
      /** A list's row: its name, what it asks for, its hits, Kör, and the rest under Fler alternativ. */
      function listNode(rec, ds) {
        const more = /** @type {any} */ (h('dm-menu-button', { label: t('tree.menu', { name: rec.name }), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost' }));
        more.items = () => listActions(rec, ds);
        return {
          id: 'l:' + rec.id, label: rec.name, icon: rec.kind === 'query' ? 'filter' : 'text-search', data: { rec, ds }, rowAttrs: { 'data-list': rec.id },
          // What it asks for, unless the name says just that.
          sub: [lists.describe(rec) === rec.name ? '' : lists.describe(rec) || t('soka.lists.all'), rec.hits === null ? '' : t('soka.lists.hits', { n: i18n.formatNumber(rec.hits) }), i18n.formatDateTime(rec.updatedAt)].filter(Boolean).join(' · '),
          trailing: h('span', { class: 'dm-row' }, ui.button({ title: t('tip.list.run'), label: t('soka.lists.run'), icon: 'play', size: 'sm', disabled: !ds, onClick: () => runList(rec) }), more),
        };
      }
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

      /** Run a list: a search shows its hits in the Sök tab, a query opens in the Fråga tab. */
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
        tab = 'sok'; searched = true; running = true; hit = null;
        render();
        placeRows = new Map();
        try {
          const res = await lists.run(rec);
          if (rec.place) placeRows.set(rec.datasetId, res.within);
          results = [asked(res, res.within)];
        } catch (err) { fail(err); results = []; }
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
        if (tab === 'listor') { lone('hint', paneSections.hint(t('soka.lists.right'), t('soka.lists.inspector'))); return; }
        if (tab === 'fraga') { lone('hint', paneSections.hint(t('fraga.right'), t('fraga.inspector'))); return; }
        if (!hit || !datasetById(hit.datasetId)) { lone('hint', paneSections.hint(t('soka.inspector.hint'))); return; }
        const ds = datasetById(hit.datasetId);
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = hit.columns.map((c, i) => ({ label: colNames.labelOf(c, ds), value: hit.row[i + 1] === null ? '' : readable(hit.row[i + 1]) || D.require('ui/table').formatCell(hit.row[i + 1], c.type, { key: c.name }) }));
        // The ways on stand before the values, which can be many.
        lone('hit', [
          h('p', { class: 'dm-small', 'data-soka-hit-where': '', text: [ds ? ds.name : '', t('soka.hit.row', { n: i18n.formatNumber(hit.row[0]) })].filter(Boolean).join(' · ') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ title: t('tip.hit.open'), label: t(hitTarget(ds, hit).label), icon: hitTarget(ds, hit).icon, size: 'sm', onClick: () => openHit(ds, hit) }), similarMenu(ds, hit)),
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

      /**
       * Where a hit lives: a page, a picture, a node, a building element, a place on a map, or a row in the table. The map view
       * belongs to BIM och GIS (platform/tier); below it a place is its row.
       */
      function hitTarget(ds, found) {
        const value = (name) => { const i = found.columns.findIndex((c) => c.name === name); return i < 0 ? undefined : found.row[i + 1]; };
        const id = found.datasetId;
        const rowid = found.row[0];
        const own = kinds.shown(ds) ? kinds.of(ds).hit : null;
        if (own) return own(value, id);
        const leaflet = D.require('viz/leaflet');
        // The map only where the tier shows Bearbeta's map; below it the hit opens its row in the table.
        if (tier.shows('view:map') && leaflet.mapDefault(found.columns)) return { label: 'soka.open.map', icon: 'map', store: { openMapRow: { datasetId: id, rowid } } };
        return { label: 'soka.open.row', icon: 'table', store: { openRow: { datasetId: id, rowid } } };
      }
      function openHit(ds, found) {
        const to = /** @type {any} */ (hitTarget(ds, found).store);
        // A document opens at the paragraph found, with the words looked for marked (P-1207).
        if (to.openDocument) Object.assign(to.openDocument, { rowid: found.row[0], find: search.words(text) });
        D.require('data/open-in').open({ store, shell }, found.datasetId, to);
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
