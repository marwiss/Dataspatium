// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a mode that shows the chosen dataset is made of (P-994): the dataset's own view (model, plan, map …) and its table as tabs,
 * the table loosened over the view, and the row marked, which every such mode shares. The table is editable (double-click a cell),
 * with text filter and sorting, column statistics with quick actions, the operations palette, undo, data-quality profile, versions
 * and the recipe view. Every change is a logged recipe step that can be undone. Bearbeta (ui/modes/bearbeta) is one of them;
 * Rita (ui/modes/rita) has the views that change a form, without the table.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/dataset-host', ['ui/base', 'ui/dialogs', 'data/recipes', 'ui/bearbeta/document-view', 'ui/bearbeta/gallery-view', 'ui/bearbeta/map-view', 'ui/bearbeta/plan-view', 'ui/bearbeta/graph-view', 'ui/bearbeta/model-view', 'ui/bearbeta/layers-view', 'ui/bearbeta/ids-view', 'viz/leaflet', 'data/kinds', 'platform/tier', 'ui/settings/tier', 'ui/viz/map-overlays', 'ui/overlays', 'ui/pane-sections', 'ui/view-bar', 'data/row-hits', 'ui/bearbeta/compare-others', 'ui/bearbeta/kept-view', 'ui/bearbeta/unsaved', 'data/open-in', 'ui/bearbeta/inspector-sections'], (base, dialogs, recipes, documentViewModule, galleryViewModule, mapViewModule, planViewModule, graphViewModule, modelViewModule, layersViewModule, idsViewModule, leaflet, kinds, tier, tierUi, mapOverlays, floatingOverlays, paneSections, viewBar, rowHits, compareOthers, keptView, unsaved, openIn, inspector) => {
    const { h, t, i18n, replace } = base;
    /**
     * Views of their own: document collections, image collections and (for tables with geometry) the map; the table
     * is one click away. Keyed by view id: the dataset kind, or 'map' for a table with geometry or coordinates.
     */
    const KIND_VIEWS = { document: documentViewModule, images: galleryViewModule, map: mapViewModule, plan: planViewModule, graph: graphViewModule, model: modelViewModule, layers: layersViewModule, ids: idsViewModule };
    const VIEW_ICONS = { document: 'file-text', images: 'images', map: 'map', plan: 'layers', graph: 'share-2', model: 'box', layers: 'layers', ids: 'list-checks' };
    /** What the commands of the modelling tools begin with. */
    const TOOL = 'model-tool:';
    /** The key of Jämför versioner's column in a model's table: not one of the dataset's columns. */
    const CHANGE_KEY = '__dm_change';
    const QUICK = [
      { op: 'rename_column', icon: 'pencil' }, { op: 'set_label', icon: 'info' }, { op: 'set_value_labels', icon: 'list-ordered' }, { op: 'apply_value_labels', icon: 'arrow-up-down', labelled: true }, { op: 'set_type', icon: 'braces' }, { op: 'trim', icon: 'wand-sparkles', textOnly: true },
      { op: 'replace_text', icon: 'search', textOnly: true }, { op: 'change_case', icon: 'file-text', textOnly: true }, { op: 'fix_encoding', icon: 'refresh-cw', textOnly: true },
      { op: 'clusters', icon: 'layers', textOnly: true }, { op: 'replace_value', icon: 'pencil' }, { op: 'fill_missing', icon: 'rows-3' }, { op: 'pseudonymize', icon: 'key-round' }, { op: 'split_column', icon: 'columns-3', textOnly: true }, { op: 'drop_columns', icon: 'trash-2' },
    ];

    /** The button Rita was pressed, and the next view is Rita's. */
    let toDraw = false;
    /** The kinds' views that Rita has, and the parts of them that show no form. */
    const DRAWN = ['model', 'plan', 'layers']; const FORMLESS = ['step', 'graph'];
    /** @param {any} ctx shell context @param {{id: string, draw?: boolean}} mode the mode's id; draw: Rita @returns {{id: string, activate: (slots: any) => void, deactivate: () => void}} */
    function create(ctx, mode) {
      const { ui, services, store, shell } = ctx;
      let slots = null; let unsubscribe = null; let table = null; let search = ''; let searchTimer = 0; let currentId = null; let hits = null; /** Stops hearing of what an AI has changed. */ let unmarks = () => {};
      /**
       * The table's inspector as sections (ui/pane-sections, B-154): one part alone without a heading, several that fold. The
       * kinds' own views (model, plan, map …) draw their inspectors themselves. What is chosen in the table (a column, a row's
       * pictures) stands first, then the table's filter, file and list (P-3257); with nothing chosen they come first.
       * @type {any}
       */
      let rowsSection = null; let lastSections = /** @type {any[]} */ ([]); let lastChosen = /** @type {any[]} */ ([]);
      const sight = inspector.sight();
      /** @param {any[]} sections @param {any[]} [chosen] what they are of, the same values for the same thing; none when nothing is chosen */
      const inspect = (sections, chosen = []) => {
        lastSections = sections; lastChosen = chosen; const rows = showTable && currentId ? rowsSection : null;
        sight(slots.right, chosen, () => paneSections.render(slots.right, 'pane.right.bearbeta', chosen.length ? [...sections, rows] : [rows, ...sections], `${currentId}|${selectedColumn || ''}`));
      };
      /** A saved list (Söka) that narrows the table, and its WHERE clause. */
      let activeList = null; let listWhere = null; let usingSelection = false;
      /** What the table is narrowed to by a cell's menu, in words (B3); the condition itself is in `listWhere`. */ let cellWords = '';
      /** @type {Map<number, number>} table row index -> SQLite rowid */
      let rowIds = new Map();
      let undoBtn = null; let redoBtn = null; let rowGoneBtn = null; /** The row taken away last, which its message can put back. @type {object|null} */ let goneLast = null; let going = false; let selectedColumn = null;
      /** The column whose figures the inspector shows, with the filter they were counted under. @type {{column: string, filter: string}|null} */
      let statsOf = null;
      /** What the inspector shows of a column, which its heading shows too. @param {{column: string, filter: string}|null} of */
      const tell = (of) => { statsOf = of; if (table) table.picked = of ? of.column : null; return of; };
      const filterNow = () => JSON.stringify([search, listWhere || null]);
      /** Whether what is written in the filter is the word an empty cell shows: the empty cells are hits too then. */
      const wantsEmpty = () => search.toLowerCase() === t('table.cell.empty').toLowerCase();
      /** What the filter asks for, read as Söka reads it: every word somewhere in the row, and what stands within quotation marks as it is (B5). */
      const wanted = () => services.datasets.words(search);
      /** Table or kind view for the current dataset; the kind view is created once per view id. */
      let showTable = true; let kindView = null; let kindViewFor = null; let lastUpdated = null; let viewId = null;
      /**
       * The row marked in the view or in the table (F506 a), by its rowid in its dataset: it follows from one tab to the other, between
       * the view and the table loosened into a floating panel (Lossa), and from one mode to the next (the store's `markedRow`).
       * A changed model's rows are written anew, and the rowid of an element deleted is another element's then: such a mark is let go.
       * @returns {{datasetId: string, rowid: number}|null}
       */
      const versionOf = (id) => { const d = (store.get().datasets || []).find((x) => x.id === id); return d && d.kind === 'model' ? String(d.updatedAt || '') : ''; };
      const markedRow = () => { const row = store.get().markedRow; return row && (!row.version || row.version === versionOf(row.datasetId)) ? row : null; };
      const markRow = (row) => store.set({ markedRow: row ? Object.assign({}, row, { version: versionOf(row.datasetId) }) : null });
      /** The linked model whose rows the table shows (Fil, B-199), or null for the dataset's own. @type {string|null} */
      let tableFile = null;
      /** The table loosened over the view (overlays.floating), or null while the table is a tab. */
      let loose = null;
      /** The tabs drawn last, with the view they were drawn for. @type {{el: HTMLElement, own: string}|null} */
      let tabsShown = null;
      /** The view is closed with nothing in its place. Its last tabs go too: they stand in its page, and with that the whole model in 3D stayed (P-3177). */
      function viewGone() { tabsShown = null; if (!kindView) return false; kindView.destroy(); kindView = null; kindViewFor = null; return true; }
      /** A view's part (a plan's 2D or 3D) chosen in the tabs while the table was shown, for the view's next drawing (B-124). */
      const pendingSub = {};
      /** How the dataset's view was left for another mode (P-994). */
      const kept = keptView.of(shell);
      /** The dataset that `kindView` was last drawn for: after another is chosen the view stands a moment more, and is not that one's. */ let drawnFor = '';
      /** Other datasets over the map shown (the map, a plan's map, kartlager): the list has a toggle Visa i kartan while one shows. */
      const overlays = mapOverlays.create(ctx, { onHost: () => renderList() });
      /**
       * The view a dataset opens in by default: its kind's view, the map for tables with geometry or longitude/latitude, else null;
       * each only where the tier in effect shows it (platform/tier), else the table.
       */
      async function defaultView(ds) {
        // Rows asked for by another mode are shown in the table.
        if ((store.get().openRow || {}).datasetId === ds.id || store.get().openRows === ds.id) return null;
        if (kinds.ownView(ds)) return kinds.ownView(ds);
        if (tier.shows('view:map')) { const cols = await services.datasets.columns(ds.id).catch(() => []); if (leaflet.mapDefault(cols) && await leaflet.drawable(ds.id).catch(() => false)) return 'map'; }
        return null;
      }

      function activate(s) {
        slots = s;
        unsubscribe = store.subscribe((state, changed) => {
          if (changed.includes('datasets') || changed.includes('selectedId')) render();
          else if (changed.includes('compareChanges') && table) refresh(current());
          // Steps handed to the model already in view (a new building made on its site is chosen when it is listed): the view takes them.
          else if (changed.includes('openModelAi') && state.openModelAi && kindView && state.openModelAi.datasetId === currentId) renderMain(current());
          // A link to a view of the model shown (P-431).
          else if (changed.includes('openModelView') && state.openModelView && viewId && state.openModelView.datasetId === currentId) { showTable = false; renderMain(current()); }
        });
        unmarks = D.require('data/ai-marks').subscribe((id) => { if (table && id === currentId) refresh(current()); });
        document.addEventListener('keydown', onTableKey);
        render();
      }
      /** Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) in the table press its own Ångra and Gör om; a model's go to its tools, also when the inspector or the bar has the focus. */
      function onTableKey(ev) {
        const key = String(ev.key).toLowerCase();
        if (ev.defaultPrevented || !(table || (kindView && kindView.stepBack)) || !(ev.ctrlKey || ev.metaKey) || ev.altKey || (key !== 'z' && key !== 'y')) return;
        const at = ev.composedPath()[0];
        if (at instanceof Element && at.closest('input, textarea, select, [contenteditable], .CodeMirror')) return;
        if (Array.from(document.querySelectorAll('dialog')).some((d) => d.open)) return;
        const on = key === 'y' || ev.shiftKey;
        if (!table) { if (kindView.stepBack(on)) ev.preventDefault(); return; }
        const btn = on ? redoBtn : undoBtn;
        if (!btn || !btn.isConnected) return;
        ev.preventDefault();
        if (!btn.disabled) btn.click();
      }
      /**
       * A command of the view shown (G9), run in the mode it was listed for: from another mode once that has drawn its view. The
       * modelling tools draw, and lead to Rita (P-1067). @param {string} id
       */
      async function runViewCommand(id) {
        if (!mode.draw && openIn.hasRita() && id.startsWith(TOOL) && id !== TOOL + 'measure') return drawWith(id);
        const on = store.get().selectedId; const find = () => (kindView && kindView.commands ? kindView.commands().find((x) => x.id === id) : null);
        if (store.get().mode !== mode.id) await shell.activate(mode.id);
        // A view being drawn has the command before its page can answer it (`waits`).
        let cmd = find();
        for (let i = 0; i < 100 && (!cmd || cmd.waits) && store.get().selectedId === on; i++) { await new Promise((r) => setTimeout(r, 50)); cmd = find(); }
        if (cmd && !cmd.waits && store.get().selectedId === on) cmd.run();
      }
      /** A new model with Hus ur mått in hand (ui/bearbeta/draw-start), for the command when no model is chosen. */
      const drawHouse = async () => {
        const start = D.require('ui/bearbeta/draw-start').create(ctx, { alive: () => true, onMade: () => {}, redraw: () => {} });
        await start.begin('house'); if (start.error()) ui.toast.show(start.error(), { kind: 'error', timeout: 10000 });
      };
      /** A command of the model's view from where that view is not: it is opened, and the command run once it can be. @param {any} ds @param {string} id */
      async function inView(ds, id) {
        await openIn.open(ctx, ds.id, undefined, 'look'); await runWhenReady(ds, id);
      }
      /** A command of the view of this mode, run once the view has it and it can be used: a view just opened may read its file still. @param {any} ds @param {string} id */
      async function runWhenReady(ds, id) {
        let cmd = /** @type {any} */ (null);
        for (let i = 0; i < 400 && store.get().selectedId === ds.id; i++) { cmd = kindView && kindView.commands && currentId === ds.id ? kindView.commands().find((x) => x.id === id) : null; if (cmd && !cmd.off && !cmd.waits) { cmd.run(); return; }
          // The table was left standing in the view's place.
          if (i === 40 && showTable && slots && currentId === ds.id && kinds.ownView(ds)) { viewId = kinds.ownView(ds); showTable = false; renderMain(ds); }
          await new Promise((r) => setTimeout(r, 50)); }
        if (cmd) ui.toast.show(cmd.off || t('palette.off.loading'), { kind: 'info' });
      }
      /** Rita with the tool of a command in hand, or the form of a new storey open. @param {string} id */
      const drawWith = (id) => { const ds = current(); kept.stay(); return ds ? openIn.open(ctx, ds.id, { openModelBuild: { datasetId: ds.id, ...(id.startsWith(TOOL) ? { tool: id.slice(TOOL.length) } : { tool: '', storey: true }) } }) : null; };
      /**
       * From looking to drawing (F649 b), as things stand; `command` is one of the view's commands, run there once the view has it,
       * and `keys` what the store asks for. @param {{command?: string, keys?: any}} [how]
       */
      async function toDrawing(how = {}) {
        const ds = current(); toDraw = true;
        kept.stay();
        if (how.keys && ds) return openIn.open(ctx, ds.id, how.keys, 'draw');
        if (how.command && how.command.startsWith(TOOL)) return drawWith(how.command);
        await shell.activate('rita');
        const run = how.command && ctx.viewCommand && ctx.viewCommand.rita;
        if (run) await run(how.command);
      }
      // Another mode's view leads to a command of this one's.
      ctx.viewCommand = Object.assign(ctx.viewCommand || {}, { [mode.id]: async (/** @type {string} */ id) => {
        // An action on the table, as the palette runs it.
        if (id.startsWith('op:')) { const ds = current(); if (ds) await dialogs.run(dialogCtx(ds, await services.datasets.columns(ds.id)), id.slice(3)); return; }
        const ds = current(); if (ds) await runWhenReady(ds, id);
      } });
      /** The view as it is now, for the next time the dataset is shown (ui/bearbeta/kept-view); a view that cannot say it is drawn anew. */
      function keepView() {
        const ds = current();
        // Left before its view was made: what was kept of the dataset has not been taken, and waits for the next time.
        if (ds && !kindView && shell.root.isConnected) return;
        if (!ds || !kindView || !kindView.keep || drawnFor !== ds.id || !shell.root.isConnected) { kept.drop(); return; }
        try {
          settleFields(); unsaved.collect(ds.id);
          const what = kindView.keep(); const lost = what && what.lost;
          if (lost) delete what.lost;
          if (what && !lost && kindView.begun) what.begun = kindView.begun();
          kept.keep(kindViewFor, ds, what);
          if (lost) keptView.tellLost(ctx, lost);
        } catch (err) { kept.drop(); D.log('bearbeta', 'the view was not kept', err); }
      }
      /** A field left by the keys counts as one left with the pointer: what is typed in it is taken. */
      function settleFields() { const at = document.activeElement; if (slots && at instanceof HTMLElement && slots.right.contains(at) && at.matches('input, textarea, select')) at.blur(); }
      /** Another dataset is chosen: what was typed in the panels waits for this one, and what was half drawn is said to be lost (P-1160). @param {string} id the dataset left */
      function leaveDataset(id) {
        if (!kindView) return;
        settleFields(); unsaved.collect(id);
        const begun = kindView.begun && kindView.state && kindView.state.id === id ? kindView.begun() : '';
        if (begun) keptView.tellLost(ctx, begun);
      }
      function deactivate() { document.removeEventListener('keydown', onTableKey); stopHits(); closeLoose(); keepView(); const panes = slots ? [slots.left, slots.right] : []; slots = null; table = null; currentId = null; if (unsubscribe) unsubscribe(); unmarks(); viewGone(); overlays.detach(); panes.forEach((el) => paneSections.forget(el, true)); }

      function current() { const state = store.get(); return state.datasets.find((d) => d.id === state.selectedId) || null; }

      /** The datasets in the object panel, with Visa i kartan beside those that can be drawn over the map shown. */
      function renderList() {
        if (!slots) return;
        const state = store.get();
        const host = paneSections.host(slots.left, 'datasets');
        ui.datasetList.render(slots.left, { datasets: state.datasets, selectedId: state.selectedId, onSelect: (id) => store.set({ selectedId: id }), itemTrailing: overlays.itemTrailing, host });
        // A view with parts of its own in the panel (the plan's background map, F144 a) puts them under the list, as sections
        // ({id, title, content, actions}) or as one node; the list alone has no section (F589).
        const extra = !showTable && kindView && kindView.leftPanel ? kindView.leftPanel() : null;
        const more = Array.isArray(extra) ? extra : extra ? [{ id: 'view', content: extra }] : [];
        paneSections.render(slots.left, 'pane.left.bearbeta', [{ id: 'datasets', title: t('shell.datasets'), content: host }, ...more]);
        // What is the view's in the panel is held with its page while the next one is read (ui/shell holdView, P-2065).
        for (const el of Array.from(slots.left.children)) el.toggleAttribute('data-view-part', !el.contains(host));
      }
      /** Rita's first page, Vad vill du rita?, which keeps what is written in it. @type {any} */ let start = null;
      /** @param {any} ds the dataset chosen that cannot be drawn in, or null */
      function startView(ds) {
        if (!start) {
          const redraw = () => { if (slots && slots.center.querySelector('[data-draw-start]')) replace(slots.center, start.view(current())); };
          start = D.require('ui/bearbeta/draw-start').create(ctx, { alive: () => !!slots, onMade: () => render(), redraw });
        }
        return start.view(ds);
      }
      function render() {
        if (!slots) return;
        const state = store.get();
        renderList();
        const ds = current();
        // Something is being made from Rita's first page: its page is drawn when it is opened for drawing (ui/bearbeta/draw-start).
        if (start && start.busy()) return;
        if (ds && currentId && currentId !== ds.id) leaveDataset(currentId);
        if (!ds) {
          currentId = null;
          // A kind's view still drawing a dataset that went away stops here (it would read the removed dataset when done).
          if (viewGone()) renderList();
          if (mode.draw) replace(slots.center, startView(null));
          else replace(slots.center, h('dm-empty-state', { icon: 'wand-sparkles', heading: t('bearbeta.empty'), text: state.datasets.length ? t('shell.select.dataset') : t('shell.no.datasets.hint') },
            state.datasets.length ? null : ui.button({ title: t('tip.goto.import'), label: t('mode.inhamta'), icon: 'download', variant: 'primary', onClick: () => shell.activate('inhamta') })));
          inspect([{ id: 'hint', content: paneSections.hint(t('shell.select.dataset'), t(mode.draw ? 'rita.empty.hint' : 'bearbeta.empty.hint')) }]);
          return;
        }
        if (mode.draw && !openIn.drawable(ds)) {
          // Nothing to draw in: the mode stays, and the way to the dataset is one press away.
          currentId = null; viewId = null; closeLoose(); overlays.detach(); shell.setToolbar(null);
          if (viewGone()) renderList();
          // A form the tier in effect hides says so, with the way to raise the tier.
          const hidden = !kinds.shown(ds) ? 'kind:' + ds.kind : openIn.isLayer(ds) ? 'view:map' : '';
          // A coordination model is a table of files, and what is drawn is the files together (G486).
          const together = !hidden && openIn.isCoordination(ds);
          const openTogether = () => openIn.openCoordination(ctx, ds).then((ok) => { if (!ok) floatingOverlays.toast.show(t('coord.find.nohost'), { kind: 'warn', timeout: 10000 }); }).catch((err) => floatingOverlays.failed(shell, err));
          replace(slots.center, together ? h('dm-empty-state', { icon: 'box', heading: ds.name, text: t('coord.rita.text'), 'data-rita-none': 'coordination' },
            ui.button({ title: t('coord.open.tip'), label: t('coord.open'), icon: 'box', variant: 'primary', 'data-rita-coordination': '', onClick: () => { void openTogether(); } })) : hidden ? tierUi.notice(ctx, hidden, { empty: true }) : startView(ds));
          inspect([{ id: 'hint', content: paneSections.hint(t('rita.empty.hint')) }]);
          return;
        }
        if (currentId !== ds.id) {
          // The table in a window of its own follows to the next dataset, as far as that has a view to stand beside.
          if (loose && loose.window) table = null; else closeLoose();
          // The page of the dataset before stands until the next view has made its own, and works on nothing meanwhile (P-2028).
          if (shell.holdView) shell.holdView(mode.id);
          rowsSection = null;
          search = ''; selectedColumn = null; statsOf = null; activeList = null; tableFile = null; listWhere = null; usingSelection = false; cellWords = ''; currentId = ds.id; lastUpdated = ds.updatedAt;
          // What could be undone before the page was read in again is known when the view draws its buttons.
          Promise.all([defaultView(ds), recipes.recall(ds.id)]).then(([id]) => { if (currentId !== ds.id || !slots) return; viewId = id || (mode.draw ? 'map' : null); showTable = !viewId; renderMain(ds); if (loose) fillLoose(ds); }).catch((err) => { if (currentId === ds.id && slots) shell.viewFailed(err, ds.name, () => drawAnew(ds)); });
        } else if (showTable) { if (table) { refresh(ds); updateUndo(); } }
        else if (ds.updatedAt !== lastUpdated) { lastUpdated = ds.updatedAt; renderMain(ds); if (loose && table) refresh(ds); }
      }

      /** The page of a dataset once more, after one that did not come. @param {any} ds */
      function drawAnew(ds) { if (!slots || currentId !== ds.id) return; if (kindView) { kindView.destroy(); kindView = null; kindViewFor = null; } currentId = null; render(); }
      /** The page held is never left standing when the one it waits for does not come (ui/shell awaitView). @param {Promise<any>} coming @param {any} ds */
      const awaited = (coming, ds) => { if (shell.awaitView) void shell.awaitView(coming, ds.name, () => drawAnew(ds)); };

      /** The table, or the document, gallery or map view; a map view the tier now hides gives way to the kind's own view or the table. */
      function renderMain(ds) {
        if (viewId === 'map' && !tier.shows('view:map')) { viewId = kinds.ownView(ds); showTable = !viewId; }
        const mod = viewId ? KIND_VIEWS[viewId] : null;
        if (showTable || !mod) { closeLoose(); overlays.detach(); renderList(); drawTable(ds); renderInspector(ds); return; }
        if (!loose) table = null;
        if (kindView && kindViewFor !== viewId) { kindView.destroy(); kindView = null; if (shell.holdView) shell.holdView(mode.id); }
        if (!kindView) {
          const was = kept.take(viewId, ds);
          // Left in a part that Rita has not got (STEP-kod, Graf): 3D there.
          // A plan is drawn on its map, whose tools 3D has not got.
          if (was && toDraw && was.view === '3d') was.view = 'map';
          toDraw = false;
          if (was && mode.draw && was.state && FORMLESS.includes(was.state.view)) was.state = Object.assign({}, was.state, { view: '3d' });
          kindView = mod.create(ctx, {
            overlays, kept: was, draw: !!mode.draw,
            // The way from looking to drawing, with the same thing marked and seen from the same place (F649 b).
            onDraw: !mode.draw && (DRAWN.includes(viewId) || viewId === 'map') && openIn.hasRita() ? (how) => toDrawing(how) : null,
            onTable: mode.draw ? null : () => { closeLoose(); showTable = true; const d = current(); if (d) renderMain(d); },
            // The tabs for the view and the table in the view's head (F506 a), and the row marked in either.
            tabs: (o) => viewTabs(viewId, o),
            // Lossa from the view's own menu (the model view, F585 d); nothing when the table floats already.
            onLoose: () => loosen(viewId),
            onView: () => redrawTabs(),
            subView: () => { const v = pendingSub[viewId] || null; delete pendingSub[viewId]; return v; },
            marked: (datasetId) => { const row = markedRow(); return row && row.datasetId === datasetId ? row.rowid : null; },
            onMark: (rowid, datasetId) => markFromView(rowid, datasetId),
            onActions: mode.draw ? null : async () => { const d = current(); if (d) await dialogs.palette(dialogCtx(d, await services.datasets.columns(d.id))); },
            onChanged: () => updateUndo(),
            onLeft: () => renderList(),
            // The view has another set of parts (the window is wider or narrower).
            onParts: () => redrawTabs(),
            // A collection with places can also be seen on a map, where the tier holds the map; its own view is a tab beside it.
            onMap: tier.shows('view:map') ? () => { viewId = 'map'; const d = current(); if (d) renderMain(d); } : null,
          });
          kindViewFor = viewId;
          // A view without a section of its own in the object panel takes away the last view's; the others draw theirs (onLeft).
          if (!kindView.leftPanel) renderList();
        }
        drawnFor = ds.id; const coming = kindView.render(ds, viewSlots()); awaited(coming, ds);
        coming.catch((err) => D.require('ui/overlays').failed(shell, err));
      }

      /** Where a view's inspector and its work area go while Tabell shows. */
      const behind = h('div'); const behindCenter = h('div');
      /**
       * The panels a view draws in. It stays when Tabell is chosen, and what it draws late (a model still loading, a link read)
       * must not take the place of the table or its inspector.
       */
      function viewSlots() {
        const { left, center, right } = slots;
        return { left, get center() { return showTable && !loose ? behindCenter : center; }, get right() { return showTable && !loose ? behind : right; } };
      }

      function dialogCtx(ds, columns) {
        return {
          datasetId: ds.id, kind: ds.kind, columns,
          /** The column chosen in the table, whose actions come first. */
          column: (showTable && ds.id === currentId && selectedColumn && columns.find((c) => c.name === selectedColumn)) || null,
          /** The table shows some of the rows only: what is counted and changed over all of them says so. */
          narrowed: showTable && ds.id === currentId && !!(search || listWhere),
          onApplied: () => { const d = current(); if (d) { refresh(d); if (selectedColumn) showStats(d, selectedColumn); updateUndo(); } },
          onDerived: (meta) => { store.set({ selectedId: meta.id }); },
        };
      }

      /** To Bearbeta for a command; drawn anew where it stands already it would lose the filter and the column chosen (P-2452). */
      const toEdit = () => { if (store.get().mode !== 'bearbeta') shell.activate('bearbeta'); };
      // Command palette: every operation, run on the selected dataset.
      if (ctx.palette) {
        const findOp = (/** @type {string} */ id) => { const fw = D.require('ui/find-words'); return { words: fw.of('op', id), place: fw.place(id) }; };
        ctx.palette.register(async () => {
          // The two modes that show datasets answer for one of them: Rita while it is the one shown, else Bearbeta.
          if (!!mode.draw !== (store.get().mode === 'rita')) return [];
          const ds = current();
          const cmds = [];
          // What needs another dataset, or the model's view, is listed with what it needs (P-915).
          for (const g of dialogs.shownGroups('model')) if (g.kinds && !(ds && g.kinds.includes(ds.kind || 'table'))) for (const id of g.ops) cmds.push({ id: 'op:' + id, label: t('op.' + id), off: t('palette.off.model'), group: t('palette.group.ops'), icon: 'wand-sparkles', keywords: [t('op.group.' + g.id)], ...findOp(id) });
          if (kinds.shown('model') && (!(kindView && kindView.commands) || showTable)) {
            const model = !!ds && ds.kind === 'model'; const ready = model && openIn.hasRita() && !kinds.isDxf(ds) && openIn.drawable(ds);
            // A house needs no model beforehand: its command makes one, as Rita's own first page does (P-3186).
            const canBegin = openIn.hasRita() && D.require('ui/datasets/new-dataset').shownItems().some((/** @type {any} */ x) => x.id === 'newmodel');
            // Without Rita the tools are the model view's own, listed while it shows.
            cmds.push(...D.require('ui/bearbeta/model-view').paletteTools(ready ? '' : t(!model ? 'palette.off.model' : openIn.hasRita() ? 'palette.off.ifc' : 'palette.off.view')).map((c) => (ready ? Object.assign(c, { run: () => drawWith(c.id) }) : c.id === TOOL + 'house' && canBegin ? Object.assign(c, { off: '', run: drawHouse }) : c)));
            const seen = model && !kinds.isDxf(ds); cmds.push(...D.require('ui/bearbeta/model-view').paletteHead(seen ? '' : t(!model ? 'palette.off.model' : 'palette.off.ifc')).map((/** @type {any} */ c) => (seen ? Object.assign(c, { run: () => (c.draws && ready ? toDrawing({ command: c.id }) : inView(ds, c.id)) }) : c)));
          }
          if (!ds) {
            for (const g of dialogs.shownGroups('table')) for (const id of g.ops) cmds.push({ id: 'op:' + id, label: t('op.' + id), off: t('palette.off.dataset'), group: t('palette.group.ops'), icon: 'wand-sparkles', keywords: [t('op.group.' + g.id)], ...findOp(id) });
            cmds.push({ id: 'undo', label: t('common.undo'), off: t('palette.off.dataset'), group: t('palette.group.ops'), icon: 'undo-2' });
            for (const [id, icon] of [['rules', 'circle-alert'], ['profile', 'circle-check']]) cmds.push({ id, label: t('bearbeta.' + id), off: t('palette.off.dataset'), group: t('palette.group.ops'), icon });
            return cmds;
          }
          for (const g of dialogs.shownGroups(ds.kind || 'table')) {
            for (const id of g.ops) {
              cmds.push({
                id: 'op:' + id, label: t('op.' + id), hint: t('palette.op.hint', { name: ds.name }), group: t('palette.group.ops'), icon: 'wand-sparkles', keywords: [t('op.group.' + g.id)], ...findOp(id),
                run: async () => { toEdit(); const cols = await services.datasets.columns(ds.id); await dialogs.run(dialogCtx(ds, cols), id); },
              });
            }
          }
          // Ångra: the table's own step back, or that of the model's tools, as Ctrl+Z.
          const steps = !!(kindView && kindView.stepBack && !showTable); const can = recipes.canUndo(ds.id);
          cmds.push({ id: 'undo', label: t('common.undo'), hint: can ? t('bearbeta.undo.title', { label: recipes.undoLabel(ds.id) }) : '', off: can || steps ? '' : t('bearbeta.undo.none'), group: t('palette.group.ops'), icon: 'undo-2',
            run: async () => { if (steps && kindView && kindView.stepBack(false)) return; const label = await recipes.undo(ds.id); const said = t('bearbeta.undone', { label }); shell.log(said, 'ok'); ui.toast.show(said, { kind: 'ok' }); if (slots && currentId === ds.id) await refresh(current()); } });
          cmds.push({ id: 'rules', label: t('bearbeta.rules'), hint: t('palette.op.hint', { name: ds.name }), group: t('palette.group.ops'), icon: 'circle-alert', run: async () => { toEdit(); const cols = await services.datasets.columns(ds.id); await dialogs.rulesDialog(dialogCtx(ds, cols)); } });
          // The view's own commands, as the modelling tools of a model's view (G9).
          // Activating Bearbeta anew would draw a new view, so the command is taken from the view shown when it runs.
          if (kindView && kindView.commands && !showTable) for (const c of kindView.commands()) cmds.push(Object.assign({}, c, { run: () => runViewCommand(c.id) }));
          cmds.push({ id: 'profile', label: t('bearbeta.profile'), hint: t('palette.op.hint', { name: ds.name }), group: t('palette.group.ops'), icon: 'circle-check', run: async () => { toEdit(); const cols = await services.datasets.columns(ds.id); await dialogs.profileDialog(dialogCtx(ds, cols)); } });
          return cmds;
        });
      }

      /**
       * The table, drawn without waiting. The dataset can be removed (here, in another tab or by a test's cleanup) while the table
       * loads; only other errors are reported, so that no rejection is left unhandled.
       */
      function drawTable(ds) {
        const coming = renderTable(ds); awaited(coming, ds);
        coming.catch(async (err) => {
          if (ds && (await services.datasets.get(ds.id).catch(() => null))) D.require('ui/overlays').failed(shell, err);
          else D.log('bearbeta', 'the dataset went away while its table loaded', err);
        });
      }
      /** A model's steps that wait for approval, said in its table too: they are not among its rows, and Rita has the list. @param {any} ds @param {HTMLElement} el */
      async function sayWaiting(ds, el) {
        if (ds.kind !== 'model' || mode.draw || !openIn.hasRita()) return;
        const found = await D.ensure(['bearbeta'], () => D.require('data/model-drafts').open(ds.id));
        const n = [found.current, ...found.waiting].reduce((k, d) => k + (d ? d.ops.length : 0), 0);
        el.hidden = !n;
        base.replace(el, n ? h('div', { class: 'dm-view-hint', role: 'status' }, h('span', { class: 'dm-view-hint-step', text: t('rita.waiting', { n }) }),
          ui.button({ label: t('rita.waiting.show'), icon: 'pen-tool', size: 'sm', variant: 'ghost', title: t('rita.waiting.show.tip'), 'data-table-waiting-show': '', onClick: () => toDrawing() })) : null);
      }
      async function renderTable(ds) {
        const cols = await services.datasets.columns(ds.id);
        const ownView = await viewFor(ds, cols);
        // Pictures with places have a map beside their gallery.
        const mapToo = ds.kind === 'images' && tier.shows('view:map') && await D.require('data/facets').has(ds.id, 'spatial').catch(() => false);
        const searchInput = searchField({ label: t('common.filter') });
        const countBadge = h('dm-badge', { text: '' });
        // Lists saved in Söka for this dataset narrow the table (search lists; query lists live in Fråga).
        const listsMod = D.require('data/lists');
        const selectionMod = D.require('data/selection');
        const myLists = (await listsMod.list()).filter((l) => l.datasetId === ds.id && (l.kind || 'search') !== 'query');
        if (!slots || !showTable || currentId !== ds.id) return;
        const chosen = selectionMod.whereOf(ds.id);
        // Another mode's finding (Kontrollera): the table opens on the selection it made.
        if (store.get().openRows === ds.id) { store.set({ openRows: null }); if (chosen) { usingSelection = true; activeList = null; cellWords = ''; listWhere = chosen; } }
        const listSel = /** @type {any} */ (h('dm-select', { label: t('bearbeta.list'), 'data-table-list': '' }));
        listSel.options = [{ value: '', label: t('bearbeta.list.none') }].concat(cellWords ? [{ value: '__cell', label: cellWords }] : [], chosen ? [{ value: '__selection', label: t('selection.option', { n: i18n.formatNumber(selectionMod.get().rowids.length) }) }] : [], myLists.map((l) => ({ value: l.id, label: t('bearbeta.list.option', { name: l.name }) })));
        listSel.value = cellWords ? '__cell' : activeList ? activeList.id : (usingSelection && chosen ? '__selection' : '');
        listSel.addEventListener('change', async () => {
          if (listSel.value === '__cell') return;
          // What a cell's menu narrowed to is gone when another is chosen, so it is not among the choices either.
          if (cellWords) { const to = listSel.value; cellWords = ''; listSel.options = listSel.options.filter((/** @type {any} */ o) => o.value !== '__cell'); listSel.value = to; }
          usingSelection = listSel.value === '__selection';
          activeList = myLists.find((l) => l.id === listSel.value) || null;
          const chosenList = activeList;
          const where = usingSelection ? selectionMod.whereOf(ds.id) : activeList ? await listsMod.conditionOf(activeList, cols, kinds.shown(ds) ? kinds.of(ds).sideSearch || null : null) : null;
          // Another list may have been chosen while a place was looked up.
          if (!slots || currentId !== ds.id || activeList !== chosenList) return;
          listWhere = where;
          refresh(current());
        });
        // What the table now shows can follow to the other modes.
        const useSelection = async () => {
          let made = null;
          try { const w = services.datasets.filterSql(await services.datasets.columns(ds.id), { search: wanted(), nulls: wantsEmpty(), where: listWhere || undefined }); made = await selectionMod.setFromWhere(ds.id, w.sql, w.params); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); return; }
          ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
          drawTable(current());
        };
        const backOrOn = (step, said) => async () => { try { const label = await step(ds.id); shell.log(t(said, { label }), 'ok'); refresh(current()); if (selectedColumn) showStats(current(), selectedColumn); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'warn' }); } updateUndo(); };
        table = newTable(ds);
        // A linked model's rows (Fil, B-199) are only read: the model's own tools are left out while they show.
        const linked = table.source !== ds.id;
        /** A dialog about the dataset as it is now. */
        const about = (open) => async () => open(dialogCtx(current(), await services.datasets.columns(ds.id)));
        undoBtn = linked ? null : viewBar.tool({ label: t('common.undo'), icon: 'undo-2', 'data-table-tool': 'undo', onClick: backOrOn(recipes.undo, 'bearbeta.undone') });
        redoBtn = linked ? null : viewBar.tool({ label: t('viewbar.redo'), icon: 'redo-2', 'data-table-tool': 'redo', onClick: backOrOn(recipes.redo, 'bearbeta.redone') });
        const tools = [
          // Filtrera leads to the field in the inspector, and shows only while that is closed (shell.css): always one way in sight, never two (B5).
          viewBar.tool({ label: t('common.filter'), icon: 'filter', title: t('bearbeta.filter.hint'), 'data-table-tool': 'filter', onClick: () => viewBar.reveal(shell, searchInput) }),
          ...(linked ? [] : [
            // A plain table is filled in by hand too (Inhämta's Ny tabell): a new, empty row at the end, its cells edited in place.
            (ds.kind || 'table') === 'table' ? viewBar.tool({ label: t('bearbeta.row.add'), icon: 'plus', title: t('bearbeta.row.add.hint'), 'data-row-add': '', onClick: () => addRow(ds) }) : null,
            rowGoneBtn = (ds.kind || 'table') === 'table' ? viewBar.tool({ label: t('bearbeta.row.delete'), icon: 'trash-2', title: t('bearbeta.row.delete.none'), disabled: '', 'data-row-delete': '', onClick: () => { if (table && table.selectedIndex >= 0) deleteRow(ds, table.sourceIndex(table.selectedIndex)); } }) : null,
            undoBtn, redoBtn,
            viewBar.tool({ label: t('bearbeta.profile'), icon: 'circle-check', title: t('bearbeta.profile.hint'), fold: true, 'data-bar-word': '', 'data-table-tool': 'profile', onClick: about((c) => dialogs.profileDialog(c)) }),
            viewBar.tool({ label: t('bearbeta.rules'), icon: 'circle-alert', title: t('bearbeta.rules.hint'), fold: true, 'data-bar-word': '', 'data-table-tool': 'rules', onClick: about((c) => dialogs.rulesDialog(c)) }),
            viewBar.tool({ label: t('bearbeta.versions'), icon: 'history', title: t('datasets.versions.hint'), fold: true, 'data-bar-word': '', 'data-table-tool': 'versions', onClick: about((c) => dialogs.versionsDialog(c)) }),
            viewBar.tool({ label: t('bearbeta.recipe'), icon: 'list', title: t('bearbeta.recipe.hint'), fold: true, 'data-bar-word': '', 'data-table-tool': 'recipe', onClick: about((c) => dialogs.recipeDialog(c)) }),
          ]),
        ].filter(Boolean);
        const own = ownView ? (viewId && viewId !== kinds.ownView(ds) && viewId === 'map' ? 'map' : ownView) : null;
        const showMenu = viewBar.menuOf({ id: 'view', buttons: [viewBar.looseButton({ tabs: own ? viewTabs : null, onLoose: () => loosen(own) })] });
        const dataMenu = viewBar.menuOf({ id: 'data', buttons: linked ? [] : [ui.button({ label: t('selection.use'), icon: 'list-checks', size: 'sm', title: t('selection.use.hint'), 'data-table-use': '', onClick: useSelection })] });
        const hint = viewBar.hintLine({ 'data-table-hint': '' });
        if (!linked) hint.show('', t('bearbeta.edit.hint'));
        const waitingLine = h('div', { class: 'dm-view-hint-line', 'data-table-waiting': '', hidden: true });
        sayWaiting(ds, waitingLine).catch((err) => D.log('bearbeta', 'the steps that wait were not read', err));
        const wrap = h('div', { class: 'dm-table-wrap dm-center-fill' }, table);
        // What narrows the rows: the inspector's first section until a column is chosen.
        rowsSection = { id: 'rows', title: t('bearbeta.filter'), content: [fileSelect(ds, { label: t('bearbeta.table.file') }), searchInput, !linked && (myLists.length || chosen || cellWords) ? listSel : null] };
        replace(slots.center, viewBar.frame({
          attrs: { 'data-table-frame': '' },
          head: viewBar.head({
            icon: kinds.lookOf(ds).icon, title: ds.name, badges: [countBadge], fit: true,
            // The tabs to the dataset's own view: documents, pictures, or the map for a table with geometry or coordinates (F506 a).
            tabs: own ? viewTabs(own, { map: mapToo, loose: false }) : null,
            actions: [linked ? null : ui.button({ label: t('bearbeta.actions'), icon: 'sparkles', size: 'sm', variant: 'primary', title: t('bearbeta.actions.hint'), 'data-course': 'actions', onClick: about((c) => dialogs.palette(c)) })],
          }),
          // A kind whose own views the tier hides (a model in Dokument) is a table here, and says where its views went.
          body: kinds.shown(ds) ? wrap : h('div', { class: 'dm-view-body' }, tierUi.notice(ctx, 'kind:' + ds.kind), wrap),
          foot: [waitingLine, hint.el],
          bar: viewBar.create({ label: t('bearbeta.tools'), lead: tools, trail: [...showMenu.nodes, ...dataMenu.nodes] }),
        }));
        inspect(lastSections, lastChosen);
        table.countBadge = countBadge;
        await refresh(ds);
        updateUndo();
        // A search hit in a plain table: the row is chosen and in view.
        const pending = store.get().openRow;
        if (pending && pending.datasetId === ds.id && table && !linked) {
          store.set({ openRow: null });
          const engine = (await services.datasets.ensureOpen(ds.id)).engine;
          const before = await engine.exec('select count(*) from data where rowid < ?', [Number(pending.rowid)]);
          if (table) table.selectRow(Number(before[0].values[0][0]), true);
        } else if (markedRow()) await selectMarked(ds);
      }

      // ---- the view and the table as tabs (F506 a) ----
      /**
       * The tabs in the head of the view and of the table: the kind's own view (3D, Karta, Plan …), the map where a collection is
       * shown on one, and Tabell; Lossa beside them puts the table in a floating panel over the view (not under 1100 px), unless the
       * view has it in a menu of its own (`loose: false`, the model view).
       * @param {string|null} own the view shown, or the one the dataset has besides the table
       * @param {{loose?: boolean}} [o]
       * @returns {HTMLElement|null}
       */
      function viewTabs(own, o = {}) {
        const ds = current();
        if (!ds || !own) return null;
        const kindOwn = kinds.ownView(ds);
        const ids = [kindOwn && kindOwn !== own ? kindOwn : null, own, o.map && own !== 'map' ? 'map' : null, mode.draw ? null : 'table'].filter(Boolean);
        const label = (id) => (id === 'model' && ds.model && ds.model.format === 'dxf' ? t('bearbeta.tab.drawing') : t('bearbeta.tab.' + id));
        const tabs = /** @type {any} */ (h('dm-tabs', { class: 'dm-view-tabs', 'aria-label': t('bearbeta.tabs'), 'data-view-tabs': '' }));
        // A view with parts of its own (a detailed plan's 2D and 3D, B-124) gives a tab per part, `<view>:<part>`, in the view's place.
        // A part marked `after` (the model's Struktur, B-144) stands after Tabell.
        const list = []; const after = [];
        let activeTab = showTable && !loose ? 'table' : own;
        for (const id of ids) {
          const subs = id === 'table' ? null : subsOf(id, ds);
          if (!subs) { list.push({ id, label: label(id), icon: id === 'table' ? 'table' : VIEW_ICONS[id], hint: t(id === 'table' ? 'bearbeta.view.table.hint' : 'bearbeta.view.' + id + '.hint') }); continue; }
          for (const sub of subs) (sub.after ? after : list).push({ id: id + ':' + sub.id, label: sub.label, icon: sub.icon, hint: sub.hint });
          if (activeTab === id) activeTab = id + ':' + subShown(id, ds, subs);
        }
        list.push(...after);
        if (list.length < 2) return null;
        tabs.tabs = list;
        tabs.active = activeTab;
        tabs.addEventListener('dm-change', (/** @type {any} */ e) => {
          const [id, sub] = String(e.detail.id).split(':');
          const d = current();
          if (!d) return;
          if (id === 'table') { closeLoose(); showTable = true; renderMain(d); return; }
          // The view shown already changes its part in place; otherwise it opens with that part.
          if (sub && !showTable && viewId === id && kindView && kindViewFor === id && kindView.setView && kindView.state && kindView.state.id === d.id) {
            const done = kindView.setView(sub);
            const part = done === false ? (subsOf(id, d) || []).find((x) => x.id === sub) : null;
            if (part && part.locked) ui.toast.show(part.locked, { kind: 'info', timeout: 6000 });
            redrawTabs();
            return;
          }
          if (sub) pendingSub[id] = sub;
          viewId = id; showTable = false;
          renderMain(d);
        });
        const lossa = loose || o.loose === false ? null : ui.button({ label: t('bearbeta.loose'), icon: 'external-link', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('bearbeta.loose.hint'), 'data-table-loose': '', onClick: () => loosen(own) });
        const more = KIND_VIEWS[own] && KIND_VIEWS[own].beside;
        const wrap = h('div', { class: 'dm-view-tabs-wrap' }, tabs, more ? more(ctx, ds, () => (kindViewFor === own && kindView && kindView.state && kindView.state.id === ds.id ? kindView : null)) : null, lossa);
        tabsShown = { el: wrap, own, o };
        return wrap;
      }
      /** The parts a view shows as tabs of their own (`subViews` of its module), or null. @param {string} id @param {any} ds */
      function subsOf(id, ds) {
        const mod = KIND_VIEWS[id];
        const all = mod && mod.subViews ? mod.subViews(ds) : null;
        const subs = all && all.filter((x) => (mode.draw ? !FORMLESS.includes(x.id) : !x.draw));
        return subs && subs.length > 1 ? subs : null;
      }
      /** The part of a view that is shown, or that it opens with. @param {string} id @param {any} ds @param {any[]} subs */
      function subShown(id, ds, subs) {
        const st = kindView && kindViewFor === id && kindView.state && kindView.state.id === ds.id ? (kindView.part ? kindView.part() : kindView.state.view) : null;
        const v = pendingSub[id] || st;
        return subs.some((x) => x.id === v) ? v : subs[0].id;
      }
      /** The tabs drawn anew where they stand, without drawing the view again (Lossa opened or closed over it); the tab with the focus keeps it. */
      function redrawTabs() {
        const was = tabsShown;
        if (was && was.el.isConnected) { const next = viewTabs(was.own, was.o); if (next) base.keepFocus(was.el.parentElement, () => was.el.replaceWith(next)); }
      }
      /** Lossa: the view in the workspace and the table over it in a floating panel; closed, the table is a tab again. */
      function loosen(own) {
        const ds = current();
        if (!ds || loose || !slots) return;
        const panel = floatingOverlays.floating({ onClose: () => looseClosed(panel) });
        panel.el.classList.add('dm-floating-table');
        panel.el.setAttribute('data-table-floating', '');
        loose = panel;
        const wasTable = showTable;
        viewId = own; showTable = false;
        // From the view's head the view stays as it is; from the table's, the view takes the workspace.
        if (wasTable || kindViewFor !== own || !kindView) renderMain(ds); else redrawTabs();
        fillLoose(ds);
      }
      /** The floating panel or the window was closed by the user: the table is a tab again. */
      function looseClosed(panel) {
        if (loose !== panel) return;
        stopHits();
        loose = null; table = null;
        redrawTabs();
      }
      /** Eget fönster (P-243): the table from its floating panel to a window of its own; it stays where it is when none is let through. */
      function toWindow() {
        const panel = loose; const ds = current();
        if (!panel || panel.window || !ds) return;
        const own = D.require('ui/bearbeta/table-window').open({ onClose: () => looseClosed(own) });
        if (!own) { ui.toast.show(t('bearbeta.loose.window.blocked'), { kind: 'warn', timeout: 9000 }); return; }
        loose = own;
        panel.close();
        fillLoose(ds);
      }
      /** The floating table's search, Fil (B-199), count and rows, drawn anew when another file is chosen. */
      function fillLoose(ds) {
        const panel = loose;
        if (!panel) return;
        const searchInput = searchField({ 'aria-label': t('common.filter'), inline: true });
        const countBadge = h('dm-badge', { text: '' });
        table = newTable(ds);
        table.countBadge = countBadge;
        panel.update({ title: t('bearbeta.loose.title', { name: ds.name }), body: [h('div', { class: 'dm-toolbar' }, searchInput, fileSelect(ds), countBadge, panel.window ? null : ui.button({ label: t('bearbeta.loose.window'), icon: 'external-link', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('bearbeta.loose.window.hint'), 'data-table-window-open': '', onClick: toWindow })), h('div', { class: 'dm-table-wrap' }, table)] });
        refresh(ds).then(() => { const d = current(); return d && loose === panel && markedRow() ? selectMarked(d) : null; }).catch((err) => D.log('bearbeta', err));
      }
      /**
       * The files of a federated model as its view drew them (`[{slot, id, name}]`, the model first, B-199); empty for a model
       * without links and for any other kind.
       */
      function filesOf(ds) {
        const files = kindView && kindView.files && kindView.state && kindView.state.id === ds.id ? kindView.files() : [];
        return files.length > 1 ? files : [];
      }
      /** The dataset whose rows the table shows: the linked model chosen in Fil, else the dataset's own. */
      function tableSource(ds) {
        return tableFile && filesOf(ds).some((f) => f.slot && f.id === tableFile) ? tableFile : ds.id;
      }
      /** The field that filters the table's rows, in the inspector or over the floating table. @param {Record<string, any>} attrs its label */
      function searchField(attrs) {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ type: 'search', placeholder: t('soka.query.placeholder'), title: t('soka.help'), 'data-table-search': '' }, attrs)));
        el.value = search;
        el.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { search = el.value.trim(); refresh(current()); }, 300); });
        return el;
      }
      /** Fil: the model's own rows or a linked model's (B-199); null without links. */
      function fileSelect(ds, attrs = { 'aria-label': t('bearbeta.table.file'), inline: true }) {
        const files = filesOf(ds);
        if (!files.length) return null;
        const el = /** @type {any} */ (h('dm-select', Object.assign({ title: t('bearbeta.table.file.tip'), 'data-table-file': '' }, attrs)));
        el.options = files.map((f) => ({ value: f.id, label: f.slot ? t('bearbeta.table.file.linked', { name: f.name }) : f.name }));
        el.value = tableSource(ds);
        el.addEventListener('change', () => { tableFile = el.value === ds.id ? null : el.value; showFile(ds); });
        return el;
      }
      /** The table drawn anew where it is (floating or a tab) for the file chosen in Fil. */
      function showFile(ds) {
        if (loose) fillLoose(ds);
        else if (showTable) { drawTable(ds); renderInspector(ds); }
      }
      /** Closes the floating table (the next drawing of the view shows Tabell as a tab again). */
      function closeLoose() {
        if (!loose) return;
        const panel = loose;
        loose = null; table = null;
        panel.close();
      }
      /** The table's row for the marked rowid, chosen and in view (not in a sorted table, where its place is not counted). */
      async function selectMarked(ds) {
        const src = table ? table.source || ds.id : ds.id;
        const marked = markedRow();
        if (!table || !marked || marked.datasetId !== src || table.sort) return;
        const rowid = marked.rowid;
        // A list narrows the model's own rows only, not a linked model's (B-199).
        const list = src === ds.id ? listWhere : null;
        const narrowed = (op) => ({ sql: (list ? '(' + list.sql + ') and ' : '') + 'rowid ' + op + ' ?', params: (list ? list.params || [] : []).concat([rowid]) });
        const shown = await services.datasets.count(src, { search: wanted(), nulls: wantsEmpty(), where: narrowed('=') }).catch(() => 0);
        if (!shown) return;
        const before = await services.datasets.count(src, { search: wanted(), nulls: wantsEmpty(), where: narrowed('<') }).catch(() => null);
        if (before === null || !table || !markedRow() || markedRow().rowid !== rowid) return;
        table.selectRow(before, true);
      }
      /**
       * A row chosen in the view: marked, and chosen in the floating table too. A linked model's element comes with its file's
       * dataset (B-199), and Fil follows to that file.
       * @param {number|null} rowid @param {string} [datasetId]
       */
      function markFromView(rowid, datasetId) {
        const ds = current();
        if (!ds) return;
        if (rowid === null || rowid === undefined) { markRow(null); return; }
        const src = datasetId || ds.id;
        const marked = markedRow();
        if (marked && marked.datasetId === src && marked.rowid === Number(rowid)) return;
        markRow({ datasetId: src, rowid: Number(rowid) });
        const want = src === ds.id ? null : src;
        if (want !== tableFile && (!want || filesOf(ds).some((f) => f.slot && f.id === want))) {
          tableFile = want;
          if (loose && table) { fillLoose(ds); return; }
        }
        if (loose && table) selectMarked(ds).catch((err) => D.log('bearbeta', err));
      }
      /**
       * A row chosen in the table: marked, and chosen in the view when the table floats over it.
       * @param {any} ds @param {number} index @param {string} src the dataset whose rows the table shows (a linked model's, B-199)
       */
      function markFromTable(ds, index, src) {
        const rowid = rowIds.get(index);
        if (rowid === undefined) return;
        const marked = markedRow();
        if (marked && marked.datasetId === src && marked.rowid === Number(rowid)) return;
        markRow({ datasetId: src, rowid: Number(rowid) });
        if (loose && kindView && kindView.mark) Promise.resolve(src === ds.id ? kindView.mark(Number(rowid)) : kindView.mark(Number(rowid), src)).catch((err) => D.log('bearbeta', err));
      }
      /**
       * The dataset's table: cells edited in place, a column's statistics, and the row marked. A linked model's rows chosen in Fil
       * (`source`, B-199) are only read.
       */
      function newTable(ds) {
        const el = /** @type {any} */ (h('dm-table'));
        const src = tableSource(ds);
        const linked = src !== ds.id;
        el.source = src;
        el.editable = !linked; el.picks = !linked; el.picked = statsOf && statsOf.column;
        if (linked) el.setAttribute('data-table-linked', '');
        el.deletable = !linked && (ds.kind || 'table') === 'table';
        el.addEventListener('dm-row-delete', (e) => deleteRow(ds, /** @type {any} */ (e).detail.index));
        el.addEventListener('dm-row-menu', (e) => { const d = /** @type {any} */ (e).detail; D.require('ui/menu').open({ x: d.x, y: d.y, label: t('bearbeta.row'), items: [...cellItems(ds, el, d), { id: 'row-delete', label: t('bearbeta.row.delete'), icon: 'trash-2', onSelect: () => deleteRow(ds, d.index) }] }); });
        el.addEventListener('dm-column', (e) => { const key = /** @type {any} */ (e).detail.column.key; if (key === CHANGE_KEY || linked) return; selectedColumn = key; showStats(ds, selectedColumn); shell.showInspector(true); }); // in a narrow window too the answer is seen (P-3183)
        // A schedule's rows are sorted under their headings (data/heading-rows), which is said once per sorting.
        el.addEventListener('dm-sort', (e) => { if (/** @type {any} */ (e).detail.sort && D.require('data/heading-rows').has(el.columns.map((c) => ({ name: c.key })))) shell.log(t('table.sort.headings'), 'info'); });
        el.addEventListener('dm-cell-commit', (e) => { if (!linked) commitCell(ds, /** @type {any} */ (e).detail, el); });
        el.addEventListener('dm-row', (e) => {
          const d = /** @type {any} */ (e).detail; rowGone();
          if (d.row && d.row.other) { if (loose && kindView && kindView.showOther) kindView.showOther(d.row.other); return; }
          markFromTable(ds, d.index, src);
          if (!loose && !linked) showRowPictures(ds, d.row).catch((err) => D.log('bearbeta', err));
        });
        return el;
      }

      /** The own view a dataset can switch to from the table (any table with geometry or coordinates gets the map). */
      async function viewFor(ds, cols) {
        if (kinds.ownView(ds)) return kinds.ownView(ds);
        return tier.shows('view:map') && leaflet.mappable(cols) && await leaflet.drawable(ds.id).catch(() => false) ? 'map' : null;
      }

      function updateUndo() {
        rowGone();
        const ds = current();
        if (!undoBtn || !ds) return;
        const can = recipes.canUndo(ds.id);
        undoBtn.disabled = !can;
        undoBtn.setAttribute('title', can ? t('bearbeta.undo.title', { label: recipes.undoLabel(ds.id) }) : `${t('common.undo')} – ${t('bearbeta.undo.none')}`);
        if (!redoBtn) return;
        const again = recipes.canRedo(ds.id);
        redoBtn.disabled = !again;
        redoBtn.setAttribute('title', again ? t('bearbeta.redo.title', { label: recipes.redoLabel(ds.id) }) : `${t('viewbar.redo')} – ${t('bearbeta.redo.none')}`);
      }

      /** Ends a count that nobody waits for any longer. */
      function stopHits() { if (hits && !hits.done) hits.stop(); hits = null; }

      async function refresh(ds) {
        if (!table || !ds) return;
        const later = () => { const d = current(); if (d) void refresh(d); };
        // A cell is written in: the rows stay until it is left.
        if (table.whenWritten(later)) return;
        stopHits();
        // The rows of the file chosen in Fil (B-199): a list narrows the model's own only.
        const src = table.source || ds.id;
        const where = src === ds.id ? listWhere || undefined : undefined;
        const all = src === ds.id ? ds.rowCount : (store.get().datasets.find((d) => d.id === src) || { rowCount: 0 }).rowCount;
        // A filter just written shows its hits as they are found; the same filter after an edit keeps the rows shown until the new
        // count is there, so that the table stays where it is.
        const target = table; const filter = JSON.stringify([search, where || null]);
        const rounds = (search || where) && all >= rowHits.tuning.from && target.filter !== filter;
        const asked = { search: wanted(), nulls: wantsEmpty(), where }; const listed = listWhere; const written = search;
        /** Another table, filter or list came while the counts were on their way. */
        const passed = () => target !== table || written !== search || listed !== listWhere;
        let cols; let total; let found = null;
        try {
          cols = await services.datasets.columns(src);
          if (!rounds) total = await services.datasets.count(src, asked);
          else {
            if (passed()) return;
            stopHits();
            total = 0;
            found = hits = rowHits.start(src, asked, () => tell(found));
          }
        } catch (err) {
          // The dataset can be removed (here or in another tab) while the table reloads; only report other errors.
          if (await services.datasets.get(src)) D.require('ui/overlays').failed(shell, err);
          return;
        }
        // The user can have left the mode, or written another filter, while the counts were on their way.
        if (!table || passed() || table.whenWritten(later)) return;
        rowIds = new Map();
        target.filter = found ? null : filter;
        const badge = (n) => { target.countBadge.textContent = (written || where) ? t('table.rows.shown', { shown: i18n.formatNumber(n), total: i18n.formatNumber(all || n) }) : t('common.rows', { n: i18n.formatNumber(n) }); };
        if (!found) badge(total);
        // What only the other version of a model has (compareChanges, P-282) stands after the rows, unless a list narrows them.
        const changes = store.get().compareChanges;
        const others = where ? [] : compareOthers.rowsOf(changes, src, cols, asked.search, asked.nulls);
        const ends = () => { target.setNote(others.length ? { text: t('compare.others.note', { n: i18n.formatNumber(others.length) }), label: t('compare.others.show'), stop: () => target.selectRow(target.rowCount - others.length, true) } : null); };
        if (!found) ends();
        /** A round of the count: the first hits are the table's rows, the later ones follow under them. */
        let drawn = 0; let told = 0;
        const tell = (f) => {
          if (hits !== f || table !== target) return;
          if (f.error) { D.require('ui/overlays').failed(shell, f.error); target.setNote(null); return; }
          // The rows need not follow every round; the first hits and the last count do.
          if (!f.done && drawn && performance.now() - told < 200) return;
          told = performance.now();
          const want = f.total + (f.done && !f.stopped ? others.length : 0);
          if (!drawn && (want || f.done)) { data.rowCount = want; show(); drawn = want; }
          // A sorted page is looked for among all rows, so it is read again only when every hit is counted.
          else if (want !== drawn && (f.done || !target.sort)) { target.growTo(want); drawn = want; }
          if (f.done && !f.stopped) { badge(f.total); ends(); target.filter = filter; return; }
          target.countBadge.textContent = t('table.rows.sofar', { shown: i18n.formatNumber(f.total) });
          const at = { read: i18n.formatNumber(f.read), total: i18n.formatNumber(all) };
          target.setNote(f.done ? { text: t('table.counting.stopped', at) } : { text: t('table.counting', at), stop: () => f.stop() });
        };
        // Jämför versioner's changes shown (ui/bearbeta/model-compare, store compareChanges): a first column names each element's.
        const idAt = changes && changes.datasetId === src ? cols.findIndex((c) => c.name === 'id') : -1;
        // What an AI has just changed in a table's rows (data/ai-marks) has the same column, and its rows and cells are marked.
        // What it asks to do is marked too, while the person decides: the rows it would take away still stand here.
        const byRow = idAt < 0 ? D.require('data/ai-marks').showing(src) : null; const asks = !!(byRow && byRow.proposed);
        const kindsNow = byRow && byRow.by === 'rows' ? (asks ? Object.assign({}, byRow.kinds, Object.fromEntries(byRow.removed.map((/** @type {any} */ x) => [x.id, 'removed']))) : byRow.kinds) : {};
        const rowMarks = Object.keys(kindsNow).length ? { kinds: kindsNow, cells: byRow.cells } : null;
        const change = (id) => { const kind = (rowMarks || changes).kinds[Number(id)]; return kind ? t('compare.kind.label.' + kind) : ''; }; // blank, not 'tom', for no change
        const colNames = D.require('data/column-names'); const home = src === ds.id ? ds : store.get().datasets.find((d) => d.id === src) || null;
        const marked = (/** @type {any[]} */ r) => Object.assign([change(r[0])].concat(r.slice(1)), { change: rowMarks.kinds[r[0]], changed: rowMarks.cells[r[0]] });
        const data = {
          columns: (idAt >= 0 || rowMarks ? [{ key: CHANGE_KEY, label: t('compare.column'), type: 'text', readonly: true, description: t(asks ? 'ailog.column.tip.asked' : rowMarks || changes.ai ? 'ailog.column.tip' : 'compare.column.tip'),
            tones: { [t('compare.kind.label.removed')]: 'error', [t('compare.kind.label.changed')]: 'warn', [t('compare.kind.label.added')]: 'ok' } }] : [])
            .concat(cols.map((c) => ({ key: c.name, label: colNames.labelOf(c, home), type: c.type, description: colNames.aboutOf(c, home), unit: c.unit }))),
          rowCount: total + others.length,
          rowProvider: async (start, wanted, sort) => {
            const own = !found ? total : found.done && !found.stopped ? found.total : Infinity;
            const count = Math.max(0, Math.min(wanted, own - start));
            const rest = others.slice(Math.max(0, start - own), Math.max(0, start + wanted - own));
            if (!count) return rest;
            const rows = found && !(sort && sort.key !== CHANGE_KEY) ? await found.page(start, count, true) : await services.datasets.query(src, { limit: count, offset: start, search: asked.search, nulls: asked.nulls, where, orderBy: sort && sort.key !== CHANGE_KEY ? sort.key : undefined, dir: sort ? sort.dir : undefined, withRowId: true });
            return rows.map((r, i) => { rowIds.set(start + i, r[0]); return idAt >= 0 ? [change(r[1 + idAt])].concat(r.slice(1)) : rowMarks ? marked(r) : r.slice(1); }).concat(rest);
          },
        };
        // After the first load, keep the scroll position and selection (saves happen 1.5 s after an edit).
        // A column made by a step comes into view (Åtgärder puts it last); a table whose columns all changed stays where it is.
        const had = new Set(target.loaded ? target.columns.map((c) => c.key) : []);
        const show = () => { if (target.loaded) { target.updateData(data); const made = data.columns.filter((c) => !had.has(c.key)); if (made.length && made.length < data.columns.length / 2) target.showColumn(made[0].key); for (const c of made) had.add(c.key); } else { target.setData(data); target.loaded = true; } };
        if (!found) show(); else await found.finished;
        // The figures of the column shown follow the filter (P-2371), after the rows, which are what is waited for.
        if (showTable && src === ds.id && table === target && statsOf && statsOf.filter !== filterNow()) void showStats(ds, statsOf.column, true);
      }

      /** A new, empty row at the end of the table (a recipe step, undone with Ångra), chosen and in view. */
      async function addRow(ds) {
        try {
          await recipes.apply(ds.id, 'add_row', { values: '{}' });
          shell.log(t('bearbeta.row.added'), 'ok');
          await refresh(current());
          // The row is the last one, unless a filter hides it.
          const n = search || listWhere ? 0 : await services.datasets.count(ds.id, {});
          if (table && n) table.selectRow(n - 1, true);
          // An empty row is seldom among those filtered: said, or it would be added again and again.
          if (search || listWhere) ui.toast.show(t('bearbeta.row.added.hidden'), { kind: 'info', timeout: 9000, action: { label: t('dash.filter.clear'), onClick: async () => { search = ''; activeList = null; listWhere = null; usingSelection = false; cellWords = ''; const d = current(); if (!d || d.id !== ds.id) return; await renderTable(d); const all = await services.datasets.count(ds.id, {}); if (table && all) table.selectRow(all - 1, true); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        updateUndo();
      }

      /** Ta bort raden can be pressed when a row is chosen. */
      function rowGone() {
        if (!rowGoneBtn) return;
        const can = !!table && table.selectedIndex >= 0 && table.selectedIndex < table.rowCount;
        rowGoneBtn.disabled = !can; rowGoneBtn.setAttribute('title', t(can ? 'bearbeta.row.delete.hint' : 'bearbeta.row.delete.none'));
      }
      /** The row pointed at goes (a recipe step), the one after it is chosen, and the message puts it back (P-2393). @param {any} ds @param {number} index */
      async function deleteRow(ds, index) {
        const rowid = rowIds.get(index); const at = table ? table.selectedIndex : -1;
        if (rowid === undefined || going) return;
        going = true;
        try {
          await recipes.apply(ds.id, 'delete_row', { rowid });
          const mine = goneLast = {}; const label = recipes.undoLabel(ds.id);
          shell.log(t('bearbeta.row.deleted'), 'ok');
          ui.toast.show(t('bearbeta.row.deleted'), { kind: 'ok', timeout: 9000, action: { label: t('common.undo'), onClick: async () => {
            // Only while it is the last thing done: Ångra must never take back something else.
            if (goneLast !== mine || recipes.undoLabel(ds.id) !== label) { ui.toast.show(t('bearbeta.row.undo.later'), { kind: 'info' }); return; }
            goneLast = null;
            try { await recipes.undo(ds.id); const now = current(); if (now && now.id === ds.id) await refresh(now); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
            updateUndo();
          } } });
          markRow(null);
          const now = current();
          if (now && now.id === ds.id) { await refresh(now); if (table && table.rowCount) table.selectRow(Math.min(Math.max(0, at), table.rowCount - 1), false); else if (table) table.selectedIndex = -1; }
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); } finally { going = false; }
        rowGone(); updateUndo();
      }

      /**
       * What a cell's menu offers over Ta bort raden (B3): the rows with its value or without it, on top of what the table is narrowed to
       * already, the value copied, and the action that writes another in the whole column. @param {any} ds @param {any} el the table @param {any} d the event's detail
       */
      function cellItems(ds, el, d) {
        const col = el.columns.find((/** @type {any} */ c) => c.key === d.key); const rowid = rowIds.get(d.index);
        if (!col || col.key === CHANGE_KEY || rowid === undefined) return [];
        const c = '"' + String(col.key).replace(/"/g, '""') + '"'; const short = d.text.length > 30 ? d.text.slice(0, 29).trimEnd() + '…' : d.text; const words = { value: short, column: col.label };
        const fail = (/** @type {any} */ err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' });
        const cell = async (/** @type {string} */ what) => { const r = await (await services.datasets.ensureOpen(ds.id)).engine.exec(`select ${what} from data where rowid = ?`, [Number(rowid)]); return r[0] ? r[0].values[0][0] : null; };
        const narrow = async (/** @type {boolean} */ out) => {
          try {
            const own = d.text ? { sql: `${c} is ?`, params: [await cell(c)] } : { sql: `(${c} is null or cast(${c} as text) = '')`, params: [] }; if (!slots || currentId !== ds.id) return;
            const sel = /** @type {any} */ (slots.right.querySelector('[data-table-list]')); const before = cellWords || (listWhere && sel ? (sel.options.find((/** @type {any} */ o) => o.value === sel.value) || { label: '' }).label : '');
            const said = t(out ? 'bearbeta.cell.isnot' : 'bearbeta.cell.is', { column: col.label, value: d.text ? `”${short}”` : t('table.cell.empty') });
            listWhere = { sql: `${listWhere ? `(${listWhere.sql}) and ` : ''}${out ? 'not ' : ''}(${own.sql})`, params: (listWhere ? listWhere.params || [] : []).concat(own.params) };
            cellWords = [before, said].filter(Boolean).join(', '); activeList = null; usingSelection = false; await renderTable(current());
            const n = await services.datasets.count(ds.id, { search: wanted(), nulls: wantsEmpty(), where: listWhere });
            ui.toast.show(t('bearbeta.cell.shown', { n: i18n.formatNumber(n), what: cellWords }), { kind: 'ok', timeout: 9000, action: { label: t('bearbeta.list.none'), onClick: () => { const now = current(); if (!now || now.id !== ds.id) return; cellWords = ''; activeList = null; usingSelection = false; listWhere = null; if (loose) refresh(now); else drawTable(now); } } });
          } catch (err) { fail(err); }
        };
        const replaceIt = async () => { try { const from = await cell(`cast(${c} as text)`); dialogs.run(dialogCtx(current(), await services.datasets.columns(ds.id)), 'replace_value', { column: col.key, from }); } catch (err) { fail(err); } };
        // A loosened table has no list beside it to come back by, so it is not narrowed from here.
        const narrows = !loose;
        return [
          narrows ? { id: 'cell-only', label: t(d.text ? 'bearbeta.cell.only' : 'bearbeta.cell.only.empty', words), icon: 'filter', onSelect: () => narrow(false) } : null,
          narrows ? { id: 'cell-hide', label: t(d.text ? 'bearbeta.cell.hide' : 'bearbeta.cell.hide.empty', words), icon: 'eye-off', onSelect: () => narrow(true) } : null,
          d.text ? { id: 'cell-copy', label: t('common.copy'), icon: 'copy', onSelect: () => { D.require('platform/files').copyText(d.text).then(() => ui.toast.show(t('common.copied'), { kind: 'ok' }), fail); } } : null,
          d.text && col.type !== 'boolean' ? { id: 'cell-replace', label: t('bearbeta.cell.replace', words), icon: 'pencil', onSelect: () => replaceIt() } : null,
          narrows || d.text ? { separator: true, label: '' } : null,
        ].filter(Boolean);
      }

      /** @param {any} ds @param {any} detail @param {any} from the table written in: another can stand there when the value is kept */
      async function commitCell(ds, detail, from) {
        const rowid = rowIds.get(detail.rowIndex);
        if (rowid === undefined) return;
        try {
          const result = await recipes.apply(ds.id, 'edit_cell', { rowid, column: detail.column.key, value: detail.value });
          if (table === from) table.setCell(detail.rowIndex, detail.colIndex, result.value);
          // The figures shown are of the values as they are now (P-2381); a value may also bring its row in or out of the filter.
          if (table === from && statsOf && showTable) void showStats(ds, statsOf.column, true);
          shell.log(t('bearbeta.cell.saved', { column: detail.column.key }), 'ok');
        } catch (err) {
          ui.toast.show(String((err && err.message) || err), { kind: 'error' });
          if (table === from) table.setCell(detail.rowIndex, detail.colIndex, detail.original);
        }
        updateUndo();
      }

      /** A row that names pictures shows them; other rows leave the inspector as it is. */
      async function showRowPictures(ds, row) {
        if (!row) return;
        const cols = await services.datasets.columns(ds.id);
        const value = (name) => row[cols.findIndex((c) => c.name === name)];
        const open = (albumId, name) => store.set({ selectedId: albumId, openImage: { datasetId: albumId, name } });
        const pictures = await D.require('ui/kinds/row-pictures').create(ds.id, value, open);
        if (pictures && slots) tell(null);
        if (pictures && slots) inspect([{ id: 'pictures', title: t('bearbeta.tab.images'), content: pictures }], [ds.id, row]);
      }
      function renderInspector(ds) {
        tell(null);
        inspect([{ id: 'hint', title: t('bearbeta.column'), content: paneSections.hint(t('table.select.column')) }]);
      }

      /** The figures of a column, over the rows the filter and the list leave; `again`: those shown stay until the new are counted. */
      async function showStats(ds, columnName, again = false) {
        const mine = tell({ column: columnName, filter: filterNow() }); const narrowed = !!(search || listWhere);
        const chosen = [ds.id, columnName];
        if (!again) inspect([{ id: 'hint', title: t('bearbeta.column'), content: paneSections.hint(t('common.loading')) }], chosen);
        try {
          const cols = await services.datasets.columns(ds.id);
          const column = cols.find((c) => c.name === columnName);
          if (!column) { renderInspector(ds); return; }
          const s = await services.datasets.columnStats(ds.id, columnName, { search: wanted(), nulls: wantsEmpty(), where: listWhere || undefined });
          const notes = (await D.require('data/comments').list(ds.id)).filter((c) => c.column === columnName);
          const fmt = (v) => (v === null || v === undefined ? '–' : (typeof v === 'number' ? i18n.formatNumber(v, { maximumFractionDigits: 4 }) : String(v)));
          // Codes are shown with their value label, as in "1 = Man".
          const labelOf = new Map(column.valueLabels && column.valueLabels.values === 'codes' ? column.valueLabels.labels.map(([code, label]) => [String(code), label]) : []);
          const codeLabel = (v) => (labelOf.has(String(v)) ? `${v} = ${labelOf.get(String(v))}` : typeof v === 'number' ? D.require('ui/table').formatCell(v, s.column.type, { key: s.column.name }) : String(v));
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('common.type'), value: t('type.' + s.column.type) },
            D.require('data/column-names').aboutOf(column, ds) ? { label: t('column.description'), value: D.require('data/column-names').aboutOf(column, ds) } : null,
            column.unit ? { label: t('column.unit'), value: column.unit } : null,
            column.valueLabels ? { label: t('column.valuelabels'), value: services.datasets.valueLabelsText(column.valueLabels) } : null,
            { label: t('table.stats.count'), value: i18n.formatNumber(s.total) },
            { label: t('table.stats.nulls'), value: i18n.formatNumber(s.nulls) },
            { label: t('table.stats.distinct'), value: i18n.formatNumber(s.distinct) },
            { label: t('table.stats.min'), value: fmt(s.min) },
            { label: t('table.stats.max'), value: fmt(s.max) },
            s.mean !== null && s.mean !== undefined ? { label: t('table.stats.mean'), value: fmt(s.mean) } : null,
            s.sum !== null && s.sum !== undefined ? { label: t('table.stats.sum'), value: fmt(s.sum) } : null,
          ].filter(Boolean);
          const actions = QUICK.filter((a) => (!a.textOnly || column.type === 'text') && (!a.labelled || column.valueLabels)).map((a) => h('button', { type: 'button', class: 'dm-list-item', onclick: () => dialogs.run(dialogCtx(ds, cols), a.op, presetFor(a.op, column)) }, ui.icon(a.icon, 14), h('span', { class: 'dm-list-main', text: t('op.' + a.op) })));
          // Another column, filter or row was chosen meanwhile.
          if (!slots || statsOf !== mine) return;
          const which = narrowed ? h('p', { class: 'dm-help dm-small', 'data-column-rows': '', text: t('table.stats.filtered', { n: i18n.formatNumber(s.total), total: i18n.formatNumber(ds.rowCount || s.total) }) }) : null;
          inspect([
            { id: 'column', title: D.require('data/column-names').labelOf(column, ds), content: which ? [which, kv] : kv },
            { id: 'quick', title: t('bearbeta.quick'), content: [narrowed ? h('p', { class: 'dm-help dm-small', role: 'note', 'data-actions-whole': '', text: t('bearbeta.actions.whole', { n: i18n.formatNumber(ds.rowCount || s.total) }) }) : null, h('div', { class: 'dm-list' }, actions)].filter(Boolean) },
            { id: 'top', title: t('table.stats.top'), content: h('ul', { class: 'dm-top-values' }, s.top.map(([v, n]) => h('li', null, h('span', { class: 'dm-truncate', text: codeLabel(v) }), h('span', { class: 'dm-muted dm-num', text: i18n.formatNumber(n) })))) },
            { id: 'comments', title: t('comments.title'), count: notes.length || null, content: [
              notes.length ? h('ul', { class: 'dm-list' }, notes.map((c) => h('li', { class: 'dm-list-item dm-list-item-static' }, ui.icon(c.resolved ? 'check' : 'message-square', 14),
                h('span', { class: 'dm-list-main' + (c.resolved ? ' dm-muted' : '') }, h('span', { class: 'dm-small', text: `${c.author || t('comments.anonymous')} · ${i18n.formatDateTime(c.ts)}` }), h('span', { text: c.text }))))) : paneSections.hint(t('comments.column.none')),
              h('div', null, ui.button({ title: t('tip.comment.column'), label: t('comments.add.column'), icon: 'message-square', onClick: () => commentDialog(ds, column) }))] },
          ], chosen);
        } catch (err) { if (slots && statsOf === mine) inspect([{ id: 'error', title: t('bearbeta.column'), content: h('p', { class: 'dm-error dm-small', text: String((err && err.message) || err) }) }], chosen); }
      }

      /** A comment on a column, from the inspector; it is also listed under Hantera > Comments. */
      async function commentDialog(ds, column) {
        const comments = D.require('data/comments');
        const author = await comments.author();
        const text = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '4', label: t('comments.new') }));
        const name = /** @type {any} */ (h('dm-input', { label: t('comments.author'), help: t('comments.author.help') }));
        name.value = author;
        const ok = await ui.dialog.open({ title: t('comments.add.title', { column: D.require('data/column-names').labelOf(column, ds) }), body: h('div', { class: 'dm-stack' }, text, name), actions: [{ label: t('common.cancel'), value: false }, { label: t('comments.add'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return;
        try {
          if (name.value.trim() !== author) await comments.setAuthor(name.value);
          await comments.add(ds.id, { text: text.value, column: column.name });
          shell.log(t('comments.added'), 'ok');
          showStats(ds, column.name);
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      function presetFor(opId, column) {
        if (['trim', 'replace_text', 'change_case', 'fix_encoding', 'drop_columns'].includes(opId)) return { columns: [column.name] };
        if (opId === 'set_label') return { column: column.name, label: column.label || column.name, description: column.description || '', unit: column.unit || '' };
        if (opId === 'apply_value_labels') return { column: column.name, direction: column.valueLabels && column.valueLabels.values === 'labels' ? 'codes' : 'labels' };
        return { column: column.name };
      }

      return { id: mode.id, activate, deactivate, /** The name of what is half drawn in the view, or ''. */ begun: () => (kindView && kindView.begun ? kindView.begun() : ''), /** The tabs known of the view shown, for the tests. */ tabs: () => tabsShown && tabsShown.el };
    }
    return { create };
  });
})();
