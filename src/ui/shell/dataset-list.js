// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The dataset list shown in the object panel of most modes: a tree (ui/tree) whose top node is the place where the workspace lies
 * (Webbläsaren, on this computer, or the portable folder it is saved to as it changes; F131 b), with two children: Arbetsyta, the
 * folders (each dataset's `folder` path, and the empty folders made with Ny mapp) with the datasets inside, and Papperskorg, what
 * Ta bort moved there (each folder removed whole with what it held, and each dataset removed on its own). A filter box and a sort
 * order when there are several datasets, and,
 * where the mode asks for it, check boxes for datasets and whole folders, the tools right above the tree (Ny mapp, Byt namn,
 * Klipp ut, Kopiera, Klistra in, Flytta, Ta bort: icons with tips, and those that do not fit under Fler alternativ) with their
 * keys and the same in the snabbmeny, and drag and drop into, out of and between folders. Selecting an item updates
 * `store.selectedId`, which every mode reacts to. The shell gives every mode the same tree with check boxes (`withDefaults`,
 * ui/batch-actions); the tools, their keys, the snabbmeny and dragging come with `actions` and `onMove`, which only Hantera gives.
 *
 *   datasetList.render(container, {datasets, selectedId, onSelect, extra?, emptyHint?,
 *                                  multi?, selectedIds?, onToggle?(ids), onMove?(ids, folder), tools?,
 *                                  actions?, itemTrailing?(d), trash?, workspaceId?})
 *
 * `actions` does the work and resolves when it is done: remove(units) (to the trash), paste(clip, target) (the ids pasted),
 * rename(unit, name), and for the trash restore(tunit), purge(tunit) (for good, asks first) and empty() (asks first). Units are
 * {ids, folders}: the folders chosen whole and the datasets chosen one by one outside them; a clip is units with a mode, 'copy'
 * or 'cut'; a unit in the trash is {ids, roots: [{batch, path}]}. `itemTrailing(d)` is a control after a dataset's row
 * (Bearbeta's map: Visa i kartan), or null. `trash` are the datasets in the trash (the shell's store), and with `workspaceId`
 * (Hantera) the place and Arbetsyta open the workspace's page through onSelect(workspaceId).
 * Keys on the tree: Delete, Ctrl+C, Ctrl+X, Ctrl+V, F2, and those of ui/tree (the arrows, Home, End, Enter, Space, a letter).
 * In the trash Delete removes for good.
 * Between the places (F169 c): a dataset or a folder is dragged, or cut or copied and pasted, onto a storage place (a folder on the
 * computer) and from it into the browser's folders, and Flytta lists the places too; a pinned server's document is dragged or copied
 * into either, which fetches it there; datasets dropped on a server go up through the review (ui/datasets/server-send).
 * A dataset chosen in the tree sends `dm-choose` (the shell closes the panel when it is a sheet).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/dataset-list', ['ui/base', 'ui/icons', 'ui/basic', 'ui/tree', 'ui/menu', 'platform/storage/idb', 'platform/storage/folder', 'data/kinds', 'data/datasets', 'data/workspace', 'platform/storage/places', 'ui/overlays', 'ui/datasets/server-place', 'ui/datasets/place-send'], (base, icons, basic, treeMod, menuMod, idb, folderStore, kinds, datasets, workspace, places, overlays, serverPlace, placeSend) => {
    const { h, t, i18n, replace } = base;
    /** The mark of a kind; the kinds themselves are described in data/kinds. */
    function kindIcon(ds) { return kinds.lookOf(ds).icon; }
    /** One line about a dataset's size, in its own units. */
    const kindSummary = (ds) => kinds.summary(ds);
    const COLLAPSED_SETTING = 'ui.folders.collapsed';
    const EMPTY_SETTING = 'ui.folders.empty';
    const TRASH_SETTING = 'ui.folders.trash';
    const NODES_SETTING = 'ui.tree.nodes';
    /** The nodes above the folders: the place, its workspace and its trash. Arbetsyta's id gives '' (the top level) as a folder's does. */
    const PLACE = 'p:local';
    const WORKSPACE_NODE = 'w:';
    const TRASH_NODE = 't:';
    /** How they start: the place and the workspace open, the trash closed. Folders in the trash start closed too. */
    const NODE_DEFAULT = { [PLACE]: true, [WORKSPACE_NODE]: true, [TRASH_NODE]: false };
    const SORTS = ['updated', 'name', 'rows'];
    /** The workspace's rows by folder, or by tag (P-327): the same choice in every mode, kept between sessions. */
    const GROUP_SETTING = 'ui.tree.group';
    let byTag = false;
    idb.getSetting(GROUP_SETTING, '').then((v) => { byTag = v === 'tags'; }).catch(() => {});
    function setByTag(on) { byTag = !!on; idb.setSetting(GROUP_SETTING, byTag ? 'tags' : 'folders').catch(() => {}); }
    /** A tag's row; the row of those without tags has none. */
    const TAG = 'g:';
    /**
     * A dataset with several tags has a row under each: the later ones carry the tag's number after its id, and are the dataset's
     * own row to everything but the tree. @template T @param {T} n @returns {T}
     */
    const own = (n) => { const id = n && /** @type {any} */ (n).id; return typeof id === 'string' && id.startsWith('d:') && id.includes('#') ? Object.assign({}, n, { id: id.slice(0, id.indexOf('#')) }) : n; };
    /**
     * Storage places beyond the browser (F169 c): each a node beside Webbläsaren with its own Arbetsyta ('pw:' and the place's id) and
     * Papperskorg ('pt:'). Whether a folder picked in Chromium may be used now is asked of the browser without a question and kept
     * here; a bridge's folder is never asked at drawing (that would reach the bridge).
     */
    const placeState = new Map();
    const placeAsking = new Set();
    places.load().catch(() => {});
    /** Folders the user has collapsed; shared by all modes and kept between sessions. */
    const collapsed = new Set();
    /** Folders made with Ny mapp that hold no dataset yet; a folder exists otherwise only through its datasets' paths. */
    const empty = new Set();
    const foldKeeper = idb.listKeeper(COLLAPSED_SETTING); const emptyKeeper = idb.listKeeper(EMPTY_SETTING); const trashKeeper = idb.listKeeper(TRASH_SETTING, (r) => (r ? r.batch + '\n' + r.root : ''));
    idb.getSetting(COLLAPSED_SETTING, []).then((v) => { if (Array.isArray(v)) { foldKeeper.seen(v); for (const p of v) collapsed.add(String(p)); } }).catch(() => {});
    idb.getSetting(EMPTY_SETTING, []).then((v) => { if (Array.isArray(v)) { emptyKeeper.seen(v); for (const p of v) { const n = datasets.normalizeFolder(p); if (n) empty.add(n); } } }).catch(() => {});
    const persistCollapsed = () => { foldKeeper.save(collapsed).catch(() => {}); };
    const persistEmpty = () => { emptyKeeper.save(empty).catch(() => {}); };
    /** Empty folders that went to the trash with a folder removed whole: {batch, root, at, paths}, kept like the empty folders. */
    let trashedFolders = [];
    idb.getSetting(TRASH_SETTING, []).then((v) => {
      if (Array.isArray(v)) trashKeeper.seen(v);
      if (Array.isArray(v)) trashedFolders = v.filter((r) => r && typeof r.batch === 'string' && typeof r.root === 'string' && Array.isArray(r.paths)).map((r) => ({ batch: r.batch, root: r.root, at: String(r.at || ''), paths: r.paths.map(String) }));
    }).catch(() => {});
    const persistTrash = () => { trashKeeper.save(trashedFolders).catch(() => {}); };
    /** The folds of the place, Arbetsyta and Papperskorg (kept between sessions) and of the folders in the trash (this session). */
    const nodeOpen = new Map();
    idb.getSetting(NODES_SETTING, {}).then((v) => { if (v && typeof v === 'object') for (const k of Object.keys(NODE_DEFAULT)) if (typeof v[k] === 'boolean') nodeOpen.set(k, v[k]); }).catch(() => {});
    const persistNodes = () => { const o = {}; for (const k of Object.keys(NODE_DEFAULT)) if (nodeOpen.has(k)) o[k] = nodeOpen.get(k); idb.setSetting(NODES_SETTING, o).catch(() => {}); };
    /** The folds as ui/tree reads and sets them: a folder row's id is 'f:' and its path. */
    const expansion = {
      isOpen: (id) => {
        if (id.startsWith('f:')) return !collapsed.has(id.slice(2));
        if (nodeOpen.has(id)) return nodeOpen.get(id);
        // A dataset's versions ('d:') start folded, and so does a pinned server ('s:'): it is read from the server only when it is unfolded, never at start.
        return id in NODE_DEFAULT ? NODE_DEFAULT[id] : !id.startsWith('r:') && !id.startsWith('pt:') && !id.startsWith('s:') && !id.startsWith('d:');
      },
      setOpen: (id, open) => {
        if (id.startsWith('f:')) { if (open) collapsed.delete(id.slice(2)); else collapsed.add(id.slice(2)); persistCollapsed(); return; }
        nodeOpen.set(id, !!open);
        if (id in NODE_DEFAULT) persistNodes();
      },
    };

    /** Where the workspace lies: the browser on this computer, or the portable folder it is saved to as it changes (data/workspace). */
    let place = { kind: 'browser', name: '' };
    /** The panels drawn, so that a new place draws them again. */
    const drawnStates = new Set();
    function refreshPlace() {
      const on = !!workspace.folderStatus().enabled;
      (on ? folderStore.current().catch(() => null) : Promise.resolve(null)).then((handle) => {
        const next = handle && handle.name ? { kind: 'folder', name: String(handle.name) } : { kind: 'browser', name: '' };
        if (next.kind === place.kind && next.name === place.name) return;
        place = next;
        for (const s of Array.from(drawnStates)) { if (s.root.isConnected && s.options) draw(s.root, s); else drawnStates.delete(s); }
      });
    }
    workspace.onFolder(() => refreshPlace());
    /** The empty folders that are checked (a folder with datasets is checked through them). Shared by all modes, like the selection. */
    const markedFolders = new Set();
    /** What Klipp ut or Kopiera took, for Klistra in: {mode, ids, folders}, or null. Shared by all modes. */
    let clipboard = null;
    /** Filter, sort, the selection, the move picker, Välj, the tree and the options per panel (the container). */
    const panelState = new WeakMap();

    const within = (path, folder) => path === folder || path.startsWith(folder + '/');
    const parentOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
    const leafOf = (path) => path.slice(path.lastIndexOf('/') + 1);
    const joinPath = (a, b) => (a ? a + '/' + b : b);

    /** Move every path at or below `from` to `to` in a set of paths. */
    function renameIn(set, from, to) {
      for (const p of Array.from(set)) if (within(p, from)) { set.delete(p); set.add(to + p.slice(from.length)); }
    }
    /**
     * The empty folders (Ny mapp), kept in the browser like the collapsed ones. The tree actions keep them in step when folders
     * are deleted, moved, renamed or copied.
     */
    const folders = {
      /** @returns {string[]} */
      list: () => Array.from(empty).sort((a, b) => a.localeCompare(b, i18n.locale())),
      /** @param {string} path @returns {string} the normalised path ('' when there is none) */
      add(path) { const p = datasets.normalizeFolder(path); if (p) { empty.add(p); persistEmpty(); } return p; },
      /** A folder and everything below it is gone. @param {string} path */
      removeUnder(path) {
        for (const set of [empty, markedFolders, collapsed]) for (const p of Array.from(set)) if (within(p, path)) set.delete(p);
        persistEmpty(); persistCollapsed();
      },
      /** A folder moved or renamed: what was below it follows. @param {string} from @param {string} to */
      move(from, to) { renameIn(empty, from, to); renameIn(markedFolders, from, to); renameIn(collapsed, from, to); persistEmpty(); persistCollapsed(); },
      /** The empty folders as they were, after a move undone: those only in `now` go and those only in `before` come back. */
      swap(now, before) { for (const p of now) if (!before.includes(p)) empty.delete(p); for (const p of before) if (!now.includes(p)) empty.add(p); persistEmpty(); },
      /** A folder copied: its empty folders are copied too. @param {string} from @param {string} to */
      copy(from, to) { for (const p of Array.from(empty)) if (within(p, from)) empty.add(to + p.slice(from.length)); persistEmpty(); },
      /**
       * A folder removed whole: the empty folders at and below it go into the trash with it.
       * @param {string} root @param {string} batch the removal (Ångra) @param {string} at when
       */
      trash(root, batch, at) {
        const paths = Array.from(empty).filter((p) => within(p, root));
        for (const p of paths) empty.delete(p);
        for (const p of Array.from(markedFolders)) if (within(p, root)) markedFolders.delete(p);
        if (paths.length) trashedFolders.push({ batch, root, at, paths });
        persistEmpty(); persistTrash();
      },
      /** The empty folders in the trash. @returns {Array<{batch: string, root: string, at: string, paths: string[]}>} */
      trashed: () => trashedFolders.map((r) => ({ batch: r.batch, root: r.root, at: r.at, paths: r.paths.slice() })),
      /**
       * Take empty folders out of the trash: those of a removal (null: every one) at or below a path (null: all of them), back
       * in their place with `back`, else gone for good.
       * @param {string|null} batch @param {string|null} path @param {boolean} back
       */
      untrash(batch, path, back) {
        for (const r of trashedFolders) {
          if (batch !== null && r.batch !== batch) continue;
          const take = r.paths.filter((p) => path === null || within(p, path));
          if (back) for (const p of take) empty.add(p);
          r.paths = r.paths.filter((p) => !take.includes(p));
        }
        trashedFolders = trashedFolders.filter((r) => r.paths.length);
        persistEmpty(); persistTrash();
      },
    };

    function sortDatasets(list, sort) {
      const copy = list.slice();
      if (sort === 'name') copy.sort((a, b) => a.name.localeCompare(b.name, i18n.locale()));
      else if (sort === 'rows') copy.sort((a, b) => (b.rowCount || 0) - (a.rowCount || 0));
      else copy.sort((a, b) => datasets.changedAt(b).localeCompare(datasets.changedAt(a)));
      return copy;
    }

    /**
     * Group datasets by folder path into a tree of {path, name, folders: Map, datasets, count, marker}. `extra` are empty folders
     * (marker: true); count is the number of datasets in a folder and below it.
     * @param {any[]} list @param {string[]} [extra]
     */
    function buildTree(list, extra) {
      const node = (path, name) => ({ path, name, folders: new Map(), datasets: [], count: 0, marker: false });
      const root = node('', '');
      const step = (at, seg) => {
        if (!at.folders.has(seg)) at.folders.set(seg, node(at.path ? at.path + '/' + seg : seg, seg));
        return at.folders.get(seg);
      };
      for (const p of extra || []) { let at = root; for (const seg of String(p).split('/').filter(Boolean)) at = step(at, seg); if (at !== root) at.marker = true; }
      for (const ds of list) {
        let at = root;
        at.count++;
        for (const seg of String(ds.folder || '').split('/').filter(Boolean)) { at = step(at, seg); at.count++; }
        at.datasets.push(ds);
      }
      return root;
    }
    /** The folder node at a path, or null. */
    function findNode(root, path) {
      let at = root;
      for (const seg of String(path || '').split('/').filter(Boolean)) { at = at.folders.get(seg); if (!at) return null; }
      return at;
    }
    /** Every folder path in a tree, depth first. */
    function folderPathsOf(root) {
      const out = [];
      (function walk(n) { for (const f of n.folders.values()) { out.push(f.path); walk(f); } })(root);
      return out;
    }
    /** What a folder holds all the way down: the ids of its datasets and the empty folders among it and its subfolders. */
    function contents(node) {
      const ids = []; const marks = [];
      (function walk(n) { if (n.marker) marks.push(n.path); for (const d of n.datasets) ids.push(d.id); for (const f of n.folders.values()) walk(f); })(node);
      return { ids, marks };
    }
    /**
     * Whether all, some or none of what a folder holds is selected.
     * @param {any} node @param {Set<string>} ids @param {Set<string>} marks @returns {'all'|'some'|'none'}
     */
    function folderState(node, ids, marks) {
      const c = contents(node);
      const total = c.ids.length + c.marks.length;
      const n = c.ids.filter((id) => ids.has(id)).length + c.marks.filter((p) => marks.has(p)).length;
      return !total || !n ? 'none' : n === total ? 'all' : 'some';
    }
    /**
     * The selection as units: the outermost folders selected whole, and the datasets selected one by one outside them.
     * @param {any} root @param {Set<string>} ids @param {Set<string>} marks @returns {{ids: string[], folders: string[]}}
     */
    function unitsOf(root, ids, marks) {
      const out = { ids: [], folders: [] };
      (function walk(n) {
        for (const f of n.folders.values()) { if (folderState(f, ids, marks) === 'all') out.folders.push(f.path); else walk(f); }
        for (const d of n.datasets) if (ids.has(d.id)) out.ids.push(d.id);
      })(root);
      return out;
    }
    /**
     * Where Klistra in and Ny mapp put things: the one folder chosen whole, the folder of the datasets chosen when they share
     * one, the current dataset's folder when nothing is checked, else the root. A folder on the clipboard is pasted beside
     * itself, not into itself.
     * @param {{ids: string[], folders: string[]}} units @param {Map<string, any>} byId @param {any} current @param {any} [clip]
     */
    function targetOf(units, byId, current, clip) {
      let target = '';
      if (units.folders.length === 1 && !units.ids.length) target = units.folders[0];
      else if (!units.folders.length && units.ids.length) {
        const where = new Set(units.ids.map((id) => (byId.get(id) ? byId.get(id).folder || '' : '')));
        if (where.size === 1) target = Array.from(where)[0];
      } else if (!units.folders.length && !units.ids.length && current) target = current.folder || '';
      if (clip && clip.folders.includes(target)) target = parentOf(target);
      return target;
    }
    /** `server` are documents of a pinned server, on the clipboard only (Kopiera on such a row). */
    const count = (u) => u.ids.length + u.folders.length + (u.server ? u.server.length : 0);
    /** The storage place a row stands for ('p:' and 'pw:' with the place's id), or ''; the browser's own node is none. */
    const placeIdOf = (id) => { const s = String(id || ''); return s === PLACE ? '' : s.startsWith('pw:') ? s.slice(3) : s.startsWith('p:') ? s.slice(2) : ''; };
    /** The folder of the browser's workspace a row stands for: '' at the top (no row, Webbläsaren, Arbetsyta), null when it is none. */
    const localPathOf = (id) => (!id || id === PLACE || id === WORKSPACE_NODE ? '' : id.startsWith('f:') ? id.slice(2) : null);

    /** Ids and folders carried by a drag from the tree (ui/tree's payload), or null. */
    /** A container's row of a pinned server being dragged (ui/datasets/server-place). */
    const serverRow = (payload) => !!(payload && payload.dataspatium === 'server-container' && typeof payload.id === 'string' && serverPlace.owns(payload.id));
    function carried(payload) {
      return payload && payload.dataspatium === 'datasets' && Array.isArray(payload.ids) ? { ids: payload.ids, folders: Array.isArray(payload.folders) ? payload.folders : [] } : null;
    }

    /** Where the focus is in a panel, so that it can come back after the panel is drawn again. */
    function focusOf(container, state) {
      const a = /** @type {HTMLElement|null} */ (document.activeElement);
      if (!a || !container.contains(a)) return null;
      if (a.closest('.dm-list-filter')) return { filter: true };
      if (a.closest('.dm-list-sort')) return { sort: true };
      const tool = a.closest('[data-tool]');
      if (tool) return { tool: tool.getAttribute('data-tool') };
      const row = a.closest('[data-key]');
      if (!row && a !== container) return { other: true };
      if (!row || !state.view) return null;
      const part = a.closest('[data-part]');
      const key = row.getAttribute('data-key');
      return { key, part: part ? part.getAttribute('data-part') : 'main', index: state.view.rows().findIndex((r) => r.id === key) };
    }
    function focusEl(el) {
      if (!el) return false;
      const control = /** @type {any} */ (el).control || el;
      if (control.disabled) return false;
      control.focus();
      // Hidden, as a tool that lies under Fler alternativ: not there to have it.
      if (!control.contains(document.activeElement)) return false;
      if (control.setSelectionRange && typeof control.value === 'string') control.setSelectionRange(control.value.length, control.value.length);
      return true;
    }
    function restoreFocus(container, state, f) {
      if (!f) return;
      if (f.other) {
        // Another control of the panel (Avmarkera alla, a row below the tree) has it again where it is drawn anew; one that went leaves it to the chosen row.
        const a = document.activeElement;
        if (a && a !== document.body) return;
        const id = state.options.selectedId;
        if (id && state.view.focus('d:' + id)) return;
      }
      if (f.filter) { focusEl(container.querySelector('.dm-list-filter')); return; }
      if (f.sort && focusEl(container.querySelector('.dm-list-sort button'))) return;
      if (f.tool) {
        const el = container.querySelector(`[data-tool="${CSS.escape(f.tool)}"]`);
        if (el && focusEl(el.tagName === 'DM-BUTTON' ? el.querySelector('button') : el)) return;
      }
      if (f.key && state.view.focus(f.key, f.part)) return;
      // The row is gone (deleted, moved): the one now in its place, else the first.
      state.view.focusIndex(f.index === undefined || f.index < 0 ? 0 : f.index);
    }
    /** Put a panel's parts in order around the tree without taking the tree out (it keeps its focus and scroll). */
    function placeAround(container, items, keep) {
      for (const c of Array.from(container.childNodes)) if (c !== keep) c.remove();
      if (keep.parentNode !== container) container.appendChild(keep);
      const at = items.indexOf(keep);
      for (let i = 0; i < items.length; i++) if (i < at) container.insertBefore(items[i], keep); else if (i > at) container.appendChild(items[i]);
    }

    /**
     * @param {HTMLElement} container
     * @param {{datasets: any[], selectedId: string|null, onSelect: (id: string) => void, extra?: Array<{id: string, label: string, icon: string, sub?: string, more?: boolean}>, more?: string, emptyHint?: string,
     *   multi?: boolean, selectedIds?: string[], onToggle?: (ids: string[]) => void, onMove?: (ids: string[], folder: string) => void, tools?: Node[]|((ids: string[], o: {clear: () => void}) => Array<Node|null>), onVersion?: (id: string, n: number) => void,
     *   actions?: {remove: (units: any) => Promise<any>, paste: (clip: any, target: string) => Promise<string[]>, rename: (unit: any, name: string) => Promise<any>},
     *   itemTrailing?: (d: any) => (Node|null), host?: HTMLElement}} options `host`: where the list is drawn when the panel has
     *   sections (ui/pane-sections); its state (the filter, the order, Välj) stays the container's, the same in every mode
     */
    function render(container, options) {
      let state = panelState.get(container);
      if (!state) {
        // The tree draws itself again in its own element (a box that does not take part in the layout), so that what a mode
        // adds to the panel below it (Visualisera's charts, Analysera's notebooks) stays when only the tree changes.
        state = { filter: '', sort: 'updated', renders: 0, editing: null, moving: null, busy: false, focus: null, selecting: false, overflow: null, view: null, root: h('div', { class: 'dm-tree-panel' }) };
        panelState.set(container, state);
      }
      if (!state.view) state.view = treeMod.create({ label: t('datasets.tree.label'), expansion });
      state.options = options;
      state.selected = new Set(options.selectedIds || []);
      state.renders++;
      if (!state.focus) state.focus = focusOf(state.root, state);
      const target = options.host || container;
      if (state.root.parentNode !== target || target.childNodes.length !== 1) replace(target, state.root);
      drawnStates.add(state);
      draw(state.root, state);
      refreshPlace();
    }

    function draw(container, state) {
      const options = state.options;
      const multi = !!options.multi;
      const actions = options.actions || null;
      const selected = state.selected;
      const view = state.view;
      const redraw = () => draw(container, state);
      // The browser's workspace and trash hold what lives in the browser; a place's datasets are under its own node.
      const everything = options.datasets;
      const all = everything.filter((d) => !d.place);
      const trash = (options.trash || []).filter((d) => !d.place);
      const placeTrash = (options.trash || []).filter((d) => d.place);
      const byId = new Map(everything.map((d) => [d.id, d]));
      const marks = folders.list();
      const full = buildTree(all, marks);
      const knownFolders = new Set(folderPathsOf(full));
      for (const p of Array.from(markedFolders)) if (!knownFolders.has(p)) markedFolders.delete(p);
      const focus = state.focus || focusOf(container, state);
      state.focus = null;
      if (state.editing && state.editing.kind === 'rename' && !(state.editing.key.startsWith('f:') ? knownFolders.has(state.editing.key.slice(2)) : byId.has(state.editing.key.slice(2)))) state.editing = null;

      // ---- the selection, and what the tools act on ----
      // A place's datasets lie outside the browser's folders, so those checked are units of their own.
      const placedOf = (ids) => ids.filter((id) => byId.has(id) && byId.get(id).place);
      const units = () => { if (!multi) return { ids: [], folders: [] }; const u = unitsOf(full, selected, markedFolders); u.ids = u.ids.concat(placedOf(Array.from(selected))); return u; };
      /** The datasets of units, those in the folders with them. */
      const allIds = (u) => Array.from(new Set(u.ids.concat(all.filter((d) => u.folders.some((f) => within(d.folder || '', f))).map((d) => d.id))));
      const unitOfKey = (key) => (key.startsWith('f:') ? { ids: [], folders: [key.slice(2)] } : { ids: [key.slice(2)], folders: [] });
      const pathOfKey = (key) => (key.startsWith('f:') ? key.slice(2) : ((byId.get(key.slice(2)) || {}).folder || ''));
      /** Whether a row is part of the checked units. */
      const inUnits = (u, key) => (key.startsWith('d:') && (u.ids.includes(key.slice(2)) || (byId.get(key.slice(2)) || {}).place) ? u.ids.includes(key.slice(2)) : u.folders.some((f) => within(pathOfKey(key), f)));
      /** The checked items, else the row with the focus (keys), else the current dataset. */
      function targets(key) {
        const u = units();
        if (count(u)) return u;
        if (key && (key.startsWith('d:') || key.startsWith('f:'))) return unitOfKey(key);
        const cur = byId.get(options.selectedId);
        return cur ? { ids: [cur.id], folders: [] } : { ids: [], folders: [] };
      }
      /** What the snabbmeny and a drag act on: the checked items when the row is one of them, else the row alone. */
      function unitsFor(key) { const u = units(); return count(u) && inUnits(u, key) ? u : unitOfKey(key); }
      const current = byId.get(options.selectedId);
      // The clipboard is Hantera's (the tools come with `actions`): other modes neither fade nor mention what is on it.
      const shownClip = actions ? clipboard : null;
      const isCut = (path, id) => !!shownClip && shownClip.mode === 'cut' && ((id && shownClip.ids.includes(id)) || shownClip.folders.some((f) => within(path, f)));
      function select(next) {
        state.selected = next;
        const before = state.renders;
        if (options.onToggle) options.onToggle(Array.from(next));
        if (state.renders === before) redraw();
      }
      function run(task) {
        if (state.busy) return Promise.resolve();
        // Where the focus goes when the work is done: where it was asked to go, else where it is.
        const back = state.focus || focusOf(container, state);
        state.busy = true; redraw();
        return Promise.resolve().then(task).catch((err) => D.log('dataset-list', err)).finally(() => {
          state.busy = false;
          const a = document.activeElement;
          if (!state.focus && (!a || a === document.body || container.contains(a))) state.focus = back;
          redraw();
        });
      }

      // ---- the tools ----
      function doRemove(u) {
        if (!actions || !count(u)) return;
        run(async () => {
          if (!(await actions.remove(u))) return;
          if (clipboard) {
            const gone = (id) => u.ids.includes(id) || u.folders.some((f) => byId.get(id) && within(byId.get(id).folder || '', f));
            clipboard.ids = clipboard.ids.filter((id) => !gone(id));
            clipboard.folders = clipboard.folders.filter((p) => !u.folders.some((f) => within(p, f)));
            if (!count(clipboard)) clipboard = null;
          }
        });
      }
      function doClip(mode, u) {
        if (!actions || !count(u)) return;
        clipboard = { mode, ids: u.ids.slice(), folders: u.folders.slice() };
        redraw();
      }
      /** A server's project or one of its folders, where datasets can go up (ui/datasets/server-send). @param {string} key */
      function sendable(key) { return serverPlace.owns(key) && /^[^|]+\|p\|[^|]+(\|f\|.*)?$/.test(key) && !/\|(d|m|r|o|i)(\||$)/.test(key.replace(/\|f\|.*$/, '')); }
      /** The datasets on the clipboard go up to a server's row. What was cut leaves the clipboard when it is there (G732); a copy can be pasted again. */
      async function sendClip(node) {
        const clip = clipboard; if (!serverPlace.hooks.write || !clip) return;
        const sent = (await serverPlace.hooks.write.send(node, clip.ids.slice())) || [];
        if (clip.mode !== 'cut' || clipboard !== clip || !sent.length) return;
        clip.ids = clip.ids.filter((id) => !sent.includes(id));
        if (!count(clip)) clipboard = null;
        redraw();
      }
      /** Kopiera on a server's document: Klistra in fetches it into the folder or the place chosen. */
      function clipServer(node) { clipboard = { mode: 'copy', ids: [], folders: [], server: [{ id: node.id, label: node.label }] }; redraw(); }
      /** Documents of a server into the browser's folder or a place: fetched there, each with its own toast. @param {string[]} ids @param {{folder?: string, place?: string}} to */
      function bring(ids, to) { (async () => { if (to.place) await allow([to.place]); for (const id of ids) await serverPlace.bring(id, to); })().catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' })); }
      /** The storage place Klistra in goes to: the row's, or with the tool the one the chosen datasets (else the open one) share; '' the browser. */
      function pastePlace(key) {
        if (key) return placeIdOf(key) || (key.startsWith('d:') ? (byId.get(key.slice(2)) || {}).place || '' : '');
        const u = units();
        if (u.folders.length) return '';
        const where = new Set(u.ids.length ? u.ids.map((id) => (byId.get(id) || {}).place || '') : [(current || {}).place || '']);
        return where.size === 1 ? Array.from(where)[0] : '';
      }
      /** Klistra in: with a row (keys, the snabbmeny) into that folder or beside that dataset; with the tool where the selection is. */
      function doPaste(key) {
        if (!actions || !clipboard) return;
        const clip = clipboard;
        const placeId = pastePlace(key);
        if (placeId) {
          if (clip.server) { bring(clip.server.map((x) => x.id), { place: placeId }); return; }
          if (clip.mode === 'cut') clipboard = null;
          doPlace(allIds(clip), placeId, clip.mode === 'copy');
          return;
        }
        let target;
        if (key === WORKSPACE_NODE || key === PLACE) target = '';
        else if (key && key.startsWith('f:')) target = key.slice(2);
        else if (key && key.startsWith('d:') && byId.get(key.slice(2))) target = byId.get(key.slice(2)).folder || '';
        else target = targetOf(units(), byId, current);
        if (clip.server) { bring(clip.server.map((x) => x.id), { folder: target }); return; }
        if (clip.folders.includes(target)) target = parentOf(target);
        run(async () => {
          const ids = await actions.paste(clip, target);
          if (clip.mode === 'cut') clipboard = null;
          if (ids && ids.length && multi) { markedFolders.clear(); select(new Set(ids)); }
        });
      }
      function reveal(path) {
        let changed = false;
        for (let p = path; p; p = parentOf(p)) if (collapsed.delete(p)) changed = true;
        if (changed) persistCollapsed();
        if (!expansion.isOpen(PLACE) || !expansion.isOpen(WORKSPACE_NODE)) { nodeOpen.set(PLACE, true); nodeOpen.set(WORKSPACE_NODE, true); persistNodes(); }
      }
      function doRename(u) {
        if (!actions || count(u) !== 1) return;
        const key = u.folders.length ? 'f:' + u.folders[0] : 'd:' + u.ids[0];
        const name = u.folders.length ? leafOf(u.folders[0]) : (byId.get(u.ids[0]) || {}).name || '';
        reveal(u.folders.length ? parentOf(u.folders[0]) : ((byId.get(u.ids[0]) || {}).folder || ''));
        state.editing = { kind: 'rename', key, unit: u, original: name };
        view.edit(key, { value: name, original: name, label: t('tree.rename.field', { name }) });
      }
      function doNewFolder(parent) {
        if (byTag) setByTag(false);
        // Under a filter the new folder, which it does not match, would not be seen.
        state.filter = '';
        const node = findNode(full, parent);
        const names = new Set(node ? Array.from(node.folders.keys()) : []);
        let name = t('datasets.tree.newfolder.name');
        for (let n = 2; names.has(name); n++) name = t('datasets.tree.newfolder.name.n', { n });
        reveal(parent);
        state.editing = { kind: 'new', key: 'new', parent, original: '', value: name };
        redraw();
        view.edit('new', { value: name, original: '', label: t('datasets.tree.newfolder.field') });
      }
      function renamed(node, value) {
        const edit = state.editing;
        state.editing = null;
        if (edit && edit.kind === 'new') {
          const path = datasets.normalizeFolder(joinPath(edit.parent, value.replace(/\//g, ' ')));
          if (path && !knownFolders.has(path)) folders.add(path);
          state.focus = { key: 'f:' + path, part: 'main' };
          redraw();
          return;
        }
        if (!edit || edit.key !== node.id || !actions) { redraw(); return; }
        state.focus = { key: edit.key, part: 'main' };
        run(() => actions.rename(edit.unit, value));
      }
      function notRenamed() {
        const edit = state.editing;
        state.editing = null;
        if (edit && edit.kind === 'new') redraw();
      }
      function openMove(u) {
        if (!actions || !count(u)) return;
        state.moving = u;
        state.focus = { tool: 'move-to' };
        redraw();
      }
      function setChecked(nodes, on) {
        if (!options.onToggle) return;
        const next = new Set(selected);
        for (const n of nodes) {
          if (n.id.startsWith('d:')) { const id = n.id.slice(2); if (on) next.add(id); else next.delete(id); continue; }
          if (n.id.startsWith(TAG)) { for (const d of tagged(n.id.slice(2))) { if (on) next.add(d.id); else next.delete(d.id); } continue; }
          if (!n.id.startsWith('f:')) continue;
          const f = findNode(full, n.id.slice(2));
          if (!f) continue;
          const c = contents(f);
          for (const id of c.ids) { if (on) next.add(id); else next.delete(id); }
          for (const p of c.marks) { if (on) markedFolders.add(p); else markedFolders.delete(p); }
        }
        select(next);
      }
      // ---- the trash: Återställ, Ta bort för gott and Töm papperskorgen are Hantera's (with `actions`) ----
      /** A row in the trash as a unit: a dataset ('x:' and its id), or a folder that went whole or one inside it ('r:' batch|path). */
      function trashUnitOf(key) {
        if (key.startsWith('x:')) return { ids: [key.slice(2)], roots: [] };
        if (!key.startsWith('r:')) return null;
        const rest = key.slice(2);
        const bar = rest.indexOf('|');
        return { ids: [], roots: [{ batch: rest.slice(0, bar), path: rest.slice(bar + 1) }] };
      }
      const inTrash = (key) => key === TRASH_NODE || key.startsWith('x:') || key.startsWith('r:') || key.startsWith('pt:');
      const hasTrash = trash.length > 0 || folders.trashed().length > 0;
      function doRestore(u) { if (actions && actions.restore && u) run(() => actions.restore(u)); }
      function doPurge(u) { if (actions && actions.purge && u) run(() => actions.purge(u)); }
      function doEmpty() { if (actions && actions.empty && hasTrash) run(() => actions.empty()); }
      const restoreButton = (key, name) => (actions && actions.restore ? basic.button({ label: t('datasets.trash.restore'), icon: 'history', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('datasets.trash.restore.tip', { name }), 'data-restore': key, disabled: state.busy, onClick: () => doRestore(trashUnitOf(key)) }) : null);

      /** The datasets of a tag's row, or without any tag. @param {string} tag */
      const tagged = (tag) => all.filter((d) => (tag ? (d.tags || []).includes(tag) : !(d.tags || []).length));
      const checkState = (n) => {
        if (n.id.startsWith(TAG)) { const ds = tagged(n.id.slice(2)); const k = ds.filter((d) => selected.has(d.id)).length; return !k ? 'none' : k === ds.length ? 'all' : 'some'; }
        if (n.id.startsWith('d:')) return selected.has(n.id.slice(2)) ? 'all' : 'none';
        const f = n.id.startsWith('f:') ? findNode(full, n.id.slice(2)) : null;
        return f ? folderState(f, selected, markedFolders) : 'none';
      };

      // Välj for touch screens, as in the phones' file apps: the check boxes show and a tap checks. It stands on the filter's row
      // (P-1138), and in a heading of its own only while there is none. The heading otherwise takes no room, so that the filter lies
      // at the panel's top (B-81.3, B-152).
      const filterRow = everything.length > 1 || !!state.filter;
      const choose = multi && options.onToggle ? basic.button({ label: t(state.selecting ? 'tree.select.done' : 'tree.select'), title: t(state.selecting ? 'tree.select.done.tip' : 'tree.select.tip'), icon: state.selecting ? 'check' : 'list-checks', 'icon-only': filterRow || null, size: 'sm', variant: 'ghost', class: 'dm-tree-select', pressed: String(!!state.selecting), onClick: () => { state.selecting = !state.selecting; redraw(); } }) : null;
      const header = h('div', { class: 'dm-list-head' }, filterRow ? null : choose);
      // How many are checked and what is on the clipboard, under the tree, so that checking moves no row.
      const tools = (typeof options.tools === 'function' ? options.tools(Array.from(selected), { clear: () => { markedFolders.clear(); select(new Set()); } }) : options.tools || []).filter(Boolean);
      const status = (multi && selected.size) || shownClip ? h('p', { class: 'dm-help dm-list-status' },
        multi && selected.size ? h('span', { text: t('datasets.selected.count', { n: selected.size }) }) : null,
        shownClip ? h('span', { 'data-clip': shownClip.mode, text: t('datasets.tree.clip.' + shownClip.mode, { n: count(shownClip) }) }) : null) : null;
      const canMove = !!(options.onMove || actions);
      if (canMove) view.dropZone(header, null);
      const items = [header];
      const anything = everything.length > 0 || marks.length > 0;
      if (!everything.length) items.push(h('p', { class: 'dm-help', text: options.emptyHint || t('shell.no.datasets.hint') }));
      if (filterRow) {
        const filterIn = /** @type {any} */ (h('dm-input', { type: 'search', placeholder: t('datasets.filter'), 'aria-label': t('datasets.filter'), class: 'dm-list-filter' }));
        filterIn.value = state.filter;
        filterIn.addEventListener('input', () => {
          state.filter = filterIn.value;
          state.focus = { filter: true };
          redraw();
        });
        // An icon, so that the order's name is never cut (P-1196): the tip says it, and the menu marks it.
        const sortBtn = /** @type {any} */ (h('dm-menu-button', { label: t('datasets.sort.by', { by: t('datasets.sort.' + state.sort) }), icon: 'arrow-up-down', 'icon-only': true, size: 'sm', variant: 'ghost', class: 'dm-list-sort' }));
        sortBtn.items = () => SORTS.map((s) => ({ id: s, label: t('datasets.sort.' + s), checked: s === state.sort, onSelect: () => { state.sort = s; state.focus = { sort: true }; redraw(); } }));
        // Folders or tags, once there is a tag to show.
        const groupBtn = byTag || all.some((d) => (d.tags || []).length) ? basic.button({
          label: t('datasets.tree.tags'), icon: 'tags', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('datasets.tree.tags.tip'), pressed: String(byTag), 'data-tool': 'tags',
          onClick: () => { setByTag(!byTag); state.focus = { tool: 'tags' }; redraw(); },
        }) : null;
        const row = h('div', { class: 'dm-list-tools' }, filterIn, sortBtn, groupBtn, choose);
        // The top of the panel is the top level, also when the heading is hidden.
        if (canMove) view.dropZone(row, null);
        items.push(row);
      }
      if (state.overflow) { state.overflow.disconnect(); state.overflow = null; }
      // `lead` (Hantera's Ny datamängd) stands first in the toolbar; with an empty tree it stands alone, so that the first dataset
      // can be made from here too.
      if (actions && anything) items.push(toolbar());
      else if (options.lead) items.push(h('div', { class: 'dm-tree-toolbar', role: 'group', 'aria-label': t('datasets.tree.tools') }, options.lead));
      if (actions && state.moving) items.push(movePicker());

      function toolbar() {
        const u = targets(null);
        const n = count(u);
        const where = (p) => p || t('datasets.tree.root');
        const pasteAt = pastePlace(null);
        // Icons with the name for screen readers and the tip, on one line; what does not fit is under Fler alternativ.
        const tool = (id, icon, label, tip, enabled, onClick, variant) => basic.button({
          label, icon, title: tip, size: 'sm', variant: variant || 'ghost', 'data-tool': id, disabled: !enabled || state.busy, onClick,
        });
        const more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', variant: 'ghost', class: 'dm-tree-more', hidden: true }));
        const bar = h('div', { class: 'dm-tree-toolbar', role: 'group', 'aria-label': t('datasets.tree.tools') },
          options.lead || null,
          tool('newfolder', 'folder-plus', t('datasets.tree.newfolder'), t('datasets.tree.newfolder.tip', { folder: where(targetOf(units(), byId, current)) }), true, () => doNewFolder(targetOf(units(), byId, current))),
          tool('rename', 'pencil', t('common.rename'), t('datasets.tree.rename.tip'), n === 1, () => doRename(targets(null))),
          tool('cut', 'scissors', t('datasets.tree.cut'), t('datasets.tree.cut.tip'), n > 0, () => doClip('cut', targets(null))),
          tool('copy', 'copy', t('common.copy'), t('datasets.tree.copy.tip'), n > 0, () => doClip('copy', targets(null))),
          tool('paste', 'clipboard-paste', t('datasets.tree.paste'), t('datasets.tree.paste.tip', { folder: pasteAt && places.get(pasteAt) ? places.get(pasteAt).name : where(targetOf(units(), byId, current, clipboard)) }), !!clipboard, () => doPaste(null)),
          tool('move', 'folder-input', t('datasets.tree.move'), t('datasets.tree.move.tip'), n > 0, () => openMove(targets(null))),
          tool('delete', 'trash-2', t('common.delete'), t('datasets.tree.delete.tip'), n > 0, () => doRemove(targets(null)), 'danger'),
          more);
        state.overflow = menuMod.overflow(bar, more);
        return bar;
      }
      function movePicker() {
        const u = state.moving;
        // A folder cannot go into itself or below itself.
        const choices = [''].concat(folderPathsOf(full).filter((p) => !u.folders.some((f) => within(p, f))));
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('datasets.tree.move.to'), 'data-tool': 'move-to', class: 'dm-tree-move-select' }));
        // The storage places too, so that a dataset goes there without dragging; no folder's path starts with a slash.
        const inPlaces = u.ids.length || allIds(u).length ? places.folders().filter((pl) => allIds(u).some((id) => (byId.get(id) || {}).place !== pl.id)).map((pl) => ({ value: '/' + pl.id, label: pl.name })) : [];
        sel.options = choices.map((p) => ({ value: p, label: p || t('datasets.folder.root') })).concat(inPlaces);
        sel.value = state.moving.to !== undefined ? state.moving.to : '';
        sel.addEventListener('change', () => { if (state.moving) state.moving.to = sel.value; });
        const close = () => { state.moving = null; state.focus = { tool: 'move' }; redraw(); };
        const panel = h('div', { class: 'dm-tree-move', 'data-move': '' },
          h('span', { class: 'dm-help', text: t('datasets.tree.move.what', { n: count(u) }) }), sel,
          basic.button({ title: t('tip.tree.move'), label: t('datasets.tree.move.here'), size: 'sm', 'data-tool': 'move-here', disabled: state.busy, onClick: () => {
            const to = sel.value || '';
            state.moving = null;
            state.focus = { tool: 'move' };
            if (to.startsWith('/')) { doPlace(allIds(u), to.slice(1), false); return; }
            run(() => actions.paste({ mode: 'cut', ids: u.ids, folders: u.folders }, to));
          } }),
          basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), size: 'sm', variant: 'ghost', 'data-tool': 'move-cancel', onClick: close }));
        panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
        return panel;
      }
      /** The snabbmeny: the tools, on the row pressed (or on the checked items when it is one of them). */
      function menuOf(node) {
        node = own(node);
        if (!actions || node.id === 'new' || node.id.startsWith(TAG) || node.id.startsWith('v:')) return [];
        if (node.id === PLACE) return addPlaceItems();
        const key = node.id;
        const placeId = key.startsWith('p:') ? key.slice(2) : key.startsWith('pw:') ? key.slice(3) : '';
        // A pinned server: Ta bort från Hantera (the source stays in Inhämta); a container's row offers what its actions allow
        // (ui/datasets/server-send, lent by Hantera).
        if (serverPlace.owns(key)) {
          if (!key.includes('|')) return [{ id: 'unpin-server', label: t('places.server.unpin'), icon: 'x', onSelect: () => doUnpin(key.slice(serverPlace.PREFIX.length)) }];
          const items = serverPlace.hooks.write ? serverPlace.hooks.write.menu(node) : [];
          // What is cut or copied goes up here, as a drop on the row does, for those who do not drag (keys, touch, a script).
          if (actions && serverPlace.canBring(key)) items.push({ id: 'server-copy', label: t('common.copy'), icon: 'copy', hint: 'Ctrl+C', onSelect: () => clipServer(node) });
          if (sendable(key) && clipboard && clipboard.ids.length) items.unshift({ id: 'server-send', label: t('places.server.send.clip', { n: clipboard.ids.length }), icon: 'upload', hint: 'Ctrl+V', onSelect: () => sendClip(node) });
          return items;
        }
        if (placeId && places.get(placeId)) return [{ id: 'paste', label: t('datasets.tree.paste'), icon: 'clipboard-paste', hint: 'Ctrl+V', disabled: !clipboard, onSelect: () => doPaste(key) }, { separator: true }, { id: 'forget-place', label: t('places.forget'), icon: 'x', onSelect: () => doForgetPlace(placeId) }];
        if (key.startsWith('pt:')) return [];
        if (key === TRASH_NODE) return hasTrash && actions.empty ? [{ id: 'empty-trash', label: t('datasets.trash.empty.action'), icon: 'trash-2', danger: true, onSelect: doEmpty }] : [];
        const tu = trashUnitOf(key);
        if (tu) {
          return [
            actions.restore ? { id: 'restore', label: t('datasets.trash.restore'), icon: 'history', onSelect: () => doRestore(tu) } : null,
            { separator: true },
            actions.purge ? { id: 'purge', label: t('datasets.trash.purge'), icon: 'trash-2', hint: 'Delete', danger: true, onSelect: () => doPurge(tu) } : null,
          ].filter(Boolean);
        }
        if (key === WORKSPACE_NODE) {
          return [
            { id: 'newfolder', label: t('datasets.tree.newfolder'), icon: 'folder-plus', onSelect: () => doNewFolder('') },
            { id: 'paste', label: t('datasets.tree.paste'), icon: 'clipboard-paste', hint: 'Ctrl+V', disabled: !clipboard, onSelect: () => doPaste(key) },
          ];
        }
        const u = unitsFor(key);
        // Folders are the browser's: a place lists its datasets without them.
        const placedRow = key.startsWith('d:') && !!(byId.get(key.slice(2)) || {}).place;
        return [
          placedRow ? null : { id: 'newfolder', label: t('datasets.tree.newfolder'), icon: 'folder-plus', onSelect: () => doNewFolder(pathOfKey(key)) },
          { id: 'rename', label: t('common.rename'), icon: 'pencil', hint: 'F2', disabled: count(u) !== 1, onSelect: () => doRename(u) },
          { id: 'cut', label: t('datasets.tree.cut'), icon: 'scissors', hint: 'Ctrl+X', onSelect: () => doClip('cut', u) },
          { id: 'copy', label: t('common.copy'), icon: 'copy', hint: 'Ctrl+C', onSelect: () => doClip('copy', u) },
          { id: 'paste', label: t('datasets.tree.paste'), icon: 'clipboard-paste', hint: 'Ctrl+V', disabled: !clipboard, onSelect: () => doPaste(key) },
          { id: 'move', label: t('tree.move.to'), icon: 'folder-input', onSelect: () => openMove(u) },
          ...placeItems(u),
          { separator: true },
          { id: 'delete', label: t('common.delete'), icon: 'trash-2', hint: 'Delete', danger: true, onSelect: () => doRemove(u) },
        ].filter(Boolean);
      }
      /** Move or copy the datasets to another place: the browser or a folder (F169 c). */
      function placeItems(u) {
        if (!u.ids.length) return [];
        const from = new Set(u.ids.map((id) => (byId.get(id) || {}).place || ''));
        const targets = [{ id: '', name: t('datasets.place.browser') }].concat(places.folders());
        const out = [];
        for (const pl of targets) {
          if (from.size === 1 && from.has(pl.id)) continue;
          out.push({ id: 'place-move-' + (pl.id || 'browser'), label: t('places.move.to', { name: pl.name }), icon: pl.id ? 'hard-drive' : 'globe', onSelect: () => doPlace(u.ids, pl.id || null, false) });
          out.push({ id: 'place-copy-' + (pl.id || 'browser'), label: t('places.copy.to', { name: pl.name }), icon: 'copy', onSelect: () => doPlace(u.ids, pl.id || null, true) });
        }
        return out.length && places.folders().length ? [{ separator: true }].concat(out) : [];
      }
      function doPlace(ids, placeId, copy) {
        run(async () => {
          try {
            await allow([placeId].concat(ids.map((id) => (byId.get(id) || {}).place)));
            const sent = await placeSend.send(ids, placeId, { copy });
            if (!sent) return;
            const name = placeId ? (places.get(placeId) || {}).name : t('datasets.place.browser');
            const text = [t(copy ? 'places.copied' : 'places.moved', { n: ids.length, name }), !copy && sent.cleaned ? t('places.moved.cleaned', { n: sent.cleaned }) : ''].filter(Boolean).join(' ');
            if (!copy && actions && actions.offerUndo) actions.offerUndo(text, async () => { await sent.undo(); overlays.toast.show(t('datasets.tree.moved.back', { what: t('datasets.tree.n.datasets', { n: ids.length }) }), { kind: 'ok' }); });
            else overlays.toast.show(text, { kind: 'ok' });
          } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
      }
      /** Chromium asks again for a folder after a reload: asked here, from the drop or the press that needs the folder. */
      async function allow(ids) {
        for (const id of new Set(ids)) if (id && (placeState.get(id) === 'prompt' || placeState.get(id) === 'denied')) placeState.set(id, await places.ask(id));
      }
      /** Lägg till plats → Mapp på datorn: a folder picked (Chromium), else the bridge's folder; what the folder holds is read in. */
      function doAddPlace() {
        run(async () => {
          try {
            const o = await places.offers();
            if (!o.fsa && !o.bridge) { overlays.toast.show(t(o.reason || 'places.err.none'), { kind: 'warn', timeout: 12000 }); return; }
            const pl = o.fsa ? await places.addFsa() : await places.addBridge();
            const added = await datasets.adoptPlace(pl.id);
            overlays.toast.show(t('places.added', { name: pl.name, n: added.length }), { kind: 'ok' });
          } catch (err) { if (!(err && err.name === 'AbortError')) overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
      }
      /** Lägg till plats → SQLite-fil: a new file, or one that is a place already; what it holds is read in. @param {boolean} fresh */
      function doAddFile(fresh) {
        run(async () => {
          try {
            const pl = await places.addFile(fresh);
            const added = await datasets.adoptPlace(pl.id);
            overlays.toast.show(t('places.file.added', { name: pl.name, n: added.length }), { kind: 'ok' });
          } catch (err) { if (!(err && err.name === 'AbortError')) overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
      }
      /** What can be a place here: a folder, and in Chromium one SQLite file. */
      const addPlaceItems = () => [{ id: 'add-place', label: t('places.add.folder'), icon: 'folder-plus', onSelect: doAddPlace }].concat(places.fsaSupported() ? [
        { id: 'add-place-file', label: t('places.add.file'), icon: 'database', onSelect: () => doAddFile(true) },
        { id: 'open-place-file', label: t('places.add.file.open'), icon: 'folder-open', onSelect: () => doAddFile(false) }] : []);
      function addPlaceButton() {
        if (!places.fsaSupported()) return basic.button({ label: t('places.add.folder'), icon: 'folder-plus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.add.tip'), 'data-place-add': '', disabled: state.busy, onClick: doAddPlace });
        const el = /** @type {any} */ (h('dm-menu-button', { label: t('places.add'), icon: 'folder-plus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.add.any.tip'), 'data-place-add': '', disabled: state.busy || null }));
        el.items = addPlaceItems;
        return el;
      }
      /** Access to a folder again after a reload (Chromium asks), then what it holds that is new is read in. */
      function doAskPlace(id) {
        run(async () => {
          try {
            placeState.set(id, await places.ask(id));
            if (placeState.get(id) === 'granted') await datasets.adoptPlace(id);
          } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        });
      }
      /** Ta bort från Hantera: the pinned server leaves the tree; the source and its sign-in stay in Inhämta. */
      function doUnpin(id) {
        run(async () => {
          const pl = places.get(id);
          if (!pl) return;
          await places.forget(id);
          // The source may be gone from Inhämta already (J107).
          const there = pl.connectorId && await D.require('api/connectors').get(pl.connectorId).catch(() => null);
          overlays.toast.show(t(there ? 'places.server.unpinned' : 'places.server.unpinned.alone', { name: pl.name }), { kind: 'ok' });
        });
      }
      /** Glöm platsen: the place and its datasets leave the list; the files stay in the folder. */
      function doForgetPlace(id) {
        run(async () => {
          const pl = places.get(id);
          if (!pl || !(await overlays.dialog.confirm(t('places.forget.confirm', { name: pl.name }), { title: t('places.forget') }))) return;
          await datasets.forgetPlace(id);
          await places.forget(id);
          placeState.delete(id);
        });
      }

      // ---- the tree's rows ----
      const needle = state.filter.trim().toLowerCase();
      const shown = needle
        ? all.filter((d) => d.name.toLowerCase().includes(needle) || String(d.shortName || '').includes(needle) || (d.tags || []).some((x) => String(x).toLowerCase().includes(needle)) || String(d.folder || '').toLowerCase().includes(needle))
        : all;
      const sorted = sortDatasets(shown, state.sort);
      const editingNew = state.editing && state.editing.kind === 'new' ? state.editing : null;
      let placed = false;
      const newNode = () => ({ id: 'new', label: editingNew.value, icon: 'folder-plus', checkable: false, draggable: false, droppable: false });
      const byName = (a, b) => a.name.localeCompare(b.name, i18n.locale());
      /** How many datasets have each name: those that share one say when they were saved (K26). @type {Map<string, number>} */ const named = new Map();
      for (const d of everything) named.set(d.name, (named.get(d.name) || 0) + 1);
      /** The version a copy of a server's document was fetched as: two of one file have the same name (P-3085). */
      const onServer = (ds) => { const cde = ds.source && ds.source.cde; return cde && cde.documentId && Number(cde.versionIndex) >= 1 ? t('datasets.server.version', { n: String(cde.versionIndex) }) + ' \u00b7 ' : ''; };
      const subOf = (ds) => (Number(named.get(ds.name)) > 1 && ds.createdAt ? t('inspcompare.made', { when: i18n.formatDateTime(ds.createdAt) }) + ' \u00b7 ' : '') + onServer(ds) + kindSummary(ds);
      function datasetNode(ds) {
        return withVersions(ds, {
          id: 'd:' + ds.id, label: ds.name, icon: kindIcon(ds),
          // The short name is what SQL, R and chart files use to refer to the dataset.
          code: ds.shortName || '', sub: subOf(ds), current: ds.id === options.selectedId, cut: isCut(ds.folder || '', ds.id),
          trailing: options.itemTrailing ? options.itemTrailing(ds) : null, rowAttrs: { 'data-id': ds.id }, mainAttrs: { 'data-id': ds.id },
        });
      }
      /**
       * The versions saved of a dataset (P-1140), folded out under it with the newest first, from the record already read. They are
       * about the dataset: neither checked, dragged nor counted, and a tap opens Versioner at the one pressed. In a mode without
       * Versioner (`onVersion`) there are none.
       */
      function withVersions(ds, node) {
        const versions = options.onVersion && Array.isArray(ds.versions) ? ds.versions : [];
        if (!versions.length) return node;
        return Object.assign(node, {
          detail: t('datasets.tree.versions', { name: ds.name }), opens: true,
          children: versions.slice().sort((a, b) => b.n - a.n).map((v) => {
            const number = t('versions.default.label', { n: v.n });
            return {
              id: `v:${ds.id}|${v.n}`, label: !v.label || v.label === number ? number : `${v.n}. ${v.label}`, sub: i18n.formatDateTime(v.ts), icon: 'history', checkable: false, draggable: false, droppable: false, renamable: false,
              rowClass: 'dm-tree-version', rowAttrs: { 'data-version': String(v.n) }, mainAttrs: { 'data-tip': t('datasets.tree.version.tip') }, data: { dataset: ds.id, version: v.n },
            };
          }),
        });
      }
      function childrenOf(f) {
        const kids = [];
        if (editingNew && editingNew.parent === f.path) { kids.push(newNode()); placed = true; }
        for (const c of Array.from(f.folders.values()).sort(byName)) {
          kids.push({ id: 'f:' + c.path, label: c.name, count: c.count, children: childrenOf(c), cut: isCut(c.path, null), draggable: !!actions, mainClass: 'dm-tree-folder', rowAttrs: { 'data-folder-row': c.path }, mainAttrs: { 'data-folder': c.path } });
        }
        for (const ds of f.datasets) kids.push(datasetNode(ds));
        return kids;
      }
      /** The tag view: a row per tag, in order of name, with its datasets under it, and last those without a tag. */
      function tagNodes() {
        const seen = new Set();
        const names = Array.from(new Set(sorted.flatMap((d) => d.tags || []))).sort((a, b) => a.localeCompare(b, i18n.locale()));
        const group = (tag, label, list, k) => ({
          id: TAG + tag, label, icon: tag ? 'tag' : 'folder', iconOpen: tag ? 'tag' : 'folder-open', count: list.length, draggable: false, renamable: false, droppable: !!actions && !!tag, rowAttrs: { 'data-tag-row': tag },
          children: list.map((d) => { const node = datasetNode(d); if (seen.has(d.id)) { node.id += '#' + k; for (const v of node.children || []) v.id += '#' + k; } seen.add(d.id); return node; }),
        });
        const out = names.map((tag, k) => group(tag, tag, sorted.filter((d) => (d.tags || []).includes(tag)), k));
        const none = sorted.filter((d) => !(d.tags || []).length);
        return none.length ? out.concat([group('', t('datasets.tree.tags.none'), none, names.length)]) : out;
      }
      const inWorkspace = byTag ? tagNodes() : childrenOf(buildTree(sorted, needle ? marks.filter((p) => p.toLowerCase().includes(needle)) : marks));
      // A new folder whose parent the filter hides is named at the top.
      if (editingNew && !placed) inWorkspace.unshift(newNode());

      // The trash: each removal of a folder whole with what it held (and the empty folders in it), and each dataset removed on its
      // own, newest first; it says where each one lay and when it went.
      const fixed = { checkable: false, draggable: false, renamable: false };
      const workspaceName = t('datasets.storage.title');
      const fromLine = (folder, at) => [t('datasets.trash.from', { folder: folder || workspaceName }), at ? i18n.formatDateTime(at) : ''].filter(Boolean).join(' · ');
      const trashShown = needle ? trash.filter((d) => d.name.toLowerCase().includes(needle) || String(d.folder || '').toLowerCase().includes(needle)) : trash;
      const removals = new Map();
      const removalOf = (batch, root, at) => { const k = batch + '|' + root; if (!removals.has(k)) removals.set(k, { batch, root, at: at || '', datasets: [], paths: [] }); return removals.get(k); };
      for (const r of folders.trashed()) {
        const paths = needle ? r.paths.filter((p) => p.toLowerCase().includes(needle)) : r.paths;
        if (paths.length) removalOf(r.batch, r.root, r.at).paths.push(...paths);
      }
      const alone = [];
      for (const d of trashShown) { const m = d.trashed || {}; if (m.root) removalOf(String(m.batch || ''), String(m.root), m.at).datasets.push(d); else alone.push(d); }
      function trashDatasetNode(d, top) {
        const m = d.trashed || {};
        return Object.assign({ id: 'x:' + d.id, label: d.name, icon: kindIcon(d), sub: top ? fromLine(m.folder !== undefined ? m.folder : d.folder, m.at) : kindSummary(d), rowAttrs: { 'data-trash-id': d.id }, trailing: top ? restoreButton('x:' + d.id, d.name) : null }, fixed);
      }
      function trashFolderNode(n, x, top) {
        const key = 'r:' + x.batch + '|' + n.path;
        const kids = Array.from(n.folders.values()).sort(byName).map((c) => trashFolderNode(c, x, false)).concat(sortDatasets(n.datasets, state.sort).map((d) => trashDatasetNode(d, false)));
        return Object.assign({ id: key, label: n.name, count: n.count, children: kids, sub: top ? fromLine(parentOf(x.root), x.at) : undefined, rowAttrs: { 'data-trash-folder': n.path }, trailing: top ? restoreButton(key, n.name) : null }, fixed);
      }
      const inTrashNodes = Array.from(removals.values()).map((x) => ({ at: x.at, name: leafOf(x.root), node: trashFolderNode(findNode(buildTree(x.datasets, x.paths.concat([x.root])), x.root), x, true) }))
        .concat(alone.map((d) => ({ at: (d.trashed && d.trashed.at) || '', name: d.name, node: trashDatasetNode(d, true) })))
        .sort((a, b) => String(b.at).localeCompare(String(a.at)) || a.name.localeCompare(b.name, i18n.locale()))
        .map((x) => x.node);
      const trashBytes = trash.reduce((n, d) => n + datasets.storedBytes(d), 0);
      const workspaceNode = Object.assign({
        id: WORKSPACE_NODE, label: workspaceName, icon: 'database', iconOpen: 'database', count: needle ? shown.length : all.length, children: inWorkspace,
        current: !!options.workspaceId && options.selectedId === options.workspaceId, rowAttrs: { 'data-node': 'workspace' },
        // Where a tap opens the workspace's page (Hantera), the fold is its own button, also for screen readers.
        opens: !!options.workspaceId,
      }, fixed);
      const trashNode = Object.assign({
        id: TRASH_NODE, label: t('datasets.trash'), icon: 'trash-2', iconOpen: 'trash-2', children: inTrashNodes, droppable: !!actions,
        sub: trash.length ? t('datasets.trash.sub', { n: i18n.formatNumber(trash.length), size: i18n.formatBytes(trashBytes) }) : hasTrash ? t('datasets.trash.folders') : t('datasets.trash.none'),
        rowAttrs: { 'data-node': 'trash' },
        trailing: actions && actions.empty && hasTrash ? basic.button({ label: t('datasets.trash.empty.action'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('datasets.trash.empty.tip'), 'data-empty-trash': '', disabled: state.busy, onClick: doEmpty }) : null,
      }, fixed);
      const folderPlace = place.kind === 'folder';
      // The places beyond the browser, each with its own Arbetsyta and Papperskorg.
      // A pinned server lends its rows what they need to choose a dataset, say what happened and read a row again.
      Object.assign(serverPlace.hooks, { onSelect: (id) => { if (options.onSelect) options.onSelect(id); }, toast: (text, kind) => overlays.toast.show(text, { kind: kind || 'ok' }), reload: (id) => view.reload(id), datasets: () => everything, write: options.server || null });
      if (options.server) options.server.setReload((id) => view.reload(id));
      const placeNodes = places.folders().map((pl) => {
        if ((pl.kind === 'fsa' || pl.kind === 'file') && !placeState.has(pl.id) && !placeAsking.has(pl.id)) {
          placeAsking.add(pl.id);
          places.state(pl.id).then((st) => { placeState.set(pl.id, st); placeAsking.delete(pl.id); redraw(); }).catch(() => placeAsking.delete(pl.id));
        }
        const st = placeState.get(pl.id) || '';
        const mine = sortDatasets(everything.filter((d) => d.place === pl.id && (!needle || d.name.toLowerCase().includes(needle))), state.sort).map(datasetNode);
        const bin = placeTrash.filter((d) => d.place === pl.id).map((d) => trashDatasetNode(d, true));
        const needs = st === 'prompt' || st === 'denied';
        return Object.assign({
          id: 'p:' + pl.id, label: pl.name, sub: [t('places.sub.' + pl.kind), needs ? t('places.state.prompt') : st === 'missing' ? t('places.state.missing') : ''].filter(Boolean).join(' · '),
          icon: 'hard-drive', iconOpen: 'hard-drive', droppable: !!actions, rowAttrs: { 'data-node': 'place', 'data-place': pl.kind, 'data-place-id': pl.id },
          trailing: needs && actions ? basic.button({ label: t('places.ask'), icon: 'key-round', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.ask.tip', { name: pl.name }), 'data-place-ask': pl.id, disabled: state.busy, onClick: () => doAskPlace(pl.id) }) : null,
          children: [
            Object.assign({ id: 'pw:' + pl.id, label: workspaceName, icon: 'database', iconOpen: 'database', count: mine.length, children: mine, droppable: !!actions, rowAttrs: { 'data-node': 'place-workspace', 'data-place-id': pl.id } }, fixed),
            Object.assign({ id: 'pt:' + pl.id, label: t('datasets.trash'), icon: 'trash-2', iconOpen: 'trash-2', children: bin, droppable: !!actions, sub: bin.length ? t('places.trash.sub', { n: i18n.formatNumber(bin.length) }) : t('datasets.trash.none'), rowAttrs: { 'data-node': 'place-trash', 'data-place-id': pl.id } }, fixed),
          ],
        }, fixed);
      });
      const nodes = [Object.assign({
        id: PLACE, label: folderPlace ? place.name : t('datasets.place.browser'), sub: t(folderPlace ? 'datasets.place.folder.sub' : 'datasets.place.browser.sub'),
        icon: folderPlace ? 'hard-drive' : 'globe', iconOpen: folderPlace ? 'hard-drive' : 'globe', children: [workspaceNode, trashNode], droppable: !!actions,
        rowAttrs: { 'data-node': 'place', 'data-place': place.kind }, opens: !!options.workspaceId,
        trailing: actions ? addPlaceButton() : null,
      }, fixed)].concat(placeNodes, places.servers().map((pl) => serverPlace.node(pl)));

      // A filter that finds nothing says so, instead of an empty tree.
      if (needle && !inWorkspace.length && !placeNodes.some((p) => p.children[0].children.length)) items.push(h('p', { class: 'dm-help dm-small', role: 'status', 'data-filter-none': '', text: t('datasets.filter.none', { text: state.filter.trim() }) }));
      items.push(view.el);
      // Kept in sight at the panel's lower edge while a long tree scrolls under it.
      if (status || tools.length) items.push(h('div', { class: 'dm-list-foot' }, status, tools.length ? h('div', { class: 'dm-list-actions', role: 'group', 'aria-label': t('datasets.batch.tools') }, tools) : null));
      if (options.extra && options.extra.length) {
        items.push(h('hr'));
        const rows = (/** @type {any[]} */ list) => h('div', { class: 'dm-list' }, list.map((x) => item(Object.assign({ current: x.id === options.selectedId, onSelect: options.onSelect }, x))));
        // Those marked `more` stand folded under one row (`options.more`), open while one of them is shown (H4).
        const front = options.extra.filter((x) => !x.more); const rest = options.extra.filter((x) => x.more);
        if (front.length) items.push(rows(front));
        if (rest.length) {
          const shown = rest.some((x) => x.id === options.selectedId);
          items.push(D.require('ui/collapsible').create({ heading: options.more || '', tip: rest.map((x) => x.label).join(', '), attrs: { 'data-more-pages': '' }, ...(shown ? {} : { memory: 'pane.left.pages', fold: 'more', closed: true }) }, rows(rest)));
        }
      }
      // The rows below the tree (Sparade hämtningar, Bibliotek …) are drawn anew by the press on them, and keep the focus.
      base.keepFocus(container, () => placeAround(container, items, view.el));
      // A server's documents say which dataset they became: also one that came or went after the server had answered.
      view.renew();
      view.update({
        nodes, openAll: !!needle, guides: true, checkable: multi, someChecked: multi && selected.size > 0, checkState: (n) => checkState(own(n)), selecting: !!state.selecting,
        onCheck: (node, info) => setChecked((info.range || [node]).map(own), info.on),
        // A pinned server's rows, read from it when they are unfolded.
        loadChildren: (node) => (serverPlace.owns(node.id) ? serverPlace.loadChildren(node) : []),
        onActivate: (row, e) => {
          const node = own(row);
          if (node.id === 'new') return true;
          if (node.id.startsWith('v:')) { options.onVersion(node.data.dataset, node.data.version); return true; }
          if (multi && node.id.startsWith(TAG)) { setChecked([node], checkState(node) !== 'all'); return true; }
          // A document of a server that is fetched already opens its dataset; its folders fold.
          if (serverPlace.owns(node.id)) {
            if (node.data && node.data.datasetId) { options.onSelect(node.data.datasetId); return true; }
            // A container that is not fetched shows what can be done with it, as buttons (P-2435).
            if (node.data && node.data.container && serverPlace.hooks.write && serverPlace.hooks.write.open) { serverPlace.hooks.write.open(node); return true; }
            return !(node.lazy || Array.isArray(node.children));
          }
          if (node.id.startsWith('d:')) {
            options.onSelect(node.id.slice(2));
            view.el.dispatchEvent(new CustomEvent('dm-choose', { bubbles: true, detail: { id: node.id.slice(2) } }));
            return true;
          }
          // What lies in the trash is chosen nowhere; the place and Arbetsyta open the workspace's page where there is one (Hantera).
          if (node.id.startsWith('x:')) return true;
          if ((node.id === PLACE || node.id === WORKSPACE_NODE) && options.workspaceId) {
            options.onSelect(options.workspaceId);
            view.el.dispatchEvent(new CustomEvent('dm-choose', { bubbles: true, detail: { id: options.workspaceId } }));
            return true;
          }
          if (multi && node.id.startsWith('f:')) { setChecked([node], checkState(node) !== 'all'); return true; }
          return false;
        },
        onKey: (e, row) => {
          const node = own(row);
          if (actions && actions.undo && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') return actions.undo();
          if (node.id.startsWith(TAG) || node.id.startsWith('v:')) return false;
          if (serverPlace.owns(node.id) && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'v' && sendable(node.id) && clipboard && clipboard.ids.length) { sendClip(node); return true; }
          if (actions && serverPlace.canBring(node.id) && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') { clipServer(node); return true; }
          if (!actions || node.id === 'new' || serverPlace.owns(node.id)) return false;
          const key = node.id;
          const mod = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
          const letter = e.key.length === 1 ? e.key.toLowerCase() : '';
          const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
          if (placeIdOf(key)) { if (!(mod && letter === 'v')) return false; doPaste(key); return true; }
          if (key.startsWith('pt:')) return false;
          if (inTrash(key)) {
            if (!(e.key === 'Delete' && plain)) return false;
            if (key === TRASH_NODE) doEmpty(); else doPurge(trashUnitOf(key));
            return true;
          }
          if (key === PLACE || key === WORKSPACE_NODE) {
            if (!(mod && letter === 'v')) return false;
            doPaste(key);
            return true;
          }
          if (e.key === 'Delete' && plain) doRemove(targets(key));
          else if (mod && letter === 'c') doClip('copy', targets(key));
          else if (mod && letter === 'x') doClip('cut', targets(key));
          else if (mod && letter === 'v') doPaste(key);
          else if (e.key === 'F2' && plain) doRename(targets(key));
          else return false;
          return true;
        },
        onDrop: canMove ? (payload, target) => {
          // A container's row dropped on an information model of its project: the container joins the model.
          // Anywhere else a server's document is fetched: into the folder or the place it is dropped on.
          if (serverRow(payload)) {
            if (target && serverPlace.owns(target.id)) { if (serverPlace.hooks.write) serverPlace.hooks.write.addTo(target.id, payload.id); return; }
            const to = placeIdOf(target && target.id);
            bring([payload.id], to ? { place: to } : { folder: localPathOf(target && target.id) || '' });
            return;
          }
          const data = carried(payload);
          if (!data) return;
          // On a tag: the datasets are given it, and stay where they are.
          if (target && target.id.startsWith(TAG)) { if (actions && actions.tag) run(() => actions.tag(allIds(data), target.id.slice(2))); return; }
          // On a server's project or folder: the datasets go up (ui/datasets/server-send).
          if (target && serverPlace.owns(target.id)) { if (serverPlace.hooks.write) serverPlace.hooks.write.send(target, data.ids); return; }
          // Into the trash is Ta bort.
          if (target && inTrash(target.id)) { if (actions) doRemove({ ids: data.ids, folders: data.folders }); return; }
          // On a storage place (a folder on the computer): the datasets move there, a folder's with it.
          const to = placeIdOf(target && target.id);
          if (to) { doPlace(allIds(data).filter((id) => (byId.get(id) || {}).place !== to), to, false); return; }
          const path = localPathOf(target && target.id) || '';
          if ((data.folders.length || placedOf(data.ids).length) && actions) run(() => actions.paste({ mode: 'cut', ids: data.ids, folders: data.folders }, path));
          else if (options.onMove) options.onMove(data.ids, path);
          else if (actions) run(() => actions.paste({ mode: 'cut', ids: data.ids, folders: [] }, path));
        } : undefined,
        // A drag from a row carries the selection when the row is part of it, else the row alone.
        dragData: (row) => { const node = own(row); if (node.id === 'new' || node.id.startsWith(TAG)) return null; if (serverPlace.owns(node.id)) return (node.data && node.data.container && !node.data.member) || serverPlace.canBring(node.id) ? { dataspatium: 'server-container', id: node.id } : null; const u = unitsFor(node.id); return { dataspatium: 'datasets', ids: u.ids, folders: u.folders }; },
        // A folder cannot go into itself or below itself.
        canDrop: (payload, target) => {
          if (serverRow(payload)) {
            if (target && serverPlace.owns(target.id)) return !!(serverPlace.hooks.write && serverPlace.hooks.write.canAdd(payload.id, target.id));
            return !!actions && serverPlace.canBring(payload.id) && !!(placeIdOf(target && target.id) || localPathOf(target && target.id) !== null);
          }
          const data = carried(payload);
          if (!data) return false;
          if (target && target.id.startsWith(TAG)) return !!actions && !!actions.tag && allIds(data).some((id) => !((byId.get(id) || {}).tags || []).includes(target.id.slice(2)) && !(byId.get(id) || {}).place);
          if (target && serverPlace.owns(target.id)) return !!serverPlace.hooks.write && target.id.includes('|p|') && !target.id.includes('|d|') && data.ids.length > 0 && !data.folders.length;
          // A place's trash takes only what lies in that place.
          if (target && target.id.startsWith('pt:')) return !!actions && !data.folders.length && data.ids.length > 0 && data.ids.every((id) => (byId.get(id) || {}).place === target.id.slice(3));
          if (target && inTrash(target.id)) return !!actions;
          const to = placeIdOf(target && target.id);
          if (to) return !!actions && allIds(data).some((id) => (byId.get(id) || {}).place !== to);
          const path = localPathOf(target && target.id);
          return path !== null && !data.folders.some((f) => within(path, f));
        },
        // Files from the computer: read into the folder, or the place on the computer, they are dropped on.
        onFiles: actions && actions.files ? (transfer, target) => {
          const to = placeIdOf(target && target.id); const path = localPathOf(target && target.id) || '';
          // The files are taken from the event at once; the rest can wait for the folder's access.
          const reading = actions.files(transfer, { folder: path, place: to || null, name: to ? (places.get(to) || {}).name : path || t('datasets.tree.root') }, to ? () => allow([to]) : null);
          run(() => reading);
        } : undefined,
        canFiles: (target) => !!placeIdOf(target && target.id) || localPathOf(target && target.id) !== null,
        onRename: actions ? (n, name) => renamed(own(n), name) : undefined,
        onRenameCancel: notRenamed,
        menu: actions ? menuOf : undefined,
        rootLabel: t('datasets.folder.root'),
      });
      restoreFocus(container, state, focus);
    }

    function item({ id, icon, label, sub, code, current, onSelect }) {
      const subEl = sub ? h('span', { class: 'dm-list-sub dm-truncate' }) : null;
      if (subEl) {
        if (code) { subEl.appendChild(h('code', { class: 'dm-list-code', text: code })); subEl.appendChild(document.createTextNode(sub.slice(code.length))); }
        else subEl.textContent = sub;
      }
      return h('button', { type: 'button', class: 'dm-list-item', 'data-id': id, 'aria-current': current ? 'true' : null, onclick: () => onSelect(id) },
        icons.icon(icon, 16),
        h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: label }), subEl));
    }

    /** The clipboard of the tree (Klipp ut, Kopiera): {mode, ids, folders}, or null; `set` takes null to empty it. */
    const clip = { get: () => (clipboard ? Object.assign({ mode: clipboard.mode, ids: clipboard.ids.slice(), folders: clipboard.folders.slice() }, clipboard.server ? { server: clipboard.server.slice() } : {}) : null), set: (v) => { clipboard = v ? { mode: v.mode, ids: (v.ids || []).slice(), folders: (v.folders || []).slice() } : null; } };

    /**
     * The checked datasets (the store's selectedIds) with the empty folders checked in the tree, as units: what the batch
     * dialog's Ta bort deletes, as the tree's own tool does (a folder chosen whole goes with everything in it).
     * @param {any[]} list all datasets @param {string[]} ids @returns {{ids: string[], folders: string[]}}
     */
    const selectionUnits = (list, ids) => {
      const u = unitsOf(buildTree(list.filter((d) => !d.place), folders.list()), new Set(ids), markedFolders);
      return { ids: u.ids.concat(list.filter((d) => d.place && ids.includes(d.id)).map((d) => d.id)), folders: u.folders };
    };
    /**
     * The folders checked whole in the tree, outermost first (Ny datamängd puts the new dataset in the one folder checked).
     * @param {any[]} [list] all datasets (the store's) @param {string[]} [ids] the checked datasets @returns {string[]}
     */
    const checkedFolders = (list, ids) => (list ? selectionUnits(list, ids || []).folders : Array.from(markedFolders).filter((p) => !Array.from(markedFolders).some((q) => q !== p && within(p, q))));

    const api = { render, buildTree, sortDatasets, kindIcon, kindSummary, SORTS, folders, clip, folderState, unitsOf, selectionUnits, checkedFolders, targetOf, contents, findNode, withDefaults, PLACE, WORKSPACE_NODE, TRASH_NODE };
    /**
     * The same list with defaults that every render gets unless it gives its own (the shell: check boxes, tools and moves).
     * @param {() => Record<string, any>} defaults
     */
    function withDefaults(defaults) {
      return Object.assign({}, api, { render: (container, options) => render(container, Object.assign({}, defaults(), options)) });
    }
    return api;
  });
})();
