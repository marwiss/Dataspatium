// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Model view in Bearbeta for datasets of kind "model". An IFC model is drawn in 3D (viz/model-draw), a DXF drawing as its SVG;
 * the inspector shows the element chosen with its properties and quantities. The dataset as a table is the tab beside the view
 * (F506 a, ui/modes/bearbeta), or floats over it (Lossa): the element chosen in the view is the row marked in the table, and the
 * other way round (options.marked, options.onMark and mark). Filters on type, storey or layer and a text search narrow the
 * drawing. Under the 3D view is the view bar (dm-view-bar,
 * F146) wired to the camera through viz/model-draw's adapter: pan, dolly, fit to all, turn, choose and clear the choice. The
 * inspector opens an IFC model in FreeCAD or Blender with Bonsai through the bridge, and follows that edit (ui/bearbeta/edit-apps).
 * The tab 2D shows a storey in plan instead of the 3D view (viz/ol-storey, phase 2 a): the axes and outlines of the model or of
 * the preview's candidate, selection as in 3D, and the modelling tools on that storey, chosen in the bar's storey menu. The head
 * has only the name and the tabs (F586 a); the bar has the modelling tools, always there (no Modellera: the change set opens with
 * the first step), the navigation and the menus Visa, Granska and Data (F585 d). The inspector has Fråga AI, the tool's options
 * and Ändringar at the top, then the sections Visning och filter (*Färga efter* colours the elements by status, class, storey,
 * material, classification or issues), Modellen, Klass och egenskaper and Detaljnivå och geometri, folded while a tool works.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-view', ['ui/base', 'data/datasets', 'data/model', 'viz/model-draw', 'viz/charts', 'ui/bearbeta/party', 'platform/tier', 'ui/view-bar', 'ui/bearbeta/edit-apps', 'ui/kinds/control-plan', 'data/ifc-step', 'viz/ol-storey', 'data/model-status', 'data/model-sheet', 'io/export', 'platform/files', 'ui/bearbeta/plan-underlays', 'ui/collapsible'], (base, datasets, model, draw, charts, party, tier, viewBar, editApps, controlPlan, ifcStep, olStorey, modelStatus, sheet, exporter, files, planUnderlays, collapsible) => {
    const { h, t, i18n, replace } = base;
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    /** The start of a model's file that its georeference is read from (as Pröva mot detaljplanen reads it). */
    const HEAD = 16 * 1024 * 1024;
    /** The view's filter: type, storey, layer (DXF), search, and system, party and status with Genomskinligt (PLAN 25 T1). */
    const emptyFilter = () => ({ typ: '', vaning: '', lager: '', search: '', system: '', party: '', status: '', ghost: false });

    /**
     * @param {any} ctx shell context
     * @param {{onTable: () => void, tabs?: (o?: {loose?: boolean}) => HTMLElement|null, marked?: (datasetId: string) => number|null, onMark?: (rowid: number|null) => void, onActions?: () => void, subView?: () => string|null, onLoose?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      // `picked` the elements marked (the last is `selected`), `stack` Utpekade och markerade: every element under Markera's point or
      // in its rectangle ([{id, point}]), `many` Markera flera and `boxMode` Markera med rektangel; `names` the list's words by id.
      const s = { id: null, filter: emptyFilter(), selected: null, picked: /** @type {number[]} */ ([]), stack: /** @type {Array<{id: number, point: number[]|null}>} */ ([]), stackFrom: '', many: false, boxMode: false, names: /** @type {Map<number, string>} */ (new Map()), count: 0, hidden: new Set(), error: '', progress: null, preview: null, plan: '', under: /** @type {any} */ (null), underOn: true, planRead: /** @type {any} */ (null), siteOn: false, siteGround: /** @type {any} */ (null), siteLayers: /** @type {Map<string, any>} */ (new Map()), colorBy: '', colorLegend: /** @type {any[]} */ ([]), view: '3d', structure: '', structureRead: /** @type {any} */ (null), structureSearch: '', structureOwn: /** @type {number|null} */ (null), toolFolds: /** @type {Record<string, boolean>} */ ({}), toolWas: '' };
      let ds = null; let slots = null; let handle = null; let host = null; let seq = 0; let searchTimer = 0;
      let svgEl = null; let box = null; let removeDrag = null; let barEl = null; let ghostBtn = null;
      /** The head's title kept to its room (fitTitle). */ let headFit = null;
      /** Färga efter, and the bar's menus (Visa, Granska, Data) with the toggles whose state follows the view, and Fråga AI's. */
      const head = { color: /** @type {any} */ (null), toggles: /** @type {Array<[any, () => boolean]>} */ ([]), groups: /** @type {Array<{id: string, icon: string, label: string, tip: string, buttons: any[]}>} */ ([]) };
      /** The filters for the inspector's Visning och filter, Fråga AI's row, and the panel over the bar for the tool's options under 1100 px. */
      let filterEl = null; let aiRow = null; let dockEl = null;
      /** The view bar's navigation in 3D (viz/model-draw's adapter with the choice), given back when the plan closes. */
      let actions3d = null;
      /** How the 3D view moves: Vrid, Gå or Flyg (viz/model-draw setNavigation). */ let navMode = 'orbit';
      /** Under 1100 px the inspector is a sheet and the tool's options open over the bar (F585 d). */
      const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 1099px)') : null;
      const narrow = () => !!(narrowQuery && narrowQuery.matches);
      const onNarrow = () => { if (slots) renderInspector(); };
      if (narrowQuery) narrowQuery.addEventListener('change', onNarrow);
      /** The inspector follows the edit of the model in another program (its state, each save taken in or not). */
      let unEdit = null;
      /**
       * Work on the dataset that nobody awaits (the inspector, the table, a filter): an error goes to the log, unless the dataset was
       * removed meanwhile (the mode shows that it is gone); then it is only noted in the console.
       * @param {Promise<any>} work @param {string|null} [id] @returns {Promise<any>}
       */
      function quietly(work, id = ds && ds.id) {
        return work.catch(async (err) => {
          if (id && (await datasets.get(id).catch(() => null))) shell.log(String((err && err.message) || err), 'error');
          else D.log('model', 'the dataset went away while its view drew', err);
        });
      }
      /** The button for the orthographic view, whose state follows the view (the key O changes it too). */ let orthoBtn = null;
      /** The storey in plan (viz/ol-storey) when *Vy* shows one, its box beside the 3D view's, and the 3D view's own buttons. */
      let plan = null; let planHost = null; let navEl = null;
      /** The plan drawn last: a drawing that a later one overtakes stops. */ let planSeq = 0;
      /** Whether the plan has told once that Tab steps through the elements under a click (#7). */ let cycleTold = false;
      /** The building right meter's line under the plan, its pending measure and the measure taken last (P1 c). */ let meterEl = null; let meterTimer = 0; let meterSeq = 0;
      /** The button Visa bara markerade. */ let isolateBtn = null;
      /** The button Snitt and the section panel in the inspector, when open. */ let sectionBtn = null; let sectionEl = null;
      /** The button Planen på platsen, its note over the 3D view and the drawing asked last (P1 d). */ let siteBtn = null; let siteNote = null; let siteSeq = 0;
      /** The issues panel, when open. */ let issues = null;
      /**
       * The session of the change set (ui/bearbeta/ai-panel with `changesApart`): it holds the change set, drawn as the card Ändringar,
       * and its AI part shows only after Fråga AI (`aiShown`), so that Modellera and Python's steps need no AI (F191 a).
       */
      let ai = null; let aiShown = false;
      /** The modelling tools (ui/bearbeta/model-tools), when open: their steps go to the session's change set. */ let modelTools = null;
      /** Ändra of the chosen element in the inspector (ui/bearbeta/element-edit, phase 3 a), when open: its steps go there too. */ let editor = null;
      const closeEditor = () => { if (editor) { editor.destroy(); editor = null; } };
      /** Ändra de markerade (ui/bearbeta/elements-batch, PLAN 30 c), when open: status and substance for the marked elements. */ /** @type {any} */ let batch = null;
      const closeBatch = () => { if (batch) { batch.destroy(); batch = null; } };
      /** Placera på kartan (ui/bearbeta/place-map, phase 3 c), when open: its step set_site goes into Ändringar. */ let placing = null;
      /** Faser (ui/bearbeta/phases-panel, B3), when open: its steps go into Ändringar. */ let phasesPanel = null;
      const closePhases = () => { if (phasesPanel) { phasesPanel.destroy(); phasesPanel = null; } };
      const closePlacing = () => { if (placing) { placing.destroy(); placing = null; } };
      const closeModelTools = () => { if (modelTools) { modelTools.destroy(); modelTools = null; } };
      const closeSession = () => { if (ai) { ai.destroy(); ai = null; } aiShown = false; };
      /** The session, made when first needed in the mode given and with the brief given; one that exists keeps its mode. */
      function session(mode, brief) {
        if (!ai) ai = D.require('ui/bearbeta/ai-panel').create(ctx, { datasetId: ds.id, preview: setPreview, bounds: boundsOf, pictures: picturesOf, mode, brief: brief || '', onChange: onSessionChange, changesApart: true });
        return ai;
      }
      /** The session closed when nothing holds it any more: no AI shown, no tools, and an empty change set without a preview or work. */
      function dropSession() {
        const st = ai && ai.state;
        if (st && !aiShown && !st.changeset.ops.length && !st.preview && !st.busy && !st.previewing && !st.approving && !st.proposing) closeSession();
      }
      /** Whether the card Ändringar shows: with the AI in a mode that changes, and whenever the change set has steps or a preview. */
      const changesShown = () => !!ai && ((aiShown && ai.state.mode !== 'ask') || ai.state.changeset.ops.length > 0 || !!ai.state.preview);
      /** Whether the inspector drawn last has the card Ändringar: a change set that empties or fills draws the inspector again. */
      let changesIn = false;
      function onSessionChange() { drawDraft(); syncHead(); if (slots && ai && changesShown() !== changesIn) renderInspector(); }
      /** The panel Jämför versioner, when open. */ let compare = null;
      /** The card Ändringsförslag på servern, for a model fetched from a Dataregium (decision F43 b, step 5). */ let proposals = null;
      /** Whether the BCF issues show: the tier, and for a model from a CDE that server's own tier (platform/tier). */
      const bcfShown = () => tier.shows('cde.bcf', { server: ds && ds.source && ds.source.cde ? ds.source.cde.connectorId : '' });

      const isDxf = () => model.isDxf(ds);
      const whereSql = () => model.whereOf(s.filter, isDxf(), facts().groups);
      const facts = () => (ds && ds.model) || {};
      const fmt = (v, digits = 2) => (typeof v === 'number' ? i18n.formatNumber(Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)) : String(v === null || v === undefined ? '' : v));

      /**
       * The head's title where the room is short: the count beside the name only while the name is whole, and the whole name as the
       * tip of a name that ends in an ellipsis. Measured again when the head changes size. @param {HTMLElement} headEl
       * @param {string} name @returns {{disconnect: () => void}}
       */
      function fitTitle(headEl, name) {
        const title = headEl.querySelector('.dm-view-title');
        const nameEl = title && /** @type {HTMLElement|null} */ (title.querySelector('.dm-truncate'));
        const badges = title ? /** @type {HTMLElement[]} */ (Array.from(title.querySelectorAll('dm-badge'))) : [];
        if (!nameEl) return { disconnect() {} };
        const cut = () => nameEl.scrollWidth > nameEl.clientWidth + 1;
        const fit = () => {
          for (const b of badges) b.hidden = false;
          if (cut()) for (const b of badges) b.hidden = true;
          if (cut()) nameEl.setAttribute('data-tip', name); else nameEl.removeAttribute('data-tip');
        };
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
        // The head for its width, the title for the room the actions leave it (the status of Ändringar comes and goes).
        if (ro) { ro.observe(headEl); if (title) ro.observe(title); }
        return { disconnect: () => { if (ro) ro.disconnect(); } };
      }

      function destroy() {
        seq++;
        clearTimeout(searchTimer); clearTimeout(meterTimer); meterEl = null;
        if (headFit) { headFit.disconnect(); headFit = null; }
        if (narrowQuery) narrowQuery.removeEventListener('change', onNarrow);
        if (handle) { handle.destroy(); handle = null; }
        if (plan) { plan.destroy(); plan = null; }
        if (removeDrag) { removeDrag(); removeDrag = null; }
        closeModelTools(); closeEditor(); closeBatch(); closePlacing(); if (issues) { issues.destroy(); issues = null; } closeSession(); if (compare) { compare.destroy(); compare = null; }
        if (proposals) { proposals.destroy(); proposals = null; }
        if (unEdit) { unEdit(); unEdit = null; }
        slots = null; host = null; svgEl = null; barEl = null; planHost = null; navEl = null; dockEl = null; filterEl = null; aiRow = null; actions3d = null;
      }

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target */
      async function render(dataset, target) {
        // A new drawing of the same model (a store update, a saved table) keeps the camera, its projection and its section.
        if (handle) { if (s.id === dataset.id && !(s.preview && s.preview.bytes)) s.lastView = handle.view(); handle.destroy(); handle = null; }
        if (plan) { plan.destroy(); plan = null; }
        if (removeDrag) { removeDrag(); removeDrag = null; }
        slots = target;
        const my = ++seq;
        if (!unEdit) unEdit = editApps.subscribe((id) => { if (slots && ds && (id === ds.id || id === '*')) renderInspector(); });
        if (s.id !== dataset.id) { s.id = dataset.id; s.filter = emptyFilter(); s.selected = null; s.picked = []; s.stack = []; s.stackFrom = ''; s.many = false; s.boxMode = false; s.names = new Map(); s.hidden = new Set(); s.preview = null; s.isolated = null; s.sectionOpen = false; s.sectionPlanes = null; s.lastView = null; s.pendingViewpoint = null; s.plan = ''; s.siteOn = false; s.siteGround = null; s.siteLayers = new Map(); s.structure = ''; s.structureRead = null; s.structureSearch = ''; s.colorBy = ''; s.colorLegend = []; closeModelTools(); closeEditor(); closePlacing(); if (issues) { issues.destroy(); issues = null; } closeSession(); if (compare) { compare.destroy(); compare = null; } if (proposals) { proposals.destroy(); proposals = null; } }
        ds = dataset;
        // The part asked for by the tabs (3D or Struktur, B-144); a drawing has no Struktur.
        { const want = options.subView ? options.subView() : null; if (want === '3d' || want === '2d' || want === 'structure') s.view = want; if (isDxf()) s.view = '3d'; if (s.view !== '2d') s.plan = ''; }
        if (modelTypesFor !== dataset.id) { modelTypes = []; modelTerrains = []; modelBuildings = null; modelExisting = []; storeyBuildings = new Map(); modelTypesFor = dataset.id; }
        if (modelTools && modelTools.state.tool) { loadModelTypes(); loadModelSite(); }
        if (!proposals && !isDxf()) proposals = D.require('ui/bearbeta/proposals-card').create(ctx, ds);
        // Hantera asks for the issues of the model; the panel opens with the view.
        const askedIssues = ctx.store.get().openModelIssues;
        if (askedIssues && askedIssues.datasetId === dataset.id) { ctx.store.set({ openModelIssues: null }); if (!issues && !isDxf() && bcfShown()) openIssues(); }
        // Dela hands over the branch of an upload the server could not merge (Dataregium's phase 5.5): Jämför versioner opens on it.
        const askedCompare = ctx.store.get().openModelCompare;
        if (askedCompare && askedCompare.datasetId === dataset.id) {
          ctx.store.set({ openModelCompare: null });
          if (!isDxf()) { if (compare) compare.destroy(); compare = D.require('ui/bearbeta/model-compare').create(ctx, ds, { preview: setPreview, conflict: askedCompare.conflict || undefined }); }
        }
        // Inhämta hands over a brief for a new building (F43 a): the AI panel opens in the mode Bygg från beskrivning with it.
        const askedAi = ctx.store.get().openModelAi;
        if (askedAi && askedAi.datasetId === dataset.id) {
          ctx.store.set({ openModelAi: null });
          // The AI panel is a group of scripts of its own (src/boot.js): loaded later, the inspector is drawn again with it.
          if (!isDxf()) {
            let later = false;
            D.ensure(['ai'], () => {
              if (!slots || !ds || ds.id !== dataset.id) return;
              // Steps from Python (dm_changeset) join the change set that is open, and otherwise a new one, in Ändringar without the AI.
              const steps = Array.isArray(askedAi.steps) ? askedAi.steps : null;
              if (steps) { session('change').addSteps(steps); dropSession(); } else {
                closeSession();
                session(askedAi.mode || 'build', askedAi.brief);
                aiShown = true;
              }
              if (later) renderInspector();
            }).catch((err) => ctx.shell.partFailed(err));
            later = true;
          }
        }
        s.error = '';
        // A search hit: the element chosen, whatever a filter would have hidden.
        const pending = ctx.store.get().openElement;
        if (pending && pending.datasetId === dataset.id) {
          ctx.store.set({ openElement: null });
          s.filter = emptyFilter();
          s.selected = Number(pending.id);
          s.showSelected = true;
          // A control point (ui/kinds/control-plan): all its elements marked, seen from its own camera.
          s.pendingIds = Array.isArray(pending.ids) && pending.ids.length ? pending.ids.map(Number) : null;
          if (pending.viewpoint) s.pendingViewpoint = pending.viewpoint;
        } else if (options.marked) {
          // The row marked in the table (F506 a) is the element chosen here, shown in view.
          const rowid = options.marked(dataset.id);
          if (rowid !== null && rowid !== undefined) {
            const id = await idOfRow(rowid);
            if (my !== seq) return;
            if (id && id !== s.selected) { s.selected = id; s.showSelected = true; }
          }
        }
        const dxfView = isDxf();
        const selects = [];
        const addFilter = (key, labelKey, list) => {
          if (!list.length) return;
          const el = /** @type {any} */ (h('dm-select', { 'aria-label': t(labelKey), inline: true }));
          el.options = [{ value: '', label: t(labelKey) }].concat(list.map((x) => ({ value: x.name, label: `${x.name} (${i18n.formatNumber(x.count || 0)})` })));
          el.value = s.filter[key];
          el.addEventListener('change', () => { s.filter[key] = el.value; applyFilter(); });
          selects.push(el);
        };
        if (dxfView) { addFilter('lager', 'model.filter.layer', facts().layers || []); addFilter('typ', 'model.filter.type', facts().types || []); }
        else {
          addFilter('typ', 'model.filter.type', facts().elementTypes || []); addFilter('vaning', 'model.filter.storey', (facts().storeys || []).slice().reverse());
          // System, party and status (PLAN 25 T1): offered when the model has them; the status from the properties, when read.
          const groups = Array.isArray(facts().groups) ? facts().groups : [];
          addFilter('system', 'model.filter.system', groups.filter((g) => g.kind === 'system').map((g) => ({ name: g.name, count: g.ids.length })));
          addFilter('party', 'model.filter.party', groups.filter((g) => g.kind === 'party').map((g) => ({ name: g.name, count: g.ids.length })));
          const statusAt = selects.length;
          const id = dataset.id;
          model.statuses(id).then((list) => {
            if (!list.length || s.id !== id) return;
            const before = selects.length;
            addFilter('status', 'model.filter.status', list);
            const el = selects.splice(before, 1)[0];
            const next = selects[statusAt] || search;
            if (next && next.parentNode) next.parentNode.insertBefore(el, next);
          }).catch(() => { /* a model without the table of properties has no status to offer */ });
        }
        const search = /** @type {any} */ (h('dm-input', { 'aria-label': t('model.filter.search'), placeholder: t('model.filter.search') }));
        search.value = s.filter.search;
        search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { s.filter.search = search.value; applyFilter(); }, 300); });
        host = h('div', { class: dxfView ? 'dm-model-host dm-dxf-host' : 'dm-model-host', 'aria-label': t(dxfView ? 'model.view.dxf' : 'model.view.ifc') });
        planHost = dxfView ? null : h('div', { class: 'dm-model-host dm-model-plan', 'data-model-plan': '', hidden: true });
        // Under 1100 px the tool's options open in a small panel just above the bar, not in the inspector's sheet (F585 d).
        dockEl = dxfView ? null : h('div', { class: 'dm-model-tool-dock', 'data-model-tools-dock': '', role: 'region', 'aria-label': t('model.edit.options'), hidden: true });
        // The filtered elements can follow to the other modes.
        const classify = isDxf() ? null : ui.button({ label: t('model.classify'), icon: 'tag', title: t('model.classify.hint'), 'data-menu-id': 'classify', onClick: () => classifyShown().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) });
        const useBtn = ui.button({ label: t('selection.use'), icon: 'list-checks', title: t('selection.use.hint'), 'data-menu-id': 'selection', onClick: async () => {
          const made = await D.require('data/selection').setFromWhere(ds.id, whereSql().replace(/^\s*where\s*/i, ''));
          ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
        } });
        // The view's frame without margins (PLAN 19, F586 a): a head with only the name, its count and the tabs 3D, 2D, Tabell and
        // Struktur; then the view, the line that says what to do next, and the view bar (F585 d), which the shell may show in its
        // own row (F588 a). The bar holds the tools at its start, the navigation in the middle and the menus Visa, Granska and Data
        // at its end, all as symbols with tips; each menu lists its real buttons, kept out of sight (ui/menu itemsOf), so that every
        // button keeps its hook, its state and its tip. The fields (Färga efter, the filters, the search) are the inspector's.
        const menuMod = D.require('ui/menu');
        const fail = (err) => shell.log(String((err && err.message) || err), 'error');
        /** A button of a group: a toggle carries `pressed`, kept by syncHead from `on`. */
        const toggle = (o, on) => { const b = ui.button(Object.assign({ pressed: String(!!on()) }, o)); head.toggles.push([b, on]); return b; };
        head.toggles = [];
        head.color = isDxf() ? null : colorSelect();
        ghostBtn = null; isolateBtn = null; sectionBtn = null; siteBtn = null; orthoBtn = null; navEl = null;
        if (!isDxf()) {
          ghostBtn = ui.button({ label: t('model.filter.ghost'), icon: 'square-dashed', pressed: String(!!s.filter.ghost), title: t('model.filter.ghost.hint'), 'data-model-ghost': '', 'data-menu-id': 'ghost', onClick: () => { s.filter.ghost = !s.filter.ghost; ghostBtn.setAttribute('pressed', String(s.filter.ghost)); applyFilter(); } });
          isolateBtn = ui.button({ label: t('model.isolate'), icon: 'eye', title: t('model.isolate.hint'), 'data-toggle': '', 'data-model-isolate': '', 'data-menu-id': 'isolate', onClick: () => toggleIsolate().catch(fail) });
          sectionBtn = ui.button({ label: t('model.section'), icon: 'layers', title: t('model.section.hint'), 'data-toggle': '', 'data-model-section': '', 'data-menu-id': 'section', onClick: toggleSection });
          siteBtn = ui.button({ label: t('model.site'), icon: 'map', title: t('model.site.hint'), 'data-toggle': '', 'data-model-site-toggle': '', 'data-menu-id': 'site', onClick: toggleSite });
          orthoBtn = ui.button({ label: t('model.ortho'), icon: 'square', title: t('model.ortho.hint'), 'data-toggle': '', 'data-model-ortho': '', 'data-menu-id': 'ortho', onClick: () => { if (handle) handle.setProjection(handle.projection() === 'orthographic' ? 'perspective' : 'orthographic'); } });
          navEl = navMenu();
        }
        const zoomMarked = ui.button({ label: t('model.zoom.marked'), icon: 'circle-dot', title: t('model.zoom.marked.hint'), 'data-model-zoom-marked': '', 'data-menu-id': 'zoom-marked', onClick: () => { if (plan) plan.fit(s.selected ? [s.selected] : []); else if (handle) handle.fit(handle.marked()); else if (!zoomDxfTo(s.selected)) fitAll(); } });
        // Lossa: the table over the view in a floating panel (ui/modes/bearbeta), from Visa rather than beside the tabs.
        const looseBtn = options.onLoose ? ui.button({ label: t('bearbeta.loose'), icon: 'external-link', title: t('bearbeta.loose.hint'), 'data-table-loose': '', 'data-menu-id': 'loose', onClick: () => options.onLoose() }) : null;
        head.groups = [
          { id: 'view', icon: 'eye', label: t('model.group.view'), tip: t('model.group.view.tip'), buttons: [zoomMarked, sectionBtn, isolateBtn, ghostBtn, siteBtn, orthoBtn, navEl, looseBtn] },
          isDxf() ? null : { id: 'review', icon: 'circle-check', label: t('model.group.review'), tip: t('model.group.review.tip'), buttons: [
            bcfShown() ? toggle({ label: t('issues.title'), icon: 'message-square', title: t('issues.button.hint'), 'data-model-issues-toggle': '', 'data-menu-id': 'issues', onClick: toggleIssues }, () => !!issues) : null,
            toggle({ label: t('compare.button'), icon: 'history', title: t('compare.button.hint'), 'data-model-compare-toggle': '', 'data-menu-id': 'compare', onClick: toggleCompare }, () => !!compare),
            ui.button({ label: t('controlplan.new'), icon: 'square-check', title: t('controlplan.new.hint'), 'data-model-control-point': '', 'data-menu-id': 'control-point', onClick: () => newControlPoint().catch(fail) }),
            ui.button({ label: t('model.open.kontrollera'), icon: 'list-checks', title: t('model.open.kontrollera.tip'), 'data-model-open-kontrollera': '', 'data-menu-id': 'kontrollera', onClick: () => { store.set({ selectedId: ds.id }); shell.activate('kontrollera'); } })] },
          { id: 'data', icon: 'database', label: t('model.group.data'), tip: t('model.group.data.tip'), buttons: [
            isDxf() ? null : toggle({ label: t('place.button'), icon: 'map-pin', title: t('place.button.hint'), 'data-model-place-toggle': '', 'data-menu-id': 'place', onClick: togglePlacing }, () => !!placing),
            isDxf() ? null : toggle({ label: t('model.phases.button'), icon: 'list-ordered', title: t('model.phases.button.hint'), 'data-model-phases-toggle': '', 'data-menu-id': 'phases', onClick: togglePhases }, () => !!phasesPanel),
            isDxf() ? null : ui.button({ label: t('model.plan.underlays'), icon: 'image', title: t('model.head.underlays.tip'), 'data-model-underlays': '', 'data-menu-id': 'underlays', onClick: openUnderlays }),
            classify, useBtn, isDxf() ? null : sheetMenu(),
            ui.button({ label: t('viz.save.as.chart'), icon: 'chart-column', title: t('model.chart.save.hint'), 'data-menu-id': 'chart', onClick: saveChart }),
            isDxf() ? null : ui.button({ label: t('model.drawings'), icon: 'file-output', title: t('model.drawings.tip'), 'data-model-drawings': '', 'data-menu-id': 'drawings', onClick: () => { store.set({ selectedId: ds.id, openModelDrawings: { datasetId: ds.id } }); shell.activate('visualisera'); } }),
            options.onActions && !isDxf() ? ui.button({ label: t('bearbeta.actions'), icon: 'sparkles', title: t('model.actions.hint'), 'data-model-actions': '', 'data-menu-id': 'actions', onClick: () => options.onActions() }) : null,
            options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', title: t('model.table.hint'), 'data-menu-id': 'table', onClick: options.onTable })] },
        ].filter(Boolean).map((g) => Object.assign(g, { buttons: g.buttons.filter(Boolean) }));
        const groupEls = head.groups.flatMap((g) => {
          const btn = /** @type {any} */ (h('dm-menu-button', { label: g.label, icon: g.icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: g.tip, 'data-model-group': g.id }));
          btn.items = () => menuMod.itemsOf(g.buttons);
          // The group's buttons stay in the page, out of sight: their hooks, states and handlers are the menu's.
          return [btn, h('div', { hidden: true, 'data-model-group-items': g.id }, ...g.buttons)];
        });
        // Fråga AI at the top of the inspector, one slim row over the tool's options (B-150); the AI panel opens under it.
        aiRow = isDxf() ? null : h('div', { class: 'dm-row-wrap dm-model-ai-row', 'data-model-ai-row': '' },
          toggle({ label: t('ai.button'), icon: 'cpu', size: 'sm', variant: 'ghost', title: t('ai.button.hint'), 'data-model-ai-toggle': '', 'data-menu-id': 'ai', onClick: toggleAi }, () => aiShown));
        // Visning och filter in the inspector (F585 d): Färga efter, the filters and the search.
        filterEl = h('div', { class: 'dm-stack-sm dm-model-filters', role: 'group', 'aria-label': t('model.controls'), 'data-model-controls': '' }, ...[head.color, selects, search].flat().filter(Boolean));
        if (!dxfView) ensureTools();
        // The view bar under the view and the drawing; the drawing keeps its own keys (the bar then answers none of them).
        barEl = viewBar.create({ actions: {}, target: dxfView ? null : host, label: t('viewbar.label'), lead: modelTools ? [modelTools.strip] : [], trail: groupEls,
          state: () => ({ mode: s.boxMode ? 'box' : 'select', many: s.many, chosen: (handle ? handle.marked().length : (s.selected ? 1 : 0)) + (s.boxMode ? 1 : 0) }) });
        if (headFit) headFit.disconnect();
        const headEl = viewBar.head({ icon: 'box', title: dataset.name, tabs: options.tabs ? options.tabs({ loose: false }) : null, badges: [t(dxfView ? 'model.entities.n' : 'model.elements.n', { n: i18n.formatNumber(dxfView ? (dataset.rowCount || 0) : (facts().elements || 0)) })],
          actions: [], attrs: { class: 'dm-model-head', 'data-model-head': '' } });
        headFit = fitTitle(headEl, dataset.name);
        replace(slots.center, viewBar.frame({ attrs: { 'data-model-frame': '' },
          head: headEl,
          body: h('div', { class: 'dm-model-layout dm-center-fill dm-model-split', 'data-model-split': '' }, h('div', { class: 'dm-model-pane', 'data-model-pane': '' }, host, planHost, dockEl, barEl),
            ...(dxfView ? [] : structureParts())) }));
        showStructure();
        mountTools();
        syncHead();
        renderInspector();
        if (dxfView) await drawDxf(my); else await drawIfc(my);
        // 2D asked for by the tabs: the storey the tools model on, in plan.
        if (s.view === '2d' && !s.plan && my === seq) await showPlan(planKey());
      }

      /**
       * The issues from the CDE, in the inspector; the same panel until the dataset changes. The panel is part of the group 'families'
       * (src/boot.js): once that is loaded it opens at once, the first time it opens when the group has loaded, unless the view moved on.
       */
      function openIssues() {
        if (issues) return;
        const id = ds.id;
        let later = false;
        D.ensure(['families'], () => {
          if (issues || !slots || !ds || ds.id !== id) return;
          createIssues();
          if (later) renderInspector();
        }).catch((err) => shell.log(String((err && err.message) || err), 'error'));
        later = true;
      }
      function createIssues() {
        issues = D.require('ui/bearbeta/model-issues').create(ctx, ds, {
          select: (ids, fit) => { if (handle) handle.select(ids, { fit }); if (barEl) barEl.sync(); },
          camera: (vp) => { if (handle) return handle.setViewpoint(vp); s.pendingViewpoint = vp; return true; },
          view: bcfView,
          lines: () => (modelTools ? modelTools.measureLines() : []),
          showLines: (lines) => { if (handle && handle.setLines) handle.setLines(lines || []); },
          png: () => (handle ? handle.png() : ''),
          marked: () => (handle ? handle.marked() : (s.selected ? [s.selected] : [])),
          // The issues colour the model only while Färg efter is Ärenden (or nothing), and their own switch moves the choice there.
          setColors: (groups) => { if (handle && (s.colorBy === 'issues' || !s.colorBy)) handle.setColors(groups || []); },
          colored: (on) => { if (on || s.colorBy === 'issues') setColorBy(on ? 'issues' : ''); },
          bounds: boundsOf,
          pictures: picturesOf,
        });
        if (s.colorBy === 'issues') issues.setColored(true);
        issues.start().catch((err) => shell.log(String((err && err.message) || err), 'error'));
      }
      /** The 3D view's camera for BCF: also in the model's own coordinates, so that other clients put it where the view had it. */
      function bcfView() {
        if (!handle) return null;
        const v = handle.view();
        return Object.assign(v, { fov: handle.camera && handle.camera.fov ? handle.camera.fov : 45, aspect: handle.camera ? Math.round(handle.camera.aspect * 100) / 100 : 1.6 }, handle.toIfc ? { ifc: { position: handle.toIfc(v.position), target: handle.toIfc(v.target) } } : {});
      }
      /** Kontrollpunkt: a point of the control plan from what is marked and the view (ui/kinds/control-plan). */
      async function newControlPoint() {
        if (!ds || !handle) return null;
        return controlPlan.newPoint(ctx, ds, { view: bcfView, png: () => (handle ? handle.png() : ''), marked: () => (handle ? handle.marked() : (s.selected ? [s.selected] : [])) });
      }
      /**
       * Färg efter (G8, That Open's lenses): the elements coloured by their status (data/model-status, T5), by a column of the element
       * table (class, storey, material, classification) or by the issues (their panel opens and colours, BCF), with the palette's
       * colours and a legend in the inspector. Nothing in the model changes. With none, the issues' colours come back when their panel
       * shows them.
       */
      async function applyColors() {
        const by = s.colorBy; const id = ds && ds.id;
        if (!by || by === 'issues' || !id || isDxf()) { s.colorLegend = []; if (handle) handle.setColors(issues && issues.currentColors ? issues.currentColors() : []); return; }
        const out = by === 'status' ? await modelStatus.of(id) : await modelStatus.byColumn(id, /** @type {any} */ (by));
        if (s.colorBy !== by || !ds || ds.id !== id) return;
        s.colorLegend = out.legend.map((l) => ({ key: String(/** @type {any} */ (l).status || /** @type {any} */ (l).value), color: l.color, n: l.n, other: !!(/** @type {any} */ (l).other) }));
        if (handle && !(s.preview && (s.preview.bytes || s.preview.colors))) handle.setColors(out.groups);
      }
      /** The choices of Färg efter: Ärenden only where the issues show (platform/tier). */
      /** The words of a colour mode: Färga efter status keeps its old key. @param {string} by */
      const colorKey = (by) => (!by ? 'model.color.off' : by === 'status' ? 'model.status.colors' : 'model.color.' + by);
      const colorChoices = () => ['', 'status', 'class', 'storey', 'material', 'classification'].concat(bcfShown() ? ['issues'] : []);
      /** Färg efter in the head: one choice among the colour modes. */
      function colorSelect() {
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.color'), inline: true, title: t('model.color.hint'), 'data-model-color': '' }));
        sel.options = colorChoices().map((v) => ({ value: v, label: t(colorKey(v)) }));
        sel.value = s.colorBy;
        sel.addEventListener('change', () => setColorBy(sel.value));
        return sel;
      }
      /**
       * A colour mode chosen (from the head, or from the issues panel's own switch): the issues panel opens for Ärenden and stops
       * colouring for the others; the legend is drawn again. @param {string} by
       */
      function setColorBy(by) {
        const next = colorChoices().includes(by) ? by : '';
        const was = s.colorBy;
        s.colorBy = next;
        if (head.color && head.color.value !== next) head.color.value = next;
        if (was === 'issues' && next !== 'issues' && issues && issues.state.colored) issues.setColored(false);
        if (next === 'issues') { if (issues) { if (!issues.state.colored) issues.setColored(true); } else openIssues(); }
        return applyColors().then(() => renderInspector()).catch((err) => shell.log(String((err && err.message) || err), 'error'));
      }
      /** The toggles of the bar's menus and Fråga AI pressed or not, as the view stands. */
      function syncHead() {
        for (const [b, on] of head.toggles) { const v = String(!!on()); if (b.getAttribute('pressed') !== v) b.setAttribute('pressed', v); }
      }
      /** Underlag in the group Data: the line of underlays under the storey in plan opened; in 3D, the plan of the lowest storey first. */
      async function openUnderlays() {
        if (!s.plan) {
          const first = storeyKeys()[0];
          if (!first) { ui.toast.show(t('model.head.underlays.none'), { kind: 'info' }); return; }
          await showPlan(first.key);
        }
        const btn = /** @type {any} */ (await new Promise((resolve) => {
          const t0 = performance.now();
          const look = () => { const b = planHost && planHost.querySelector('[data-plan-underlays-toggle]'); if (b || performance.now() - t0 > 5000) resolve(b); else setTimeout(look, 50); };
          look();
        }));
        if (!btn) return;
        if (btn.getAttribute('aria-expanded') !== 'true' && btn.btn) btn.btn.click();
        const now = planHost && planHost.querySelector('[data-plan-underlays-toggle]');
        if (now) { now.scrollIntoView({ block: 'nearest' }); const b = /** @type {any} */ (now).btn; if (b) b.focus(); }
      }
      /** Detaljnivå: the smallest parts left out by the graphics card (viz/model-draw setDetail, PLAN AJ); null when the model cannot. */
      function detailPart() {
        if (!handle || !handle.detail || handle.detail() === null) return null;
        const sel = /** @type {any} */ (h('dm-select', { label: t('model.detail'), title: t('model.detail.help'), 'data-model-detail-select': '' }));
        sel.options = ['all', 'fewer', 'coarse'].map((v) => ({ value: v, label: t('model.detail.' + v) }));
        const now = handle.detail();
        sel.value = typeof now === 'string' ? now : 'all';
        sel.addEventListener('change', () => { if (handle) handle.setDetail(sel.value); });
        return sel;
      }
      /**
       * Geometri: web-ifc or IfcOpenShell makes the triangles (viz/model-draw setGeometry, IB-02), for this session; the view is
       * drawn again. IfcOpenShell starts Python, which happens only here, on the person's choice.
       */
      function geometryPart() {
        const sel = /** @type {any} */ (h('dm-select', { label: t('model.geometry'), title: t('model.geometry.help'), 'data-model-geometry-select': '' }));
        sel.options = ['webifc', 'ifcopenshell'].map((v) => ({ value: v, label: t('model.geometry.' + v) }));
        sel.value = draw.geometryOf(ds.id);
        sel.addEventListener('change', () => {
          draw.setGeometry(ds.id, sel.value);
          if (handle) { s.lastView = handle.view(); handle.destroy(); handle = null; }
          drawIfc(++seq).then(() => renderInspector()).catch((err) => shell.log(String((err && err.message) || err), 'error'));
        });
        const failed = handle && handle.info && handle.info.failed ? handle.info.failed : 0;
        return h('div', { class: 'dm-stack-xs' }, sel, failed ? h('p', { class: 'dm-help dm-xs', 'data-model-geometry-failed': '', text: t('model.geometry.failed', { n: failed }) }) : null);
      }
      /** The legend of Färg efter in the inspector (G8): a swatch and the count per value; Ärenden has its own in the issues panel. */
      function colorPart() {
        if (!s.colorBy || s.colorBy === 'issues') return null;
        const by = s.colorBy;
        const labelOf = (l) => (l.other ? t('model.color.other', { n: i18n.formatNumber(Number(l.key)) }) : by === 'status' && i18n.has('model.status.' + l.key) ? t('model.status.' + l.key) : l.key);
        return h('div', { class: 'dm-stack-xs', 'data-model-color-legend': by }, h('h4', { text: t(colorKey(by)) }),
          s.colorLegend.length ? h('ul', { class: 'dm-model-issues-legend dm-row-wrap' }, s.colorLegend.map((l) => {
            const swatch = h('span', { class: 'dm-legend-swatch' }); swatch.style.background = l.color;
            return h('li', Object.assign({ class: 'dm-small', 'data-model-color-value': l.other ? '' : l.key }, by === 'status' && !l.other ? { 'data-model-status': l.key } : {}), swatch, h('span', { text: `${labelOf(l)} (${i18n.formatNumber(l.n)})` }));
          })) : h('p', { class: 'dm-help dm-xs', 'data-model-color-none': '', text: t('model.color.none.' + by) }));
      }
      function toggleIssues() {
        if (issues) { issues.destroy(); issues = null; if (s.colorBy === 'issues') setColorBy(''); else if (handle && !s.colorBy) handle.setColors([]); } else openIssues();
        renderInspector();
      }
      /**
       * The change set's preview from the AI panel: the candidate file drawn instead of the model with its colours, or only colours on
       * the model (no redraw), or nothing. The dataset is untouched; an approved change set reaches the view as a new version.
       * @param {{bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>}|null} preview
       */
      async function setPreview(preview) {
        const hadBytes = !!(s.preview && s.preview.bytes);
        s.preview = preview || null;
        if (isDxf() || !host) return;
        if (!hadBytes && !(preview && preview.bytes)) {
          if (preview && preview.colors) { if (handle) handle.setColors(preview.colors); } else applyColors().catch((err) => D.log('model-view', err));
          return;
        }
        if (handle) { handle.destroy(); handle = null; }
        await drawIfc(++seq);
      }
      /** The panel Fråga AI om modellen, in the inspector; the elements of an answer are marked through data/selection. */
      function toggleAi() {
        // Closing the AI leaves the tools and the card Ändringar with its steps.
        if (aiShown) { aiShown = false; dropSession(); renderInspector(); return; }
        // The panel is a group of scripts of its own (src/boot.js), created at once when it is loaded already.
        D.ensure(['ai'], () => {
          if (aiShown || !slots || !ds) return;
          session('ask');
          aiShown = true;
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The model's own types (data/type-library), for the modelling tools beside the change set's: a type made and approved stays to choose. */
      let modelTypes = /** @type {any[]} */ ([]);
      let modelTypesFor = '';
      /** The model's terrains (IfcGeographicElement) and the names of its buildings (IfcBuilding), for the site's tools (K5). */
      let modelTerrains = /** @type {Array<{id: number, name: string|null}>} */ ([]);
      let modelBuildings = /** @type {string[]|null} */ (null);
      /** The model's existing buildings (create_existing_building's volumes, named as their buildings), by STEP id, for Behåll. */
      let modelExisting = /** @type {number[]} */ ([]);
      /** The building each of the model's storeys is in, by the storey's STEP id (IfcRelAggregates), when the model has buildings. */
      let storeyBuildings = /** @type {Map<number, string>} */ (new Map());
      /** The model's file as text, its start (HEAD bytes), for its place on the map and its buildings. */
      async function modelHead() {
        const file = ds ? await model.original(ds.id) : null;
        return file && file.bytes ? new TextDecoder('latin1').decode(file.bytes.subarray(0, Math.min(file.bytes.length, HEAD))) : '';
      }
      /**
       * The model's terrains and buildings read for the site's tools (K5): Skär terrängen lists the terrains, Ny våning the
       * buildings when there are more than one. The tools are drawn again when they change.
       */
      function loadModelSite() {
        if (!ds || isDxf()) return;
        const id = ds.id;
        quietly((async () => {
          const rows = await model.rowsOf(id, "select id, namn from data where typ = 'IfcGeographicElement'");
          const text = await modelHead();
          if (!ds || ds.id !== id) return;
          modelTerrains = rows.map((r) => ({ id: Number(r.id), name: r.namn ? String(r.namn) : null }));
          // IfcBuilding's Name is its third attribute; a building without one is left out.
          const named = Array.from(text.matchAll(/#(\d+)\s*=\s*IFCBUILDING\s*\(\s*'[^']*'\s*,\s*[^,]*,\s*'((?:[^']|'')*)'/gi), (m) => [Number(m[1]), m[2].replace(/''/g, "'")]);
          modelBuildings = named.map((x) => x[1]);
          // The storeys each building aggregates, so that two buildings' storeys of one name are told apart (building/storey).
          const byId = new Map(named);
          const next = new Map();
          for (const m of text.matchAll(/=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*\(([^)]*)\)\s*\)\s*;/gi)) {
            const b = byId.get(Number(m[1]));
            if (b !== undefined) for (const r of m[2].split(',')) { const id = Number(r.trim().replace('#', '')); if (id) next.set(id, b); }
          }
          storeyBuildings = next;
          // The storey menu names them as the tools do once the buildings are known (building/storey).
          if (next.size && modelTools) modelTools.render();
          // The volumes of existing buildings (core 1.34.0 names each as its building), whose footprints Skär terrängen may keep.
          const names = new Set(modelBuildings.map((x) => x.trim().toLowerCase()));
          const proxies = await model.rowsOf(id, "select id, namn from data where typ = 'IfcBuildingElementProxy'");
          if (!ds || ds.id !== id) return;
          modelExisting = proxies.filter((r) => r.namn && names.has(String(r.namn).trim().toLowerCase())).map((r) => Number(r.id));
          if (modelTools) modelTools.render();
        })());
      }
      /** Reads the model's types again while the tools are open (the library caches them by version, and a large model is read only then) and draws the tools again when they changed. */
      function loadModelTypes() {
        if (!ds || isDxf() || !D.has('data/type-library')) return;
        const id = ds.id;
        D.require('data/type-library').typesOf(id).then((list) => {
          if (!ds || ds.id !== id) return;
          const next = list.filter((x) => x.kind && x.guid).map((x) => ({ ref: x.guid, kind: x.kind === 'roof' ? 'slab' : x.kind, name: x.name || null,
            width: Array.isArray(x.layers) && x.layers.length ? x.layers.reduce((sum, l) => sum + (Number(l.thickness) || 0), 0) : null, predefined: x.predefinedType || null, profile: x.profile || null, model: true }));
          const key = (l) => l.map((x) => `${x.ref}|${x.name}`).join(',');
          if (key(next) === key(modelTypes)) return;
          modelTypes = next;
          if (modelTools) modelTools.render();
        }).catch((err) => console.warn('model types', err));
      }
      /**
       * The program that wrote the file, from FILE_NAME's originating system: the validation service's form "organisation - program -
       * version" without the organisation when it is the program's own name ("Dataspatium - Dataspatium - 0.7.0" is Dataspatium 0.7.0).
       * @param {string} text
       */
      function programOf(text) {
        const parts = String(text).split(' - ');
        return parts.length === 3 && parts[0].trim() === parts[1].trim() ? `${parts[1].trim()} ${parts[2].trim()}` : String(text);
      }
      /**
       * A type the change set makes for the modelling tools' list of types: its define_type steps, and its append_type steps with
       * the kind and name of the type in its library (data/type-library, once the library has been read). @param {any} op
       */
      function typeOfStep(op) {
        if (op.tool === 'define_type') return { ref: op.ref, kind: op.kind, name: op.name || null, width: op.width || null, profile: op.profile ? op.profile.profile : null, predefined: op.predefined_type || null };
        if (op.tool !== 'append_type' || !op.ref || !D.has('data/type-library')) return null;
        const found = D.require('data/type-library').typeIn(op.library, op.type);
        return found && found.kind ? { ref: op.ref, kind: found.kind === 'roof' ? 'slab' : found.kind, name: found.name || null, width: null } : null;
      }
      /**
       * A step of the tools into the change set (F191 a): the session made with the first step (F585 d: no Modellera), the AI turned
       * to Ändra when it only answered. The session is the AI's group (src/boot.js), loaded when a tool is chosen; a click before it
       * has come says so. @param {string} name @param {any} args
       */
      function toolAdd(name, args) {
        if (!D.has('ui/bearbeta/ai-panel')) { D.ensure(['ai']).catch((err) => ctx.shell.partFailed(err)); return { error: t('model.edit.loading') }; }
        if (ai && ai.state.mode !== 'change' && ai.state.mode !== 'build') ai.setMode('change');
        const out = session('change').add(name, args);
        dropSession();
        return out;
      }
      /** A tool chosen or let go: the AI's group loaded for its steps, and the inspector drawn with its options at the top. */
      function onTool(tool) {
        // The first tool reads what it needs: the AI's group, the model's types and the storeys' plans for snapping in 3D.
        if (tool && !s.toolWas) { D.ensure(['ai']).catch((err) => ctx.shell.partFailed(err)); loadModelTypes(); readPlanForSnapping(); }
        // A tool chosen afresh folds the lower sections again; one opened by hand meanwhile stays open until the tool is let go.
        if (tool && !s.toolWas) s.toolFolds = {};
        s.toolWas = tool || '';
        renderInspector();
      }
      /**
       * The modelling tools (ui/bearbeta/model-tools), made with the view of an IFC model and always in its bar (F585 d); their
       * steps go into the session's change set. @returns {any}
       */
      function ensureTools() {
        if (modelTools || !ds || isDxf()) return modelTools;
        modelTools = D.require('ui/bearbeta/model-tools').create({ handle: () => plan || handle, storeys: () => D.require('ui/bearbeta/model-tools').withPlanned((facts().storeys || []).map((x) => (storeyBuildings.has(Number(x.id)) ? Object.assign({}, x, { building: storeyBuildings.get(Number(x.id)) }) : x)), ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [], modelBuildings && modelBuildings.length ? modelBuildings[0] : undefined), add: toolAdd,
          onStorey: (name) => { if (s.plan && name !== s.plan) showPlan(name); },
          onTool,
          actions: { plan: (name) => showPlan(name), batch: openBatch, phases: togglePhases },
          types: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []).map(typeOfStep).filter(Boolean).concat(modelTypes),
          // In plan the marked are the plan's own choice (a whole without a body of its own too); in 3D the view's.
          datasetId: () => (ds ? ds.id : null), marked: () => (plan ? s.picked.slice() : handle ? handle.marked() : (s.selected ? [s.selected] : [])), setMarked: keepMarked, onFetch: () => ctx.shell.activate('inhamta'),
          overlay: () => (slots ? slots.center.querySelector('[data-model-pane]') : null),
          planOf: (name) => planStorey(s.planRead, name),
          // The site's tools (K5): the place on the map read anew on each use (an approved Placera på kartan counts at once).
          placement: async () => { const [planCheck] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check')]); return planCheck.placementOf(await modelHead()); },
          extent: siteExtent, terrains: () => modelTerrains, ops: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []),
          buildings: () => modelBuildings || (facts().building ? [facts().building] : []), footprints: existingFootprints, datasets: () => store.get().datasets || [] });
        if (s.plan) modelTools.setStorey(s.plan);
        if (modelBuildings === null) loadModelSite();
        return modelTools;
      }
      /**
       * The tools given to `then` (the command palette, G9, a handle grabbed), once the AI's group, which holds the change set, has
       * come. @param {(tools: any) => void} then
       */
      function withTools(then) {
        D.ensure(['ai'], () => {
          if (!slots || !ds || isDxf()) return;
          const tools = ensureTools();
          if (tools) { if (!s.planRead) readPlanForSnapping(); then(tools); }
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /**
       * The modelling tools in the command palette (Ctrl+K, G9): one command per tool, grouped as in the strip, which opens the tools
       * when they are closed and chooses the tool; none for a drawing (DXF) or with nothing shown.
       * @returns {Array<{id: string, label: string, hint: string, group: string, icon: string, keywords: string[], run: () => void}>}
       */
      function commands() {
        if (!ds || isDxf() || !slots) return [];
        const mt = D.require('ui/bearbeta/model-tools');
        const tools = mt.GROUPS.flatMap(([group, names]) => names.map((name) => ({
          id: 'model-tool:' + name, label: t('model.edit.palette', { tool: t('model.edit.tool.' + name) }), hint: t('model.edit.tool.' + name + '.tip'),
          group: t('palette.group.model'), icon: mt.ICONS[name], keywords: [t('model.edit.group.' + group), t('model.edit.tools')],
          run: () => withTools((tools) => { if (tools.state.tool !== name) tools.use(name); }),
        })));
        // The head's groups (G8) as commands too, "Visa: Snitt", so that each is found by its name (G9).
        const menuMod = D.require('ui/menu');
        const grouped = head.groups.flatMap((g) => menuMod.itemsOf(g.buttons).filter((it) => !it.separator && !it.disabled).map((it, i) => ({
          id: `model-head:${g.id}:${it.id || i}`, label: t('model.head.palette', { group: g.label, action: it.label }), hint: it.tip || '',
          group: t('palette.group.model'), icon: it.icon || 'box', keywords: [g.label], run: () => { if (it.onSelect) it.onSelect(); },
        })));
        // Välj lika for the element chosen (B-143: Söka's "select all instances" among the actions): the same class, type, material or storey.
        const similar = s.selected && facts().geometry !== 'server' ? [['class', 'model.similar.class'], ['type', 'model.similar.type'], ['material', 'model.similar.material'], ['container', 'model.similar.container']].map(([by, key]) => ({
          id: 'model-similar:' + by, label: t('model.head.palette', { group: t('model.similar'), action: t(key) }), hint: t('model.similar.tip'),
          group: t('palette.group.model'), icon: 'copy', keywords: [t('model.similar')], run: () => { selectSimilar(/** @type {any} */ (by)).catch((err) => shell.log(String((err && err.message) || err), 'error')); },
        })) : [];
        return tools.concat(grouped, similar);
      }
      /** The line that says what to do next at the bottom of the view's pane (F585 d). */
      function mountTools() {
        const pane = slots ? slots.center.querySelector('[data-model-pane]') : null;
        if (modelTools && pane && !isDxf() && modelTools.prompt.parentElement !== pane) { modelTools.mount(/** @type {HTMLElement} */ (pane)); modelTools.attach(); }
      }
      /**
       * The footprints of the model's existing buildings for Skär terrängen's Behåll (core 1.35.0): each volume's box in the 3D view, in
       * the project's plan (a turned building's box is a little larger than its footprint); none without the 3D view.
       * @returns {number[][][]}
       */
      function existingFootprints() {
        if (!handle || !handle.boundsIfc) return [];
        return modelExisting.map((id) => handle.boundsIfc([id])).filter((b) => b && b.min && b.max && !(b.min[0] === -1 && b.max[0] === 1 && b.min[1] === -1 && b.max[1] === 1) && b.max[0] > b.min[0] && b.max[1] > b.min[1])
          .map((b) => [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]]);
      }
      /**
       * The buildings' box in the project's coordinates for Terräng (K5): the 3D view's, else the outlines and axes of the storeys'
       * plans carried into the world by their planes; null when neither is read. @returns {{min: number[], max: number[]}|null}
       */
      function siteExtent() {
        const b = handle && handle.boundsIfc ? handle.boundsIfc(null) : null;
        if (b && b.min && b.max && b.min.every(Number.isFinite) && b.max.every(Number.isFinite)) return b;
        const mt = D.require('ui/bearbeta/model-tools');
        const lo = [Infinity, Infinity]; const hi = [-Infinity, -Infinity];
        for (const st of (s.planRead && s.planRead.storeys) || []) {
          const f = mt.frameOf(st);
          const pts = (st.outlines || []).flatMap((o) => (o.rings || []).flat()).concat((st.axes || []).flatMap((a) => a.pts || []));
          for (const q of pts) { const p = mt.fromStorey(f, q); lo[0] = Math.min(lo[0], p[0]); lo[1] = Math.min(lo[1], p[1]); hi[0] = Math.max(hi[0], p[0]); hi[1] = Math.max(hi[1], p[1]); }
        }
        return Number.isFinite(lo[0]) ? { min: lo, max: hi } : null;
      }
      /**
       * A handle grabbed in 3D (G7, viz/model-handles): the tools open on the wall's storey with Ändpunkter on that end, as in plan.
       * @param {number} id @param {string} end @param {{storey: any, axis: number[][]}} at
       */
      function grab3d(id, end, at) {
        withTools((tools) => { const k = storeyKeys().find((x) => x.id === Number(at.storey.id)); tools.setStorey(k ? k.key : String(at.storey.name)); tools.grab(id, at.axis, end); });
      }
      /**
       * The storeys' plans read for snapping in 3D (B-139), once, when the tools open in 3D and no storey has been shown in plan; the
       * tools read the storey's segments the first time they snap.
       */
      function readPlanForSnapping() {
        if (s.planRead || !ds || isDxf()) return;
        const id = ds.id;
        quietly((async () => {
          const bytes = s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(id)) || {}).bytes;
          if (!bytes || !ds || ds.id !== id || s.planRead) return;
          const read = await ifcStep.plan(bytes);
          if (!ds || ds.id !== id || s.planRead) return;
          s.planRead = read;
          if (modelTools) modelTools.replanned();
          // The handles of a wall chosen before the plan was read show at once.
          if (handle) handle.redraw();
        })());
      }
      /**
       * Ändra of the chosen element (phase 3 a): its fields under it in the inspector, read by Python, and its steps into Ändringar,
       * which then shows; the editor closes when they are in, when cancelled or when another element is chosen.
       */
      function openEditor(e) {
        D.ensure(['ai'], () => {
          if (!slots || !ds || s.selected !== Number(e.id)) return;
          closeEditor();
          editor = D.require('ui/bearbeta/element-edit').create({ datasetId: ds.id, element: { id: Number(e.id), typ: e.typ, namn: e.namn || null, guid: e.guid || null },
            add: (name, args) => session('change').add(name, args),
            onDone: () => { closeEditor(); renderInspector(); } });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Ändra de markerade: the marked elements' classes read, the editor under the list; its steps go to Ändringar. */
      function openBatch() {
        D.ensure(['ai'], async () => {
          if (!slots || !ds || s.picked.length < 2) return;
          closeBatch();
          const ids = s.picked.map(Number);
          const rows = await model.rowsOf(ds.id, `select id, typ from data where id in (${ids.join(',')})`);
          batch = D.require('ui/bearbeta/elements-batch').create({ datasetId: ds.id, elements: rows.map((r) => ({ id: Number(r.id), typ: String(r.typ || '') })),
            add: (name, args) => session('change').add(name, args),
            onDone: () => { closeBatch(); renderInspector(); } });
          batch.ids = ids.slice().sort((x, y) => x - y).join(',');
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /**
       * Faser (B3): the model's phases in the inspector, read by Python, with the marked elements (or the one chosen) to give them;
       * its steps go into Ändringar.
       */
      function togglePhases() {
        if (phasesPanel) { closePhases(); dropSession(); renderInspector(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || phasesPanel) return;
          phasesPanel = D.require('ui/bearbeta/phases-panel').create({ datasetId: ds.id,
            picked: () => (s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : []).map(Number),
            add: (name, args) => session('change').add(name, args),
            pending: () => (ai && ai.state ? ai.state.changeset.ops : []),
            onDone: () => renderInspector() });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /**
       * Placera på kartan (phase 3 c): the model's place given in the inspector, read from the file's start and the 3D view's extent,
       * and its step into Ändringar, which then shows; the panel closes when the step is in or when cancelled.
       */
      function togglePlacing() {
        if (placing) { closePlacing(); dropSession(); renderInspector(); return; }
        D.ensure(['ai', 'kontrollera'], () => {
          if (!slots || !ds || placing) return;
          const id = ds.id;
          placing = D.require('ui/bearbeta/place-map').create({ datasetId: id,
            text: async () => { const file = await model.original(id); return file ? new TextDecoder('latin1').decode(file.bytes.subarray(0, 4 * 1024 * 1024)) : ''; },
            bounds: () => (handle ? handle.boundsIfc(null) : null),
            datasets: () => ctx.store.get().datasets || [], onFetch: () => ctx.shell.activate('inhamta'),
            add: (name, args) => session('change').add(name, args),
            onDone: () => { closePlacing(); dropSession(); renderInspector(); } });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The box of drawn elements in the model's own coordinates, for the camera of a finding's viewpoint (F44 a); null when none is drawn. */
      function boundsOf(ids) {
        const drawn = handle && handle.meshes ? (ids || []).filter((id) => handle.meshes.stats.has(id)) : [];
        return drawn.length ? handle.boundsIfc(drawn) : null;
      }
      /** Pictures of the model from BCF viewpoints, drawn off screen, for the snapshots of the AI check's findings. */
      const picturesOf = (shots) => draw.pictures(ds.id, shots);
      /** The panel Jämför versioner, in the inspector; it colours the model or draws the other version through setPreview. */
      function toggleCompare() {
        if (compare) { compare.destroy(); compare = null; } else compare = D.require('ui/bearbeta/model-compare').create(ctx, ds, { preview: setPreview });
        syncHead();
        renderInspector();
      }
      function setIsolated(ids) {
        s.isolated = ids && ids.length ? ids.slice() : null;
        if (isolateBtn) isolateBtn.toggleAttribute('active', !!s.isolated);
      }
      /** Visa bara markerade: only the marked elements, with the view turning about them; again shows what the filter shows. */
      async function toggleIsolate() {
        if (!handle) return;
        if (s.isolated) {
          setIsolated(null);
          const where = whereSql();
          if (!where) handle.setVisible(null);
          else { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); if (handle) handle.setVisible(res[0] ? res[0].values.map((r) => Number(r[0])) : []); }
          handle.fit();
          return;
        }
        const ids = handle.marked();
        if (!ids.length) { ui.toast.show(t('model.isolate.none'), { kind: 'info' }); return; }
        setIsolated(ids);
        handle.setVisible(ids);
        handle.fit(ids);
      }
      /**
       * Vrid, Gå or Flyg: how the 3D view moves (viz/model-draw setNavigation), a menu in Visa; walking and flying take the keys of
       * the view. Off (disabled) in plan.
       */
      function navMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.nav'), icon: 'move', title: t('model.nav.hint'), 'data-model-nav': '' }));
        btn.items = () => {
          const now = handle && handle.navigation ? handle.navigation() : navMode;
          const off = !handle || !!plan;
          return [{ id: 'nav-title', separator: true, label: t('model.nav') }].concat(['orbit', 'walk', 'fly'].map((v) => ({ id: 'nav-' + v, label: t('model.nav.' + v), icon: 'move', checked: now === v, disabled: off, onSelect: () => setNavigation(v) })));
        };
        return btn;
      }
      /** @param {string} v orbit, walk or fly */
      function setNavigation(v) {
        if (!handle) return;
        navMode = v;
        handle.setNavigation(v);
        if (v !== 'orbit') {
          ui.toast.show(t('model.nav.' + v + '.keys'), { kind: 'info', timeout: 8000 });
          const canvas = host && host.querySelector('.dm-model-canvas');
          if (canvas) /** @type {HTMLElement} */ (canvas).focus({ preventScroll: true });
        }
      }
      /**
       * The model's storeys with the key each goes by in Vy and in the tools (model-tools storeyKey): its name, or building/storey
       * where storeys of two buildings share it (K5), once the buildings are read. @returns {Array<{key: string, id: number, name: string}>}
       */
      function storeyKeys() {
        const list = (facts().storeys || []).filter((x) => x && x.name).map((x) => (storeyBuildings.has(Number(x.id)) ? Object.assign({}, x, { building: storeyBuildings.get(Number(x.id)) }) : x));
        const mt = D.require('ui/bearbeta/model-tools');
        return list.map((x) => ({ key: mt.storeyKey(x, list), id: Number(x.id), name: String(x.name) }));
      }
      /** The storey of the plan read by its key (storeyKeys), else by its name. @param {any} read @param {string} key */
      function planStorey(read, key) {
        const k = storeyKeys().find((x) => x.key === key);
        const list = (read && read.storeys) || [];
        return (k ? list.find((x) => Number(x.id) === k.id) : null) || list.find((x) => x.name === key) || null;
      }
      /** The storey that 2D shows first: the one the tools model on, else the plan shown last, else the lowest. */
      function planKey() {
        const keys = storeyKeys();
        const tool = modelTools ? modelTools.state.storey : '';
        return (tool && keys.some((x) => x.key === tool) ? tool : '') || (keys[0] ? keys[0].key : '');
      }
      /** The tabs (ui/modes/bearbeta) show the part shown: 3D, 2D or Struktur. */
      function syncTabs() {
        const tabs = /** @type {any} */ (slots && slots.center.querySelector('[data-view-tabs]'));
        const want = 'model:' + s.view;
        if (tabs && tabs.active !== want && Array.isArray(tabs.tabs) && tabs.tabs.some((x) => x.id === want)) tabs.active = want;
      }
      /**
       * Shows a storey in plan (the tab 2D), or the 3D view again (''); the modelling tools follow to the view shown, and the tabs
       * with them. @param {string} name
       */
      function showPlan(name) {
        s.plan = name || '';
        if (s.plan) { s.view = '2d'; showStructure(); } else if (s.view === '2d') s.view = '3d';
        syncTabs();
        if (!s.plan) { planSeq++; closePlan(); return Promise.resolve(); }
        return quietly(drawPlan(seq));
      }
      /** Back to the 3D view: the plan goes, the 3D view's own buttons and its bar come back, and the tools work in 3D again. */
      function closePlan() {
        if (modelTools) modelTools.finish();
        if (plan) { plan.destroy(); plan = null; }
        if (planHost) { replace(planHost); planHost.hidden = true; }
        is3d(true);
        if (modelTools) modelTools.attach();
      }
      /**
       * Whether the 3D view shows: its box and the buttons that only it answers. The bar stays with the tools; its navigation moves
       * the plan while the plan shows. @param {boolean} on
       */
      function is3d(on) {
        if (host) host.hidden = !on;
        if (barEl) barEl.actions = on ? (actions3d || {}) : planActions();
        for (const el of [isolateBtn, sectionBtn, orthoBtn, navEl]) if (el) el.toggleAttribute('disabled', !on);
      }
      /** The view bar's navigation in plan: pan by a third, zoom, fit, give the plan the keys, and let go of the marked. */
      function planActions() {
        const view = () => (plan && plan.map ? plan.map.getView() : null);
        const pan = (fx, fy) => () => {
          const v = view(); const size = plan && plan.map.getSize(); const c = v && v.getCenter();
          if (v && size && c) v.setCenter([c[0] + fx * size[0] * v.getResolution(), c[1] + fy * size[1] * v.getResolution()]);
        };
        const zoom = (k) => () => { const v = view(); if (v && v.getResolution()) v.setResolution(v.getResolution() * k); };
        return { panLeft: pan(-1 / 3, 0), panRight: pan(1 / 3, 0), panUp: pan(0, 1 / 3), panDown: pan(0, -1 / 3), zoomIn: zoom(1 / 1.25), zoomOut: zoom(1.25),
          fit: () => { if (plan) plan.fit(); },
          select: () => { const el = planHost && /** @type {HTMLElement|null} */ (planHost.querySelector('.dm-model-plan-map')); if (el) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); } },
          deselect: () => selectElement(null, 'bar') };
      }
      /**
       * Draws the storey chosen in *Vy* in plan, from the preview's candidate when one is shown, else from the model's file: the axes
       * and outlines data/ifc-step reads, in the storey's own plane. A storey without them says so.
       * @param {number} my
       */
      async function drawPlan(my) {
        if (!planHost || !s.plan) return;
        const mine = ++planSeq;
        const stale = () => my !== seq || mine !== planSeq || !planHost || !s.plan;
        if (modelTools) modelTools.finish();
        if (plan) { plan.destroy(); plan = null; }
        planHost.hidden = false;
        is3d(false);
        replace(planHost, h('div', { class: 'dm-stack-sm dm-model-loading' }, h('dm-progress', { indeterminate: true, label: t('model.plan.loading') })));
        const bytes = s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(ds.id)) || {}).bytes;
        if (stale()) return;
        if (!bytes) { replace(planHost, h('p', { class: 'dm-error dm-small', text: t('model.err.nofile') })); return; }
        const read = await ifcStep.plan(bytes);
        if (stale()) return;
        s.planRead = read;
        if (modelTools) modelTools.replanned();
        const key = s.plan;
        const found = planStorey(read, key);
        // The view goes by the storey's key (building/storey where two buildings share its name), as the tools do.
        const storey = found ? Object.assign({}, found, { name: key }) : null;
        const unread = storey ? Object.values(storey.unread || {}).reduce((a, n) => a + Number(n || 0), 0) : 0;
        if (!storey || !((storey.axes || []).length || (storey.outlines || []).length)) {
          replace(planHost, h('p', { class: 'dm-help dm-small dm-model-plan-empty', 'data-model-plan-empty': '', text: t('model.plan.empty', { name: s.plan }) }));
        } else {
          const mapEl = h('div', { class: 'dm-model-plan-map', 'aria-label': t('model.plan.canvas', { name: storey.name }) });
          const underEl = h('div', { class: 'dm-row-wrap dm-model-plan-note', 'data-model-plan-under': '' });
          meterEl = h('div', { class: 'dm-row-wrap dm-model-plan-note', 'data-model-plan-meter': '' });
          // Underlag (K5): DXF drawings, pictures and PDF pages under the storey, kept in the model's _meta (ui/bearbeta/plan-underlays).
          const drawingsEl = h('div', { class: 'dm-stack-sm dm-model-plan-note dm-model-plan-underlays', 'data-model-plan-underlays': '' });
          replace(planHost, mapEl, unread ? h('p', { class: 'dm-help dm-xs dm-model-plan-note', 'data-model-plan-unread': '', text: t('model.plan.unread', { n: unread }) }) : null, underEl, drawingsEl, meterEl);
          // A handle at an end of the wall chosen opens the tools with Ändpunkter on that end (G7).
          // A part of a whole says that a second click chooses the whole, and the whole chosen says so (#4, as Bonsai and Revit).
          // Several under the click say that Tab chooses the next of them (#7): the first time, and at each Tab.
          const view = await olStorey.create(mapEl, storey, { onSelect: (id, how) => { void selectElement(id, 'plan'); if (how && (how.whole || how.part)) ui.toast.show(t(how.whole ? 'model.plan.whole' : 'model.plan.part'), { kind: 'info' }); else if (how && how.of && (how.of.i > 1 || !cycleTold)) { cycleTold = true; ui.toast.show(t('model.plan.cycle', how.of), { kind: 'info' }); } },
            onHandle: (id, end) => withTools((tools) => { if (plan) tools.grab(id, plan.axisOf(id), end); }) });
          if (stale() || s.plan !== key) { view.destroy(); return; }
          plan = view;
          if (s.selected) plan.select([s.selected]);
          drawDraft();
          drawUnderlay(bytes, underEl, () => stale() || s.plan !== key);
          planUnderlays.create(ctx, { view, datasetId: ds.id, storey: key, el: drawingsEl, datasets: () => store.get().datasets || [] });
        }
        if (modelTools) { modelTools.setStorey(s.plan); modelTools.attach(); }
      }
      /**
       * The plan at the model's place under the storey (PLAN 25 step 8 P1 b, data/plan-underlay): a detailed plan or area
       * regulations that hold the place, else the comprehensive plan's areas near it, with a line that names the plan and a button
       * that hides or shows it. A model not on the map, or a place no plan of the workspace is near, has none. The workspace's map
       * layers chosen in the line (P1 e, data/site-layers: property boundaries and existing buildings fetched in Inhämta) are drawn
       * with the plan, each with its source's accuracy, and snapped to as the plan is.
       * @param {Uint8Array} bytes the model's file @param {HTMLElement} el the line @param {() => boolean} stale
       */
      async function drawUnderlay(bytes, el, stale) {
        let got = null; let place = null; let layersMod = null; let candidates = [];
        try {
          // The plans and the georeference are read by the group Kontrollera, loaded the first time a storey is shown in plan.
          const [planCheck, planUnderlay, siteLayers] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check'), D.require('data/plan-underlay'), D.require('data/site-layers')]);
          layersMod = siteLayers;
          place = planCheck.placementOf(new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, HEAD))));
          got = await planUnderlay.underlayOf(ds.id, place, store.get().datasets || []);
          if (got) candidates = await siteLayers.candidatesIn(store.get().datasets || []);
        } catch (err) { D.log('model-view', err); }
        if (stale() || !plan) return;
        s.under = got;
        measureSoon();
        const mine = ds.id;
        const accuracyText = (a) => {
          if (!a) return t('model.plan.layer.accuracy.none');
          if (a.min !== null) return t(a.min === a.max ? 'model.plan.layer.accuracy.one' : 'model.plan.layer.accuracy.range', { column: a.column, min: i18n.formatNumber(a.min), max: i18n.formatNumber(a.max) });
          return a.words.length ? t('model.plan.layer.accuracy.words', { column: a.column, values: a.words.join(', ') }) : t('model.plan.layer.accuracy.none');
        };
        const show = () => {
          if (!plan) return;
          const on = !!(got && got.items.length) && s.underOn;
          const layers = Array.from(s.siteLayers.values());
          plan.setUnderlay((on ? got.items : []).concat(s.underOn ? layers.flatMap((l) => l.items) : []));
          if (!got) { replace(el); return; }
          const parts = [];
          const p = got.plan;
          if (got.items.length && p) {
            const name = [p.namn || p.name, p.beteckning && p.beteckning !== p.namn ? `(${p.beteckning})` : ''].filter(Boolean).join(' ');
            parts.push(h('span', { class: 'dm-help dm-xs', text: t(p.slag === 'oversiktsplan' ? 'model.plan.under.overview' : 'model.plan.under', { plan: name }) }));
            // A proposal under the storey is said to be one (F517 a).
            if (got.basis === 'forslag') parts.push(h('span', { class: 'dm-warn dm-xs', 'data-model-plan-proposal': '', text: t('model.plan.proposal') }));
          }
          for (const l of layers) {
            parts.push(h('span', { class: 'dm-help dm-xs', 'data-model-plan-layer': l.id, 'data-model-plan-layer-kind': l.kind, text: t('model.plan.layer', { name: l.name, n: i18n.formatNumber(l.rows) }) + ' ' + accuracyText(l.accuracy) + (l.truncated ? ' ' + t('model.plan.layer.truncated', { n: i18n.formatNumber(l.items.length) }) : '') }),
              ui.button({ label: t('model.plan.layer.remove', { name: l.name }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.plan.layer.remove', { name: l.name }), 'data-model-plan-layer-remove': l.id, onClick: () => { s.siteLayers.delete(l.id); show(); } }));
          }
          if ((got.items.length && p) || layers.length) parts.push(ui.button({ label: t(s.underOn ? 'model.plan.under.hide' : 'model.plan.under.show'), size: 'sm', variant: 'ghost', title: t(s.underOn ? 'model.plan.under.hide.tip' : 'model.plan.under.show.tip'), 'data-model-plan-under-toggle': '', onClick: () => { s.underOn = !s.underOn; show(); } }));
          const free = candidates.filter((c) => !s.siteLayers.has(c.id));
          if (free.length) {
            const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.plan.layer.add'), inline: true, title: t('model.plan.layer.add.hint'), 'data-model-plan-layer-add': '' }));
            sel.options = [{ value: '', label: t('model.plan.layer.add') }].concat(free.map((c) => ({ value: c.id, label: c.name })));
            sel.value = '';
            sel.addEventListener('change', async () => {
              const id = sel.value;
              if (!id || !layersMod || !place) return;
              try {
                const layer = await layersMod.layerOf(id, place);
                if (!plan || ds.id !== mine) return;
                if (!layer || !layer.items.length) { ui.toast.show(t('model.plan.layer.empty'), { kind: 'warn' }); show(); return; }
                s.siteLayers.set(id, layer);
              } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
              show();
            });
            parts.push(sel);
          } else if (!layers.length) parts.push(h('span', { class: 'dm-help dm-xs', 'data-model-plan-layer-none': '', text: t('model.plan.layer.none') }));
          replace(el, ...parts);
        };
        show();
      }
      /** The meter measured again a moment after the last change of the draft, so that drawing a wall stays smooth. */
      function measureSoon() {
        clearTimeout(meterTimer);
        meterTimer = setTimeout(() => { measure().catch((err) => D.log('model-view', err)); }, 300);
      }
      /**
       * The building right meter under the plan (PLAN 25 step 8 P1 c, data/plan-meter): the model with the walls and slabs of the
       * change set not yet previewed, its building area and height with the plan's limits, whether it stands on prickmark or off
       * kvartersmark, and the least distances to the plan's boundary and to prickmark. Measured as the card Pröva mot detaljplanen
       * measures, against the detailed plan or area regulations under the storey; without one the numbers stand without limits. A
       * model not on the map has no meter.
       */
      async function measure() {
        const el = meterEl; const mine = ++meterSeq;
        if (!el || !plan || !s.under) { if (el) replace(el); return; }
        const p = s.under.plan;
        const planId = p && p.slag !== 'oversiktsplan' ? p.id : null;
        const ops = !(s.preview && s.preview.bytes) && ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [];
        let got = null;
        try {
          const meter = await D.ensure(['kontrollera'], () => D.require('data/plan-meter'));
          got = await meter.measure(ds.id, planId, { ops, storeys: (s.planRead && s.planRead.storeys) || [] });
        } catch (err) { D.log('model-view', err); }
        if (mine !== meterSeq || el !== meterEl) return;
        /** @type {any} */ (el)._dmMeter = got;
        if (!got) { replace(el); return; }
        const m = got.summary;
        const n = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
        const item = (key, text, failed) => h('span', { class: failed ? 'dm-error dm-xs' : 'dm-help dm-xs', ['data-model-plan-meter-' + key]: failed ? 'fail' : m[key] && m[key].status ? m[key].status : '', text });
        const items = [
          item('area', t(m.area.limit === null ? 'model.plan.meter.area' : 'model.plan.meter.area.limit', { value: n(m.area.value, 0), limit: n(m.area.limit, 0) }), m.area.status === 'fail'),
          item('height', t(m.height.limit === null ? 'model.plan.meter.height' : 'model.plan.meter.height.limit', { value: n(m.height.value), limit: n(m.height.limit) }), m.height.status === 'fail'),
          m.placed && m.placed !== 'ok' ? item('placed', t('model.plan.meter.placed.' + m.placed), true) : null,
          m.boundary !== null ? item('boundary', t('model.plan.meter.boundary', { value: n(m.boundary) }), false) : null,
          m.prick !== null && m.placed !== 'prick' ? item('prick', t('model.plan.meter.prick', { value: n(m.prick) }), false) : null,
        ];
        replace(el, h('strong', { class: 'dm-xs', text: t('model.plan.meter') }), ...items,
          h('span', { class: 'dm-help dm-xs', 'data-model-plan-meter-note': '', text: [planId ? '' : t('model.plan.meter.noplan'), got.drafted ? t('model.plan.meter.drafted', { n: got.drafted }) : ''].filter(Boolean).join(' ') }));
      }
      /**
       * The steps of the change set on the storey in plan, drawn in JS before the core previews them (phase 2 b, viz/ol-storey
       * `draftOf`): a wall along its axis as thick as given, a slab by its outline, a beam, a stud or a column by its footprint, a room
       * by its point and number. A shown preview has them in its candidate already, so then there is no draft.
       */
      function drawDraft() {
        if (!plan) return;
        const ops = !(s.preview && s.preview.bytes) && ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [];
        const storeys = (facts().storeys || []).filter((x) => x && x.name);
        const lowest = storeys.slice().sort((a, b) => (Number(a.elevation) || 0) - (Number(b.elevation) || 0))[0];
        const on = (op) => (op.storey || (lowest && lowest.name)) === plan.name;
        // The site's steps (K5) lie in the project's plan, under every storey: existing buildings, property lines and cuts.
        plan.setDraft(ops.filter((op) => on(op) || olStorey.SITE_TOOLS.includes(op.tool)).flatMap((op) => olStorey.draftOf(op, plan.toPlan)));
        if (s.under) measureSoon();
      }
      /** Planen på platsen: on and off, in the 3D view. */
      function toggleSite() {
        s.siteOn = !s.siteOn;
        if (siteBtn) siteBtn.toggleAttribute('active', s.siteOn);
        drawSite().catch((err) => { D.log('model-view', err); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); });
      }
      /**
       * The plan at the model's place in the 3D view (PLAN 25 step 8 P1 d, data/plan-site): the highest heights of the detailed plan
       * or area regulations that hold the place as volumes, standing on the ground, and a note that names the plan, with the button
       * *Mark ur höjdmodellen* that reads the ground from Lantmäteriet's terrain model on the person's press (its consent and key).
       * The ground once read stays for the model while the view is open, and the plan check and the meter measure over it.
       */
      async function drawSite() {
        const mine = ++siteSeq;
        if (siteNote) { siteNote.remove(); siteNote = null; }
        const hd = handle;
        if (!hd || !host) return;
        if (!s.siteOn) { hd.setSite(null); return; }
        const stale = () => mine !== siteSeq || hd !== handle || !s.siteOn;
        const [planCheck, planSite] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check'), D.require('data/plan-site')]);
        const file = await model.original(ds.id);
        if (stale()) return;
        const place = file && file.bytes ? planCheck.placementOf(new TextDecoder('latin1').decode(file.bytes.subarray(0, Math.min(file.bytes.length, HEAD)))) : null;
        const note = h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-model-site-note': '' });
        if (!place) {
          hd.setSite(null);
          replace(note, h('span', { text: t('model.site.noplace') }));
          siteNote = note; host.appendChild(note);
          return;
        }
        const bounds = hd.boundsIfc(null);
        const base = bounds ? bounds.min[2] : 0;
        const ground = s.siteGround && s.siteGround.id === ds.id ? s.siteGround.ground : null;
        const got = await planSite.siteOf(ds.id, place, store.get().datasets || [], { base, groundAt: ground ? ground.at : null });
        if (stale()) return;
        hd.setSite({ volumes: got.volumes, ground });
        const p = got.plan;
        const name = p ? [p.namn || p.name, p.beteckning && p.beteckning !== p.namn ? `(${p.beteckning})` : ''].filter(Boolean).join(' ') : '';
        const lines = [h('span', { 'data-model-site-plan': p ? p.id : '', text: p ? t('model.site.plan', { plan: name, n: got.volumes.length }) : t('model.site.noplan') })];
        if (got.basis === 'forslag') lines.push(h('span', { class: 'dm-block dm-warn', 'data-model-site-proposal': '', text: t('model.plan.proposal') }));
        if (got.unplaced) lines.push(h('span', { class: 'dm-block', text: t('model.site.unplaced', { n: got.unplaced }) }));
        if (ground) lines.push(h('span', { class: 'dm-block', 'data-model-site-ground': ground.from, text: t(ground.from === 'model' ? 'model.site.ground' : 'model.site.ground.middle') }));
        else {
          const press = ui.button({ label: t('plan.3d.terrain'), icon: 'chart-area', size: 'sm', title: t('model.site.terrain.hint'), 'data-model-site-terrain': '',
            onClick: async () => {
              press.disabled = true;
              try {
                await D.ensure(['api']);
                const box = planSite.groundBox(hd.boundsIfc(null));
                const read = await planSite.groundOf(place, box, (pts) => D.require('api/heights').at(pts), base);
                if (stale()) return;
                if (!read) { ui.toast.show(t('plan.3d.terrain.none'), { kind: 'warn' }); press.disabled = false; return; }
                s.siteGround = { id: ds.id, ground: read };
                if (p) planSite.keepFor(p.id, place, read);
                await drawSite();
                if (s.under) measureSoon();
              } catch (err) {
                press.disabled = false;
                ui.toast.show(String((err && err.message) || err), { kind: 'error' });
              }
            } });
          lines.push(h('span', { class: 'dm-block' }, press));
        }
        replace(note, ...lines);
        siteNote = note;
        host.appendChild(note);
      }
      function toggleSection() {
        s.sectionOpen = !s.sectionOpen;
        sectionEl = s.sectionOpen && handle ? sectionPanel() : null;
        renderInspector();
      }
      /**
       * The panel Snitt: a section box with two sliders per axis of the model (east–west, south–north, height), a cut at a storey
       * from its floor up to 1.2 m (a plan), and the button that takes the section away. The box is in the model's own coordinates.
       */
      function sectionPanel() {
        const bounds = handle.boundsIfc(null);
        const lo = bounds.min.map((v, k) => v - Math.max((bounds.max[k] - bounds.min[k]) * 0.02, 0.1));
        const hi = bounds.max.map((v, k) => v + Math.max((bounds.max[k] - bounds.min[k]) * 0.02, 0.1));
        const box = draw.boxOfPlanes(handle.section(), { min: lo, max: hi });
        const el = h('div', { class: 'dm-stack-sm', 'data-model-section-panel': '' }, h('h4', { title: t('model.section.help'), text: t('model.section.title') }));
        const rebuild = () => { sectionEl = sectionPanel(); renderInspector(); };
        const clear = ui.button({ label: t('model.section.clear'), icon: 'x', size: 'sm', title: t('model.section.clear.hint'), 'data-model-section-clear': '', onClick: () => { if (handle) handle.setSection([]); rebuild(); } });
        if (!box) {
          el.append(h('p', { class: 'dm-help', text: t('model.section.other') }), clear);
          return el;
        }
        const fmt2 = (v) => i18n.formatNumber(Math.round(v * 100) / 100);
        const apply = () => { if (handle) handle.setSection(draw.boxPlanes(box)); };
        const storeys = (facts().storeys || []).slice().reverse();
        if (storeys.length) {
          const pick = /** @type {any} */ (h('dm-select', { label: t('model.section.storey'), title: t('model.section.storey.help'), 'data-model-section-storey': '' }));
          pick.options = [{ value: '', label: t('model.section.storey.none') }].concat(storeys.map((x) => ({ value: x.name, label: x.name })));
          pick.addEventListener('change', async () => {
            if (!pick.value || !handle) return;
            const res = await (await datasets.ensureOpen(ds.id)).engine.exec('select id from data where vaning = ?', [pick.value]);
            const ids = res[0] ? res[0].values.map((r) => Number(r[0])) : [];
            if (!ids.length || !handle) return;
            const floor = handle.boundsIfc(ids).min[2];
            box.min = lo.slice(); box.max = hi.slice();
            box.min[2] = floor - 0.05; box.max[2] = floor + 1.2;
            apply();
            rebuild();
          });
          el.append(pick);
        }
        for (let k = 0; k < 3; k++) {
          const axis = t('model.section.axis.' + 'xyz'[k]);
          const text = h('span', { class: 'dm-help' });
          const show = () => { text.textContent = t('model.section.range', { from: fmt2(box.min[k]), to: fmt2(box.max[k]) }); };
          const slider = (which) => {
            const input = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '100', step: '0.1', 'aria-label': t('model.section.' + which, { axis }), ['data-model-section-' + which + '-' + 'xyz'[k]]: '' }));
            const at = which === 'from' ? box.min[k] : box.max[k];
            input.value = String(Math.round(Math.max(0, Math.min(1, (at - lo[k]) / (hi[k] - lo[k]))) * 1000) / 10);
            input.addEventListener('input', () => {
              const v = lo[k] + (hi[k] - lo[k]) * Number(input.value) / 100;
              if (which === 'from') box.min[k] = Math.min(v, box.max[k] - 0.01); else box.max[k] = Math.max(v, box.min[k] + 0.01);
              show();
              apply();
            });
            return input;
          };
          show();
          el.append(h('div', { class: 'dm-stack-sm dm-model-section-axis' }, h('strong', { text: axis }), slider('from'), slider('to'), text));
        }
        el.append(h('div', { class: 'dm-row-wrap' }, clear));
        return el;
      }
      function applyDxfBox() { if (svgEl && box) svgEl.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`); }
      /** The drawing zoomed to an element with room around it; false when it is not drawn (a hidden layer, an unknown id). */
      function zoomDxfTo(id) {
        if (!svgEl || !box || !id) return false;
        const el = svgEl.querySelector(`[data-id="${Number(id)}"]`);
        if (!el) return false;
        const r = el.getBoundingClientRect(); const sr = svgEl.getBoundingClientRect();
        if (!sr.width || !sr.height || (!r.width && !r.height)) return false;
        // The viewBox is drawn with "meet": one scale for both axes and the rest as margins.
        const k = Math.min(sr.width / box.w, sr.height / box.h);
        const ox = (sr.width - box.w * k) / 2; const oy = (sr.height - box.h * k) / 2;
        const cx = box.x + (r.left - sr.left - ox + r.width / 2) / k; const cy = box.y + (r.top - sr.top - oy + r.height / 2) / k;
        const home = svgEl.dmHome || box;
        const w = Math.max(r.width / k * 1.6, home.w * 0.02); const h = Math.max(r.height / k * 1.6, home.h * 0.02);
        box = { x: cx - w / 2, y: cy - h / 2, w, h };
        applyDxfBox();
        return true;
      }
      function fitAll() {
        if (handle) handle.fit();
        else if (svgEl && box) { box = Object.assign({}, svgEl.dmHome); svgEl.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`); }
      }

      // ---- the row in the dataset's table (F506 a) ----------------------------------------------------------
      /** The element of a row of the dataset's table. @param {number} rowid @returns {Promise<number|null>} */
      async function idOfRow(rowid) {
        const res = await (await datasets.ensureOpen(ds.id)).engine.exec('select id from data where rowid = ?', [Number(rowid)]);
        return res[0] && res[0].values[0] && res[0].values[0][0] !== null ? Number(res[0].values[0][0]) : null;
      }
      /** The row of an element in the dataset's table. @param {number} id @returns {Promise<number|null>} */
      async function rowOfId(id) {
        const res = await (await datasets.ensureOpen(ds.id)).engine.exec('select rowid from data where id = ?', [Number(id)]);
        return res[0] && res[0].values[0] ? Number(res[0].values[0][0]) : null;
      }
      /** A row marked in the table floating over the view: its element chosen here and shown. @param {number} rowid */
      async function mark(rowid) {
        if (!ds) return;
        const id = await idOfRow(rowid);
        if (id && id !== s.selected) await selectElement(id, 'table');
      }

      /** Filters narrow the drawing; a new filter ends an isolation. */
      function applyFilter() { return quietly(filterNow()); }
      async function filterNow() {
        setIsolated(null);
        if (isDxf()) { applyLayers(); return; }
        if (!handle) return;
        const where = whereSql();
        if (!where) { handle.setVisible(null); return; }
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const res = await engine.exec(`select id from data${where}`);
        // Genomskinligt: what the filter leaves out is drawn see-through instead of hidden (PLAN 25 T1).
        if (handle) handle.setVisible(res[0] ? res[0].values.map((r) => Number(r[0])) : [], { ghost: !!s.filter.ghost });
      }

      // ---- selection ------------------------------------------------------------------------------------------
      /**
       * Mark an element. A click in the 3D view (`from` 'draw' with `opts.stack`) lists every element under the point in
       * Utpekade och markerade and marks the one on top; with Shift, Ctrl or Markera flera (`toggle`) it is added to the marked or
       * taken away and the list grows. 'list' keeps the list and the marked as they are (its boxes, the rectangle); anything else
       * (the table, the plan, Avmarkera) marks the one alone and lets the list go.
       * @param {number|null} id @param {string} from @param {{stack?: Array<{id: number, point: number[]}>, toggle?: boolean}} [opts]
       */
      async function selectElement(id, from, opts = {}) {
        if (from === 'draw' && opts.stack) {
          const toggle = !!opts.toggle || s.many;
          const here = opts.stack.slice();
          if (id && !here.some((x) => x.id === id)) here.unshift({ id, point: null });
          if (toggle) {
            s.stack = s.stack.concat(here.filter((x) => !s.stack.some((y) => y.id === x.id)));
            if (id) s.picked = s.picked.includes(id) ? s.picked.filter((x) => x !== id) : s.picked.concat([id]);
            if (s.stackFrom !== 'box') s.stackFrom = 'point';
          } else { s.stack = id ? here : []; s.stackFrom = id ? 'point' : ''; s.picked = id ? [id] : []; }
          id = s.picked.length ? s.picked[s.picked.length - 1] : null;
        } else if (from !== 'list') { s.picked = id ? [id] : []; s.stack = []; s.stackFrom = ''; }
        s.selected = id;
        // A control point's elements, marked by the drawing itself, stay marked when it is shown (`draw` without a list).
        if (handle && !(from === 'draw' && !opts.stack)) handle.select(s.picked, { fit: from === 'table' && !!id && !plan });
        if (plan && from !== 'plan') { plan.select(s.picked); if (from === 'table' && id && plan.drawn().has(id)) plan.fit([id]); }
        if (barEl) barEl.sync();
        if (svgEl) markDxf(id);
        if (svgEl && from === 'table' && id) zoomDxfTo(id);
        // The row follows in the dataset's table (F506 a); a row chosen there is already marked.
        if (options.onMark && from !== 'table') {
          const rowid = id ? await rowOfId(id).catch(() => null) : null;
          if (s.selected === id) options.onMark(rowid);
        }
        renderInspector();
      }

      /**
       * Only these of the marked stay marked: the modelling tools let go of what is marked on another storey when a tool is chosen or
       * the storey changes, so that no step takes it along unseen. @param {Array<number|string>} ids
       */
      function keepMarked(ids) {
        const keep = new Set((ids || []).map(String));
        s.picked = s.picked.filter((id) => keep.has(String(id)));
        s.stack = s.stack.filter((x) => keep.has(String(x.id)));
        s.selected = s.picked.length ? s.picked[s.picked.length - 1] : null;
        if (handle) handle.select(s.picked, { fit: false });
        if (plan) plan.select(s.picked);
        if (barEl) barEl.sync();
        renderInspector();
      }
      /** Markera med rektangel on or off: the next drag in the 3D view draws a rectangle; Esc or Markera turns it off. @param {boolean} on */
      function setBoxMode(on) {
        s.boxMode = !!on && !!handle;
        if (handle) handle.setBoxMode(s.boxMode ? (rect, add) => { boxSelect(rect, add).catch((err) => shell.log(String((err && err.message) || err), 'error')); } : null);
        if (barEl) barEl.sync();
        if (s.boxMode) ui.toast.show(t('model.select.box.on'), { kind: 'info' });
      }
      /**
       * Mark every element shown that a rectangle of the 3D view meets, through the whole depth (added to the marked with Shift),
       * and list them in Utpekade och markerade. @param {number[]} rect canvas pixels @param {boolean} [add] @returns {Promise<number[]>}
       */
      async function boxSelect(rect, add) {
        setBoxMode(false);
        if (!handle) return [];
        const found = await handle.elementsIn(rect);
        const ids = found.map((x) => x.id);
        s.stack = add && s.stackFrom ? s.stack.concat(found.filter((x) => !s.stack.some((y) => y.id === x.id))) : found;
        s.stackFrom = 'box';
        s.picked = add ? s.picked.concat(ids.filter((i) => !s.picked.includes(i))) : ids;
        await selectElement(s.picked.length ? s.picked[s.picked.length - 1] : null, 'list');
        return ids;
      }
      /** Markera flera on or off: every click in the 3D view then adds the element to the marked or takes it away. */
      function selectMany() {
        s.many = !s.many;
        if (barEl) barEl.sync();
        if (s.many) ui.toast.show(t('model.select.many.on'), { kind: 'info' });
      }
      /** An element in Utpekade och markerade ticked or unticked: marked as well, or let go; the list stays. @param {number} id */
      function toggleListed(id) {
        s.picked = s.picked.includes(id) ? s.picked.filter((x) => x !== id) : s.picked.concat([id]);
        return selectElement(s.picked.length ? s.picked[s.picked.length - 1] : null, 'list');
      }
      /**
       * Utpekade och markerade: everything under Markera's point or in its rectangle and whatever else is marked, the nearest the eye
       * first (as the camera stands now), each with a box ticked while it is marked; empty, how to fill it.
       */
      async function stackPart() {
        const all = s.stack.concat(s.picked.filter((id) => !s.stack.some((x) => x.id === id)).map((id) => ({ id, point: null })));
        if (!all.length) return h('p', { class: 'dm-help dm-small', 'data-model-stack': '0', title: t('model.stack.empty'), text: t('model.stack.empty.short') });
        const list = (handle ? handle.nearestFirst(all) : all).slice(0, 200);
        const missing = list.map((x) => x.id).filter((id) => !s.names.has(id));
        if (missing.length) {
          for (const r of await model.rowsOf(ds.id, `select id, typ, namn from data where id in (${missing.map(Number).join(',')})`)) s.names.set(Number(r.id), [r.typ, r.namn].filter(Boolean).join(' · '));
        }
        return h('div', Object.assign({ class: 'dm-stack-sm', 'data-model-stack': String(all.length), 'data-model-stack-from': s.stackFrom || 'picked' }, s.picked.length > 1 ? { 'data-model-picked': String(s.picked.length) } : {}),
          h('h4', { title: t('model.stack.hint'), text: t('plan.stack.title.n', { n: all.length }) }),
          h('ul', { class: 'dm-plan-provisions dm-plan-stack' }, list.map((x) => h('li', { 'data-model-stack-element': String(x.id) },
            h('label', { class: 'dm-check' },
              h('input', { type: 'checkbox', checked: s.picked.includes(x.id) ? true : null, onchange: () => { toggleListed(x.id).catch((err) => D.log('model', err)); } }),
              h('span', { text: s.names.get(x.id) || '#' + x.id }))))),
          all.length > 200 ? h('p', { class: 'dm-help dm-small', text: t('plan.select.more', { n: all.length - 200 }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.select.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.select.clear.hint'), 'data-model-picked-clear': '', onClick: () => selectElement(null, 'bar') }),
            s.picked.length > 1 && facts().geometry !== 'server' ? ui.button({ label: t('model.batch.open'), icon: 'pencil', size: 'sm', variant: 'ghost', title: t('model.batch.open.tip'), pressed: String(!!batch), 'data-model-batch-open': '',
              onClick: () => { if (batch) { closeBatch(); renderInspector(); } else openBatch(); } }) : null),
          batch && s.picked.length > 1 ? batch.el : null);
      }

      // ---- IFC ------------------------------------------------------------------------------------------------
      async function drawIfc(my) {
        const progress = h('dm-progress', { indeterminate: true, label: t('model.loading') });
        const note = h('p', { class: 'dm-help dm-small', text: t('model.loading.hint') });
        replace(host, h('div', { class: 'dm-stack-sm dm-model-loading' }, progress, note));
        // The plans read for snapping in 3D were of the version drawn before (a preview, an approved change): read again on demand.
        if (!s.plan) { s.planRead = null; if (modelTools) { modelTools.replanned(); readPlanForSnapping(); } }
        const planAt = planSeq;
        try {
          const where = whereSql();
          let visible = null;
          const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
          // A candidate holds elements the table does not know yet, so a filter cannot narrow it.
          if (where && !candidate) { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); visible = res[0] ? res[0].values.map((r) => Number(r[0])) : []; }
          if (s.isolated && !candidate) visible = s.isolated;
          const kept = !candidate && s.lastView ? s.lastView : null;
          s.lastView = null;
          const hd = await draw.render(host, { datasetId: ds.id, visible, selected: s.selected ? [s.selected] : [], bytes: candidate, colors: s.preview && s.preview.colors ? s.preview.colors : null, view: kept }, {
            navigation: true,
            label: t('model.canvas'),
            onProjection: (kind) => { if (orthoBtn) orthoBtn.toggleAttribute('active', kind === 'orthographic'); },
            onSection: (planes) => { s.sectionPlanes = planes.length ? planes : null; if (sectionBtn) sectionBtn.toggleAttribute('active', planes.length > 0); },
            onSelect: (id, opts) => selectElement(id, 'draw', opts || {}),
            onProgress: (n) => { if (my === seq) note.textContent = t('model.loading.n', { n: i18n.formatNumber(n) }); },
          });
          if (my !== seq || !host) { hd.destroy(); return; }
          host.querySelector('.dm-model-loading')?.remove();
          handle = hd;
          if (modelTools) modelTools.attach();
          // Handles at the ends of the one wall chosen (G7 in 3D): a drag moves that end as the plan's handle does.
          D.require('viz/model-handles').create(hd, { plan: () => s.planRead, grab: grab3d, done: (how) => { if (how !== 'held' && modelTools && modelTools.state.tool === 'ends') modelTools.use(''); } });
          const fromViewpoint = !!s.pendingViewpoint;
          if (s.pendingViewpoint) { hd.setViewpoint(s.pendingViewpoint); s.pendingViewpoint = null; }
          if (orthoBtn) orthoBtn.toggleAttribute('active', hd.projection() === 'orthographic');
          // A new drawing of the same model (a preview) keeps the section.
          if (s.sectionPlanes && !candidate) hd.setSection(s.sectionPlanes);
          if (sectionBtn) sectionBtn.toggleAttribute('active', hd.section().length > 0);
          if (siteBtn) siteBtn.toggleAttribute('active', s.siteOn);
          if (s.siteOn) drawSite().catch((err) => D.log('model-view', err));
          if (s.sectionOpen) sectionEl = sectionPanel();
          if (isolateBtn) isolateBtn.toggleAttribute('active', !!s.isolated);
          // The view cube turns with the camera and takes it to the standard views.
          const cube = /** @type {any} */ (h('dm-viewcube'));
          host.appendChild(cube);
          cube.addEventListener('dm-view', (ev) => { if (handle) handle.standardView(ev.detail.view); });
          hd.onView((cam) => { cube.orientation = cam.matrixWorldInverse.elements; });
          // A new drawing of the same model keeps the colours of Färg efter, or those the issues panel chose; a candidate keeps its own.
          if (!candidate) applyColors().catch((err) => shell.log(String((err && err.message) || err), 'error'));
          s.error = '';
          // A selection made elsewhere shows here: the walls found in Söka, marked in the model.
          const chosen = D.require('data/selection').whereOf(ds.id);
          if (chosen && !s.showSelected) {
            const engine = (await datasets.ensureOpen(ds.id)).engine;
            const r = await engine.exec(`select id from data where ${chosen.sql}`);
            hd.select((r[0] ? r[0].values : []).map((row) => Number(row[0])), { fit: true });
          }
          if (s.showSelected && s.selected) {
            s.showSelected = false;
            hd.select(s.pendingIds || [s.selected], { fit: !fromViewpoint });
            s.pendingIds = null;
            selectElement(s.selected, 'draw').catch((err) => D.log('model', err));
          }
          // The view bar answers for the camera; Markera gives the view the keys, Avmarkera clears the choice.
          actions3d = Object.assign({}, hd.adapter, {
            select: () => { setBoxMode(false); const c = host && host.querySelector('canvas'); if (c) c.focus({ preventScroll: true }); },
            selectBox: () => setBoxMode(true),
            selectMany,
            deselect: () => { if (s.boxMode) setBoxMode(false); else selectElement(null, 'bar'); },
          });
          // In plan the bar moves the plan until 3D shows again (is3d).
          if (barEl && !s.plan) barEl.actions = actions3d;
          if (navMode !== 'orbit' && hd.setNavigation) hd.setNavigation(navMode);
          renderInspector();
        } catch (err) {
          if (my !== seq || !host) return;
          s.error = String((err && err.message) || err);
          replace(host, h('p', { class: 'dm-error dm-small', text: s.error }));
          shell.log(s.error, 'error');
        }
        // The storey in plan is drawn anew with the 3D view: after a new version, or from the preview's candidate; not when it was
        // chosen (and drawn) while the 3D view loaded, which would lose the plan's state (its underlays, a calibration).
        if (s.plan && my === seq && planHost && planAt === planSeq) await drawPlan(my);
      }

      // ---- DXF ------------------------------------------------------------------------------------------------
      async function drawDxf(my) {
        const text = await model.drawing(ds.id);
        if (my !== seq || !host) return;
        if (!text) { replace(host, h('p', { class: 'dm-error dm-small', text: t('model.err.nofile') })); return; }
        const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
        svgEl = /** @type {any} */ (document.importNode(doc.documentElement, true));
        svgEl.setAttribute('class', 'dm-dxf-svg');
        svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        const parts = String(svgEl.getAttribute('viewBox') || '0 0 1 1').split(/\s+/).map(Number);
        box = { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
        svgEl.dmHome = Object.assign({}, box);
        replace(host, svgEl);
        applyLayers();
        if (s.selected) markDxf(s.selected);
        const setBox = applyDxfBox;
        const scaleOf = () => { const r = host.getBoundingClientRect(); return Math.max(box.w / Math.max(r.width, 1), box.h / Math.max(r.height, 1)); };
        /** Zooms by k (below 1 comes closer) about a point of the screen. */
        const zoomAt = (clientX, clientY, k) => {
          const r = host.getBoundingClientRect();
          const px = (clientX - r.left) / Math.max(r.width, 1); const py = (clientY - r.top) / Math.max(r.height, 1);
          const nw = box.w * k; const nh = box.h * k;
          box.x += (box.w - nw) * px; box.y += (box.h - nh) * py; box.w = nw; box.h = nh;
          setBox();
        };
        const onWheel = (ev) => { ev.preventDefault(); zoomAt(ev.clientX, ev.clientY, ev.deltaY > 0 ? 1.2 : 1 / 1.2); };
        // One pointer pans; two pinch to zoom about their middle (a touch screen).
        /** @type {Map<number, number[]>} */ const pointers = new Map();
        let down = null; let pinch = 0;
        const onDown = (ev) => {
          pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
          if (pointers.size === 2) {
            const [a, b] = Array.from(pointers.values());
            pinch = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 1);
            if (down) down.moved = true;
            return;
          }
          down = { x: ev.clientX, y: ev.clientY, sx: box.x, sy: box.y, moved: false };
        };
        const onMove = (ev) => {
          if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, [ev.clientX, ev.clientY]);
          if (pinch && pointers.size === 2) {
            const [a, b] = Array.from(pointers.values());
            const d = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 1);
            zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch / d);
            pinch = d;
            return;
          }
          if (!down) return;
          const k = scaleOf();
          if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 3) down.moved = true;
          box.x = down.sx - (ev.clientX - down.x) * k; box.y = down.sy - (ev.clientY - down.y) * k;
          setBox();
        };
        const onUp = (ev) => {
          pointers.delete(ev.pointerId);
          if (pointers.size < 2) pinch = 0;
          if (pointers.size) {
            // A finger left after a pinch pans on from where it is, and is no click.
            const [p] = Array.from(pointers.values());
            down = { x: p[0], y: p[1], sx: box.x, sy: box.y, moved: true };
            return;
          }
          const wasClick = down && !down.moved;
          down = null;
          if (!wasClick) return;
          const target = /** @type {Element} */ (ev.target);
          const hit = target && target.closest ? target.closest('[data-id]') : null;
          selectElement(hit ? Number(hit.getAttribute('data-id')) : null, 'draw');
        };
        // The keys, while the drawing has focus: the arrows move, + and − zoom, Home shows all and F the marked object.
        const onKey = (ev) => {
          if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
          const k = ev.key;
          let done = true;
          if (k === 'ArrowLeft') box.x -= box.w * 0.1;
          else if (k === 'ArrowRight') box.x += box.w * 0.1;
          else if (k === 'ArrowUp') box.y -= box.h * 0.1;
          else if (k === 'ArrowDown') box.y += box.h * 0.1;
          else if (k === '+' || k === '=' || k === '-' || k === '_') { const r = host.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, k === '+' || k === '=' ? 1 / 1.2 : 1.2); }
          else if (k === 'Home') box = Object.assign({}, svgEl.dmHome);
          else if (k === 'f' || k === 'F') { if (!zoomDxfTo(s.selected)) box = Object.assign({}, svgEl.dmHome); }
          else done = false;
          if (done) { ev.preventDefault(); setBox(); }
        };
        host.tabIndex = 0;
        host.addEventListener('keydown', onKey);
        if (barEl) {
          const step = (fx, fy) => () => { box.x += box.w * fx; box.y += box.h * fy; setBox(); };
          const zoomMid = (k) => () => { const r = host.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, k); };
          barEl.actions = { panLeft: step(-1 / 3, 0), panRight: step(1 / 3, 0), panUp: step(0, -1 / 3), panDown: step(0, 1 / 3), zoomIn: zoomMid(1 / 1.25), zoomOut: zoomMid(1.25), fit: () => { box = Object.assign({}, svgEl.dmHome); setBox(); },
            deselect: () => selectElement(null, 'bar') };
        }
        host.addEventListener('wheel', onWheel, { passive: false });
        host.addEventListener('pointerdown', onDown);
        globalThis.addEventListener('pointermove', onMove);
        globalThis.addEventListener('pointerup', onUp);
        globalThis.addEventListener('pointercancel', onUp);
        removeDrag = () => { globalThis.removeEventListener('pointermove', onMove); globalThis.removeEventListener('pointerup', onUp); globalThis.removeEventListener('pointercancel', onUp); };
      }
      function applyLayers() {
        if (!svgEl) return;
        for (const g of svgEl.querySelectorAll('[data-layer]')) {
          const name = g.getAttribute('data-layer');
          const hide = s.hidden.has(name) || (s.filter.lager && s.filter.lager !== name);
          g.style.display = hide ? 'none' : '';
        }
      }
      function markDxf(id) {
        for (const el of svgEl.querySelectorAll('.dm-dxf-selected')) el.classList.remove('dm-dxf-selected');
        if (!id) return;
        const el = svgEl.querySelector(`[data-id="${Number(id)}"]`);
        if (el) el.classList.add('dm-dxf-selected');
      }

      // ---- the inspector --------------------------------------------------------------------------------------
      function kv(items) { const el = /** @type {any} */ (h('dm-kv')); el.items = items.filter(Boolean); return el; }
      function renderInspector() { return quietly(drawInspector()); }
      /**
       * A section of the inspector that folds (F585 d): its fold remembered while no tool works; while one works it starts folded,
       * so that the tool's options and Ändringar have the room, and a fold made by hand then lasts until the tool is let go.
       * @param {string} id @param {string} heading @param {boolean} closed folded by default @param {any[]} children
       */
      function section(id, heading, closed, children) {
        const working = !!(modelTools && modelTools.state.tool) && !isDxf();
        const el = collapsible.create({ heading, memory: working ? undefined : 'model.inspector', fold: working ? undefined : id, closed: working ? !s.toolFolds[id] : closed, attrs: { 'data-model-inspector-section': id } }, ...children.filter(Boolean));
        if (working) el.addEventListener('dm-toggle', (e) => { s.toolFolds[id] = !!(/** @type {CustomEvent} */ (e).detail || {}).open; });
        return el;
      }
      async function drawInspector() {
        if (!slots) return;
        const my = seq;
        const f = facts();
        syncHead();
        if (editor && editor.id !== s.selected) closeEditor();
        if (batch && (s.picked.length < 2 || batch.ids !== s.picked.map(Number).sort((x, y) => x - y).join(','))) closeBatch();
        /** Visning och filter, Modellen, Klass och egenskaper, Detaljnivå och geometri. */
        const view = []; const facts_ = []; const element = []; const detail = [];
        if (isDxf()) {
          view.push(h('div', { class: 'dm-stack-sm', 'data-model-layers': '' }, (f.layers || []).map((l) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: `${l.name} (${i18n.formatNumber(l.count)})` }));
            sw.checked = !s.hidden.has(l.name);
            sw.addEventListener('change', () => { if (sw.checked) s.hidden.delete(l.name); else s.hidden.add(l.name); applyLayers(); });
            return sw;
          })));
          facts_.push(kv([
            { label: t('model.field.format'), value: 'DXF' + (f.version ? ' · ' + f.version : '') },
            f.units ? { label: t('model.field.units'), value: f.units } : null,
            { label: t('model.field.entities'), value: i18n.formatNumber(f.entities || 0) },
            { label: t('model.field.blocks'), value: i18n.formatNumber(f.blocks || 0) },
          ]));
        } else {
          facts_.push(kv([
            { label: t('model.field.format'), value: f.schema || 'IFC' },
            f.project ? { label: t('model.field.project'), value: f.project } : null,
            f.building ? { label: t('model.field.building'), value: f.building } : null,
            f.application ? { label: t('model.field.application'), value: programOf(f.application) } : null,
            { label: t('model.field.elements'), value: i18n.formatNumber(f.elements || 0) },
            f.units && f.units.LENGTHUNIT ? { label: t('model.field.units'), value: f.units.LENGTHUNIT } : null,
            f.points ? { label: t('las.field.points'), value: D.require('data/kinds').pointsText(f) } : null,
            f.colorBy ? { label: t('las.field.colorBy'), value: t('las.colorBy.' + f.colorBy) } : null,
            handle && !f.points ? { label: t('model.field.triangles'), value: i18n.formatNumber(handle.info.triangles) } : null,
          ].concat(party.facts(ds))));
          // The responsible party is written in the file as a step of the recipe (ui/bearbeta/party); the new version redraws the view.
          if (f.geometry !== 'server') facts_.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t(party.of(ds) ? 'party.change' : 'party.set'), icon: 'building-2', size: 'sm', title: t('party.button.hint'), 'data-model-party': '',
            onClick: () => party.open(ctx, ds).catch((err) => shell.log(String((err && err.message) || err), 'error')) })));
          // Öppna i FreeCAD and Öppna i Bonsai, when the bridge is connected and lets the app open models (--allow-edit).
          if (f.geometry !== 'server') { const edit = editApps.panel(ctx, ds); if (edit) facts_.push(edit); }
          if (proposals) facts_.push(proposals.el);
          if (!f.points) { const legend = colorPart(); if (legend) view.push(legend); }
          if (!f.points) { const detailSel = detailPart(); if (detailSel) detail.push(detailSel); }
          if (f.geometry !== 'server' && !f.points && /^IFC/i.test(f.schema || '') && !(s.preview && s.preview.bytes)) detail.push(geometryPart());
        }
        if (filterEl) view.unshift(filterEl);
        // A site or a building chosen in Struktur is shown with Ändra though its elements are marked with it (#13).
        const own = s.stackFrom === 'structure' && s.selected !== null && s.selected === s.structureOwn;
        const selected = s.selected && (s.picked.length <= 1 || own) ? await model.element(ds.id, s.selected) : null;
        const listed = handle && !isDxf() ? await stackPart() : null;
        if (my !== seq || !slots) return;
        if (listed) element.push(listed);
        if (selected) {
          element.push(...(isDxf() ? dxfSelected(selected) : await ifcSelected(selected)));
          const block = D.require('ui/kinds/comment-block');
          element.push(block.create(ctx, ds, block.targetOf(ds, `element:${s.selected}`, selected.namn || `${selected.typ} ${s.selected}`, () => s.selected)));
        } else if (!listed) element.push(h('p', { class: 'dm-help dm-small', text: t('model.select.hint') }));
        if (modelTools && !isDxf()) element.push(modelTools.library);
        if (my !== seq || !slots) return;
        // The top, what is being worked on (F585 d, B-150): Fråga AI and its panel, the tool's options, Ändringar, then the panels
        // opened from the bar's menus.
        const top = [];
        if (aiRow) top.push(aiRow);
        if (ai && aiShown) top.push(ai.el);
        const toolOn = !!modelTools && !isDxf() && modelTools.active();
        // Under 1100 px the tool's options are a small panel over the bar, not in the sheet.
        const docked = toolOn && narrow() && !!dockEl;
        if (toolOn && !docked) top.push(h('section', { class: 'dm-model-tool-panel', 'aria-label': t('model.edit.options'), 'data-model-tools-panel': '' }, modelTools.el));
        if (dockEl) { if (docked) replace(dockEl, modelTools.el); else if (dockEl.firstChild) replace(dockEl); dockEl.hidden = !docked; }
        changesIn = changesShown();
        if (changesIn) top.push(ai.changesEl);
        if (issues) top.push(issues.el);
        if (compare) top.push(compare.el);
        if (placing && !isDxf()) top.push(placing.el);
        if (phasesPanel && !isDxf()) top.push(phasesPanel.el);
        if (s.sectionOpen && sectionEl && !isDxf()) top.push(sectionEl);
        replace(slots.right, ...top,
          section('view', t('model.inspector.view'), true, view),
          section('model', t(isDxf() ? 'model.facts' : 'model.inspector.model'), false, facts_),
          section('element', t('model.inspector.element'), false, element),
          detail.length ? section('detail', t('model.inspector.detail'), true, detail) : null);
      }
      function dxfSelected(e) {
        return [h('h4', { text: t('model.selected') }), kv([
          { label: t('model.col.typ'), value: e.typ }, { label: t('model.col.lager'), value: e.lager },
          e.langd ? { label: t('model.col.langd'), value: fmt(e.langd, 3) } : null, e.area ? { label: t('model.col.area'), value: fmt(e.area, 3) } : null,
          e.text ? { label: t('model.col.text'), value: e.text } : null,
          e.x !== null ? { label: t('model.field.position'), value: `${fmt(e.x, 3)}, ${fmt(e.y, 3)}` } : null,
        ])];
      }
      /** A classification on the elements that show, for example everything of one type on one storey. */
      async function classifyShown() {
        const where = whereSql().replace(/^\s*where\s*/i, '') || '1 = 1';
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const n = Number((await engine.exec(`select count(*) from data where ${where}`))[0].values[0][0]);
        const value = await ui.dialog.prompt(t('model.classify.prompt', { n: i18n.formatNumber(n) }), { title: t('model.classify'), value: '' });
        if (value === null || value === undefined) return;
        const result = await D.require('data/recipes').apply(ds.id, 'set_on_rows', { column: 'klassificering', value: String(value).trim(), where });
        const text = t('model.classify.done', { n: i18n.formatNumber(result.rows || 0), value: String(value).trim() || '–' });
        shell.log(text, 'ok');
        ui.toast.show(text, { kind: 'ok' });
        if (s.selected) renderInspector();
      }
      /**
       * What the chosen element lacks by the latest IDS check of the model here (the project's IDS from its PIR, the app's, or one
       * chosen by hand; PLAN 25 step 7 f): the failed requirements with the reason, and which file and when; nothing before a check.
       */
      async function requirementsOf(e) {
        const validation = D.require('data/ifc-validation');
        const ids = e.guid ? (await validation.results(ds.id)).ids : null;
        const failed = ids ? validation.failuresFor(ids, e.guid) : null;
        if (!failed) return [];
        const when = ids.at ? i18n.formatDateTime(ids.at) : '';
        const source = h('p', { class: 'dm-help dm-xs', text: t('model.requirements.source', { file: ids.file || 'IDS', when }) });
        if (!failed.length) return [h('div', { class: 'dm-stack-xs', 'data-model-requirements': '0' }, h('h4', { text: t('model.requirements') }), h('p', { class: 'dm-small', text: t('model.requirements.met') }), source)];
        return [h('div', { class: 'dm-stack-xs', 'data-model-requirements': String(failed.length) }, h('h4', { text: t('model.requirements') }),
          h('ul', { class: 'dm-stack-xs' }, failed.slice(0, 20).map((f) => h('li', { class: 'dm-small', text: [f.spec, f.req].filter(Boolean).join(': ') + (f.why ? ' – ' + f.why : '') }))),
          failed.length > 20 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: i18n.formatNumber(failed.length - 20) }) }) : null,
          ids.failuresTotal > ids.failures.length ? h('p', { class: 'dm-help dm-xs', text: t('model.requirements.cut', { n: i18n.formatNumber(ids.failures.length) }) }) : null,
          source)];
      }
      /** What the server said of the elements of a model from it, by GlobalId, for as long as the view is open (PLAN 25 T2). */
      const serverReads = new Map();
      /** The GlobalId being read on the server, or null. */
      let serverReading = null;
      async function readOnServer(e) {
        serverReading = e.guid;
        renderInspector();
        try { serverReads.set(e.guid, await D.require('data/model-server').readElement(ds.source.cde, e.guid)); }
        catch (err) {
          const text = t('model.server.read.failed', { error: err && err.message ? err.message : String(err) });
          shell.log(text, 'error');
          ui.toast.show(text, { kind: 'error' });
        } finally { serverReading = null; renderInspector(); }
      }
      async function ifcSelected(e) {
        const out = [h('h4', { text: t('model.selected') }), kv([
          { label: t('model.col.typ'), value: e.typ }, e.namn ? { label: t('model.col.namn'), value: e.namn } : null,
          e.beskrivning ? { label: t('model.field.description'), value: e.beskrivning } : null,
          e.vaning ? { label: t('model.col.vaning'), value: e.vaning } : null, e.typnamn ? { label: t('model.field.typename'), value: e.typnamn } : null,
          e.material ? { label: t('model.col.material'), value: e.material } : null, e.klassificering ? { label: t('model.field.classification'), value: e.klassificering } : null,
          e.tagg ? { label: t('model.col.tagg'), value: e.tagg } : null, { label: t('model.field.guid'), value: e.guid },
        ])];
        // A model from a CDE has a graph on the server: the element's neighbours there are one click away, where the tier and the
        // server's own tier hold the IFC graph (platform/tier).
        if (ds.source && ds.source.cde && e.guid && tier.shows('cde.ifc-graph', { server: ds.source.cde.connectorId })) out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('ifcgraph.title'), icon: 'network', size: 'sm', title: t('ifcgraph.open.element.hint'), 'data-model-graph': '', onClick: async () => { if (!(await D.require('api/graph-source').open(ctx, ds, { guid: e.guid }))) ui.toast.show(t('cde.err.noconnector', { host: ds.source.cde.host }), { kind: 'warn' }); } })));
        // Ändra (phase 3 a), for a model whose file is here; one from a server's graph alone is changed there. Välj lika beside it,
        // its values filled in once the element's properties and quantities are read below.
        /** @type {any} */ let similar = null;
        if (facts().geometry !== 'server') {
          similar = h('dm-menu-button', { label: t('model.similar'), icon: 'copy', size: 'sm', title: t('model.similar.tip'), 'data-model-similar': '' });
          similar.items = similarItems(e, [], []);
          out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('element.edit.open'), icon: 'pencil', size: 'sm', title: t('element.edit.open.tip'), 'data-model-edit-element': '', pressed: String(!!(editor && editor.id === Number(e.id))), onClick: () => { if (editor && editor.id === Number(e.id)) { closeEditor(); renderInspector(); } else openEditor(e); } }), similar));
          if (editor && editor.id === Number(e.id)) out.push(editor.el);
        }
        // A model from the server without its file: the element's own record is read there on the person's asking (PLAN 25 T2).
        const fromServer = facts().geometry === 'server' && ds.source && ds.source.cde && e.guid ? serverReads.get(e.guid) || null : undefined;
        if (fromServer !== undefined) {
          out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.server.read'), icon: 'download', size: 'sm', title: t('model.server.read.hint'), loading: serverReading === e.guid, 'data-model-server-read': '', onClick: () => readOnServer(e) })));
          if (fromServer && fromServer.attributes.length) out.push(h('h4', { text: t('model.server.attributes') }), h('div', { 'data-model-server-attributes': String(fromServer.attributes.length) }, kv(fromServer.attributes.map((a) => ({ label: a.name, value: a.value })))));
          if (fromServer && !fromServer.properties) out.push(h('p', { class: 'dm-help dm-xs', 'data-model-server-noproperties': '', text: t('model.server.noproperties') }));
          if (fromServer && fromServer.truncated) out.push(h('p', { class: 'dm-help dm-xs', 'data-model-server-truncated': '', text: t('model.server.truncated') }));
        }
        out.push(...(await requirementsOf(e)));
        const st = handle && handle.meshes.stats.get(Number(e.id));
        if (st) out.push(h('h4', { text: t('model.measured') }), kv([{ label: t('model.measured.area'), value: fmt(st.area) + ' m²' }, { label: t('model.measured.volume'), value: fmt(st.volume, 3) + ' m³' }]));
        const group = (rows, valueOf) => {
          const sets = new Map();
          for (const r of rows) { if (!sets.has(r.uppsattning)) sets.set(r.uppsattning, []); sets.get(r.uppsattning).push({ label: r.namn, value: valueOf(r) }); }
          return Array.from(sets.entries()).map(([name, items]) => h('details', { class: 'dm-more', open: sets.size <= 3 ? true : null }, h('summary', { text: name || t('model.unnamed') }), kv(items)));
        };
        const quantities = await model.quantities(ds.id, e.id);
        if (quantities.length) out.push(h('h4', { text: t('model.quantities') }), ...group(quantities, (r) => fmt(r.varde, 3) + (r.enhet ? ' ' + r.enhet : '')));
        const properties = fromServer && fromServer.properties ? fromServer.properties.map((r) => Object.assign({ tal: null, enhet: '' }, r)) : await model.properties(ds.id, e.id);
        if (properties.length) out.push(h('h4', { text: t('model.properties'), 'data-model-properties': String(properties.length) }), ...group(properties, (r) => {
          const shown = r.sammansatt ? t('model.server.complex') : r.varde === 'true' ? t('common.yes') : (r.varde === 'false' ? t('common.no') : (r.tal !== null ? fmt(r.tal, 3) : (r.varde === null ? '' : r.varde)));
          return shown + (r.enhet ? ' ' + r.enhet : '') + (r.kalla === 'typ' ? ' ' + t('model.from.type') : '');
        }));
        if (similar) similar.items = similarItems(e, quantities, properties);
        return out;
      }
      /**
       * Välj lika's items for an element: the same class, type, material and storey (each disabled when the element has none), then
       * up to 15 of its quantities and properties as "Set.Name = value".
       * @param {any} e @param {any[]} quantities @param {any[]} properties @returns {any[]}
       */
      function similarItems(e, quantities, properties) {
        const run = (by, prop) => { selectSimilar(by, prop).catch((err) => shell.log(String((err && err.message) || err), 'error')); };
        const fixed = [['class', 'model.similar.class'], ['type', 'model.similar.type'], ['material', 'model.similar.material'], ['container', 'model.similar.container']]
          .map(([by, key]) => ({ id: by, label: t(key), disabled: !model.similarWhere(e, /** @type {any} */ (by)), onSelect: () => run(by) }));
        const unit = (r) => (r.enhet ? ' ' + r.enhet : '');
        const values = quantities.filter((r) => typeof r.varde === 'number')
          .map((r) => ({ kind: 'quantity', set: r.uppsattning, name: r.namn, value: r.varde, shown: fmt(r.varde, 3) + unit(r) }))
          .concat(properties.filter((r) => r.varde !== null && r.varde !== undefined && r.varde !== '')
            .map((r) => ({ kind: 'property', set: r.uppsattning, name: r.namn, value: r.varde, shown: (r.varde === 'true' ? t('common.yes') : r.varde === 'false' ? t('common.no') : (r.tal !== null ? fmt(r.tal, 3) : r.varde)) + unit(r) })))
          .slice(0, 15);
        return fixed.concat(values.length ? [{ separator: true, label: '' }] : [], values.map((v, i) => ({ id: 'value-' + i, label: `${v.set ? v.set + '.' : ''}${v.name} = ${v.shown}`, onSelect: () => run('value', v) })));
      }
      /**
       * Välj lika: mark every element that shares something with the chosen one (data/model similarWhere) among those the view's
       * filter shows, list them in Utpekade och markerade with the chosen one last, and say how many.
       * @param {'class'|'type'|'material'|'container'|'value'} by @param {{kind?: 'property'|'quantity', set: string|null, name: string, value: any}} [prop]
       * @returns {Promise<number[]>} the ids marked
       */
      async function selectSimilar(by, prop) {
        if (!ds || isDxf() || !s.selected) return [];
        const e = await model.element(ds.id, s.selected);
        const like = e ? model.similarWhere(e, by, prop) : null;
        if (!like) return [];
        const filter = whereSql().replace(/^\s*where\s*/i, '');
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const res = await engine.exec(`select id from data where (${like.sql})${filter ? ` and (${filter})` : ''} order by id`, like.params);
        const own = Number(e.id);
        const found = res[0] ? res[0].values.map((r) => Number(r[0])) : [];
        const ids = found.includes(own) ? found.filter((x) => x !== own).concat([own]) : found;
        s.stack = ids.map((id) => ({ id, point: null }));
        s.stackFrom = 'similar';
        s.picked = ids;
        await selectElement(ids.length ? ids[ids.length - 1] : null, 'list');
        ui.toast.show(t('model.similar.done', { n: ids.length }), { kind: 'info' });
        return ids;
      }

      // ---- Struktur (B-144) -----------------------------------------------------------------------------------
      /** The splitter and the side with the structure's tree, beside the view; hidden while 3D alone is shown. */
      let structureSide = null; let structureSplit = null;
      const SPLIT_SETTING = 'model.structure.width';
      function structureParts() {
        structureSplit = h('dm-splitter', { for: 'pane', 'aria-label': t('model.structure.split'), hidden: true });
        structureSide = h('section', { class: 'dm-model-structure', 'aria-label': t('model.structure.tab'), 'data-model-structure': '', hidden: true });
        // The tree's width is kept for every model, as the plan's text beside its map.
        const idb = D.require('platform/storage/idb');
        structureSplit.addEventListener('dm-resize', (e) => {
          const d = /** @type {CustomEvent} */ (e).detail;
          if (d && d.side === 'pane') (d.width === null ? idb.deleteSetting(SPLIT_SETTING) : idb.setSetting(SPLIT_SETTING, d.width)).catch((err) => D.log('model-view', 'width', err));
        });
        idb.getSetting(SPLIT_SETTING, null).then((w) => { if (typeof w === 'number' && w > 0 && structureSplit && structureSplit.parentElement) structureSplit.parentElement.style.setProperty('--dm-split-w', w + 'px'); }).catch(() => {});
        return [structureSplit, structureSide];
      }
      /**
       * Struktur: the model in one of IFC's structures as a searchable tree beside the building (B-144), chosen among those the file
       * has, grouped by IFC's five kinds of relationships (data/model-structure). The structures are read once per model, by the app's
       * own STEP reader in its worker, when the tab is first opened. A node chosen marks the elements under it in 3D and in the table.
       */
      function showStructure() {
        if (!structureSide || !structureSplit) return;
        const on = s.view === 'structure' && !isDxf();
        structureSide.hidden = !on; structureSplit.hidden = !on;
        if (!on) return;
        if (!s.structureRead) { readStructures(); drawStructure(); return; }
        drawStructure();
      }
      function readStructures() {
        if (!ds || isDxf() || s.structureRead || !ifcStep.structures) return;
        const id = ds.id;
        s.structureRead = { loading: true };
        quietly((async () => {
          try {
            const bytes = s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(id)) || {}).bytes;
            if (!bytes) throw new Error(t('model.structure.nofile'));
            const read = await ifcStep.structures(bytes);
            if (!ds || ds.id !== id) return;
            s.structureRead = read;
          } catch (err) {
            if (!ds || ds.id !== id) return;
            s.structureRead = { error: String((err && err.message) || err) };
          }
          drawStructure();
        })());
      }
      /** The side drawn anew: the choice of structure, the search and the tree. */
      function drawStructure() {
        if (!structureSide || structureSide.hidden) return;
        const read = s.structureRead;
        if (!read || read.loading) { replace(structureSide, h('p', { class: 'dm-muted', text: t('model.structure.reading') })); return; }
        if (read.error) { replace(structureSide, h('p', { class: 'dm-error', text: read.error })); return; }
        const ms = D.require('data/model-structure');
        const kinds = ms.kindsOf(read);
        const all = kinds.flatMap((k) => k.structures.map((x) => Object.assign({ kind: k.label }, x)));
        if (!all.length) { replace(structureSide, h('p', { class: 'dm-muted', text: t('model.structure.none') })); return; }
        if (!all.some((x) => x.id === s.structure)) s.structure = all[0].id;
        const choose = /** @type {any} */ (h('dm-select', { label: t('model.structure.choose'), 'data-model-structure-choose': '' }));
        choose.options = all.map((x) => ({ value: x.id, label: t('model.structure.option', { kind: x.kind, name: x.label, n: i18n.formatNumber(x.count) }) }));
        choose.value = s.structure;
        choose.addEventListener('change', () => { s.structure = choose.value; drawStructure(); });
        const find = /** @type {any} */ (h('dm-input', { type: 'search', 'aria-label': t('model.structure.search'), placeholder: t('model.structure.search'), 'data-model-structure-search': '' }));
        find.value = s.structureSearch;
        const tree = ms.treeOf(read, s.structure);
        const nodeOf = (n) => ({ id: n.key, label: n.n || n.c, sub: [n.n ? n.c : '', n.p || '', n.note || ''].filter(Boolean).join(' · '), icon: n.s ? 'building-2' : n.x ? 'box' : 'circle-dot',
          children: n.children.length ? n.children.map(nodeOf) : undefined, data: n });
        const view = D.require('ui/tree').create({ label: t('model.structure.tree'), nodes: tree.roots.map(nodeOf), simple: true, guides: true, filter: s.structureSearch,
          // Open down to the storeys in the spatial structure, two levels elsewhere.
          defaultOpen: (key) => { const n = tree.byKey.get(String(key)); return !!n && (n.depth < 2 || (!!n.s && !/^Ifc(BuildingStorey|Space)$/.test(n.c))); },
          match: (node, needle) => { const n = node.data || {}; return [n.n, n.c, n.g, n.p, n.note].some((x) => typeof x === 'string' && x.toLocaleLowerCase('sv').includes(needle)); },
          onActivate: (node) => { markStructure(tree, node.id).catch((err) => shell.log(String((err && err.message) || err), 'error')); return !node.children; } });
        let timer = null;
        find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { s.structureSearch = find.value.trim().toLocaleLowerCase('sv'); view.update({ filter: s.structureSearch, openAll: !!s.structureSearch }); }, 200); });
        replace(structureSide, h('div', { class: 'dm-model-structure-head dm-stack-sm' }, choose, find), h('div', { class: 'dm-model-structure-tree', 'data-model-structure-tree': '' }, view.el));
      }
      /**
       * The elements under a node of the tree marked in 3D, in the plan and in the table, as Välj lika marks its; the last is chosen.
       * @param {any} tree @param {string} key @returns {Promise<number[]>}
       */
      async function markStructure(tree, key) {
        const under = D.require('data/model-structure').elementsUnder(tree, key);
        // A site or a building is chosen itself, last, with its elements marked, so that Ändra gives it its name (#13).
        const node = tree.byKey.get(String(key));
        const own = node && node.x && typeof node.id === 'number' && /^Ifc(Site|Building|Facility)$/.test(String(node.c || '')) ? node.id : null;
        const ids = own !== null ? under.filter((x) => x !== own).concat([own]) : under;
        s.structureOwn = own;
        if (!ids.length) return ids;
        s.stack = ids.map((id) => ({ id, point: null }));
        s.stackFrom = 'structure';
        s.picked = ids;
        await selectElement(ids[ids.length - 1], 'list');
        return ids;
      }
      /** The tabs' part: 3D, 2D (the storey in plan) or Struktur beside 3D (B-144, F586 a). @param {string} next */
      function setView(next) {
        if (next !== '3d' && next !== '2d' && next !== 'structure') return false;
        if (isDxf() && next !== '3d') return false;
        if (next === '2d') { if (!storeyKeys().length) return false; void showPlan(planKey()); return true; }
        s.view = next;
        if (s.plan) void showPlan('');
        showStructure();
        return true;
      }

      // ---- Kalkylark ------------------------------------------------------------------------------------------
      /**
       * Kalkylark: the elements out to a spreadsheet and the cells changed there back into Ändringar by GlobalId (data/model-sheet).
       * The menu says which elements go out: the marked ones, else all that the filter shows.
       */
      function sheetMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.sheet'), icon: 'file-spreadsheet', title: t('model.sheet.tip'), 'data-model-sheet': '' }));
        const fail = (err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); };
        btn.items = () => {
          const hint = s.picked.length ? t('model.sheet.marked', { n: i18n.formatNumber(s.picked.length) }) : t('model.sheet.shown');
          return [
            { id: 'model-sheet-export', label: t('model.sheet.export'), icon: 'download', hint, onSelect: () => { sheetExport('xlsx').catch(fail); } },
            { id: 'model-sheet-export-csv', label: t('model.sheet.export.csv'), icon: 'file-text', hint, onSelect: () => { sheetExport('csv').catch(fail); } },
            { separator: true, label: '' },
            { id: 'model-sheet-import', label: t('model.sheet.import'), icon: 'upload', onSelect: () => { openSheetImport().catch(fail); } },
          ];
        };
        return btn;
      }
      /**
       * The sheet as a file of the table exports (io/export tableBlob): the marked elements, else those the filter shows. A CSV file
       * has the Excel profile of Exportera (semicolons, decimal commas, BOM).
       * @param {'xlsx'|'csv'} format @returns {Promise<{blob: Blob, filename: string, count: number}|null>}
       */
      async function sheetFile(format) {
        if (!ds || isDxf()) return null;
        const scope = s.picked.length ? { ids: s.picked.map(Number) } : { where: whereSql() };
        const table = await sheet.rowsOf(ds.id, scope);
        const options = format === 'csv' ? { delimiter: ';', decimal: 'comma', bom: true } : { sheetName: t('model.sheet.name') };
        const blob = await exporter.tableBlob(table.columns.map((name) => ({ name })), table.rows, format, options);
        return { blob, filename: files.safeName(t('model.sheet.file', { name: ds.name }), format), count: table.rows.length };
      }
      /** Till kalkylark: the file saved to the computer as Exportera saves one. @param {'xlsx'|'csv'} format */
      async function sheetExport(format) {
        const made = await sheetFile(format);
        if (!made) return null;
        files.download(made.blob, made.filename);
        const said = t('model.sheet.exported', { n: i18n.formatNumber(made.count), name: made.filename });
        shell.log(said, 'ok');
        ui.toast.show(said, { kind: 'ok' });
        return made;
      }
      /**
       * A sheet read back: a file through the importers (Excel, OpenDocument or CSV, group 'import') or a table of the workspace.
       * @param {File|string} source a file or a dataset's id @returns {Promise<{columns: string[], rows: any[][]}>}
       */
      async function readSheet(source) {
        if (typeof source === 'string') return { columns: (await datasets.columns(source)).map((c) => c.name), rows: await datasets.allRows(source) };
        const [csv, excel] = await D.ensure(['import'], () => [D.require('io/importers/csv'), D.require('io/importers/excel')]);
        if (excel.detect(source)) { const r = await excel.parse(source, { header: true }); return { columns: r.columns, rows: r.rows }; }
        if (csv.detect(source)) { const r = await csv.parse(source, { header: true }); return { columns: r.columns, rows: r.rows }; }
        throw new Error(t('model.sheet.err.format', { name: source.name }));
      }
      /** What a sheet changes, in words. @param {any} diff */
      function sheetDiffText(diff) {
        const n = (v) => i18n.formatNumber(v);
        const parts = [diff.steps.length ? t('model.sheet.diff', { changed: n(diff.changed), steps: n(diff.steps.length), unchanged: n(diff.unchanged) }) : t('model.sheet.diff.none')];
        if (diff.unknown) parts.push(t('model.sheet.diff.unknown', { n: n(diff.unknown) }));
        if (diff.noGuid) parts.push(t('model.sheet.diff.noguid', { n: n(diff.noGuid) }));
        if (diff.ignored.length) parts.push(t('model.sheet.diff.ignored', { columns: diff.ignored.join(', ') }));
        return parts.join(' ');
      }
      /**
       * The sheet's steps into Ändringar, as Python's go there: the change set that is open, else a new one, without the AI; refused
       * whole when the change set has no room for them.
       * @param {Array<{tool: string, args: any}>} steps @returns {Promise<{added: number, refused: any}>}
       */
      function addSheetSteps(steps) {
        return D.ensure(['ai'], () => {
          if (!slots || !ds) return { added: 0, refused: null };
          const room = sheet.MAX_STEPS - (ai ? ai.state.changeset.ops.length : 0);
          if (steps.length > room) return { added: 0, refused: { step: 0, tool: '', error: t('model.sheet.err.room', { n: i18n.formatNumber(steps.length), room: i18n.formatNumber(Math.max(0, room)) }) } };
          const out = session('change').addSteps(steps, { from: 'sheet' });
          dropSession();
          renderInspector();
          return out;
        });
      }
      /**
       * Läs tillbaka: a dialog that reads a sheet (a file or a table of the workspace), says what it changes and adds its steps to
       * Ändringar, where they are previewed and approved. @returns {Promise<any>}
       */
      function openSheetImport() {
        if (!ds || isDxf()) return Promise.resolve(null);
        const id = ds.id;
        const tables = (store.get().datasets || []).filter((d) => d.id !== id && (!d.kind || d.kind === 'table'));
        /** @type {any} */ let diff = null; let reading = 0; let done = null;
        const line = h('p', { class: 'dm-small', 'data-model-sheet-diff': '', 'aria-live': 'polite' });
        const errorEl = h('p', { class: 'dm-error dm-small', 'data-model-sheet-error': '', hidden: true });
        const addBtn = /** @type {any} */ (ui.button({ label: t('model.sheet.add'), icon: 'list-checks', variant: 'primary', title: t('model.sheet.add.tip'), 'data-model-sheet-add': '', onClick: async () => {
          if (!diff || diff.error || !diff.steps.length) return;
          addBtn.loading = true;
          try {
            const out = await addSheetSteps(diff.steps);
            if (out.added) { ui.toast.show(t('model.sheet.added', { n: i18n.formatNumber(out.added) }), { kind: 'ok' }); if (done) done(out); return; }
            if (out.refused) { errorEl.textContent = out.refused.error; errorEl.hidden = false; }
          } catch (err) { errorEl.textContent = String((err && err.message) || err); errorEl.hidden = false; }
          addBtn.loading = false;
        } }));
        addBtn.disabled = true;
        const load = async (source, name) => {
          const mine = ++reading;
          diff = null; addBtn.disabled = true; errorEl.hidden = true;
          line.textContent = t('model.sheet.reading', { name });
          try {
            const got = await sheet.stepsFrom(id, await readSheet(source));
            if (mine !== reading) return;
            diff = got;
            line.textContent = sheetDiffText(got);
            if (got.error) { errorEl.textContent = got.error; errorEl.hidden = false; }
            addBtn.disabled = !!got.error || !got.steps.length;
          } catch (err) {
            if (mine !== reading) return;
            line.textContent = '';
            errorEl.textContent = String((err && err.message) || err); errorEl.hidden = false;
          }
        };
        const pickEl = /** @type {any} */ (h('dm-select', { label: t('model.sheet.dataset'), 'data-model-sheet-dataset': '' }));
        pickEl.options = [{ value: '', label: t('model.sheet.dataset.none') }].concat(tables.map((d) => ({ value: d.id, label: d.name })));
        pickEl.value = '';
        pickEl.addEventListener('change', () => { const d = tables.find((x) => x.id === pickEl.value); if (d) load(d.id, d.name); });
        const fileBtn = ui.button({ label: t('model.sheet.file.pick'), icon: 'upload', title: t('model.sheet.file.pick.tip'), 'data-model-sheet-file': '', onClick: async () => {
          const [file] = await files.pick({ accept: '.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt' });
          if (file) { pickEl.value = ''; load(file, file.name); }
        } });
        return ui.dialog.open({ title: t('model.sheet.import.title'), help: 'cad-bim#kalkylark', body: (finish) => {
          done = finish;
          return h('div', { class: 'dm-stack', 'data-model-sheet-dialog': '' },
            h('p', { class: 'dm-help dm-small', text: t('model.sheet.import.help') }),
            h('div', { class: 'dm-row-wrap' }, tables.length ? pickEl : null, fileBtn),
            line, errorEl, h('div', null, addBtn));
        }, actions: [{ label: t('common.close'), value: null }] });
      }

      // ---- save as a chart ------------------------------------------------------------------------------------
      async function saveChart() {
        const name = await ui.dialog.prompt(t('viz.name'), { title: t('viz.save.as.chart'), value: t('model.chart.default', { name: ds.name }) });
        if (!name) return;
        try {
          const record = charts.create('model', ds, name.trim());
          const where = whereSql();
          let visible = null;
          if (where) { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); visible = res[0] ? res[0].values.map((r) => Number(r[0])) : []; }
          record.model = { datasetId: ds.id, visible, filter: Object.assign({}, s.filter), hiddenLayers: Array.from(s.hidden), view: handle ? handle.view() : null };
          if (handle) record.thumbnail = handle.png();
          const saved = await charts.save(record);
          shell.log(t('viz.saved.toast', { name: saved.name }), 'ok');
          ui.toast.show(t('viz.saved.toast', { name: saved.name }), { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ openChartId: saved.id }); shell.activate('visualisera'); } } });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
      }

      return { render, destroy, mark, selectSimilar, sheetFile, readSheet, openSheetImport, commands, setView, markStructure, state: s, get handle() { return handle; } };
    }
    /**
     * The parts of a model's view that Bearbeta shows as tabs (B-144, F586 a): 3D, 2D (a storey in plan, the storey chosen in the
     * bar), and Struktur after Tabell (3D, 2D, Tabell, Struktur); a drawing (DXF) has only its own view. @param {any} ds
     * @returns {Array<{id: string, label: string, icon: string, hint: string, after?: boolean, locked?: string}>|null}
     */
    function subViews(ds) {
      if (!ds || (ds.model && ds.model.format === 'dxf')) return null;
      return [{ id: '3d', label: t('bearbeta.tab.model'), icon: 'box', hint: t('bearbeta.view.model.hint') },
        { id: '2d', label: t('model.tab.2d'), icon: 'map', hint: t('model.tab.2d.hint'), locked: (ds.model && Array.isArray(ds.model.storeys) && ds.model.storeys.length) ? undefined : t('model.tab.2d.none') },
        { id: 'structure', label: t('model.structure.tab'), icon: 'network', hint: t('model.structure.tab.hint'), after: true }];
    }
    return { create, subViews };
  });
})();
