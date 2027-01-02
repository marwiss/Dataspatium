// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Hantera": datasets (overview, columns, comments, history, rename, delete) and the workspace
 * (storage status, backup and restore as ZIP, the portable folder, API refresh). Sharing lives in Dela.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/hantera', ['ui/base', 'data/watches', 'platform/storage/folder', 'ui/share/bundle', 'ui/batch-actions', 'data/kinds', 'platform/tier', 'api/connectors', 'ui/datasets/new-dataset', 'ui/datasets/saved-fetches', 'ui/datasets/kept-pages', 'ui/datasets/server-send', 'ui/pane-sections', 'ui/view-bar', 'data/ruleset-choice', 'platform/turns', 'ui/settings/rows'], (base, watches, folder, share, batch, kinds, tier, connectors, newDataset, savedFetches, keptPages, serverSend, paneSections, viewBar, ruleChoice, turns, settingRows) => {
    const { h, t, i18n, replace } = base;
    /** The folds of the inspector's sections in Hantera (B-154). */
    const RIGHT = 'pane.right.hantera';
    /** api/runner, which loads with the group 'families' (src/boot.js) the first time a dataset is fetched again from here. */
    const runnerOf = () => D.ensure(['families'], () => D.require('api/runner'));
    const WORKSPACE = '__workspace';
    const FLOWS = '__flows';
    const LIBRARY = '__library';
    /** Sparade hämtningar: the datasets from an API or the bridge, updated with one click (ui/datasets/saved-fetches). */
    const SAVED = '__saved';
    /** The page Servrar: the OpenCDE servers added as sources, and what has been fetched from each. */
    const SERVERS = '__servers';

    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      // Writing to a pinned server from the tree: a dataset dropped on its project or folder, and a container's snabbmeny.
      const writer = serverSend.create(ctx);
      /** What the dataset page shown scrolls, and what keeps it in place when it is drawn again: the card from the CDE where it is in sight. @type {{id: string, el: HTMLElement}|null} */
      let page = null; const place = D.require('ui/keep-place').create(['[data-card="cde"]']);
      /** The table of the page's columns, and whether the page is to be drawn when nothing is written in it. @type {any} */
      let facts = null; let owed = false;
      let slots = null; let tab = 'overview'; let unsubscribe = null; let unsubFolder = null;
      /** The inspector as sections (ui/pane-sections, B-154): one part alone without a heading, several that fold. */
      const inspect = (sections, item = '') => paneSections.render(slots.right, RIGHT, sections, item);
      const lone = (id, content) => inspect([{ id, content }]);
      /** @type {any} */ let flowsUi = null; let libraryUi = null;
      /** The forms of Ny datamängd and the page Sparade hämtningar, made at first use and kept while the mode lives. */
      /** @type {any} */ let newUi = null; /** @type {any} */ let savedUi = null;
      /** The folder the next form drawn takes, set when it was opened. @type {string|null} */
      let pendingFolder = null;

      /**
       * A page asked for from elsewhere (Inhämta's old links #/inhamta/newtable and #/inhamta/saved, the palette): {page} is the id
       * of a form of Ny datamängd or 'saved'.
       */
      function consumePending(state) {
        const p = state.pendingManage;
        store.set({ pendingManage: null });
        if (!p || !p.page) return;
        openPage(p.page);
      }

      function activate(s) {
        slots = s;
        if (store.get().pendingManage) consumePending(store.get());
        unsubscribe = store.subscribe((state, changed) => {
          if (changed.includes('pendingManage') && state.pendingManage) { consumePending(state); return; }
          // The dataset a form of Ny datamängd just made is chosen by the shell; the form stays, with its buttons for what comes next.
          if (changed.includes('selectedId') && newUi && newDataset.idOfPage(shownId) && state.selectedId !== shownId && newUi.claims(state.selectedId)) { store.set({ selectedId: shownId }); return; }
          // What a column was given is a change of the dataset: the page is not drawn anew under the next field (the list read again brings the trash too).
          if (tab === 'columns' && facts && facts.el.isConnected && facts.busy() && changed.every((x) => x === 'datasets' || x === 'trash') && state.selectedId === facts.id) { owed = true; return; }
          if (changed.includes('datasets') || changed.includes('selectedId') || changed.includes('selectedIds') || (changed.includes('flowsTab') && state.flowsTab)) render();
        });
        // Re-render the workspace view when the portable folder finishes an automatic save.
        unsubFolder = services.workspace.onFolder((status) => { if (slots && !status.busy && store.get().selectedId === WORKSPACE) render(); });
        render();
        // The importers (the group 'import') on idle time, for the first file chosen or dropped.
        services.importer.loadAhead();
      }
      function deactivate() {
        place.stop(); slots = null; facts = null; owed = false;
        if (libraryUi) { libraryUi.destroy(); libraryUi = null; }
        if (unsubscribe) unsubscribe();
        if (unsubFolder) unsubFolder();
        if (flowsUi) { flowsUi.destroy(); flowsUi = null; }
        if (newUi) newUi.destroy();
        if (savedUi) savedUi.destroy();
      }

      /**
       * The folder a new dataset goes into: the one folder checked, else the folder of the dataset that is open, else the top.
       * @returns {string}
       */
      function folderHere() {
        const state = store.get();
        const checked = ui.datasetList.checkedFolders(state.datasets, state.selectedIds || []);
        if (checked.length === 1) return checked[0];
        const open = state.datasets.find((d) => d.id === state.selectedId);
        return open ? open.folder || '' : '';
      }
      /** Open a form of Ny datamängd as Hantera's page. @param {string} id @param {string} where the folder */
      function openNew(id, where) {
        if (!newUi) newUi = newDataset.create(ctx);
        pendingFolder = where;
        // The form has the window, and its first field the keys: the menu that opened it lies in the object panel, a sheet where it is narrow.
        newUi.focusNext();
        if (store.get().selectedId === newDataset.pageOf(id)) render(); else store.set({ selectedId: newDataset.pageOf(id) });
        shell.closeSheets();
      }
      /** The menu Ny datamängd: the forms the tier shows. Its name is written out until the panel is too narrow for it (P-897). */
      function newMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('newdataset.button'), icon: 'plus', size: 'sm', title: t('newdataset.button.tip'), 'data-compact': 'last', 'data-new-dataset': '' }));
        btn.items = () => newDataset.menuItems((id) => openNew(id, folderHere()));
        btn.addEventListener('pointerenter', () => { for (const it of newDataset.shownItems()) newDataset.loadAhead(it.id); }, { once: true });
        return btn;
      }

      /** The descriptions (DCAT) written and not saved, by dataset. @type {Map<string, any>} */
      const unsavedDcat = new Map();
      /** Counts the drawings, so that a dataset's page whose drawing waited does not cover what was chosen after it. */
      let drawn = 0;
      /** The page drawn last (a form's page, a dataset's id …). @type {string|null} */
      let shownId = null;
      /** Whether a dataset is chosen whose page does not stand yet: nothing is removed until it does (P-2035). */
      let changing = false;
      /** The tree's own actions, whose Ta bort (its tool, Delete and the snabbmeny) waits for the page. @type {any} */
      let treeActions = null;
      const actionsHere = () => treeActions || (treeActions = Object.assign({}, batch.treeActions(ctx), { remove: async (/** @type {any} */ units) => (changing ? false : batch.removeUnits(ctx, units)) }));
      /** A page of its own that is read first: one that fails is said, and the page before is not left held. @param {Promise<any>} coming @param {string} name */
      function comes(coming, name) { if (shell.awaitView) void shell.awaitView(coming, name, () => render()); coming.catch((err) => D.require('ui/overlays').failed(shell, err)); }
      /** Which of the pages below the tree have something in them; the others stand folded under Mer i arbetsytan (H4). */
      let filled = /** @type {Record<string, boolean>} */ ({});
      const countPages = () => { keptPages.filled().then((now) => { if (JSON.stringify(now) === JSON.stringify(filled)) return; filled = now; if (slots) renderList(); }).catch((err) => D.log('hantera', 'pages', err)); };
      /** The datasets' tree and the pages below it. */
      function renderList() {
        const state = store.get(); const selectedIds = state.selectedIds || []; const fetched = savedFetches.datasetsOf(state.datasets).length;
        ui.datasetList.render(slots.left, {
          datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }),
          // The tree's place and Arbetsyta open the workspace's page (storage, backup, the portable folder).
          workspaceId: WORKSPACE,
          more: t('hantera.more'), extra: [{ id: SAVED, label: t('api.saved.title'), icon: 'refresh-cw', sub: t('api.saved.hint', { n: fetched }), more: !fetched }, { id: FLOWS, label: t('flows.title'), icon: 'play', sub: t('flows.sub'), more: !filled.flows }, { id: LIBRARY, label: t('library.title'), icon: 'book-open', sub: t('library.sub'), more: !filled.library }, { id: SERVERS, label: t('servers.title'), icon: 'network', sub: t('servers.sub'), more: !filled.servers }],
          // Several datasets at once: check boxes, the batch actions, and the folders changed here alone: the tools above the tree,
          // their keys and the snabbmeny, and drag and drop into folders.
          multi: true, selectedIds, onToggle: (ids) => store.set({ selectedIds: ids }),
          onMove: (ids, path) => batch.move(ctx, ids, path), actions: actionsHere(), server: writer,
          // Ny datamängd beside Ny mapp: the forms that make an empty dataset in the folder chosen.
          lead: newMenu(),
          tools: selectedIds.length ? [
            ui.button({ title: `${t('tip.batch.open')}: ${i18n.listOf(state.datasets.filter((d) => selectedIds.includes(d.id)).map((d) => d.name), 5)}`, label: t('datasets.batch.button'), icon: 'chevron-down', size: 'sm', haspopup: 'menu', 'data-course': 'batch', onClick: () => batch.open(ctx, selectedIds, () => slots && slots.left.querySelector('[data-course="batch"] button')) }),
            batch.togetherButton(ctx, selectedIds),
            ui.button({ label: t('datasets.batch.clear'), variant: 'ghost', size: 'sm', title: t('datasets.batch.clear.tip'), onClick: () => store.set({ selectedIds: [] }) }),
          ] : [],
        });
      }
      function render() {
        if (!slots) return;
        const my = ++drawn;
        const state = store.get();
        // The page of what was chosen before works on that: it answers nothing until the next one stands.
        if (state.selectedId !== shownId && slots.center.firstChild) { shell.holdView('hantera'); changing = true; }
        shownId = state.selectedId;
        if (!state.datasets.some((d) => d.id === shownId)) changing = false;
        renderList(); countPages();
        const selected = state.datasets.find((d) => d.id === state.selectedId);
        const newId = newDataset.idOfPage(state.selectedId);
        if (state.selectedId !== FLOWS && flowsUi) { flowsUi.destroy(); flowsUi = null; }
        if (state.selectedId !== LIBRARY && libraryUi) { libraryUi.destroy(); libraryUi = null; }
        if (!newId && newUi) newUi.leave();
        if (newId) renderNew(newId);
        else if (state.selectedId === SAVED) { if (!savedUi) savedUi = savedFetches.create(ctx); savedUi.render({ center: slots.center, right: slots.right }); }
        else if (state.selectedId === SERVERS) comes(renderServers(my), t('servers.title'));
        else if (state.selectedId === LIBRARY) renderLibrary();
        else if (state.selectedId === FLOWS) renderFlows();
        else if (state.selectedId === WORKSPACE) { comes(renderWorkspace(my), t('datasets.storage.title')); renderWorkspaceInspector(); }
        else if (selected) {
          // The dataset can be removed (here or in another tab) while its views load; only report other errors.
          const coming = renderDataset(selected, my); if (shell.awaitView) void shell.awaitView(coming, selected.name, () => render());
          coming.catch(async (err) => { if (await services.datasets.get(selected.id)) D.require('ui/overlays').failed(shell, err); }).finally(() => { if (my === drawn) changing = false; });
          renderInspector(selected);
        }
        else { renderEmpty(); lone('hint', paneSections.hint(t('mode.hantera.desc'))); }
      }

      /** A form of Ny datamängd; one the tier hides gives way to the empty page. @param {string} id */
      function renderNew(id) {
        if (!newUi) newUi = newDataset.create(ctx);
        const options = pendingFolder === null ? {} : { folder: pendingFolder };
        pendingFolder = null;
        if (!newUi.render(id, { center: slots.center, right: slots.right }, options)) { renderEmpty(); lone('hint', paneSections.hint(t('mode.hantera.desc'))); }
      }
      /** The library (ui/library/library-view), drawn once its group 'library' (src/boot.js) has loaded. */
      function renderLibrary() {
        if (!D.groups.loaded('library')) {
          replace(slots.center, h('p', { class: 'dm-help', text: t('common.loading') }));
          D.ensure(['library']).then(() => { if (slots && store.get().selectedId === LIBRARY) render(); }, (err) => shell.partFailed(err));
          return;
        }
        if (!libraryUi) libraryUi = D.require('ui/library/library-view').create(ctx);
        libraryUi.render({ center: slots.center, right: slots.right });
      }
      /** The page of flows and watches (ui/flows/flows-view), drawn once its group 'flows' (src/boot.js) has loaded. */
      function renderFlows() {
        if (!D.groups.loaded('flows')) {
          replace(slots.center, h('p', { class: 'dm-help', text: t('common.loading') }));
          D.ensure(['flows']).then(() => { if (slots && store.get().selectedId === FLOWS) render(); }, (err) => shell.partFailed(err));
          return;
        }
        if (!flowsUi) flowsUi = D.require('ui/flows/flows-view').create(ctx);
        flowsUi.render({ center: slots.center, right: slots.right });
      }

      /**
       * Servrar: each OpenCDE source with its host and whether the session is signed in, the datasets fetched from it (open here, or on
       * the server's own page of the version), and a way to the source in Inhämta. Nothing is fetched to draw the page.
       */
      async function renderServers(my) {
        const list = (await D.require('api/connectors').list()).filter((c) => c.family && c.family.type === 'opencde');
        if (my !== drawn || !slots) return;
        const all = store.get().datasets;
        const signed = (c) => { try { const sec = D.require('api/secrets').get(c.id); return !!(sec && sec.token); } catch (_e) { return false; } };
        const hostOf = (u) => { try { return new URL(String(u)).host; } catch (_e) { return String(u || ''); } };
        /** The answer about personal data on the server, once its group is here (P-2410). @param {string} id */
        const answerRow = (id) => { const el = h('div'); D.ensure(['server-answer'], () => el.append(D.require('ui/share/server-answer').row(id))).catch((err) => D.log('hantera', 'server-answer', err)); return el; };
        const cards = list.map((c) => {
          const from = all.filter((d) => d.source && d.source.cde && d.source.cde.connectorId === c.id);
          const rows = from.map((d) => h('li', { class: 'dm-row-wrap', 'data-server-dataset': d.id },
            h('span', { class: 'dm-grow dm-truncate', text: d.name }),
            d.source.cde.versionIndex ? h('dm-badge', { text: t('cde.version') + ' ' + String(d.source.cde.versionIndex) }) : null,
            ui.button({ title: t('tip.open.dataset'), label: t('servers.dataset.open'), icon: 'chevron-right', size: 'sm', variant: 'ghost', onClick: () => store.set({ selectedId: d.id }) }),
            d.source.cde.documentId && d.source.cde.versionIndex ? ui.button({ label: t('cde.server.open'), icon: 'external-link', size: 'sm', title: t('cde.server.open.hint'), 'data-server-page': d.id, onClick: async () => {
              const url = (await D.ensure(['cde'], () => D.require('api/families/opencde'))).serverPage(c, d.source.cde.documentId, d.source.cde.versionIndex);
              if (url) window.open(url, '_blank', 'noopener,noreferrer'); else ui.toast.show(t('cde.server.none'), { kind: 'warn' });
            } }) : null));
          return h('div', { class: 'dm-card dm-stack-sm', 'data-server': c.id },
            h('div', { class: 'dm-row-wrap' }, ui.icon('network', 16), h('strong', { class: 'dm-grow', text: c.name || hostOf(c.baseUrl) }), h('dm-badge', { kind: signed(c) ? 'ok' : null, text: t(signed(c) ? 'servers.signed' : 'servers.notsigned') })),
            h('p', { class: 'dm-help dm-xs', text: hostOf(c.baseUrl) }),
            rows.length ? h('ul', { class: 'dm-stack-xs' }, rows) : h('p', { class: 'dm-help dm-small', text: t('servers.none.fetched') }),
            answerRow(c.id),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('servers.source'), icon: 'download', size: 'sm', title: t('servers.source.hint'), 'data-server-source': c.id, onClick: () => { location.hash = '#/inhamta/opencde?' + new URLSearchParams({ server: String(c.baseUrl || '') }).toString(); } })));
        });
        // One's own work on the servers' documents and what is new there (P-168, P-355), read from this browser once its group is here.
        const work = h('div');
        placePage('servers', { icon: 'network', title: t('servers.title') }, [
          h('p', { class: 'dm-help', text: t('servers.lead') }), work,
          cards.length ? h('div', { class: 'dm-stack' }, cards) : h('dm-empty-state', { icon: 'network', heading: t('servers.empty'), text: t('servers.empty.hint') },
            ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => { store.set({ pendingImportSource: 'opencde' }); shell.activate('inhamta'); } }))]);
        lone('hint', paneSections.hint(t('servers.right'), t('servers.about')));
        if (!list.length) return;
        const view = await D.ensure(['cde'], () => D.require('ui/datasets/work-copies'));
        if (my !== drawn || !slots) return;
        cards.forEach((card, i) => card.append(view.watchSwitch(ctx, list[i])));
        const own = view.create(ctx);
        work.append(own.el);
        await own.load();
      }

      /**
       * A page of Hantera besides a dataset's, in the frame of the views (F586 a): the name and at most one main action in the head, the
       * tools in the tool row. Drawn again it keeps its place.
       * @param {string} id @param {{icon: string, title: string, action?: any, tools?: any[], label?: string}} o @param {any[]} content
       */
      function placePage(id, o, content) {
        const tools = (o.tools || []).filter(Boolean);
        viewBar.place(slots.center, viewBar.frame({
          attrs: { 'data-page': id }, head: viewBar.head({ icon: o.icon, title: o.title, fit: true, actions: [o.action || null] }),
          body: h('div', { class: 'dm-view-body' }, content), bar: tools.length ? viewBar.create({ label: o.label, lead: tools }) : null,
        }));
      }

      function renderEmpty() {
        if (store.get().datasets.length) {
          replace(slots.center, h('dm-empty-state', { icon: 'database', heading: t('datasets.choose'), text: t('shell.select.dataset') },
            ui.button({ label: t('datasets.storage.title'), icon: 'hard-drive', onClick: () => store.set({ selectedId: WORKSPACE }) })));
          return;
        }
        replace(slots.center, h('dm-empty-state', { icon: 'database', heading: t('datasets.empty'), text: t('datasets.empty.hint') },
          ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') }),
          // Or make an empty one here (Ny datamängd).
          Object.assign(h('dm-menu-button', { label: t('newdataset.button'), icon: 'plus', title: t('newdataset.button.tip'), 'data-new-dataset-empty': '' }), { items: () => newDataset.menuItems((id) => openNew(id, '')) }),
          // The examples are a source of Inhämta (F128 a): the button opens it, where each example says what it is and its licence.
          ui.button({ label: t('presets.try'), icon: 'sparkles', title: t('presets.try.hint'), 'data-try-examples': '', onClick: () => { store.set({ pendingImportSource: 'examples' }); shell.activate('inhamta'); } }),
          ui.button({ label: t('datasets.storage.title'), icon: 'hard-drive', onClick: () => store.set({ selectedId: WORKSPACE }) })));
      }

      /** @param {any} ds @param {number} [my] the drawing it belongs to (render) */
      /**
       * A dataset's page: the head has its name, its tabs and the way to its own view, what can be done with it is in the tool row
       * at the bottom (F586 a, F588 a).
       */
      async function renderDataset(ds, my = drawn) {
        // Another dataset's page comes in a turn of its own, after the list and the inspector (P-1924); the page before stands until then.
        if (!page || page.id !== ds.id) { await turns.next(); if (my !== drawn || !slots) return; }
        // A tab asked for from elsewhere (the comments behind the status bar).
        const asked = store.get().datasetTab;
        if (asked) { tab = asked; store.set({ datasetTab: null }); }
        const tabs = /** @type {any} */ (h('dm-tabs', { class: 'dm-view-tabs' }));
        tabs.tabs = [{ id: 'overview', label: t('datasets.overview'), icon: 'info' }, { id: 'columns', label: t('datasets.columns'), icon: 'columns-3' }, { id: 'comments', label: t('comments.title'), icon: 'message-square' }, { id: 'describe', label: t('dcat.tab'), icon: 'tag' }, { id: 'provenance', label: t('provenance.title'), icon: 'git-branch' }, { id: 'log', label: t('datasets.log'), icon: 'history' }];
        tabs.active = tab;
        tabs.addEventListener('dm-change', (e) => { tab = /** @type {any} */ (e).detail.id; render(); });
        const body = h('div', { class: 'dm-center-fill' });
        // A source the tier hides (platform/tier, api/connectors) is neither fetched again nor watched from here.
        const sourceHidden = !!(ds.source && ds.source.kind === 'api' && await connectors.hidden(ds.source));
        if (my !== drawn || !slots) return;
        const tools = [
          viewBar.tool({ label: t('common.rename'), icon: 'pencil', title: t('datasets.rename.hint'), 'data-dataset-tool': 'rename', onClick: () => rename(ds) }),
          viewBar.tool({ label: t('datasets.organize'), icon: 'folder', title: t('datasets.organize.hint'), 'data-dataset-tool': 'organize', onClick: () => batch.organize(ctx, [ds.id]) }),
          viewBar.tool({ label: t('bearbeta.versions'), icon: 'history', title: t('datasets.versions.hint'), 'data-dataset-tool': 'versions', onClick: async () => { const columns = await services.datasets.columns(ds.id); return D.ensure(['bearbeta'], () => D.require('ui/dialogs').versionsDialog({ datasetId: ds.id, columns, onApplied: () => render() })); } }),
          viewBar.tool({ label: t('common.export'), icon: 'file-output', title: t('datasets.export.hint'), 'data-dataset-tool': 'export', onClick: () => shell.activate('exportera') }),
          ds.source && (ds.source.kind === 'api' || ds.source.kind === 'bridge') && !sourceHidden ? viewBar.tool({ label: t('api.refetch'), icon: 'refresh-cw', title: t('datasets.refetch.hint'), 'data-dataset-tool': 'refetch', onClick: () => refetch(ds) }) : null,
          ds.source && ds.source.kind === 'file' && ds.source.linked ? viewBar.tool({ label: t('linked.refresh'), icon: 'refresh-cw', title: t('datasets.linked.hint'), 'data-dataset-tool': 'linked', onClick: () => refreshLinked(ds) }) : null,
          // A coordination model opens in its host's 3D view (data/coordination).
          ds.source && ds.source.kind === 'coordination' ? viewBar.tool({ label: t('coord.open'), icon: 'box', title: t('coord.open.tip'), 'data-dataset-tool': 'coordination', onClick: () => openCoordination(ds) }) : null,
          ds.source && ds.source.format === 'epd' ? viewBar.tool({ label: t('epd.lay'), icon: 'box', title: t('epd.lay.tip'), 'data-dataset-tool': 'epd', onClick: () => D.ensure(['epd'], () => D.require('ui/import/epd-dialog').open(ctx, ds)).catch((err) => shell.partFailed(err)) }) : null,
          watches.watchable(ds) && !sourceHidden ? watchButton(ds) : null,
          // Two tables (nodes and edges) become a graph dataset.
          !kinds.isCollection(ds) ? viewBar.tool({ label: t('graph.from.button'), icon: 'share-2', title: t('graph.from.button.hint'), fold: true, 'data-dataset-tool': 'graph', onClick: () => D.ensure(['bearbeta'], () => D.require('ui/analysis/graph-panel').fromTablesDialog(ctx, ds.id)).then((meta) => { if (meta) { store.set({ selectedId: meta.id }); render(); } }, (err) => shell.partFailed(err)) }) : null,
          viewBar.tool({ label: t('common.delete'), icon: 'trash-2', title: t('datasets.delete.hint'), 'data-dataset-tool': 'delete', onClick: () => remove(ds) }),
        ].filter(Boolean);
        // A table has no view of its own: its rows open in Bearbeta.
        const own = kinds.lookOf(ds).open || { label: 'import.open.bearbeta', hint: 'newtable.open.hint', icon: 'pencil' };
        const scroll = h('div', { class: 'dm-view-body', tabindex: '-1' }, body);
        place.hold(page && page.el, `${ds.id} ${tab}`); page = { id: ds.id, el: scroll };
        replace(slots.center, viewBar.frame({
          attrs: { 'data-dataset-page': ds.id, 'data-item': ds.id },
          head: viewBar.head({
            icon: ui.datasetList.kindIcon(ds), title: ds.name, badges: kinds.badges(ds), fit: true, tabs: h('div', { class: 'dm-view-tabs-wrap' }, tabs),
            // A dataset with a view of its own opens there: the reading view, the gallery, the model. On the tabs where something is written, the form's own button is the coloured one (X6).
            actions: [own && kinds.shown(ds) ? ui.button({ label: t(own.label), icon: own.icon, size: 'sm', variant: ['comments', 'describe'].includes(tab) ? 'default' : 'primary', title: t(own.hint), 'data-dataset-open': '', onClick: () => openView(ds) }) : null],
          }),
          body: scroll,
          bar: viewBar.create({ label: t('datasets.tools'), lead: tools }),
        }));
        changing = false;
        // The page's cards and views are the group 'cards' (src/boot.js), loaded with the first dataset page or ahead on idle time.
        if (['overview', 'comments', 'describe', 'provenance'].includes(tab) && !D.groups.loaded('cards')) replace(body, h('p', { class: 'dm-help', text: t('common.loading') }));
        if (tab === 'overview') {
          await D.ensure(['cards']); if (my !== drawn || !slots) return;
          const kv = /** @type {any} */ (h('dm-kv'));
          const src = ds.source || {};
          const collection = kinds.isCollection(ds);
          // What the person says of it comes first, and is changed where it stands (H1).
          const said = D.require('ui/kinds/about-fields').rows(ctx, ds, () => rename(ds));
          const known = [
            { label: t('datasets.shortname'), value: ds.shortName || '' },
            // Described in its own units; the paragraph or picture table is one view of it.
            ...kinds.facts(ds),
            { label: t('common.created'), value: i18n.formatDateTime(ds.createdAt) },
            { label: t('common.updated'), value: i18n.formatDateTime(services.datasets.changedAt(ds)) },
            collection ? null : { label: t('datasets.rows'), value: i18n.formatNumber(ds.rowCount || 0) },
            collection ? null : { label: t('datasets.columns'), value: String(ds.columnCount || 0) },
            { label: t('common.size'), value: i18n.formatBytes(ds.byteSize || 0) },
            { label: t('common.source'), value: describeSource(src) },
            // A raster says its credit among its facts.
            src.attribution && ds.kind !== 'raster' ? { label: t('raster.field.attribution'), value: src.attribution + (src.license ? ` (${src.license})` : '') } : null,
            // The rules the table was made by, and that the workspace has others now (P-1503).
            src.rules && src.rules.by ? { label: t('rulesets.title'), value: [ruleChoice.lineOf(src.rules, t), ruleChoice.changedOf(src.rules, t)].filter(Boolean).join(' ') } : null,
          ].filter(Boolean);
          const insight = D.require('ui/kinds/insight-cards'); void D.require('ui/kinds/model-whole-note').look(ctx, ds);
          // A model's page begins with what can be opened; its facts and what it is made of are folded under it (H5).
          const house = ds.kind === 'model' && kinds.shown(ds) && !kinds.isDxf(ds); const picture = D.require('ui/kinds/dataset-picture');
          kv.items = house ? known : said.concat(/** @type {any[]} */ (known)); const sayings = house ? /** @type {any} */ (h('dm-kv')) : null; if (sayings) sayings.items = said;
          const fold = (/** @type {string} */ id, /** @type {string} */ heading, /** @type {any} */ el) => D.require('ui/collapsible').create({ heading, memory: 'hantera.model-page', fold: id, closed: true, attrs: { class: 'dm-card-fold', rank: '3', 'data-model-fold': id } }, el);
          const about = house ? [D.require('ui/kinds/model-browser').card(ctx, ds), h('div', { class: 'dm-card' }, sayings, fold('facts', t('hantera.inspector.facts'), kv), picture.create(ds, (/** @type {HTMLElement} */ el) => fold('elements', t('model.field.elements'), el)))]
            : [picture.create(ds), h('div', { class: 'dm-card' }, kv)];
          // What the page says of a model is its file's: the steps in Rita that are not approved are not counted (P-3182).
          replace(body, D.require('ui/share/unapproved-note').create(ctx, ds, undefined, { answer: true }), ...about, ds.kind === 'model' && D.require('ui/kinds/process-card').shown() ? D.require('ui/kinds/process-card').card(ctx, ds) : null, D.require('ui/kinds/quantity-card').card(ctx, ds), D.require('ui/kinds/ifc5-saved').card(ds), insight.cdeCard(ctx, ds), insight.filesCard(ctx, ds), kinds.shown(ds) ? insight.validationCard(ctx, ds) : D.require('ui/settings/tier').notice(ctx, 'kind:' + ds.kind), kinds.shown(ds) ? insight.typesCard(ctx, ds) : null, tier.shows('cde.bcf', { server: ds.source && ds.source.cde ? ds.source.cde.connectorId : '' }) ? insight.bcfCard(ctx, ds) : null, insight.facetCard(ctx, ds), insight.codeListCard(ctx, ds), insight.healthCard(ds), ds.kind === 'document' ? documentList(ds) : null, ds.kind === 'images' ? await imageGrid(ds) : null);
        } else if (tab === 'columns') {
          const cols = await services.datasets.columns(ds.id);
          await D.ensure(['cards']); if (my !== drawn || !slots) return;
          // Drawn again, the page keeps the table, its place and the row that is chosen.
          if (facts && facts.id === ds.id) facts.show(ds, cols);
          else facts = D.require('ui/kinds/column-facts').create(ctx, ds, cols, () => { if (owed) { owed = false; render(); } });
          replace(body, facts.el);
        } else if (tab === 'comments') {
          await D.ensure(['cards']); if (my !== drawn || !slots) return;
          await renderComments(ds, body);
          D.require('data/collab').markRead(ds.id).catch((err) => D.log('collab', err));
        } else if (tab === 'describe') {
          await D.ensure(['cards']); if (my !== drawn || !slots) return;
          renderDescription(ds, body);
        } else if (tab === 'provenance') {
          await D.ensure(['cards']); if (my !== drawn || !slots) return;
          replace(body, D.require('ui/kinds/provenance-view').create(ctx, ds));
        } else {
          await D.ensure(['recipes']); if (my !== drawn || !slots) return;
          const log = await services.datasets.log(ds.id);
          const changelog = D.require('data/changelog');
          const comments = D.require('data/comments');
          // Who did a step: the person's own name, when they gave one and said yes to it here (kept only in the dataset's file).
          const [author, inHistory, given] = await Promise.all([comments.author(), comments.nameInHistory(), D.require('data/version-words').role()]);
          const name = /** @type {any} */ (h('dm-input', { label: t('comments.author'), 'data-history-name': '' }));
          name.value = author;
          const sw = /** @type {any} */ (h('dm-switch', { label: t('history.name.on'), 'data-history-name-on': '' }));
          sw.checked = inHistory;
          const save = ui.button({ title: t('tip.author.save'), label: t('common.save'), icon: 'check', size: 'sm', onClick: async () => {
            await comments.setAuthor(name.value); await comments.setNameInHistory(!!sw.checked && !!name.value.trim());
            ui.toast.show(t(sw.checked && name.value.trim() ? 'history.name.saved' : 'history.name.off'), { kind: 'ok' });
          } });
          // The role is only offered in the message of a version that is sent (data/version-words).
          const role = /** @type {any} */ (h('dm-input', { label: t('version.role.label'), 'data-version-role': '' })); role.value = given;
          const saveRole = ui.button({ title: t('version.role.save.tip'), label: t('common.save'), icon: 'check', size: 'sm', 'data-version-role-save': '', onClick: async () => { await D.require('data/version-words').setRole(role.value); ui.toast.show(t(role.value.trim() ? 'version.role.saved' : 'version.role.off'), { kind: 'ok' }); } });
          const by = (e) => (e.details && typeof e.details === 'object' && e.details.by ? ' · ' + String(e.details.by) : '');
          // What it was made of by its name here (the history keeps only the id).
          const madeOf = new Map();
          for (const e of log) { const from = e.action === 'import' && e.details && e.details.source && e.details.source.kind === 'derived' ? e.details.source.from : null; if (from && !madeOf.has(from)) madeOf.set(from, ((await services.datasets.get(from).catch(() => null)) || {}).name || ''); }
          const describe = (e) => changelog.describe(e, { madeOf: e.details && e.details.source ? madeOf.get(e.details.source.from) : '' });
          replace(body, h('div', { class: 'dm-stack' },
            h('details', { class: 'dm-more' }, h('summary', { text: t('history.name') }), h('p', { class: 'dm-help dm-small', text: t('history.name.help') }), h('div', { class: 'dm-row-end' }, name, sw, save)),
            h('details', { class: 'dm-more' }, h('summary', { text: t('version.role') }), h('p', { class: 'dm-help dm-small', text: t('version.role.help') }), h('div', { class: 'dm-row-end' }, role, saveRole)),
            h('ul', { class: 'dm-list' }, log.map((e) => h('li', { class: 'dm-list-item dm-list-item-static', 'data-history-step': e.action }, ui.icon(e.action === 'comment' ? 'message-square' : 'history', 14),
              h('span', { class: 'dm-list-main' }, h('span', { text: `${i18n.formatDateTime(e.ts)} · ${changelog.actionLabel(e.action)}${by(e)}` }), h('span', { class: 'dm-list-sub dm-truncate', text: describe(e) })))))));
        }
        place.put(scroll);
      }

      /** Comments on the dataset and its columns: the list (resolve, delete) and a form for a new one. */
      /** The description by DCAT-AP-SE: what a data portal asks of a dataset. */
      function renderDescription(ds, body) {
        const dcat = D.require('data/dcat');
        // What is written and not saved stays while the app is open, through another tab, dataset or mode.
        const d = unsavedDcat.get(ds.id) || dcat.of(ds);
        // The description is the dataset's own, unless the portal is given another (H1): only that one is kept here.
        if (!unsavedDcat.has(ds.id) && !dcat.ownDescription(ds)) delete d.description;
        const whole = () => Object.assign({ description: ds.description || '' }, d);
        const wrote = () => { unsavedDcat.set(ds.id, d); };
        const input = (key, attrs = {}) => {
          const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('dcat.' + key) }, attrs)));
          el.value = d[key] || '';
          el.addEventListener('input', () => { d[key] = el.value; wrote(); });
          return el;
        };
        const choice = (key, options) => {
          const el = /** @type {any} */ (h('dm-select', { label: t('dcat.' + key) }));
          el.options = [{ value: '', label: t('field.choose') }].concat(options);
          el.value = d[key] || '';
          el.addEventListener('change', () => { d[key] = el.value; wrote(); });
          return el;
        };
        const keywords = /** @type {any} */ (h('dm-input', { label: t('dcat.keywords'), help: t('dcat.keywords.help') }));
        keywords.value = (d.keywords || []).join(', ');
        keywords.addEventListener('input', () => { d.keywords = keywords.value.split(',').map((x) => x.trim()).filter(Boolean); wrote(); });
        const missing = h('p', { class: 'dm-help dm-small' });
        const showMissing = () => {
          const left = dcat.missing(whole()); const wrong = dcat.wrong(d).map((k) => t('dcat.wrong.' + k));
          missing.textContent = left.length ? t('dcat.missing', { list: left.map((k) => t('dcat.' + k)).join(', ') }) : wrong.length ? '' : t('dcat.complete'); if (wrong.length) missing.textContent = [missing.textContent].concat(wrong).filter(Boolean).join(' ');
        };
        showMissing();
        const same = h('div', { class: 'dm-stack-xs', 'data-dcat-same': '' }, h('span', { class: 'dm-label', text: t('dcat.description') }), D.require('ui/kinds/about-fields').description(ctx, ds));
        const another = input('description', { type: 'textarea', rows: '4' }); const ownText = /** @type {any} */ (h('dm-switch', { label: t('dcat.own'), 'data-dcat-own': '' })); ownText.checked = 'description' in d;
        const which = () => { same.hidden = ownText.checked; another.hidden = !ownText.checked; };
        ownText.addEventListener('change', () => { if (ownText.checked) { if (!another.value) another.value = ds.description || ''; d.description = another.value; } else delete d.description; wrote(); which(); showMissing(); });
        which();
        const save = ui.button({ title: t('tip.dcat.save'), label: t('common.save'), icon: 'save', variant: 'primary', onClick: async () => {
          try { await dcat.save(ds.id, d); unsavedDcat.delete(ds.id); showMissing(); shell.log(t('dcat.saved'), 'ok'); ui.toast.show(t('dcat.saved'), { kind: 'ok' }); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        } });
        const read = ui.button({ label: t('dcat.read'), icon: 'upload', title: t('dcat.read.hint'), onClick: async () => {
          const [file] = await services.files.pick({ accept: '.rdf,.xml' });
          if (!file) return;
          try { const got = Object.assign({}, d, dcat.fromRdf(await file.text())); if (!dcat.ownDescription({ description: ds.description, dcat: got })) delete got.description; await dcat.save(ds.id, got); unsavedDcat.delete(ds.id); render(); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        } });
        // In front is what the portal requires; the rest is under Fler alternativ, open when something is written there (H1).
        const more = ['theme', 'frequency', 'license', 'temporalFrom', 'temporalTo', 'landingPage'].some((key) => !!d[key]) || (d.keywords || []).join() !== (ds.tags || []).join();
        replace(body, h('div', { class: 'dm-card dm-stack' }, h('p', { class: 'dm-help', text: t('dcat.help') }),
          h('div', { class: 'dm-form-grid' }, input('title'), input('publisher'), input('contactName'), input('contactEmail', { type: 'email' })),
          h('div', { class: 'dm-stack-sm' }, same, another, ownText),
          h('details', { class: 'dm-more', 'data-dcat-more': '', open: more }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-stack-sm' }, keywords, h('div', { class: 'dm-form-grid' },
            choice('theme', dcat.THEMES.map((x) => ({ value: x, label: t('dcat.theme.' + x) }))),
            choice('frequency', dcat.FREQUENCIES.map((x) => ({ value: x, label: t('dcat.frequency.' + x) }))),
            choice('license', dcat.LICENSES),
            input('temporalFrom', { type: 'date' }), input('temporalTo', { type: 'date' }), input('landingPage', { type: 'url' })))),
          missing, h('div', { class: 'dm-row-wrap' }, save, read,
            ui.button({ label: t('dcat.export'), icon: 'file-output', title: t('dcat.export.hint'), onClick: async () => {
              try { const res = await services.exporter.exportDataset(ds.id, 'dcat'); services.files.download(res.blob, res.filename); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
            } }))));
      }
      async function renderComments(ds, body) {
        const comments = D.require('data/comments');
        const [list, cols, author] = await Promise.all([comments.list(ds.id), services.datasets.columns(ds.id), comments.author()]);
        const again = () => renderComments(ds, body).catch((err) => D.require('ui/overlays').failed(shell, err));
        const block = D.require('ui/kinds/comment-block');
        const keys = ['text', 'column', 'name'].map((k) => `${ds.id}|dataset|${k}`);
        const text = block.keepText(keys[0], h('dm-input', { type: 'textarea', rows: '3', label: t('comments.new') }));
        const column = /** @type {any} */ (h('dm-select', { label: t('comments.column') }));
        column.options = [{ value: '', label: t('comments.column.all') }].concat(cols.map((c) => ({ value: c.name, label: c.label && c.label !== c.name ? `${c.name} (${c.label})` : c.name })));
        block.keepText(keys[1], column);
        const name = block.keepText(keys[2], h('dm-input', { label: t('comments.author'), help: t('comments.author.help') }), author);
        async function add() {
          try {
            if (name.value.trim() !== author) await comments.setAuthor(name.value);
            await comments.add(ds.id, { text: text.value, column: column.value || null });
            block.forget(...keys);
            shell.log(t('comments.added'), 'ok');
            again();
          } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        }
        const items = list.map((c) => block.line(ctx, ds, c, again, { showTarget: true }));
        replace(body, h('div', { class: 'dm-stack' },
          list.length ? h('ul', { class: 'dm-list' }, items) : h('p', { class: 'dm-help', text: t('comments.empty') }),
          h('div', { class: 'dm-card dm-stack' }, text, h('div', { class: 'dm-form-grid' }, column, name),
            h('div', null, ui.button({ title: t('tip.comment.add'), label: t('comments.add'), icon: 'message-square', variant: 'primary', onClick: add })))));
      }

      /** A coordination model opened in its host's 3D view; one from another computer has its files recognised first (P-636). */
      async function openCoordination(ds) {
        try {
          if (!await D.require('data/open-in').openCoordination({ store, shell }, ds)) ui.toast.show(t('coord.find.nohost'), { kind: 'warn', timeout: 10000 });
        } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** Read a linked file again (File System Access): the same import options, the recipe replayed. */
      async function refreshLinked(ds) {
        try {
          const res = await (await runnerOf()).refreshDataset(ds.id);
          const text = t('linked.refresh.done', { name: ds.name, rows: i18n.formatNumber(res.rows), steps: res.steps });
          shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' });
        } catch (err) {
          const message = (err && err.message) || String(err);
          shell.log(message, 'error'); ui.toast.show(message, { kind: 'error', timeout: 10000 });
        }
      }
      /** Fetch a dataset again from the API it came from (append or replace rows). */
      async function refetch(ds) {
        const choice = await ui.dialog.open({
          title: t('api.refetch.title', { name: ds.source.connectorName || ds.source.label || '' }),
          help: 'kallor',
          body: h('p', { text: t('api.refetch.text') }),
          actions: [{ label: t('common.cancel'), value: null }, { label: t('api.into.mode.append'), value: 'append' }, { label: t('api.saved.update'), variant: 'primary', value: 'update', primary: true }],
        });
        if (!choice) return;
        shell.log(t('api.refetch.running', { name: ds.name }));
        try {
          const runner = await runnerOf();
          let text;
          if (choice === 'update') {
            // The rows are replaced and the dataset's recipe is replayed (see api/runner refreshDataset).
            const res = await runner.refreshDataset(ds.id);
            text = res.steps ? t('api.refresh.done.steps', { name: ds.name, rows: i18n.formatNumber(res.rows), steps: res.steps }) : t('api.refresh.done', { name: ds.name, rows: i18n.formatNumber(res.rows) });
          } else {
            const table = await runner.refetch(ds.source);
            const res = await runner.intoDataset(ds.id, table, { mode: 'append', source: Object.assign({}, ds.source, { fetchedAt: new Date().toISOString(), rows: table.rows.length }) });
            text = t('api.into.appended', { name: ds.name, rows: i18n.formatNumber(res.rows) });
          }
          shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' });
          render();
        } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 12000 }); }
      }

      /** Starts or stops watching a dataset's source; the button finds out by itself which it is. */
      function watchButton(ds) {
        const btn = viewBar.tool({ label: t('watch.on'), icon: 'eye', title: t('watch.on.hint'), 'data-dataset-tool': 'watch', onClick: async () => {
          const on = !(await watches.get(ds.id));
          try {
            const w = await watches.setWatched(ds.id, on);
            const said = t(on ? 'watch.started' : 'watch.stopped', { name: ds.name });
            shell.log(said, 'ok');
            if (w && w.state === 'error') ui.toast.show(w.error, { kind: 'error' }); else ui.toast.show(said, { kind: 'ok' });
          } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          render();
        } });
        watches.get(ds.id).then((w) => {
          if (!w) return;
          btn.setAttribute('pressed', 'true');
          btn.setAttribute('label', t('watch.off'));
          btn.setAttribute('title', `${t('watch.off')} – ${t('watch.off.hint')}`);
        });
        return btn;
      }
      /** Open a collection in Bearbeta's own view, at a document or picture when given. */
      function openView(ds, extra) {
        D.require('data/open-in').open({ store, shell }, ds.id, extra);
      }
      /** The documents of a collection: click one to read it. */
      function documentList(ds) {
        const docs = Array.isArray(ds.documents) ? ds.documents : [];
        if (!docs.length) return null;
        const fmtDate = (v) => { if (!v) return ''; const d = new Date(v); return isNaN(d.getTime()) ? String(v) : i18n.formatDateTime(d); };
        return h('div', { class: 'dm-stack-sm' },
          h('h3', { text: t('hantera.documents.title') }),
          h('div', { class: 'dm-list' }, docs.map((d) => h('button', { type: 'button', class: 'dm-list-item', 'data-tip': t('hantera.read.one', { name: d.name }), onclick: () => openView(ds, { openDocument: { datasetId: ds.id, document: d.name } }) },
            ui.icon('file-text', 16),
            h('span', { class: 'dm-list-main' },
              h('span', { class: 'dm-truncate', text: d.title && d.title !== d.name ? `${d.title} (${d.name})` : d.name }),
              h('span', { class: 'dm-list-sub dm-truncate', text: [d.type ? String(d.type).toUpperCase() : '', d.pages ? t('document.pages.n', { n: i18n.formatNumber(d.pages) }) : '', d.words !== undefined ? t('hantera.documents.words', { n: i18n.formatNumber(d.words) }) : '', d.author || '', fmtDate(d.created || d.modified)].filter(Boolean).join(' · ') }))))));
      }
      /** The first pictures of a collection as thumbnails: click one to open it in the gallery. */
      async function imageGrid(ds) {
        const dsFiles = D.require('data/dataset-files');
        const rows = await services.datasets.query(ds.id, { limit: 24 });
        if (!rows.length) return null;
        const items = [];
        for (const r of rows) {
          const name = String(r[0] || '');
          const url = await dsFiles.url(ds.id, name, 'thumb').catch(() => null);
          items.push(h('button', { type: 'button', class: 'dm-photos-item', 'data-tip': name, onclick: () => openView(ds, { openImage: { datasetId: ds.id, name } }) },
            h('span', { class: 'dm-photos-thumb' }, url ? h('img', { src: url, alt: name, loading: 'lazy' }) : ui.icon('image', 24)),
            h('span', { class: 'dm-photos-caption' }, h('span', { class: 'dm-truncate', text: name }))));
        }
        const total = ds.images && ds.images.count ? ds.images.count : ds.rowCount || rows.length;
        return h('div', { class: 'dm-stack-sm' },
          h('h3', { text: t('hantera.images.title') }),
          h('div', { class: 'dm-photos dm-photos-preview-grid' }, items),
          total > rows.length ? h('p', { class: 'dm-help', text: t('hantera.images.more', { n: i18n.formatNumber(total - rows.length) }) }) : null);
      }

      /** Human-readable origin of a dataset. */
      function describeSource(src) {
        if (!src) return '';
        if (src.kind === 'bridge') return [t('bridge.title'), src.label, src.fetchedAt ? t('api.fetched.at', { date: i18n.formatDateTime(src.fetchedAt) }) : ''].filter(Boolean).join(' · ');
        if (src.kind === 'api') return [src.connectorName, src.table && src.table.title ? src.table.title : src.endpointName, src.fetchedAt ? t('api.fetched.at', { date: i18n.formatDateTime(src.fetchedAt) }) : '', src.license ? `(${src.license})` : ''].filter(Boolean).join(' · ');
        // A table read before its server's name was kept with it: the name is certain while the server is among the places (J136).
        const at = src.cdeList && !src.cdeList.connectorName ? D.require('platform/storage/places').serverOf(src.cdeList.connectorId) : null;
        const list = at ? Object.assign({}, src.cdeList, { connectorName: at.name }) : src.cdeList;
        if (list && list.connectorName) return [list.connectorName, list.projectName, list.modelName, list.at ? t('api.fetched.at', { date: i18n.formatDateTime(list.at) }) : ''].filter(Boolean).join(' · ');
        if (src.publisher) return [src.publisher, src.table, src.license ? `(${src.license})` : ''].filter(Boolean).join(' · ');
        if (src.fileName) return `${src.fileName}${src.format ? ` (${src.format})` : ''}${src.linked ? ' · ' + t('linked.label') : ''}`;
        if (src.kind === 'coordination') return t('coord.title') + ' · ' + i18n.formatDateTime(src.savedAt);
        if (src.kind === 'paste') return t('import.sources.paste');
        // Files of a collection, named by their format's short name (pictures, documents, GeoTIFF).
        if (src.kind === 'files') return t('import.source.files', { n: Array.isArray(src.files) ? src.files.length : 0, format: i18n.has('import.format.' + src.format + '.short') ? t('import.format.' + src.format + '.short') : t('import.format.documents.short') });
        // Made in the app out of other datasets: which ones, those that are still there.
        const all = shell.store.get().datasets; const names = [].concat(src.from || []).map((id) => (all.find((d) => d.id === id) || {}).name).filter(Boolean);
        if (names.length) return t('datasets.source.from', { names: i18n.listOf(names) });
        return src.kind && src.kind !== 'file' ? t('datasets.source.made') : '';
      }

      function renderInspector(ds) {
        // The card has what the person says of it, and its size (H1): here is where it lies and what it is called by other programs.
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('datasets.folder'), value: ds.folder || null }, { label: t('common.id'), value: h('code', { text: ds.id }) }];
        inspect([{ id: 'facts', title: t('hantera.inspector.facts'), content: kv }], ds.id);
      }

      async function rename(ds) {
        // Name and short name together: the short name is what SQL, R and chart files refer to.
        const nameIn = /** @type {any} */ (h('dm-input', { label: t('common.name') })); nameIn.value = ds.name;
        const shortIn = /** @type {any} */ (h('dm-input', { label: t('datasets.shortname'), help: t('datasets.shortname.help'), mono: true })); shortIn.value = ds.shortName || '';
        for (const field of [nameIn, shortIn]) field.addEventListener('keydown', (/** @type {any} */ e) => { if (e.key !== 'Enter') return; e.preventDefault(); field.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"] button').click(); });
        const ok = await ui.dialog.open({ title: t('common.rename'), body: h('div', { class: 'dm-stack' }, nameIn, shortIn), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true, check: () => { const named = !!nameIn.value.trim(); nameIn.error = named ? '' : t('datasets.rename.noname'); if (!named) nameIn.focus(); return named; } }] });
        if (ok !== true) return;
        const patch = {};
        if (nameIn.value.trim() && nameIn.value.trim() !== ds.name) patch.name = nameIn.value.trim();
        if (shortIn.value.trim() && shortIn.value.trim() !== (ds.shortName || '')) patch.shortName = shortIn.value.trim();
        if (!Object.keys(patch).length) return;
        try { await services.datasets.updateMeta(ds.id, patch); shell.log(t('datasets.renamed'), 'ok'); }
        catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }
      /** Ta bort moves the dataset to the trash, as the tree's tool does (F131 b). */
      async function remove(ds) { await batch.removeUnits(ctx, { ids: [ds.id], folders: [] }); }

      /** Where the workspace lies and what that means, for the page and the inspector: the browser, or the portable folder. */
      async function placeText() {
        const root = await folder.current().catch(() => null);
        const inFolder = services.workspace.folderStatus().enabled && root && root.name;
        return inFolder ? { inFolder: true, where: t('datasets.storage.where.folder', { name: root.name }), text: t('datasets.storage.text.folder', { name: root.name }) } : { inFolder: false, where: t('datasets.storage.where.browser'), text: t('datasets.storage.text') };
      }

      /** The workspace's page; what it reads takes a while, and a page chosen meanwhile is not drawn over. @param {number} my the drawing it belongs to */
      async function renderWorkspace(my) {
        const est = await services.idb.estimate();
        const persisted = await services.idb.persisted();
        const folderEl = await folderRow();
        const saved = await services.workspace.backupStatus();
        const where = await placeText();
        if (my !== drawn || !slots) return;
        // Neither the backup nor the folder has the steps in Rita that are not approved (P-3182).
        const models = store.get().datasets.filter((d) => d.kind === 'model');
        const unapproved = models.length ? await D.ensure(['model'], () => D.require('ui/share/unapproved-note').all(ctx, models)) : null;
        if (my !== drawn || !slots) return;
        const trash = store.get().trash || [];
        const trashBytes = trash.reduce((n, d) => n + services.datasets.storedBytes(d), 0);
        // The backup leaves the trash out unless it is asked for.
        const withTrash = /** @type {any} */ (h('dm-switch', { label: t('datasets.backup.trash', { n: trash.length }), 'data-backup-trash': '' }));
        const restoreZone = h('dm-dropzone', { text: t('datasets.restore'), hint: t('datasets.restore.hint'), accept: '.zip', icon: 'package' });
        restoreZone.addEventListener('dm-files', async (e) => {
          const file = /** @type {any} */ (e).detail.files[0];
          try {
            const opened = await services.workspace.inspect(file);
            let replaceIds = [];
            // A bundle shows its message and changes first; datasets that already exist can take its version.
            if (opened.manifest && opened.manifest.kind === 'bundle') {
              const choice = await share.incomingSummary(ctx, opened, t('bundle.open.title', { name: opened.manifest.name || t('bundle.default.name') }));
              if (!choice) return;
              replaceIds = choice.replaceIds;
            }
            share.reportRestore(ctx, await services.workspace.restore(opened, { replaceIds }));
          } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(t('common.error') + ': ' + ((err && err.message) || err), { kind: 'error' }); }
        });
        placePage('workspace', {
          icon: 'hard-drive', title: t('datasets.storage.title'), label: t('datasets.storage.tools'),
          tools: [
            apiDatasets().length ? viewBar.tool({ label: t('api.refresh.all', { n: apiDatasets().length }), icon: 'refresh-cw', title: t('api.refresh.all.hint'), 'data-workspace-tool': 'refresh', onClick: refreshAllApi }) : null,
            persisted ? null : viewBar.tool({ label: t('datasets.persist.request'), icon: 'lock', title: t('datasets.persist.request.hint'), 'data-workspace-tool': 'persist', onClick: async () => { const ok = await services.idb.requestPersist(); shell.log(t('datasets.persist', { state: ok ? t('datasets.persist.granted') : t('datasets.persist.denied') }), ok ? 'ok' : 'warn'); ui.toast.show(t(ok ? 'datasets.persist.yes' : 'datasets.persist.no'), { kind: ok ? 'ok' : 'warn', timeout: 12000 }); render(); } }),
            trash.length || ui.datasetList.folders.trashed().length ? viewBar.tool({ label: t('datasets.trash.empty.action'), icon: 'trash-2', title: t('datasets.trash.empty.tip'), 'data-empty-trash': '', onClick: () => batch.emptyTrash(ctx) }) : null,
          ],
        }, [
          // That the browser can be emptied is said without anything folded out.
          where.inFolder ? null : h('p', { class: 'dm-help', role: 'note', 'data-storage-warning': '', text: t('datasets.storage.warning') }),
          unapproved,
          h('div', null,
            settingRows.row({ name: 'backup', title: t('datasets.backup.row'), warn: saved.due, value: saved.lastAt ? i18n.formatDateTime(saved.lastAt) : t('backup.now.never'),
              actions: [ui.button({ label: t('datasets.backup.do'), icon: 'download', size: 'sm', variant: 'primary', title: t('datasets.backup.hint'), 'data-backup': '', onClick: () => backup(!!withTrash.checked) })] },
            h('p', { class: 'dm-help', text: t('datasets.backup.hint') }), trash.length ? withTrash : null, backupInfo(saved)),
            settingRows.row({ name: 'restore', title: t('datasets.restore') }, restoreZone),
            folderEl,
            settingRows.row({ name: 'storage', title: t('datasets.storage.place'), value: where.where, attrs: { 'data-storage-card': '' } },
              h('p', { text: where.text }),
              h('div', { class: 'dm-stats-grid' },
                // The trash is counted apart, as in the status bar.
                stat(i18n.formatBytes(Math.max(0, (est && est.usage || 0) - trashBytes)), t('datasets.storage.used')),
                stat(est && est.quota ? i18n.formatBytes(est.quota) : '–', t('datasets.storage.quota')),
                stat(String(store.get().datasets.length), t('shell.datasets')),
                stat(trash.length ? i18n.formatBytes(trashBytes) : t('datasets.trash.none'), t('datasets.trash')),
                stat(persisted ? t('datasets.persist.granted') : t('datasets.persist.denied'), t('datasets.persist.label'))))),
          // What holds for the whole app is not the workspace's (P-3270).
          h('div', { class: 'dm-row' }, ui.button({ label: t('settings.app'), title: t('settings.app.tip'), icon: 'settings', variant: 'ghost', 'data-open-settings': '', onClick: () => shell.openSettings() }))]);
      }

      /** The datasets from a source that can be fetched again: those whose source the tier hides are left out (api/connectors). */
      function apiDatasets() { return store.get().datasets.filter((d) => d.source && (d.source.kind === 'api' || d.source.kind === 'bridge') && !connectors.hiddenBy(d.source)); }

      /** Re-fetch every API-sourced dataset (replace mode), one after the other, with progress in a toast. */
      async function refreshAllApi() {
        const abort = new AbortController();
        const toast = ui.toast.show(t('api.refresh.all.running', { name: '', done: 0, total: apiDatasets().length }), { kind: 'info', timeout: 0, action: { label: t('api.cancel'), onClick: () => abort.abort() } });
        try {
          const runner = await runnerOf();
          const results = await runner.refreshAll({ signal: abort.signal, onProgress: (p) => { const el = toast.querySelector('.dm-toast-text'); if (el) el.textContent = t('api.refresh.all.running', { name: p.name, done: p.done, total: p.total }); } });
          const failed = results.some((r) => !r.ok);
          for (const r of results) shell.log(r.ok ? t('api.into.replaced', { name: r.name, rows: i18n.formatNumber(r.rows || 0) }) : `${r.name}: ${r.error}`, r.ok ? 'ok' : 'error');
          ui.toast.show(savedFetches.resultText(results), { kind: failed ? 'warn' : 'ok', timeout: 10000 });
        } catch (err) { D.require('ui/overlays').failed(shell, err); }
        finally { toast.remove(); }
      }

      /** The portable folder's row (File System Access; Chromium only, see platform/storage/folder-store.js). */
      async function folderRow() {
        const row = (/** @type {string} */ value, /** @type {boolean} */ warn = false) => settingRows.row({ name: 'folder', title: t('folder.title'), value, warn, open: warn }, items);
        const items = [h('p', { class: 'dm-help', text: t('folder.text') })];
        if (!folder.supported()) {
          items.push(h('p', { class: 'dm-muted dm-small', text: t('folder.unsupported') }));
          return row(t('folder.now.unsupported'));
        }
        const root = await folder.current();
        const perm = await folder.permission(root);
        const status = services.workspace.folderStatus();
        const auto = await services.workspace.autoSaveSetting();
        items.push(h('p', { class: 'dm-small', text: root ? t('folder.current', { name: root.name }) : t('folder.none') }));
        if (root && perm !== 'granted') items.push(h('p', { class: 'dm-muted dm-small', text: t('folder.permission.prompt') }));
        if (status.lastSync) items.push(h('p', { class: 'dm-faint dm-xs', text: t('folder.last', { time: i18n.formatDateTime(status.lastSync) }) }));
        if (status.error) items.push(h('p', { class: 'dm-error dm-small', text: t('folder.error', { message: status.error }) }));
        if (status.clashes.length) items.push(h('div', { class: 'dm-row-wrap', 'data-folder-clash-note': String(status.clashes.length) }, h('p', { class: 'dm-error dm-small', text: t('folder.clash.note', { n: status.clashes.length }) }),
          ui.button({ label: t('datasets.clash.choose'), title: t('folder.clash.choose.hint'), size: 'sm', onClick: () => D.require('ui/datasets/folder-clash').ask(shell).then(() => render()).catch(fail) })));
        if (status.others) items.push(h('p', { class: 'dm-help dm-small', 'data-folder-others': String(status.others), text: t('folder.others', { n: status.others }) }));
        const fail = (err) => {
          if (err && err.name === 'AbortError') return;
          const text = t('folder.error', { message: String((err && err.message) || err) });
          shell.log(text, 'error'); ui.toast.show(text, { kind: 'error', timeout: 12000 });
          render();
        };
        const done = (text) => { shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' }); render(); };
        items.push(h('div', { class: 'dm-row' },
          ui.button({ title: t('tip.folder.choose'), label: root ? t('folder.change') : t('folder.choose'), icon: 'folder', onClick: () => folder.choose().then(() => render()).catch(fail) }),
          root && perm !== 'granted' ? ui.button({ title: t('tip.folder.again'), label: t('folder.reconnect'), icon: 'refresh-cw', onClick: () => folder.permission(root, true).then(() => render()).catch(fail) }) : null,
          root && perm === 'granted' ? ui.button({ label: t('folder.save'), title: t('tip.folder.save'), icon: 'save', loading: status.busy, onClick: () => services.workspace.saveToFolder(root, { force: true }).then((res) => (res.clashes.length ? render() : done(t('folder.saved', { n: res.datasets, name: root.name })))).catch(fail) }) : null,
          root && perm === 'granted' ? ui.button({ label: t('folder.load'), title: t('tip.folder.load'), icon: 'upload', onClick: () => services.workspace.loadFromFolder(root).then((res) => { for (const s of res.skipped) shell.log(s, 'warn'); done(t('folder.loaded', { n: res.imported.length, skipped: res.existing })); }).catch(fail) }) : null,
          root ? ui.button({ label: t('folder.disconnect'), title: t('tip.folder.disconnect'), icon: 'x', onClick: () => services.workspace.setAutoSaveSetting(false).then(() => folder.disconnect()).then(() => render()).catch(fail) }) : null));
        if (root) {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('folder.autosave') }));
          sw.checked = auto;
          sw.addEventListener('change', () => {
            services.workspace.setAutoSaveSetting(sw.checked)
              .then(() => (sw.checked && perm === 'granted' ? services.workspace.saveToFolder(root).then(() => render()) : null))
              .catch(fail);
          });
          items.push(sw, h('p', { class: 'dm-help dm-small', text: t('folder.shared') }));
        }
        const asks = !!root && (perm !== 'granted' || !!status.error || status.clashes.length > 0);
        return row(asks ? t('folder.now.asks', { name: root.name }) : root ? root.name : t('folder.now.none'), asks);
      }

      function stat(value, label) { return h('div', { class: 'dm-stat' }, h('span', { class: 'dm-stat-value', text: value }), h('span', { class: 'dm-stat-label', text: label })); }

      /** @param {boolean} [withTrash] the trash too (it comes back into the trash) */
      async function backup(withTrash) {
        try {
          shell.setStatus('saving');
          const { blob, count } = await services.workspace.backup({ trash: !!withTrash });
          const stamp = i18n.formatDateTime(new Date()).replace(/[: ]/g, '-');
          services.files.download(blob, t('datasets.backup.file', { stamp }));
          shell.log(t('datasets.backup.done') + ' ' + t('datasets.backup.stats', { count, size: i18n.formatBytes(blob.size) }), 'ok');
        } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(t('common.error') + ': ' + ((err && err.message) || err), { kind: 'error' }); }
        shell.setStatus('saved');
        render();
      }

      /** Last backup time and the reminder interval. @param {any} st the backup's state (data/workspace) */
      function backupInfo(st) {
        const sel = /** @type {any} */ (h('dm-select', { label: t('backup.remind') }));
        sel.options = [{ value: '0', label: t('backup.remind.off') }].concat([7, 14, 30, 90].map((n) => ({ value: String(n), label: t('backup.remind.days', { n }) })));
        sel.value = String(st.remindDays);
        sel.addEventListener('change', () => { services.workspace.setRemindDays(Number(sel.value)); });
        const when = st.lastAt ? new Date(st.lastAt).toLocaleString('sv-SE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        return h('div', { class: 'dm-stack-sm' }, h('p', { class: st.due ? 'dm-warn dm-small' : 'dm-help', text: st.lastAt ? t('backup.last', { when }) : t('backup.last.never') }), sel);
      }

      async function renderWorkspaceInspector() {
        const c = D.capabilities;
        const where = await placeText();
        if (!slots || store.get().selectedId !== WORKSPACE) return;
        const place = /** @type {any} */ (h('dm-kv'));
        place.items = [{ label: t('datasets.storage.place'), value: where.where }];
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [
          { label: t('env.protocol'), value: c.protocol },
          { label: t('env.browser'), value: c.isFirefox ? 'Firefox' : c.isChromium ? 'Chromium' : t('env.browser.unknown') },
          { label: t('env.indexeddb'), value: c.indexedDB ? t('common.yes') : t('common.no') },
          { label: t('env.folder'), value: c.fileSystemAccess ? t('common.yes') : t('common.no') },
          { label: t('env.sab'), value: c.sharedArrayBuffer ? t('common.yes') : t('common.no') },
        ];
        inspect([
          { id: 'storage', title: t('datasets.storage.place'), tip: where.text, content: place },
          { id: 'env', title: t('env.title'), content: kv },
        ]);
      }

      /** A page of Hantera asked for by a command or a link, in this mode or from another one. @param {string} page */
      function openPage(page) {
        if (store.get().mode !== 'hantera' || !slots) { store.set({ pendingManage: { page, at: Date.now() } }); shell.activate('hantera'); return; }
        if (page === 'saved') store.set({ selectedId: SAVED }); else if ([FLOWS, LIBRARY, SERVERS].includes(page)) store.set({ selectedId: page }); else openNew(page, folderHere());
      }

      // Command palette: re-fetch API datasets (sharing lives in Dela), the forms of Ny datamängd and Sparade hämtningar (actions of
      // Hantera, not sources: source:<id> is Inhämta's).
      if (ctx.palette) {
        ctx.palette.register(() => (apiDatasets().length ? [{ id: 'api:refresh', label: t('api.refresh.all', { n: apiDatasets().length }), group: t('palette.group.actions'), icon: 'refresh-cw', run: () => refreshAllApi() }] : [{ id: 'api:refresh', label: t('palette.api.refresh'), off: t('palette.off.api'), group: t('palette.group.actions'), icon: 'refresh-cw' }]));
        ctx.palette.register(() => newDataset.shownItems().map((it) => ({
          id: 'newdataset:' + it.id, label: t(it.label), hint: t(it.sub), group: t('palette.group.actions'), icon: it.icon, keywords: [t('mode.hantera'), t('newdataset.button')].concat(it.words ? [t(it.words)] : []),
          run: () => openPage(it.id),
        })).concat([{ id: 'hantera:saved', label: t('api.saved.title'), hint: t('api.saved.hint', { n: apiDatasets().length }), group: t('palette.group.actions'), icon: 'refresh-cw', keywords: [t('mode.hantera')], run: () => openPage('saved') }], ...[[FLOWS, 'flows', 'play'], [LIBRARY, 'library', 'book-open'], [SERVERS, 'servers', 'network']].map(([page, name, icon]) => ({ id: 'hantera:' + name, label: t(name + '.title'), hint: t(name + '.sub'), group: t('palette.group.actions'), icon, keywords: [t('mode.hantera')], run: () => openPage(page) }))));
      }

      // Command palette: the pages of the dataset chosen, its history among them, and the trash at the foot of the tree (B-439).
      if (ctx.palette) {
        ctx.palette.register(() => {
          const state = store.get(); const ds = state.datasets.find((d) => d.id === state.selectedId); const off = ds ? '' : t('palette.off.dataset');
          const pages = [['columns', 'datasets.columns', 'columns-3'], ['comments', 'comments.title', 'message-square'], ['describe', 'dcat.tab', 'tag'], ['provenance', 'provenance.title', 'git-branch'], ['log', 'datasets.log', 'history']];
          return pages.map(([id, label, icon]) => ({ id: 'dataset-page:' + id, label: t('hantera.palette', { page: t(label) }), lead: t('hantera.palette', { page: '' }), hint: ds ? ds.name : '', off, group: t('mode.hantera'), icon, keywords: [t('mode.hantera')], run: () => { store.set({ datasetTab: id }); return shell.activate('hantera'); } }))
            .concat(/** @type {any} */ ([{ id: 'trash', label: t('datasets.trash'), hint: t('datasets.trash.hint.palette'), group: t('mode.hantera'), icon: 'trash-2', keywords: [t('mode.hantera')], run: async () => {
              await shell.activate('hantera'); const row = shell.showLeft('[data-node="trash"]'); const fold = row && row.closest('[aria-expanded]'); if (row && fold && fold.getAttribute('aria-expanded') === 'false') row.click();
            } }]));
        });
      }

      return { id: 'hantera', activate, deactivate, openPage };
    }
    return { createMode, WORKSPACE, SAVED };
  });
})();
