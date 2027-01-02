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
 * the first step), the navigation and the menus Visa, Granska and Data (F585 d). The inspector has the tool's options
 * and Ändringar at the top, then the sections of the object chosen (Klass och egenskaper …), then the model's: Visning och filter
 * (*Färga efter* colours the elements by status, class, storey, material, classification or issues), Modellen, Detaljnivå och
 * geometri and last Fråga AI (P-3164); with nothing chosen the model's come first. They are folded while a tool works.
 * The tab STEP-kod shows the file's records instead (ui/bearbeta/step-view, B-183): the choice follows it both ways, its lines
 * carry the change colours of the preview, and its tools take the bar's start while it shows. The tab Graf shows the model as a graph
 * (ui/bearbeta/model-graph, B-185, B-186): Översikt, Struktur (following the panel Struktur), Grannskap, Poster, Klasser and Ändringar,
 * the choice following it both ways in the same way, and the change colours of the preview on its nodes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/model-view', ['ui/base', 'data/datasets', 'data/model', 'viz/model-draw', 'viz/charts', 'ui/bearbeta/party', 'platform/tier', 'ui/view-bar', 'ui/bearbeta/edit-apps', 'ui/kinds/control-plan', 'data/ifc-step', 'viz/ol-storey', 'data/model-status', 'data/model-drafts', 'data/model-sheet', 'io/export', 'platform/files', 'ui/bearbeta/plan-underlays', 'ui/bearbeta/inspector-sections', 'ui/bearbeta/step-view', 'ui/bearbeta/model-graph', 'ui/bearbeta/georef-section', 'viz/model-draft', 'ui/bearbeta/dxf-edit', 'data/model-parties', 'platform/storage/idb', 'platform/turns'], (base, datasets, model, draw, charts, party, tier, viewBar, editApps, controlPlan, ifcStep, olStorey, modelStatus, drafts, sheet, exporter, files, planUnderlays, inspector, stepView, modelGraph, georefSection, modelDraft, dxfEditing, parties, idb, turns) => {
    const { h, t, i18n, replace } = base;
    /** The width of the storey beside the 3D view (P-814), kept for every model. */
    const SPLIT_SETTING = 'ui.model.split';
    /** The linked files each model's view has said are gone or in the trash, for as long as the page lives. @type {Map<string, string>} */
    const lostSaid = new Map();
    /** The height given to the strip with Tidplan or Kostnader. */ const STRIP_SETTING = 'ui.model.strip';
    /** How long a model is drawn before the view offers to stop it, in milliseconds. */
    const LOADING_LONG = 1500;
    /**
     * Keys for files held in memory (a preview's candidate, the other version), which the reader of the whole page (data/ifc-step) holds them by: of the page,
     * not of the view, since the next view's first file would else be answered from the one before's.
     */
    const bytesKeys = new WeakMap(); let bytesSeq = 0;
    /** @param {Uint8Array} bytes @returns {string} */
    function bytesKey(bytes) { if (!bytesKeys.has(bytes)) bytesKeys.set(bytes, 'preview:' + (++bytesSeq)); return bytesKeys.get(bytes); }
    /** What the view's state holds for its next drawing after another mode (`keep`); the terrain and pictures of the site are asked for anew. */
    const KEPT = ['view', 'half', 'plan', 'filter', 'selected', 'picked', 'stack', 'stackFrom', 'many', 'isolated', 'through', 'hidden', 'sheet', 'dxfOf', 'colorBy', 'detail', 'roomMode', 'flowMode', 'shellsOff', 'gridOff', 'structure', 'structureSearch', 'sectionPlanes', 'sectionOpen', 'fedHidden', 'lastView', 'object'];
    /** The view's filter: type, storey, layer (DXF), search, and system, party and status with Genomskinligt (PLAN 25 T1). */
    const emptyFilter = () => ({ typ: '', vaning: '', lager: '', search: '', system: '', party: '', status: '', ghost: false });

    /**
     * @param {any} ctx shell context
     * @param {{onTable: () => void, tabs?: (o?: {loose?: boolean}) => HTMLElement|null, marked?: (datasetId: string) => number|null, onMark?: (rowid: number|null, datasetId?: string) => void, onActions?: () => void, subView?: () => string|null, onLoose?: () => void, onParts?: () => void}} options
     */
    function create(ctx, options) {
      const { ui, shell, store } = ctx;
      // `picked` the elements marked (the last is `selected`), `stack` Utpekade och markerade: every element under Markera's point or
      // in its rectangle ([{id, point}]), `many` Markera flera and `boxMode` Markera med rektangel; `names` the list's words by id.
      const s = { id: null, filePreviews: /** @type {Map<number, any>} */ (new Map()), filter: emptyFilter(), selected: null, picked: /** @type {number[]} */ ([]), markedSum: {}, stack: /** @type {Array<{id: number, point: number[]|null}>} */ ([]), stackFrom: '', many: false, nearby: {}, boxMode: false, names: /** @type {Map<number, string>} */ (new Map()), count: 0, hidden: new Set(), error: '', progress: null, preview: null, plan: '', under: /** @type {any} */ (null), underOn: true, planRead: /** @type {any} */ (null), siteOn: false, siteGround: /** @type {any} */ (null), sitePhoto: /** @type {any} */ (null), siteLayers: /** @type {Map<string, any>} */ (new Map()), colorBy: '', colorLegend: /** @type {any[]} */ ([]), view: '3d', half: /** @type {'3d'|'2d'} */ ('3d'), structure: '', structureRead: /** @type {any} */ (null), structureFor: /** @type {any} */ (null), structureSearch: '', structureOwn: /** @type {number|null} */ (null), toolWas: '', selectedType: '', fedHidden: /** @type {Set<number>} */ (new Set()), fedMissing: /** @type {string[]} */ ([]), fedMixed: /** @type {string[]} */ ([]), north: /** @type {{rotation: number, from: string}|null} */ (null), planNorth: 'project', object: D.require('ui/bearbeta/object-view').fresh() };
      let ds = null; let slots = null; let handle = null; let host = null; let seq = 0; let searchTimer = 0;
      /** What waits for the model to be drawn. @type {Array<(v: any) => void>} */
      const drawnWaiting = []; let drawFailed = false; let asking = false;
      let svgEl = null; let dxfOrigin = /** @type {number[]|null} */ (null); /** The drawing's colours made readable in the theme (viz/contrast). */ let dxfColours = /** @type {(() => void)|null} */ (null); let box = null; let removeDrag = null; let barEl = null; let ghostBtn = null;
      /** The head's title kept to its room (fitTitle). */ let headFit = null;
      /** Färga efter, and the bar's menus (Visa, Granska, Data) with the toggles whose state follows the view, and Fråga AI's. */
      const head = { main: /** @type {HTMLElement|null} */ (null), color: /** @type {any} */ (null), toggles: /** @type {Array<[any, () => boolean]>} */ ([]), groups: /** @type {Array<{id: string, icon: string, label: string, tip: string, buttons: any[]}>} */ ([]) };
      /** The filters for the inspector's Visning och filter, Fråga AI's row, and the panel over the bar for the tool's options under 1100 px. */
      let filterEl = null; let dockEl = null;
      /** The inspector's sections that follow what they show: the tool's (its heading) and Ändringar (its count). */
      let toolSection = null; let changesSection = null; /** A tool was chosen, and its section is to be seen. */ let toolAsked = false; /** So is Fråga AI, just opened. */ let aiAsked = false;
      /** What was chosen when the inspector was drawn last. */ let chosenWas = '';
      /** The view bar's navigation in 3D (viz/model-draw's adapter with the choice), given back when the plan closes. */
      let actions3d = null; /** The navigation of the view on its way (P-2017): the storey's in plan, else the 3D view's. */ const comingNow = () => (s.view === '2d' ? Object.keys(planActions()) : viewBar.TURNS.concat('select', 'selectBox', 'selectMany', 'deselect'));
      /** How the 3D view moves: Vrid, Gå or Flyg (viz/model-draw setNavigation). */ let navMode = 'orbit';
      /** Under 1100 px the inspector is a sheet and the tool's options open over the bar (F585 d). */
      const narrowQuery = typeof matchMedia === 'function' ? matchMedia('(max-width: 1099px)') : null;
      const narrow = () => !!(narrowQuery && narrowQuery.matches) || inspectorShut();
      // With the inspector closed the tool's options stand over the bar too, or they would be nowhere in sight.
      let shutEye = /** @type {MutationObserver|null} */ (null);
      function inspectorShut() {
        const shell = slots && slots.right && slots.right.closest ? slots.right.closest('.dm-shell') : null;
        if (!shell) return false;
        if (!shutEye) { let was = shell.getAttribute('data-right') === 'closed'; shutEye = new MutationObserver(() => { const now = shell.getAttribute('data-right') === 'closed'; if (now !== was) { was = now; if (!(narrowQuery && narrowQuery.matches)) onNarrow(); } }); shutEye.observe(shell, { attributes: true, attributeFilter: ['data-right'] }); }
        return shell.getAttribute('data-right') === 'closed';
      }
      const onNarrow = () => { if (slots) renderInspector(); };
      /** Under 1100 px there is no room for two views: the one worked in shows alone, and both again when the window is wide (P-814). */
      const cramped = () => !!(narrowQuery && narrowQuery.matches);
      let wideBoth = false;
      const onWidth = () => {
        if (slots && ds && !isDxf()) {
          if (cramped() && s.view === 'both') { setView(s.half); wideBoth = true; } else if (!cramped() && wideBoth && (s.view === '3d' || s.view === '2d')) setView('both');
          if (options.onParts) options.onParts();
        }
        onNarrow();
      };
      if (narrowQuery) narrowQuery.addEventListener('change', onWidth);
      /** On a phone the tool's fields are one row until they are asked for (R3). */
      const toolFold = D.require('ui/bearbeta/tool-fold').create({ changed: onNarrow });
      document.addEventListener('keydown', onAll); document.addEventListener('keydown', onClip);
      // Light or dark chosen while a storey shows in plan: drawn again in the new colours; while a drawing's parts are asked for, or found and not yet added, or an underlay is measured or straightened, the plan as it stands takes them, since the points would be lost (P-3091).
      const offTheme = D.require('ui/theme').onChange(() => {
        if (dxfColours) dxfColours();
        if (slots && plan && planHost && planHost.querySelector('[data-plan-parts], [data-plan-underlay-cal-cancel], [data-plan-underlay-straight-panel]')) plan.recolour(); else if (slots && plan) drawPlan(seq, true).catch((err) => D.log('model-view', 'theme', err));
      });
      /** The inspector follows the edit of the model in another program (its state, each save taken in or not). */
      let unEdit = null; /** Hears another tab save a linked file (P-638). */ /** @type {(() => void)|null} */ let unRemote = null; /** Hears links added in the dataset tree (P-1139). */ /** @type {(() => void)|null} */ let unLinks = null; /** @type {(() => void)|null} */ let unMarks = null;
      /**
       * Work on the dataset that nobody awaits (the inspector, the table, a filter): an error goes to the log, unless the dataset was
       * removed meanwhile (the mode shows that it is gone); then it is only noted in the console.
       * @param {Promise<any>} work @param {string|null} [id] @returns {Promise<any>}
       */
      function quietly(work, id = ds && ds.id) {
        return work.catch(async (err) => {
          if (id && (await datasets.get(id).catch(() => null))) D.require('ui/overlays').failed(shell, err);
          else D.log('model', 'the dataset went away while its view drew', err);
        });
      }
      /** The button for the orthographic view, whose state follows the view (the key O changes it too). */ let orthoBtn = null;
      /** The storey in plan (viz/ol-storey) when *Vy* shows one, its box beside the 3D view's, and the 3D view's own buttons. */
      let plan = null; let planHost = null; let navEl = null;
      /**
       * 3D + 2D (P-814): the 3D view and the storey beside each other, the same drawings the two tabs show alone. `s.half` is the one
       * worked in, which the bar, the tools and the inspector answer for; the other follows the choice and the steps.
       */
      const both = () => s.view === 'both' && !!s.plan;
      /** Whether the storey in plan is the view worked in. */
      const onPlan = () => !!s.plan && !(both() && s.half === '3d');
      /** The storey's view while it is the one worked in, else null. */
      const flat = () => (onPlan() ? plan : null);
      /** The view that the tools draw in; beside the 3D view, a storey being drawn anew never leaves its clicks to it. */
      const worked = () => (both() ? (onPlan() ? plan : handle) : plan || handle);
      /** The 3D view while it can be pointed in. @param {string} id the model it was asked for */
      const pointed3d = (id) => ((s.view === '3d' && !s.plan) || (both() && !onPlan())) && ds && ds.id === id ? handle : null;
      /** The plan drawn last: a drawing that a later one overtakes stops. */ let planSeq = 0;
      /** The part of a storey in plan that was on the screen, for its next drawing. @type {any} */ let planKept = null;
      /** Whether the plan has told once that Tab steps through the elements under a click (#7). */ let cycleTold = false;
      /** The building right meter's line under the plan, its pending measure and the measure taken last (P1 c). */ let meterEl = null; let meterTimer = 0; let meterSeq = 0;
      /** The button Visa bara markerade. */ let isolateBtn = null;
      /** The button Snitt and the section panel in the inspector, when open. */ let sectionBtn = null; let sectionEl = null;
      /** The button 3D-bilden, off as Snitt is where no 3D view shows. */ let sceneBtn = null;
      /** Whether the 3D view shows, alone or beside a storey; the panels Snitt and 3D-bilden show only then, and come back with it. */
      const sees3d = () => isDxf() || s.view === '3d' || s.view === 'both';
      /** How it was when the inspector was drawn. */ let panels3d = true;
      /** The button Planen på platsen, its note over the 3D view and the drawing asked last (P1 d). */ let siteBtn = null; let siteNote = null; let siteSeq = 0;
      /**
       * Federation (B-199): the files drawn as one, the model's first (slot 0), and their meshes merged (viz/model-draw federate);
       * none while the model has no links. @type {Array<{slot: number, id: string, name: string}>}
       */
      let fedFiles = []; /** @type {any} */ let fedMeshes = null; /** The model they were read for. */ let fedFor = '';
      /** The line under the plan about the linked models without anything in it. */ /** @type {any} */ let linkedNote = null;
      const fed = D.require('data/federation');
      /** The issues panel, when open. */ let issues = null;
      /** The refused reference STEP-kod is to open at (P-310, data/dangling); null when none is asked for. @type {number|null} */ let brokenAt = null;
      /** STEP-kod (ui/bearbeta/step-view), made when its tab is first chosen and kept for the dataset. */ /** @type {any} */ let step = null;
      /** The ids of the elements with a row in the table, read once per version, for STEP-kod's clicks. */ let elementIds = null;
      /** Graf (ui/bearbeta/model-graph), made when its tab is first chosen and kept for the dataset. */ /** @type {any} */ let graph = null;
      /**
       * The session of the change set (ui/bearbeta/ai-panel with `changesApart`): it holds the change set, drawn as the card Ändringar,
       * and its AI part shows only after Fråga AI (`aiShown`), so that Modellera and Python's steps need no AI (F191 a).
       */
      let ai = null; let aiShown = false;
      /** The modelling tools (ui/bearbeta/model-tools), when open: their steps go to the session's change set. */ let modelTools = null;
      /** Form (P-75, P-72): the chosen element's body and its measures in the inspector (ui/bearbeta/shape-section). */ let shaping = null;
      /** Ändra of the chosen element in the inspector (ui/bearbeta/element-edit, phase 3 a), when open: its steps go there too. */ let editor = null;
      const closeEditor = () => { if (editor) { editor.destroy(); editor = null; } };
      /** Ändra de markerade (ui/bearbeta/elements-batch, PLAN 30 c), when open: status and substance for the marked elements. */ /** @type {any} */ let batch = null;
      const closeBatch = () => { if (batch) { batch.destroy(); batch = null; } };
      /** Placera på kartan (ui/bearbeta/place-map, phase 3 c), when open: its step set_site goes into Ändringar. */ let placing = null;
      /** Georeferering (ui/bearbeta/georef-section, B-201): the diagnosis of the model's and its links' files, and whether another mode asked to see it. */
      /** @type {any} */ let geo = null; let geoAsked = false; let geoScroll = false;
      /** Placera mot en länkad modell (ui/bearbeta/place-link, P-16), when open: its step goes into the moved model's own change set. */ let aligning = null;
      /** Ny byggnad på platsen (ui/bearbeta/site-building, P-29), when open. */ let siting = null;
      const closeSiting = () => { if (siting) { siting.destroy(); siting = null; } };
      /** Samordningsmodell (ui/bearbeta/coordination-panel, P-273), when open. */ let coordinating = null;
      const closeCoordinating = () => { if (coordinating) { coordinating.destroy(); coordinating = null; } };
      const closeAligning = () => { if (aligning) { aligning.destroy(); aligning = null; } };
      /** Faser (ui/bearbeta/phases-panel, B3), when open: its steps go into Ändringar. */ let phasesPanel = null;
      const closePhases = () => { if (phasesPanel) { phasesPanel.destroy(); phasesPanel = null; } };
      /** Godkännanden (ui/bearbeta/approvals-panel, P-478), when open, and the version of the file it has read. */ let approvalsPanel = /** @type {any} */ (null); let approvalsOf = ''; /** The version Faser has read. */ let phasesOf = '';
      /** Fynd i vyn (ui/bearbeta/finding-marks, P-918), when open. */ let findingMarks = /** @type {any} */ (null);
      /** The places a check asked to have pointed out (ui/bearbeta/spot-marks, G691): the marks, and what was asked for, until it has been drawn. */ let spotMarks = /** @type {any} */ (null); let askedSpots = /** @type {any} */ (null);
      const closeSpots = () => { if (spotMarks) { spotMarks.destroy(); spotMarks = null; } };
      const dropSpots = () => { askedSpots = null; closeSpots(); };
      const closeFindingMarks = () => { if (findingMarks) { findingMarks.destroy(); findingMarks = null; } };
      const closeApprovals = () => { if (approvalsPanel) { approvalsPanel.destroy(); approvalsPanel = null; } };
      /** Tidplan or Kostnader (P-80, P-81) in the strip under the view, when open: {kind, view}. */ let strip = /** @type {any} */ (null);
      /** What Tidplan's day hides and colours in 3D, and what the filter or the isolation shows without it. */ let dayState = /** @type {any} */ (null); let shownNow = /** @type {any} */ ({ own: null });
      const closeStrip = () => { const x = strip; strip = null; if (x) x.view.destroy(); };
      /** Projektets grund (ui/bearbeta/basis-panel, P-78), when open. */ let basisPanel = /** @type {any} */ (null);
      const closeBasis = () => { if (basisPanel) { basisPanel.destroy(); basisPanel = null; } };
      /** Element av valfri klass (ui/bearbeta/any-class, P-615), when open. */ let anyClass = /** @type {any} */ (null);
      const closeAnyClass = () => { if (anyClass) { anyClass.destroy(); anyClass = null; } };
      const closePlacing = () => { if (placing) { placing.destroy(); placing = null; } };
      /** Ny … in Struktur (ui/bearbeta/structure-new, PLAN 27 b), when open: the form of a choice for its row; its step goes into Ändringar. */ let structureNew = null;
      /** The form of a change just asked for, which the next drawing of the inspector brings into sight. */ let formAsked = false;
      /** The card of a chosen object without a row (ui/bearbeta/record-card, P-510): a type, a group, a grid, a task … */ let record = null;
      const closeStructureNew = () => { if (structureNew) { structureNew.destroy(); structureNew = null; } };
      /** How the model shows in 3D: the panel 3D-bilden, and what it keeps from one drawing to the next (ui/bearbeta/model-scene). */
      const vr = D.require('viz/model-xr'); vr.ask();
      const scene = D.require('ui/bearbeta/model-scene').create({ shared: () => sharedNow(), handle: () => handle, render: () => { syncHead(); renderInspector(); }, model: () => ds, files: () => fedFiles, idOf: (slot, id) => fed.idOf(slot, id), view: () => viewNow(), seen: () => seenNow(), moved: () => { if (s.sectionOpen && handle) { sectionEl = sectionPanel(); sectionHandles(); renderInspector(); } }, showView: (v) => showSavedView(v), film: () => toggleStrip('viewfilm'), saved: () => { if (strip && strip.kind === 'viewfilm') void strip.view.changed(); } });
      /** The colour of a cloud's points (P-1097, ui/bearbeta/cloud-color). */
      const cloudColor = D.require('ui/bearbeta/cloud-color').create({ handle: () => handle, model: () => ds, failed: (err) => D.require('ui/overlays').failed(shell, err),
        metaOf: (slot) => { const f = slot ? fedFiles.find((x) => x.slot === slot) : null; return slot ? (store.get().datasets || []).find((d) => f && d.id === f.id) : ds; } });
      /** The colour of the ground (Väg 20, ui/bearbeta/terrain-color). */
      const lineStrip = D.require('ui/bearbeta/line-strip').create({ handle: () => (isDxf() ? null : handle), model: () => ds, changed: () => { void renderInspector(); } });
      const terrainColor = D.require('ui/bearbeta/terrain-color').create({ handle: () => (isDxf() ? null : handle), model: () => ds, file: () => shownFile(), datasets: () => store.get().datasets || [], failed: (err) => D.require('ui/overlays').failed(shell, err) });
      /** Snitt's box round a part of the model (P-965, ui/bearbeta/section-round). */
      const sectionRound = D.require('ui/bearbeta/section-round').create({ handle: () => handle, storeys: () => (facts().storeys || []).map((x) => x.name).filter(Boolean).reverse(), rows: (sql) => model.rowsOf(ds.id, sql), key: () => (ds ? `${ds.id}|${ds.updatedAt || ''}` : ''),
        marked: () => [...new Set(s.picked.concat(handle ? handle.marked() : []).map(Number))], loadRooms: () => (handle ? loadRooms(handle) : Promise.resolve()), box: () => (handle && handle.section().length ? draw.boxOfPlanes(handle.section(), sectionRange()) : null),
        statuses: () => model.statuses(ds.id), range: (turn) => sectionRange(turn),
        cut: (box) => { if (handle) handle.setSection(draw.boxPlanes(box)); }, render: () => { if (!s.sectionOpen || !handle) return; sectionEl = sectionPanel(); sectionHandles(); renderInspector(); } });
      /** Designalternativ (P-329, ui/bearbeta/design-options-panel): what the alternatives not shown hide, and its panel. */
      const designs = D.require('ui/bearbeta/design-options-panel').create({ model: () => ds, marked: () => [...new Set(s.picked.concat(handle ? handle.marked() : []).map(Number))].filter((id) => !fed.isLinked(id)), render: () => { syncHead(); renderInspector(); },
        apply: () => applyHidden(), remove: async (ids) => { const out = await toolStep('delete_elements', { ids, confirm: true, contents: null, container: null }); if (!out.error) renderInspector(); return out; } });
      /** Gångvägar (P-913, P-914, ui/bearbeta/ways-panel): the way to an exit and between two places, drawn on the storeys in plan. */
      const ways = D.require('ui/bearbeta/ways-panel').create({ model: () => ds, plan: () => plan, planHost: () => planHost, render: () => { syncHead(); renderInspector(); },
        bytes: () => (s.preview && s.preview.bytes ? s.preview.bytes : null), waiting: () => opsToCome().length, links: () => fedFiles.filter((f) => f.slot && !s.fedHidden.has(f.slot) && !D.require('data/model-links').isMesh((store.get().datasets || []).find((d) => d.id === f.id))).map((f) => ({ slot: f.slot, id: f.id, bytes: (s.filePreviews.get(f.slot) || {}).bytes || null })),
        showFloor: async (z) => {
        if (z !== null && !s.planRead) await readPlanForSnapping(); // so that the storey asked for is the first one shown
        const near = z === null ? null : ((s.planRead && s.planRead.storeys) || []).map((x) => ({ x, d: Math.abs(olStorey.frameOf(x).origin[2] - z) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d < 0.6 && keyOfPlan(near.x) !== s.plan && !(plan && Math.abs(plan.frame.origin[2] - z) < 0.01)) await showPlan(keyOfPlan(near.x)); else if (!s.plan) await showPlan(planKey());
      } });
      /** Lager in Visning och filter (ui/bearbeta/model-layers): the presentation layers, and what those hidden take out of the view. */
      const layers = D.require('ui/bearbeta/model-layers').create({ source: () => (ds && !isDxf() && facts().geometry !== 'server' ? shownFile() : null), datasetId: () => (ds ? ds.id : ''), apply: () => applyHidden(), look: () => looking(),
        marked: () => [...new Set(s.picked.concat(handle ? handle.marked() : []).map(Number))].filter((id) => !fed.isLinked(id)),
        add: async (name, args) => { let out = toolAdd(name, args) || {}; if (out.pending) { await out.pending.catch(() => null); out = toolAdd(name, args) || {}; } if (!out.error) renderInspector(); return out; } });
      /** What the design alternatives not shown and the layers hidden take out of the view. */
      const hiddenNow = () => { const off = layers.hidden(); return off.size ? new Set([...designs.hidden(), ...off]) : designs.hidden(); };
      /** What Dölj in the 3D view's menu has taken out of it, until Visa alla or another model (G757). @type {Set<number>} */ const putAway = new Set();
      function applyHidden() { showOnly(shownNow.own, shownNow.opts); if (plan) plan.setHidden(hiddenNow()); }
      /** Analysmodell (ui/bearbeta/analysis-section), likewise; asked for in Struktur; and the file's analysis models, read once a version. */ let analysing = /** @type {any} */ (null); let analysisAsked = /** @type {''|'now'|'open'|'folded'} */ (''); let analysisRead = /** @type {any} */ (null);
      /** Delar (ui/bearbeta/parts-section), likewise. */ let partsForm = /** @type {any} */ (null);
      const closeModelTools = (stay = false) => { if (partsForm) { partsForm.destroy(); partsForm = null; } if (analysing) { analysing.destroy(); analysing = null; } analysisAsked = ''; analysisRead = null; if (shaping) { shaping.destroy(); shaping = null; } if (modelTools) { modelTools.destroy(stay); modelTools = null; } };
      const closeSession = () => { if (ai) { ai.destroy(); ai = null; } aiShown = false; closeFileSessions(); };
      /**
       * Changes per file (federation step 2, B-199): a change set for each linked file whose element a step names, by its slot; its
       * steps go to that file's own model, previewed and approved there as a new version of it. @type {Map<number, any>}
       */
      const fileSessions = new Map();
      /** The change set of a linked file, made the first time a step names its element. @param {number} slot */
      function fileSession(slot) {
        if (fileSessions.has(slot)) return fileSessions.get(slot);
        const file = fedFiles.find((f) => f.slot === slot);
        if (!file || !D.has('ui/bearbeta/ai-panel')) return null;
        const panel = D.require('ui/bearbeta/ai-panel').create(ctx, { datasetId: file.id, mode: 'change', changesApart: true, drafts: true,
          preview: (pv) => setFilePreview(slot, pv), onChange: () => { if (slots) renderInspector(); }, onApproved: () => { backToView(); fileApproved(slot).catch((err) => D.require('ui/overlays').failed(shell, err)); } });
        fileSessions.set(slot, panel);
        return panel;
      }
      /** Ändringar i flera filer (ui/bearbeta/changes-together, P-12), made with the first step over several files. */ let together = null;
      function ensureTogether() {
        const fileOf = (slot) => { const f = fedFiles.find((x) => x.slot === slot); return f ? f.name : ''; };
        if (!together) together = D.require('ui/bearbeta/changes-together').create({ panel: (slot) => (slot ? fileSession(slot) : session('change')),
          sets: () => Array.from(fileSessions).map(([slot, panel]) => ({ slot, id: panel.state.changeset.datasetId, name: fileOf(slot), panel })).concat(ai && ai.state ? [{ slot: 0, id: ds.id, name: ds.name, panel: ai }] : []),
          changed: () => { if (slots) renderInspector(); }, redraw: () => redrawFederation(), said: (text, kind) => { shell.log(text, kind); ui.toast.show(text, { kind }); } });
        return together;
      }
      /**
       * The drafts of the linked files taken in with the drawing (P-484), and the change set of a link no longer in its slot closed; its
       * steps stay in its draft.
       */
      async function offerFileDrafts() {
        for (const [slot, p] of Array.from(fileSessions)) {
          if (p.state.approving || fedFiles.some((f) => f.slot === slot && f.id === p.state.changeset.datasetId)) continue;
          s.filePreviews.delete(slot);
          p.destroy(); fileSessions.delete(slot);
        }
        for (const f of fedFiles.filter((x) => x.slot && !fileSessions.has(x.slot))) {
          const found = await drafts.open(f.id);
          if (!found.current && !found.waiting.length) continue;
          await D.ensure(['ai']);
          if (!slots || !fedFiles.includes(f)) return;
          const panel = fileSession(f.slot);
          if (panel) { panel.offer(found); renderInspector(); }
        }
      }
      function closeFileSessions() { for (const p of fileSessions.values()) p.destroy(); fileSessions.clear(); s.filePreviews.clear(); together = null; }
      /**
       * A linked file's preview: its colours on its elements, or its candidate file drawn in its place (the view drawn again).
       * `keep` as in setPreview: the candidate's drawing stays while the approval works.
       * @param {number} slot @param {{bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>, keep?: boolean}|null} pv
       */
      async function setFilePreview(slot, pv) {
        const was = s.filePreviews.get(slot); const had = !!(was && (was.bytes || was.keep));
        if (pv) s.filePreviews.set(slot, pv); else s.filePreviews.delete(slot);
        if (pv && pv.keep) return;
        if (had || (pv && pv.bytes)) { await redrawFederation(); return; }
        if (pv && pv.colors) { if (handle) handle.setColors(pv.colors.map((g) => ({ color: g.color, ids: (g.ids || []).map((id) => fed.idOf(slot, Number(id))) }))); }
        else applyColors().catch((err) => D.log('model-view', err));
      }
      /** A linked file's change set approved: its new version drawn with the model, and Struktur read again. @param {number} slot */
      async function fileApproved(slot) {
        s.filePreviews.delete(slot);
        await redrawFederation();
      }
      /** The middle of what a drawing shows, in the model's own coordinates; null when nothing is drawn. @param {any} hd @returns {number[]|null} */
      function middleDrawn(hd) { const b = hd.boundsIfc ? hd.boundsIfc() : null; return b && b.min.every(Number.isFinite) ? b.min.map((/** @type {number} */ v, /** @type {number} */ k) => (v + b.max[k]) / 2) : null; }
      /** Whether what is drawn lies elsewhere than its middle before: farther off than twice its size, which nothing added to it reaches (G463). @param {any} hd @param {number[]|null|undefined} was */
      function movedAway(hd, was) {
        const now = was ? middleDrawn(hd) : null; if (!was || !now) return false;
        const b = hd.boundsIfc(); return Math.hypot(...now.map((v, k) => v - was[k])) > Math.max(50, 2 * Math.hypot(...b.max.map((/** @type {number} */ v, /** @type {number} */ k) => v - b.min[k])));
      }
      async function redrawFederation() {
        if (underway) await underway;
        if (!ds || !slots || isDxf()) return;
        letGo();
        await drawIfc(++seq);
        s.structureRead = null; showStructure();
        renderInspector();
        // Samordningsmodell tells at once that a file was linked or let go (G349).
        if (coordinating && coordinating.state.now.length && String(fedFiles.map((f) => f.id).sort()) !== String(coordinating.state.now.map((/** @type {any} */ f) => f.dataset).sort())) void coordinating.load(coordinating.state.id);
      }
      /** The session, made when first needed in the mode given and with the brief given; one that exists keeps its mode. */
      /** The steps handed over are of elements to look at once they are in the model: a copy's, not what was chosen before. */ let chooseMade = false;
      /** What an approval made, chosen: the elements its steps name, not the types they took along. @param {any} report */
      function chooseOf(report) {
        const ids = ((report && report.created) || []).filter((/** @type {any} */ x) => x.ref && !/(Type|Style)$/.test(String(x.ifc_class || ''))).map((/** @type {any} */ x) => Number(x.id));
        if (ids.length) markMany(ids).catch((err) => D.log('model-view', err));
      }
      function session(mode, brief) {
        if (!ai) ai = D.require('ui/bearbeta/ai-panel').create(ctx, { datasetId: ds.id, preview: setPreview, bounds: boundsOf, pictures: picturesOf, mode, brief: brief || '', keepTalk: true, second: () => looking(), markThrough, onChange: onSessionChange, changesApart: true, drafts: true, dropped: (was, now, gone, moved) => (modelTools ? modelTools.stepsGone(was, now, gone, moved) : null), typeOf: typeFactOf, along: (op) => D.require('data/plan-moves').alongOf(s.planRead && s.planRead.storeys, op),
          placeOf: (/** @type {number} */ id) => D.require('ui/bearbeta/change-steps').placeIn(s.planRead && s.planRead.storeys, id), readPlaces: () => readPlanForSnapping(), storeys: () => s.planRead && s.planRead.storeys, toDraw: (mode, question) => { if (!looking() || mode === 'ask') return false; toRita({ keys: { openModelAi: { datasetId: ds.id, mode, brief: question } } }); return true; }, auto: autoState, offers: stepOffers(), mark: (ids) => { void markMany(ids); },
          // A version that is not drawn anew (only facts changed) loses the preview's colours too.
          onApproved: (_result, report) => { if (modelTools) modelTools.approved(); backToView(); if (chooseMade) { chooseMade = false; chooseOf(report); } if (!s.preview && handle) applyColors().catch((err) => D.log('model-view', err)); }, onBack: () => { if (!aiShown) { aiShown = true; aiAsked = true; renderInspector(); } } });
        return ai;
      }
      /** What the steps offer and leave almost done (P-998), under them in Ändringar. */
      function stepOffers() {
        const id = ds.id; const rooms = roomOffers(); let reading = false; let first = /** @type {any} */ (null); const again = () => { if (ai && ds && ds.id === id) ai.render(); };
        const lowest = () => (s.planRead.storeys || []).slice().sort((a, b) => olStorey.frameOf(a).origin[2] - olStorey.frameOf(b).origin[2])[0] || null;
        const kit = { scope: id + '|', add: (name, args) => toolAdd(name, args), again, types: () => typesNow(), parameters: async (x) => (await D.require('data/ifc-ops').editInfoOf(id, x)).parameters,
          taken: () => { const p = ai && ai.state && ai.state.preview; return s.preview && s.preview.bytes ? { steps: Number(s.preview.steps) || 0, report: p && p.report } : { steps: 0, report: null }; },
          // The storeys of the file itself, for a draft that was opened with its preview: null until they are read.
          before: () => {
            if (!first) { first = { all: null }; quietly((async () => { const file = await model.original(id); if (!file || !ds || ds.id !== id) return; first.all = (await ifcStep.plan(file.bytes)).storeys || []; again(); })()); }
            return first.all;
          },
          plans: () => {
            if (s.planRead) return { of: (name) => (name ? storeyInFile(s.planRead, name) : lowest()), all: (s.planRead.storeys || []) };
            if (!reading) { reading = true; Promise.resolve(readPlanForSnapping()).then(() => { reading = false; if (s.planRead) again(); }); }
            return null;
          } }; const notes = D.require('ui/bearbeta/near-notes'); const near = notes.walls(kit); const fits = notes.fits(kit); const roofs = notes.roofs(kit); const covers = notes.covers(kit); const clads = notes.clads(kit); const bases = notes.bases(kit); const floors = notes.floors(kit);
        const others = D.require('ui/bearbeta/step-variants').create({ datasetId: id, changeset: () => ai && ai.state.changeset, types: () => typesNow(), stepText: (op) => (ai && ai.stepText ? ai.stepText(op) : ''), storeys: () => (s.planRead && s.planRead.storeys) || facts().storeys || [], said: (text) => ui.toast.show(text, { kind: 'ok' }),
          swap: (ops, from, count) => { const was = ai.state.changeset.ops.slice(from, from + count); if (!ai.swap(ops)) return false; if (modelTools) modelTools.swapped(was, ops.slice(from, from + count)); return true; } });
        const WALLS = /^(create_wall|create_elements|edit_element|transform_elements|rotate_elements|mirror_elements|copy_elements|delete_elements|split_wall|align_walls|change_type)$/;
        /** What changes a roof or a slab that walls are fitted to (P-964). */ const FITS = /^(edit_element|edit_storey|transform_elements|rotate_elements|mirror_elements|change_type|edit_type|update_type)$/;
        /** What draws, moves or shapes a slab, and what takes a wall from its room (P-1108). */ const FLOORS = /^(create_slab|create_elements|edit_element|transform_elements|delete_elements)$/;
        /** What moves a wall away from its roof and its rooms (P-1243, P-1249). */ const MOVES = /^(edit_element|transform_elements|rotate_elements|mirror_elements)$/;
        /** What leaves a wall's cladding with other ends, holes or top than the wall's. */ const CLADS = /^(edit_element|change_type|edit_type|transform_elements|rotate_elements|delete_elements|create_opening|move_opening|swap_fill|extend_walls|split_wall)$/;
        return (ops) => { const moves = ops.some((op) => MOVES.test(op.tool)); const list = [rooms(ops), moves ? roofs(ops) : null, moves ? bases(ops) : null, moves ? covers(ops) : null, ops.some((op) => CLADS.test(op.tool)) ? clads(ops) : null, ops.some((op) => WALLS.test(op.tool)) ? near(ops) : null, ops.some((op) => FLOORS.test(op.tool)) ? floors(ops) : null, ops.some((op) => FITS.test(op.tool)) ? fits(ops) : null, others(ops)].filter(Boolean); return list.length ? h('div', { class: 'dm-stack-sm' }, ...list) : null; };
      }
      /** The buttons of the element chosen (ui/bearbeta/chosen-offers); the storeys' plans are read for the classes that have some, once. @param {any} e */
      function chosenOffers(e) {
        const offers = D.require('ui/bearbeta/chosen-offers'); const { id } = ds;
        if (!offers.asks(e.typ) || (s.preview && s.preview.bytes)) return null;
        if (s.planRead) return offers.part({ id: Number(e.id), type: e.typ }, s.planRead.storeys || [], ai ? ai.state.changeset.ops : [], (name, args) => { const made = toolStep(name, args); made.then((out) => { if (out.error) ui.toast.show(out.error, { kind: 'error' }); renderInspector(); }); });
        if (offersFor !== id) { offersFor = id; Promise.resolve(readPlanForSnapping()).then(() => { offersFor = ''; if (ds && ds.id === id && s.planRead && s.selected === Number(e.id)) renderInspector(); }); }
        return null;
      }
      /** The model whose plans are being read for those buttons. */ let offersFor = '';
      /** Dela rummet and Slå ihop rummen under the steps (P-906); the storeys' plans are read when a step draws or deletes, once. */
      function roomOffers() {
        const id = ds.id; let asked = false;
        const part = D.require('ui/bearbeta/room-offers').create({ add: (name, args) => toolAdd(name, args), taken: () => (s.preview && s.preview.bytes ? Number(s.preview.steps) || 0 : 0), plans: () => {
          if (s.planRead) return { of: (name) => storeyInFile(s.planRead, name), all: s.planRead.storeys || [] };
          if (!asked) { asked = true; Promise.resolve(readPlanForSnapping()).then(() => { if (ai && ds && ds.id === id && s.planRead) ai.render(); }); }
          return null;
        } });
        return (ops) => (ops.length && !ops.some((op) => ['create_wall', 'create_separation_line', 'create_elements', 'delete_elements', 'transform_elements', 'rotate_elements', 'edit_element'].includes(op.tool)) ? null : part(ops));
      }
      /**
       * Whether a step may be previewed by itself now (P-40, ai-panel's `auto`): 'now' while the 3D view shows and no step is half
       * made, 'wait' while one is, since the view is drawn anew; '' in the other views, whose own drafts show the steps.
       */
      function autoState() {
        if (looking() || !slots || !host || onPlan() || (s.view !== '3d' && !both()) || !ds || isDxf()) return '';
        return !handle || (modelTools && modelTools.midway()) ? 'wait' : 'now';
      }
      /** The model whose drafts have been taken in. */ let draftsFor = '';
      /** The drafts found taken into the session, made for them. @param {string} id the dataset @param {any} found */
      function offerDrafts(id, found) {
        let later = false;
        D.ensure(['ai'], () => {
          if (!slots || !ds || ds.id !== id) return;
          const was = trial; trial = null;
          const shown = session(found.current ? found.current.mode : 'change').offer(found, was);
          if (shown) { s.preview = shown; drawnWith = heldBy(shown); madeRefs = shown.refs; } else if (was) setPreview(null).catch((err) => D.log('model-view', err));
          if (later) renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
        later = true;
      }
      /**
       * The session closed when nothing holds it any more: no AI shown, no tools, and an empty change set without a preview or work.
       * The linked files' change sets are their own and stay.
       */
      function dropSession() {
        const st = ai && ai.state;
        if (st && !aiShown && !st.changeset.ops.length && !st.waiting.length && !st.preview && !st.busy && !st.previewing && !st.approving && !st.proposing) { ai.destroy(); ai = null; aiShown = false; }
      }
      /** Whether the card Ändringar shows: with the AI in a mode that changes, and whenever the change set has steps or a preview. */
      // Also while a draft waits for the person (P-484).
      // Also while a proposal sent to the server is in view (B-168): its trial and approval outlive the change set.
      const changesShown = () => !!ai && ((aiShown && ai.state.mode !== 'ask') || ai.state.changeset.ops.length > 0 || ai.state.waiting.length > 0 || !!ai.state.preview || !!ai.state.proposed || ai.comparing());
      /** Whether the inspector drawn last has the card Ändringar: a change set that empties or fills draws the inspector again. */
      let changesIn = false;
      /** The underlays laid with storeys made for them go and come with those storeys (P-1844), once the changes have settled. */
      let followTimer = 0;
      function followStoreys() {
        clearTimeout(followTimer);
        followTimer = setTimeout(() => { followPlanned(); if (ds && slots && !isDxf() && !options.onDraw) planUnderlays.follow(ds.id, partsHost.storeyList().map((x) => Object.assign({ key: x.key, name: x.name }, x.id === undefined ? {} : { id: x.id }))); }, 300);
      }
      function onSessionChange() {
        drawDraft(); syncHead(); followStoreys();
        if (editor && editor.stepsChanged) editor.stepsChanged();
        // A measurement whose step was rejected can be added again (P-1626).
        if (modelTools && modelTools.state.tool === 'measure' && modelTools.state.written.size) modelTools.render();
        if (changesSection && ai) changesSection.setAttribute('count', i18n.formatNumber(ai.state.changeset.ops.length));
        if (slots && ai && (changesShown() && !looking()) !== changesIn) renderInspector();
        if (strip && strip.view.sync) strip.view.sync();
        // STEP-kod's lines changed by the change set's steps (Ändra attribut) take the change colour at once.
        if (step) step.setColors(stepColors());
        if (approvalsPanel) approvalsPanel.sync(); if (phasesPanel) phasesPanel.sync();
        syncWaiting(); syncStrip(); if (s.object.open && originPart) quietly(ownPlacement());
      }
      /** The panel Jämför versioner, when open. */ let compare = null;
      /** The card Ändringsförslag på servern, for a model fetched from a Dataregium (decision F43 b, step 5). */ let proposals = null;
      /** Whether the BCF issues show: the tier, and for a model from a CDE that server's own tier (platform/tier). */
      /** The document on a server a model came from, null for one of this computer's own. @param {any} x */
      const cdeSource = (x) => { const cde = x && x.source && x.source.cde; return cde && cde.connectorId && cde.documentId ? cde : null; };
      const bcfShown = () => tier.shows('cde.bcf', { server: ds && ds.source && ds.source.cde ? ds.source.cde.connectorId : '' });

      const isDxf = () => model.isDxf(ds);
      const whereSql = () => {
        return model.whereOf(s.filter.vaning && !isDxf() ? Object.assign({}, s.filter, { further: furtherIn(s.filter.vaning) }) : s.filter, isDxf(), parties.groupsOf(ds));
      };
      /** The models drawn: this one and its linked ones. */
      const modelsDrawn = () => (fedFiles.length ? fedFiles.map((f) => f.id) : ds ? [ds.id] : []).map((id) => (ds && id === ds.id ? ds : (store.get().datasets || []).find((d) => d.id === id))).filter(Boolean);
      /** The filter by responsible party, with the linked models' parties once they are drawn; hidden while no file says any. @type {any} */
      let partyEl = null; let searchEl = /** @type {any} */ (null);
      function partyFilter() {
        partyEl = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.filter.party'), inline: true }));
        const el = partyEl;
        el.addEventListener('change', () => { s.filter.party = el.value; applyFilter(); });
        syncParties();
        return el;
      }
      function syncParties() {
        if (!partyEl) return;
        const list = parties.listOf(modelsDrawn());
        partyEl.options = [{ value: '', label: t('model.filter.party') }].concat(list.map((x) => ({ value: x.name, label: `${x.name} (${i18n.formatNumber(x.count)})` })));
        partyEl.value = s.filter.party;
        partyEl.hidden = !list.length;
      }
      /** Who answers for an element of the drawing (data/model-parties, P-86), by its federated id. */
      function partyNamer() {
        const of = parties.namer(modelsDrawn()); const at = new Map(fedFiles.map((f) => [f.slot, f.id]));
        return (id) => { const x = fed.split(Number(id)); return of(x.slot ? at.get(x.slot) : ds.id, x.id); };
      }
      /** Ansvar per fackområde (ui/bearbeta/party-parts, P-86): its steps land in Ändringar for the model it was opened on. */
      function openPartyParts() {
        const model_ = ds;
        withTools((tools) => {
          D.ensure(['draw'], () => D.require('ui/bearbeta/party-parts').open(ctx, model_, (steps) => {
            if (!ds || ds.id !== model_.id) return false;
            const ok = tools.addAll(steps);
            if (!ok && tools.state.error) ui.toast.show(tools.state.error, { kind: 'error' });
            renderInspector();
            return ok;
          })).catch((err) => D.require('ui/overlays').failed(shell, err));
        });
      }
      const facts = () => (ds && ds.model) || {};
      /** The axis that is up in the mesh drawn (G461). */ let drawnAxis = /** @type {string|undefined} */ (undefined);
      /**
       * Whether the view only looks and marks (P-1068, F649 b): Bearbeta's 3D, 2D and drawing, where Rita, with this same view, has the
       * tools that change the form. STEP and the graph are Bearbeta's own and change the file there.
       */
      const looking = () => !!options.onDraw && s.view !== 'step' && s.view !== 'graph';
      /** The way to Rita, with a command of its view, or with what the store is to ask for. @param {{command?: string, keys?: any}} [how] */
      const toRita = (how) => { options.onDraw(how); };
      /** What was asked for changes the form: said, with the way there. */
      const sayRita = () => { ui.toast.show(t('rita.only'), { kind: 'info', action: { label: t('rita.open'), onClick: () => toRita() } }); };
      /** The steps that wait for approval, in this model's change set and its linked files', with the drafts from before. */
      const waitingSteps = () => [ai && ai.state].concat(Array.from(fileSessions.values()).map((p) => p.state)).filter(Boolean).reduce((n, st) => n + st.changeset.ops.length + st.waiting.reduce((k, d) => k + d.ops.length, 0), 0);
      /** The line under Bearbeta's view: the steps are listed and approved in Rita and in STEP. @type {HTMLElement|null} */
      let waitingEl = null; let waitingSaid = -1;
      function syncWaiting() {
        const n = ds && slots && looking() && !isDxf() ? waitingSteps() : 0;
        const pane = slots ? slots.center.querySelector('[data-model-pane]') : null;
        if (!waitingEl) waitingEl = h('div', { class: 'dm-view-hint-line', 'data-model-waiting': '', hidden: true });
        if (pane && waitingEl.parentElement !== pane && n) pane.insertBefore(waitingEl, barEl && barEl.parentElement === pane ? barEl : null);
        if (n === waitingSaid && waitingEl.hidden === !n) return;
        waitingSaid = n; waitingEl.hidden = !n;
        replace(waitingEl, n ? h('div', { class: 'dm-view-hint', role: 'status' }, h('span', { class: 'dm-view-hint-step', text: t('rita.waiting', { n }) }),
          ui.button({ label: t('rita.waiting.show'), icon: 'pen-tool', size: 'sm', variant: 'ghost', title: t('rita.waiting.show.tip'), 'data-model-waiting-show': '', onClick: () => toRita() })) : null);
      }
      /**
       * The strip over the view in Rita (P-2395): how many changes wait, with Godkänn and Ta bort, and what is wrong with them. What is drawn
       * is in the model only when it is approved, and Ändringar may be out of sight or closed. It lies over the view, which keeps its size.
       * @type {HTMLElement|null}
       */
      let stripEl = null; let stripSaid = '';
      /** What a check of the previewed change found a fault in, in the colour of faults with a sign of its own, in 3D and in 2D, instead of as new or changed (B-437). */
      function syncFaults() {
        const p = s.preview; if (!p || !p.refs || !p.colors || !ai) return;
        const ids = ai.faultIds(); if (ids.join() === (p.faults || []).join()) return;
        const plain = p.plain || p.colors; const bad = new Set(ids); const color = getComputedStyle(document.documentElement).getPropertyValue('--dm-error').trim();
        Object.assign(p, { plain, faults: ids, colors: plain.map((/** @type {any} */ g) => Object.assign({}, g, { ids: g.ids.filter((/** @type {number} */ id) => !bad.has(id)) })).concat(ids.length ? [{ kind: 'fault', color, ids, fault: true }] : []).filter((/** @type {any} */ g) => g.ids.length) });
        if (handle && !dayState) handle.setColors(p.colors);
        if (plan && plan.setFaults) plan.setFaults(ids);
      }
      function syncStrip() {
        syncFaults();
        const st = ds && slots && !looking() && !isDxf() && s.view !== 'step' && s.view !== 'graph' && ai ? ai.state : null; const n = st ? st.changeset.ops.length : 0;
        const pane = n ? slots.center.querySelector('[data-model-pane]') : null;
        if (!n || !pane || !st) { if (stripEl) { stripEl.hidden = true; replace(stripEl); } stripSaid = ''; return; }
        if (!stripEl) stripEl = h('div', { class: 'dm-model-waits', 'data-model-waits': '', role: 'status' });
        overOf(pane).prepend(stripEl);
        const errors = st.preview && st.preview.report ? Number(st.preview.report.errors) || 0 : 0; const work = st.approving ? 'approving' : st.previewing ? 'trying' : st.preview && st.preview.check === 'waiting' ? 'checking' : '';
        const at = work ? [] : ai.atFault(); const seeking = !work && !at.length && ai.looking(); const wrong = work ? '' : at.length && n > 1 ? ai.faultText(true) : seeking ? '' : st.error && st.errorAt === 'changes' ? st.error : errors ? t('ai.change.findings', { n: errors }) : '';
        const brief = wrong && at.length && n > 1 ? ai.faultText(true, true) : wrong; const look = !st.preview && !ai.ownSteps(); const parts = D.has('data/layer-parts') ? D.require('data/layer-parts').remembered(st.changeset.ops) : null; const off = !!work && work !== 'checking' || !!st.busy || !!st.proposing;
        // On a phone the strip would reach over the middle of the plan, where the next point is pressed: only Godkänn keeps its word there.
        const small = innerWidth < 760; const said = JSON.stringify([n, work, wrong, brief, look, off, !!st.preview, errors, parts, at, seeking, small]);
        if (said === stripSaid && !stripEl.hidden) return;
        stripSaid = said; stripEl.hidden = false;
        const panel = ai;
        replace(stripEl,
          brief !== wrong ? h('span', { class: 'dm-error', 'data-tip': wrong, 'data-model-waits-said': 'error' }, h('span', { 'aria-hidden': 'true', text: brief }), h('span', { class: 'dm-visually-hidden', text: wrong })) : h('span', { class: wrong ? 'dm-error' : null, 'data-tip': wrong || null, 'data-model-waits-said': wrong ? 'error' : work || 'wait', text: wrong || seeking && ai.faultText() || t(work ? 'rita.strip.' + work : 'rita.strip', { n }) + (parts !== null && !work && !seeking ? t('rita.strip.parts', { n: i18n.formatNumber(parts) }) : '') }),
          h('div', { class: 'dm-row-wrap' },
            // With a step at fault among others only that one can be taken away here, and the rest is done in the panel.
            at.length && n > 1 ? null : ui.button({ label: t(look ? 'ai.change.preview' : 'ai.change.approve'), icon: look ? 'eye' : 'check', size: 'sm', loading: !!work, disabled: off || work === 'checking' || errors > 0 || at.length > 0, title: t(look ? 'rita.strip.look.tip' : 'rita.strip.approve.tip'), 'data-model-waits-approve': '', onClick: () => { void panel.approveAtView(); } }),
            at.length && n > 1 ? ui.button({ label: t('changes.step.drop', { step: i18n.formatNumber(at[0] + 1) }), icon: 'x', size: 'sm', disabled: off, title: t('changes.step.drop.tip'), 'data-model-waits-drop': String(at[0] + 1), onClick: () => { void panel.dropStep(at[0]); } }) : null,
            at.length && n > 1 ? null : ui.button({ label: t('rita.strip.remove'), icon: 'trash-2', 'icon-only': small, size: 'sm', variant: 'ghost', disabled: off, title: t('rita.strip.remove.tip'), 'data-model-waits-remove': '', onClick: () => { void panel.rejectAsked(t('rita.strip.remove')); } }),
            ui.button({ label: t('rita.strip.show'), icon: 'list', 'icon-only': small, size: 'sm', variant: 'ghost', title: t('rita.strip.show.tip'), 'data-model-waits-show': '', onClick: () => { showSteps('changes'); renderInspector(); } })));
      }
      /** What lies over the view's upper left corner: the steps that wait, and the chosen element's measures under them. @type {HTMLElement|null} */
      let overEl = null;
      function overOf(/** @type {Element} */ pane) { if (!overEl) overEl = h('div', { class: 'dm-model-over' }); if (overEl.parentElement !== pane) pane.appendChild(overEl); return overEl; }
      /** The chosen element's width, height and thickness (P-2398, data/element-measures), kept for the element and the file shown. @type {{key: string, list: any[]|null, asked: Promise<any[]>}|null} */
      let measuredNow = null;
      function measuresOf(/** @type {any} */ e) {
        const src = shownFile(); const id = Number(e.id); const from = src && src.ops.length ? JSON.stringify(src.ops).length : 0; const key = `${id}|${src ? src.key : ''}|${src ? src.ops.length : 0}|${from}|${handle ? 1 : 0}`;
        if (measuredNow && measuredNow.key === key) return measuredNow;
        const mine = { key, list: /** @type {any[]|null} */ (null), asked: /** @type {Promise<any[]>} */ (Promise.resolve([])) }; measuredNow = mine; const of = ds.id;
        mine.asked = (async () => {
          const [shape, quantities, properties] = await Promise.all([src && facts().geometry !== 'server' ? D.require('data/ifc-step').shape(src.key, src.bytes, id).catch(() => null) : null, model.quantities(of, id).catch(() => []), model.properties(of, id).catch(() => [])]);
          const st = handle && handle.meshes.stats.get(id);
          mine.list = D.require('data/element-measures').of({ cls: String(e.typ || ''), facts: shape, state: shape && src ? D.require('data/shape-edit').stateOf(shape, src.ops) : null, box: st ? st.max[1] - st.min[1] : null,
            values: quantities.map((/** @type {any} */ r) => ({ name: r.namn, value: r.varde, unit: r.enhet })).concat(properties.map((/** @type {any} */ r) => ({ name: r.namn, value: r.tal, unit: r.enhet }))) });
          return mine.list;
        })();
        return mine;
      }
      const measureSaid = (/** @type {number} */ v) => i18n.formatNumber(v, { useGrouping: false, maximumFractionDigits: 3 }) + ' m';
      /** The line where the person pressed: what it is and its measures. @type {HTMLElement|null} */
      let saidEl = null;
      function sayMeasures(/** @type {any} */ e) {
        const pane = slots && s.view !== 'step' && s.view !== 'graph' ? slots.center.querySelector('[data-model-pane]') : null;
        const own = e && pane && !isDxf() && !isMesh() && !facts().points && !fed.isLinked(Number(e.id)) && !PLACES.test(e.typ) && !/^IfcProject/.test(String(e.typ || '')) && !(modelTools && modelTools.state.tool);
        if (!own || !pane) { if (saidEl) { saidEl.hidden = true; saidEl.textContent = ''; } return; }
        if (!saidEl) saidEl = h('div', { class: 'dm-model-said', 'data-model-said': '', role: 'status' });
        overOf(pane).appendChild(saidEl); const el = saidEl; const got = measuresOf(e);
        const show = (/** @type {any[]} */ list) => {
          if (s.lastElement !== e || el !== saidEl) return;
          el.hidden = !list.length; if (!list.length) return;
          const word = D.require('ui/thing-words').classWord(String(e.typ || '')); const line = [word.charAt(0).toUpperCase() + word.slice(1)].concat(list.map((m) => `${D.inline(t('model.shape.measure.' + m.key))} ${measureSaid(m.value)}`)).join(' · ');
          if (el.textContent !== line) el.textContent = line;
        };
        if (got.list) show(got.list); else { el.hidden = true; got.asked.then(show, () => {}); }
      }
      /** The same measures first in the inspector, with where a thickness comes from and the way to change them. @param {any} e @param {boolean} editable */
      function measuresTop(e, editable) {
        const box = h('div', { class: 'dm-stack-xs', 'data-model-measures': '' }); const got = measuresOf(e);
        const show = (/** @type {any[]} */ list) => {
          box.setAttribute('data-model-measures', list.map((m) => m.key).join(' ')); if (!list.length) return;
          replace(box, kv(list.map((m) => ({ label: t('model.shape.measure.' + m.key), value: measureSaid(m.value) + (m.from ? ' ' + t('model.measures.from', { name: m.from }) : '') }))),
            editable ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.measures.edit'), icon: 'ruler', size: 'sm', title: t('model.measures.edit.tip'), 'data-model-measures-edit': '', onClick: () => { if (!(editor && editor.id === Number(e.id))) openEditor(e); } })) : null);
        };
        if (got.list) show(got.list); else got.asked.then(show, () => {});
        return box;
      }
      /** Points or surfaces without a building model: they are looked at and measured, and no IFC is written in them. */
      const isMesh = () => facts().geometry === 'mesh';
      const fmt = (v, digits = 2) => (typeof v === 'number' ? i18n.formatNumber(Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)) : String(v === null || v === undefined ? '' : v));

      /** The picture of the drawing before, shown until the next one is drawn (P-41). @type {HTMLElement|null} */ let still = null;
      /** What the drawing before left on the graphics card for the next one of the same model (viz/model-handed), until that has taken it. @type {{take: (preserve: boolean) => any, free: () => void}|null} */ let spare = null;
      const letSpare = () => { if (spare) spare.free(); spare = null; };
      /** The same for the storey in plan. @type {{storey: string, id: string, el: HTMLElement}|null} */ let planStill = null;
      /** The view is to have the focus once it is drawn. */ let viewFocus = false; /** ... until the person's next press: what an approval leaves in the inspector is not where the person went. */ let fromPanel = false;
      /** The candidate file the 3D view shows, null while it shows the dataset's own. @type {Uint8Array|null} */ let drawnCandidate = null;
      /**
       * The candidate of the drawing begun last, null when it is of the dataset's own file: the new version after an approval may still
       * be on its way when the next step is made, and is not begun again for it (B-168).
       * @type {Uint8Array|null}
       */
      let begunCandidate = null;
      /** How many of the change set's steps the candidate shown has. */ let drawnSteps = 0;
      /** Lets go of the 3D drawing for a new one of the same model: its picture and its camera stay until that is drawn. */
      function letGo() {
        if (!handle) return;
        // A model without geometry has no view to keep: the first elements are fitted to.
        holdFocus(host);
        s.lastView = handle.info.elements ? Object.assign(handle.view(), { coordination: handle.meshes.coordination, middle: middleDrawn(handle), axis: drawnAxis }) : null;
        still = handle.still();
        if (shaping) shaping.detach(true);
        letSpare(); spare = handle.handOver(); handle = null;
        if (host) host.prepend(still);
      }
      /** The preview the view was left with, until its change set is taken in again. @type {any} */ let trial = null;
      /** What the view was left with in the mode before (ui/bearbeta/kept-view), until its first drawing has taken it. @type {any} */
      let back = options.kept || null; const begunThere = (back && back.begun) || '';
      if (back) {
        for (const k of KEPT) if (k in back.state) s[k] = back.state[k];
        s.id = back.id; still = back.still; planStill = back.planStill; planKept = back.planKept; fedFiles = back.files; navMode = back.navMode;
        box = back.box; dxfOrigin = back.dxfOrigin; trial = back.trial || null;
        // The steps previewed and not approved are drawn at once, not after the model without them (P-1063).
        if (trial) s.preview = trial.shown;
      }
      /**
       * How the view looks as it is left for another mode: what is shown and chosen, the camera, the tool and panels open, and the
       * picture of it (P-994). A step half made and a panel's fields go with the view; the steps made are in the drafts.
       */
      function keep() {
        if (!ds || !slots || s.id !== ds.id) return null;
        // Left again before it was drawn: what it came with goes on as it was.
        const open = back ? back.open : { tool: modelTools ? modelTools.state.tool : '', strip: strip ? strip.kind : '', issues: !!issues, phases: !!phasesPanel, approvals: !!approvalsPanel, findings: !!findingMarks, placing: !!placing, siting: !!siting, aligning: aligning ? aligning.state.slot : 0, layers: isDxf() ? [] : layers.names() };
        if (carried && !back) Object.assign(open, { tool: open.tool || carried.tool, strip: carried.strip, phases: carried.phases, placing: carried.placing, siting: carried.siting, aligning: carried.aligning });
        keepPlan();
        // The line that says what the tool wants comes after the plan is drawn anew, and moves its middle (holdStill): kept with the height it had.
        if (planKept && plan && plan.name === s.plan) planKept.height = planKept.now;
        if (handle) { s.lastView = handle.info.elements ? Object.assign(handle.view(), { coordination: handle.meshes.coordination, middle: middleDrawn(handle), axis: drawnAxis }) : null; still = handle.still(); }
        if (plan && plan.name === s.plan) { const el = plan.still(); planStill = el ? { storey: s.plan, id: ds.id, el } : null; }
        const state = {}; for (const k of KEPT) state[k] = s[k];
        if (wideBoth) state.view = 'both';
        // Left again before a step half made was taken up: it goes on as it was.
        const step = back ? null : modelTools ? Object.assign(modelTools.half(), { at: ds.updatedAt }) : null;
        if (step && halfStep) step.points = halfStep.points;
        const drawn = carried && !back && !(modelTools && modelTools.state.tool) ? carried.half : null;
        const lost = step ? step.lost : ''; if (step) step.lost = '';
        const tried = trial || (ai && s.preview && s.preview.bytes ? ai.trial() : null);
        return { state, trial: tried && s.preview && tried.shown.bytes === s.preview.bytes ? tried : null, still, planStill, planKept, files: fedFiles, navMode, box, dxfOrigin, open: step ? Object.assign({}, open, { half: drawn || step }) : open, lost: drawn ? '' : lost };
      }
      /** The name of the tool that a step is half made with, or ''. */
      function begun() {
        if (back) return back.begun || '';
        if (carriedBegun && !(modelTools && modelTools.state.tool)) return carriedBegun;
        const h = !ds || !slots || !modelTools ? null : modelTools.half(); const p = h && h.points;
        return h ? h.lost || (p && ['chain', 'outline', 'measure', 'measure3'].some((k) => p[k] && p[k].length) || (p && p.base) ? t('model.edit.tool.' + h.tool) : '') : '';
      }
      /** The version of the model that the marked elements were last held against. */
      let markedAt = '';
      /** The elements kept that the model, or a file linked to it, still has. */
      async function stillThere() {
        const own = (id) => !fed.isLinked(id);
        fedFiles = fedFiles.filter((f) => !f.slot || (store.get().datasets || []).some((d) => d.id === f.id));
        const ids = [...new Set([s.selected, ...s.picked, ...(s.isolated || []), ...s.stack.map((x) => x.id)].filter((id) => id !== null && id !== undefined))].map(Number);
        const has = new Set(ids.filter((id) => !own(id) && fedFiles.some((f) => f.slot === fed.split(id).slot)));
        const mine = ids.filter((id) => own(id) && Number.isInteger(id));
        if (mine.length) for (const r of await model.rowsOf(ds.id, `select id from data where id in (${mine.join(',')})`)) has.add(Number(r.id));
        // An object without a row (a zone, a system) stays chosen while Struktur's reading has it (G530); the next reading tells if it has gone.
        if (recordOnly() && structureNodes[String(s.structureOwn)]) has.add(Number(s.structureOwn));
        const there = (id) => has.has(Number(id));
        s.picked = s.picked.filter(there); s.stack = s.stack.filter((x) => there(x.id));
        if (!there(s.selected)) s.selected = s.picked.length ? s.picked[s.picked.length - 1] : null;
        if (s.isolated) { s.isolated = s.isolated.filter(there); if (!s.isolated.length) s.isolated = null; }
      }
      /** The tool and the panels that were open, opened again. @param {any} open */
      function reopen(open) {
        if (isDxf()) return;
        // Rita's tool, half drawn step and panels wait for the way back there; Bearbeta's view opens what only looks.
        if (looking()) {
          carried = open; carriedBegun = open.tool === 'measure' ? '' : begunThere;
          open = Object.assign({}, open, { tool: open.tool === 'measure' ? 'measure' : '', half: open.tool === 'measure' ? open.half : null, strip: '', phases: false, placing: false, siting: false, aligning: 0 });
        }
        const id = ds.id;
        const step = open.half;
        // The file changed meanwhile: what points at something in it by its id may be gone.
        if (step && step.at !== ds.updatedAt) for (const k of ['types', 'cut', 'copy', 'copyStoreys']) delete step.fields[k];
        const hand = open.tool === 'measure' ? 'model-tool:measure' : '';
        if (step) withTools((tools) => { if (ds && ds.id === id && !tools.state.tool) tools.refill(step.fields); }, hand);
        if (open.tool) withTools((tools) => { if (!ds || ds.id !== id) return; if (tools.state.tool !== open.tool) tools.use(open.tool); if (step && step.points) { halfStep = { tool: open.tool, points: step.points }; takeUpStep(); } renderInspector(); }, hand);
        if (open.strip && !strip) queueMicrotask(() => { if (slots && ds && ds.id === id && !strip) toggleStrip(open.strip); });
        if (open.issues && !issues && bcfShown()) openIssues();
        if (open.phases && !phasesPanel) togglePhases();
        if (open.approvals && !approvalsPanel) toggleApprovals();
        if (open.findings && !findingMarks) toggleFindingMarks();
        if (open.placing && !placing) togglePlacing();
        if (open.siting && !siting) toggleSiting(); else if (open.aligning && !aligning) toggleAligning(open.aligning);
      }
      /** A step half made in the view left (P-1062), until the 3D view or the storey it lies in is drawn. @type {{tool: string, points: any}|null} */
      let halfStep = null;
      function takeUpStep() {
        if (!halfStep || !modelTools || !(s.plan ? plan && plan.name === s.plan : handle)) return;
        const step = halfStep; halfStep = null;
        if (modelTools.state.tool === step.tool) modelTools.takeUp(step.points);
      }
      /** What Rita had open when it was left for this view, and the name of what was half drawn there. */ let carried = /** @type {any} */ (null); let carriedBegun = '';
      const scoped = () => `${s.id}|${s.selected}|${s.picked.join()}`;
      function destroy() {
        D.require('ui/typing').within('model', null);
        seq++; for (const go of drawnWaiting.splice(0)) go(false);
        still = null; planStill = null; viewFocus = false; drawnCandidate = null;
        if (structureSize) { structureSize.disconnect(); structureSize = null; }
        structureSide = null; structureView = null; structureDrawn = null; watchFold(null);
        clearTimeout(searchTimer); clearTimeout(meterTimer); clearTimeout(draftFrame.timer); meterEl = null;
        if (headFit) { headFit.disconnect(); headFit = null; }
        document.removeEventListener('keydown', onAll); document.removeEventListener('keydown', onClip); if (narrowQuery) narrowQuery.removeEventListener('change', onWidth); toolFold.destroy(); if (shutEye) { shutEye.disconnect(); shutEye = null; }
        offTheme(); lineStrip.destroy();
        if (handle) { handle.destroy(); handle = null; } letSpare();
        if (plan) { plan.destroy(); plan = null; }
        if (objectView) { objectView.destroy(); objectView = null; } if (typeView) { typeView.destroy(); typeView = null; } ownPlaced = null; if (wholeMode) { wholeMode.destroy(); wholeMode = null; }
        if (removeDrag) { removeDrag(); removeDrag = null; }
        closeModelTools(true); closeEditor(); closeBatch(); closePlacing(); closeAligning(); closeSiting(); closeCoordinating(); closePhases(); closeApprovals(); closeFindingMarks(); dropSpots(); closeStructureNew(); closeStrip(); closeBasis(); closeAnyClass(); if (record) { record.destroy(); record = null; } if (issues) { issues.destroy(); issues = null; } closeSession(); if (compare) { compare.destroy(); compare = null; }
        if (proposals) { proposals.destroy(); proposals = null; }
        if (step) { step.destroy(); step = null; }
        if (graph) { graph.destroy(); graph = null; }
        if (unEdit) { unEdit(); unEdit = null; }
        if (unRemote) { unRemote(); unRemote = null; }
        if (unLinks) { unLinks(); unLinks = null; }
        if (unMarks) { unMarks(); unMarks = null; }
        if (dockEl) D.require('ui/overlays').toast.past(dockEl.closest('[data-model-pane]') || dockEl);
        toolLeft(); slots = null; host = null; svgEl = null; barEl = null; planHost = null; navEl = null; dockEl = null; filterEl = null; toolSection = null; changesSection = null; actions3d = null;
        // What was read of the file is large, and whoever still knows of the view is not to keep it (P-3177).
        s.planRead = null; planFrom = ''; fedMeshes = null; if (ds) D.require('ui/bearbeta/unsaved').rest(ds.id);
      }

      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target */
      function render(dataset, target) {
        let over = () => {}; const mine = underway = new Promise((resolve) => { over = () => { if (underway === mine) underway = null; resolve(null); }; });
        const drawn = renderNow(dataset, target, over); drawn.then(over, over);
        return drawn;
      }
      /** Until the head and its filters are made: a new drawing of the 3D view alone waits for them, or they stay as they were (G455). @type {Promise<any>|null} */ let underway = null;
      /** @param {any} dataset @param {{center: HTMLElement, right: HTMLElement}} target @param {() => void} begun called when only the drawing is left */
      async function renderNow(dataset, target, begun) {
        // The names in Utpekade och markerade are read again: an approved step may have changed a class or a name (P-47).
        s.names = new Map(); drawFailed = false; D.require('ui/typing').within('model', scoped);
        // A new drawing of the same model (a store update, a saved table) keeps the camera, its projection and its section.
        if (handle) { if (s.id === dataset.id) letGo(); else { handle.destroy(); handle = null; } }
        if (s.id !== dataset.id) { letSpare(); carried = null; carriedBegun = ''; still = null; planStill = null; drawnCandidate = null; begunCandidate = null; trial = null; }
        letPlanGo();
        if (removeDrag) { removeDrag(); removeDrag = null; }
        slots = target;
        const my = ++seq;
        if (!unRemote) unRemote = datasets.subscribe((type, x) => {
          if (type !== 'remote' || !x || x.action !== 'saved' || !slots || !ds || x.id === ds.id || !fedFiles.some((f) => f.slot && f.id === x.id)) return;
          ctx.ui.toast.show(t('sync.saved', { name: x.name || x.id }), { kind: 'info' });
          redrawFederation().catch((err) => D.log('model-view', err));
        });
        if (!unMarks) unMarks = D.require('data/ai-marks').subscribe((id) => { if (slots && ds && id === ds.id) showAi().catch((err) => D.log('model-view', 'ai marks', err)); });
        if (!unLinks) unLinks = D.require('data/model-links').subscribe((id) => { if (slots && ds && id === ds.id) redrawFederation().catch((err) => D.log('model-view', err)); });
        if (!unEdit) unEdit = editApps.subscribe((id) => { if (slots && ds && (id === ds.id || id === '*')) renderInspector(); });
        const other = s.id !== dataset.id;
        if (other) { s.id = dataset.id; draftsFor = ''; s.sheet = ''; s.filter = emptyFilter(); s.selected = null; s.picked = []; s.stack = []; s.stackFrom = ''; s.many = false; s.boxMode = false; s.names = new Map(); s.hidden = new Set(); s.preview = null; s.isolated = null; s.object = D.require('ui/bearbeta/object-view').fresh(); putAway.clear(); if (details) details.reset(); s.sectionOpen = false; scene.reset(); designs.reset(); ways.reset(); s.sectionPlanes = null; s.lastView = null; s.pendingViewpoint = null; s.pendingSeen = null; issueSeen = false; s.viewNext = null; s.plan = ''; s.siteOn = false; s.siteGround = null; s.sitePhoto = null; s.siteLayers = new Map(); s.layerItem = null; s.structure = ''; s.structureRead = null; s.structureSearch = ''; s.colorBy = ''; s.colorLegend = []; s.fedHidden = new Set(); s.fedMissing = []; s.fedMixed = []; fedFiles = []; fedMeshes = null; geo = null; geoAsked = false; closeModelTools(true); closeEditor(); closePlacing(); closeAligning(); closeSiting(); closeCoordinating(); closePhases(); closeApprovals(); closeFindingMarks(); dropSpots(); closeStructureNew(); closeStrip(); closeBasis(); closeAnyClass(); if (record) { record.destroy(); record = null; } if (issues) { issues.destroy(); issues = null; } closeSession(); if (compare) { compare.destroy(); compare = null; } if (proposals) { proposals.destroy(); proposals = null; } if (step) { step.destroy(); step = null; } if (graph) { graph.destroy(); graph = null; } }
        ds = dataset; scene.written(`${dataset.id}:${dataset.updatedAt || ''}`);
        if (phasesPanel && phasesOf !== `${dataset.id}:${dataset.updatedAt || ''}`) { phasesOf = `${dataset.id}:${dataset.updatedAt || ''}`; phasesPanel.refresh().catch((err) => D.log('model-view', err)); }
        if (approvalsPanel && approvalsOf !== `${dataset.id}:${dataset.updatedAt || ''}`) { approvalsOf = `${dataset.id}:${dataset.updatedAt || ''}`; approvalsPanel.refresh().catch((err) => D.log('model-view', err)); }
        // Back from Kontrollera, where a finding may have been approved.
        if (findingMarks) void findingMarks.load(false);
        // Another version of the server document (adopted, gone back to, updated): Jämför versioner starts again from it (B-168).
        if (compare && !isDxf() && compare.version !== D.require('ui/bearbeta/model-compare').versionOf(dataset)) { compare.destroy(); compare = D.require('ui/bearbeta/model-compare').create(ctx, ds, { marked: () => s.picked.filter((x) => !fed.isLinked(x)), preview: setPreview, select: selectCompared }); }
        // The steps kept since the model was last open (P-484), read before anything adds a step of its own.
        if (draftsFor !== dataset.id && !isDxf()) {
          const kept = await drafts.open(dataset.id).catch((err) => { D.log('model-view', 'drafts', err); return null; });
          if (my !== seq || !slots) return;
          draftsFor = dataset.id;
          if (trial && !(kept && kept.current)) { trial = null; s.preview = null; }
          if (kept && (kept.current || kept.waiting.length)) offerDrafts(dataset.id, kept);
        }
        if (!s.preview || s.preview.ai) s.preview = layAi();
        // Back from another mode: what the view was left with, less what has gone since.
        const was = back && back.id === dataset.id ? back : null;
        if (was) { if (was.open.layers.length) layers.hideNames(was.open.layers); await stillThere(); if (my !== seq || !slots) return; }
        // The file has changed under the view: an element deleted by an approved step is no longer marked.
        const at = `${dataset.id}:${dataset.updatedAt || ''}`; const before = markedAt; markedAt = at;
        if (!was && !isDxf() && before && before !== at && before.startsWith(dataset.id + ':')) { await stillThere(); if (my !== seq || !slots) return; }
        back = null;
        // An empty model opens in Rita on its first storey in plan, where there is something to draw on; one just filled may still be empty in the list.
        // The part asked for by the tabs (3D or 2D); Struktur is a section of the object panel (B-155).
        { const want = options.subView ? options.subView() : null; if (want === '3d' || want === '2d' || want === 'both' || want === 'step' || want === 'graph') { s.view = want; wideBoth = false; s.object.open = false; } else if (want === 'object') objectAsked = true; else if (other && !was && options.draw && s.view === '3d' && facts().elements === 0 && !((D.require('data/datasets').openMeta(ds.id) || {}).model || {}).elements && !isDxf() && !isMesh() && facts().geometry !== 'server') s.view = '2d'; const askedPlan = ctx.store.get().openModelPlan; if (askedPlan && askedPlan.datasetId === dataset.id) { ctx.store.set({ openModelPlan: null }); s.view = '2d'; s.object.open = false; if (askedPlan.storey) { s.plan = ''; planAsked = askedPlan.storey; } } const askedStep = ctx.store.get().openModelStep; if (askedStep && askedStep.datasetId === dataset.id && !isDxf()) { ctx.store.set({ openModelStep: null }); s.view = 'step'; s.object.open = false; brokenAt = Number(askedStep.index) || 0; } if (s.view === 'structure') s.view = '3d'; if (isDxf()) s.view = '3d'; if (s.view === 'both' && cramped()) { s.view = s.half; wideBoth = true; } if (s.view !== '2d' && s.view !== 'both') s.plan = ''; }
        if (!isDxf()) { void D.require('ui/kinds/model-whole-note').look(ctx, dataset); await model.whole(dataset); await readStoreysBuilt(dataset); if (my !== seq || !slots) return; }
        if (modelTypesFor !== dataset.id) { modelTypes = []; pieceTypes = []; shapedTypes = []; modelTerrains = []; modelStairs = []; modelRooms = []; modelBuildings = null; modelExisting = []; storeyBuildings = new Map(); modelTypesFor = dataset.id; }
        typesRead = ''; followStoreys();
        if (modelTools && modelTools.state.tool) { loadModelTypes(); loadModelSite(); } else siteStale = true;
        if (!proposals && !isDxf()) proposals = D.require('ui/bearbeta/proposals-card').create(ctx, ds, { own: ownSteps });
        // Hantera asks for the issues of the model; the panel opens with the view.
        const askedIssues = ctx.store.get().openModelIssues;
        if (askedIssues && askedIssues.datasetId === dataset.id) { ctx.store.set({ openModelIssues: null }); if (!issues && !isDxf() && bcfShown()) openIssues(); }
        // Dela hands over the branch of an upload the server could not merge (Dataregium's phase 5.5): Jämför versioner opens on it.
        const askedCompare = ctx.store.get().openModelCompare;
        if (askedCompare && askedCompare.datasetId === dataset.id) {
          ctx.store.set({ openModelCompare: null });
          if (!isDxf()) { if (compare) compare.destroy(); compare = D.require('ui/bearbeta/model-compare').create(ctx, ds, { marked: () => s.picked.filter((x) => !fed.isLinked(x)), preview: setPreview, select: selectCompared, conflict: askedCompare.conflict || undefined, start: askedCompare.start }); }
        }
        // Platsmodell ur kartan asks for a model to be placed on the map first (ui/datasets/site-from-map): Placera på kartan opens.
        const askedPlace = ctx.store.get().openModelPlace;
        if (askedPlace && askedPlace.datasetId === dataset.id) { ctx.store.set({ openModelPlace: null }); if (!isDxf() && !placing) togglePlacing(); }
        // The process guide asks for the approvals (G514).
        const askedApprovals = ctx.store.get().openModelApprovals;
        if (askedApprovals && askedApprovals.datasetId === dataset.id) { ctx.store.set({ openModelApprovals: null }); if (!isDxf() && !approvalsPanel) toggleApprovals(); }
        const askedObject = ctx.store.get().openModelObject;
        if (askedObject && askedObject.datasetId === dataset.id) { ctx.store.set({ openModelObject: null }); if (options.draw && !isDxf() && facts().geometry !== 'server') { objectWanted = Number(askedObject.id); needsOpen = !!askedObject.needs; } }
        const spotsNow = ctx.store.get().openModelSpots;
        if (spotsNow && spotsNow.datasetId === dataset.id) { ctx.store.set({ openModelSpots: null }); closeSpots(); askedSpots = isDxf() ? null : { spots: spotsNow.spots, seen: false }; }
        const askedFindings = ctx.store.get().openModelFindings;
        if (askedFindings && askedFindings.datasetId === dataset.id) { ctx.store.set({ openModelFindings: null }); if (!isDxf() && !findingMarks) toggleFindingMarks(); }
        const askedSet = ctx.store.get().openModelCoordination;
        if (askedSet && askedSet.datasetId === dataset.id) { ctx.store.set({ openModelCoordination: null }); if (!isDxf()) toggleCoordinating(askedSet.set); }
        // Analysera's Instrumentpanel leads here: Tidplan or Kostnader opens under the view (P-431).
        const askedStrip = ctx.store.get().openModelStrip;
        if (askedStrip && askedStrip.datasetId === dataset.id) { ctx.store.set({ openModelStrip: null }); if (!isDxf()) queueMicrotask(() => { if (!slots || !ds || ds.id !== dataset.id) return; logPart = askedStrip.part || ''; if (!strip || strip.kind !== askedStrip.kind) toggleStrip(askedStrip.kind); else if (logPart && strip.view.lead) { strip.view.lead(logPart); logPart = ''; } }); }
        // Exportera and Dela lead here from their line on the georeference: the section Georeferering opens.
        const askedGeoref = ctx.store.get().openModelGeoref;
        if (askedGeoref && askedGeoref.datasetId === dataset.id) { ctx.store.set({ openModelGeoref: null }); geoAsked = true; geoScroll = true; }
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
              const lay = (/** @type {any[]} */ list) => { if (askedAi.choose) chooseMade = true; session('change').addSteps(list, { from: askedAi.from, once: true }); dropSession(); };
              // A door or a window that the code deletes takes its hole along, as it does here (B-456).
              if (steps && askedAi.from === 'python' && steps.some((/** @type {any} */ x) => x && x.tool === 'delete_elements')) {
                D.ensure(['flows'], () => D.require('data/open-holes')).then((holes) => holes.wide(dataset.id, steps)).catch((err) => { D.log('model-view', 'the holes', err); return { steps, words: [] }; }).then((got) => {
                  if (!slots || !ds || ds.id !== dataset.id) return;
                  lay(got.steps); got.words.forEach((x) => ctx.shell.log(x, 'info')); renderInspector();
                });
              } else if (steps) lay(steps); else {
                const again = !!ai && (ai.state.changeset.ops.length > 0 || ai.state.waiting.length > 0);
                closeSession();
                session(askedAi.mode || 'build', askedAi.brief);
                // The steps of the change set closed come back from its draft.
                if (again) drafts.open(dataset.id).then((found) => offerDrafts(dataset.id, found)).catch((err) => D.log('model-view', 'drafts', err));
                aiShown = true; aiAsked = true;
              }
              if (later) renderInspector();
            }).catch((err) => ctx.shell.partFailed(err));
            later = true;
          }
        } else if (!isDxf()) {
          // Fråga AI left unfolded opens again with the view (B-153).
          inspector.remembered('model').then((open) => { if (open && !aiShown && slots && ds && ds.id === dataset.id) toggleAi(true); }).catch(() => {});
        }
        // Hantera's card Typer (B-143): the tools come with the panel Typer open in the inspector.
        const askedTypes = ctx.store.get().openModelTypes;
        if (askedTypes && askedTypes.datasetId === dataset.id && !isDxf()) {
          ctx.store.set({ openModelTypes: null });
          withTools((tools) => { if (!ds || ds.id !== dataset.id) return; tools.state.typesOpen = true; tools.render(); renderInspector(); });
        }
        // Ny byggnadsmodell leads on to one of Bygg's tools (Hus ur mått, P-905).
        const askedBuild = ctx.store.get().openModelBuild;
        if (askedBuild && askedBuild.datasetId === dataset.id && !isDxf()) {
          ctx.store.set({ openModelBuild: null });
          // A door or a window is placed in plan: the view opens there (P-3186), as Lägg till opens it.
          if (D.require('ui/bearbeta/model-tools').PLAN_ONLY.includes(askedBuild.tool)) { if (s.view === '3d') s.view = '2d'; else if (s.view === 'both') s.half = '2d'; }
          withTools((tools) => { if (!ds || ds.id !== dataset.id) return; if (askedBuild.storey) tools.newStorey(); else if (tools.state.tool !== askedBuild.tool) tools.use(askedBuild.tool); renderInspector(); });
        }
        // A tool asked for takes the place of the one in hand when the view was left.
        if (was) reopen(askedBuild && askedBuild.datasetId === dataset.id ? Object.assign({}, was.open, { tool: '', half: null }) : was.open);
        s.error = '';
        // A search hit: the element chosen, whatever a filter would have hidden.
        const pending = ctx.store.get().openElement;
        if (pending && pending.datasetId === dataset.id) {
          ctx.store.set({ openElement: null });
          s.filter = Object.assign(emptyFilter(), pending.storey ? { vaning: pending.storey } : {}); // a storey's own label shows it alone (data/deep-link)
          s.selected = Number(pending.id); s.object.open = false;
          s.showSelected = true;
          // A control point (ui/kinds/control-plan): all its elements marked, seen from its own camera.
          s.pendingIds = Array.isArray(pending.ids) && pending.ids.length ? pending.ids.map(Number) : null;
          if (pending.viewpoint) s.pendingViewpoint = pending.viewpoint;
        } else if (options.marked) {
          // The row marked in the table (F506 a) is the element chosen here, shown in view.
          // Or a linked file's row (Tabell's Fil, B-199), its files known from an earlier drawing of the model.
          const has = (r) => r !== null && r !== undefined;
          const file = has(options.marked(dataset.id)) ? null : fedFiles.find((f) => f.slot && has(options.marked(f.id))) || null;
          const rowid = options.marked(file ? file.id : dataset.id);
          if (rowid !== null && rowid !== undefined) {
            const id = await idOfRow(rowid, file ? file.id : undefined);
            if (my !== seq) return;
            if (id && id !== s.selected) { s.selected = id; s.showSelected = true; }
          }
        }
        // A link to a view (P-431, data/view-link): its filter before the head is drawn, the rest once the model is.
        const askedView = ctx.store.get().openModelView; const shared = askedView && askedView.datasetId === dataset.id && !isDxf() ? askedView.view : null;
        if (shared) { ctx.store.set({ openModelView: null }); s.view = '3d'; s.plan = ''; s.isolated = null; s.filter = Object.assign(emptyFilter(), shared.filter); }
        // The tools' module is read in a turn of its own, before anything of the view is made (P-1906).
        if (!isDxf() && !modelTools) { D.require('ui/bearbeta/model-tools'); await turns.next(); if (my !== seq) return; }
        const dxfView = isDxf();
        const selects = []; filterFields = [];
        const addFilter = (key, labelKey, list) => {
          if (!list.length) return;
          const el = /** @type {any} */ (h('dm-select', { 'aria-label': t(labelKey), inline: true }));
          el.options = [{ value: '', label: t(labelKey) }].concat(list.map((x) => ({ value: x.name, label: `${x.name} (${i18n.formatNumber(x.count || 0)})` })));
          el.value = s.filter[key];
          el.addEventListener('change', () => { s.filter[key] = el.value; applyFilter(); });
          selects.push(el); filterFields.push(() => { el.value = ''; });
        };
        if (dxfView) { addFilter('lager', 'model.filter.layer', facts().layers || []); addFilter('typ', 'model.filter.type', facts().types || []); if ((facts().layouts || []).length) selects.unshift(sheetSelect()); }
        else {
          addFilter('typ', 'model.filter.type', facts().elementTypes || []); storeyFilter = null; const upTo = selects.length; addFilter('vaning', 'model.filter.storey', (facts().storeys || []).slice().reverse()); if (selects.length > upTo) { storeyFilter = selects[upTo]; if (beyond.by) quietly(countStoreys()); }
          // System, party and status (PLAN 25 T1): offered when the model has them; the status from the properties, when read.
          const groups = parties.groupsOf(dataset);
          addFilter('system', 'model.filter.system', groups.filter((g) => g.kind === 'system').map((g) => ({ name: g.name, count: g.ids.length })));
          const party = partyFilter(); selects.push(party); filterFields.push(() => { party.value = ''; });
          const statusAt = selects.length;
          const id = dataset.id;
          model.statuses(id).then((list) => {
            if (!list.length || s.id !== id) return;
            const make = () => D.require('ui/bearbeta/status-filter').create(list, s.filter.status, (v) => { s.filter.status = v; applyFilter(); });
            let el = make(); filterFields.push(() => { const next = make(); el.replaceWith(next); el = next; });
            const next = selects[statusAt] || search;
            if (next && next.parentNode) next.parentNode.insertBefore(el, next);
          }).catch(() => { /* a model without the table of properties has no status to offer */ });
        }
        // Rum (B-189): how the rooms show in 3D when nothing marks them; offered when the model has rooms.
        if (!dxfView && (facts().types || []).some((x) => /^IfcSpace$/i.test(String(x.name)))) {
          const el = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.rooms'), inline: true, 'data-model-rooms-mode': '' }));
          el.options = ['hidden', 'fill', 'edges'].map((value) => ({ value, label: t('model.rooms.' + value) }));
          el.value = s.roomMode || 'hidden';
          el.addEventListener('change', () => { s.roomMode = el.value; if (handle) showRooms(handle); });
          selects.push(el);
        }
        // Flöde (P-722): the way it flows through the installations' parts, and their open ends; offered when the model has such parts.
        if (hasInstallations()) {
          const el = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.flow'), inline: true, title: t('model.flow.tip'), 'data-model-flow-mode': '' }));
          el.options = ['hidden', 'flow', 'open'].map((value) => ({ value, label: t('model.flow.' + value) }));
          el.value = s.flowMode || 'hidden';
          el.addEventListener('change', () => { s.flowMode = el.value; if (handle) showFlow(handle, !plan); if (plan) showPlanFlow(true); });
          selects.push(el);
        }
        // Isolering i materialet: shown when the model has any, which is known once it is drawn.
        shellsSwitch = null;
        if (hasInstallations()) {
          const el = shellsSwitch = /** @type {any} */ (h('dm-switch', { label: t('model.shells'), title: t('model.shells.tip'), 'data-model-shells-switch': '', hidden: true }));
          el.checked = !s.shellsOff;
          el.addEventListener('change', () => { s.shellsOff = !el.checked; if (handle) showShells(handle); });
          if (shellsRead && shellsRead.key.startsWith(ds.id + '|')) shellsRead.list.then((list) => { el.hidden = !list.length; }).catch(() => {});
          selects.push(el);
        }
        // Rutnät: the grids' lines and tags, in 3D and in the storeys' plans; offered when the model has a grid.
        if (!dxfView && (facts().types || []).some((x) => /^IfcGrid$/i.test(String(x.name)))) {
          const el = /** @type {any} */ (h('dm-switch', { label: t('model.grid'), title: t('model.grid.tip'), 'data-model-grid-switch': '' }));
          el.checked = !s.gridOff;
          el.addEventListener('change', () => showGrid(!!el.checked));
          selects.push(el);
        }
        const search = /** @type {any} */ (h('dm-input', { 'aria-label': t('model.filter.search'), placeholder: t('model.filter.search') }));
        search.value = s.filter.search; searchEl = search; filterFields.push(() => { search.value = ''; });
        search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { s.filter.search = search.value; applyFilter(); }, 300); });
        host = h('div', { class: dxfView ? 'dm-model-host dm-dxf-host' : 'dm-model-host', 'aria-label': t(dxfView ? 'model.view.dxf' : 'model.view.ifc') });
        planHost = dxfView ? null : h('div', { class: 'dm-model-host dm-model-plan', 'data-model-plan': '', hidden: true });
        if (planHost && s.plan && planStill) { host.hidden = !both(); planHost.hidden = false; }
        // Under 1100 px the tool's options open in a small panel just above the bar, not in the inspector's sheet (F585 d).
        dockEl = dxfView ? null : h('div', { class: 'dm-model-tool-dock', 'data-model-tools-dock': '', role: 'region', 'aria-label': t('model.edit.options'), hidden: true });
        if (dockEl) D.require('ui/overlays').toast.above(dockEl);
        // The filtered elements can follow to the other modes.
        const classify = isDxf() ? null : ui.button({ label: t('model.classify'), icon: 'tag', title: t('model.classify.hint'), 'data-menu-id': 'classify', onClick: () => classifyShown().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) });
        const useBtn = ui.button({ label: t('selection.use'), icon: 'list-checks', title: t('selection.use.hint'), 'data-menu-id': 'selection', onClick: async () => {
          // What shows: the marked ones when only they are shown (Visa bara markerade), else what the filter lets through.
          const made = await D.require('data/selection').setFromWhere(ds.id, s.isolated ? `id in (${s.isolated.map(Number).filter(Number.isInteger).join(',')})` : whereSql().replace(/^\s*where\s*/i, ''));
          ui.toast.show(made ? t('selection.made', { n: i18n.formatNumber(made.rowids.length) }) : t('selection.none'), { kind: made ? 'ok' : 'info' });
        } });
        // The view's frame without margins (PLAN 19, F586 a): a head with only the name, its count and the tabs 3D, 2D, Tabell and
        // Struktur; then the view, the line that says what to do next, and the view bar (F585 d), which the shell may show in its
        // own row (F588 a). The bar holds the tools at its start, the navigation in the middle and the menus Visa, Granska and Data
        // at its end, all as symbols with tips; each menu lists its real buttons, kept out of sight (ui/menu itemsOf), so that every
        // button keeps its hook, its state and its tip. The fields (Färga efter, the filters, the search) are the inspector's.
        const menuMod = D.require('ui/menu');
        const fail = (err) => D.require('ui/overlays').failed(shell, err);
        /** A button of a group: a toggle carries `pressed`, kept by syncHead from `on`. */
        const toggle = (o, on) => { const b = ui.button(Object.assign({ pressed: String(!!on()) }, o)); head.toggles.push([b, on]); return b; };
        head.toggles = [];
        head.color = isDxf() ? null : colorSelect();
        ghostBtn = null; isolateBtn = null; sectionBtn = null; siteBtn = null; orthoBtn = null; navEl = null;
        if (!isDxf()) {
          ghostBtn = ui.button({ label: t('model.filter.ghost'), icon: 'square-dashed', pressed: String(!!s.filter.ghost), title: t('model.filter.ghost.hint'), 'data-model-ghost': '', 'data-menu-id': 'ghost', onClick: () => { s.filter.ghost = !s.filter.ghost; ghostBtn.setAttribute('pressed', String(s.filter.ghost)); if (s.isolated) showIsolated(); else applyFilter(); if (s.filter.ghost && !s.isolated && !whereSql()) ui.toast.show(t('model.filter.ghost.none'), { kind: 'info' }); } });
          isolateBtn = ui.button({ label: t('model.isolate'), icon: 'eye', title: t('model.isolate.hint'), 'data-toggle': '', 'data-model-isolate': '', 'data-menu-id': 'isolate', onClick: () => toggleIsolate().catch(fail) });
          sectionBtn = ui.button({ label: t('model.section'), icon: 'layers', title: t('model.section.hint'), 'data-toggle': '', 'data-model-section': '', 'data-menu-id': 'section', onClick: toggleSection });
          siteBtn = ui.button({ label: t('model.site'), icon: 'map', title: t('model.site.hint'), 'data-toggle': '', 'data-model-site-toggle': '', 'data-menu-id': 'site', onClick: toggleSite });
          orthoBtn = ui.button({ label: t('model.ortho'), icon: 'square', title: t('model.ortho.hint'), 'data-toggle': '', 'data-model-ortho': '', 'data-menu-id': 'ortho', onClick: () => { if (handle) handle.setProjection(handle.projection() === 'orthographic' ? 'perspective' : 'orthographic'); } });
          navEl = navMenu();
        }
        sceneBtn = isDxf() ? null : toggle({ label: t('model.scene.title'), icon: 'sparkles', title: t('model.scene.hint'), 'data-model-scene-toggle': '', 'data-menu-id': 'scene', onClick: scene.toggle }, () => scene.state.open);
        const designsBtn = isDxf() ? null : toggle({ label: t('designs.title'), icon: 'copy', title: t('designs.hint'), 'data-model-designs-toggle': '', 'data-menu-id': 'designs', onClick: designs.toggle }, () => designs.state.open);
        const viewsBtn = isDxf() ? null : toggle({ label: t('model.views.title'), icon: 'images', title: t('model.views.hint'), 'data-model-views-toggle': '', 'data-menu-id': 'views', onClick: scene.toggleViews }, () => scene.state.viewsOpen);
        const zoomMarked = ui.button({ label: t('model.zoom.marked'), icon: 'circle-dot', title: t('model.zoom.marked.hint'), 'data-model-zoom-marked': '', 'data-menu-id': 'zoom-marked', onClick: () => { if (flat()) plan.fit(s.selected ? [s.selected] : []); else if (handle) handle.fit(handle.marked()); else if (!zoomDxfTo(s.selected)) fitAll(); } });
        // Lossa: the table over the view in a floating panel (ui/modes/bearbeta), from Visa rather than beside the tabs.
        const looseBtn = options.onLoose ? ui.button({ label: t('bearbeta.loose'), icon: 'external-link', title: t('bearbeta.loose.hint'), 'data-table-loose': '', 'data-menu-id': 'loose', onClick: () => options.onLoose() }) : null;
        const looksOnly = !!options.onDraw; menuButtons = isDxf() ? [] : [zoomMarked, isolateBtn];
        head.groups = [
          { id: 'view', icon: 'eye', label: t('model.group.view'), tip: t('model.group.view.tip'), buttons: [zoomMarked, sectionBtn, sceneBtn, viewsBtn, designsBtn, isolateBtn, ghostBtn, siteBtn, orthoBtn, navEl, isDxf() ? null : northMenu(),
            isDxf() ? null : ui.button({ label: t('model.drawings'), icon: 'file-output', title: t('model.drawings.tip'), 'data-model-drawings': '', 'data-menu-id': 'drawings', onClick: () => openDrawings() }), looseBtn] },
          isDxf() ? null : { id: 'review', icon: 'circle-check', label: t('model.group.review'), tip: t('model.group.review.tip'), buttons: [
            bcfShown() ? toggle({ label: t('issues.title'), icon: 'message-square', title: t('issues.button.hint'), 'data-model-issues-toggle': '', 'data-menu-id': 'issues', onClick: toggleIssues }, () => !!issues) : null,
            toggle({ label: t('compare.button'), icon: 'history', title: t('compare.button.hint'), 'data-model-compare-toggle': '', 'data-menu-id': 'compare', onClick: toggleCompare }, () => !!compare),
            ui.button({ label: t('changedsince.title'), icon: 'mouse-pointer-2', title: t('changedsince.hint'), 'data-model-changed-since': '', 'data-menu-id': 'changed-since', onClick: () => D.require('ui/bearbeta/changed-since').open({ datasetId: ds.id, mark: markMany }).catch(fail) }),
            isDxf() ? null : toggle({ label: t('ways.title'), icon: 'route', title: t('ways.tip'), 'data-model-ways-toggle': '', 'data-menu-id': 'ways', onClick: ways.toggle }, () => ways.state.open),
            toggle({ label: t('model.approvals.title'), icon: 'circle-check', title: t('model.approvals.button.hint'), 'data-model-approvals-toggle': '', 'data-menu-id': 'approvals', onClick: toggleApprovals }, () => !!approvalsPanel),
            toggle({ label: t('findingmarks.title'), icon: 'circle-alert', title: t('findingmarks.tip'), 'data-model-finding-marks': '', 'data-menu-id': 'finding-marks', onClick: toggleFindingMarks }, () => !!findingMarks),
            // A control point belongs to the Swedish control plan (PBL 10 kap. 6 §; data/country SCOPES).
            D.require('data/country').shows('view:control-point') ? ui.button({ label: t('controlplan.new'), icon: 'square-check', title: t('controlplan.new.hint'), 'data-model-control-point': '', 'data-menu-id': 'control-point', onClick: () => newControlPoint().catch(fail) }) : null,
            ui.button({ label: t('model.open.kontrollera'), icon: 'list-checks', title: t('model.open.kontrollera.tip'), 'data-model-open-kontrollera': '', 'data-menu-id': 'kontrollera', onClick: () => { store.set({ selectedId: ds.id }); shell.activate('kontrollera'); } })] },
          { id: 'data', icon: 'database', label: t('model.group.data'), tip: t('model.group.data.tip'), buttons: [
            // Under three headings, what is planned, what describes and what joins; the sheets are one choice (X3, F868 a).
            h('span', { 'data-menu-heading': t('model.group.data.plan') }),
            isDxf() || isMesh() ? null : toggle({ label: t('model.phases.button'), icon: 'list-ordered', title: t('model.phases.button.hint'), 'data-model-phases-toggle': '', 'data-menu-id': 'phases', onClick: togglePhases }, () => !!phasesPanel),
            isDxf() || isMesh() ? null : toggle({ label: t('schedule4d.title'), icon: 'chart-bar-big', title: t('schedule4d.button.hint'), 'data-model-schedule4d-toggle': '', 'data-menu-id': 'schedule4d', onClick: () => toggleStrip('schedule4d') }, () => !!strip && strip.kind === 'schedule4d'),
            isDxf() || isMesh() ? null : toggle({ label: t('costs5d.title'), icon: 'list', title: t('costs5d.button.hint'), 'data-model-costs5d-toggle': '', 'data-menu-id': 'costs5d', onClick: () => toggleStrip('costs5d') }, () => !!strip && strip.kind === 'costs5d'),
            isDxf() || isMesh() ? null : toggle({ label: t('logbook.diary'), icon: 'book-open', title: t('logbook.diary.button.hint'), 'data-model-logbook-toggle': '', 'data-menu-id': 'logbook', onClick: () => toggleStrip('logbook') }, () => !!strip && strip.kind === 'logbook'),
            isDxf() ? null : ui.button({ label: t('setout.title'), icon: 'map-pin', title: t('setout.tip'), 'data-model-set-out': '', 'data-menu-id': 'set-out', onClick: () => setOut().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
            h('span', { 'data-menu-heading': t('model.group.data.describe') }),
            classify, useBtn,
            isDxf() || isMesh() ? null : toggle({ label: t('basis.title'), icon: 'settings', title: t('basis.button.hint'), 'data-model-basis-toggle': '', 'data-menu-id': 'basis', onClick: toggleBasis }, () => !!basisPanel),
            isDxf() ? null : ui.button({ label: t('labels.title'), icon: 'qr-code', title: t('labels.tip'), 'data-model-labels': '', 'data-menu-id': 'labels', onClick: () => elementLabels().catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })) }),
            // Status på bygget (P-270): the marked elements' status at the model's server, read and set there.
            // Without a server the phone asks with the person's own list (P-3335).
            isDxf() || isMesh() || (ds.source && ds.source.cde) ? null : ui.button({ label: t('elstatus.title'), icon: 'circle-check', title: t('elstatus.own.tip'), 'data-model-element-status-own': '', 'data-menu-id': 'element-status', onClick: () => D.ensure(['kontrollera'], () => D.require('ui/bearbeta/element-status')).then((x) => x.toPhone(ctx, ds, s.picked.length ? s.picked.map(Number) : s.selected ? [Number(s.selected)] : [])).catch(fail) }),
            isDxf() || !(ds.source && ds.source.cde) ? null : ui.button({ label: t('elstatus.title'), icon: 'circle-check', title: t('elstatus.tip'), 'data-model-element-status': '', 'data-menu-id': 'element-status', onClick: D.require('ui/sign-in').onPress(ds.source.cde.connectorId, () => D.require('ui/bearbeta/element-status').open(ctx, ds, s.picked.length ? s.picked.map(Number) : s.selected ? [Number(s.selected)] : []).catch(fail)) }),
            ui.button({ label: t('viz.save.as.chart'), icon: 'chart-column', title: t('model.chart.save.hint'), 'data-menu-id': 'chart', onClick: saveChart }),
            options.onActions && !isDxf() ? ui.button({ label: t('bearbeta.actions'), icon: 'sparkles', title: t('model.actions.hint'), 'data-model-actions': '', 'data-menu-id': 'actions', onClick: () => options.onActions() }) : null,
            h('span', { 'data-menu-heading': t('model.group.data.join') }),
            isDxf() ? null : toggle({ label: t('place.button'), icon: 'map-pin', title: t('place.button.hint'), 'data-model-place-toggle': '', 'data-menu-id': 'place', onClick: togglePlacing }, () => !!placing),
            isDxf() ? null : ui.button({ label: t('model.links'), icon: 'link', title: t('model.links.tip'), 'data-model-links': '', 'data-menu-id': 'links', onClick: () => openLinks().catch(fail) }),
            isDxf() ? null : ui.button({ label: t('model.plan.underlays'), icon: 'image', title: t('model.head.underlays.tip'), 'data-model-underlays': '', 'data-menu-id': 'underlays', onClick: openUnderlays }),
            isDxf() || isMesh() ? null : ui.button({ label: t('photomodel.title'), icon: 'images', title: t('photomodel.tip'), 'data-model-photos': '', 'data-menu-id': 'photos', onClick: () => D.require('ui/bearbeta/photo-model').open(ctx, ds, partsHost).catch(fail) }),
            // Ny modell av ritningen (P-605): a building model with this drawing under its first storey.
            isDxf() ? ui.button({ label: t('dxf.model.make'), icon: 'box', title: t('dxf.model.make.tip'), 'data-dxf-model': '', 'data-menu-id': 'dxf-model', onClick: () => D.require('ui/bearbeta/drawing-model').make(ctx, ds.id) }) : null,
            // Ny IFC-modell av nätet (P-494): its parts as elements with approved classes.
            D.require('data/mesh-ifc').can(ds) ? ui.button({ label: t('meshifc.title'), icon: 'box', title: t('meshifc.tip'), 'data-mesh-ifc': '', 'data-menu-id': 'mesh-ifc', onClick: () => D.require('ui/bearbeta/mesh-ifc').open(ctx, ds) }) : null,
            // Sparat på den egna servern, och det senaste från den gemensamma modellen (P-2301, P-2302).
            isDxf() || isMesh() ? null : D.require('ui/bearbeta/own-save').button(ctx, ds), isDxf() || isMesh() ? null : D.require('ui/bearbeta/own-save').latestButton(ctx, ds),
            isDxf() ? null : sheetMenu(),
            options.tabs ? null : ui.button({ label: t('bearbeta.view.table'), icon: 'table', title: t('model.table.hint'), 'data-menu-id': 'table', onClick: options.onTable })] },
        ].filter(Boolean).map((g) => {
          const all = g.buttons.filter(Boolean); const away = (b) => looksOnly && DRAWN_ITEMS.includes(b.getAttribute('data-menu-id'));
          return Object.assign(g, { buttons: all.filter((b) => !away(b)), away: all.filter(away) });
        });
        const groupEls = head.groups.flatMap((g) => {
          const btn = /** @type {any} */ (h('dm-menu-button', { label: g.label, icon: g.icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: g.tip, 'data-model-group': g.id }));
          btn.items = () => menuMod.itemsOf(g.buttons, { anchor: btn });
          // The group's buttons stay in the page, out of sight: their hooks, states and handlers are the menu's.
          return [btn, h('div', { hidden: true, 'data-model-group-items': g.id }, ...g.buttons)];
        });
        // Visning och filter in the inspector (F585 d): Färga efter, the filters and the search.
        filterEl = h('div', { class: 'dm-stack-sm dm-model-filters', role: 'group', 'aria-label': t('model.controls'), 'data-model-controls': '' }, ...[head.color, selects, search].flat().filter(Boolean));
        if (!dxfView) ensureTools();
        // The view bar under the view and the drawing; the drawing keeps its own keys (the bar then answers none of them). Avmarkera
        // counts what the tools take (options.marked): in plan the plan's picks, which outlive a new 3D drawing after an approval.
        actions3d = null;
        barEl = viewBar.create({ gather: !!options.draw, coming: dxfView ? viewBar.MOVES.concat('deselect') : comingNow(), target: dxfView ? null : host, label: t('viewbar.label'), lead: modelTools ? [modelTools.strip] : [], trail: groupEls,
          state: () => ({ mode: s.boxMode ? 'box' : 'select', many: s.many, chosen: (onPlan() ? s.picked.length : handle ? handle.marked().length : (s.selected ? 1 : 0)) + (modelTools ? modelTools.taken() : 0) + (s.boxMode ? 1 : 0) }) });
        barEl.letGo = (/** @type {KeyboardEvent} */ ev) => { if (!modelTools || !modelTools.state.tool || s.boxMode) return false; modelTools.tool.key(ev); return true; };
        if (headFit) headFit.disconnect();
        const headEl = viewBar.head({ icon: 'box', title: dataset.name, tabs: options.tabs ? options.tabs({ loose: false }) : null, badges: [facts().points ? D.require('data/kinds').pointsText(facts()) : t(dxfView ? 'model.entities.n' : 'model.elements.n', { n: i18n.formatNumber(dxfView ? (dataset.rowCount || 0) : (facts().elements || 0)) })],
          actions: head.main = h('div', { class: 'dm-toolbar dm-view-actions' }), attrs: { class: 'dm-model-head', 'data-model-head': '' } });
        headFit = viewBar.fitTitle(headEl, dataset.name);
        // All of it is made, and nothing of it shows: it takes its place in a turn of its own, all at once, so that neither the focus nor the tools' order is seen half-way (P-1924).
        const made = host; await turns.next(); if (!slots || !ds || ds.id !== dataset.id || host !== made) return;
        // The storey's picture is taken from the page before only as this one takes its place: earlier, that stood empty for a turn.
        if (planHost && s.plan && planStill) waitPlan();
        // So does the 3D view's: the page has a turn of its own before the drawing begins, and showed an empty view for it (P-2174).
        if (!dxfView && still) host.prepend(still);
        replace(slots.center, viewBar.frame({ attrs: { 'data-model-frame': '' },
          head: headEl,
          body: h('div', { class: 'dm-model-layout dm-center-fill dm-model-split', 'data-model-split': '' }, h('div', { class: 'dm-model-pane', 'data-model-pane': '' }, halvesOf(), step && !dxfView ? step.el : null, graph && !dxfView ? graph.el : null, dxfView ? null : designs.bar, scene.bar, strip ? strip.view.el : null, dockEl, barEl)) }));
        feedStrip();
        // Two letters choose a tool while the 3D view or the plan has the focus (P-118); the elements go with the view.
        if (!dxfView) D.require('ui/bearbeta/model-keys').attach([host, planHost], { busy: () => !!(handle && handle.navigation && handle.navigation() !== 'orbit' && !flat()),
          remove: () => { if (!chosenOne() && !chosenMany()) return false; withTools((tools) => tools.removeChosen()); return true; },
          run: (name) => withTools((tools) => { const item = tools.menuItem(name); if (item.disabled) shell.log(item.hint, 'warn'); else if (tools.state.tool !== name) item.onSelect(); }, 'model-tool:' + name) });
        // A right click, a finger held still and the menu key open the view's own menu (P-1833).
        viewMenus = dxfView ? null : { host: attachMenu(host), plan: attachMenu(planHost) };
        // Enter with one element chosen goes into Redigera form in 3D too, where the double click sets the centre to turn about (P-943).
        if (!dxfView) host.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter' || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !/** @type {any} */ (ev.target).matches('canvas') || flat() || (modelTools && modelTools.state.tool)) return;
          const one = chosenOne();
          if (one && one.form && !one.formOn && !D.require('ui/bearbeta/model-tools').isRoof(one.type)) { ev.preventDefault(); if (looking()) sayRita(); else ensureShape().set(true); }
        });
        // Struktur in the object panel under the datasets (B-155), drawn in place as the tree is read.
        if (options.onLeft) options.onLeft();
        showStructure();
        mountTools();
        syncHead(); syncTabs();
        // STEP-kod and Graf have a row of their own, which comes with the page (P-2017).
        if (s.view === 'step') showStep(); else if (step) step.el.hidden = true;
        if (s.view === 'graph') showGraph(); else if (graph) graph.el.hidden = true;
        await turns.next(); if (!slots || !ds || ds.id !== dataset.id) return;
        renderInspector(); if (my !== seq) return;
        begun();
        if (dxfView) await drawDxf(my); else await drawIfc(my);
        // 2D asked for by the tabs: the storey the tools model on, in plan.
        if ((s.view === '2d' || s.view === 'both') && !s.plan && my === seq) await showPlan(planKey(planAsked));
        planAsked = '';
        if (shared && my === seq) await showSharedView(shared);
      }

      /**
       * The issues from the CDE, in the inspector; the same panel until the dataset changes. The panel is part of the group 'cde'
       * (src/boot.js): once that is loaded it opens at once, the first time it opens when the group has loaded, unless the view moved on.
       */
      function openIssues() {
        if (issues) return;
        const id = ds.id;
        let later = false;
        D.ensure(['cde'], () => {
          if (issues || !slots || !ds || ds.id !== id) return;
          createIssues();
          if (later) renderInspector();
        }).catch((err) => D.require('ui/overlays').failed(shell, err));
        later = true;
      }
      function createIssues() {
        issues = D.require('ui/bearbeta/model-issues').create(ctx, ds, {
          select: (ids, fit) => { if (handle) handle.select(ids, { fit }); if (barEl) barEl.sync(); },
          camera: (vp) => { if (handle) return handle.setViewpoint(vp); s.pendingViewpoint = vp; return true; },
          view: bcfView, seen: () => visibilityNow(true).then((x) => x && x.visibility), visibility: (vis) => quietly(showIssueSeen(vis)),
          lines: () => (modelTools ? modelTools.measureLines() : []),
          showLines: (lines) => { if (handle && handle.setLines) handle.setLines(lines || []); },
          png: () => (handle ? handle.png() : ''),
          ready: drawn,
          marked: () => (handle ? handle.marked() : (s.selected ? [s.selected] : [])),
          // The issues colour the model only while Färg efter is Ärenden (or nothing), and their own switch moves the choice there.
          setColors: (groups) => { if (handle && (s.colorBy === 'issues' || !s.colorBy)) handle.setColors(groups || []); },
          colored: (on) => { if (on || s.colorBy === 'issues') setColorBy(on ? 'issues' : ''); },
          bounds: boundsOf,
          pictures: picturesOf,
        });
        if (s.colorBy === 'issues') issues.setColored(true);
        issues.start().catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** The 3D view's camera for BCF: also in the model's own coordinates, so that other clients put it where the view had it. */
      function bcfView() {
        if (!handle) return null;
        const v = handle.view();
        return Object.assign(v, { fov: handle.camera && handle.camera.fov ? handle.camera.fov : 45, aspect: handle.camera ? Math.round(handle.camera.aspect * 100) / 100 : 1.6 }, handle.toIfc ? { ifc: { position: handle.toIfc(v.position), target: handle.toIfc(v.target) } } : {});
      }
      /**
       * Waits for the view while the model is still being drawn, as its camera and picture are asked for: true once it is there or
       * could not be drawn, false when the person has left the model. @returns {Promise<boolean>}
       */
      async function drawn() {
        if (!ds || handle || !host || drawFailed || isDxf()) return true;
        return new Promise((resolve) => { drawnWaiting.push(resolve); });
      }
      /** Kontrollpunkt: a point of the control plan from what is marked and the view (ui/kinds/control-plan). */
      async function newControlPoint() {
        // Pressed while the model is still being drawn: the dialog opens when the view is there.
        const id = ds && ds.id;
        if (asking) return null;
        // A model that could not be drawn has no view to keep: the point is made without one.
        asking = true;
        const go = await drawn();
        asking = false;
        if (!go) return null;
        if (!ds || ds.id !== id) return null;
        return controlPlan.newPoint(ctx, ds, { view: bcfView, png: () => (handle ? handle.png() : ''), marked: () => (handle ? handle.marked() : (s.selected ? [s.selected] : [])) });
      }
      /**
       * Färg efter (G8, That Open's lenses): the elements coloured by their status (data/model-status, T5), by a column of the element
       * table (class, storey, material, classification) or by the issues (their panel opens and colours, BCF), with the palette's
       * colours and a legend in the inspector. Nothing in the model changes. With none, the issues' colours come back when their panel
       * shows them.
       */
      /** The elements of a system while Färga efter system is on: the rest is see-through, as pipes lie inside the house (G576). @type {number[]|null} */ let systemOnly = null;
      /** @param {number[]|null} ids */
      function throughBut(ids) {
        if (!ids && !systemOnly) return;
        systemOnly = ids; if (handle && !s.isolated && !dayState) showOnly(shownNow.own, shownNow.opts);
      }
      async function applyColors() {
        if (s.colorBy !== 'system' || dayState) throughBut(null);
        if (dayState) { if (handle) handle.setColors(dayState.colors); return; }
        const by = s.colorBy; const id = ds && ds.id;
        if (by === 'file') {
          const groups = fileColors();
          s.colorLegend = groups.map((g) => ({ key: g.name, color: g.color, n: g.ids.length, other: false }));
          if (handle && !(s.preview && (s.preview.bytes || s.preview.colors))) handle.setColors(groups);
          return;
        }
        if (by === 'party' && handle && handle.meshes) {
          // Färg efter ansvarig (P-86): the elements drawn, of every file, by who answers for them.
          const of = partyNamer();
          const got = modelStatus.groupsByValue(Array.from(handle.meshes.stats.keys(), (id) => /** @type {[number, any]} */ ([Number(id), of(id)])));
          s.colorLegend = got.legend.map((l) => ({ key: l.value, color: l.color, n: l.n, other: !!(/** @type {any} */ (l).other) }));
          if (!(s.preview && (s.preview.bytes || s.preview.colors))) handle.setColors(got.groups);
          return;
        }
        if (by === 'discipline' && handle && handle.meshes) {
          // Färga efter fackområde (P-86): what is drawn, of every file, by the discipline its class, name and file tell of.
          const drawn = handle; const list = modelsDrawn(); const at = new Map(fedFiles.map((f) => [f.slot, f.id])); const of = new Map();
          const [triage, coverings] = await D.ensure(['draw'], () => [D.require('analysis/clash-triage'), D.require('analysis/clash-coverings')]);
          for (const m of list) {
            const r = await (await datasets.ensureOpen(m.id)).engine.exec('select id, typ, namn from data');
            const covers = await coverings.read(m.id);
            of.set(m.id, new Map(((r[0] && r[0].values) || []).map((x) => [Number(x[0]), triage.disciplineOf({ typ: String(x[1] || ''), namn: String(x[2] || ''), covers: covers.get(Number(x[0])) }, m.name)])));
          }
          if (s.colorBy !== by || !ds || ds.id !== id || handle !== drawn) return;
          const got = modelStatus.groupsByValue(Array.from(drawn.meshes.stats.keys(), (k) => {
            const x = fed.split(Number(k)); const own = of.get(x.slot ? at.get(x.slot) : id); const d = own && own.get(x.id);
            return /** @type {[number, any]} */ ([Number(k), d ? t('clash.discipline.' + d) : '']);
          }));
          s.colorLegend = got.legend.map((l) => ({ key: l.value, color: l.color, n: l.n, other: !!(/** @type {any} */ (l).other) }));
          if (!(s.preview && (s.preview.bytes || s.preview.colors))) drawn.setColors(got.groups);
          return;
        }
        // A preview's own colours (Jämför versioner's changes) stay when the model is drawn again.
        if (!by || by === 'issues' || !id || isDxf()) { s.colorLegend = []; if (handle) handle.setColors(s.preview && s.preview.colors ? s.preview.colors : issues && issues.currentColors ? issues.currentColors() : []); return; }
        // The model and the files drawn with it (P-977), each element with the id the view has for it.
        const files = [{ slot: 0, id }].concat(fedMeshes ? fedFiles.filter((f) => f.slot).map((f) => ({ slot: f.slot, id: f.id })) : []); const drawnIn = handle;
        const fromAll = async (/** @type {(id: string) => Promise<Array<[number, any]>>} */ read) => (await Promise.all(files.map(async (f) => (await read(f.id)).map(([el, v]) => /** @type {[number, any]} */ ([f.slot ? fed.idOf(f.slot, Number(el)) : Number(el), v]))))).flat();
        if (propertyMode(by)) {
          // Färga efter egenskap (P-916): the list the person picks from, then the colours of the one picked.
          const stamp = files.map((f) => f.id).join() + ':' + (ds.updatedAt || '');
          if (!s.colorProps || s.colorProps.stamp !== stamp) {
            const sum = new Map();
            for (const list of await Promise.all(files.map((f) => modelStatus.propertiesOf(f.id)))) for (const x of list) { const k = modelStatus.propertyKey(x.set, x.name); const had = sum.get(k); if (had) had.n += x.n; else sum.set(k, Object.assign({}, x)); }
            if (!ds || ds.id !== id) return;
            s.colorProps = { stamp, list: Array.from(sum.values()).sort((a, b) => a.set.localeCompare(b.set) || a.name.localeCompare(b.name)) };
          }
          if (s.colorBy !== by) return;
        }
        const property = modelStatus.propertyOf(by); const drawnNow = handle && handle.meshes ? Array.from(handle.meshes.stats.keys(), Number) : null;
        const out = by === 'party' || by === 'discipline' || by === 'property' ? { legend: [], groups: [] } : property ? (drawnNow ? modelStatus.groupsOfValues(await fromAll((x) => modelStatus.valuesOf(x, property)), drawnNow) : await modelStatus.byProperty(id, property)) : by === 'system' ? await modelStatus.bySystem(files.map((f) => ({ id: f.id, idOf: (el) => (f.slot ? fed.idOf(f.slot, el) : el) }))) : by === 'status' ? await modelStatus.of(id) : by === 'approval' ? modelStatus.groupsByValue(await D.require('data/model-approvals').pairs(id)) : modelStatus.groupsByValue(await fromAll((x) => modelStatus.columnOf(x, /** @type {any} */ (by))));
        if (s.colorBy !== by || !ds || ds.id !== id || handle !== drawnIn) return;
        s.colorLegend = out.legend.map((l) => ({ key: String(/** @type {any} */ (l).status || /** @type {any} */ (l).value), color: l.color, n: l.n, other: !!(/** @type {any} */ (l).other), missing: !!(/** @type {any} */ (l).missing) }));
        if (handle && !(s.preview && (s.preview.bytes || s.preview.colors))) handle.setColors(out.groups);
        if (by === 'system') { const own = new Set(out.legend.map((l, i) => (/** @type {any} */ (l).missing ? -1 : i)).filter((i) => i >= 0).map((i) => out.legend[i].color)); throughBut(s.preview && (s.preview.bytes || s.preview.colors) ? null : out.groups.filter((g) => own.has(g.color)).flatMap((g) => g.ids.map(Number))); }
      }
      /** The choices of Färg efter: Ärenden only where the issues show (platform/tier). */
      /** Whether a colour mode is one of the person's own property (P-916). @param {string} by */
      const propertyMode = (by) => by === 'property' || !!modelStatus.propertyOf(by);
      /** The choice in the list that a colour mode is, whichever property it colours by. @param {string} by */
      const colorChoice = (by) => (propertyMode(by) ? 'property' : by);
      /** The words of a colour mode: Färga efter status keeps its old key. @param {string} by */
      const colorKey = (by) => (!by ? 'model.color.off' : by === 'status' ? 'model.status.colors' : 'model.color.' + by);
      const colorChoices = () => (facts().points ? [''].concat(fedMeshes ? ['file'] : [], bcfShown() ? ['issues'] : []) : ['', 'status', 'class', 'storey', 'material', 'classification'].concat(modelsDrawn().some(modelStatus.hasSystems) ? ['system'] : [], ['approval', 'discipline', 'property'], parties.any(modelsDrawn()) ? ['party'] : [], fedMeshes ? ['file'] : [], bcfShown() ? ['issues'] : []));
      /** Färg efter in the head: one choice among the colour modes. */
      function colorSelect() {
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.color'), inline: true, title: t('model.color.hint'), 'data-model-color': '' }));
        sel.options = colorChoices().map((v) => ({ value: v, label: t(colorKey(v)) }));
        sel.value = colorChoice(s.colorBy); sel.hidden = sel.options.length < 2;
        sel.addEventListener('change', () => setColorBy(sel.value));
        return sel;
      }
      /**
       * A colour mode chosen (from the head, or from the issues panel's own switch): the issues panel opens for Ärenden and stops
       * colouring for the others; the legend is drawn again. @param {string} by
       */
      function setColorBy(by) {
        const next = colorChoices().includes(colorChoice(by)) ? by : '';
        const was = s.colorBy;
        s.colorBy = next;
        if (head.color && head.color.value !== colorChoice(next)) head.color.value = colorChoice(next);
        if (was === 'issues' && next !== 'issues' && issues && issues.state.colored) issues.setColored(false);
        if (next === 'issues') { if (issues) { if (!issues.state.colored) issues.setColored(true); } else openIssues(); }
        return applyColors().then(() => renderInspector()).catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** The toggles of the bar's menus and Fråga AI pressed or not, as the view stands. */
      function syncHead() {
        for (const [b, on] of head.toggles) { const v = String(!!on()); if (b.getAttribute('pressed') !== v) b.setAttribute('pressed', v); }
      }
      /** Underlag in the group Data: the line of underlays under the storey in plan opened; in 3D, the plan of the storey 2D would start on first. */
      async function openUnderlays() {
        if (!s.plan) {
          const first = storeyKeys().length ? planKey() : '';
          if (!first) { ui.toast.show(t('model.head.underlays.none'), { kind: 'info' }); return; }
          await showPlan(first);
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
        sel.addEventListener('change', () => { s.detail = sel.value; if (handle) handle.setDetail(sel.value); });
        return sel;
      }
      /** Draws the model again with the triangles of the IFC engine, of IfcOpenShell or of one IFC engine by name. @param {any} which */
      function useGeometry(which) {
        draw.setGeometry(ds.id, which);
        letGo();
        drawIfc(++seq).then(() => renderInspector()).catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** Which elements the 3D view leaves out (ui/bearbeta/part-open, P-975): null when the whole model is drawn. */
      const partLeft = async () => (ds && !isDxf() && facts().geometry !== 'server' ? D.require('ui/bearbeta/part-open').leftOut(ds) : null);
      const mayPart = () => !!ds && !isDxf() && facts().geometry !== 'server' && !facts().points && /^IFC/i.test(facts().schema || '');
      const redrawPart = () => { letGo(); return drawIfc(++seq).then(() => renderInspector()); };
      /** Öppna en del: the storeys and classes chosen, and the view drawn with them alone. @param {boolean} [again] draw also when nothing was changed */
      async function openPart(again = false) {
        const id = ds.id; const changed = await D.require('ui/bearbeta/part-open').ask(ds, (facts().storeys || []).map((/** @type {any} */ x) => String(x.name || '')));
        if (ds && ds.id === id && (changed || again)) await redrawPart();
      }
      /** What the program at work could not draw of the elements with a body, with the first of them by id; '' when nothing is missing. */
      function failedText() {
        const info = (handle && handle.info) || {}; const n = info.failed || 0;
        if (!n) return '';
        const which = draw.geometryOf(ds.id) === 'ifcopenshell' ? 'model.geometry.failed' : 'model.geometry.missed';
        return t(which, { n }) + ' ' + info.failedIds.slice(0, 5).map((id) => missedNames.get(Number(id)) || '#' + id).join(', ') + (n > 5 ? ' …' : '');
      }
      /** What those are called, by id: read once they are known. @type {Map<number, string>} */ let missedNames = new Map(); /** The drawing whose line about them the person has put away. */ let missedAway = '';
      async function nameMissed(hd) {
        const ids = ((hd.info && hd.info.failedIds) || []).slice(0, 5).map(Number); const names = new Map();
        if (ids.length) try {
          const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id, namn, typ from data where id in (${ids.join(', ')})`);
          for (const [id, name, cls] of res[0] ? res[0].values : []) names.set(Number(id), String(name || '').trim() || `${D.require('ui/thing-words').classWord(String(cls || ''))} #${id}`);
        } catch (err) { D.log('model-view', 'missed', err); }
        missedNames = names;
      }
      /** The line in the view about elements that could not be drawn, though the rest is (G542): their names, a button that marks them, and the way to IfcOpenShell. @param {any} hd */
      function sayMissed(hd) {
        const at = `${ds.id} ${ds.updatedAt} ${draw.geometryOf(ds.id)}`; const ids = ((hd.info && hd.info.failedIds) || []).map(Number); if (!ids.length || missedAway === at) return;
        const line = h('span', { class: 'dm-block', 'data-model-missed': String(ids.length) }, h('span', { text: failedText() + ' ' }),
          ui.button({ label: t('model.missed.mark', { n: ids.length }), size: 'sm', title: t('model.missed.mark.tip'), 'data-model-missed-mark': '', onClick: () => markMany(ids) }),
          draw.geometryOf(ds.id) !== 'ifcopenshell' ? ui.button({ label: t('model.geometry.thorough'), size: 'sm', title: t('model.geometry.thorough.hint'), 'data-model-missed-thorough': '', onClick: () => useGeometry('ifcopenshell') }) : null,
          ui.button({ icon: 'x', size: 'sm', variant: 'ghost', title: t('model.missed.hide'), 'data-model-missed-hide': '', onClick: () => { missedAway = at; const own = line.closest('[data-model-missed-note]'); (own || line).remove(); } }));
        const part = host.querySelector('[data-model-part]'); if (part) part.append(line); else host.appendChild(h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-model-missed-note': '' }, line));
      }
      /**
       * Geometri: the IFC engine or IfcOpenShell makes the triangles (viz/model-draw setGeometry, IB-02), for this session; the view is
       * drawn again. IfcOpenShell starts Python, which happens only here, on the person's choice.
       */
      function geometryPart() {
        const sel = /** @type {any} */ (h('dm-select', { label: t('model.geometry'), title: t('model.geometry.help'), 'data-model-geometry-select': '' }));
        const now = draw.geometryOf(ds.id); sel.options = ['engine', 'ifcopenshell'].map((v) => ({ value: v, label: t('model.geometry.' + v) }));
        // An engine taken for this model after the app's could not draw it (P-3280).
        if (!sel.options.some((/** @type {any} */ x) => x.value === now)) sel.options = sel.options.concat({ value: now, label: draw.nameOf(now) });
        sel.value = now;
        sel.addEventListener('change', () => useGeometry(sel.value));
        return h('div', { class: 'dm-stack-xs' }, sel, mayPart() ? h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('partopen.button'), icon: 'layers', size: 'sm', title: t('partopen.tip'), 'data-model-part-open': '', onClick: () => quietly(openPart()) })) : null, failedText() ? h('p', { class: 'dm-help dm-xs', 'data-model-geometry-failed': '', text: failedText() }) : null,
          handle && handle.info && handle.info.filled ? h('p', { class: 'dm-help dm-xs', 'data-model-geometry-filled': String(handle.info.filled), text: t('model.geometry.filled', { n: handle.info.filled }) }) : null);
      }
      /** The legend of Färg efter in the inspector (G8): a swatch and the count per value; Ärenden has its own in the issues panel. */
      function colorPart() {
        if (!s.colorBy || s.colorBy === 'issues') return null;
        const by = colorChoice(s.colorBy);
        const labelOf = (l) => (l.missing ? t(by === 'system' ? 'model.color.system.missing' : 'model.color.missing') : l.other ? t('model.color.other', { n: i18n.formatNumber(Number(l.key)) }) : by === 'status' && i18n.has('model.status.' + l.key) ? t('model.status.' + l.key) : l.key);
        return h('div', { class: 'dm-stack-xs', 'data-model-color-legend': by }, h('h4', { text: t(colorKey(by)) }), by === 'property' ? propertySelect() : null,
          s.colorLegend.length ? h('ul', { class: 'dm-model-issues-legend dm-row-wrap' }, s.colorLegend.map((l) => {
            const swatch = h('span', { class: 'dm-legend-swatch' }); swatch.style.background = l.color;
            return h('li', Object.assign({ class: 'dm-small', 'data-model-color-value': l.other || l.missing ? '' : l.key }, l.missing ? { 'data-model-color-missing': '' } : {}, by === 'status' && !l.other ? { 'data-model-status': l.key } : {}), swatch, h('span', { text: `${labelOf(l)} (${i18n.formatNumber(l.n)})` }));
          })) : h('p', { class: 'dm-help dm-xs', 'data-model-color-none': '', text: t('model.color.none.' + by) }));
      }
      /** The property that Färga efter egenskap colours by, by its set. */
      function propertySelect() {
        const sel = /** @type {any} */ (h('dm-select', { label: t('model.color.property.which'), title: t('model.color.property.tip'), 'data-model-color-property': '' }));
        sel.options = [{ value: 'property', label: t('model.color.property.none') }].concat(((s.colorProps && s.colorProps.list) || []).map((x) => ({ value: modelStatus.propertyKey(x.set, x.name), label: `${x.name} (${i18n.formatNumber(x.n)})`, group: x.set || t('model.unnamed') })));
        sel.value = s.colorBy; sel.addEventListener('change', () => setColorBy(sel.value));
        return sel;
      }
      function toggleIssues() {
        if (issues) { issues.destroy(); issues = null; if (s.colorBy === 'issues') setColorBy(''); else if (handle && !s.colorBy) handle.setColors([]); } else openIssues();
        renderInspector();
      }
      /**
       * The change set's preview from the AI panel: the candidate file drawn instead of the model with its colours, or only colours on
       * the model (no redraw), or nothing. The dataset is untouched; an approved change set reaches the view as a new version.
       * `keep` (the approval at work): the candidate's drawing stays, coloured, until the new version is drawn (P-41), which has no
       * colours of change: they go with the approval.
       * @param {{bytes?: Uint8Array|null, colors?: Array<{color: string, ids: number[]}>, keep?: boolean}|null} preview
       */
      async function setPreview(preview) {
        if (!preview) preview = layAi();
        const hadBytes = !!(s.preview && s.preview.bytes) || !!begunCandidate;
        s.preview = preview && !preview.keep ? preview : null; if (!preview || !preview.keep) drawnWith = heldBy(preview);
        if (preview && preview.refs) madeRefs = preview.refs;
        if (isDxf() || !host || (preview && preview.keep)) return;
        if (step) { step.setColors(stepColors()); if (s.view === 'step') showStep(); }
        if (graph) { graph.setColors(stepColors()); if (s.view === 'graph') showGraph(); }
        feedStrip();
        if (!hadBytes && !(preview && preview.bytes)) {
          if (preview && preview.colors && !dayState) { if (handle) handle.setColors(preview.colors); } else applyColors().catch((err) => D.log('model-view', err));
          lookThrough();
          await applyOverlay();
          await applyPlanDiff();
          if (structureView) { if (structureStale()) showStructure(); else drawStructure(); }
          return;
        }
        if (structureView) { if (structureStale()) showStructure(); else drawStructure(); }
        letGo();
        await drawIfc(++seq);
      }
      /**
       * What an AI has just changed in the model (data/ai-marks), as a preview of its own that stands while no other does, or what it asks to do, while the person decides (a candidate file): the new and
       * changed objects coloured, and the removed ones drawn in from the file as it was. @type {{id: string, seq: number, preview: any}|null}
       */
      let aiLaid = null;
      function layAi() {
        const marks = D.require('data/ai-marks'); const m = ds && !isDxf() ? marks.showing(ds.id) : null;
        if (!m || m.by !== 'elements') { aiLaid = null; return null; }
        if (aiLaid && aiLaid.id === ds.id && aiLaid.seq === m.seq) return aiLaid.preview;
        const colorOf = D.require('ui/ai/map-marks').colorOf; const ids = (/** @type {string} */ kind) => Object.keys(m.kinds).filter((id) => m.kinds[id] === kind).map(Number);
        const laid = aiLaid = { id: ds.id, seq: m.seq, preview: /** @type {any} */ (Object.assign({ ai: true, diff: true, colors: ['added', 'changed'].map((kind) => ({ kind, color: colorOf(kind), ids: ids(kind) })).filter((g) => g.ids.length) }, m.bytes ? { bytes: m.bytes } : {})) };
        const gone = m.removed.map((/** @type {any} */ x) => Number(x.id)).filter(Boolean);
        // A proposal's candidate lacks what it takes away, which is drawn in from the file as it stands.
        if (gone.length && m.bytes) laid.preview.overlay = { groups: [{ kind: 'removed', color: colorOf('removed'), ids: gone }] };
        else if (gone.length && m.before) m.before().then((/** @type {any} */ bytes) => {
          if (!bytes || aiLaid !== laid) return null;
          laid.preview = Object.assign({}, laid.preview, { overlay: { bytes, groups: [{ kind: 'removed', color: colorOf('removed'), ids: gone }] } });
          return showAi();
        }).catch((/** @type {any} */ err) => D.log('model-view', 'what was removed', err));
        return laid.preview;
      }
      let lookedAt = /** @type {{hd: any, from: string, seq: number}} */ ({ hd: null, from: '', seq: 0 }); let lookTimer = 0;
      /** What an AI has added or changed is seen through what covers it while its marks are shown (P-3118): asked when they are drawn, and again when the camera has come to rest, until one is covered. */
      function lookThrough() {
        clearTimeout(lookTimer); const hd = handle; if (!hd || !hd.setThrough) return;
        const p = s.preview; const on = p && p.ai && p.colors && p.colors.length && !dayState && !systemOnly && !s.object.open && !(wholeMode && wholeMode.visible());
        if (!on) { hd.setThrough(null); lookedAt.hd = null; return; }
        const seq = aiLaid ? aiLaid.seq : 0; const same = lookedAt.hd === hd && lookedAt.seq === seq; if ((same && hd.through()) || onPlan() || !host || !host.getClientRects().length) return;
        const from = JSON.stringify(hd.view()); if (same && lookedAt.from === from) return; lookedAt = { hd, from, seq };
        const of = (/** @type {string} */ kind) => p.colors.filter((/** @type {any} */ g) => g.kind === kind).flatMap((/** @type {any} */ g) => g.ids);
        try { hd.setThrough(hd.coveredFrom(of('added'), of('changed'))); } catch (err) { D.log('model-view', 'what covers the marks', err); }
      }
      /** The marks drawn, or taken away, unless something of the person's own is previewed. */
      async function showAi() {
        await Promise.resolve();
        if (slots && ds && !isDxf() && (!s.preview || s.preview.ai) && s.preview !== layAi()) await setPreview(null);
      }
      let overlaySeq = 0;
      /**
       * Another version's elements drawn into the view (Jämför versioner's changes, `preview.overlay`): `bytes` the other version's
       * file, or none for this model's own; each group's ids in its colour. Cleared when the preview has none.
       */
      async function applyOverlay() {
        const mine = ++overlaySeq;
        const hd = handle;
        if (!hd || !hd.setOverlay) return;
        const o = s.preview && s.preview.overlay;
        if (!o || !(o.groups || []).some((g) => g.ids.length)) { hd.setOverlay(null); return; }
        const meshes = await draw.meshesOf(ds.id, o.bytes ? { bytes: o.bytes } : {});
        // The rooms added (P-282): the meshes leave rooms out, so their shapes are read apart.
        let shapes = [];
        if (o.groups.some((g) => (g.rooms || []).length)) {
          const bytes = o.bytes || ((await model.original(ds.id)) || {}).bytes;
          if (bytes) shapes = await readRooms(ds.id, bytes).catch((err) => { D.log('model-view', 'rooms', err); return []; });
        }
        if (mine !== overlaySeq || hd !== handle) return;
        hd.setOverlay(o.groups.map((g) => ({ meshes, color: g.color, ids: g.ids, rooms: shapes.filter((r) => (g.rooms || []).includes(Number(r.id))) })));
      }
      /** An element of Jämför versioner's changes that the version shown lacks, aimed at in 3D where it is drawn (P-282). @param {any} e */
      function showOther(e) {
        const at = Number(e && e.id);
        if (handle && (e.kind === 'added' ? handle.fitOverlay && handle.fitOverlay(at) : s.preview && s.preview.bytes && handle.fit([at]) !== false)) return;
        ui.toast.show(t('compare.others.toast', { name: e.namn || e.typ || e.guid }), { kind: 'info' });
      }
      let planDiffSeq = 0;
      /**
       * Jämför versioner's changes in 2D (`preview.diff`): the plan of the version drawn coloured as in 3D, and what the other version
       * added drawn in from its own plan, moved into this storey's plane; cleared when the preview has no changes.
       */
      async function applyPlanDiff() {
        const mine = ++planDiffSeq;
        const view = plan; const key = s.plan;
        if (!view || !view.setDiff) return;
        const p = s.preview;
        view.setFaults((p && p.faults) || []);
        if (!p || !p.diff) { view.setDiff(null); return; }
        const groups = ((p.overlay && p.overlay.groups) || []).filter((g) => g.ids.length);
        let added = [];
        if (groups.length) {
          const bytes = p.overlay.bytes || ((await model.original(ds.id)) || {}).bytes;
          const read = bytes ? await ifcStep.plan(bytes) : null;
          if (mine !== planDiffSeq || view !== plan) return;
          const here = planStorey(s.planRead, key);
          const there = here && here.guid ? ((read && read.facilities) || []).find((x) => x.guid === here.guid) : here && read ? (read.storeys || []).find((x) => x.name === here.name && (!here.building || !x.building || x.building === here.building)) : null;
          if (here && there) {
            const a = olStorey.frameOf(here); const b = olStorey.frameOf(there);
            const move = (q) => olStorey.toPlan(a, olStorey.toWorld(b, q));
            added = groups.map((g) => {
              const want = new Set(g.ids);
              const has = (x) => want.has(x.id) || (x.whole !== undefined && want.has(x.whole));
              return { color: g.color, axes: (there.axes || []).filter(has).map((x) => ({ id: x.id, pts: x.pts.map(move) })),
                outlines: (there.outlines || []).filter(has).map((o) => ({ id: o.id, rings: o.rings.map((r) => r.map(move)) })) };
            });
          }
        }
        view.setDiff({ colors: p.colors || [], added });
      }
      /** The panel Fråga AI om modellen, in the inspector; the elements of an answer are marked through data/selection. @param {boolean} [again] opened with the view, not asked for now */
      function toggleAi(again) {
        // Closing the AI leaves the tools and the card Ändringar with its steps.
        if (aiShown) { aiShown = false; dropSession(); renderInspector(); return; }
        // The panel is a group of scripts of its own (src/boot.js), created at once when it is loaded already.
        D.ensure(['ai'], () => {
          if (aiShown || !slots || !ds) return;
          session('ask');
          aiShown = true; aiAsked = !again;
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The model's own types (data/type-library), for the modelling tools beside the change set's: a type made and approved stays to choose. */
      let modelTypes = /** @type {any[]} */ ([]);
      let pieceTypes = /** @type {any[]} */ ([]);
      /** The model's types with a shape or parts, which Placera typ sets out (P-2635). */ let shapedTypes = /** @type {any[]} */ ([]);
      let modelTypesFor = '';
      /** The model's terrains (IfcGeographicElement) and the names of its buildings (IfcBuilding), for the site's tools (K5). */
      let modelStairs = /** @type {Array<{id: number, name: string|null, typ: string}>} */ ([]);
      let modelTerrains = /** @type {Array<{id: number, name: string|null}>} */ ([]);
      let modelBuildings = /** @type {string[]|null} */ (null);
      /** Its rooms, whose names a new house's rooms are numbered on past (P-1246). */
      let modelRooms = /** @type {any[]} */ ([]);
      /** The model was shown anew (a new version too) with no tool at work: the next tool reads its terrains and buildings again. */ let siteStale = false;
      /** The model's existing buildings (create_existing_building's volumes, named as their buildings), by STEP id, for Behåll. */
      let modelExisting = /** @type {number[]} */ ([]);
      /** The building each of the model's storeys is in, by the storey's STEP id (IfcRelAggregates), when the model has buildings. */
      let storeyBuildings = /** @type {Map<number, string>} */ (new Map());
      /** The names of the storeys with parts of a building, null until read: which one the plan and the tools start on. @type {Set<string>|null} */
      let storeysBuilt = null; let storeysBuiltFor = '';
      /** Read before the view is made, once for each version of the model. A cube or a survey point (IfcBuildingElementProxy) is no part, as in data/ifc-step's plan. @param {any} dataset */
      async function readStoreysBuilt(dataset) {
        const key = `${dataset.id}:${dataset.updatedAt || ''}`;
        if (storeysBuiltFor === key) return;
        const rows = await model.rowsOf(dataset.id, "select distinct vaning from data where vaning is not null and typ not like '%Proxy' and typ not in ('IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcAnnotation', 'IfcGrid', 'IfcVirtualElement')")
          .catch((err) => { D.log('model-view', 'storeys', err); return null; });
        storeysBuilt = rows ? new Set(rows.map((r) => String(r.vaning))) : null; storeysBuiltFor = key;
      }
      /** The model's storeys, each with its building once read, and `empty` when it has no part of one. @returns {any[]} */
      const storeysNow = () => (facts().storeys || []).filter(Boolean).map((x) => Object.assign({}, x, storeyBuildings.has(Number(x.id)) ? { building: storeyBuildings.get(Number(x.id)) } : {}, storeysBuilt && !storeysBuilt.has(String(x.name)) ? { empty: true } : {}));
      /**
       * The model's terrains and buildings read for the site's tools (K5): Skär terrängen lists the terrains, Ny våning the
       * buildings when there are more than one. The tools are drawn again when they change.
       */
      let siteRead = /** @type {Promise<any>} */ (Promise.resolve());
      function loadModelSite() {
        if (!ds || isDxf()) return;
        siteStale = false;
        const id = ds.id;
        quietly(siteRead = (async () => {
          const rows = await model.rowsOf(id, "select id, namn, typ from data where typ in ('IfcGeographicElement', 'IfcStair', 'IfcRamp', 'IfcSpace')");
          const text = await D.require('data/model-links').spatialOf(id);
          await turns.next();
          if (!ds || ds.id !== id) return;
          const seen = rows.map((r) => ({ id: Number(r.id), name: r.namn ? String(r.namn) : null, typ: String(r.typ) }));
          modelTerrains = seen.filter((r) => r.typ === 'IfcGeographicElement');
          modelRooms = seen.filter((r) => r.typ === 'IfcSpace');
          modelStairs = seen.filter((r) => r.typ !== 'IfcGeographicElement' && r.typ !== 'IfcSpace');
          const { decodeString } = D.require('data/step-attr');
          // IfcBuilding's Name is its third attribute; a building without one is left out.
          const named = Array.from(text.matchAll(/#(\d+)\s*=\s*IFCBUILDING\s*\(\s*'[^']*'\s*,\s*[^,]*,\s*'((?:[^']|'')*)'/gi), (m) => [Number(m[1]), decodeString(m[2])]);
          await turns.next();
          if (!ds || ds.id !== id) return;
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
      /** A type of the model by its GlobalId, {name, width}, for the steps' words in Ändringar; null when it is not loaded. @param {string} guid */
      function typeFactOf(guid) {
        const x = modelTypes.find((y) => y.ref === guid);
        if (x) return { name: x.name, width: x.width };
        // A type that a step takes out of another model, once that has been read.
        const step = /^new-/.test(guid) && ai ? ai.state.changeset.ops.find((/** @type {any} */ op) => op.ref === guid && op.tool === 'append_type') : null;
        const taken = step && D.has('data/type-library') ? D.require('data/type-library').typeIn(step.library, step.type) : null;
        if (taken) return { name: taken.name, width: (taken.layers || []).reduce((/** @type {number} */ sum, /** @type {any} */ l) => sum + (Number(l.thickness) || 0), 0) || null };
        const home = (facts().facilities || []).find((y) => y.guid === guid);
        return home && home.name ? { name: home.name, width: null } : null;
      }
      /** The model whose types have been read. */ let typesRead = ''; /** The GlobalIds of its types without a form. @type {Set<string>} */ let bareTypes = new Set();
      /** The types that can be set out, the change set's among them, with what they are drawn by (P-2635). @type {any} */ let typePlacing = null;
      const setsOut = () => typePlacing || (typePlacing = D.require('ui/bearbeta/type-placing').create({ ops: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []), shaped: () => shapedTypes, pieceTypes: () => pieceTypes, schema: () => String(facts().schema || ''),
        file: () => (ds ? { key: ds.id + ':' + (ds.updatedAt || '') + datasets.waits(ds.id), bytes: async () => { const file = ds ? await model.original(ds.id) : null; return (file && file.bytes) || null; } } : null),
        read: () => { if (modelTools) modelTools.render(); drawDraft(); }, log: (/** @type {any} */ err) => D.log('type-placing', err) }));
      function loadModelTypes() {
        if (!ds || isDxf() || !D.has('data/type-library')) return undefined;
        const id = ds.id;
        return D.require('data/type-library').typesOf(id).then((list) => {
          if (!ds || ds.id !== id) return;
          typesRead = id;
          const next = list.filter((x) => x.kind && x.guid).map((x) => ({ ref: x.guid, kind: x.kind === 'roof' ? 'slab' : x.kind, name: x.name || null,
            width: Array.isArray(x.layers) && x.layers.length ? x.layers.reduce((sum, l) => sum + (Number(l.thickness) || 0), 0) : (x.opening && x.opening.width) || null, bare: /^(door|window)$/.test(x.kind) && !x.opening, drawn: x.drawn || null, operation: x.operation || null, predefined: x.predefinedType || null, profile: x.profile || null, sizes: x.profiled ? Object.assign({ profile: x.profiled.kind }, x.profiled.sizes) : null, model: true }));
          const key = (l) => l.map((x) => `${x.ref}|${x.name}|${x.bare ? 'bare' : ''}|${x.drawn ? x.drawn.width + 'x' + x.drawn.height : ''}|${x.operation || ''}`).join(',');
          // The types of furniture and fittings with a shape, which Kök och badrum takes again (P-430).
          pieceTypes = list.filter((x) => x.guid && x.name && /^Ifc(Furniture|SanitaryTerminal|ElectricAppliance|Outlet|SwitchingDevice|LightFixture|Sensor|TrackElement)Type$/.test(x.ifcClass) && (x.maps || []).length)
            .map((x) => ({ ref: x.guid, name: x.name, cls: x.ifcClass.replace(/Type$/, ''), predefined: x.predefinedType || null }));
          shapedTypes = D.require('ui/bearbeta/type-placing').ofModel(list, facts().schema);
          // What a type begun before it is drawn lacks (P-2706): nothing says how its occurrences look.
          bareTypes = new Set(list.filter((x) => x.guid && !(x.maps || []).length && !x.parts && !(x.layers || []).length && !x.profile && !x.profiled && !x.drawn && !x.opening && !D.require('data/object-parts').PLACE_TYPE.test(x.ifcClass)).map((x) => x.guid));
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
      /** The types the tools may take: those the change set makes and the model's. */
      const typesNow = () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []).map(typeOfStep).filter(Boolean).concat(modelTypes);
      /** The steps with a wall of a type given that type's width, which the core reads from it. @param {any[]} ops @param {any[]} types */
      const widened = (ops, types) => D.require('ai/many-steps').each(ops).map((/** @type {any} */ op) => { const type = op && op.tool === 'create_wall' && !op.thickness && op.type ? types.find((x) => String(x.ref) === String(op.type)) : null; return type && type.width > 0 ? Object.assign({}, op, { thickness: type.width }) : op; });
      /**
       * A type the change set makes for the modelling tools' list of types: its define_type steps, and its append_type steps with
       * the kind and name of the type in its library (data/type-library, once the library has been read). @param {any} op
       */
      function typeOfStep(op) {
        if (op.tool === 'define_type') return { ref: op.ref, kind: op.kind, name: op.name || null, width: op.width || (op.layers || []).reduce((/** @type {number} */ sum, /** @type {any} */ l) => sum + (Number(l.thickness) || 0), 0) || null, operation: op.operation || null, profile: op.profile ? op.profile.profile : null, sizes: op.profile || null, predefined: op.predefined_type || null };
        if (op.tool === 'define_type_from_element') return setsOut().filled(op); if (op.tool === 'update_type_from_element' && /^new-/.test(String(op.type))) return setsOut().filled({ ref: op.type });
        if (op.tool !== 'append_type' || !op.ref || !D.has('data/type-library')) return null;
        const found = D.require('data/type-library').typeIn(op.library, op.type);
        return found && found.kind ? { ref: op.ref, kind: found.kind === 'roof' ? 'slab' : found.kind, name: found.name || null, width: null, bare: /^(door|window)$/.test(found.kind), drawn: found.opening || found.drawn || null, operation: found.operation || null } : null;
      }
      /**
       * A step of the tools into the change set (F191 a): the session made with the first step (F585 d: no Modellera), the AI turned
       * to Ändra when it only answered. The session is the AI's group (src/boot.js), loaded when a tool is chosen; a click before it
       * has come says so and hands over the loading (`pending`), after which the tools make the step. @param {string} name @param {any} args
       */
      let goingBack = false;
      /**
       * Ångra and Gör om with nothing left in the change set go on with what is approved: the model's own steps in the recipe, as in
       * Tabell. Not with linked files changed here, whose approved steps lie in recipes of their own.
       * @param {'undo'|'redo'} way @param {boolean} [ask] only say whether there is a step @returns {boolean}
       */
      function past(way, ask) {
        const recipes = D.require('data/recipes');
        if (!ds || goingBack || fileSessions.size || !(way === 'undo' ? recipes.canUndo(ds.id) : recipes.canRedo(ds.id))) return false;
        if (ask) return true;
        goingBack = true;
        // The message of what was approved says that it can be undone: it goes, and what was undone is said in its place.
        recipes[way](ds.id).then((label) => { const said = t(way === 'undo' ? 'bearbeta.undone' : 'bearbeta.redone', { label }); shell.log(said, 'ok'); const { toast } = D.require('ui/overlays'); toast.clearReminders(); toast.show(said, { kind: 'ok' }); })
          .catch((err) => { D.require('ui/overlays').failed(shell, err); }).then(() => { goingBack = false; });
        return true;
      }
      function toolAdd(name, args, app) {
        // A property set template is about properties, not form: made in Bearbeta too, and approved with the other steps.
        // Ångra here takes back what was saved here; the steps that wait are Rita's (G487).
        if (looking() && name === 'manage_changeset' && args && args.action === 'remove_last') return waitingSteps() ? { error: t('rita.undo.waiting') } : { removed: null };
        if (looking() && name !== 'define_pset_template') return { error: t('rita.only') };
        if (!D.has('ui/bearbeta/ai-panel')) {
          const pending = D.ensure(['ai']);
          pending.catch((err) => ctx.shell.partFailed(err));
          return { error: t('model.edit.loading'), pending };
        }
        // A linked file's element is changed in its own file's change set (federation step 2, B-199), with the ids made its own.
        // One whose elements lie in several files is one in each, when each element is changed by itself (P-12).
        if (fed.filesOfIds(args).length > 1) {
          const parts = fed.partsOfStep(name, args);
          if (ai && ai.state.mode !== 'change' && ai.state.mode !== 'build') ai.setMode('change');
          return parts ? ensureTogether().add(name, parts) : { error: t('model.federation.mixed') };
        }
        const fileSlot = fed.fileOfStep(args);
        if (fileSlot === -1) return { error: t('model.federation.mixed') };
        if (fileSlot !== null) {
          const panel = fileSession(fileSlot);
          if (!panel) return { error: t('model.federation.readonly') };
          const done = panel.add(name, fed.localize(args));
          renderInspector();
          return done;
        }
        if (ai && ai.state.mode !== 'change' && ai.state.mode !== 'build') ai.setMode('change');
        const out = session('change').add(name, args, app);
        dropSession();
        return out;
      }
      /** The model's only site with where it lies, and what its unit of pressure is in pascals; null for what the file does not say (Borrhål ur tabell). */
      async function groundFacts() {
        await readPlanForSnapping(); const file = await model.original(ds.id); const sites = (s.planRead && s.planRead.sites) || [];
        const units = file && file.bytes ? (await D.ensure(['draw'], () => D.require('data/model-basis')).then((x) => x.load(file.bytes))).units : [];
        const one = units.find((x) => x.kind === 'PRESSUREUNIT'); return { site: sites.length === 1 ? sites[0] : null, pressure: one && one.factor ? one.factor : null };
      }
      /** The status chosen for what is drawn (data/draw-status, P-2545), read out of the model's dataset once. */
      let drawnAs = { id: '', status: '' };
      function readDrawnAs() {
        if (!ds || isDxf() || drawnAs.id === ds.id) return;
        const mine = drawnAs = { id: ds.id, status: '' };
        D.require('data/draw-status').of(ds.id).then((v) => { if (drawnAs !== mine || mine.status || !v) return; mine.status = v; if (modelTools) modelTools.render(); }).catch((err) => D.log('model-view', 'draw status', err));
      }
      function setDrawnAs(status) {
        drawnAs = { id: ds.id, status };
        D.require('data/draw-status').keep(ds.id, status).catch((err) => D.log('model-view', 'draw status', err));
      }
      /** What stands in the openings of the walls (data/opening-fills, P-2546), read once for each version when it is asked for; null until then. */
      let openingsRead = { key: '', facts: /** @type {any} */ (null), wait: /** @type {Promise<boolean>|null} */ (null) };
      function openingFacts() {
        if (!ds || isDxf() || facts().geometry === 'server' || facts().points) return null; const k = `${ds.id}:${ds.updatedAt || ''}`; if (openingsRead.key === k) return openingsRead.facts;
        const id = ds.id; const mine = openingsRead = { key: k, facts: null, wait: /** @type {Promise<boolean>|null} */ (null) };
        mine.wait = D.require('data/opening-fills').read(ds.id).then((got) => { mine.facts = got; }).catch((err) => D.log('model-view', 'openings', err)).then(() => { mine.wait = null; if (openingsRead === mine && slots) renderInspector(); return !!(ds && ds.id === id && slots); }); return null;
      }
      /** The reading of the openings while it goes on, null when it is done or cannot be: what hangs on it waits (P-2943); false when the model has been left meanwhile. */
      const openingsWait = () => { openingFacts(); return openingsRead.wait; };
      /** The button of a door or a window whose hole lacks its piece of wall (ui/bearbeta/rebuild-holes). @param {any} e */
      function rebuildOffer(e) {
        if (!modelTools || !/^Ifc(Door|Window)/i.test(String(e.typ || ''))) return null; openingFacts(); const name = stepName(Number(e.id));
        return modelTools.rebuild.offer(name === null ? Number(e.id) : name, (steps) => { modelTools.addAll(steps); renderInspector(); });
      }
      /** What Bygg delar (ui/bearbeta/drawing-parts) needs of the model, and the parts it found as steps of the change set. */
      const partsHost = {
        // The storeys with those the change set makes, each with its key, for En våning per sida (ui/bearbeta/page-storeys).
        storeyList: () => { const mt = D.require('ui/bearbeta/model-tools'); const list = storeysWaiting(); return list.map((x) => Object.assign({ key: mt.storeyKey(x, list), name: String(x.name), building: x.building || '', elevation: x.elevation }, x.id === undefined ? {} : { id: Number(x.id) })); },
        storeys: () => storeyKeys().map((x) => x.key), startStorey: () => (storeyKeys().find((x) => x.id === startId()) || { key: '' }).key, planOf: (key) => storeyInFile(s.planRead, key),
        load: async () => { await D.ensure(['ai']); await loadModelTypes(); if (modelBuildings === null) loadModelSite(); await siteRead.catch(() => {}); if (!s.planRead) { const file = await model.original(ds.id); const read = file && file.bytes ? await ifcStep.plan(file.bytes) : null; if (read && !s.planRead) { s.planRead = read; planFrom = ''; } } }, types: () => modelTypes, ops: () => (ai ? ai.state.changeset.ops : []),
        homeless: () => !!modelBuildings && !modelBuildings.length && D.require('ui/bearbeta/model-tools').homeless(ai ? ai.state.changeset.ops : []),
        // Whether the file has a roof, for the roof a section or an elevation shows.
        roofed: async () => { const file = await model.original(ds.id); return !!(file && file.bytes && /=\s*IFCROOF\s*\(/i.test(new TextDecoder('latin1').decode(file.bytes))); },
        underlays: () => D.require('data/underlays').read(ds.id),
        add: (steps, from = 'drawing') => { const out = session('change').addSteps(steps, { from }); dropSession(); renderInspector(); return out; },
      };
      /**
       * The person has taken up a tool that changes the model: Python is started for the change that comes, where that asks and fetches nothing (data/ifc-ops startAhead). Only for a press
       * or a key of the person's own (userActivation), never for one that a script made.
       */
      function onHand() {
        const { userActivation } = /** @type {any} */ (navigator); if (!ds || options.onDraw || isMesh() || isDxf() || !userActivation || !userActivation.isActive) return;
        const { id } = ds; D.ensure(['ai'], () => D.require('data/ifc-ops').startAhead(id)).catch((err) => D.log('model-view', 'starting ahead', err));
      }
      /** Python that was started for a tool goes after a while when the tool is let go without a change (data/ifc-ops restAhead). */
      const toolLeft = () => { if (D.has('data/ifc-ops')) D.require('data/ifc-ops').restAhead(() => !!(ai && ai.state && ai.state.changeset.ops.length)); };
      /** A tool chosen or let go: the AI's group loaded for its steps, and the inspector drawn with its options at the top. */
      function onTool(tool) {
        // The first tool reads what it needs: the AI's group, the model's types and the storeys' plans for snapping in 3D. A form
        // opened without a tool (Ny våning, Ny typ) loads the AI's group too, so that its first step is not refused as still loading,
        // and a panel of that group opened before it came (Ny typ, Typer, Egenskapsmallar) is drawn once it has come (K2).
        if (!D.has('ui/bearbeta/ai-panel')) {
          D.ensure(['ai']).then(() => { if (slots && modelTools) { modelTools.render(); renderInspector(); } }).catch((err) => ctx.shell.partFailed(err));
        }
        // One tool at a time: Element av valfri klass goes when another is taken.
        if (tool && anyClass) { closeAnyClass(); dropSession(); }
        // Rutnät draws and edits the grids, so they show.
        if (tool === 'grid') showGrid(true);
        if (tool && tool !== s.toolWas) toolAsked = true;
        if (tool) openingFacts();
        if (!tool || tool === 'measure') toolLeft();
        // What is drawn is soon to be a change: a large model is opened in Python meanwhile.
        if (tool && tool !== 'measure' && !options.onDraw && !isMesh() && !isDxf()) D.ensure(['ai'], () => D.require('data/ifc-ops').openAhead(ds.id)).catch((err) => D.log('model-view', 'opening ahead', err));
        if (tool && !s.toolWas) { loadModelTypes(); readPlanForSnapping(); if (siteStale) loadModelSite(); }
        // A tool chosen afresh folds the lower sections again (ui/bearbeta/inspector-sections); one opened by hand meanwhile stays
        // open until the tool is let go.
        s.toolWas = tool || '';
        syncEmpty();
        renderInspector();
        if (tool) setTimeout(keysToView, 0);
      }
      /**
       * The modelling tools (ui/bearbeta/model-tools), made with the view of an IFC model and always in its bar (F585 d); their
       * steps go into the session's change set. @returns {any}
       */
      function ensureTools() {
        if (modelTools || !ds || isDxf()) return modelTools;
        modelTools = D.require('ui/bearbeta/model-tools').create({ handle: worked, byItself: () => byItself, only: () => (isMesh() || options.onDraw ? ['measure'] : null), looks: () => looking(), storeys: () => D.require('ui/bearbeta/model-tools').withPlanned(storeysNow(), ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [], modelBuildings && modelBuildings.length ? modelBuildings[0] : undefined), add: toolAdd,
          onStorey: (name) => { if (s.plan && name !== s.plan) showPlan(name); else levelGrids(); },
          gridOn: () => !s.gridOff,
          // The storey below or above, pale in 2D (P-985): offered with the storeys while a storey shows in plan.
          pale: { now: () => paleWay, set: setPale, name: (way) => { const own = plan ? planStorey(s.planRead, s.plan) : null; const got = own && !own.guid ? paleStorey(own, way) : null; return got ? got.name : ''; }, on: () => !!plan && !facilityKeys().some((x) => x.key === s.plan) },
          onTool, onHand: () => onHand(), onTaken: () => { if (barEl) barEl.sync(); },
          // The tool's head as the heading of its section in the inspector (B-154), kept as the storey or the tool changes.
          onTitle: (head) => {
            const old = dockEl && head ? dockEl.querySelector('[data-model-tools-heading]') : null;
            if (old) old.replaceWith(dockHeading(head));
            toolFold.sync();
            const sum = toolSection && head ? toolSection.querySelector('summary') : null;
            if (!sum) return;
            toolSection.setAttribute('heading', head.text);
            sum.setAttribute('data-model-tools-heading', head.tool);
            if (head.tip) sum.setAttribute('data-tip', head.tip); else sum.removeAttribute('data-tip');
          },
          actions: { plan: (name) => showPlan(name), nothing: () => !s.plan && !!host && !!host.querySelector('[data-model-nothing]'), batch: openBatch, phases: togglePhases, anyclass: toggleAnyClass, form: () => { const f = ensureShape(); f.set(!f.isOn()); } },
          past,
          types: () => typesNow(), classes: () => (facts().types || []).map((/** @type {any} */ x) => String(x.name)),
          // Null when the model's types and plans have been read, else what is done when they have.
          modelRead: () => (!ds || isDxf() || (typesRead === ds.id && s.planRead) ? null : Promise.all([typesRead === ds.id ? null : loadModelTypes(), readPlanForSnapping()])),
          pieceTypes: () => pieceTypes, placeTypes: () => setsOut().list(), readBlocks: (/** @type {any} */ x) => { void setsOut().blocks(x); },
          // In plan the marked are the plan's own choice (a whole without a body of its own too); in 3D the view's.
          askUpdate,
          datasetId: () => (ds ? ds.id : null), marked: () => (recordOnly() ? [] : plan ? s.picked.slice() : handle ? (s.picked.some((id) => wholes().isWhole(id) && !handle.meshes.byElement.has(Number(id))) ? s.picked.slice() : handle.marked()) : (s.selected ? [s.selected] : [])), setMarked: keepMarked, remark: () => { if (handle) handle.select(s.picked, { fit: false }); if (plan) plan.select(s.picked); }, onFetch: () => ctx.shell.activate('inhamta'), onLibraryFacts: (library) => D.require('ui/bearbeta/library-facts').edit(library), onLibraryNewer: (library, panel) => D.require('ui/bearbeta/library-newer').run(library, panel), onShareLibrary: (library) => D.require('ui/share/library-send').send(ctx, library, ds.id),
          overlay: () => (slots ? slots.center.querySelector('[data-model-pane]') : null),
          planOf: (name) => storeyInFile(s.planRead, name),
          roomNames: () => modelRooms.map((x) => x.name).concat(plansRead().flatMap((st) => st.outlines || []).filter((x) => /^IfcSpace$/i.test(String(x.type || ''))).flatMap((x) => [x.name, x.called])),
          // The site's tools (K5): the place on the map read anew on each use (an approved Placera på kartan counts at once).
          placement: async () => { const [planCheck] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check')]); return ds ? planCheck.placeOf(ds.id) : null; },
          // The same place as data/georef reads it, with its scale and heights, for lines out of a LandXML file (P-1090).
          mapPlace: async () => { const head = ds ? await D.require('data/model-links').headOf(ds.id) : null; return head ? D.require('data/georef').placementOf(head) : null; },
          extent: siteExtent, siteKnown: () => { if (siteStale) loadModelSite(); return siteRead.catch(() => {}); }, terrains: () => modelTerrains, stairs: () => modelStairs, openPorts, runs: openRuns, obstacles: obstaclesIn, drawnAs: { now: () => drawnAs.status, set: setDrawnAs }, openingFacts, openingsWait, schema: () => facts().schema || '', ops: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []),
          buildings: () => modelBuildings || (facts().building ? [facts().building] : []), unbuilt: () => !!modelBuildings && !modelBuildings.length, site: () => facts().site || null, footprints: existingFootprints, volume: volumeOf, datasets: () => store.get().datasets || [],
          // The steps the plan read does not have: all of them, or those after the candidate shown.
          pending: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops.slice(s.preview && s.preview.bytes ? Number(s.preview.steps) || 0 : 0) : []),
          // Where a road's, a railway's or a bridge's parts lie (P-763), and the file's alignments, read when a tool of Väg och spår asks.
          facilities: () => facts().facilities || [], sitesRead: () => (s.planRead && s.planRead.sites) || [], ground: groundFacts, materials: () => (s.planRead && s.planRead.materials) || [],
          alignments: () => {
            const src = shownFile(); const id = ds ? ds.id : null;
            return !src || !id || facts().geometry === 'server' ? null : { key: src.key, swept: async (/** @type {number[]} */ ids) => (await D.require('data/ifc-step').details('along', src.key, src.bytes, ids)).swept, sweptAll: async () => D.require('data/ifc-step').details('sweptall', src.key, src.bytes), read: async () => ((facts().types || []).some((x) => /^IfcAlignment$/i.test(String(x.name))) || s.preview ? (await D.require('data/ifc-step').details('alignments', src.key, src.bytes)).alignments : []) };
          },
          // The saved file's lines and what lies along one, for Rita om efter linjen: as they were before the steps (P-2203).
          alongLine: () => {
            if (!ds || isDxf() || facts().geometry === 'server' || !(facts().types || []).some((x) => /^IfcAlignment$/i.test(String(x.name)))) return null; const id = ds.id; const key = id + ':' + (ds.updatedAt || '') + datasets.waits(id); const bytes = async () => ((await model.original(id)) || {}).bytes || null;
            const ask = (/** @type {'alignments'|'followers'|'crossing'} */ what, /** @type {number} */ line) => D.require('data/ifc-step').details(what, key, bytes, line); return { key, lines: async () => (await ask('alignments')).alignments, things: (/** @type {number} */ line) => ask('followers', line), crossing: (/** @type {number} */ mark) => ask('crossing', mark),
              // The file as it was before, for the markings a line has left behind (P-2244).
              copies: () => D.ensure(['recipes'], () => D.require('data/model-past').copies(id)),
              // And as the server it came from has it, when the person asks for that (P-2280).
              serverCopies: cdeSource(ds) ? async () => { const cde = cdeSource(ds); const opencde = await D.ensure(['cde', 'recipes'], () => D.require('api/families/opencde')); return D.require('data/model-past').serverCopies(opencde, await D.require('ui/sign-in').ensure(cde.connectorId, { host: cde.host, opencde }), cde); } : null };
          },
          // The plot's lines in the file, read when Fastighetsgräns asks (P-983, P-1354): the boundaries, then the setback lines and easements with their kind.
          propertyLines: () => { const src = shownFile(); return !src || !ds || facts().geometry === 'server' ? null : { key: src.key, read: async () => { const got = await D.require('data/ifc-step').details('boundaries', src.key, src.bytes); return got.boundaries.concat(got.lines); } }; },
          // A flat's or a room's facts for Upprepa lägenhet (P-2446), and how a step names what the file shown holds.
          flatSource: () => { const src = shownFile(); return !src || isDxf() || facts().geometry === 'server' ? null : { key: src.key, nameOf: stepName, read: flatFacts }; },
          analysis: () => analysisSource(), redraft: () => drawDraft(),
          // Every part of the file shown that has a body and can stand in a vehicle's way (P-1961), with its triangles in the project's coordinates.
          standing: async () => {
            const src = shownFile(); if (!src || isDxf() || facts().geometry === 'server') return [];
            const clearance = await D.ensure(['road'], () => D.require('analysis/line-clearance')); return clearance.standing(await src.bytes(), (facts().types || []).map((x) => String(x.name)), namesOf);
          },
          // The model's own terrains, for what a road digs and fills (P-82), and its sections kept as a dataset.
          ground: () => { const src = shownFile(); return src && modelTerrains && modelTerrains.length ? { key: src.key, read: async () => (await D.require('data/ifc-step').terrains(await src.bytes())).terrains } : null; },
          saveTable: async (table) => {
            try {
              const made = await datasets.create(Object.assign({ source: { kind: 'derived', beside: true, masses: { datasetId: ds.id } } }, table)); const text = t('model.edit.sweep.masses.saved', { name: made.name });
              shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok', action: { label: t('align.open'), onClick: () => { D.require('data/open-in').open(ctx, made.id); } } });
            } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          },
          // The mass diagram (P-1944) as a dataset and a line chart over it, with the line of balance.
          saveChart: async (c) => {
            try {
              const made = await D.require('ui/bearbeta/mass-haul-view').keep(c, ds.id);
              const text = t('viz.saved.toast', { name: c.name }); shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok', action: { label: t('map.open.visualisera'), onClick: () => { store.set({ selectedId: made.dataset.id, openChartId: made.chart.id }); shell.activate('visualisera'); } } });
            } catch (err) { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); }
          },
          nameOf: async (id) => { const [r] = await namesOf([Number(id)]); return (r && r.namn) || ''; }, typeOf: (id) => (Number.isFinite(Number(id)) ? classOf(Number(id)) : ''), shapeOf: shapeRead, partsOf: countParts, partsAtHand: () => partsAtHand(), openingOf: async (id) => { const f = await shapeRead(id); return (f && f.opening) || null; },
          // With its type and its material, for Rundat (ui/bearbeta/corner-round).
          parameters: async (id) => { const x = await D.ensure(['ai'], () => D.require('data/ifc-ops')).then((ops) => ops.editInfoOf(ds.id, id)); return Object.assign({ typeId: x.typed ? x.typed.id : null, material: x.material }, x.parameters); },
          chosen: chosenOne, several: chosenMany, middle: middleOf, contents: askContents, holes: askHoles, history: (/** @type {any[]} */ ids) => D.require('ui/bearbeta/log-section').askKeep(ds, ids.filter((x) => Number.isInteger(Number(x)) && !fed.isLinked(Number(x)))), approving: () => !!(ai && ai.state && ai.state.approving),
          // Inside a whole (P-945), what is drawn becomes its parts; and Sammansättning's further choices.
          within: () => { const at = wholeMode ? wholeMode.inside() : null; return at === null ? null : stepName(at); }, wholeOf: (id) => wholes().wholeOf(id),
          isAssembly, assemblyOf: (id) => { const w = wholes().wholeOf(id); return w !== null && w !== (wholeMode ? wholeMode.inside() : null) && isAssembly(w) ? w : null; },
          readWholes: () => { if (!structuresRead() && mayHaveWholes()) quietly(wholes().ready().then(() => { if (modelTools) modelTools.render(); })); },
          wholes: (ids, done) => { if (!structuresRead() && mayHaveWholes()) quietly(wholes().ready().then(() => { if (modelTools) modelTools.render(); })); return wholes().items(ids, { done }).filter((x) => !['enter', 'whole', 'parts', 'dissolve'].includes(x.id)); } });
        if (s.plan) modelTools.setStorey(s.plan);
        readDrawnAs();
        if (modelBuildings === null) loadModelSite();
        return modelTools;
      }
      /**
       * The tools given to `then` (the command palette, G9, a handle grabbed), once the AI's group, which holds the change set, has
       * come. @param {(tools: any) => void} then @param {string} [command] the tool asked for by name, which leads to Rita from Bearbeta's view
       */
      function withTools(then, command = '') {
        // Bearbeta's view has Mät alone: another tool, and a step, are Rita's.
        if (looking() && command !== 'model-tool:measure') { if (command) toRita({ command }); else sayRita(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || isDxf()) return;
          const tools = ensureTools();
          if (tools) { if (!s.planRead) readPlanForSnapping(); then(tools); }
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /**
       * The modelling tools in the command palette (Ctrl+K, G9): one command per tool, grouped as in the strip, which opens the tools
       * when they are closed and chooses the tool; what cannot be used now has `off`, the reason (P-915).
       * @returns {Array<{id: string, label: string, hint: string, group: string, icon: string, keywords: string[], lead?: string, waits?: boolean, run: () => void}>}
       */
      function commands() {
        if (!ds || !slots) return [];
        if (isDxf()) return paletteTools(t('palette.off.ifc'));
        const tools = paletteTools('').map((c) => {
          if (c.id === NEW_STOREY) return Object.assign(c, { run: () => withTools((made) => made.newStorey(), c.id) });
          const name = c.id.slice('model-tool:'.length); const item = modelTools ? modelTools.menuItem(name) : null;
          return Object.assign(c, name === 'measure' && looking() ? { group: modeOf('look') } : {}, { off: item && item.disabled && !looking() ? item.hint : '', run: () => withTools((made) => { if (made.state.tool !== name || made.awaitsPlan(name)) made.take(name); }, c.id) });
        });
        // The head's groups (G8) as commands too, "Visa: Snitt", so that each is found by its name (G9).
        const menuMod = D.require('ui/menu');
        // A group just made answers no press until its page is in place: `waits`, and who runs the command waits for it (P-3271).
        const unplaced = (/** @type {any} */ g) => g.buttons.some((/** @type {any} */ b) => b.tagName === 'DM-BUTTON' && !b.btn);
        const grouped = head.groups.flatMap((g) => menuMod.itemsOf(g.buttons).filter((it) => !it.separator).map((it, i) => ({
          id: `model-head:${g.id}:${it.id || i}`, label: t('model.head.palette', { group: g.label, action: it.label }), lead: t('model.head.palette', { group: g.label, action: '' }), hint: it.tip || '', off: it.disabled ? it.off || t(plan ? 'palette.off.3d' : 'palette.off.loading') : '',
          group: modeOf(looking() ? 'look' : 'draw'), icon: it.icon || 'box', keywords: [g.label], waits: unplaced(g), run: () => { if (it.onSelect) it.onSelect(); },
        }))).concat(looking() ? head.groups.flatMap((g) => menuMod.itemsOf(g.away).map((it) => { const id = `model-head:${g.id}:${it.id}`; return { id, label: t('model.head.palette', { group: g.label, action: it.label }), lead: t('model.head.palette', { group: g.label, action: '' }), hint: t('rita.open.tip'), off: '', group: modeOf('draw'), icon: it.icon || 'box', keywords: [g.label], run: () => toRita({ command: id }) }; })) : []);
        // Välj lika for the element chosen (B-143: Söka's "select all instances" among the actions): the same class, type, material or storey.
        const similar = facts().geometry !== 'server' ? [['class', 'model.similar.class'], ['type', 'model.similar.type'], ['material', 'model.similar.material'], ['container', 'model.similar.container']].map(([by, key]) => ({
          id: 'model-similar:' + by, label: t('model.head.palette', { group: t('model.similar'), action: t(key) }), lead: t('model.head.palette', { group: t('model.similar'), action: '' }), hint: t('model.similar.tip'), off: s.selected ? '' : t('palette.off.element'),
          group: modeOf(looking() ? 'look' : 'draw'), icon: 'copy', keywords: [t('model.similar')], run: () => { selectSimilar(/** @type {any} */ (by)).catch((err) => D.require('ui/overlays').failed(shell, err)); },
        })) : [];
        const object = options.draw && facts().geometry !== 'server' ? [{ id: 'model-object', label: t('model.head.palette', { group: t('object.tab'), action: t('object.open') }), lead: t('model.head.palette', { group: t('object.tab'), action: '' }), hint: t('object.open.tip'), off: s.selected ? '' : t('palette.off.element'), group: modeOf(looking() ? 'look' : 'draw'), icon: 'shapes', keywords: [t('object.tab'), t('object.parts')], run: () => openObject(Number(s.selected)) }] : [];
        return tools.concat(object, grouped, similar);
      }
      /** The line that says what to do next at the bottom of the view's pane (F585 d). */
      function mountTools() {
        const pane = slots ? slots.center.querySelector('[data-model-pane]') : null;
        if (modelTools && pane && !isDxf() && modelTools.prompt.parentElement !== pane) { modelTools.mount(/** @type {HTMLElement} */ (pane)); for (const el of [modelTools.prompt, modelTools.near]) D.require('ui/overlays').toast.above(el); modelTools.attach(); }
        if (pane && !isDxf()) { if (options.draw && facts().geometry !== 'server') objects().attach(); wholes().attach(); }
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
       * The elements' triangles in a box, for Hitta väg (P-429): nine numbers each, placed by `place`, and each one's kind
       * (analysis/route kindOf), of the model and its linked models as they are drawn. In turns, so that the page answers.
       * @param {number[]} min @param {number[]} max in the project's coordinates @param {(p: number[]) => number[]} place
       * @returns {Promise<{tri: Float64Array, kinds: Uint8Array}|{many: true}|null>} null when the model has no shapes
       */
      async function obstaclesIn(min, max, place) {
        const draw = D.require('viz/model-draw'); const { kindOf } = D.require('analysis/route');
        if (!ds || isDxf() || facts().geometry === 'server') return null;
        const meshes = handle && handle.meshes && host && !host.hasAttribute('data-model-apart') && !(await partLeft()) ? handle.meshes : await draw.meshesOf(ds.id);
        if (!meshes || !meshes.stats.size) return null;
        const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => draw.fromIfc(meshes.coordination, [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]));
        const lo = [0, 1, 2].map((k) => Math.min(...c.map((p) => p[k]))); const hi = [0, 1, 2].map((k) => Math.max(...c.map((p) => p[k])));
        const ids = Array.from(meshes.stats.entries()).filter(([, b]) => [0, 1, 2].every((k) => b.min[k] <= hi[k] && b.max[k] >= lo[k])).map(([id]) => Number(id));
        const kinds = new Map((ids.length ? await namesOf(ids) : []).map((r) => [Number(r.id), kindOf(String(r.typ || ''))]));
        const tri = []; const of = []; const bodies = []; let t0 = performance.now();
        for (const id of ids) {
          const kind = kinds.has(id) ? kinds.get(id) : 0;
          if (kind === null) continue;
          const list = meshes.byElement.get(id) || [];
          for (let k = 0; k < list.length; k += 3) {
            const b = meshes.batches[list[k]];
            if (!b || b.points) continue;
            for (let i = list[k + 1]; i < list[k + 1] + list[k + 2]; i += 3) {
              if (performance.now() - t0 > 12) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
              const P = b.positions; const v = [b.index[i] * 3, b.index[i + 1] * 3, b.index[i + 2] * 3];
              // A wall or a slab is given whole, so that its inside is known.
              if (!kind && [0, 1, 2].some((n) => Math.min(P[v[0] + n], P[v[1] + n], P[v[2] + n]) > hi[n] || Math.max(P[v[0] + n], P[v[1] + n], P[v[2] + n]) < lo[n])) continue;
              for (const j of v) { const p = place(draw.toIfc(meshes.coordination, [P[j], P[j + 1], P[j + 2]])); tri.push(p[0], p[1], p[2]); }
              of.push(kind); bodies.push(kind ? id : -1);
            }
          }
          if (of.length > 400000) return { many: true };
        }
        return { tri: Float64Array.from(tri), kinds: Uint8Array.from(of), bodies: Int32Array.from(bodies) };
      }
      /** An element's triangles in the project's coordinates, nine numbers each, for Byggdelar ur volym (P-128); null without any. @param {number} id */
      async function volumeOf(id) {
        const draw = D.require('viz/model-draw');
        const meshes = ds ? await draw.meshesOf(ds.id) : null;
        const list = meshes ? meshes.byElement.get(Number(id)) : null;
        if (!list) return null;
        const out = [];
        for (let k = 0; k < list.length; k += 3) {
          const b = meshes.batches[list[k]];
          if (!b || b.points) continue;
          for (let i = list[k + 1]; i < list[k + 1] + list[k + 2]; i++) { const j = b.index[i] * 3; out.push(...draw.toIfc(meshes.coordination, [b.positions[j], b.positions[j + 1], b.positions[j + 2]])); }
        }
        return out.length ? out : null;
      }
      /**
       * The buildings' box in the project's coordinates for Terräng (K5): the 3D view's, else the outlines and axes of the storeys'
       * plans carried into the world by their planes; null when neither is read. @returns {{min: number[], max: number[]}|null}
       */
      function siteExtent() {
        // The ground is no building: a terrain fetched again goes about the same buildings.
        const land = new Set(modelTerrains.map((x) => x.id));
        const built = land.size && handle && handle.meshes ? Array.from(handle.meshes.byElement.keys()).filter((id) => !land.has(id)) : [];
        const b = handle && handle.boundsIfc ? handle.boundsIfc(built.length ? built : null) : null;
        if (b && b.min && b.max && b.min.every(Number.isFinite) && b.max.every(Number.isFinite)) return b;
        const mt = D.require('ui/bearbeta/model-tools');
        const lo = [Infinity, Infinity]; const hi = [-Infinity, -Infinity];
        for (const st of plansRead()) {
          const f = mt.frameOf(st);
          const pts = (st.outlines || []).flatMap((o) => (o.rings || []).flat()).concat((st.axes || []).flatMap((a) => a.pts || []));
          for (const q of pts) { const p = mt.fromStorey(f, q); lo[0] = Math.min(lo[0], p[0]); lo[1] = Math.min(lo[1], p[1]); hi[0] = Math.max(hi[0], p[0]); hi[1] = Math.max(hi[1], p[1]); }
        }
        return Number.isFinite(lo[0]) ? { min: lo, max: hi } : null;
      }
      /** A door or a window and the storey it stands on, as the plans read for 3D have it: it has neither a line nor an outline there (P-1910). @param {number} id @returns {{type: string, storey: any}|null} */
      const fillAt = (id) => { for (const st of (s.planRead && s.planRead.storeys) || []) { const x = (st.fills || []).find((/** @type {any} */ f) => Number(f.id) === id); if (x) return { type: String(x.type || ''), storey: st }; } return null; };
      /**
       * The one element chosen, for the tools' own buttons in the strip (F604 a): its IFC class, its storey's key, its axis and outline
       * in the storey's plane and whether it is a part of a whole, from the plan shown or, in 3D, the storeys' plans read; the class
       * the inspector read when no plan holds it. Null with none or several chosen.
       * @returns {{id: number, type: string, name?: string, storey: string|null, axis: number[][]|null, outline: number[][]|null, whole: boolean}|null}
       */
      function chosenOne() {
        if (!ds || isDxf() || s.selected === null || s.selected === undefined || s.picked.length > 1 || recordOnly()) return null;
        const id = Number(s.selected);
        // A dimension put in the model (P-477): it has a name, can be moved, copied and removed, and is no element of the plan.
        for (const st of plansRead()) { const d = (st.dimensions || []).find((x) => x.id === id); if (d) { return { id, type: 'IfcAnnotation', name: d.name || '', points: Array.isArray(d.world) && d.world.length > 1 ? d.world : null, storey: keyOfPlan(st), axis: null, outline: null, whole: false }; } }
        // A line of the plot has a name and can be removed; Fastighetsgräns draws it anew.
        const line = plotLines().find((x) => x.id === id); if (line) return { id, type: 'IfcAnnotation', name: line.name, plot: true, line: SAID.includes(line.kind), points: line.kind === 'points', storey: null, axis: null, outline: null, whole: false };
        if (flat()) {
          // One that stands on another storey (P-971) is moved, copied and deleted from here; its form and its ends are changed where it stands.
          const home = homeInPlan(id); if (home) return { id, type: plan.typeOf(id) || s.selectedType || '', storey: keyOfPlan(home), axis: null, fixed: true, outline: null, whole: plan.wholeOf(id) !== null };
          const axis = plan.axisOf(id);
          return { id, type: plan.typeOf(id) || s.selectedType || '', storey: s.plan || null, axis: axis ? axis.map((q) => q.slice(0, 2)) : null, fixed: !!(plan.fixedOf && plan.fixedOf(id)), outline: plan.outlineOf(id), whole: plan.wholeOf(id) !== null };
        }
        const at = D.has('viz/model-handles') ? D.require('viz/model-handles').elementIn(s.planRead, id) : null;
        const fill = at ? null : fillAt(id);
        return { id, type: (at && at.type) || (fill && fill.type) || s.selectedType || '', storey: at || fill ? keyOfPlan((at || fill).storey) : null, axis: at ? at.axis : null, fixed: !!(at && at.fixed), outline: at ? at.outline : null, whole: !!(at && at.whole), form: !!handle && shapeOf() !== null, formOn: !!shaping && shaping.isOn() };
      }
      /**
       * The class and the storey of the marked from the model's table, for 3D where no plan is read (P-1008), as for rooms marked before
       * any tool is used: read once for what is marked, and the strip drawn anew when it has come. Not for a linked file's elements.
       * @returns {Map<number, {type: string, storey: string|null}>}
       */
      function rowsOfMany() {
        const ids = s.picked.slice(0, 500).map(Number); const key = ds.id + ':' + ids.join(',');
        if (manyRows.key !== key) {
          manyRows = { key, rows: new Map() }; const id = ds.id;
          if (ids.every((x) => Number.isFinite(x) && !fed.isLinked(x))) quietly((async () => {
            const got = await model.rowsOf(id, `select id, typ, vaning from data where id in (${ids.join(',')})`);
            if (manyRows.key !== key || !ds || ds.id !== id) return;
            const keys = storeyKeys();
            for (const r of got) { const at = keys.filter((x) => x.name === String(r.vaning || '')); manyRows.rows.set(Number(r.id), { type: String(r.typ || ''), storey: at.length === 1 ? at[0].key : null }); }
            if (modelTools && got.length) modelTools.render();
          })());
        }
        return manyRows.rows;
      }
      let manyRows = { key: '', rows: /** @type {Map<number, {type: string, storey: string|null}>} */ (new Map()) };
      /** The storey that an element drawn in this plan stands on, when it is another (P-971), as the plan reads it; else null. @param {number} id */
      const homeInPlan = (id) => { const at = plan && plan.homeOf ? plan.homeOf(id) : null; return at ? plansRead().find((x) => x.id === at.id) || at : null; };
      /** Several marked, for the tools' own buttons (P-943): their ids, their IFC classes ('' where none is read) and the storey they share, or null. */
      function chosenMany() {
        if (!ds || isDxf() || s.picked.length < 2 || recordOnly()) return null;
        const types = new Set(); const homes = new Set();
        for (const id of s.picked.slice(0, 500)) {
          const at = flat() || !D.has('viz/model-handles') ? null : D.require('viz/model-handles').elementIn(s.planRead, Number(id));
          const fill = at || flat() ? null : fillAt(Number(id)); const row = at || fill || flat() ? null : rowsOfMany().get(Number(id));
          types.add((flat() ? plan.typeOf(id) : at || fill ? (at || fill).type : row && row.type) || ''); homes.add(flat() ? (homeInPlan(Number(id)) ? keyOfPlan(homeInPlan(Number(id))) : s.plan) : at || fill ? keyOfPlan((at || fill).storey) : row ? row.storey : null);
        }
        return { ids: s.picked.slice(), types: [...types], storey: homes.size === 1 ? [...homes][0] : null };
      }
      /**
       * Ta bort's question of what the object holds (ui/bearbeta/delete-contents), read from the model's structures; null at once for
       * a class that holds nothing, {} when nothing would lose its container. @param {number} id @param {any[]} [along] all that is deleted now
       * @returns {Promise<{contents?: string, container?: string, ids?: number[]}|null>|null}
       */
      function askContents(id, along = [id]) {
        const ask = D.require('ui/bearbeta/delete-contents');
        const at = flat() || !D.has('viz/model-handles') ? null : D.require('viz/model-handles').elementIn(s.planRead, id);
        const known = flat() ? plan.typeOf(id) : (at && at.type) || (Number(s.selected) === Number(id) ? s.selectedType : '');
        if (known && !ask.holds(known) && !ask.isFlight(known)) return null;
        return (async () => {
          const r = s.structureRead;
          const read = r && !r.loading && !r.error && !structureStale() ? r : await loadStructures();
          const slot = fed.split(id).slot;
          const panel = slot ? (D.has('ui/bearbeta/ai-panel') ? fileSession(slot) : null) : ai;
          const ops = (s.preview && !s.preview.ai) || !panel || !panel.state ? [] : panel.state.changeset.ops;
          const steps = slot ? ops.map((op) => (op.ids ? Object.assign({}, op, { ids: op.ids.map((x) => (typeof x === 'number' ? fed.idOf(slot, x) : x)) }) : op)) : ops;
          const whole = ask.emptied(read, Number(id), along, steps); if (whole) return ask.askWhole(whole);
          const held = ask.contentsOf(read, Number(id), steps);
          return held ? ask.ask(held) : {};
        })();
      }
      /** What class an element drawn has, or '' where it is not known. @param {number} id */
      function classOf(id) {
        const at = flat() || !D.has('viz/model-handles') ? null : D.require('viz/model-handles').elementIn(s.planRead, id);
        return (flat() ? plan.typeOf(id) : (at && at.type) || (Number(s.selected) === Number(id) ? s.selectedType : '') || (rowsOfMany().get(Number(id)) || {}).type) || '';
      }
      /** Whether an element is an IfcElementAssembly; one that a step makes is taken at its word, as the core tells it. @param {any} id */
      function isAssembly(id) {
        if (typeof id === 'string') return true;
        const ix = structuresRead() ? wholes().index() : null; const node = ix && ix.nodes[id];
        return /^IfcElementAssembly$/i.test((node && node.c) || classOf(id));
      }
      /**
       * Ta bort's question of the holes that doors and windows leave (P-1624); null at once when none of them stands in one.
       * @param {any[]} ids @returns {Promise<number[]|null>|null} the holes that go along; null in the promise when nothing is to be deleted
       */
      function askHoles(ids) {
        const ask = D.require('ui/bearbeta/delete-contents'); const slot = ids.length ? fed.split(ids[0]).slot : 0;
        const some = ids.filter((id) => Number.isInteger(Number(id)) && fed.split(Number(id)).slot === slot && (!classOf(Number(id)) || ask.fills(classOf(Number(id))))).map(Number); if (!some.length) return null;
        return (async () => {
          const file = slot ? (fedFiles.find((f) => f.slot === slot) || {}).id : ds.id; const { argsOf } = D.require('analysis/schedule');
          const rels = (await model.rowsOf(file, "select attribut from _entities where upper(typ) = 'IFCRELFILLSELEMENT'")).map((r) => { const a = argsOf(String(r.attribut || '')); return /** @type {[number, number]} */ ([a[4], a[5]].map((x) => (x && x.r !== undefined ? Number(x.r) : 0))); });
          const own = (x) => fed.split(x).id; const panel = slot ? (D.has('ui/bearbeta/ai-panel') ? fileSession(slot) : null) : ai;
          const gone = (panel && panel.state ? panel.state.changeset.ops : []).filter((op) => op.tool === 'delete_elements').flatMap((op) => op.ids || []).filter(Number.isInteger);
          // A piece of wall in the hole goes with its door or window, so it does not keep the hole (P-2546).
          const holes = ask.holesOf(rels.filter(([, x]) => !/^IfcWall/i.test(classOf(slot ? fed.idOf(slot, x) : x))), some.map(own), gone).map((x) => (slot ? fed.idOf(slot, x) : x));
          return holes.length ? ask.askHoles(holes) : [];
        })();
      }
      /**
       * A double click or Enter on what is chosen in plan and has corners of its own, a slab, a roof, a footing … (F604 a, P-71, P-1381): Redigera form, where the tools take it; false for an element
       * whose shape they do not edit, so that the map keeps the key and the double click. A whole, or a part of one, is gone into instead
       * (P-945). @param {number} id @param {number} [hit] the element double-clicked, when the one chosen is its whole
       */
      function editInPlan(id, hit) {
        if (s.object.open && objects().enterFrom(hit === undefined ? id : hit)) return true;
        // Clicked through one of its parts, a whole is gone into; a slab or a roof clicked itself has its form edited.
        const enter = () => { if (!plan) return false; const at = hit === undefined ? id : hit; const went = plan.wholeOf(at) !== null || wholes().isWhole(at) ? wholes().enterSoon(at) : false; if (went && went !== true) quietly(went); return !!went; };
        if (hit !== undefined && hit !== id) return enter();
        // What stands on another storey is changed there (P-971).
        const home = homeInPlan(id); if (home) { ui.toast.show(t('model.plan.further.there', { name: home.name }), { kind: 'info' }); void showPlan(keyOfPlan(home)); return true; }
        const kit = D.require('ui/bearbeta/model-tools'); const type = plan ? plan.typeOf(id) || (chosenOne() || { type: '' }).type : '';
        if (plan && kit.isRoof(type)) { withTools((tools) => { if (plan) tools.editShape(id, { type }); }); return true; }
        // What else stands on an outline of its own (P-1381); one that is a whole or a part of one is gone into.
        if (plan && plan.wholeOf(id) === null && !wholes().isWhole(id) && kit.cornered({ type, outline: plan.outlineOf(id) })) { withTools((tools) => { if (plan) tools.editShape(id, { type }); }); return true; }
        if (!plan || !kit.shapeable({ type: plan.typeOf(id), outline: plan.outlineOf(id), whole: plan.wholeOf(id) !== null })) return enter();
        withTools((tools) => { if (plan) tools.editShape(id); });
        return true;
      }
      /**
       * A handle grabbed in 3D (G7, viz/model-handles): the tools open on the wall's storey with Ändpunkter on that end, as in plan.
       * @param {number} id @param {string} end @param {{storey: any, axis: number[][]}} at
       */
      function grab3d(id, end, at) {
        withTools((tools) => { tools.setStorey(keyOfPlan(at.storey)); tools.grab(id, at.axis, end); });
      }
      /** What tells of something in the model and is no part: a line in space, points and areas. */
      const SAID = ['line', 'points', 'area'];
      /** The names in 3D that surveyed points get; the rest say theirs when they are chosen. */
      const POINT_NAMES = 300;
      /** The plot's lines, and the lines in space (create_line), points and areas (create_annotation), as the plans read hold them. @returns {any[]} */
      const plotLines = () => ((s.planRead && s.planRead.plot) || []).filter((/** @type {any} */ x) => x.kind !== 'building' && x.kind !== 'sign');
      /** The plot's lines in a storey's plane. @param {any} read @param {any} st */
      function plotIn(read, st) {
        const mt = D.require('ui/bearbeta/model-tools'); const f = mt.frameOf(st);
        return ((read && read.plot) || []).filter((/** @type {any} */ x) => !x.storey || x.storey === st.id).map((/** @type {any} */ x) => ({ id: x.id, name: x.name, kind: x.kind, pts: x.world.map((/** @type {number[]} */ p) => mt.toStorey(f, p).slice(0, 2)) }));
      }
      /** The file's alignments, the boundaries of what is chosen and its analysis model in the storey's plane, as they show in 3D (G254, G268, G316). */
      function drawPlanRoutes() {
        if (!plan || !plan.setRoutes) return;
        const mt = D.require('ui/bearbeta/model-tools'); const f = plan.frame;
        plan.setRoutes((details ? details.lines() : []).concat(analysing ? analysing.lines() : []).map((/** @type {any} */ l) => ({ chosen: l.solid === 'accent', pts: l.pts.map((/** @type {number[]} */ p) => mt.toStorey(f, p).slice(0, 2)) }))
          // What stands upright is a point from above: its nodes show it.
          .filter((/** @type {any} */ r) => r.pts.some((/** @type {number[]} */ p) => Math.hypot(p[0] - r.pts[0][0], p[1] - r.pts[0][1]) > 1e-6)));
      }
      /**
       * The model's grids in the 3D view (Rutnät, PLAN 27 d), from the storeys' plans once they are read (Modellera opened, a storey
       * shown in plan): each axis once, in the model's own coordinates, at the storey worked on (gridStorey) when that one has it, else
       * at the lowest that has it; never at one the building stands clear of (data/ifc-step's away), where it would lie by itself.
       */
      function drawGrids3d() {
        drawPlanRoutes();
        if (!handle || !handle.setGrids) return;
        const mt = D.require('ui/bearbeta/model-tools');
        const at = gridStorey(); gridsAt = at;
        /** @type {Map<string, {st: any, g: any, rank: number}>} */ const best = new Map();
        for (const st of s.gridOff ? [] : plansRead()) {
          const rank = keyOfPlan(st) === at ? 2 : 1;
          for (const g of st.grids || []) { const k = `${g.id}|${g.tag}`; const r = g.away ? 0 : rank; const had = best.get(k); if (!had || r > had.rank) best.set(k, { st, g, rank: r }); }
        }
        const out = Array.from(best.values(), ({ st, g }) => { const f = mt.frameOf(st); return { tag: g.tag, pts: g.pts.map((q) => mt.fromStorey(f, q)) }; });
        for (const x of plotLines()) if (!SAID.includes(x.kind)) out.push({ solid: 'muted', pts: x.world });
        if (details) out.push(...details.lines());
        if (analysing) out.push(...analysing.lines());
        handle.setGrids(out);
        drawDimensions3d();
      }
      /** The key of the storey the grids were drawn at last. */
      let gridsAt = '';
      /** The storey worked on, for the grids in 3D: the one in plan, the filter's, or the one the tools model on (the filter's last while a tool is in hand). */
      function gridStorey() {
        const tools = modelTools ? modelTools.home() : ''; const only = s.filter.vaning ? planStorey(s.planRead, s.filter.vaning) : null; const kept = only ? keyOfPlan(only) : '';
        return s.plan || (modelTools && modelTools.state.tool ? tools || kept : kept || tools);
      }
      /** The grids in 3D follow to the storey worked on. */
      function levelGrids() { if (s.planRead && gridStorey() !== gridsAt) drawGrids3d(); }
      /** Rutnät in Visning och filter: the grids drawn or not, in 3D and in plan; those hidden are not snapped to either. @param {boolean} on */
      function showGrid(on) {
        if (!!on === !s.gridOff) return;
        s.gridOff = !on;
        const el = /** @type {any} */ (filterEl && filterEl.querySelector('[data-model-grid-switch]')); if (el) el.checked = !!on;
        if (modelTools) modelTools.replanned();
        if (plan && plan.showGrid) plan.showGrid(!!on);
        drawGrids3d();
      }
      /**
       * Where the file has a grid (its card): its storey with the height, and that the view shows it at the building's storeys when the
       * building stands clear of that one; '' when it stands on the whole building. @param {number} id @returns {string}
       */
      function gridHomeText(id) {
        const on = plansRead().filter((st) => (st.grids || []).some((g) => g.id === id)); const m = (v) => (v === null || v === undefined ? '' : i18n.formatNumber(v));
        const lifted = on.find((st) => st.grids.some((g) => g.id === id && g.home));
        if (lifted) { const at = lifted.grids.find((g) => g.id === id).home; return t('record.grid.home.away', { name: at.name || '#' + at.id, z: m(at.elevation) }); }
        return on.length === 1 ? t('record.grid.home', { name: on[0].name || '#' + on[0].id, z: m(on[0].elevation) }) : '';
      }
      /** The model's dimensions (F623 a) in 3D, each once, with each stretch's length at its middle, and its lines in space (create_line). */
      function drawDimensions3d() {
        if (!handle || !handle.setDimensions) return;
        const seen = new Set(); const out = [];
        const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        for (const st of plansRead()) {
          for (const d of st.dimensions || []) {
            if (!Array.isArray(d.world) || d.world.length < 2 || seen.has(d.id)) continue;
            seen.add(d.id);
            const labels = [];
            for (let i = 1; i < d.world.length; i++) {
              const a = d.world[i - 1]; const b = d.world[i];
              if (len(a, b) > 1e-6) labels.push({ at: [0, 1, 2].map((k) => (a[k] + b[k]) / 2), text: t('model.edit.measure.dim', { value: i18n.formatNumber(Math.round(len(a, b) * 1000) / 1000) }) });
            }
            out.push({ id: d.id, pts: d.world, labels });
          }
        }
        // A line in space is drawn and chosen as a dimension is, with its name at its middle.
        let named = 0;
        for (const x of plotLines()) {
          if (!SAID.includes(x.kind)) continue;
          // Surveyed points, each a dot, with their name at the first of them.
          if (x.kind === 'points') { out.push({ id: x.id, dots: true, pts: x.world, labels: x.name && named++ < POINT_NAMES ? [{ at: x.world[0], text: x.name, over: true }] : [] }); continue; }
          const p = x.world; const m = Math.floor(p.length / 2); out.push({ id: x.id, pts: p, labels: x.name ? [{ at: p.length % 2 ? p[m] : [0, 1, 2].map((k) => (p[m - 1][k] + p[m][k]) / 2), text: x.name }] : [] });
        }
        // The code of each road sign at its board, which has no picture (P-2189).
        handle.setDimensions(out, ((s.planRead && s.planRead.plot) || []).filter((/** @type {any} */ x) => x.kind === 'sign').map((/** @type {any} */ x) => ({ id: x.id, at: x.world[0], text: x.name })));
      }
      /** The version of the model whose own file `s.planRead` was read from, '' for a candidate's: another storey of it is not read again (P-893). */
      let planFrom = '';
      const versionNow = async () => ds.id + '|' + await datasets.version(ds.id);
      /**
       * The storeys' plans read for snapping in 3D (B-139), once, when the tools open in 3D and no storey has been shown in plan; the
       * tools read the storey's segments the first time they snap.
       */
      function readPlanForSnapping() {
        if (s.planRead || !ds || !slots || isDxf()) return Promise.resolve();
        const id = ds.id;
        return quietly((async () => {
          const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null; const at = candidate ? '' : await versionNow();
          const bytes = candidate || ((await model.original(id)) || {}).bytes;
          if (!bytes || !slots || !ds || ds.id !== id || s.planRead) return;
          const read = await ifcStep.plan(bytes);
          if (!slots || !ds || ds.id !== id || s.planRead) return;
          s.planRead = read; planFrom = at;
          if (modelTools) { modelTools.replanned(); modelTools.render(); }
          drawGrids3d();
          // The handles of a wall chosen before the plan was read show at once.
          if (handle) handle.redraw();
        })());
      }
      /** The editor's form stands far down in the inspector: its head comes to the top of it when it opens, and again when it has its fields (G406). The inspector is read before it is drawn, so its next drawings bring it there too, until the person does something. */
      function showEditor() {
        const form = editor && editor.el; if (!form) return;
        if (!editorAsked) for (const type of DOES) document.addEventListener(type, letEditorBe, true);
        editorAsked = form; requestAnimationFrame(editorToTop);
      }
      /** The editor's form that was asked for and is to be in sight. @type {HTMLElement|null} */ let editorAsked = null; const DOES = ['pointerdown', 'wheel', 'keydown'];
      /** The section whose steps were just laid in Ändringar, which stands over what they were asked for in: it comes into sight, or nothing seems to have happened (P-2385). */ let stepsAsked = '';
      function showSteps(section) { shell.showInspector(); editorAsked = null; stepsAsked = section; for (const type of DOES) document.addEventListener(type, letEditorBe, true); }
      function letEditorBe() { editorAsked = null; stepsAsked = ''; for (const type of DOES) document.removeEventListener(type, letEditorBe, true); }
      function editorToTop() {
        if (stepsAsked && slots) { const at = slots.right.querySelector(`[data-model-inspector-section="${stepsAsked}"]`); if (at) at.scrollIntoView({ block: 'start' }); return; }
        if (!editorAsked) return; if (!editor || editor.el !== editorAsked) letEditorBe(); else if (editorAsked.isConnected) editorAsked.scrollIntoView({ block: 'start' });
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
            add: (name, args) => session('change').add(name, args), ops: () => (ai ? ai.state.changeset.ops : []), view: () => handle, types: () => typesNow(),
            plan: async (id) => { await readPlanForSnapping(); return ((s.planRead && s.planRead.storeys) || []).find((st) => st.outlines.some((x) => Number(x.id) === Number(id))) || null; },
            // The stair of a flight and the roof of its slab, which have the measures (G482).
            whole: async () => {
              const ix = structuresRead() || mayHaveWholes() ? await wholes().ready() : null; const up = ix ? wholes().wholeOf(Number(e.id)) : null; const n = up === null ? null : ix.nodes[up];
              return n ? { cls: String(n.c || ''), open: async () => { await wholes().run('whole', [Number(e.id)]); if (s.selected === Number(up)) openEditor({ id: up, typ: n.c, namn: n.n || null, guid: n.g || null }); } } : null;
            },
            onDone: (n) => { closeEditor(); if (n) showSteps('changes'); renderInspector(); }, onReady: () => showEditor() });
          renderInspector();
          showEditor();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /**
       * Ändra for a linked file's element (federation step 2): the editor over that file's own model, its steps in that file's change
       * set. @param {any} e the element's row, with its federated id @param {{slot: number, id: string}} file
       */
      function openLinkedEditor(e, file) {
        D.ensure(['ai'], () => {
          if (!slots || !ds || s.selected !== Number(e.id)) return;
          closeEditor();
          const local = fed.split(e.id).id;
          editor = D.require('ui/bearbeta/element-edit').create({ datasetId: file.id, element: { id: local, typ: e.typ, namn: e.namn || null, guid: e.guid || null },
            add: (name, args) => { const panel = fileSession(file.slot); if (!panel) return { error: t('model.federation.readonly') }; const done = panel.add(name, args); renderInspector(); return done; },
            ops: () => { const panel = fileSession(file.slot); return panel ? panel.state.changeset.ops : []; },
            view: () => { const f = fedFiles.find((x) => x.slot === file.slot); return f ? D.require('ui/bearbeta/linked-view').of(handle, f.slot, f.placed.matrix) : null; },
            locked: () => (fedFiles.some((x) => x.slot === file.slot && x.id === file.id) ? '' : t('model.federation.readonly')),
            onDone: (n) => { closeEditor(); if (n) showSteps('changes-' + file.slot); renderInspector(); }, onReady: () => showEditor() });
          // The editor is the chosen element's: known by its federated id.
          editor.id = Number(e.id);
          renderInspector();
          showEditor();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Ändra de markerade: the marked elements' classes read, the editor under the list; its steps go to Ändringar. */
      function openBatch() {
        D.ensure(['ai'], async () => {
          if (!slots || !ds || s.picked.length < 2) return;
          closeBatch();
          const ids = s.picked.map(Number);
          // The marked of one linked file are changed in its own change set (federation step 2); of several files in each one's (P-12).
          const where = new Set(ids.map((id) => fed.split(id).slot));
          if (where.size > 1) { await openBatchOver(ids, where); return; }
          const slot = where.values().next().value || 0;
          const file = slot ? fedFiles.find((f) => f.slot === slot) : null;
          if (slot && !file) return;
          const local = ids.map((id) => fed.split(id).id);
          const rows = await model.rowsOf(file ? file.id : ds.id, `select id, typ, namn from data where id in (${local.join(',')})`);
          const names = new Map(rows.map((r) => [Number(r.id), String(r.namn || '')]));
          const boxOf = (id) => { const b = handle && handle.boundsIfc ? handle.boundsIfc([id]) : null; return b && b.min && b.max ? [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) : null; };
          batch = D.require('ui/bearbeta/elements-batch').create({ datasetId: file ? file.id : ds.id, elements: rows.map((r) => ({ id: Number(r.id), typ: String(r.typ || '') })),
            ordered: local.filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) })), centre: !slot && handle && handle.boundsIfc ? boxOf : undefined,
            ops: file ? undefined : () => (ai && ai.state ? ai.state.changeset.ops : []),
            add: (name, args) => { if (!file) return session('change').add(name, args); const panel = fileSession(slot); if (!panel) return { error: t('model.federation.readonly') }; const done = panel.add(name, args); renderInspector(); return done; },
            onDone: (n) => { closeBatch(); if (n) showSteps(slot ? 'changes-' + slot : 'changes'); renderInspector(); } });
          batch.ids = ids.slice().sort((x, y) => x - y).join(',');
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Ändra de markerade over several files: each element read in its own file, the steps split by file. @param {number[]} ids @param {Set<number>} where */
      async function openBatchOver(ids, where) {
        const dataOf = (slot) => (slot ? (fedFiles.find((f) => f.slot === slot) || {}).id : ds.id); const rows = new Map();
        for (const slot of where) {
          if (!dataOf(slot)) return;
          const own = ids.map((id) => fed.split(id)).filter((x) => x.slot === slot).map((x) => x.id);
          for (const r of await model.rowsOf(dataOf(slot), `select id, typ, namn from data where id in (${own.join(',')})`)) rows.set(fed.idOf(slot, Number(r.id)), r);
        }
        const known = ids.filter((id) => rows.has(id)); const all = ensureTogether();
        batch = D.require('ui/bearbeta/elements-batch').create({ datasetId: ds.id, elements: known.map((id) => ({ id, typ: String(rows.get(id).typ || '') })), ordered: known.map((id) => ({ id, name: String(rows.get(id).namn || '') })),
          where: (id) => { const x = fed.split(id); return { datasetId: dataOf(x.slot), id: x.id }; },
          add: (name, args) => {
            if (name === 'manage_changeset') return all.removeLast() ? {} : { error: '' };
            const parts = fed.inEach(name, args, where) || fed.partsOfStep(name, args);
            return parts ? all.add(name, parts) : { error: t('model.federation.mixed') };
          }, onDone: (n) => { closeBatch(); if (n) showSteps('changes-together'); renderInspector(); } });
        batch.ids = ids.slice().sort((x, y) => x - y).join(',');
        renderInspector();
      }
      /**
       * Faser (B3): the model's phases in the inspector, read by Python, with the marked elements (or the one chosen) to give them;
       * its steps go into Ändringar.
       */
      function togglePhases() {
        if (phasesPanel) { closePhases(); dropSession(); renderInspector(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || phasesPanel) return;
          phasesOf = `${ds.id}:${ds.updatedAt || ''}`;
          phasesPanel = D.require('ui/bearbeta/phases-panel').create({ datasetId: ds.id,
            picked: () => (recordOnly() ? [] : s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : []).map(Number),
            add: (name, args) => session('change').add(name, args),
            pending: () => (ai && ai.state ? ai.state.changeset.ops : []),
            onDone: () => renderInspector() });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Godkännanden (P-478): the model's approvals in the inspector, with the marked elements to release or take out, as steps in Ändringar. */
      function toggleFindingMarks() {
        if (findingMarks) { closeFindingMarks(); renderInspector(); return; }
        findingMarks = D.require('ui/bearbeta/finding-marks').create(ctx, ds, { log: (msg, kind) => shell.log(msg, kind), mark: (ids) => { void quietly(markMany(ids)); },
          files: () => fedFiles.filter((f) => f.slot && !s.fedHidden.has(f.slot) && !D.require('data/model-links').isMesh((store.get().datasets || []).find((d) => d.id === f.id))).map((f) => ({ slot: f.slot, id: f.id, name: f.name, matrix: f.placed.matrix })) });
        findingMarks.attach(drawnCandidate ? null : handle);
        if (s.view !== '3d' && s.view !== 'both') ui.toast.show(t('findingmarks.in3d'), { kind: 'info' });
        renderInspector();
      }
      function toggleApprovals() {
        if (approvalsPanel) { closeApprovals(); dropSession(); renderInspector(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || approvalsPanel) return;
          approvalsOf = `${ds.id}:${ds.updatedAt || ''}`;
          approvalsPanel = D.require('ui/bearbeta/approvals-panel').create({ datasetId: ds.id,
            picked: () => (recordOnly() ? [] : s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : []).map(Number).filter((x) => !fed.isLinked(x)),
            add: (name, args) => session('change').add(name, args),
            mark: (ids) => { const on = ids.slice(); s.stack = on.map((x) => ({ id: x, point: null })); s.stackFrom = 'similar'; s.picked = on; void quietly(selectElement(on.length ? on[on.length - 1] : null, 'list')); },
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
            datasets: () => ctx.store.get().datasets || [], onFetch: () => { ctx.store.set({ pendingImportSource: 'geodata' }); ctx.shell.activate('inhamta'); },
            add: (name, args) => session('change').add(name, args), ops: () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []),
            onDone: () => { closePlacing(); dropSession(); renderInspector(); } });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Placera mot en länkad modell (P-16), for the linked model in a slot. @param {number} slot */
      function toggleAligning(slot) {
        if (aligning) { closeAligning(); renderInspector(); return; }
        D.ensure(['ai', 'kontrollera'], () => {
          if (!slots || !ds || aligning) return;
          closeSiting();
          const id = ds.id;
          aligning = D.require('ui/bearbeta/place-link').create({ datasetId: id, slot, files: () => fedFiles,
            places: () => Promise.all(fedFiles.map((f) => D.require('data/model-links').placementOf(f.id))),
            heights: () => Promise.all(fedFiles.map((f) => D.require('data/model-links').siteHeightOf(f.id))),
            view: () => pointed3d(id), add: (to, args) => addGeoref(to, args, 'set_site'),
            place: () => { closeAligning(); if (!placing) togglePlacing(); }, onDone: () => { closeAligning(); renderInspector(); } });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The marked elements of this model's own file, by their STEP ids. @returns {number[]} */
      const markedOwn = () => (handle ? handle.marked() : s.picked.length ? s.picked : (s.selected ? [s.selected] : [])).map(Number).filter((id) => fed.split(id).slot === 0);
      /** Etiketter med QR-kod (P-435, P-222) for the marked elements, the rooms, the doors or the equipment. */
      async function elementLabels() {
        const own = markedOwn(); const from = { id: ds.id, name: ds.name };
        await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/element-labels').open(from, own));
      }
      /** Utsättningspunkter (P-430): the marked elements' corners or a class's, and the grid's crossings. */
      async function setOut() {
        const own = markedOwn();
        const from = { id: ds.id, name: ds.name };
        await D.ensure(['kontrollera'], () => D.require('ui/bearbeta/set-out').open(ctx, from, own));
      }
      /** Kopiera till en annan modell (P-433): the marked elements of this model, or the one the inspector shows. @param {any} e */
      function copyElements(e) {
        const own = markedOwn();
        const ids = own.includes(Number(e.id)) ? own : [Number(e.id)];
        const from = { id: ds.id, name: ds.name };
        D.ensure(['ai', 'kontrollera'], () => D.require('ui/bearbeta/model-copy').open(ctx, from, ids))
          .catch((err) => { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); D.log('model-copy', err); });
      }
      /** Ny byggnad på platsen (P-29): a new model of its own, linked to this one as its site. */
      function toggleSiting() {
        if (siting) { closeSiting(); renderInspector(); return; }
        D.ensure(['ai', 'kontrollera'], () => {
          if (!slots || !ds || siting) return;
          closeAligning();
          const id = ds.id;
          siting = D.require('ui/bearbeta/site-building').create({ site: { id, name: ds.name, folder: ds.folder || '' }, place: () => D.require('data/model-links').placementOf(id),
            view: () => pointed3d(id), onDone: () => { closeSiting(); renderInspector(); },
            open: (to, steps) => ctx.store.set({ selectedId: to, openModelAi: { datasetId: to, mode: 'change', steps } }) });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Samordningsmodell (P-273): the federation saved with its files' versions. @param {string} [set] the coordination model to open with */
      function toggleCoordinating(set) {
        if (coordinating && !set) { closeCoordinating(); renderInspector(); return; }
        D.ensure(['kontrollera'], () => {
          if (!slots || !ds) return;
          closeCoordinating();
          const id = ds.id;
          const panel = coordinating = D.require('ui/bearbeta/coordination-panel').create({ host: { id, name: ds.name, folder: ds.folder || '' }, set,
            said: (text) => { ctx.shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok' }); }, onDone: () => { closeCoordinating(); renderInspector(); },
            show: (fid, bytes) => { if (!ds || ds.id !== id || s.id !== id) return null; if (fid === id) return setPreview(bytes ? { bytes } : null); const f = fedFiles.find((x) => x.id === fid); return f ? setFilePreview(f.slot, bytes ? { bytes } : null) : null; },
            view: viewNow, seen: seenNow,
            showView: (v) => quietly(showSavedView(v)),
            linked: () => { if (ds && ds.id === id) { s.fedHidden = new Set(); quietly(redrawFederation().then(() => panel.load(panel.state.id))); } } });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The 3D view as it is saved by name: its camera and section, the files hidden and its colouring; null without one. */
      function viewNow() { const v = bcfView(); return v ? { view: v, hidden: fedFiles.filter((f) => s.fedHidden.has(f.slot)).map((f) => f.id), colorBy: s.colorBy } : null; }
      /** The files drawn, the model first, as data/view-visibility asks for them. */
      const filesSeen = () => [{ slot: 0, id: ds.id }].concat(fedFiles.filter((f) => f.slot).map((f) => ({ slot: f.slot, id: f.id })));
      /**
       * What the 3D view hides, as BCF says it (P-2550): by Dölj, Visa bara markerade, the filter, the layers and the design alternatives.
       * @param {boolean} [whole] for a program that reads BCF alone: also the files hidden, and what is see-through counts as shown
       * @returns {Promise<{visibility: any, seeThrough: boolean}|null>}
       */
      async function visibilityNow(whole = false) {
        if (!handle) return null;
        const through = Number(handle.renderer.domElement.getAttribute('data-model-ghosts')) > 0;
        const all = [...handle.meshes.byElement.keys()].map(Number).filter((id) => whole || !s.fedHidden.has(fed.split(id).slot));
        const seen = D.require('data/view-visibility'); const what = seen.exceptionsOf(all, through && whole ? all : handle.shownIds(), s.isolated || through ? 'alone' : filtersOn() ? 'filter' : '');
        return { visibility: await seen.visibilityOf(filesSeen(), what), seeThrough: through && !what.others };
      }
      /** What a saved view keeps beside viewNow: the elements hidden, and the alternative shown in each question. */
      async function seenNow() {
        const [got, alternatives] = await Promise.all([visibilityNow(), designs.shown()]);
        return Object.assign({}, got ? { visibility: got.visibility } : {}, got && got.seeThrough ? { seeThrough: true } : {}, alternatives.length ? { alternatives } : {});
      }
      /** The latest visibility asked for: one that is read after a newer one is let go. */ let seenAsked = 0;
      /** Whether an issue's view narrowed what shows, so that the next issue's lifts it. */ let issueSeen = false;
      /** Which missing elements have been told, so that a film does not say it over and over. @type {Set<string>} */ const goneTold = new Set();
      /**
       * Shows what a visibility says and nothing else: what Dölj, Visa bara markerade, the filter and the layers hid is let go.
       * @param {any} vis BCF's visibility @param {boolean} [through] the rest see-through @param {any[]} [alternatives] the design alternatives to show
       * @returns {Promise<{missing: string[], none: boolean, alternatives: string[]}|null>} what is gone; none: nothing of what it showed is left; null when a newer one was asked for
       */
      async function showSeen(vis, through = false, alternatives = []) {
        const mine = ++seenAsked; const id = ds.id; const seen = D.require('data/view-visibility');
        const got = await seen.find(filesSeen(), seen.guidsIn(vis)); const lost = alternatives.length ? await designs.choose(alternatives) : [];
        // Another program may name a whole that has no shape of its own: its parts are what is seen.
        const drawnIn = (/** @type {number} */ x) => !!handle && handle.meshes.byElement.has(x); let ids = got.ids;
        if (mine === seenAsked && ds && ds.id === id && ids.some((x) => !drawnIn(x) && !fed.isLinked(x)) && mayHaveWholes()) { const ix = await wholes().ready().catch(() => null); if (ix) ids = D.require('data/model-wholes').expand(ix, ids); }
        if (mine !== seenAsked || !ds || ds.id !== id || !handle) return null;
        ids = ids.filter(drawnIn); const alone = seen.narrows(vis) && vis.default_visibility === false;
        clearTimeout(searchTimer); filterAsked++; putAway.clear(); s.filter = Object.assign(emptyFilter(), { ghost: !!through });
        for (const empty of filterFields) empty();
        if (ghostBtn) ghostBtn.setAttribute('pressed', String(s.filter.ghost));
        levelGrids(); layers.showAll(); setIsolated(alone ? ids : null);
        // The alternatives not shown hide their own, and show them again when the person chooses another.
        if (!alone) { const own = designs.hidden(); for (const x of ids) if (!own.has(x)) putAway.add(x); }
        if (s.isolated) showIsolated(); else showOnly(null);
        sayFiltered();
        return { missing: got.missing, none: alone && !ids.length, alternatives: lost };
      }
      /** An issue's view shows and hides what it says; one that says nothing lifts what the issue before it hid, never what the person hid. @param {any} vis */
      async function showIssueSeen(vis) {
        if (!handle) { s.pendingSeen = vis; return; }
        const seen = D.require('data/view-visibility'); const says = seen.narrows(vis) && (await seen.find(filesSeen(), seen.guidsIn(vis))).ids.length > 0;
        if (!ds || !handle || (!says && !issueSeen)) return;
        issueSeen = says; await showSeen(says ? vis : null);
      }
      /** Says what a view was saved with that the model has not got any more. @param {any} v @param {any} got showSeen's @param {boolean} quiet told once */
      function sayGone(v, got, quiet) {
        const text = [got.none ? t('model.views.gone.all') : got.missing.length ? t('model.views.gone', { n: got.missing.length }) : '', got.alternatives.length ? t('model.views.gone.alternative', { names: i18n.listOf(got.alternatives) }) : ''].filter(Boolean).join(' ');
        scene.gone(text); if (!text) return;
        const key = [ds.id, v.name, v.savedAt, text].join('|'); if (quiet && goneTold.has(key)) return;
        goneTold.add(key); ui.toast.show(text, { kind: 'warn' });
      }
      /**
       * A view saved with the model (P-357) or with the coordination model (P-636): its files shown and hidden, the elements hidden and
       * the design alternatives (P-2550), its colouring, its camera and section. One saved before the elements were kept leaves them.
       * @param {any} v @param {boolean} [film] one of a film's, which says what is gone once
       */
      async function showSavedView(v, film = false) {
        // One chosen while the model is drawn waits for the drawing.
        if (!handle) { s.viewNext = v; return; }
        // Its camera shows in 3D: from 2D, STEP or Graf the 3D view opens with it.
        if (v.viewpoint && !sees3d()) setView('3d');
        // The look of another model's view (P-433) names no files and has no camera: those that are here stay.
        if (v.hidden || v.viewpoint) s.fedHidden = new Set(fedFiles.filter((f) => (v.hidden || []).includes(f.id)).map((f) => f.slot));
        const got = v.visibility ? await showSeen(v.visibility, !!v.seeThrough, v.alternatives || []) : null;
        if (v.visibility && !got) return;
        await showFile(0, !s.fedHidden.has(0));
        if (got) { if (s.isolated) showIsolated(); issueSeen = false; sayGone(v, got, film); } else if (v.viewpoint) scene.gone('');
        if ((v.colorBy || '') !== (s.colorBy || '')) await setColorBy(v.colorBy || ''); else renderInspector();
        if (handle) { if (v.viewpoint) handle.setViewpoint(v.viewpoint); scene.show(v); }
      }
      /** What a link says beside the view: the filter, or the elements shown alone by their GlobalIds, and the files hidden by their places. */
      async function sharedNow() {
        const own = (s.isolated || [...putAway, ...hiddenNow()]).filter((id) => !fed.isLinked(id)).slice(0, D.require('data/view-link').MOST + 1).map(Number); const alone = !!s.isolated;
        const res = own.length ? await (await datasets.ensureOpen(ds.id)).engine.exec(`select guid from data where id in (${own.join(', ')}) and guid is not null`) : [];
        const guids = res[0] ? res[0].values.map((r) => String(r[0])) : [];
        return { filter: s.filter, only: alone ? guids : [], away: alone ? [] : guids, many: own.length > D.require('data/view-link').MOST };
      }
      /** A view from a link: what it names that the model has not got is left out. @param {any} v */
      async function showSharedView(v) {
        if (!handle) return;
        if (v.only.length) {
          const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data where guid in (${v.only.map(() => '?').join(', ')})`, v.only);
          const ids = res[0] ? res[0].values.map((r) => Number(r[0])) : [];
          if (ids.length) setIsolated(ids);
        }
        const named = v.only.concat(v.away || []); const found = named.length ? await D.require('data/view-visibility').find([{ slot: 0, id: ds.id }], named) : { ids: [], missing: [] };
        if (!handle) return;
        if ((v.away || []).length) { putAway.clear(); for (const x of found.ids) putAway.add(x); sayFiltered(); }
        await showSavedView(Object.assign({}, v, { hidden: fedFiles.filter((f) => v.hidden.includes(f.slot)).map((f) => f.id) }));
        ui.toast.show(found.missing.length ? t('model.views.gone', { n: found.missing.length }) : t('model.views.link.shown'), { kind: found.missing.length ? 'warn' : 'info' });
      }
      /** The box of drawn elements in the model's own coordinates, for the camera of a finding's viewpoint (F44 a); null when none is drawn. */
      function boundsOf(ids) {
        const drawn = handle && handle.meshes ? (ids || []).filter((id) => handle.meshes.stats.has(id)) : [];
        return drawn.length ? handle.boundsIfc(drawn) : null;
      }
      /** The middle of the box round some elements where they are drawn, in the plan worked in or in 3D. @param {any[]} ids @returns {number[]|null} */
      function middleOf(ids) {
        const inPlan = plan && worked() === plan ? plan.middleOf(ids) : null; if (inPlan) return inPlan;
        const b = boundsOf(ids.map(Number)); return b ? [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) : null;
      }
      /** Pictures of the model from BCF viewpoints, drawn off screen, for the snapshots of the AI check's findings. */
      const picturesOf = (shots) => draw.pictures(ds.id, shots);
      /** An element of Jämför versioner (a conflict) chosen and brought into view. @param {number[]} ids */
      function selectCompared(ids) { if (handle) handle.select(ids, { fit: true }); if (barEl) barEl.sync(); }
      /** The panel Jämför versioner, in the inspector; it colours the model or draws the other version through setPreview. */
      function toggleCompare() {
        if (compare) { compare.destroy(); compare = null; } else compare = D.require('ui/bearbeta/model-compare').create(ctx, ds, { marked: () => s.picked.filter((x) => !fed.isLinked(x)), preview: setPreview, select: selectCompared });
        syncHead();
        renderInspector();
      }
      function setIsolated(ids) {
        s.isolated = ids && ids.length ? ids.slice() : null; s.through = false;
        if (isolateBtn) isolateBtn.toggleAttribute('active', !!s.isolated);
      }
      /** Visa bara markerade: only the marked elements, with the view turning about them; again shows what the filter shows. */
      async function toggleIsolate() {
        if (!handle) return;
        if (s.isolated) {
          setIsolated(null);
          const where = whereSql();
          if (!where) showOnly(null);
          else { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); showOnly(res[0] ? res[0].values.map((r) => Number(r[0])) : []); }
          return;
        }
        const ids = handle.marked();
        if (!ids.length) { ui.toast.show(t('model.isolate.none'), { kind: 'info' }); return; }
        setIsolated(ids);
        showIsolated();
        handle.fit(ids);
      }
      /** Mark what may lie inside other parts, and make the rest see-through so that it is seen (G568); Visa bara markerade shows all again. @param {number[]} ids */
      async function markThrough(ids) {
        await markMany(ids);
        if (!handle || !ids.length) return;
        setIsolated(ids); s.through = true; showIsolated();
      }
      /** The marked alone, the rest hidden or, with Genomskinligt, see-through. */
      function showIsolated() {
        const opts = { ghost: !!s.filter.ghost || !!s.through };
        if (alone()) { showOnly(s.isolated, opts); return; }
        shownNow = { own: s.isolated, opts }; D.require('data/shown').set(ds.id, s.isolated);
        if (handle) handle.setVisible(s.isolated, opts);
      }
      /**
       * Vrid, Gå or Flyg: how the 3D view moves (viz/model-draw setNavigation), a menu in Visa; walking and flying take the keys of
       * the view. Off (disabled) in plan.
       */
      /** Whether the file shown has an IfcAlignment, or the preview drawn has one made in Ändringar. */
      const canRide = () => facts().geometry !== 'server' && ((facts().types || []).some((x) => /^IfcAlignment$/i.test(String(x.name))) || !!(s.preview && s.preview.bytes && ai && ai.state.changeset.ops.some((op) => op.tool === 'create_alignment')));
      function navMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.nav'), icon: 'move', title: t('model.nav.hint'), 'data-model-nav': '' }));
        btn.items = () => {
          const now = handle && handle.navigation ? handle.navigation() : navMode;
          const off = !handle || !!flat();
          return [{ id: 'nav-title', separator: true, label: t('model.nav') }].concat(['orbit', 'walk', 'fly'].map((v) => ({ id: 'nav-' + v, label: t('model.nav.' + v), icon: 'move', checked: now === v, disabled: off, tip: off && flat() ? t('model.only3d') : undefined, onSelect: () => setNavigation(v) })),
            // Only where the model has a line to ride along (P-1946).
            canRide() ? [{ id: 'nav-line', label: t('linedrive.title'), icon: 'route', checked: !!strip && strip.kind === 'linedrive', disabled: off, tip: t('linedrive.tip'), onSelect: () => toggleStrip('linedrive') }] : [], [{ id: 'nav-walls', label: t('model.nav.walls'), icon: 'square', checked: scene.walls(), disabled: off, tip: (off && flat() ? t('model.only3d') + ' ' : '') + t('model.nav.walls.tip'), onSelect: () => scene.walls(!scene.walls()) }],
            // Only where the browser has glasses to show in (P-431, WebXR).
            vr.has() ? [{ id: 'nav-vr', label: t('model.nav.vr'), icon: 'eye', disabled: off, tip: t('model.nav.vr.tip'), onSelect: () => { handle.enterVr().catch((err) => ui.toast.show(t('model.nav.vr.failed', { detail: String((err && err.message) || err) }), { kind: 'error' })); } }] : []);
        };
        return btn;
      }
      /** Norr uppåt (P-17): whether the storey in plan stands as the building was drawn (Projektnorr) or with north up (Kartnorr), a choice in Visa. */
      function northMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.north'), icon: 'arrow-up', title: t('model.north.tip'), 'data-model-north': '' }));
        btn.items = () => {
          const up = !!s.north && s.planNorth === 'map';
          return [{ id: 'north-title', separator: true, label: t('model.north') }].concat(['project', 'map'].map((v) => ({ id: 'north-' + v, label: t('model.north.' + v), icon: 'arrow-up', checked: (v === 'map') === up,
            disabled: !plan || (v === 'map' && !s.north), off: !plan ? t('model.north.2d') : northTip(), tip: !plan ? t('model.north.2d') : v === 'project' ? t('model.north.project.tip') : northTip(), onSelect: () => setNorth(v).catch((err) => D.require('ui/overlays').failed(shell, err)) })));
        };
        return btn;
      }
      /** What Kartnorr goes by: the map conversion, TrueNorth when that is all there is, or why it is off. */
      const northTip = () => (s.north ? t(s.north.from === 'map' ? 'model.north.conversion' : 'model.north.true_north', { rotation: i18n.formatNumber(s.north.rotation, { maximumFractionDigits: 2 }) }) : t('model.north.none'));
      /** The north of the plan shown, for viz/ol-storey setNorth: clockwise from the storey's own up, in radians. @param {any} storey */
      function northOfPlan(storey) {
        const turned = olStorey.frameOf(storey).angle;
        return { turn: (s.north ? s.north.rotation * Math.PI / 180 : 0) + turned, tip: northTip() + (s.north ? ' ' + t(s.planNorth === 'map' ? 'model.north.press.project' : 'model.north.press.map') : '') };
      }
      /** Turns the plan to Projektnorr or Kartnorr, and keeps the choice with the model (in its dataset, not in the IFC file). @param {string} v */
      async function setNorth(v) {
        if (!plan || !ds) return;
        if (v === 'map' && !s.north) { ui.toast.show(t('model.north.none'), { kind: 'info' }); return; }
        s.planNorth = v === 'map' ? 'map' : 'project';
        plan.setNorth(northOfPlan({ frame: plan.frame }), s.planNorth === 'map');
        await datasets.updateMeta(ds.id, { planNorth: s.planNorth }, { quiet: true, later: true });
      }
      /** @param {string} v orbit, walk or fly */
      function setNavigation(v) {
        if (!handle) return;
        navMode = v;
        handle.setNavigation(v);
        scene.moving(v);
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
        const mt = D.require('ui/bearbeta/model-tools'); const list = storeysWaiting();
        return list.filter((x) => !x.planned).map((x) => ({ key: mt.storeyKey(x, list), id: Number(x.id), name: String(x.name) }));
      }
      /** The model's storeys and then those that the change set's steps make (model-tools withPlanned), as the tools have them. */
      function storeysWaiting() {
        return D.require('ui/bearbeta/model-tools').withPlanned(storeysNow().filter((x) => x.name), ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [], (modelBuildings || [])[0]);
      }
      /** The storeys that the steps make and the file does not have, each as an empty plan in the plane it will get: 2D shows them before the preview and the approval (P-1881). */
      function plannedStoreys() {
        const mt = D.require('ui/bearbeta/model-tools'); const list = storeysWaiting();
        return list.filter((x) => x.planned).map((x) => Object.assign({}, x, { key: mt.storeyKey(x, list), name: String(x.name), frame: mt.frameOf(x), axes: [], outlines: [], fills: [], voids: [], grids: [], dimensions: [], unread: {} }));
      }
      /** The planned storey that the plan shows and its plane, '' for one of the file's. */ let plannedAt = '';
      const plannedAs = (x) => (x && x.planned ? JSON.stringify([x.key, x.frame]) : '');
      /** The storey in plan is a step's: drawn anew when the step lays it elsewhere, and another takes its place when the step is gone or another has got its name. */
      function followPlanned() {
        if (!ds || !slots || !s.plan || !planHost || (ai && ai.state && ai.state.approving)) return;
        if (planKeys().some((x) => x.key === s.plan)) {
          const at = plannedAt ? planStorey(s.planRead, s.plan) : null;
          if (!at || !at.planned || plannedAs(at) === plannedAt) return;
        } else if (!planKeys().length) return;
        void quietly(drawPlan(seq));
      }
      /**
       * For an empty storey: the storey below it with axes or outlines, else the nearest above, with its shapes moved into the empty
       * storey's plane; null when no storey has any. @param {any} read @param {any} storey @returns {{name: string, shapes: {axes: any[], outlines: any[]}}|null}
       */
      function belowOf(read, storey) {
        const list = ((read && read.storeys) || []).filter((x) => x !== storey && ((x.axes || []).length || (x.outlines || []).length));
        if (!list.length) return null;
        const z = Number(storey.elevation) || 0;
        const under = list.filter((x) => (Number(x.elevation) || 0) <= z);
        const other = under.length ? under[under.length - 1] : list.slice().sort((a, b) => (Number(a.elevation) || 0) - (Number(b.elevation) || 0))[0];
        const here = olStorey.frameOf(storey); const there = olStorey.frameOf(other);
        const move = (p) => olStorey.toPlan(here, olStorey.toWorld(there, p));
        return { name: other.name, shapes: { axes: (other.axes || []).map((a) => ({ pts: a.pts.map(move) })), outlines: (other.outlines || []).map((o) => ({ rings: o.rings.map((r) => r.map(move)) })) } };
      }
      /** The storey shown pale with the one in plan (P-985): the nearest with anything on it below or above, or none. @type {''|'below'|'above'} */
      let paleWay = '';
      /** @param {any} own the storey in plan @param {string} way */
      function paleStorey(own, way) {
        const z = Number(own.elevation) || 0; const drafted = ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [];
        const list = ((s.planRead && s.planRead.storeys) || []).filter((x) => x !== own && (way === 'below' ? (Number(x.elevation) || 0) < z - 0.01 : (Number(x.elevation) || 0) > z + 0.01)).sort((a, b) => (Number(a.elevation) - Number(b.elevation)) * (way === 'below' ? -1 : 1));
        for (const x of list) { const shapes = paleShapes(own, x, drafted); if (shapes.axes.length || shapes.outlines.length) return { name: keyOfPlan(x), shapes }; }
        return null;
      }
      /** What stands on another storey, in this one's plane: its walls, columns and stairs with the steps' own, without its rooms, floors and roofs. */
      function paleShapes(own, other, drafted) {
        const here = olStorey.frameOf(own); const there = olStorey.frameOf(other); const move = (p) => olStorey.toPlan(here, olStorey.toWorld(there, p)); const names = [keyOfPlan(other), other.name];
        const flat = /^Ifc(Space|Slab|Covering|Roof|Footing|Pile|Opening)/; const seen = (other.outlines || []).filter((o) => !o.over && !flat.test(String(o.type || ''))); const has = new Set(seen.map((o) => o.id));
        const walls = drafted.length ? D.require('data/wall-follow').wallsOf(null, widened(drafted, typesNow()), (op) => names.includes(op.storey)) : [];
        return { axes: (other.axes || []).filter((a) => !has.has(a.id)).map((a) => ({ pts: a.pts.map(move) })),
          outlines: seen.map((o) => o.rings).concat(D.require('viz/plan-snap').bands(walls.map((w) => ({ pts: w.pts, width: w.high - w.low, bow: w.bow }))).map((r) => [r])).map((rings) => ({ rings: rings.map((r) => r.map(move)) })) };
      }
      /** Chooses the pale storey, for the storey in plan and those shown after it. @param {''|'below'|'above'} way */
      function setPale(way) {
        paleWay = way; const own = plan ? planStorey(s.planRead, s.plan) : null; if (!own || own.guid) return;
        const got = way ? paleStorey(own, way) : (own.axes || []).length || (own.outlines || []).length ? null : belowOf(s.planRead, own); plan.setPale(withFacilities(s.planRead, own, got && got.shapes)); if (modelTools) modelTools.replanned();
      }
      /** The other facilities' shapes in a facility's plane, drawn faintly under it: a road's parts each hold their own. @param {any} read @param {any} own */
      function besideOf(read, own) {
        const here = olStorey.frameOf(own); const axes = []; const outlines = [];
        for (const x of ((read && read.facilities) || [])) {
          if (x === own) continue;
          const there = olStorey.frameOf(x); const move = (p) => olStorey.toPlan(here, olStorey.toWorld(there, p));
          axes.push(...(x.axes || []).map((a) => ({ pts: a.pts.map(move) }))); outlines.push(...(x.outlines || []).map((o) => ({ rings: o.rings.map((r) => r.map(move)) })));
        }
        return axes.length || outlines.length ? { axes, outlines } : null;
      }
      /** What is drawn faintly under a storey, with the roads and the other facilities beside it: a junction approved lies in a part of its own (P-2612). @param {any} read @param {any} own @param {any} shapes */
      function withFacilities(read, own, shapes) {
        const beside = besideOf(read, own); if (!beside) return shapes || null; const far = (/** @type {any[]} */ list) => list.map((x) => Object.assign({ far: true }, x));
        return { axes: ((shapes && shapes.axes) || []).concat(far(beside.axes)), outlines: ((shapes && shapes.outlines) || []).concat(far(beside.outlines)) };
      }
      /** The model's roads, railways, bridges and harbours and their parts, each with a plan of its own (P-763), by GlobalId. */
      const facilityKeys = () => (facts().facilities || []).filter((x) => x && x.guid && x.frame).map((x) => ({ key: String(x.guid), id: Number(x.id), name: String(x.name || x.type) }));
      /** All that can be shown in plan: the storeys, those the steps make, then the facilities. */
      const planKeys = () => storeyKeys().concat(plannedStoreys().map((x) => ({ key: x.key, id: NaN, name: x.name })), facilityKeys());
      /** The plans read: the storeys', then the facilities'. */
      const plansRead = () => ((s.planRead && s.planRead.storeys) || []).concat((s.planRead && s.planRead.facilities) || []);
      /** The key of a storey or a facility as the plans read hold it. @param {any} st */
      const keyOfPlan = (st) => (st.guid ? String(st.guid) : st.planned ? st.key : (storeyKeys().find((x) => x.id === Number(st.id)) || plannedStoreys().find((x) => x.name === st.name) || { key: String(st.name) }).key);
      /** The storey of the plan read by its key (storeyKeys), else by its name; a facility by its GlobalId. @param {any} read @param {string} key */
      function planStorey(read, key) {
        const at = ((read && read.facilities) || []).find((x) => x.guid === key);
        if (at) return at;
        const k = storeyKeys().find((x) => x.key === key);
        const list = (read && read.storeys) || [];
        const own = (k ? list.find((x) => Number(x.id) === k.id) : null) || list.find((x) => x.name === key) || list.find((x) => key && x.gid === key);
        if (own) return own;
        // A storey of the steps: as the preview has made it, else empty.
        const made = plannedStoreys().find((x) => x.key === key); if (!made) return null;
        const known = new Set(storeysNow().map((x) => Number(x.id)));
        return list.find((x) => x.name === made.name && !known.has(Number(x.id))) || made;
      }
      /** The same, of the file alone: what stands on a storey that only a step makes is not known, and nothing says so. @param {any} read @param {string} key */
      const storeyInFile = (read, key) => { const got = planStorey(read, key); return got && got.planned ? null : got; };
      /** The GlobalId of the storey or facility drawn in plan last. */ let planShown = '';
      /** The storey asked for by its id or name from Hantera's tree (ui/kinds/model-browser), until 2D has shown it. */
      /** @type {number|string} */ let planAsked = '';
      /** The storey to start on (model-tools startStorey), by its STEP id. */
      const startId = () => { const x = D.require('ui/bearbeta/model-tools').startStorey(storeysNow().filter((y) => y.name)); return x ? Number(x.id) : -1; };
      /** The storey that 2D shows first: the one asked for, the one the tools model on, else the one that the tools would start on. */
      function planKey(/** @type {number|string} */ asked = '') {
        const keys = planKeys();
        const named = asked && keys.find((x) => x.id === Number(asked) || x.name === asked);
        if (named) return named.key;
        const tool = modelTools ? modelTools.home() : '';
        return (tool && keys.some((x) => x.key === tool) ? tool : '') || (keys.find((x) => x.id === startId()) || keys[0] || { key: '' }).key;
      }
      /** Whether the tabs last showed a view that only looks. @type {boolean|null} */ let lookedAs = null;
      /** The tabs (ui/modes/bearbeta) show the part shown: 3D, 2D or Struktur. */
      function syncTabs() {
        // From STEP or the graph, which change the file, to a view that only looks, or back: the inspector's fields come and go.
        if (slots && lookedAs !== null && lookedAs !== looking()) renderInspector();
        lookedAs = looking();
        if (slots && panels3d !== sees3d() && (s.sectionOpen || scene.state.open)) renderInspector();
        const tabs = /** @type {any} */ (slots && slots.center.querySelector('[data-view-tabs]'));
        const want = 'model:' + shownPart();
        if (tabs && tabs.active !== want && Array.isArray(tabs.tabs) && tabs.tabs.some((x) => x.id === want)) tabs.active = want;
        // One main action: in Bearbeta the way to Rita, where the form is changed (options.onDraw, P-1064). Ritningar stands beside the tabs (X2, `beside`).
        const main = options.onDraw && s.view !== 'step' && s.view !== 'graph' ? 'draw' : '';
        if (!head.main || (head.main.getAttribute('data-main') || '') === main) return;
        head.main.setAttribute('data-main', main);
        replace(head.main, main ? ui.button({ label: t('rita.open'), icon: 'pen-tool', size: 'sm', variant: 'primary', title: t('rita.open.tip'), 'data-model-draw': '', onClick: () => options.onDraw() }) : null);
      }
      /** The model's drawings in Visualisera (viz/model-sheets): the storey's own when one is shown in plan, else the first. */
      async function openDrawings() {
        const id = ds.id; const key = s.plan && planKeys().find((x) => x.key === s.plan);
        const list = key ? (await D.require('data/model-drawings').read(id)).drawings : [];
        const i = list.findIndex((d) => d.kind === 'plan' && String(d.storey).toLowerCase() === String(key.name).toLowerCase());
        store.set({ selectedId: id, openModelDrawings: i < 0 ? { datasetId: id } : { datasetId: id, drawing: i } }); shell.activate('visualisera');
      }
      /**
       * Shows a storey in plan (the tab 2D), or the 3D view again (''); the modelling tools follow to the view shown, and the tabs
       * with them. @param {string} name
       */
      function showPlan(name) {
        if (name && s.view === 'step') hideStep();
        if (name && s.view === 'graph') hideGraph();
        s.plan = name || ''; levelGrids();
        if (!s.plan) { if (s.view === '2d' || s.view === 'both') s.view = '3d'; } else if (s.view !== 'both') s.view = '2d';
        syncTabs();
        if (!s.plan) { planSeq++; closePlan(); return Promise.resolve(); }
        return quietly(drawPlan(seq));
      }
      /** Back to the 3D view: the plan goes, the 3D view's own buttons and its bar come back, and the tools work in 3D again. */
      function closePlan() {
        if (modelTools) modelTools.finish();
        if (plan) { plan.destroy(); plan = null; }
        if (planHost) { replace(planHost); planHost.hidden = true; }
        arrange();
        if (modelTools) modelTools.attach();
        if (anyClass) anyClass.attach();
      }
      /**
       * The 3D view, the storey or both shown, and the buttons that only the 3D view answers. The bar stays with the tools; its
       * navigation moves the view worked in, whose side is marked when both show.
       */
      function arrange() {
        const two = both(); const three = !onPlan();
        if (host) { host.hidden = !(three || two); host.toggleAttribute('data-model-worked', two && three); }
        if (draftLate && host && !host.hidden) drawDraft3d();
        if (planHost) { planHost.hidden = !s.plan; planHost.toggleAttribute('data-model-worked', two && !three); }
        const halves = planHost && planHost.parentElement; if (halves) halves.setAttribute('data-model-halves', two ? s.half : '');
        // While a model is read the 3D view's navigation stands turned off (P-2017).
        if (barEl) { if (three && !actions3d) barEl.wait(comingNow()); else barEl.actions = three ? actions3d : planActions(); }
        only3d(three);
      }
      /** The box of the 3D view and the storey, with the bar between them that shows when both do; its place is kept. */
      function halvesOf() {
        if (!planHost) return host;
        const el = h('div', { class: 'dm-model-halves', 'data-model-halves': both() ? s.half : '' }, host, h('dm-splitter', { for: 'pane', 'aria-label': t('model.both.split') }), planHost);
        idb.getSetting(SPLIT_SETTING, null).then((w) => { if (typeof w === 'number' && w > 0) el.style.setProperty('--dm-split-w', w + 'px'); }).catch((err) => D.log('model-view', 'split', err));
        el.addEventListener('dm-resize', (e) => {
          const d = /** @type {CustomEvent} */ (e).detail; if (!d || d.side !== 'pane') return;
          (d.width === null ? idb.deleteSetting(SPLIT_SETTING) : idb.setSetting(SPLIT_SETTING, d.width)).catch((err) => D.log('model-view', 'split', err));
        });
        // Before the view itself hears the press, so that its tool and its choice are already the ones of the side pressed.
        for (const [half, box] of /** @type {Array<['3d'|'2d', HTMLElement]>} */ ([['3d', host], ['2d', planHost]])) for (const type of ['pointerdown', 'focusin']) box.addEventListener(type, () => workIn(half), true);
        return el;
      }
      /** The other of the two views worked in: the bar, the tools with what they have begun, and the inspector follow. @param {'3d'|'2d'} half */
      function workIn(half) {
        if (!both() || s.half === half) return;
        if (modelTools) modelTools.leaveView();
        const was = worked();
        s.half = half;
        // A pointer that something else holds in either view (an underlay being put in place) is left to it.
        const own = (view) => !!view && (!view.tool || !view.tool() || (!!modelTools && view.tool() === modelTools.tool));
        if (own(was) && was.setTool) { was.setTool(null); was.setSketch(null); }
        arrange();
        if (modelTools) { if (own(worked())) modelTools.attach(); modelTools.render(); }
        for (const x of [anyClass].concat(half === '3d' ? [aligning, siting] : [])) if (x) x.attach();
        if (shaping) shaping.sync();
        if (barEl) barEl.sync();
        renderInspector();
      }
      /** The 3D view and the storey beside each other; false where the window or the model has no room for a storey. */
      function showBoth() {
        if (cramped() || !planKeys().length) return false;
        // The model whole in the view stays whole in the half of it.
        const whole = s.view === '3d' && !!handle && handle.wholeSeen();
        s.half = s.view === '2d' ? '2d' : '3d';
        if (s.view === 'step') hideStep();
        if (s.view === 'graph') hideGraph();
        s.view = 'both';
        // From 2D the storey stands drawn already.
        // It is half as wide now, so the whole of it is shown again once it has its new size.
        if (s.plan) { syncTabs(); arrange(); setTimeout(() => { if (both() && plan) plan.fit(); }, 60); } else void showPlan(planKey());
        if (whole) setTimeout(() => { if (both() && handle && !handle.wholeSeen()) handle.fit(null, handle.towards()); }, 60);
        return true;
      }
      /** An element chosen elsewhere than in the storey beside the 3D view: the storey that has it, when the one shown does not. @param {any} id */
      function followStorey(id) {
        if (!both() || !plan || !id || fed.isLinked(id) || (modelTools && modelTools.state.tool) || plan.drawn().has(id)) return;
        const has = (st) => (st.axes || []).concat(st.outlines || []).some((x) => x.id === id || x.whole === id);
        const shown = planStorey(s.planRead, s.plan); if (shown && has(shown)) return;
        const st = plansRead().find(has); if (st) void showPlan(keyOfPlan(st));
      }
      /** The view bar's navigation in plan: pan by a third, zoom, fit, give the plan the keys, and let go of the marked. */
      function planActions() {
        const view = () => (plan && plan.map ? plan.map.getView() : null);
        const pan = (fx, fy) => () => {
          const v = view(); const size = plan && plan.map.getSize(); const c = v && v.getCenter();
          if (!v || !size || !c) return;
          // The way on the screen, also when the plan is turned to Kartnorr.
          const dx = fx * size[0] * v.getResolution(); const dy = fy * size[1] * v.getResolution(); const r = v.getRotation() || 0;
          v.setCenter([c[0] + Math.cos(r) * dx - Math.sin(r) * dy, c[1] + Math.sin(r) * dx + Math.cos(r) * dy]);
        };
        const zoom = (k) => () => { const v = view(); if (v && v.getResolution()) v.setResolution(v.getResolution() * k); };
        return { panLeft: pan(-1 / 3, 0), panRight: pan(1 / 3, 0), panUp: pan(0, 1 / 3), panDown: pan(0, -1 / 3), zoomIn: zoom(1 / 1.25), zoomOut: zoom(1.25),
          fit: () => { const own = alone(); if (plan) { if (own && own.length) plan.fit(own); else plan.fit(undefined, true); } },
          select: () => { leaveTool(); const el = planHost && /** @type {HTMLElement|null} */ (planHost.querySelector('.dm-model-plan-map')); if (el) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); } },
          selectMany, deselect: letAllGo };
      }
      /** Markera: a drawing tool is left, so that the next click chooses an element. */
      function leaveTool() { if (modelTools && modelTools.state.tool) modelTools.use(''); }
      /** Avmarkera: what a tool has taken for its step goes with what is chosen, so that neither is left for the next step (P-853). */
      function letAllGo() { if (modelTools) modelTools.release(); return selectElement(null, 'bar'); }
      /**
       * Before the plan is taken down: the same storey drawn anew (a step approved, a preview, the dataset saved) keeps the part of it
       * that the person has on the screen, also when all it had was what the person just drew there.
       */
      function keepPlan() {
        const had = plan && ds && plan.name === s.plan && (plan.drawnIds().length > 0 || plan.drewHere) ? plan.left() : null;
        if (had) planKept = { storey: s.plan, id: ds.id, center: had.center, resolution: had.resolution, height: had.own ? had.height : 0, now: had.height, frame: JSON.stringify(plan.frame), at: had.at, parts: had.parts, whole: plan.whole(), wide: plan.fittedAt() };
      }
      /** The plan taken down for a new drawing: what is on the screen stays as a picture until that is there, and the focus is kept in mind. */
      function letPlanGo() {
        keepPlan(); holdFocus(planHost);
        if (plan) {
          const picture = ds && plan.name === s.plan ? plan.still() : null;
          planStill = picture ? { storey: s.plan, id: ds.id, el: picture } : null;
          plan.destroy(); plan = null;
          if (planHost && planStill) waitPlan();
        }
      }
      /** The storey in plan while it is drawn: its picture from before, when there is one, with the line that says what is done. */
      function waitPlan() {
        const was = planStill && planStill.storey === s.plan && ds && planStill.id === ds.id ? planStill.el : null;
        replace(planHost, was, h('div', { class: 'dm-stack-sm dm-model-loading' }, h('dm-progress', { indeterminate: true, label: t('model.plan.loading') })));
      }
      /** The part of the view that takes the keys: the storey in plan or the 3D view, once it is drawn. @returns {HTMLElement|null} */
      const viewEl = () => (onPlan() ? (plan && planHost ? planHost.querySelector('.dm-model-plan-map') : null) : handle && host ? host.querySelector('canvas:not(.dm-model-still)') : null);
      /**
       * Before the view is taken down: whether it has the focus, for the next drawing of it (B-168). The work area has it until then, so
       * that it is never nowhere: a reader of the screen stays in the model, and Escape and Ctrl+Z are still the bar's (P-2527).
       * @param {HTMLElement|null} going the half that is taken down
       */
      function holdFocus(going) {
        const at = document.activeElement; if (!at || !((planHost && planHost.contains(at)) || (host && host.contains(at)))) return;
        viewFocus = true; if (going && going.contains(at) && slots) base.park(slots.center);
      }
      /** The view gets the focus it had, or that an approval leaves it, unless the person has gone on to something else. */
      function giveFocus() {
        if (!viewFocus && !fromPanel) return;
        const at = /** @type {any} */ (document.activeElement);
        // An approval's own button goes, and the focus falls on what stands next in the inspector: that is not where the person went.
        const left = fromPanel && at && slots && slots.right.contains(at) && !at.closest('input, textarea, select');
        if (at && at !== document.body && at.isConnected && !at.disabled && !left && !(slots && at === slots.center)) { viewFocus = false; return; }
        const el = viewEl(); if (!el) return;
        if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
        viewFocus = false; el.focus({ preventScroll: true });
      }
      /** A tool chosen in the bar or its menus: the view gets the keys that the prompt names (Tab, F8, a length). A field keeps them. */
      function keysToView() {
        const at = /** @type {any} */ (document.activeElement); const el = viewEl();
        if (!el || (at && at !== document.body && !(at.closest && at.closest('.dm-toolrow, dm-view-bar, .dm-menu')))) return;
        if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
        el.focus({ preventScroll: true });
      }
      /** The steps are approved: the sheet they stood in makes way for the model, and the keys go to the view the person worked in. */
      function backToView() { if (shell.closeSheets) shell.closeSheets(); viewFocus = true; fromPanel = true; setTimeout(giveFocus, 0);
        const own = () => { fromPanel = false; for (const ev of ['pointerdown', 'keydown']) document.removeEventListener(ev, own, true); };
        for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, own, true);
      }
      /** Ångra and Gör om by the keys where neither the view nor a field has the focus (the inspector, the bar): the tools' own. @param {boolean} on again @returns {boolean} */
      function stepBack(on) { if (!modelTools || !slots) return false; if (on) modelTools.redo(); else modelTools.undo(); return true; }
      /**
       * Draws the storey chosen in *Vy* in plan, from the preview's candidate when one is shown, else from the model's file: the axes
       * and outlines data/ifc-step reads, in the storey's own plane. A storey without them says so.
       * @param {number} my
       */
      async function drawPlan(my, going = false) {
        if (!planHost || !s.plan) return;
        const mine = ++planSeq;
        const stale = () => my !== seq || mine !== planSeq || !planHost || !s.plan;
        // Only the colours changed (going): what is being drawn goes on in the new plan, except a form being changed, which holds on to the old one.
        if (modelTools && !(going && !modelTools.state.shape)) modelTools.finish();
        letPlanGo();
        arrange();
        waitPlan();
        // The press that chose the storey has its answer on the screen before the drawing begins (P-893).
        await turns.next();
        if (stale()) return;
        const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null; const at = candidate ? '' : await versionNow();
        if (stale()) return;
        const known = at && at === planFrom ? s.planRead : null;
        const bytes = known ? null : candidate || ((await model.original(ds.id)) || {}).bytes;
        if (stale()) return;
        if (!known && !bytes) { replace(planHost, h('p', { class: 'dm-error dm-small', text: t('model.err.nofile') })); return; }
        const read = known || await ifcStep.plan(bytes);
        const north = await D.require('data/model-links').northOf(ds.id, candidate).catch((err) => { D.log('model-view', 'north', err); return null; });
        const kept = (await datasets.ensureOpen(ds.id)).meta.planNorth;
        if (stale()) return;
        s.north = north; s.planNorth = kept === 'map' ? 'map' : 'project';
        s.planRead = read; planFrom = at;
        if (modelTools) modelTools.replanned();
        // A building more or less gives a storey another key (Plan 1, Byggnaden/Plan 1), and an undo can take the storey away: the plan
        // follows the storey by its GlobalId, else it shows the one that 2D begins on.
        if (planKeys().length && !planKeys().some((x) => x.key === s.plan)) {
          const same = plansRead().find((x) => planShown && (x.gid || x.guid) === planShown); const now = same ? keyOfPlan(same) : planKey();
          for (const x of [planKept, planStill]) if (same && x && x.storey === s.plan) x.storey = now;
          s.plan = now;
        }
        const key = s.plan;
        const found = planStorey(read, key);
        planShown = found ? String(found.gid || found.guid || '') : ''; plannedAt = plannedAs(found);
        // The view goes by the storey's key (building/storey where two buildings share its name), as the tools do.
        const storey = found ? Object.assign({}, found, { name: key, plot: plotIn(read, found) }) : null;
        const facility = found && found.guid ? String(found.name || found.type) : '';
        const label = facility || s.plan;
        const unread = storey ? Object.values(storey.unread || {}).reduce((a, n) => a + Number(n || 0), 0) : 0;
        if (!storey) {
          replace(planHost, h('p', { class: 'dm-help dm-small dm-model-plan-empty', 'data-model-plan-empty': '', text: t(facilityKeys().some((x) => x.key === s.plan) ? 'model.plan.facility.none' : 'model.plan.empty', { name: s.plan }) }));
        } else {
          // An empty storey is drawn too, so that its first walls can be drawn in plan, with the storey below (else the nearest one
          // with something) faintly under it to draw after.
          const empty = !((storey.axes || []).length || (storey.outlines || []).length);
          const below = facility ? null : (paleWay && paleStorey(found, paleWay)) || (empty ? belowOf(read, found) : null);
          const pale = facility ? besideOf(read, found) : withFacilities(read, found, below && below.shapes);
          const mapEl = h('div', { class: 'dm-model-plan-map', 'aria-label': t(facility ? 'model.plan.canvas.facility' : 'model.plan.canvas', { name: label }) });
          const underEl = h('div', { class: 'dm-row-wrap dm-model-plan-note', 'data-model-plan-under': '' });
          meterEl = h('div', { class: 'dm-row-wrap dm-model-plan-note', 'data-model-plan-meter': '' });
          // Underlag (K5): DXF drawings, pictures and PDF pages under the storey, kept in the model's _meta (ui/bearbeta/plan-underlays).
          linkedNote = h('p', { class: 'dm-help dm-xs dm-model-plan-note', 'data-model-plan-linked': '', hidden: true });
          const drawingsEl = h('div', { class: 'dm-stack-sm dm-model-plan-note dm-model-plan-underlays', 'data-model-plan-underlays': '' });
          // An empty paper says what to begin with, and has the two tools for it in the same row (P-2391).
          const paper = empty && !below && !facility && !looking();
          const beginWith = (/** @type {string} */ tool, /** @type {string} */ word) => ui.button({ label: t(word), icon: D.require('ui/bearbeta/model-tools').ICONS[tool], size: 'sm', title: t(word + '.tip'), 'data-model-plan-begin': tool, onClick: () => withTools((tools) => { if (tools.state.tool !== tool) { tools.use(tool); onHand(); } }) });
          const emptyEl = !empty ? null : paper ? h('div', { class: 'dm-row-wrap dm-model-plan-note', 'data-model-plan-empty': '' }, h('span', { class: 'dm-help', text: t('model.plan.empty.none') }), beginWith('wall', 'model.plan.begin.wall'), beginWith('slab', 'model.plan.begin.floor'))
            : h('p', { class: 'dm-help dm-xs dm-model-plan-note', 'data-model-plan-empty': below ? below.name : '', text: below ? t('model.plan.empty.below', { name: s.plan, below: below.name }) : t(looking() ? 'model.plan.empty.looked' : 'model.plan.empty.facility', { name: label }) });
          // The picture from before stays over the map until that is whole (P-41).
          const before = planStill && planStill.storey === key && planStill.id === ds.id ? planStill.el : null;
          if (before) mapEl.appendChild(before);
          replace(planHost, mapEl, emptyEl, unread ? h('p', { class: 'dm-help dm-xs dm-model-plan-note', 'data-model-plan-unread': '', text: t('model.plan.unread', { n: unread }) }) : null, linkedNote, underEl, drawingsEl, meterEl);
          // A handle at an end of the wall chosen opens the tools with Ändpunkter on that end (G7).
          // A part of a whole says that a second click chooses the whole, and the whole chosen says so (#4, as Bonsai and Revit).
          // Several under the click say that Tab chooses the next of them (#7): the first time, and at each Tab.
          const view = await olStorey.create(mapEl, storey, { stop: () => stale() || s.plan !== key, onSelect: (id, how) => { pickLayerItem(plan, id, how && how.at); void selectElement(id, 'plan', how && how.toggle ? { stack: [], toggle: true } : {}); if (how && (how.whole || how.part)) ui.toast.show(t(how.whole ? 'model.plan.whole' : 'model.plan.part'), { kind: 'info' }); else if (how && how.of && (how.of.i > 1 || !cycleTold)) { cycleTold = true; ui.toast.show(t('model.plan.cycle', how.of), { kind: 'info' }); } },
            onHandle: options.onDraw ? undefined : (id, end) => withTools((tools) => { if (plan) tools.grab(id, plan.axisOf(id), end); }), onDrop: () => { if (modelTools && modelTools.state.tool === 'ends') modelTools.use(''); }, onEdit: editInPlan, over: (id) => (wholeMode ? wholeMode.over(id) : []), menuTook: () => !!viewMenus && viewMenus.plan.took(), many: () => s.many, below: pale || undefined, paper: paper && !pale, within: alone() ? [s.object.id, alone(), faintBeside()] : undefined,
            north: northOfPlan(storey), northUp: !!s.north && s.planNorth === 'map', onNorth: () => { setNorth(s.planNorth === 'map' ? 'project' : 'map').catch((err) => D.require('ui/overlays').failed(shell, err)); } });
          if (!view) return;
          if (stale() || s.plan !== key) { view.destroy(); return; }
          if (before) before.remove();
          plan = view; const stood = planKept; planKept = null;
          // The whole storey fitted to another width stays as the new drawing fitted it: a window made narrower meanwhile shows all of it.
          const again = stood && stood.whole && Math.abs((view.map.getSize() || [0])[0] - stood.wide) > 0.5;
          if (stood && !again && stood.storey === key && stood.id === ds.id && stood.center && stood.resolution && stood.frame === JSON.stringify(view.frame)) {
            const look = view.map.getView(); look.setCenter(stood.center); look.setResolution(stood.resolution);
            // Moved for the rows once: by the height it was kept with, or else by its place on the screen, never by both.
            view.standAs(stood.height ? null : stood.at, stood.height ? { center: stood.center, resolution: stood.resolution, height: stood.height } : null, stood.whole, stood.parts); view.map.renderSync();
          }
          if (hiddenNow().size) view.setHidden(hiddenNow());
          if (alone()) view.setWithin(s.object.id, alone(), faintBeside()); else if (wholeMode && wholeMode.inside() !== null) view.setWithin(wholeMode.inside(), wholeMode.visible());
          if (s.gridOff) view.showGrid(false);
          drawPlanRoutes();
          if (s.selected) plan.select(s.picked.length ? s.picked : [s.selected]);
          if (s.flowMode && s.flowMode !== 'hidden') showPlanFlow();
          ways.attach();
          if (s.preview && (s.preview.diff || s.preview.faults)) applyPlanDiff().catch((err) => D.log('model-view', 'plan diff', err));
          drawDraft();
          drawLinkedPlan().catch((err) => D.log('model-view', 'linked plan', err));
          drawUnderlay(candidate, underEl, () => stale() || s.plan !== key);
          planUnderlays.create(ctx, { look: !!options.onDraw, view, datasetId: ds.id, storey: key, el: drawingsEl, datasets: () => store.get().datasets || [], parts: partsHost });
        }
        planStill = null;
        if (modelTools) { modelTools.setStorey(s.plan); modelTools.attach(); takeUpStep(); }
        if (anyClass) anyClass.attach();
        giveFocus();
      }
      /** What the linked models are cut to, kept while their meshes are: by slot and the storey's plane. @type {WeakMap<any, {ids: Map<number, number[]>, cuts: Map<string, any>}>} */
      const linkedCuts = new WeakMap();
      let linkedSeq = 0;
      /**
       * The linked models in the plan shown (P-11): each one that shows in Filer cut 1.2 m over the storey's floor out of the very
       * triangles 3D draws (data/plan-cut), so that it lies where it does there and the height decides, not the linked file's
       * storeys. A model hidden is only hidden, and cut the first time it shows. The line under the plan names those with
       * nothing at the height.
       */
      async function drawLinkedPlan() {
        const view = plan; const meshes = fedMeshes; const mine = ++linkedSeq;
        if (!view || !view.setLinked || !meshes || fedFor !== ds.id) return;
        const stale = () => mine !== linkedSeq || view !== plan || meshes !== fedMeshes;
        const planCut = D.require('data/plan-cut');
        if (!linkedCuts.has(meshes)) {
          const ids = new Map(fedFiles.filter((f) => f.slot).map((f) => [f.slot, /** @type {number[]} */ ([])]));
          const pace = turns.pace(); let n = 0;
          for (const id of meshes.byElement.keys()) {
            const list = fed.isLinked(id) ? ids.get(fed.split(id).slot) : null; if (list) list.push(id);
            if ((++n & 1023) === 0 && pace.due()) { await pace.rest(); if (stale()) return; }
          }
          linkedCuts.set(meshes, { ids, cuts: new Map() });
        }
        const held = /** @type {any} */ (linkedCuts.get(meshes));
        const plane = planCut.planeOf((p) => draw.toIfc(meshes.coordination, p), view.frame);
        const none = []; let cutShort = false;
        for (const f of fedFiles.filter((x) => x.slot)) {
          const on = !s.fedHidden.has(f.slot);
          const drawn = view.showLinked(f.slot, on);
          if (!on) continue;
          const key = JSON.stringify([f.slot, view.frame.origin, view.frame.angle]);
          let got = held.cuts.get(key);
          if (!got) {
            got = await planCut.cut(meshes, held.ids.get(f.slot) || [], plane, planCut.CUT, stale);
            if (!got || stale()) return;
            held.cuts.set(key, got);
          }
          if (!drawn) { await view.setLinked(f.slot, got.items, stale); if (stale()) return; view.showLinked(f.slot, !s.fedHidden.has(f.slot)); }
          if (!got.items.length) none.push(f.name);
          cutShort = cutShort || got.truncated;
        }
        if (s.picked.some((id) => fed.isLinked(id))) view.select(s.picked);
        if (!linkedNote) return;
        linkedNote.textContent = [none.length ? t('model.plan.linked.none', { names: i18n.listOf(none) }) : '', cutShort ? t('model.plan.linked.short') : ''].filter(Boolean).join(' ');
        linkedNote.hidden = !linkedNote.textContent;
        linkedNote.setAttribute('data-model-plan-linked', String(none.length));
      }
      /**
       * The plan at the model's place under the storey (PLAN 25 step 8 P1 b, data/plan-underlay): a detailed plan or area
       * regulations that hold the place, else the comprehensive plan's areas near it, with a line that names the plan and a button
       * that hides or shows it. A model not on the map, or a place no plan of the workspace is near, has none. The workspace's map
       * layers chosen in the line (P1 e, data/site-layers: property boundaries and existing buildings fetched in Inhämta) are drawn
       * with the plan, each with its source's accuracy, and snapped to as the plan is.
       * @param {Uint8Array|null} candidate a preview's file, else the model's own is read @param {HTMLElement} el the line @param {() => boolean} stale
       */
      async function drawUnderlay(candidate, el, stale) {
        let got = null; let place = null; let controls = /** @type {any} */ (null); let show = () => {}; const mine = ds.id;
        try {
          // The plans and the georeference are read by the group Kontrollera, loaded the first time a storey is shown in plan.
          const [planCheck, planUnderlay, mapLayers] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check'), D.require('data/plan-underlay'), D.require('ui/bearbeta/map-layers')]);
          const links = D.require('data/model-links'); const head = candidate ? await links.headOfBytes(candidate) : await links.headOf(mine);
          if (stale()) return;
          place = planCheck.placementOf(head || '');
          got = await planUnderlay.underlayOf(ds.id, place, store.get().datasets || []);
          if (got) controls = await mapLayers.create({ chosen: s.siteLayers, place, datasets: store.get().datasets || [], cde: ds.source && ds.source.cde, alive: () => !!plan && !!ds && ds.id === mine, changed: () => show() });
        } catch (err) { D.log('model-view', err); }
        if (stale() || !plan) return;
        s.under = got;
        measureSoon();
        show = () => {
          if (!plan) return;
          const on = !!(got && got.items.length) && s.underOn;
          const layers = Array.from(s.siteLayers.values());
          if (s.layerItem && !s.siteLayers.has(s.layerItem.layer.id)) { s.layerItem = null; renderInspector(); }
          const marked = s.underOn && s.layerItem ? [Object.assign({}, s.layerItem.item, { kind: 'marked' })] : [];
          plan.setUnderlay((on ? got.items : []).concat(s.underOn ? layers.flatMap((l) => l.items) : [], marked));
          if (!got) { replace(el); return; }
          const parts = [];
          const p = got.plan;
          if (got.items.length && p) {
            const name = [p.namn || p.name, p.beteckning && p.beteckning !== p.namn ? `(${p.beteckning})` : ''].filter(Boolean).join(' ');
            parts.push(h('span', { class: 'dm-help dm-xs', text: t(p.slag === 'oversiktsplan' ? 'model.plan.under.overview' : 'model.plan.under', { plan: name }) }));
            // A proposal under the storey is said to be one (F517 a).
            if (got.basis === 'forslag') parts.push(h('span', { class: 'dm-warn dm-xs', 'data-model-plan-proposal': '', text: t('model.plan.proposal') }));
          }
          if (controls) parts.push(...controls.shown());
          if ((got.items.length && p) || layers.length) parts.push(ui.button({ label: t((s.underOn ? 'model.plan.under.hide' : 'model.plan.under.show') + (got.items.length && p ? '' : '.layers')), size: 'sm', variant: 'ghost', title: t((s.underOn ? 'model.plan.under.hide' : 'model.plan.under.show') + (got.items.length && p ? '.tip' : '.layers.tip')), 'data-model-plan-under-toggle': '', onClick: () => { s.underOn = !s.underOn; show(); } }));
          if (controls) parts.push(controls.add());
          replace(el, ...parts.filter(Boolean));
        };
        s.underShow = () => show();
        show();
      }
      /** The meter measured again a moment after the last change of the draft, so that drawing a wall stays smooth. */
      function measureSoon() {
        clearTimeout(meterTimer);
        meterTimer = setTimeout(() => { measure().catch((err) => D.log('model-view', err)); }, 300);
      }
      /**
       * The building right meter under the plan (PLAN 25 step 8 P1 c, data/plan-meter): the model with the steps of the change
       * set (P-338: a shown preview's file, else the steps done here), its building area and height with the plan's limits, whether it stands on prickmark or off
       * kvartersmark, and the least distances to the plan's boundary and to prickmark. Measured as the card Pröva mot detaljplanen
       * measures, against the detailed plan or area regulations under the storey; without one the numbers stand without limits. A
       * model not on the map has no meter.
       */
      async function measure() {
        const el = meterEl; const mine = ++meterSeq;
        // The meter measures against Swedish plans and belongs to the Swedish package (data/country SCOPES).
        if (!el || !plan || !s.under || !D.require('data/country').shows('view:plan-meter')) { if (el) replace(el); return; }
        const p = s.under.plan;
        const planId = p && p.slag !== 'oversiktsplan' ? p.id : null;
        const cs = ai && ai.state && ai.state.changeset ? ai.state.changeset : { ops: [] };
        const id = ds.id; const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
        let got = null;
        try {
          const meter = await D.ensure(['kontrollera'], () => D.require('data/plan-meter'));
          got = await meter.measure(id, planId, { ops: cs.ops, candidate, steps: cs.ops.length, storeys: (s.planRead && s.planRead.storeys) || [] });
          if (mine !== meterSeq || el !== meterEl) return;
          // Steps only the core can do (P-338): the draft's numbers first, then the candidate's when Python runs already.
          if (got.left.length && D.has('ai/view-tools') && D.has('data/python-bridge') && D.require('data/python-bridge').bridge.state === 'ready') {
            showMeter(el, got, planId);
            const made = await D.require('ai/view-tools').candidateOf(id, {}, { changeset: cs });
            if (made && made.bytes && mine === meterSeq) got = await meter.measure(id, planId, { candidate: made.bytes, steps: made.steps });
          }
        } catch (err) { D.log('model-view', err); }
        if (mine === meterSeq && el === meterEl) showMeter(el, got, planId);
      }
      /** The meter's line: its numbers with the plan's limits, and which steps are counted. @param {any} el @param {any} got @param {string|null} planId */
      function showMeter(el, got, planId) {
        /** @type {any} */ (el)._dmMeter = got;
        if (!got) { replace(el); return; }
        const m = got.summary;
        const n = (v, d = 1) => i18n.formatNumber(Number(v) || 0, { maximumFractionDigits: d });
        const item = (key, text, failed) => h('span', { class: failed ? 'dm-error dm-xs' : 'dm-help dm-xs', ['data-model-plan-meter-' + key]: failed ? 'fail' : m[key] && m[key].status ? m[key].status : '', text });
        const items = [
          item('area', t(m.area.limit === null ? 'model.plan.meter.area' : 'model.plan.meter.area.limit', { value: n(m.area.value, 0), limit: n(m.area.limit, 0) }), m.area.status === 'fail'),
          item('height', t(m.height.limit === null ? 'model.plan.meter.height' : 'model.plan.meter.height.limit', { value: n(m.height.value), limit: n(m.height.limit) }), m.height.status === 'fail'),
          m.placed && m.placed !== 'ok' ? item('placed', t('model.plan.meter.placed.' + m.placed), m.placed !== 'nouse') : null,
          m.boundary !== null ? item('boundary', t('model.plan.meter.boundary', { value: n(m.boundary) }), false) : null,
          m.prick !== null && m.placed !== 'prick' ? item('prick', t('model.plan.meter.prick', { value: n(m.prick) }), false) : null,
        ];
        replace(el, h('strong', { class: 'dm-xs', text: t('model.plan.meter') }), ...items,
          h('span', { class: 'dm-help dm-xs', 'data-model-plan-meter-note': '', text: [planId ? '' : t('model.plan.meter.noplan'), got.drafted ? t('model.plan.meter.drafted', { n: got.drafted }) : '', got.left.length ? t('model.plan.meter.left', { n: got.left.length }) : ''].filter(Boolean).join(' ') }));
      }
      /**
       * Where the steps have moved elements of the file, for 3D (P-1021, data/wall-follow movers): the same map while the steps and the plan
       * are the same, null when nothing is moved. The storeys' plans are read first when they are not. @param {any[]} ops
       */
      function movesOf(ops) {
        const own = ops.filter((op) => /^((transform|rotate|mirror)_elements|flip_fill)$/.test(op.tool) || (op.tool === 'edit_element' && (op.start || op.end || op.thickness || op.through || op.straight))
          || (s.planRead && (op.tool === 'create_wall' || (op.tool === 'create_elements' && op.operation === 'create_wall')))); // One drawn cuts a wall of the file at a sharp corner (P-2506).
        if (!own.length) { moved3d = { read: null, key: '', moves: null, plan: null }; return null; }
        if (!s.planRead) { const id = ds.id; readPlanForSnapping().then(() => { if (ds && ds.id === id && s.planRead) drawDraft3d(); }); return null; }
        const key = JSON.stringify(own);
        if (moved3d.read !== s.planRead || moved3d.key !== key) {
          const follow = D.require('data/wall-follow'); const all = new Map(); const low = modelTools.levels().slice().sort((a, b) => a.elevation - b.elevation)[0]; const on = (st) => { const here = modelTools.levels().find((x) => x.plan === st); return (op) => !!here && (op.storey ? here.names.includes(op.storey) : here === low || (!!low && here.plan === low.plan)); }; // A mirror image in the storey's own plane is one in the model's too, turned twice the plane's angle.
          const turnIn = (turn, over, f) => { if (!over) return turn; const [c, k] = [Math.cos(2 * f.angle), Math.sin(2 * f.angle)]; return [c * turn[0] - k * turn[1], k * turn[0] + c * turn[1]]; };
          const at = (st) => { const f = olStorey.frameOf(st); for (const [id, x] of follow.movers(st, own, on(st))) all.set(Number(id), { turn: turnIn(x.turn, x.over, f), turnAt: x.turnAt ? (p) => turnIn(x.turnAt(olStorey.toPlan(f, p)), x.over, f) : undefined, over: x.over, at: (p) => { const q = x.at([...olStorey.toPlan(f, p), p[2] - f.origin[2]]); return olStorey.toWorld(f, q, q[2]); } }); return follow.applied(st, follow.wallsOf(st, own, () => false)); };
          const plan = Object.assign({}, s.planRead, { storeys: (s.planRead.storeys || []).map(at) });
          moved3d = { read: s.planRead, key, moves: all.size ? all : null, plan };
        }
        return moved3d.moves;
      }
      /** The layers of the file under another surface (P-2292): the same map of what is put away while the steps are the same. */
      let layers3d = /** @type {any} */ ({ key: '', on: null, from: null, moves: null, body: [] });
      /** The elements that such steps name by GlobalId, as the table has them; null for one it has not. */
      let guids3d = { id: '', known: /** @type {Map<string, number|null>} */ (new Map()), asked: /** @type {Set<string>} */ (new Set()) };
      /** @param {string} id the model's @param {string[]} names GlobalIds @returns {Promise<Map<string, number|null>>} */
      async function rowsNamed(id, names) {
        const out = new Map(names.map((x) => /** @type {[string, number|null]} */ ([x, null]))); const { engine } = await datasets.ensureOpen(id);
        for (let i = 0; i < names.length; i += 500) { const part = names.slice(i, i + 500); const res = await engine.exec(`select guid, id from data where guid in (${part.map(() => '?').join(', ')})`, part); for (const [guid, row] of res[0] ? res[0].values : []) out.set(String(guid), Number(row)); }
        return out;
      }
      /**
       * The layers of the file that the steps give another surface or thickness, with the file's own bodies put away (viz/draft-layers); null for none. A step that
       * names one by its GlobalId, as Rita om efter linjen, waits for the model's table, which tells which it is: a road's layers are in no storey's plan. @param {any[]} ops
       */
      function layersNow(ops) {
        const own = ops.filter((op) => op.tool === 'edit_surface_layer'); if (!own.length || !handle.meshes) { layers3d = { key: '', on: null, from: null, moves: null, body: [] }; return null; }
        const names = own.map((op) => String(op.id)).filter((x) => !/^\d+$/.test(x) && !/^new-\d+$/.test(x)); if (guids3d.id !== ds.id) guids3d = { id: ds.id, known: new Map(), asked: new Set() };
        const fresh = names.filter((x) => !guids3d.asked.has(x)); if (fresh.length) { const at = guids3d; for (const x of fresh) at.asked.add(x); void rowsNamed(at.id, fresh).then((got) => { for (const [guid, id] of got) at.known.set(guid, id); if (guids3d === at && ds && ds.id === at.id) drawDraft3d(); }).catch((err) => D.log('model-view', 'the layers named', err)); }
        if (names.some((x) => !guids3d.known.has(x))) return null;
        const from = moved3d.moves; const key = JSON.stringify(ops.filter((op) => /_(surface_layer|elements)$/.test(op.tool)));
        if (layers3d.key !== key || layers3d.on !== handle.meshes || layers3d.from !== from) {
          const draft = D.require('viz/draft-layers'); const { meshes } = handle; const found = guids3d.known;
          const idOf = (k) => { const id = /^\d+$/.test(String(k)) ? Number(k) : found.get(String(k)); return typeof id === 'number' && meshes.byElement.has(id) ? id : null; };
          const got = draft.layersOf(ops, { idOf, thicknessOf: (id) => draft.thicknessOf(meshes, id) }); layers3d = { key, on: meshes, from, moves: got.away.size ? new Map([...(from || []), ...got.away]) : from, body: got.body };
        }
        return layers3d;
      }
      /** The movements drawn in 3D, and the plan with the walls where they stand, for the handles at their ends. */
      let moved3d = /** @type {any} */ ({ read: null, key: '', moves: null, plan: null });
      /** The steps not in the drawing as light marks in 3D (P-40, viz/model-draft): all of them, or those after the candidate shown. */
      function drawDraft3d() {
        if (!handle || !handle.setDraft || !modelTools) return;
        const cs = ai && ai.state ? ai.state.changeset : null;
        const ops = cs ? cs.ops.slice(drawnCandidate ? drawnSteps : 0) : [];
        let marks = /** @type {any} */ (null);
        if (ops.length) {
          // What the steps make is drawn as solids too, with its doors, windows and roof (P-979).
          const types = typesNow(); const bodies = D.require('viz/draft-bodies'); const refs = new Set(ops.flatMap((x) => [x.ref].concat(x.refs || [])).filter(Boolean).map(String));
          const solid = bodies.bodiesOf(widened(cs.ops, types), { types, plans: modelTools.levels(), frameFor: modelTools.frameFor, fresh: (ref) => !drawnCandidate || (!!ref && refs.has(String(ref))), bent: (w) => !drawnCandidate || ops.some((op) => op.tool === 'edit_element' && op.through && [String(w.id), w.guid].includes(String(op.id))) });
          marks = Object.assign(modelDraft.marksOf(D.require('data/draft-moves').settled(D.require('data/wall-follow').grounded(widened(cs.ops, types), modelTools.levels()).slice(widened(cs.ops.slice(0, cs.ops.length - ops.length), types).length), setsOut().drawn()), modelTools.frameFor, solid.still), { body: solid.body, fill: solid.fill });
          if (solid.wait) bodies.ready().then(() => drawDraft3d()).catch((err) => D.log('model-view', 'roof draft', err));
        }
        const moves = movesOf(ops); if (moves) marks.moves = moves;
        const again = layersNow(ops); if (again) { marks.body = marks.body.concat(again.body); marks.moves = again.moves; }
        handle.setDraft(marks);
        // Of a model with nothing in it the steps are all there is to see (P-905): several at once, as a whole house, are framed when they
        // have come (they are laid one by one, in the same turn), and those laid while the view is away at once, for when it opens. One
        // wall after another leaves the view where it is.
        if (!ds || !handle.meshes || handle.meshes.stats.size || !handle.fitPoints) return;
        // A view out of sight has no size to be framed in: it is framed when it comes back (arrange).
        draftLate = !!host && host.hidden; if (draftLate) return;
        const seen = draftSeen.id === ds.id ? draftSeen.n : 0; const drawn = !!marks && marks.lines.length > 0;
        const hd = handle; const frame = () => { if (drawn) hd.fitPoints(marks.lines.flat()); };
        clearTimeout(draftFrame.timer);
        if (draftSeen.on !== hd || (host && !host.getClientRects().length)) { draftFrame.from = null; frame(); }
        else {
          if (draftFrame.from === null) draftFrame.from = seen;
          draftFrame.timer = setTimeout(() => { const from = draftFrame.from; draftFrame.from = null; if (handle === hd && from !== null && ops.length > from + 1) frame(); }, 0);
        }
        draftSeen = { id: ds.id, n: ops.length, on: hd };
        const none = host && host.querySelector('[data-model-nothing]');
        if (none && none.children.length === 1 && !failedText()) none.hidden = drawn;
      }
      /** The steps coming in one turn: how many there were before them, and the timer that frames them all. */
      const draftFrame = { timer: 0, from: /** @type {number|null} */ (null) };
      /** What the 3D view of an empty model framed last: the model, how many steps, and the view. */
      let draftLate = false; let draftSeen = { id: '', n: 0, on: /** @type {any} */ (null) };
      /**
       * The steps of the change set on the storey in plan, drawn in JS before the core previews them (phase 2 b, viz/ol-storey
       * `draftOf`): a wall along its axis as thick as given, a slab by its outline, a beam, a stud or a column by its footprint, a room
       * by its point and number. A shown preview has them in its candidate already, so then there is no draft.
       */
      function drawDraft() {
        drawDraft3d(); if (figures) figures.sync();
        if (!plan) return;
        const ops = !(s.preview && s.preview.bytes) && ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [];
        const storeys = (facts().storeys || []).filter((x) => x && x.name);
        const lowest = storeys.slice().sort((a, b) => (Number(a.elevation) || 0) - (Number(b.elevation) || 0))[0];
        // A grid (create_grid) is drafted on the storey it lies on or is referenced on; on a building or the site it waits for the preview.
        const on = (op) => op.here || (op.tool === 'create_grid' ? op.container === plan.name || (op.storeys || []).includes(plan.name) : (op.storey || (lowest && lowest.name)) === plan.name);
        // The site's steps (K5) lie in the project's plan, under every storey: existing buildings, property lines and cuts.
        // An element in a road or a bridge (P-763) is drawn in that one's own plan; in another plan than its own, a step's draft is put from
        // its own plane when either of the two is a facility.
        const homes = new Set((facts().facilities || []).map((x) => x.guid));
        const into = (op) => { const f = modelTools.frameFor(op.storey); const at = (p) => plan.toPlan(olStorey.toWorld(f, p)); return olStorey.draftOf(op).map((x) => Object.assign({}, x, ...['pts', 'part', 'outline', 'line', 'mark'].filter((k) => x[k]).map((k) => ({ [k]: x[k].map(at) })), x.point ? { point: at(x.point) } : {}, x.centre ? { centre: at(x.centre) } : {})); };
        // An analysis model's parts are not in the core's preview of the plan, so they are drawn with it too, on each storey they lie on.
        const levels = modelTools ? storeys.map((x) => modelTools.frameFor(x.name).origin[2]).filter(Number.isFinite) : []; const here = plan.frame.origin[2];
        const analysed = modelTools ? modelTools.analysisDraft(plan.toPlan, levels.some((z) => z < here - 0.01) ? here : -Infinity, Math.min(...levels.filter((z) => z > here + 0.01))) : [];
        // The walls the steps have moved, and those that follow them, lie where the core will put them (G17).
        const read = ops.length ? planStorey(s.planRead, s.plan) : null; const follow = D.require('data/wall-follow'); const others = ((s.planRead && s.planRead.storeys) || []).filter((x) => x !== read);
        const types = ops.length ? typesNow() : []; const steps = ops.length ? D.require('data/draft-moves').settled(follow.grounded(widened(ops, types), [{ plan: read, on }]), setsOut().drawn(), read, others).map(D.require('data/plan-moves').drawn) : [];
        const walls = read && read.guid ? [] : follow.wallsOf(read, ops.length ? widened(ops, types) : [], on, others);
        plan.setShaped(read && !read.guid ? follow.shaped(read, walls, ops) : null);
        plan.setLeaving(modelDraft.goingOf(ops));
        // The openings with their doors and windows, in the file's walls and in those drafted (G6).
        const holes = walls.filter((w) => !w.gone).flatMap((w) => w.opens.map((o) => D.require('viz/plan-marks').openingOf(o, w, types))).filter(Boolean);
        plan.setDraft(analysed.concat(holes, steps.some((op) => op.tool === 'create_wall') ? D.require('viz/draft-bodies').standing(walls) : [], steps.flatMap((op) => (modelTools && modelTools.lineDraft(op, plan.toPlan)) || (modelTools && op.storey && op.storey !== plan.name && (homes.has(op.storey) || homes.has(plan.name)) ? into(op) : on(op) || olStorey.SITE_TOOLS.includes(op.tool) ? olStorey.draftOf(op, plan.toPlan) : []))));
        if (plan.draftSeen()) plan.drewHere = true;
        syncEmpty();
        if (s.under) measureSoon();
      }
      /** The row of an empty storey: gone while something is drafted on it (G28), and while Hus ur mått, which draws the whole house, is in hand. */
      function syncEmpty() {
        const bareEl = /** @type {HTMLElement|null} */ (planHost && planHost.querySelector('[data-model-plan-empty]')); if (!bareEl || !plan) return;
        const some = Object.entries(plan.draftedKinds().counts).some(([k, n]) => n > 0 && k !== 'site' && k !== 'grid') || !!(modelTools && modelTools.state.tool === 'house');
        // The line comes back when the steps are undone, and the plan is held then too (P-1156). When they are approved it does not: the
        // storey is no longer empty, and the plan drawn anew takes the place this one had.
        if (!some && ai && ai.state && ai.state.approving) plan.settled = true;
        if (bareEl.hidden !== some && !plan.settled) plan.holdStill(() => { bareEl.hidden = some; });
      }
      /**
       * Länkade modeller (G8): the other models of the workspace chosen to be shown with this one, faint and not to be picked
       * (data/model-links); kept in the model's file as a viewing aid, so the model is not drawn again.
       */
      async function openLinks() {
        const links = D.require('data/model-links');
        const all = links.candidates(store.get().datasets || [], ds.id);
        const chosen = new Set(await links.read(ds.id));
        if (!all.length && !chosen.size) { ui.toast.show(t('model.links.none'), { kind: 'info' }); return; }
        /** Placera beside a point cloud, splats or a mesh that is drawn with the model (P-436). */
        const placeable = (d) => links.isMesh(d) && fedFiles.some((f) => f.slot && f.id === d.id);
        const body = (done) => h('div', { class: 'dm-stack-sm', 'data-model-links-dialog': '' },
          h('p', { class: 'dm-help dm-small', text: t('model.links.help', { n: links.MOST }) }),
          h('ul', { class: 'dm-plan-provisions' }, all.map((d) => h('li', { class: placeable(d) ? 'dm-row-wrap' : null, 'data-model-links-item': d.id },
            h('label', { class: 'dm-check' },
              h('input', { type: 'checkbox', checked: chosen.has(d.id) ? true : null, onchange: (ev) => { if (ev.target.checked) chosen.add(d.id); else chosen.delete(d.id); } }),
              h('span', { text: d.name })), placeable(d) ? ui.button({ label: t('linkplace.button'), icon: 'move', size: 'sm', variant: 'ghost', title: t('linkplace.button.tip', { name: d.name }), 'data-model-links-place': d.id, onClick: () => done({ place: d.id }) }) : null))));
        const ok = await ui.dialog.open({ title: t('model.links.title'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] });
        if (!ok) return;
        if (ok.place) { await placeLinked(ok.place); return; }
        const kept = await links.write(ds.id, [...chosen].filter((id) => all.some((d) => d.id === id)));
        // The links are drawn as part of the model (federation, B-199): the view is drawn again, and Struktur read again.
        s.fedHidden = new Set();
        if (s.colorBy === 'file' && !kept.length) s.colorBy = '';
        letGo();
        await drawIfc(++seq);
        s.structureRead = null; showStructure();
        renderInspector();
        ui.toast.show(t('model.links.saved', { n: kept.length }), { kind: 'ok' });
      }
      /** Placera: where a linked point cloud, splats or another mesh lies in the model (ui/bearbeta/link-place). @param {string} fid */
      async function placeLinked(fid) {
        const [links, dialog] = await D.ensure(['kontrollera'], () => [D.require('data/model-links'), D.require('ui/bearbeta/link-place')]);
        const f = fedFiles.find((x) => x.id === fid); const id = ds.id;
        if (!f) return;
        const [own, linked, places] = await Promise.all([draw.meshesOf(id, {}), links.meshesOf(fid), links.places(id)]);
        const place = await dialog.open({ name: f.name, place: places[fid] || null, base: f.base || null, box: linked.focus, host: draw.boundsOf(own) });
        if (place === undefined || !ds || ds.id !== id) return;
        await links.setPlace(id, fid, place);
        await redrawFederation();
      }
      /** The linked models placed origin to origin for a georeference only one side has, and those that could not be read, in toasts. */
      async function drawLinks() {
        // A link whose file is gone says so, and how it is let go; with the file in the trash it can also be taken back (G485).
        // Said once for the model and the same files, not at every opening (P-2884): the panel for linked files still says it.
        const lost = s.fedLost || []; s.fedLost = []; const same = lost.map((x) => x.id + (x.name ? '' : '!')).sort().join(' ');
        if (lost.length && lostSaid.get(ds.id) !== same) {
          lostSaid.set(ds.id, same);
          const id = ds.id; const inTrash = lost.filter((x) => x.name).map((x) => x.name); const gone = lost.length - inTrash.length;
          ui.toast.show([inTrash.length ? t('model.links.trashed', { n: inTrash.length, names: i18n.listOf(inTrash) }) : '', gone ? t('model.links.gone', { n: gone }) : ''].filter(Boolean).join(' '), { kind: 'warn', timeout: 10000,
            action: { label: t('model.links.drop', { n: lost.length }), onClick: () => quietly((async () => {
              const links = D.require('data/model-links'); const away = new Set(lost.map((x) => x.id));
              await links.write(id, (await links.read(id)).filter((x) => !away.has(x)));
              if (ds && ds.id === id) await redrawFederation();
            })()) } });
        }
        // As BIMcollab Zoom does, a georeference only one of two models has is left aside: they lie origin to origin, and the
        // person is told so.
        if (s.fedMixed.length) ui.toast.show(t('model.federation.placed.mixed.toast', { names: i18n.listOf(s.fedMixed) }), { kind: 'info' });
        s.fedMixed = [];
        if (!s.fedMissing.length) return;
        ui.toast.show(t('model.links.missing', { names: i18n.listOf(s.fedMissing) }), { kind: 'info' });
        s.fedMissing = [];
      }
      /** The model's own triangles while its linked files are drawn with it, else null: its facts are of it alone (G456). @type {number|null} */ let ownTriangles = null;
      /**
       * Federation (B-199): the model's meshes and its linked models' as one (viz/model-draw federate), each link in the slot its place
       * in the model's file gives it; null without links or when none could be read. `fedFiles` names the files drawn.
       * @param {Uint8Array|null} candidate a preview's file drawn instead of the model's @param {AbortSignal} signal @param {any} [left] what a part opened leaves out
       */
      async function federatedMeshes(candidate, signal, left = null) {
        ownTriangles = null;
        const links = D.require('data/model-links');
        const ids = await links.read(ds.id);
        s.fedLost = [];
        if (!ids.length) { s.fedMissing = []; s.fedMixed = []; fedFiles = []; return null; }
        // Each link lies where both models' georeference puts it, else origin to origin (data/model-links placedFiles).
        const previewOf = (slot) => (!slot ? candidate || null : (s.filePreviews.get(slot) || {}).bytes || null);
        const placed = await links.placedFiles(ds.id, { bytesOf: previewOf });
        const files = [placed[0]]; const given = await links.places(ds.id);
        const parts = []; const missing = []; const mixed = [];
        for (const f of placed.slice(1)) {
          const there = await datasets.get(f.id);
          if (!there || there.trashed) { s.fedLost.push({ id: f.id, name: there ? there.name : '' }); continue; }
          try {
            const pv = previewOf(f.slot);
            const m = pv ? await draw.meshesOf(f.id, { bytes: pv, signal }) : await links.meshesOf(f.id, { signal });
            if (m) {
              const meta = await datasets.get(f.id); const at = f.placed.matrix || !links.isMesh(meta) ? null : links.meshShift(meta, await draw.meshesOf(ds.id, { bytes: candidate || null, quick: true, signal, left }), m);
              if (at) f.placed = Object.assign({}, f.placed, { why: '', matrix: at });
              f.base = f.placed.matrix;
              if (given[f.id] && links.isMesh(meta)) f.placed = Object.assign({}, f.placed, { how: 'origin', why: 'moved', matrix: links.movedMatrix(f.base, given[f.id]) });
              if (f.placed.why === 'mixed') mixed.push(f.name);
              parts.push({ slot: f.slot, id: f.id, meshes: m, geo: f.placed.matrix });
              files.push(f);
            } else missing.push(f.name);
          } catch (err) { if (signal.aborted) throw err; D.log('model-view', err); missing.push(f.name); }
        }
        if (!s.fedLost.length) lostSaid.delete(ds.id);
        s.fedMissing = missing; s.fedMixed = mixed;
        fedFiles = parts.length ? files : [];
        if (!parts.length) return null;
        const own = await draw.meshesOf(ds.id, { bytes: candidate || null, quick: true, signal, left });
        ownTriangles = own ? own.triangles : null;
        return draw.federate(own, parts);
      }
      /** The file an element is in, by its federated id. @param {number} id */
      const fileOf = (id) => fedFiles.find((f) => f.slot === fed.split(id).slot) || null;
      /**
       * Wholes and their parts (ui/bearbeta/whole-mode, P-944 to P-947): going into one and out, and what is done with them. Made with the
       * first element looked at, and kept with the view. @returns {any}
       */
      let wholeMode = /** @type {any} */ (null);
      function wholes() {
        if (!wholeMode) wholeMode = D.require('ui/bearbeta/whole-mode').create({ look: looking, key: () => (ds && !isDxf() ? ds.id : null), read: structuresRead, load: structuresNow, may: mayHaveWholes, refOf: stepName,
          chosen: () => (recordOnly() ? [] : s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : []).map(Number),
          choose: (ids) => { s.structureOwn = null; s.structureOwnNode = null; return markMany(ids); }, add: toolStep, form: openStructureNew, busy: () => !!(modelTools && modelTools.state.tool), quiet: () => s.object.open, focus: () => { const el = viewEl(); if (el) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); } },
          pane: () => (slots ? slots.center.querySelector('[data-model-pane]') : null), words: () => (ai ? ai.lastWords() : Promise.resolve('')), alike: () => { const src = shownFile(); return !src || isDxf() || facts().geometry === 'server' ? null : { key: src.key, read: () => flatFacts(true) }; }, changed: () => { renderInspector(); if (modelTools) modelTools.render(); },
          show: (ids, inside) => { if (s.object.open) { if (inside !== null) quietly(objects().open(inside)); return; } showOnly(shownNow.own, shownNow.opts); if (plan) plan.setWithin(inside, ids); }, log: (err) => D.require('ui/overlays').failed(shell, err) });
        return wholeMode;
      }
      /**
       * What the file shown says for Upprepa lägenhet and Uppdatera lika (P-2446): the structures, the walls' own words (data/ifc-details wallfacts),
       * the zones with their rooms and what the rooms contain; with `shapes` every storey's plan and each part's place and shape too. @param {boolean} [shapes]
       */
      async function flatFacts(shapes = false) {
        const src = shownFile(); if (!src || isDxf() || facts().geometry === 'server') return null;
        const [read, said] = await Promise.all([structuresNow(), D.require('data/ifc-step').details('wallfacts', src.key, src.bytes), readPlanForSnapping()]); if (!read) return null;
        const zones = new Map(); const inRoom = new Map(); const is = (/** @type {any} */ id, /** @type {RegExp} */ re) => !!read.nodes[id] && re.test(read.nodes[id].c);
        for (const [z, r] of read.structures.zones || []) if (is(z, /^IfcZone$/i) && is(r, /^IfcSpace$/i)) { if (!zones.has(z)) zones.set(z, { id: z, name: read.nodes[z].n || '', rooms: [] }); zones.get(z).rooms.push(r); }
        for (const [p, c] of read.structures.spatial || []) if (is(p, /^IfcSpace$/i)) inRoom.set(c, p);
        const out = { read, nodes: read.nodes, zones: [...zones.values()], inRoom, walls: said.walls, hands: said.hands, types: said.types }; if (!shapes) return out;
        const like = await D.require('data/ifc-step').details('likeness', src.key, src.bytes); const bytes = await src.bytes(); return s.planRead && bytes ? Object.assign(out, { plan: s.planRead, like, shapes: await D.require('data/ifc-step').shapes(bytes) }) : null;
      }
      /** Objekt was asked for by the tabs before the model was drawn. */ let objectAsked = false; /** An object that another mode asked for, with Vad fattas unfolded. */ let objectWanted = /** @type {number|null} */ (null);
      /** Objekt (ui/bearbeta/object-view, P-2638): one object by itself, in the 3D view and the plan there are. @returns {any} */
      let objectView = /** @type {any} */ (null); let typeView = /** @type {any} */ (null); let ownPlaced = /** @type {any} */ (null);
      /** Whether Objekt shows an object with the rest of the model away: the measures to what stands beside it are not shown then. */ let byItself = false;
      /** What Objekt shows alone, or null. @returns {number[]|null} */
      const alone = () => (objectView ? objectView.visible() : null);
      /** The elements drawn faintly in plan beside it, or null: all of them. */
      const faintBeside = () => { const x = objectView.faint(); return x === true ? null : x; };
      /** The part that the tabs mark: Objekt lies over the 3D view or the plan it is shown in. */
      const shownPart = () => (s.object.open ? 'object' : s.view);
      /** From STEP, the graph or both views to one that Objekt can show in. */
      function wideAway() { if (s.view === 'step' || s.view === 'graph') setView('3d'); else if (both()) setView(s.half); }
      /** The file whose types Objekt has had read: Placera is offered for those that a tool sets out. */ let typesFor = '';
      function typesHere() {
        const at = ds ? ds.id + ':' + (ds.updatedAt || '') : ''; if (!at || !s.object.open || typesFor === at) return; typesFor = at;
        quietly(D.ensure(['ai']).then(loadModelTypes).then(() => { if (!objectView || !s.object.open || typesFor !== at) return; objectView.draw(); return renderInspector(); }));
      }
      function openObject(/** @type {number} */ id) { if (shell.closeSheets) shell.closeSheets(); wideAway(); quietly(objects().open(id)); }
      function objects() {
        if (!objectView) objectView = D.require('ui/bearbeta/object-view').create({ state: () => s.object, read: structuresRead, load: structuresNow, whole: wholes,
          chosen: () => (recordOnly() ? [] : s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : []).map(Number),
          choose: (ids) => { s.structureOwn = null; s.structureOwnNode = null; return markMany(ids); },
          layers: async (id) => { const src = shownFile(); if (!src || fed.isLinked(id)) return []; const got = await ifcStep.shape(src.key, src.bytes, id); return (got && got.layerRows) || []; },
          drawn: (id) => !!handle && handle.meshes.byElement.has(id),
          typeShape: (type) => { if (type === null && !typeView) return Promise.resolve([]); if (!typeView) typeView = D.require('ui/bearbeta/object-type').create({ host: () => (handle ? host : null), file: shownFile, guid: (id) => String((structureNodes[id] || {}).g || ''), parts: (id) => { const read = structuresRead(); return read ? D.require('data/object-parts').typesWithin(read.typeParts, id) : []; }, log: (err) => D.log('object-type', err) }); return typeView.show(type).then((/** @type {any} */ rows) => { drawOrigin(); return rows; }); },
          clear: () => { if (shell.closeSheets) shell.closeSheets(); },
          show: () => { typesHere(); const beside = !!alone() && objectView.faint() !== true; if (beside !== byItself) { byItself = beside; if (modelTools) modelTools.render(); } showOnly(shownNow.own, shownNow.opts); quietly(ownPlacement()); if (handle) handle.setOwnColours(alone(), s.object.id); if (plan) { const ids = alone(); if (ids) plan.setWithin(s.object.id, ids, faintBeside()); else plan.setWithin(wholeMode ? wholeMode.inside() : null, wholeMode ? wholeMode.visible() : null); } },
          fit: () => { const ids = alone(); if (!ids || !ids.length) return; if (onPlan()) quietly(objectInPlan(ids)); else if (handle) handle.fit(ids); },
          flat: () => onPlan(), setFlat: (on) => { if (!on) { void showPlan(''); const own = alone(); if (handle && own && own.length) handle.fit(own); objects().draw(); return; } const ids = alone(); if (ids && ids.length) quietly(objectInPlan(ids)); },
          back: () => objects().leave(), changed: () => { syncTabs(); renderInspector(); }, left: () => { if (options.onLeft) options.onLeft(); },
          busy: () => !!(modelTools && modelTools.state.tool), pane: () => (slots ? slots.center.querySelector('[data-model-pane]') : null), focus: () => { const el = viewEl(); if (el) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); } },
          // Only what can be used on what is shown: Redigera form on a part without parts of its own, Sammansättning on one that may have them.
          tools: () => (looking() ? [] : [['shape', s.object.id !== null && !wholes().isWhole(s.object.id)], ['assembly', true], ['layerparts', !D.require('ui/bearbeta/form-tools').MISSING.includes('layerparts') && /^Ifc(Wall|Slab)/.test(String((structureNodes[s.object.id] || {}).c || ''))]].filter(([, may]) => may && modelTools).map(([name]) => modelTools.menuItem(name)).filter((x) => !x.disabled && x.onSelect).map((x) => Object.assign(x, { tip: x.hint })).concat([{ id: 'new-type', label: t('object.new.layers'), icon: 'plus', tip: t('model.typemaker.open.tip'), onSelect: () => typeForm(null) }])),
          editType: (id) => { const c = String((structureNodes[id] || {}).c || ''); return !looking() && EDITABLE_TYPE.test(c) ? () => typeForm(id) : null; },
          makeType: (id) => (looking() ? null : makeTypeOf(id)), followType: (id, name) => (looking() ? null : followTypeOf(id, name)), splitType: (id, name, back) => (looking() ? null : splitTypeOf(id, name, back)), newType: () => (looking() ? null : beginType), waiting: waitingTypes, madeOf: (ref) => { for (const [id, made] of madeRefs ? madeRefs.ids : []) if (String(made) === ref && structureNodes[id]) return Number(id); return null; }, showTypes: () => { if (shell && shell.showPanel) shell.showPanel('left'); }, bare: isBare, giveForm: (id, name) => (looking() ? null : giveFormOf(id, name)), drawForm: (id, name) => (looking() ? null : drawFormOf(id, name)), changeClass: (id, name) => (looking() ? null : classOfType(id, name)), placeType: (id) => (looking() ? null : placeTypeOf(id)), log: (err) => D.require('ui/overlays').failed(shell, err) });
        return objectView;
      }
      /** The classes of types that Redigera typ (ui/bearbeta/type-maker) takes. */ const EDITABLE_TYPE = /^Ifc(Wall|Slab|Roof|Covering|Column|Beam|Member|Footing|PipeSegment|DuctSegment|CableCarrierSegment|CableSegment)Type$/i;
      /** A tool's fields are in the inspector, but under the view in a narrow window, where the inspector would lie over it and take the first click. */
      const toolInSight = () => { if (narrow()) shell.closeSheets(); else shell.showInspector(); };
      /** What Gör till typ makes no type of: places, features and marks; a wall and a slab by themselves keep a shape of their own. */ const NO_TYPE = /^Ifc(Opening\w*|Space|SpatialZone|External\w*|Virtual\w*|Voiding\w*|Projection\w*|Surface\w*|Building|BuildingStorey|Site|Project|Grid|Annotation|\w*Port|Bridge\w*|Road\w*|Railway\w*|Facility\w*|Marine\w*)$/;
      /** Gör till typ on an object of the model (P-2635): the tool with it taken and its name; `off` says why not. @param {number} id @returns {{run: () => void, off: string}|null} */
      function makeTypeOf(id) {
        const node = structureNodes[id]; const cls = String((node || {}).c || ''); if (!node || !node.x || NO_TYPE.test(cls) || (/^Ifc(Wall|Slab)/.test(cls) && !wholes().isWhole(id))) return null;
        const ref = stepName(id); if (ref === null) return null; const old = /^IFC2X3/i.test(String(facts().schema || '')) && wholes().isWhole(id);
        return { off: old ? t('object.totype.old') : '', run: () => withTools((tools) => { toolInSight(); tools.typeOf(ref, String(node.n || '')); }, 'model-tool:totype') };
      }
      /** Uppdatera typen on an occurrence of a type made of parts (P-2636): what follows is told, and then it is a step. @param {number} id @param {string} name the type's @returns {(() => void)|null} */
      function followTypeOf(id, name) {
        const has = D.has('ai/write-tools') ? D.require('ai/write-tools').has('update_type_from_element') : false; const ref = stepName(id); if (!has || !ds || ref === null) return null; const of = ds.id;
        return () => quietly((async () => {
          const cs = ai && ai.state ? ai.state.changeset : null; const steps = cs && cs.ops.length ? D.require('ai/write-tools').toModel(cs) : [];
          if (!(await D.require('ui/bearbeta/type-follow').ask({ name, pending: steps.length > 0, read: () => D.require('data/ifc-ops').typeFollowOf(of, ref, steps) })) || !ds || ds.id !== of) return;
          const done = await toolAdd('update_type_from_element', { id: ref }); if (done && done.error) shell.ctx.ui.toast(done.error, { kind: 'error' });
        })());
      }
      /** What a type's update from a library does, told before it is a step (P-2640). @param {{guid: string, name: string|null}} type @param {string} library @returns {Promise<boolean>} */
      async function askUpdate(type, library) {
        if (!ds) return false; const of = ds.id; const cs = ai && ai.state ? ai.state.changeset : null; const steps = cs && cs.ops.length ? D.require('ai/write-tools').toModel(cs) : [];
        return D.require('ui/bearbeta/type-update').ask({ name: type.name || t('model.types.unnamed'), library: D.require('data/type-library').nameOf(library), pending: steps.length > 0, read: () => D.require('data/ifc-ops').libraryUpdateOf(of, type.guid, library, steps) });
      }
      /** Dela upp i delar on a door or window type, or Rita som en form on one made of parts (P-2641): what follows is told, and then it is a step. @param {number} id @param {string} name @param {boolean} back @returns {(() => void)|null} */
      function splitTypeOf(id, name, back) {
        const fills = D.require('ui/bearbeta/fill-parts'); const tool = back ? 'parts_to_fill' : 'fill_to_parts'; const ref = stepName(id);
        if (!ds || ref === null || !fills.takes((structureNodes[id] || {}).c) || !D.has('ai/write-tools') || !D.require('ai/write-tools').has(tool)) return null; const of = ds.id;
        return () => quietly((async () => {
          const cs = ai && ai.state ? ai.state.changeset : null; const steps = cs && cs.ops.length ? D.require('ai/write-tools').toModel(cs) : [];
          const said = await fills.ask({ name, back, pending: steps.length > 0, read: () => D.require('data/ifc-ops').fillSplitOf(of, ref, steps) }); if (!said || !ds || ds.id !== of) return;
          const done = await toolAdd(tool, Object.assign({ type: ref }, said.lose ? { lose: true } : {})); if (done && done.error) shell.ctx.ui.toast(done.error, { kind: 'error' });
        })());
      }
      const stepsNow = () => { const cs = ai && ai.state ? ai.state.changeset : null; return cs && cs.ops.length ? D.require('ai/write-tools').toModel(cs) : []; };
      const opsNow = () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []); const may = (/** @type {string} */ tool) => D.has('ai/write-tools') && D.require('ai/write-tools').has(tool);
      /** A step of Objekt's into the change set; what refuses it is said. @param {string} tool @param {any} args @returns {Promise<any>} */
      async function objectStep(tool, args) { const done = await toolAdd(tool, args); if (done && done.error) shell.ctx.ui.toast(done.error, { kind: 'error' }); if (objectView && s.object.open) { objectView.draw(); renderInspector(); } return done; }
      /** Whether a step gives a type its form. */ const givesForm = (/** @type {any} */ op) => op.tool === 'update_type_from_element' || op.tool === 'set_type_solids';
      /** The types begun by steps that no preview has drawn yet: they are not in the structures, and are told from the steps (P-2706). */
      function waitingTypes() {
        const drawn = s.preview && madeRefs && ai && ai.state && ai.state.changeset === madeRefs.of ? new Set(Array.from(madeRefs.ids.values(), String)) : new Set(); const ops = opsNow();
        return ops.filter((/** @type {any} */ op) => op.tool === 'create_type' && !drawn.has(String(op.ref))).map((/** @type {any} */ op) => {
          let cls = op.ifc_class || ''; for (const x of ops) if (x.tool === 'change_class' && (x.ids || []).some((/** @type {any} */ i) => String(i) === String(op.ref))) cls = x.ifc_class;
          return { ref: String(op.ref), name: String(op.name || ''), cls: cls ? cls.replace(/Type$/, '') + 'Type' : 'IfcBuildingElementProxyType', formed: ops.some((/** @type {any} */ x) => givesForm(x) && String(x.type) === String(op.ref)) }; });
      }
      /** The types without a form that waiting steps do not give one: the model's and the change set's. @returns {Array<{ref: number|string, name: string, cls: string}>} */
      function bareList() {
        const given = new Set(opsNow().filter((/** @type {any} */ op) => givesForm(op) && op.type).map((/** @type {any} */ op) => String(op.type))); const out = waitingTypes().filter((x) => !given.has(x.ref));
        if (bareTypes.size || opsNow().some((/** @type {any} */ op) => op.tool === 'create_type')) for (const [id, node] of Object.entries(structureNodes)) if (/Type$/.test(String((node || {}).c || '')) && isBare(Number(id))) out.push({ ref: /** @type {any} */ (stepName(Number(id))), name: String(node.n || node.c), cls: node.c });
        return out;
      }
      /** Whether a type is one begun before it is drawn: no form, and nothing is of it, as many programs leave types whose objects have their own. @param {number} id */
      const isBare = (id) => noForm(id) && !(objectView && objectView.occurs(id));
      /** Whether a type has no form. @param {number} id */
      function noForm(id) {
        const node = structureNodes[id]; const ref = node ? stepName(id) : null; if (ref === null) return false; const ops = opsNow();
        if (ops.some((/** @type {any} */ op) => givesForm(op) && String(op.type) === String(ref))) return false;
        return typeof ref === 'string' ? ops.some((/** @type {any} */ op) => op.tool === 'create_type' && String(op.ref) === ref) : bareTypes.has(String(node.g || ''));
      }
      /** Ny typ (P-2706): a name and a class, or none yet, and it is a step. */
      function beginType() {
        const of = ds ? ds.id : ''; quietly((async () => {
          await D.ensure(['ai', 'model-new']); const said = await D.require('ui/bearbeta/type-new').ask({ schema: String(facts().schema || '') }); if (!said || !ds || ds.id !== of) return;
          await objectStep('create_type', { name: said.name, ifc_class: said.cls });
          // In a narrow window Ändringar came over the object panel, where the new type is drawn: the type is shown, and the step waits as before.
          if (s.object.open) { if (narrowQuery && narrowQuery.matches) shell.closeSheets(); objects().typesInSight((waitingTypes().filter((x) => x.name === said.name).pop() || {}).ref); }
        })());
      }
      /** Ändra klass on a type, by its id or by the ref of a step that begins it. @param {number|string} id @param {string} name @returns {(() => void)|null} */
      function classOfType(id, name) {
        const wait = typeof id === 'string' ? waitingTypes().find((x) => x.ref === id) : null; const ref = typeof id === 'string' ? id : stepName(id); const cls = wait ? wait.cls : String((structureNodes[id] || {}).c || '');
        if (!ds || ref === null || !/Type$/.test(cls) || D.require('data/object-parts').PLACE_TYPE.test(cls) || !may('change_class')) return null; const of = ds.id; const now = /^IfcBuildingElementProxy/.test(cls) ? '' : cls;
        return () => quietly((async () => {
          const said = await D.require('ui/bearbeta/type-new').ask({ schema: String(facts().schema || ''), name, cls: now }); if (!said || !ds || ds.id !== of || (said.cls || '') === now.replace(/Type$/, '')) return;
          await objectStep('change_class', { ids: [ref], ifc_class: said.cls || 'IfcBuildingElementProxy' });
        })());
      }
      /** Ge en typ formen (P-2706): an object without a type gives a type without a form its own, after what follows is told. @param {number} id @param {string} name @returns {(() => void)|null} */
      function giveFormOf(id, name) {
        const node = structureNodes[id]; const ref = node && node.x && !NO_TYPE.test(String(node.c || '')) ? stepName(id) : null; if (!ds || ref === null || !may('create_type') || !bareList().length) return null; const of = ds.id;
        return () => quietly((async () => {
          const list = bareList(); let type = String(list[0].ref); const steps = stepsNow(); const taken = () => /** @type {any} */ (list.find((x) => String(x.ref) === type)); const words = D.require('ui/thing-words');
          const told = (/** @type {any} */ got, /** @type {boolean} */ pending) => (got.refused ? D.require('ui/bearbeta/type-follow').told(got, pending) : [t('object.form.' + (got.form || 'shape')), got.follow ? t('object.form.also', { n: got.follow }) : '', (got.untied || []).length ? t('object.form.own', { n: got.untied.length }) : '', pending ? t('object.follow.pending') : ''].filter(Boolean).map((text) => D.require('ui/base').h('p', { text })));
          const over = (/** @type {() => void} */ again) => { const el = /** @type {any} */ (D.require('ui/base').h('dm-select', { label: t('object.form.type'), 'data-object-form-type': '' })); el.options = list.map((x) => ({ value: String(x.ref), label: `${x.name} (${words.classWord(x.cls.replace(/Type$/, ''))})` })); el.value = type; el.addEventListener('change', () => { type = String(el.value); again(); }); return el; };
          if (!(await D.require('ui/bearbeta/type-follow').ask({ name, pending: steps.length > 0, told, over, title: t('object.form.title', { name }), go: t('object.form.go'), read: () => D.require('data/ifc-ops').typeFollowOf(of, ref, steps, taken().ref) })) || !ds || ds.id !== of) return;
          await objectStep('update_type_from_element', { id: ref, type: taken().ref });
        })());
      }
      /** Rita form (P-2639): a type's bodies drawn on faces of one's choice, then a step; a type of the change set is given by its ref. Walls, slabs and coverings are drawn by their layers and have Redigera typ. @param {number|string} id @param {string} name @returns {(() => void)|null} */
      function drawFormOf(id, name) {
        const waits = typeof id === 'string'; const cls = waits ? '' : String((structureNodes[id] || {}).c || ''); const ref = waits ? id : stepName(id);
        if (!ds || ref === null || /^Ifc(Door|Window|Space|SpatialZone)\w*(Type|Style)$/.test(cls) || (/^Ifc(Wall|Slab|Covering)/.test(cls) && !isBare(Number(id))) || !may('set_type_solids')) return null; const of = ds.id;
        return () => quietly((async () => {
          const steps = stepsNow(); const solids = await D.require('ui/bearbeta/type-solids').open({ name, pending: steps.length > 0, read: () => D.require('data/ifc-ops').typeSolidsOf(of, ref, steps) });
          if (!solids || !ds || ds.id !== of) return; const done = await objectStep('set_type_solids', { type: ref, solids }); if (done && done.error) return;
          // The view stays on the type drawn: it is shown at once, or when the preview has it.
          if (s.object.open && objectView && ds && ds.id === of) { if (waits) objectView.awaitType(ref); else if (s.object.type !== id && objectView.lone() === null && s.object.id === null) quietly(objectView.openType(id)); }
        })());
      }
      /** Flytta nollpunkten (P-2707) of what Objekt shows: the type's, when the object has one with a form; told first, then a step. @param {number} id @returns {((to: any) => void)|null} */
      function moveOriginOf(id) {
        const x = objectView ? objectView.typeOf(id) : null; const one = x !== null && !noForm(x) ? x : id; const ref = structureNodes[one] ? stepName(one) : null; if (looking() || !ds || ref === null || !may('move_origin')) return null; const of = ds.id;
        return (to) => quietly((async () => {
          const steps = stepsNow(); let point = /** @type {number[]|null} */ (null); const name = String(structureNodes[one].n || structureNodes[one].c);
          const said = await D.require('ui/bearbeta/type-follow').ask({ name, pending: steps.length > 0, title: t('object.origin.move.title', { name }), reading: t('object.origin.move.reading'), go: t('object.origin.move.go'), told: (got, pending) => D.require('ui/bearbeta/object-origin').told(got, to.place, pending),
            read: async () => { const got = await D.require('data/ifc-ops').originFactsOf(of, ref, to, steps); point = got.point || null; return got; } });
          if (!said || !point || !ds || ds.id !== of) return; await objectStep('move_origin', Object.assign({ id: ref, point }, to.xAxis ? { x_axis: to.xAxis } : {}));
        })());
      }
      /** Placera on a type of the model or the change set (P-2635): back in the model, with the tool that sets it out. @param {number} id @returns {(() => void)|null} */
      function placeTypeOf(id) {
        const node = structureNodes[id]; if (!node) return null; const ref = stepName(id); const name = typeof ref === 'string' ? ref : String(node.g || ''); const cls = String(node.c || '').replace(/(Type|Style)$/, '');
        const kind = D.has('data/type-library') ? D.require('data/type-library').kindOf({ ifcClass: String(node.c || ''), predefinedType: node.p || null }) : null;
        const at = setsOut().list().find((/** @type {any} */ x) => x.ref === name) || modelTypes.concat(typesNow()).find((/** @type {any} */ x) => x.ref === name); if (!at) return null;
        const type = { ref: name, cls, kind, placed: at.placed === true }; if (!modelTools || !modelTools.placingTool(type)) return null;
        return () => { objects().leave(); withTools((tools) => { toolInSight(); tools.placeType(type); }, 'model-tool:placetype'); };
      }
      /** Ny typ, or Redigera typ on the type given, in the inspector; the form names a type by its GlobalId, or by its ref in the change set. @param {number|null} id */
      function typeForm(id) {
        const ref = id === null ? null : stepName(id); const name = id === null ? null : typeof ref === 'string' ? ref : String((structureNodes[id] || {}).g || '');
        withTools((tools) => { shell.showInspector(); Promise.resolve(renderInspector()).then(() => tools.openType(name)); });
      }
      /** Objektets nollpunkt (P-2707) for what Objekt shows, the object or a type by itself. */ let originPart = /** @type {any} */ (null); let shapeKnown = /** @type {any} */ (null);
      /** The change set whose first steps the file drawn holds already, as its preview. @type {{of: any, steps: number}|null} */ let drawnWith = null; const heldBy = (/** @type {any} */ p) => (p && p.bytes && p.refs ? { of: p.refs.of, steps: Number(p.steps) || 0 } : null); /** The object's placement in the file drawn, and whether its shape lies in it as in its type. */ let ownRead = /** @type {any} */ (null); let ownStill = true;
      /**
       * Where the steps that wait and are not drawn yet put the origin of what Objekt shows (P-2725): the type's, when the object has one with a form.
       * @param {number} id @returns {any} the place in the coordinates it has in the file drawn, null when none moves it
       */
      function originMoved(id) {
        const x = objectView ? objectView.typeOf(id) : null; const one = x !== null && !noForm(x) ? x : id; const ops = opsNow(); if (!ops.some((/** @type {any} */ op) => op.tool === 'move_origin')) return null;
        const has = drawnWith && ai && drawnWith.of === ai.state.changeset ? drawnWith.steps : 0;
        return D.require('data/object-origin').movedBy(ops.slice(has), [String(stepName(one)), String((structureNodes[one] || {}).g || '')]);
      }
      /** Draws it anew. @returns {number[]|null} where the origin is proposed to lie, for the 3D view to mark */
      function drawOrigin() {
        if (!originPart) return null; const type = objectView ? objectView.lone() : null; const id = type === null ? s.object.id : type; const cls = String((structureNodes[id] || {}).c || '');
        const moved = id === null ? null : originMoved(Number(id)); if (typeView) typeView.at(type === null ? null : moved); const known = type === null && moved && ownStill && shapeKnown ? Object.assign({}, shapeKnown, { axis: shapeKnown.axis ? D.require('data/object-origin').pointIn(moved, shapeKnown.axis) : null, up: ownPlaced ? ownPlaced.z : shapeKnown.up }) : shapeKnown;
        const box = type !== null ? (typeView ? typeView.box() : null) : ownPlaced && handle ? handle.boundsAlong(alone() || [], ownPlaced) : null;
        const better = originPart.draw({ id, cls, box, known: type !== null ? {} : ownPlaced ? known || {} : null, move: id === null ? null : moveOriginOf(Number(id)), waiting: !moved ? '' : type !== null || ownStill ? 'shown' : 'unseen', far: farOrigin }); if (type !== null && typeView && box) { typeView.mark(better); if (typeView.far() !== farOrigin) { farOrigin = !farOrigin; return drawOrigin(); } }
        return better;
      }
      /** Whether the origin lies outside the picture, so that the inspector offers to show it. */ let farOrigin = false;
      /** Lays the object in its own placement in the 3D view, with the place proposed for its origin. */
      function layOwn() { if (!handle) return; handle.setOwnPlacement(ownPlaced, alone(), drawOrigin()); const far = !!ownPlaced && handle.originFar(alone() || []); if (far !== farOrigin) { farOrigin = far; drawOrigin(); } }
      const seeOrigin = () => { if (objectView && objectView.lone() !== null) { if (typeView) typeView.see(); } else if (handle && alone()) handle.fit(alone(), undefined, undefined, true); };
      function originSection() {
        const type = s.object.open && objectView ? objectView.lone() : null; const id = s.object.open && objectView && !isDxf() ? (type === null ? s.object.id : type) : null; if (id === null || fed.isLinked(Number(id))) return null;
        const first = !originPart; if (first) originPart = D.require('ui/bearbeta/object-origin').create({ changed: () => { if (objectView && objectView.lone() === null && ownPlaced) layOwn(); else drawOrigin(); }, see: seeOrigin }); if (first && type === null && ownPlaced) layOwn(); else drawOrigin();
        return section('origin', t('object.origin'), false, [originPart.el]);
      }
      /** The object shown by itself in its own placement: its axes at its origin, and the views along them; the model's again without one. */
      async function ownPlacement() {
        const id = s.object.open ? s.object.id : null; const src = shownFile(); const laid = (/** @type {any} */ own) => { ownRead = own; const moved = own && ownStill && id !== null ? originMoved(id) : null; ownPlaced = moved ? D.require('data/object-origin').within(own, moved) : own; if (handle) layOwn(); else drawOrigin(); if (plan) plan.setOwnTurn(ownPlaced); };
        if (id === null || !src || fed.isLinked(id)) { if (ownRead) laid(null); else if (objectView && objectView.lone() !== null) drawOrigin(); return; }
        let got = null; try { got = await ifcStep.shape(src.key, src.bytes, id); } catch (err) { D.log('model-view', 'own placement', err); }
        if (s.object.open && s.object.id === id) { ownStill = !got || !got.items.some((/** @type {any} */ x) => x.kind === 'mapped' && !x.still); shapeKnown = got && got.placement ? { overall: got.overall ? [got.overall.width, got.overall.height] : null, axis: got.axis && got.axis.pts.length ? got.axis.pts[0] : null, up: got.placement.z } : null; laid((got && got.placement) || null); }
      }
      /** Objekt in plan: the storey where it, or a part of it, is drawn. @param {number[]} ids */
      async function objectInPlan(ids) {
        const has = new Set(ids.map(Number)); const draws = (/** @type {any} */ st) => (st.axes || []).concat(st.outlines || []).some((/** @type {any} */ x) => has.has(Number(x.id)) || has.has(Number(x.whole)));
        const now = s.plan ? planStorey(s.planRead, s.plan) : null;
        if (!now || !draws(now)) {
          await readPlanForSnapping(); if (!s.object.open || !slots) return;
          const st = plansRead().find(draws); if (!st) { ui.toast.show(t('object.2d.none'), { kind: 'info' }); if (s.plan) { void showPlan(''); if (handle) handle.fit(ids); } objects().draw(); return; }
          await showPlan(keyOfPlan(st));
        }
        if (plan && s.object.open) { if (ownPlaced) plan.setOwnTurn(ownPlaced); plan.fit(ids); objects().draw(); }
      }
      /** The structures of the file drawn when they are read, else null. */
      const structuresRead = () => (s.structureRead && !s.structureRead.loading && !s.structureRead.error && !structureStale() ? s.structureRead : null);
      /** The structures read for the file drawn, by Struktur or for this; null when they cannot be. @returns {Promise<any>} */
      async function structuresNow() {
        for (let i = 0; i < 3 && ds && !isDxf(); i++) {
          if (structureStale()) s.structureRead = null;
          if (!s.structureRead) readStructures();
          await structureReading;
          if (!structureStale()) return structuresRead();
        }
        return null;
      }
      /** What the structures were last read from for the further storeys, so that a reading that failed is not tried again. */ let furtherFrom = /** @type {any} */ (null);
      /**
       * The storeys and other spatial elements an element belongs to beside its own (P-971), by name, once the structures are read;
       * they are read for it when the file, or the preview's steps, has such a relationship. @param {number} id @returns {string[]}
       */
      function furtherOf(id) {
        if (isDxf() || facts().geometry === 'server') return [];
        const read = structuresRead(); if (read) return D.require('data/model-structure').furtherNames(read, id);
        const from = structureSource(); if (!hasFurther() || furtherFrom === from) return [];
        furtherFrom = from; quietly(structuresNow().then((got) => { if (got) renderInspector(); }));
        return [];
      }
      /** Whether the file drawn, or the preview's steps, says that something belongs to further storeys. */
      const hasFurther = () => !isDxf() && facts().geometry !== 'server' && ((facts().types || []).some((x) => /^IfcRelReferencedInSpatialStructure$/i.test(String(x.name))) || !!(s.preview && ai && ai.state && ai.state.changeset.ops.some((op) => op.tool === 'reference_elements')));
      /**
       * What belongs to each storey and stands on another, by the storey's name (P-1242, P-1308), read once for each file that says any:
       * when the model is drawn, or in a very large one when the filter asks. The filter Våning and its numbers follow then.
       */
      const beyond = { from: /** @type {any} */ (null), by: /** @type {Map<string, number[]>|null} */ (null) }; let storeyFilter = /** @type {any} */ (null);
      function readFurther() {
        if (!ds || !hasFurther()) return;
        const id = ds.id; const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null; const from = candidate || `${id}:${ds.updatedAt || ''}`; if (beyond.from === from) return;
        beyond.from = from; beyond.by = null;
        quietly((async () => {
          const bytes = candidate || ((await model.original(id)) || {}).bytes; if (!bytes) return;
          const by = await D.require('data/model-structure').readFurther(bytes); if (!ds || ds.id !== id || beyond.from !== from) return;
          beyond.by = by; await countStoreys(); if (s.filter.vaning && !s.isolated && furtherIn(s.filter.vaning).length) await filterNow();
        })());
      }
      /** The elements that belong to the storey named and stand on another. @param {string} name @returns {number[]} */
      function furtherIn(name) { readFurther(); return (hasFurther() && beyond.by && beyond.by.get(name)) || []; }
      /** The filter Våning's numbers with what stands on other storeys, which is said beside. */
      async function countStoreys() {
        const el = storeyFilter; const id = ds && ds.id; if (!el || !beyond.by || !beyond.by.size) return;
        const { engine } = await datasets.ensureOpen(id); const more = new Map();
        for (const [name, ids] of beyond.by) { const r = await engine.exec(`select count(*) from data where id in (${ids.join(', ')}) and coalesce(vaning, '') <> ?`, [name]); more.set(name, r[0] ? Number(r[0].values[0][0]) : 0); }
        if (el !== storeyFilter || !ds || ds.id !== id) return;
        const counts = new Map((facts().storeys || []).map((x) => [x.name, x.count || 0])); const now = s.filter.vaning;
        el.options = el.options.map((o) => (more.get(o.value) ? { value: o.value, label: t('model.filter.storey.further', { name: o.value, n: i18n.formatNumber(counts.get(o.value) + more.get(o.value)), m: i18n.formatNumber(more.get(o.value)) }) } : o)); el.value = now;
      }
      /** The classes that are wholes by themselves, and the steps that make one: with none of them, or in a very large model, nothing is read for it. */
      const WHOLES = /^Ifc(ElementAssembly|Roof|Stair|Ramp|CurtainWall|Pavement|WallElementedCase|SlabElementedCase)$/i;
      const mayHaveWholes = () => !isDxf() && facts().geometry !== 'server' && !(Number(ds && ds.rowCount) > 60000) && ((facts().types || []).some((x) => WHOLES.test(String(x.name)))
        || !!(s.preview && s.preview.bytes && ai && ai.state && ai.state.changeset.ops.some((op) => /assembl|_roof|_stair|curtain|wall_framing/.test(op.tool) || op.part_of)));
      /** The refs of what the change set makes, by the ids of its last preview; its first step tells it from a later one. @type {{of: any, first: any, ids: Map<number, string>, made: number[]}|null} */ let madeRefs = null;
      /** How a step names an element: its id, the ref of one that the change set makes, null for a part that has none of its own. @param {number} id */
      function stepName(id) {
        const mine = madeRefs && ai && ai.state && ai.state.changeset === madeRefs.of && madeRefs.first && ai.state.changeset.ops[0] === madeRefs.first ? madeRefs : null;
        return !mine || !mine.made.includes(Number(id)) ? Number(id) : mine.ids.get(Number(id)) || null;
      }
      /** toolAdd for the panels that make elements: what is made gets the status chosen for what is drawn, as with the tools (P-2545). @type {any} */
      const addDrawn = (name, given) => {
        const status = D.require('data/draw-status'); const at = { status: drawnAs.status, schema: String(facts().schema || ''), typeOf: (/** @type {any} */ id) => (Number.isFinite(Number(id)) ? classOf(Number(id)) : '') };
        const args = status.stepArgs(name, given, at); const out = toolAdd(name, args) || {};
        const standing = status.follow(name, args, out, at);
        addDrawn.also = !!standing && !(toolAdd('set_status', standing) || {}).error;
        return out;
      };
      /** The same for Element av valfri klass: inside a whole what is made becomes a part of it, as with the tools. @type {any} */
      const addWithin = (name, args) => {
        const out = addDrawn(name, args); const at = wholeMode && wholeMode.inside() !== null ? stepName(wholeMode.inside()) : null;
        addWithin.also = !out.error && at !== null && name === 'create_element' && !!out.ref && !['part_of', 'nested_in', 'host'].some((k) => args && args[k]);
        // How many steps the element last made has given, for the one who has to take it back.
        if (!out.error) addWithin.steps = name === 'create_element' ? 1 : addWithin.steps + 1;
        if (addDrawn.also) addWithin.steps += 1;
        if (addWithin.also) { addWithin.steps += 1; const p = toolAdd('add_to_assembly', { whole: at, ids: [out.ref], move: null }) || {}; if (p.error) { addWithin.also = false; addWithin.steps -= 1; ui.toast.show(D.require('ai/core-words').wordsOf(String(p.error)), { kind: 'error' }); } }
        return out;
      };
      addWithin.steps = 0;
      /** Struktur's reading with what the change set makes named by its refs, for the steps of the forms. */
      function namedRead(read) {
        if (!read.nodes || !madeRefs || !madeRefs.made.some((id) => stepName(id) !== id)) return read;
        const nodes = Object.assign({}, read.nodes);
        for (const id of madeRefs.made) { const ref = stepName(id); if (nodes[id] && typeof ref === 'string') nodes[id] = Object.assign({}, nodes[id], { g: ref }); }
        return Object.assign({}, read, { nodes });
      }
      /**
       * What the 3D view shows of a federation: the model's elements a filter or an isolation leaves (all with none), and the linked
       * files' elements, without the files hidden. Without links, the model's as given. @param {number[]|null} own
       */
      function fedVisible(own) {
        if (!fedMeshes) return own;
        if (!own && !s.fedHidden.size && !s.filter.party) return null;
        const party = s.filter.party ? partyNamer() : null;
        const out = [];
        if (!s.fedHidden.has(0)) { if (own) out.push(...own); else for (const id of fedMeshes.byElement.keys()) if (!fed.isLinked(id)) out.push(id); }
        for (const id of fedMeshes.byElement.keys()) if (fed.isLinked(id) && !putAway.has(id) && !s.fedHidden.has(fed.split(id).slot) && (!party || party(id) === s.filter.party)) out.push(id);
        return out;
      }
      /** The 3D view shows only these of the model's elements (null: all), and the linked files shown. */
      function showOnly(own, opts) {
        shownNow = { own, opts };
        if (!handle) return;
        // Inside a whole its parts are drawn as they are and the rest see-through, whatever else would narrow the view.
        const object = alone(); const within = object || (wholeMode ? wholeMode.visible() : null);
        const off = hiddenNow(); const gone = (dayState && dayState.hidden.length) || off.size || putAway.size ? new Set([...(dayState ? dayState.hidden : []), ...off, ...putAway]) : null;
        const left = gone ? (own || [...handle.meshes.byElement.keys()].filter((id) => !fed.isLinked(id))).filter((id) => !gone.has(id)) : own;
        D.require('data/shown').set(ds.id, left);
        if (within) handle.setVisible(within, { ghost: object ? objectView.faint() : true }); else if (systemOnly && systemOnly.length && !left) handle.setVisible(systemOnly, { ghost: true }); else handle.setVisible(fedVisible(left), opts);
      }
      /** Tidplan's day in 3D: what does not stand hidden, what is worked on coloured; null the view as the filter and Färga efter have it. */
      function applyDay(state) {
        if (!state && !dayState) return;
        dayState = state;
        if (!handle) return;
        showOnly(shownNow.own, shownNow.opts);
        if (!state && s.preview && s.preview.colors) handle.setColors(s.preview.colors); else applyColors().catch((err) => D.log('model-view', err));
      }
      /** The chosen task's fields in Tidplan, or null. */
      const taskFields = () => (strip && strip.view.task ? strip.view.task() : null);
      /** The strip's top edge, that it is dragged by: the height is kept for Tidplan and Kostnader alike (G327). @param {HTMLElement} el */
      function stripSplit(el) {
        el.prepend(h('dm-splitter', { for: 'strip', 'aria-label': t('model.strip.split') }));
        idb.getSetting(STRIP_SETTING, null).then((x) => { if (typeof x === 'number' && x > 0) el.style.setProperty('--dm-strip-own-h', x + 'px'); }).catch((err) => D.log('model-view', 'strip', err));
        el.addEventListener('dm-resize', (e) => {
          const d = /** @type {CustomEvent} */ (e).detail; if (!d || d.side !== 'strip') return;
          (d.width === null ? idb.deleteSetting(STRIP_SETTING) : idb.setSetting(STRIP_SETTING, d.width)).catch((err) => D.log('model-view', 'strip', err));
        });
      }
      /** Tidplan, Kostnader, Loggbok, Åk längs linje or Film mellan vyer opened in the strip under the view, or closed; one at a time. @param {'schedule4d'|'costs5d'|'logbook'|'linedrive'|'viewfilm'} kind */
      function toggleStrip(kind) {
        const was = strip && strip.kind; const fields = !!taskFields();
        closeStrip(); syncHead(); if (fields) renderInspector();
        if (was === kind) return;
        D.ensure(['ai'], () => {
          if (!slots || !ds || strip) return;
          const id = ds.id;
          const allSteps = (kind) => (steps, from) => { const out = session('change').addSteps(steps, from === 'file' ? { from: kind } : {}); dropSession(); renderInspector(); return Promise.resolve(out); };
          const same = { name: () => (ds ? ds.name : ''), leadTo: (/** @type {any} */ made) => ({ label: t('align.open'), onClick: () => { D.require('data/open-in').open(ctx, made.id); } }), folder: () => (ds && ds.folder) || '', origin: () => [id], onClose: () => { const fields = !!taskFields(); closeStrip(); syncHead(); if (fields) renderInspector(); },
            add: toolStep, ops: () => (ai && ai.state ? ai.state.changeset.ops : []), picked: () => (s.picked.length ? s.picked : s.selected ? [s.selected] : []).map(Number).filter((x) => !fed.isLinked(x)),
            locked: (x) => (stepColors().some((g) => g.kind === 'added' && g.ids.includes(x.id)) ? t('step.edit.new') : null),
            mark: (ids) => { s.stack = ids.map((x) => ({ id: x, point: null })); s.stackFrom = 'similar'; s.picked = ids.slice(); void quietly(selectElement(ids.length ? ids[ids.length - 1] : null, 'list')); },
            choose: (x, ids) => { void quietly(chooseObject(x.id, { c: kind === 'costs5d' ? 'IfcCostItem' : 'IfcTask', n: x.name, g: x.guid }).then(() => { const on = ids.length ? ids : [x.id]; if (handle) handle.select(on, { fit: false }); if (plan) plan.select(on); })); } };
          const in3d = () => (handle && ((!s.plan && s.view === '3d') || both()) ? handle : null);
          const camera = () => Object.assign(same, { view: in3d, over: () => { const c = host && host.querySelector('.dm-model-canvas'); return c ? /** @type {HTMLElement} */ (c.parentElement) : null; }, drawn: () => (in3d() || (!s.plan && s.view === '3d') || both() ? drawn() : Promise.resolve(true)) });
          strip = { kind, view: kind === 'linedrive' ? D.require('ui/bearbeta/line-drive-view').create(camera())
            : kind === 'viewfilm' ? D.require('ui/bearbeta/view-film-view').create(Object.assign(camera(), { datasetId: () => id, showView: (/** @type {any} */ v) => showSavedView(v, true), keep: scene.keep }))
            : kind === 'schedule4d'
            ? D.require('ui/bearbeta/schedule-view').create(Object.assign(same, { onDay: applyDay, coming: opsToCome, still: () => (handle && ((!s.plan && s.view === '3d') || both()) ? handle.still() : null), drawn: () => ((!s.plan && s.view === '3d') || both() ? drawn() : Promise.resolve(true)), datasetId: () => id, addAll: allSteps('schedule'), fields: () => { renderInspector(); },
              make: () => { if (!phasesPanel) togglePhases(); } }))
            : kind === 'logbook' ? D.require('ui/bearbeta/logbook-view').create(Object.assign(same, { ctx, datasetId: () => id, coming: opsToCome, addAll: allSteps('') })) : D.require('ui/bearbeta/costs-view').create(Object.assign(same, { quantities: (ids) => (s.preview && s.preview.bytes ? D.require('data/model-costs').quantitiesIn(s.preview.bytes, ids) : model.quantitiesOf(id, ids)), wholes: (ids) => D.require('analysis/element-quantities').wholesOf(id, { measure: true, among: ids }), coming: opsToCome, addAll: allSteps('costs'), elements: async () => { const standing = D.require('data/element-standing'); const [rows, there] = await Promise.all([model.rowsOf(id, "select id, typ, typnamn, namn from data where kategori = 'byggdel'"), datasets.ensureOpen(id).then((d) => standing.among(standing.askOf(d.engine), ['EXISTING']))]); return rows.map((r) => (there.has(Number(r.id)) ? Object.assign({ status: 'EXISTING' }, r) : r)); } })) };
          const pane = slots.center.querySelector('[data-model-pane]');
          if (kind !== 'linedrive' && kind !== 'viewfilm') stripSplit(strip.view.el);
          D.require('ui/basic').showErrors(strip.view.el); if (pane) pane.insertBefore(strip.view.el, dockEl && dockEl.parentElement === pane ? dockEl : barEl);
          feedStrip(); syncHead(); if (logAsked && kind === 'logbook') strip.view.compose(true); logAsked = false; if (logPart && kind === 'logbook') strip.view.lead(logPart); logPart = '';
        }).catch((err) => { logAsked = false; logPart = ''; ctx.shell.partFailed(err); });
      }
      /** Element av valfri klass in the inspector (P-615), on the storey shown in plan; its steps go into Ändringar whole. */
      function toggleAnyClass() {
        if (anyClass) { closeAnyClass(); dropSession(); renderInspector(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || anyClass) return;
          // One tool at a time: the one at work lets go, its form and its line with it.
          if (modelTools && modelTools.state.tool) modelTools.use('');
          anyClass = D.require('ui/bearbeta/any-class').create({ schema: facts().schema || null, storeys: () => storeyKeys().concat(plannedStoreys()), storey: s.plan || '', view: worked,
            frame: (key) => { const made = plannedStoreys().find((x) => x.key === key); if (made) return made.frame; const k = storeyKeys().find((x) => x.key === key); return D.require('ui/bearbeta/model-tools').frameOf((facts().storeys || []).find((x) => k && Number(x.id) === k.id)); },
            add: addWithin, undo: () => { for (; addWithin.steps > 0; addWithin.steps--) toolAdd('manage_changeset', { action: 'remove_last' }); }, containers: async () => {
              // The facilities and their parts (IFC 4.3), which an element may belong to instead of a storey (P-82).
              if (!/^IFC4X3/i.test(String(facts().schema || ''))) return [];
              const nodes = Object.values((await loadStructures()).nodes || {});
              return nodes.filter((n) => n && n.g && /^Ifc(Facility|Bridge|Road|Railway|MarineFacility|FacilityPart|FacilityPartCommon|BridgePart|RoadPart|RailwayPart|MarinePart)$/.test(String(n.c))).map((n) => ({ key: String(n.g), name: `${n.n || t('model.unnamed')} (${n.c})` }));
            }, onDone: () => renderInspector() });
          renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Projektets grund in the inspector (P-78): the units, the contexts and the schema, its changes steps in Ändringar. */
      function toggleBasis() {
        if (basisPanel) { closeBasis(); dropSession(); renderInspector(); return; }
        D.ensure(['ai'], () => {
          if (!slots || !ds || basisPanel) return;
          basisPanel = D.require('ui/bearbeta/basis-panel').create(ctx, { add: toolStep, ops: () => (ai && ai.state ? ai.state.changeset.ops : []), name: () => (ds ? ds.name : ''),
            canEdit: (id) => (stepColors().some((g) => g.kind === 'added' && g.ids.includes(Number(id))) ? t('step.edit.new') : null) });
          feedStrip(); renderInspector();
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** The change set's steps not yet in the file shown: all, or those after the ones a preview's candidate has. */
      function opsToCome() { return ai && ai.state && ai.state.changeset ? ai.state.changeset.ops.slice(s.preview && s.preview.bytes ? Number(s.preview.steps) || 0 : 0) : []; }
      /** The steps of a proposal sent from here, in the app's words, while its change set is still the open one; else null. @param {string} guid */
      function ownSteps(guid) {
        const st = ai && ai.state; const sent = st && st.proposed;
        return sent && !sent.past && String(sent.guid) === guid ? st.changeset.ops.map((op) => ai.stepText(op)) : null;
      }
      /** The strip and Projektets grund given the file shown: the preview's candidate when one is drawn, else the model's own. */
      function feedStrip() {
        if ((!strip && !basisPanel) || !ds) return;
        const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null; const id = ds.id;
        for (const x of [strip && strip.view, basisPanel]) if (x) x.show(candidate || id + ':' + (ds.updatedAt || ''), async () => candidate || ((await model.original(id)) || {}).bytes || null).catch((err) => D.log('model-view', 'strip', err));
      }
      /** Färg efter fil: each file in a colour of the palette, in turn. */
      function fileColors() {
        if (!fedMeshes) return [];
        const palette = D.require('viz/theme').tokens().palette;
        const by = new Map(fedFiles.map((f) => [f.slot, []]));
        for (const id of fedMeshes.byElement.keys()) { const list = by.get(fed.split(id).slot); if (list) list.push(id); }
        return fedFiles.map((f, i) => ({ name: f.name, color: palette[i % palette.length], ids: by.get(f.slot) || [] }));
      }
      /** A file shown or hidden in the 3D view (Filer in the inspector). @param {number} slot @param {boolean} on */
      async function showFile(slot, on) {
        if (on) s.fedHidden.delete(slot); else s.fedHidden.add(slot);
        drawLinkedPlan().catch((err) => D.log('model-view', 'linked plan', err));
        const where = whereSql();
        let own = null;
        if (s.isolated) own = s.isolated.filter((id) => !fed.isLinked(id));
        else if (where) { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); own = res[0] ? res[0].values.map((r) => Number(r[0])) : []; }
        showOnly(own, where || s.isolated ? { ghost: !!s.filter.ghost } : undefined);
        if (findingMarks) void findingMarks.load(false);
      }
      /** Filer (federation): the files drawn, each shown or hidden, and Öppna for a linked one. */
      function filesPart() {
        if (!fedMeshes || fedFiles.length < 2) return null;
        const colors = s.colorBy === 'file' ? fileColors() : [];
        return h('div', { class: 'dm-stack-xs', 'data-model-files': String(fedFiles.length) }, h('h4', { title: t('model.federation.files.tip'), text: t('model.federation.files') }),
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.federation.merge'), icon: 'combine', size: 'sm', variant: 'ghost', title: t('model.federation.merge.tip'), 'data-model-files-merge': '',
            onClick: () => { mergeFiles().catch((err) => D.require('ui/overlays').failed(shell, err)); } }),
            ui.button({ label: t('coord.title'), icon: 'save', size: 'sm', variant: 'ghost', title: t('coord.tip'), 'data-model-files-coordination': '', onClick: () => toggleCoordinating() })),
          h('ul', { class: 'dm-plan-provisions' }, fedFiles.map((f, i) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: f.name, 'data-model-file': String(f.slot) }));
            sw.checked = !s.fedHidden.has(f.slot);
            sw.addEventListener('change', () => { showFile(f.slot, sw.checked).catch((err) => D.require('ui/overlays').failed(null, err)); });
            const swatch = colors[i] ? h('span', { class: 'dm-legend-swatch' }) : null;
            if (swatch) swatch.style.background = colors[i].color;
            return h('li', { class: 'dm-row-wrap' }, swatch, sw, f.slot ? ui.button({ label: t('model.federation.open'), icon: 'external-link', size: 'sm', variant: 'ghost', title: t('model.federation.open.tip', { name: f.name }), 'data-model-file-open': String(f.slot),
              onClick: () => ctx.store.set({ selectedId: f.id }) }) : null, placedLine(f));
          })));
      }
      /** How a file of the federation is placed (data/federation placeLink), as a short line with the rule in its tip. @param {any} f */
      function placedLine(f) {
        const p = f.placed;
        if (!p) return null;
        return h('span', { class: 'dm-help dm-small', 'data-model-file-placed': p.how + (p.why ? ':' + p.why : ''), 'data-tip': t('model.federation.placed.tip'), tabindex: '0', text: t('model.federation.placed.' + fed.placedKey(f), { crs: p.crs || '' }) });
      }
      /**
       * Slå ihop till en fil (federation step 3, B-199): the model and its linked models as one IFC file in a new model dataset, by
       * the core's merge_models in Python (started here, on the person's press); a GlobalId the files hold with different content
       * gets a new one, or the model's or the link's is kept, as chosen. The models themselves do not change. The dialog says first
       * where each file lands (data/federation mergePlan): by both files' map conversions, and when those cannot tell only origin to
       * origin is offered, as a choice of its own (P-469).
       */
      async function mergeFiles() {
        if (!ds || fedFiles.length < 2) return;
        // A point cloud has no IFC file to join (P-353).
        const linkedMeta = await Promise.all(fedFiles.map((f) => datasets.get(f.id))); const files = fedFiles.filter((_f, i) => !D.require('data/model-links').isMesh(linkedMeta[i]));
        if (files.length < 2) { ui.toast.show(t('model.federation.merge.none'), { kind: 'info' }); return; }
        const choice = /** @type {any} */ (h('dm-select', { label: t('model.federation.merge.guid'), title: t('model.federation.merge.guid.tip'), 'data-model-merge-guid': '' }));
        choice.options = ['new', 'base', 'other'].map((v) => ({ value: v, label: t('model.federation.merge.guid.' + v) }));
        choice.value = 'new';
        const body = h('div', { class: 'dm-stack-sm', 'data-model-merge-dialog': '' }, h('p', { class: 'dm-help dm-small', text: t('model.federation.merge.help', { names: i18n.listOf(files.map((f) => f.name)) }) }));
        // Read already by the 3D view, but for a large file changed since.
        let stopped = true;
        const where = await ui.dialog.waiting({ title: t('model.federation.merge'), label: t('model.federation.merge.reading') }, async (signal, onProgress) => {
          const got = await D.require('data/model-links').georefOf(ds.id, { signal, onProgress });
          stopped = false;
          return got;
        });
        if (stopped) return;
        const plan = fed.mergePlan(where && where.host, where ? where.links.map((l) => l.diagnosis) : []);
        const lineOf = (l, i) => {
          const values = { name: where.links[i].name, host: files[0].name, own: l.own, other: l.other, distance: i18n.formatNumber(l.distance, { maximumFractionDigits: 1 }), rotation: i18n.formatNumber(l.rotation, { maximumFractionDigits: 2 }) };
          const text = [t(l.how === 'refuse' ? 'model.federation.merge.why.' + l.why : 'model.federation.merge.how.' + l.how, values)];
          if (l.far) text.push(t('model.federation.merge.far'));
          if (l.unknown) text.push(t('model.federation.merge.unknown'));
          return h('li', { class: (l.how === 'refuse' || l.far || l.unknown ? 'dm-warn' : 'dm-help') + ' dm-small', 'data-model-merge-place': l.how + (l.why ? ':' + l.why : ''), text: text.join(' ') });
        };
        if (plan.links.length) body.append(h('ul', { class: 'dm-stack-xs' }, ...plan.links.map(lineOf)));
        if (plan.refused) body.append(h('p', { class: 'dm-warn dm-small', 'data-model-merge-refused': '', text: t('model.federation.merge.refused') }));
        if (plan.keeps) body.append(h('p', { class: 'dm-help dm-small', 'data-model-merge-keeps': '', text: t('model.federation.merge.keeps', { host: files[0].name }) }));
        else if (plan.refused) body.append(h('p', { class: 'dm-help dm-small', 'data-model-merge-keeps': 'none', text: t('model.federation.merge.keeps.none') }));
        // Off at first: a merged type or material takes the model's GlobalId, so a later version of the linked file no longer matches.
        const named = /** @type {any} */ (h('dm-switch', { label: t('model.federation.merge.named'), title: t('model.federation.merge.named.tip'), 'data-model-merge-named': '' }));
        body.append(choice, named, h('p', { class: 'dm-help dm-small', text: t('model.federation.merge.named.help') }));
        /** @type {any[]} */ const actions = [{ label: t('common.cancel'), value: null }];
        if (plan.refused || plan.moved) actions.push({ label: t('model.federation.merge.origin'), value: 'origin' });
        if (!plan.refused) actions.push({ label: t('model.federation.merge.run'), variant: 'primary', value: 'map', primary: true });
        const placement = await ui.dialog.open({ title: t('model.federation.merge'), body, actions });
        if (!placement) return;
        const bytesOf = async (id) => { const f = await model.original(id); if (!f || !f.bytes) throw new Error(t('model.structure.nofile')); return f.bytes; };
        const base = await bytesOf(files[0].id);
        const others = [];
        for (const f of files.slice(1)) others.push(await bytesOf(f.id));
        const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
        // Told while it is worked on, and taken away then: it would lie over the question that follows.
        const merged = async (/** @type {boolean} */ units) => { const busy = ui.toast.show(t('model.federation.merge.busy'), { kind: 'info', timeout: 0 }); try { return await (units ? bridge.runIfcMerge(base, others, choice.value, placement, !!named.checked, true) : bridge.runIfcMerge(base, others, choice.value, placement, !!named.checked)); } finally { busy.remove(); } };
        let out = await merged(false);
        // A file that names no unit of a kind cannot be converted: said with its name, to be read in peace (G703).
        if (out.code === 'units' && await D.require('ui/bearbeta/merge-report').unitless(ctx, out.error, files.map((f) => f.name))) return;
        // Other units than the model's (core 1.77.0): converted in the new file, when the person says so.
        if (out.code === 'units') {
          const n = Number((/\bmodel (\d+)/.exec(out.error || '') || [])[1]) || 1;
          if (!(await ui.dialog.confirm(t('model.federation.merge.units', { name: (files[n] || files[1]).name, host: files[0].name }), { title: t('model.federation.merge'), okLabel: t('model.federation.merge.units.run') }))) return;
          out = await merged(true);
          if (out.code === 'units' && await D.require('ui/bearbeta/merge-report').unitless(ctx, out.error, files.map((f) => f.name))) return;
        }
        // What only the core sees (a placement along an alignment) in the app's words too; the file is named by its number in the message.
        const why = /^georef_(missing|crs|vertical|scale|operation|wcs|placement)$/.exec(out.code || '');
        if (why) {
          const n = Number((/\bmodel (\d+)/.exec(out.error || '') || [])[1]) || 1;
          const at = where ? where.links.findIndex((l) => l.id === (files[n] || files[1]).id) : -1;
          // The core compares the systems' names, the plan what they stand for: the same one written two ways is refused only there.
          const spelled = (why[1] === 'crs' || why[1] === 'vertical') && at >= 0 && plan.links[at].how !== 'refuse';
          const key = spelled ? 'spelled' : why[1] !== 'missing' ? why[1] : /the base has none/.test(out.error || '') ? 'missing.host' : 'missing.link';
          const said = (d) => (d && d.placement && d.placement[why[1]]) || '–';
          throw Object.assign(new Error(t('model.federation.merge.why.' + key, { name: (files[n] || files[1]).name, host: files[0].name, own: said(where && where.host), other: said(at >= 0 && where.links[at].diagnosis) }) + ' ' + t('model.federation.merge.refused')), { plain: true });
        }
        if (!out.ok || !out.bytes) throw Object.assign(new Error(await D.require('ui/bearbeta/merge-report').refusal(out)), { plain: true });
        // What the files relate that the merged one does not is said before the model is made (P-1911).
        const report = D.require('ui/bearbeta/merge-report'); const linked = files.slice(1).map((f) => f.name);
        const lost = report.lost(out.report, linked, files[0].name);
        if (lost && (await ui.dialog.open({ title: t('model.federation.merge'), body: lost, actions: [{ label: t('common.cancel'), value: null }, { label: t('model.federation.merge.lost.run'), variant: 'primary', value: 'run', primary: true }] })) !== 'run') return;
        const name = t('model.federation.merge.name', { name: ds.name });
        const made = await D.require('io/import').run(new File([out.bytes], name + '.ifc'), { format: 'model' }, null, name);
        const inputs = (out.report && out.report.inputs) || [];
        const sum = (k) => inputs.reduce((n, x) => n + (Number(x[k]) || 0), 0);
        ui.toast.show(t('model.federation.merge.done', { name, products: i18n.formatNumber(sum('products_added')), merged: i18n.formatNumber(sum('objects_merged')), renewed: i18n.formatNumber(sum('global_ids_renewed')) }), { kind: 'ok' });
        const told = report.create(out.report, linked, files[0].name);
        if (told) void ui.dialog.open({ title: name, body: told, actions: [{ label: t('common.close'), value: null, primary: true }] });
        if (made && made.id) ctx.store.set({ selectedId: made.id });
        return made;
      }
      /**
       * A linked file's element in the inspector (federation, B-199): what it is, where it is from, its measures, properties and
       * quantities, read from its own model; it is changed there. @param {any} e the element's row, with its federated id
       */
      async function linkedSelected(e) {
        const file = fileOf(e.id);
        const local = fed.split(e.id).id;
        const out = [h('p', { class: 'dm-help dm-small', 'data-model-linked-element': file ? String(file.slot) : '', text: t('model.federation.from', { name: file ? file.name : '' }) }),
          h('h4', { 'data-model-kind': 'attributes', text: t('model.kind.attributes') }), kv([
            { label: t('model.field.class'), value: e.typ }, e.namn ? { label: t('model.col.namn'), value: e.namn } : null,
            e.beskrivning ? { label: t('model.field.description'), value: e.beskrivning } : null, e.objekttyp ? { label: t('model.col.objekttyp'), value: e.objekttyp } : null,
            e.tagg ? { label: t(PLACES.test(e.typ) ? 'record.attr.LongName' : 'model.col.tagg'), value: e.tagg } : null, e.guid ? { label: t('model.field.guid'), value: e.guid } : null,
            e.typnamn ? { label: t('model.field.type'), value: e.typnamn } : null, e.vaning ? { label: t('model.col.vaning'), value: e.vaning } : null,
            e.material ? { label: t('model.col.material'), value: e.material } : null,
          ].slice(e.own && !looking() ? 99 : 0)), e.own && !looking() ? recordPart(e) : null].filter(Boolean);
        if (file && (!e.own || e.guid)) {
          const open = !!(editor && editor.id === Number(e.id));
          out.push(h('div', { class: 'dm-row-wrap' }, looking() ? null : ui.button({ label: t('element.edit.open'), icon: 'pencil', size: 'sm', title: t('model.federation.edit.tip', { name: file.name }), 'data-model-edit-element': '', pressed: String(open),
            onClick: () => { if (open) { closeEditor(); renderInspector(); } else openLinkedEditor(e, file); } }),
            ui.button({ label: t('model.federation.open'), icon: 'external-link', size: 'sm', variant: 'ghost', title: t('model.federation.open.tip', { name: file.name }), 'data-model-linked-open': '', onClick: () => ctx.store.set({ selectedId: file.id }) })));
          if (open && !looking()) out.push(editor.el);
        }
        const st = handle && handle.meshes.stats.get(Number(e.id));
        if (st) out.push(h('h4', { text: t('model.measured') }), kv([{ label: t('model.measured.area'), value: fmt(st.area) + ' m²' }, { label: t('model.measured.volume'), value: fmt(st.volume, 3) + ' m³' }]));
        if (!file || e.own) return out;
        const group = (rows, valueOf) => {
          const sets = new Map();
          for (const r of rows) { if (!sets.has(r.uppsattning)) sets.set(r.uppsattning, []); sets.get(r.uppsattning).push({ label: propertyPick().wordOf(r.uppsattning, r.namn), tip: propertyPick().tipOf(r.uppsattning, r.namn), value: valueOf(r) }); }
          return Array.from(sets.entries()).map(([name, items]) => h('details', { class: 'dm-more', open: sets.size <= 3 ? true : null }, h('summary', { text: name || t('model.unnamed') }), kv(items)));
        };
        const properties = await model.properties(file.id, local);
        const quantities = await model.quantities(file.id, local);
        const worded = (r) => (r.varde === 'true' ? t('common.yes') : r.varde === 'false' ? t('common.no') : r.tal !== null && r.tal !== undefined ? fmt(r.tal, 3) : r.varde === null ? '' : r.varde) + (r.enhet ? ' ' + r.enhet : '');
        const measured = (r) => fmt(r.varde, 3) + (r.enhet ? ' ' + r.enhet : '');
        out.push(...(await pickedOf(properties, quantities, worded, measured)));
        if (properties.length) out.push(h('h4', { text: t('model.properties'), 'data-model-kind': 'properties', 'data-model-properties': String(properties.length) }), ...group(properties, worded));
        if (quantities.length) out.push(h('h4', { text: t('model.quantities'), 'data-model-kind': 'quantities' }), ...group(quantities, measured));
        return out;
      }
      /** An element's row by its federated id: from the model's table, or from its linked file's with the id federated. @param {number} id */
      async function elementRow(id) {
        if (!fed.isLinked(id)) return model.element(ds.id, id);
        const file = fileOf(id);
        const row = file ? await model.element(file.id, fed.split(id).id) : null;
        return row ? Object.assign({}, row, { id }) : null;
      }
      /** Elements' class and name by their federated ids, from each file's table. @param {number[]} ids @returns {Promise<any[]>} */
      async function namesOf(ids) {
        const bySlot = new Map();
        for (const id of ids) { const { slot, id: local } = fed.split(id); if (!bySlot.has(slot)) bySlot.set(slot, []); bySlot.get(slot).push(local); }
        const out = [];
        for (const [slot, list] of bySlot) {
          const file = slot ? fedFiles.find((f) => f.slot === slot) : { id: ds.id, name: '' };
          if (!file) continue;
          for (const r of await model.rowsOf(file.id, `select id, typ, namn from data where id in (${list.map(Number).join(',')})`)) out.push(Object.assign({}, r, { id: fed.idOf(slot, Number(r.id)), fil: slot ? file.name : '' }));
        }
        return out;
      }
      /** The marked elements with their class and what their own files say of length, area and volume (P-956). @param {number[]} ids */
      async function quantitiesOfMarked(ids) {
        const { fromFile, voidsOf, wholesOf } = D.require('analysis/element-quantities'); const covers = new Map(); const holes = new Set(); const known = new Set(); const by = new Map(); const own = ds;
        for (const id of ids) { const x = fed.split(id); if (!by.has(x.slot)) by.set(x.slot, []); by.get(x.slot).push(x.id); }
        const types = new Map((await namesOf(ids)).map((r) => [Number(r.id), r.typ])); const values = new Map();
        for (const [slot, list] of by) {
          const file = slot ? fedFiles.find((f) => f.slot === slot) : own;
          // A model read from a server has no quantities of its own.
          const got = file ? await fromFile(file.id, list).catch(() => new Map()) : new Map();
          for (const [id, x] of got) values.set(fed.idOf(slot, id), x);
          const voids = file ? await voidsOf(file.id).catch(() => null) : null;
          // The marked wholes that are counted in their parts (P-2650).
          if (file && list.length > 1) for (const [whole, parts] of await wholesOf(file.id, { measure: true, among: list }).catch(() => new Map())) covers.set(fed.idOf(slot, whole), parts.map((/** @type {number} */ x) => fed.idOf(slot, x)));
          if (voids) for (const id of list) { known.add(fed.idOf(slot, id)); if (voids.has(id)) holes.add(fed.idOf(slot, id)); }
        }
        return ids.map((id) => ({ id, typ: types.get(id) || null, file: values.get(id) || null, hal: known.has(id) ? holes.has(id) : undefined, delar: covers.get(id) }));
      }
      /** What only the 3D view shows is off in the other views, and its tip says why. @param {boolean} on */
      function only3d(on) {
        for (const el of /** @type {any[]} */ ([isolateBtn, sectionBtn, sceneBtn, orthoBtn, siteBtn, navEl])) {
          if (!el || el.hasAttribute('disabled') === !on) continue;
          el.toggleAttribute('disabled', !on);
          if (on) el.setAttribute('title', el._tipIn3d || ''); else { el._tipIn3d = el.tipText || el.getAttribute('title') || ''; el.setAttribute('title', `${t('model.only3d')} ${el._tipIn3d}`.trim()); }
        }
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
       * The map layers chosen under a storey lie on that ground as lines, and are chosen here too (ui/bearbeta/map-layers).
       * A model with a terrain of its own also gets the button that lays Lantmäteriet's orthophoto on it (ui/bearbeta/terrain-photo).
       */
      async function drawSite() {
        const mine = ++siteSeq;
        if (siteNote) { siteNote.remove(); siteNote = null; }
        const hd = handle;
        if (!hd || !host) return;
        if (!s.siteOn) { hd.setSite(null); return; }
        const stale = () => mine !== siteSeq || hd !== handle || !s.siteOn;
        const [planCheck, planSite, terrainPhoto, mapLayers] = await D.ensure(['kontrollera'], () => [D.require('data/plan-check'), D.require('data/plan-site'), D.require('ui/bearbeta/terrain-photo'), D.require('ui/bearbeta/map-layers')]);
        const [place, file] = await Promise.all([planCheck.placeOf(ds.id), model.original(ds.id)]);
        if (stale()) return;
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
        // The orthophoto read before, laid anew when the model's file has changed since.
        const photo = s.sitePhoto && s.sitePhoto.id === ds.id ? s.sitePhoto : null;
        if (photo && photo.at !== ds.updatedAt) { photo.laid = await terrainPhoto.relay(file.bytes, place, photo.bounds); photo.at = ds.updatedAt; }
        const layers = await mapLayers.create({ chosen: s.siteLayers, place, datasets: store.get().datasets || [], cde: ds.source && ds.source.cde, ground: true, alive: () => !stale(), changed: () => { drawSite().catch((err) => D.log('model-view', err)); } });
        if (stale()) return;
        hd.setSite({ volumes: got.volumes, ground, lines: mapLayers.linesOf(s.siteLayers.values(), base, ground ? ground.at : null), picture: photo && photo.laid ? Object.assign({ image: photo.image }, photo.laid) : null });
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
                const read = await planSite.groundOf(place, box, (pts) => D.require('ui/viz/basemap-choice').withHeightKey(() => D.require('api/heights').at(pts)), base);
                if (stale()) return;
                if (!read) { ui.toast.show(t('plan.3d.terrain.none'), { kind: 'warn' }); press.disabled = false; return; }
                s.siteGround = { id: ds.id, ground: read };
                if (p) planSite.keepFor(p.id, place, read);
                await drawSite();
                if (s.under) measureSoon();
              } catch (err) {
                press.disabled = false;
                if (!err || err.code !== 'nokey') ui.toast.show(String((err && err.message) || err), { kind: 'error' });
              }
            } });
          lines.push(h('span', { class: 'dm-block' }, press));
        }
        if (photo && photo.laid) {
          lines.push(h('span', { class: 'dm-block', 'data-model-site-photo-said': '', text: photo.said }));
          // The picture into the model (P-705): a step per terrain, and the picture's file for the person to keep beside the IFC file.
          if (!/^IFC2X3/i.test(String(facts().schema || ''))) {
            const save = ui.button({ label: t('model.site.photo.save'), icon: 'save', size: 'sm', title: t('model.site.photo.save.hint'), 'data-model-site-photo-save': '',
              onClick: async () => {
                save.disabled = true;
                try {
                  await D.ensure(['ai']);
                  const got = await terrainPhoto.saved(file.bytes, place, photo, ds.name); let error = '';
                  for (const one of got.steps) { const out = toolAdd(one.tool, one.args) || {}; if (out.error) { error = String(out.error); break; } }
                  if (error || !got.steps.length || !got.blob) { ui.toast.show(error || t('model.site.photo.none'), { kind: 'warn' }); return; }
                  // Kept with the model too, so that the view draws it without asking for the file (data/model-surfaces).
                  await D.require('data/model-surfaces').keep(ds.id, [{ name: got.name, type: 'image/jpeg', bytes: new Uint8Array(await got.blob.arrayBuffer()) }]);
                  ctx.services.files.download(got.blob, got.name);
                  ui.toast.show(t('model.site.photo.saved', { name: got.name }), { kind: 'info', timeout: 9000 });
                } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error' }); } finally { save.disabled = false; }
              } });
            lines.push(h('span', { class: 'dm-block' }, save));
          }
        }
        else if (terrainPhoto.offered(ds)) {
          const press = ui.button({ label: t('model.site.photo'), icon: 'image', size: 'sm', title: t('model.site.photo.hint'), 'data-model-site-photo': '',
            onClick: async function read() {
              press.disabled = true;
              const id = ds.id; const at = ds.updatedAt;
              const got = await terrainPhoto.read(file.bytes, place, read).catch((err) => { D.log('model-view', err); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); return null; });
              press.disabled = false;
              if (!got || ds.id !== id) return;
              s.sitePhoto = Object.assign({ id, at }, got);
              if (s.siteOn) await drawSite();
            } });
          lines.push(h('span', { class: 'dm-block' }, press));
        }
        lines.push(h('span', { class: 'dm-block' }, ...layers.shown(), layers.add()));
        replace(note, ...lines);
        siteNote = note;
        host.appendChild(note);
      }
      function toggleSection() {
        s.sectionOpen = !s.sectionOpen;
        sectionEl = s.sectionOpen && handle ? sectionPanel() : null;
        sectionHandles();
        renderInspector();
      }
      /** The box the section's sliders and handles go over: the model's, with a little room. */
      function sectionRange(turn = 0) {
        if (turn && turnedRange && turnedRange.of === handle && turnedRange.turn === turn) return turnedRange.box;
        const bounds = handle.boundsIfc(null, false, turn); const room = (k) => Math.max((bounds.max[k] - bounds.min[k]) * 0.02, 0.1);
        const box = { min: bounds.min.map((v, k) => v - room(k)), max: bounds.max.map((v, k) => v + room(k)) };
        if (turn) turnedRange = { of: handle, turn, box };
        return box;
      }
      /** The range along turned axes, read from the elements' points once an angle. @type {any} */
      let turnedRange = null;
      /** The section as a box, turned or not; without a section the whole range at the angle chosen, and null for other planes. */
      function sectionBox() {
        const cut = handle.section(); const turn = cut.length ? 0 : sectionRound.turnNow();
        return turn ? Object.assign({}, sectionRange(turn), { min: sectionRange(turn).min.slice(), max: sectionRange(turn).max.slice(), turn }) : draw.boxOfPlanes(cut, sectionRange());
      }
      /** The handles on the section's sides while its panel is open (P-357, viz/section-handles); the sliders follow what they did. */
      let cutHandles = /** @type {any} */ (null);
      function sectionHandles() {
        if (cutHandles) { cutHandles.destroy(); cutHandles = null; }
        if (s.sectionOpen && handle && !isDxf()) cutHandles = D.require('viz/section-handles').create(handle, { bounds: sectionRange(), box: sectionBox, range: sectionRange, done: () => { sectionEl = sectionPanel(); renderInspector(); } });
      }
      /**
       * The panel Snitt: a section box with two sliders per axis of the model (east–west, south–north, height), a cut at a storey
       * from its floor up to 1.2 m (a plan), and the button that takes the section away. The box is in the model's own coordinates, or
       * along its own two directions when it is turned (P-1461).
       */
      function sectionPanel() {
        const box = sectionBox(); const { min: lo, max: hi } = sectionRange((box && box.turn) || 0);
        const el = h('div', { class: 'dm-stack-sm', 'data-model-section-panel': '' }, h('h4', { title: t('model.section.help'), text: t('model.section.title') }));
        const rebuild = () => { sectionEl = sectionPanel(); renderInspector(); };
        const clear = ui.button({ label: t('model.section.clear'), icon: 'x', size: 'sm', title: t('model.section.clear.hint'), 'data-model-section-clear': '', onClick: () => { if (handle) handle.setSection([]); sectionRound.state.laid = false; sectionRound.state.storey = ''; rebuild(); } });
        if (!box) {
          const planes = handle.section();
          el.append(h('p', { class: 'dm-help', text: t('model.section.other') }), h('div', { class: 'dm-row-wrap' },
            ...planes.map((plane, i) => ui.button({ label: planes.length > 1 ? t('model.section.face.n', { n: i + 1 }) : t('model.section.face'), size: 'sm', variant: 'ghost', title: t('model.section.face.tip'), 'data-model-section-face': String(i), onClick: () => sectionRound.face(plane) }))), clear);
          return el;
        }
        const fmt2 = (v) => i18n.formatNumber(Math.round(v * 100) / 100);
        const apply = () => { if (handle) handle.setSection(draw.boxPlanes(box)); };
        const storeys = (facts().storeys || []).slice().reverse();
        if (storeys.length) {
          const pick = /** @type {any} */ (h('dm-select', { label: t('model.section.storey'), title: t('model.section.storey.help'), 'data-model-section-storey': '' }));
          pick.options = [{ value: '', label: t('model.section.storey.none') }].concat(storeys.map((x) => ({ value: x.name, label: x.name })));
          pick.value = storeys.some((x) => x.name === sectionRound.state.storey) ? sectionRound.state.storey : '';
          pick.addEventListener('change', async () => {
            if (!pick.value) sectionRound.state.storey = '';
            if (!pick.value || !handle) return;
            const res = await (await datasets.ensureOpen(ds.id)).engine.exec('select id from data where vaning = ?', [pick.value]);
            const ids = res[0] ? res[0].values.map((r) => Number(r[0])) : [];
            if (!ids.length || !handle) return;
            const floor = D.require('ui/bearbeta/section-round').floorOf(handle.boundsIfc(ids), (storeys.find((x) => x.name === pick.value) || {}).elevation);
            box.min = lo.slice(); box.max = hi.slice(); Object.assign(sectionRound.state, { laid: false, item: '', error: '', storey: pick.value });
            box.min[2] = floor - 0.05; box.max[2] = floor + 1.2;
            apply();
            rebuild();
          });
          el.append(pick);
        }
        el.append(sectionRound.fields());
        for (let k = 0; k < 3; k++) {
          const axis = t('model.section.axis.' + 'xyz'[k] + (box.turn && k < 2 ? '.turned' : ''));
          const text = h('span', { class: 'dm-help' });
          const show = () => { text.textContent = box.turn && k < 2 ? t('model.section.size', { size: fmt2(box.max[k] - box.min[k]) }) : t('model.section.range', { from: fmt2(box.min[k]), to: fmt2(box.max[k]) }); };
          const slider = (which) => {
            const input = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '100', step: '0.1', 'aria-label': t('model.section.' + which, { axis }), ['data-model-section-' + which + '-' + 'xyz'[k]]: '' }));
            const at = which === 'from' ? box.min[k] : box.max[k];
            input.value = String(Math.round(Math.max(0, Math.min(1, (at - lo[k]) / (hi[k] - lo[k]))) * 1000) / 10);
            input.addEventListener('input', () => {
              const v = lo[k] + (hi[k] - lo[k]) * Number(input.value) / 100;
              if (which === 'from') box.min[k] = Math.min(v, box.max[k] - 0.01); else box.max[k] = Math.max(v, box.min[k] + 0.01);
              if (sectionRound.state.storey) { sectionRound.state.storey = ''; const x = el.querySelector('[data-model-section-storey]'); if (x) /** @type {any} */ (x).value = ''; }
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
        // An object on another sheet than the one shown: its sheet first.
        const on = el.closest('[data-layout]'); const at = on ? String((facts().layouts || []).findIndex((l) => l.name === on.getAttribute('data-layout')) + 1) : '';
        if (at !== (s.sheet || '')) { s.sheet = at; showSheet(); if (s.sheetEl) s.sheetEl.value = at; }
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
      /**
       * The element of a row of the dataset's table, or of a linked file's (`datasetId`, B-199) by its federated id.
       * @param {number} rowid @param {string} [datasetId] @returns {Promise<number|null>}
       */
      async function idOfRow(rowid, datasetId) {
        const linked = !!datasetId && datasetId !== ds.id;
        const file = linked ? fedFiles.find((f) => f.slot && f.id === datasetId) : null;
        if (linked && !file) return null;
        const res = await (await datasets.ensureOpen(file ? file.id : ds.id)).engine.exec('select id from data where rowid = ?', [Number(rowid)]);
        const id = res[0] && res[0].values[0] && res[0].values[0][0] !== null ? Number(res[0].values[0][0]) : null;
        return id !== null && file ? fed.idOf(file.slot, id) : id;
      }
      /** The row of an element in its file's table (a linked element's in its file's, B-199). @param {number} id @returns {Promise<number|null>} */
      async function rowOfId(id) {
        const file = fed.isLinked(id) ? fileOf(id) : null;
        if (fed.isLinked(id) && !file) return null;
        const res = await (await datasets.ensureOpen(file ? file.id : ds.id)).engine.exec('select rowid from data where id = ?', [file ? fed.split(id).id : Number(id)]);
        return res[0] && res[0].values[0] ? Number(res[0].values[0][0]) : null;
      }
      /**
       * A row marked in the table: its element chosen here and shown; `datasetId` names a linked file's row (Tabell's Fil, B-199).
       * @param {number} rowid @param {string} [datasetId]
       */
      async function mark(rowid, datasetId) {
        if (!ds) return;
        const id = await idOfRow(rowid, datasetId);
        if (id && id !== s.selected) await selectElement(id, 'table');
      }

      /** Filters narrow the drawing; a new filter ends an isolation. */
      function applyFilter() { return quietly(filterNow()); }
      /** The filter's latest question: an answer that comes after a newer one is let go. */
      let filterAsked = 0;
      /** How many of the filter's fields hold something. */
      const filtersOn = () => Object.entries(s.filter).filter(([k, v]) => k !== 'ghost' && !!v).length;
      /** That a filter hides some of the model, where it shows: how many choices in the heading of Visning och filter, and in the 3D view with Rensa (G575). */
      function sayFiltered() {
        const n = filtersOn(); if (viewPart) viewPart.setAttribute('count', n ? i18n.formatNumber(n) : '');
        if (!host || isDxf()) return;
        for (const old of host.querySelectorAll('[data-model-filtered]')) { const note = old.closest('[data-model-filtered-note]'); (note || old).remove(); }
        const say = (/** @type {any} */ line) => { const part = host.querySelector('.dm-plan-3d-note'); if (part) part.append(line); else host.appendChild(h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-model-filtered-note': '' }, line)); };
        if (putAway.size) say(h('span', { class: 'dm-block', 'data-model-filtered': 'away', 'data-model-away': String(putAway.size) }, h('span', { text: t('model.away.on', { n: putAway.size }) + ' ' }),
          ui.button({ label: t('model.away.show'), size: 'sm', title: t('model.away.show.tip'), 'data-model-away-show': '', onClick: () => { bringBack(); } })));
        if (!n) return;
        const line = h('span', { class: 'dm-block', 'data-model-filtered': String(n) }, h('span', { text: t('model.filter.on', { n }) + ' ' }),
          ui.button({ label: t('model.filter.clear'), size: 'sm', title: t('model.filter.clear.tip'), 'data-model-filter-clear': '', onClick: () => { void quietly(showEverything()); } }));
        say(line);
      }
      /** Dölj: the marked elements out of the 3D view, and let go, since they are not seen. */
      async function putMarkedAway() {
        const ids = handle ? handle.marked().map(Number) : []; if (!ids.length) return;
        for (const id of ids) putAway.add(id);
        if (s.isolated) { const left = s.isolated.filter((id) => !putAway.has(Number(id))); setIsolated(left); if (left.length) showIsolated(); else await filterNow(); } else applyHidden();
        sayFiltered(); await letAllGo();
      }
      /** What Dölj took out of the view, back in it. */
      function bringBack() { if (!putAway.size) return; putAway.clear(); if (!s.isolated) applyHidden(); sayFiltered(); }
      /** The section Visning och filter as last drawn. @type {any} */ let viewPart = null;
      async function filterNow() {
        const mine = ++filterAsked; sayFiltered();
        levelGrids();
        setIsolated(null);
        if (isDxf()) { applyLayers(); return; }
        if (!handle) return;
        const where = whereSql(); const told = (/** @type {boolean} */ none) => { if (searchEl) searchEl.toggleAttribute('data-model-nohits', none), none ? searchEl.setAttribute('help', t('model.filter.none')) : searchEl.removeAttribute('help'); };
        if (!where) { told(false); showOnly(null); return; }
        const engine = (await datasets.ensureOpen(ds.id)).engine;
        const res = await engine.exec(`select id from data${where}`);
        if (mine !== filterAsked) return;
        told(!res[0] || !res[0].values.length);
        // Genomskinligt: what the filter leaves out is drawn see-through instead of hidden (PLAN 25 T1).
        showOnly(res[0] ? res[0].values.map((r) => Number(r[0])) : [], { ghost: !!s.filter.ghost });
      }

      // ---- selection ------------------------------------------------------------------------------------------
      /**
       * Mark an element. A click in the 3D view (`from` 'draw' with `opts.stack`) lists every element under the point in
       * Utpekade och markerade and marks the one on top; with Shift, Ctrl or Markera flera (`toggle`) it is added to the marked or
       * taken away and the list grows. 'list' keeps the list and the marked as they are (its boxes, the rectangle); anything else
       * (the table, the plan, Avmarkera) marks the one alone and lets the list go.
       * @param {number|null} id @param {string} from @param {{stack?: Array<{id: number, point: number[]}>, toggle?: boolean}} [opts]
       */
      /**
       * A click on none of the model's elements takes the shape of a map layer there (P-441, ui/bearbeta/map-layers): marked in the plan,
       * and what the layer says of it in a section of the inspector. Any other click lets it go.
       * @param {any} view the plan's or the 3D view's handle @param {any} id the element clicked @param {number[]|undefined} at the click's pixel
       */
      function pickLayerItem(view, id, at) {
        const had = s.layerItem; s.layerItem = null;
        const drawn = view === plan ? s.underOn : s.siteOn;
        if (!id && at && view && drawn && s.siteLayers.size) {
          const ground = view !== plan && s.siteGround && s.siteGround.id === ds.id ? s.siteGround.ground : null;
          const bounds = view !== plan ? view.boundsIfc(null) : null;
          const got = D.require('ui/bearbeta/map-layers').picked(s.siteLayers.values(), view.rayIfc, at, bounds ? bounds.min[2] : 0, ground ? ground.at : null);
          if (got) {
            const mine = s.layerItem = { layer: got.layer, item: got.item, facts: /** @type {any[]|null} */ (null) };
            D.require('data/site-layers').factsOf(got.layer.id, got.item.row).catch((err) => { D.log('model-view', err); return []; })
              .then((list) => { mine.facts = list; if (s.layerItem === mine && slots) renderInspector(); });
          }
        }
        if (had !== s.layerItem && s.underShow) s.underShow();
      }
      async function selectElement(id, from, opts = {}) {
        if (id && s.layerItem) { s.layerItem = null; if (s.underShow) s.underShow(); }
        if ((from === 'draw' || from === 'plan') && opts.stack) {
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
        if (s.selected !== id) s.selectedType = '';
        s.selected = id;
        if (compare) compare.followChosen();
        // What is chosen now goes before a choice from elsewhere that waits for the drawing.
        s.showSelected = false; s.pendingIds = null;
        // A control point's elements, marked by the drawing itself, stay marked when it is shown (`draw` without a list).
        if (handle && !(from === 'draw' && !opts.stack)) handle.select(s.picked, { fit: from === 'table' && !!id && (!plan || both()) });
        if (plan && from !== 'plan') { plan.select(s.picked); if (from === 'table' && id && (plan.drawn().has(id) || plan.linkedDrawn().has(id))) plan.fit([id]); }
        if (from !== 'plan') followStorey(id);
        if (barEl) barEl.sync();
        if (svgEl) markDxf(id);
        if (svgEl && from === 'table' && id) zoomDxfTo(id);
        if (step) step.select(s.picked, { scroll: from !== 'step' });
        // A record without a row chosen in Graf (s.stackFrom 'graph') comes back as 'list': Graf keeps what it draws. One chosen in
        // Struktur is 'structure' there, so that Graf shows a linked model's file when its element is chosen (B-199).
        if (graph) graph.select(s.picked, { from: from === 'list' && (s.stackFrom === 'graph' || s.stackFrom === 'structure') ? s.stackFrom : from });
        markInStructure();
        // The strip follows what is chosen: the element's own tools first (F604 a); Sammansättning takes what is chosen beside the drawing.
        if (modelTools) { if (from === 'draw' || from === 'plan') modelTools.render(); else modelTools.follow(); }
        // The row follows in the dataset's table (F506 a); a row chosen there is already marked.
        if (from !== 'table') await markRow(id);
        renderInspector();
      }
      /** The row of the element chosen, marked in the dataset's table and the one the next mode begins from. @param {any} id null for none */
      async function markRow(id) {
        if (!options.onMark) return;
        // A linked element's row is in its file's table, and comes with that file's dataset (B-199).
        const file = id && fed.isLinked(id) ? fileOf(id) : null;
        const rowid = id ? await rowOfId(id).catch(() => null) : null;
        if (ds && s.selected === id) { if (file) options.onMark(rowid, file.id); else options.onMark(rowid); }
      }

      /**
       * Only these of the marked stay marked: the modelling tools let go of what is marked on another storey when a tool is chosen or
       * the storey changes, so that no step takes it along unseen. @param {Array<number|string>} ids
       */
      function keepMarked(ids) {
        const keep = new Set((ids || []).map(String));
        s.picked = s.picked.filter((id) => keep.has(String(id)));
        s.stack = s.stack.filter((x) => keep.has(String(x.id)));
        const was = s.selected; s.selected = s.picked.length ? s.picked[s.picked.length - 1] : null;
        // The row of one let go of would choose it again, alone, when the person comes back from another mode (P-2195).
        if (s.selected !== was) quietly(markRow(s.selected));
        if (handle) handle.select(s.picked, { fit: false });
        if (plan) plan.select(s.picked);
        if (barEl) barEl.sync();
        if (modelTools) modelTools.render();
        renderInspector();
      }
      /** The line that says how the rectangle is drawn. @type {HTMLElement|null} */ let boxHint = null;
      /** Markera med rektangel on or off: the next drag in the 3D view draws a rectangle; Esc or Markera turns it off. @param {boolean} on */
      function setBoxMode(on) {
        s.boxMode = !!on && !!handle;
        if (handle) handle.setBoxMode(s.boxMode ? (rect, add) => { boxSelect(rect, add).catch((err) => D.require('ui/overlays').failed(shell, err)); } : null);
        if (barEl) barEl.sync();
        // How to draw it goes when the rectangle is drawn or let go.
        if (boxHint) boxHint.remove();
        boxHint = s.boxMode ? ui.toast.show(t('model.select.box.on'), { kind: 'info' }) : null;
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
      /** Markera flera on or off: every click in the 3D view or on the plan then adds the element to the marked or takes it away. */
      function selectMany() {
        s.many = !s.many;
        if (barEl) barEl.sync();
        if (s.many) ui.toast.show(t('model.select.many.on'), { kind: 'info' });
      }
      /**
       * Ctrl+A marks everything the view shows (P-1627), what a filter or Visa bara markerade leaves out not among it, instead of the
       * page's text; in a field, a table or a dialog the key is its own. @param {KeyboardEvent} e
       */
      function onAll(e) {
        if (!/^a$/i.test(e.key) || !viewKey(e)) return;
        const shown = shownNowIds();
        if (!shown || (modelTools && modelTools.state.tool)) return;
        e.preventDefault(); const text = window.getSelection(); if (text) text.removeAllRanges();
        void quietly(markMany(shown.map(Number)));
      }
      /** Whether a key with Ctrl is the view's own: not one of a field, a table, a dialog or another part of the page. @param {KeyboardEvent} e */
      function viewKey(e) {
        if (!slots || !ds || isDxf() || e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return false;
        const at = /** @type {any} */ (e.target instanceof Element ? e.target : document.activeElement || document.body); const here = at === document.body || at.classList.contains('dm-center') || slots.center.contains(at) || !!at.closest('.dm-toolrow');
        return here && !at.isContentEditable && !at.closest('input, textarea, select, dm-table, .cm-editor, .CodeMirror') && !document.querySelector('dialog[open]');
      }
      /** What Ctrl+C and Ctrl+V have begun, one after the other. @type {Promise<any>} */ let clipTurn = Promise.resolve();
      /** Ctrl+C takes what is chosen as Kopiera does, and Ctrl+V puts one more at the pointer on the storey worked on; in Rita alone, and text marked on the page is still copied as text. @param {KeyboardEvent} e */
      function onClip(e) {
        if (!/^[cv]$/i.test(e.key) || !viewKey(e) || looking() || !viewMenus || !shownNowIds()) return;
        const menu = worked() === plan ? viewMenus.plan : viewMenus.host; const at = menu.at(); if (!at || menu.busy()) return;
        const take = /^c$/i.test(e.key); const text = window.getSelection(); if (take && ((text && !text.isCollapsed) || (!chosenOne() && !chosenMany()))) return;
        e.preventDefault(); if (e.repeat) return; const id = ds.id;
        // In 3D the storeys' plans say where what is chosen stands and which wall a door has: read first, and the keys are taken in turn (P-1910).
        withTools((tools) => { clipTurn = clipTurn.then(() => (s.planRead ? undefined : readPlanForSnapping())).then(() => {
          if (!slots || !ds || ds.id !== id || menu.busy()) return;
          if (take) { const n = tools.copyChosen(at); ui.toast.show(t(n ? 'model.menu.copied' : 'model.menu.copied.none', { n }), { kind: n ? 'ok' : 'info' }); return; }
          const item = tools.pasteItem(at.x, at.y); if (item.disabled) ui.toast.show(item.hint, { kind: 'info' }); else item.onSelect();
        }).catch((err) => D.log('model-view', 'copy and paste', err)); });
      }
      /** What the view worked in shows, without the plan's rooms; null where neither the 3D view nor a storey shows. @returns {number[]|null} */
      const shownNowIds = () => (flat() && plan ? plan.drawnIds().filter((id) => !/^IfcSpace$/i.test(plan.typeOf(id) || '')) : s.view === 'step' || s.view === 'graph' || !handle ? null : handle.shownIds());
      /** Visa alla: neither the filter nor Visa bara markerade hides anything in the 3D view, and their fields say so. */
      async function showEverything() {
        const alone = !!s.isolated; clearTimeout(searchTimer); putAway.clear(); s.filter = Object.assign(emptyFilter(), { ghost: s.filter.ghost });
        for (const empty of filterFields) empty();
        await applyFilter(); if (alone && !s.isolated && handle) handle.fit(); // Visa bara markerade went close to the marked, and lets the whole be seen again.
      }
      /** The menus of the 3D view and the plan (ui/bearbeta/view-menu). @type {{host: any, plan: any}|null} */ let viewMenus = null;
      /** The filter's fields, each emptied by its own. @type {Array<() => void>} */ let filterFields = [];
      /** The buttons that the menu shares with Visa. @type {any[]} */ let menuButtons = [];
      /** The view's menu on the 3D view's element or the plan's: never while a tool, a rectangle, walking or flying, or handles are at work. @param {any} el */
      function attachMenu(el) {
        const surface = () => (el === planHost ? el.querySelector('.dm-model-plan-map') : el.querySelector('.dm-model-canvas'));
        const busy = () => { const tools = modelTools && modelTools.state; return !!(tools && (tools.tool || tools.shape)) || s.boxMode || (!!shaping && shaping.isOn()) || (el === host && (!handle || (!!handle.navigation && handle.navigation() !== 'orbit'))) || (el === planHost && !plan); };
        return Object.assign({ busy }, D.require('ui/bearbeta/view-menu').attach(el, { surface, busy, open: (at) => { void quietly(openViewMenu(at, busy)); } }));
      }
      /** Opens the view's menu: on an element, which is chosen unless it is among the marked, with its tools; on empty ground with Klistra in, Välj alla and Visa alla. @param {any} at @param {() => boolean} busy */
      async function openViewMenu(at, busy) {
        const view = worked(); if (!view) return; const viewMenu = D.require('ui/bearbeta/view-menu'); const inPlan = view === plan; const id = ds.id;
        if (!at.keys) {
          const under = inPlan ? { id: view.pickAt(at.x, at.y), stack: null } : view.clickedAt(at.x, at.y); const hit = under.id;
          const marked = !!hit && [hit].concat(inPlan ? view.wholeOf(hit) : wholes().wholeOf(hit)).some((x) => x !== null && x !== undefined && s.picked.some((y) => String(y) === String(x)));
          if (hit && !marked) { if (inPlan || !under.stack) view.select([hit]); await selectElement(hit, inPlan ? 'plan' : 'draw', under.stack ? { stack: under.stack } : {}); }
          if (!hit) { openGround(at, busy); return; }
        } else if (!s.picked.length && s.selected === null) { openGround(at, busy); return; }
        // In 3D the class comes with the inspector or the plans, which may not have been read yet.
        const one = chosenOne();
        if (one && !one.type && !fed.isLinked(one.id)) { const got = await model.rowsOf(id, `select typ from data where id = ${Number(one.id)}`); if (ds && ds.id === id && Number(s.selected) === one.id && got[0]) s.selectedType = String(got[0].typ || ''); }
        if (!slots || !ds || ds.id !== id || worked() !== view || busy()) return;
        const shared = D.require('ui/menu').itemsOf(menuButtons).filter((/** @type {any} */ x) => !x.disabled);
        if (!inPlan && !isDxf()) shared.push({ id: 'hide', label: t('model.menu.hide'), icon: 'eye-off', hint: t('model.menu.hide.tip'), onSelect: () => { void quietly(putMarkedAway()); } });
        if (options.draw && !isDxf() && s.picked.length <= 1 && s.selected && !fed.isLinked(Number(s.selected))) shared.push({ id: 'object', label: t('object.open'), icon: 'shapes', hint: t('object.open.tip'), onSelect: () => openObject(Number(s.selected)) });
        if (looking()) { viewMenu.show(at, { label: t('model.menu.element'), groups: [[{ id: 'rita', label: t('rita.open'), icon: 'pencil', hint: t('rita.open.tip'), onSelect: () => toRita() }], shared] }); return; }
        withTools((tools) => { if (busy() || worked() !== view) return; const own = tools.chosenItems(); viewMenu.show(at, { label: own ? own.label : t('model.menu.element'), groups: [own ? own.first : [], shared], rest: own ? own.rest : [] }); });
      }
      /** The menu on empty ground. @param {any} at @param {() => boolean} busy */
      function openGround(at, busy) {
        const hides = !!s.isolated || filtersOn() > 0 || putAway.size > 0; const shown = shownNowIds() || [];
        const rest = [{ id: 'all', label: t('model.menu.all'), icon: 'list-checks', hint: t(shown.length ? 'model.menu.all.tip' : 'model.menu.all.none'), disabled: !shown.length, onSelect: () => { void quietly(markMany(shown.map(Number))); } },
          { id: 'show', label: t('model.menu.show'), icon: 'eye', hint: t(hides ? 'model.menu.show.tip' : 'model.menu.show.none'), disabled: !hides, onSelect: () => { void showEverything(); } }];
        const show = (/** @type {any[]} */ first) => D.require('ui/bearbeta/view-menu').show(at, { label: t('model.menu.ground'), groups: [first.concat(rest)] });
        if (looking()) show([]); else withTools((tools) => { if (!busy()) show([tools.pasteItem(at.x, at.y)]); });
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
          for (const r of await namesOf(missing)) s.names.set(Number(r.id), [r.typ, r.namn, r.fil].filter(Boolean).join(' · '));
          // A line, a space kept free and the like have no row in the table: their class and name are the file's (G756).
          const left = missing.filter((id) => Number.isInteger(id) && !s.names.has(id) && !objectName(id)); const by = new Map(); for (const id of left) { const x = fed.split(id); by.set(x.slot, (by.get(x.slot) || []).concat(x.id)); }
          for (const [slot, ids] of by) { const file = slot ? fedFiles.find((f) => f.slot === slot) : { id: ds.id, name: '' }; if (file) for (const [id, x] of await D.require('data/element-names').read(file.id, ids).catch(() => new Map())) s.names.set(fed.idOf(slot, Number(id)), [D.require('data/ifc-names').of(x.cls) || x.cls, x.name, slot ? file.name : ''].filter(Boolean).join(' · ')); }
        }
        return h('div', Object.assign({ class: 'dm-stack-sm', 'data-model-stack': String(all.length), 'data-model-stack-from': s.stackFrom || 'picked' }, s.picked.length > 1 ? { 'data-model-picked': String(s.picked.length) } : {}),
          h('h4', { title: t('model.stack.hint'), text: t('plan.stack.title.n', { n: all.length }) }),
          h('ul', { class: 'dm-plan-provisions dm-plan-stack' }, list.map((x) => h('li', { 'data-model-stack-element': String(x.id) },
            h('label', { class: 'dm-check' },
              h('input', { type: 'checkbox', checked: s.picked.includes(x.id) ? true : null, onchange: () => { toggleListed(x.id).catch((err) => D.log('model', err)); } }),
              h('span', { text: s.names.get(x.id) || objectName(x.id) || '#' + x.id }))))),
          all.length > 200 ? h('p', { class: 'dm-help dm-small', text: t('plan.select.more', { n: all.length - 200 }) }) : null,
          h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.select.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('model.select.clear.hint'), 'data-model-picked-clear': '', onClick: () => selectElement(null, 'bar') }),
            s.picked.length > 1 && facts().geometry !== 'server' && !looking() ? ui.button({ label: t('model.batch.open'), icon: 'square-pen', size: 'sm', variant: 'ghost', title: t('model.batch.open.tip'), pressed: String(!!batch), 'data-model-batch-open': '',
              onClick: () => { if (batch) { closeBatch(); renderInspector(); } else openBatch(); } }) : null),
          s.picked.length > 1 ? D.require('ui/bearbeta/marked-sum').part(s.markedSum, { ids: s.picked.slice(), version: ds.id + ':' + (ds.updatedAt || ''), read: quantitiesOfMarked, mark: (ids) => { void quietly(markMany(ids)); }, stats: (id) => (handle ? handle.meshes.stats.get(id) : null) }) : null,
          s.picked.length && handle ? D.require('ui/bearbeta/nearby').row(s.nearby, { marked: () => s.picked.slice(), boxes: () => (handle ? handle.meshes.stats : null), shown: () => (handle ? handle.shownIds() : []), mark: markMany }) : null,
          batch && s.picked.length > 1 && !looking() ? batch.el : null);
      }

      // ---- IFC ------------------------------------------------------------------------------------------------
      async function drawIfc(my) {
        drawFailed = false; missedNames = new Map();
        begunCandidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
        const progress = h('dm-progress', { indeterminate: true, label: t('model.loading') });
        const note = h('p', { class: 'dm-help dm-small', text: t('model.loading.hint') });
        // The picture before stays under the line that says what is done, never an empty view (P-41).
        const loading = h('div', { class: 'dm-stack-sm dm-model-loading' }, progress, note);
        replace(host, still, loading);
        // A model that takes long can be stopped (P-251): the engine's workers end at once and their memory is freed.
        const stop = new AbortController();
        const offer = setTimeout(() => { if (my === seq && loading.isConnected) loading.appendChild(ui.button({ label: t('common.cancel'), size: 'sm', title: t('model.loading.stop.hint'), 'data-model-loading-stop': '', onClick: () => stop.abort() }));
          // A large model may be opened in part instead of waited for (P-975).
          if (my === seq && loading.isConnected && mayPart() && Number(ds.rowCount) > D.require('ui/bearbeta/part-open').LARGE) loading.appendChild(ui.button({ label: t('partopen.button'), icon: 'layers', size: 'sm', title: t('partopen.tip'), 'data-model-part-open': '', onClick: () => { stop.abort(); void quietly(openPart(true)); } })); }, LOADING_LONG);
        // The plans read for snapping in 3D were of the version drawn before (a preview, an approved change): read again on demand.
        if (!s.plan) { s.planRead = null; if (modelTools) { modelTools.replanned(); readPlanForSnapping(); } }
        // The storey in plan is drawn anew at once, after a new version or from the preview's candidate: waiting for the 3D view left
        // the old plan to draw on and then took a half-made step with it (B-168).
        const planning = s.plan && planHost ? drawPlan(my).catch((err) => D.log('model-view', 'plan', err)) : null;
        try {
          const where = whereSql();
          let visible = null;
          const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
          // A candidate holds elements the table does not know yet, so a filter cannot narrow it.
          if (where && !candidate) { const res = await (await datasets.ensureOpen(ds.id)).engine.exec(`select id from data${where}`); visible = res[0] ? res[0].values.map((r) => Number(r[0])) : []; }
          // What the preview adds is seen beside what is shown alone (P-2884).
          if (s.isolated) visible = candidate ? [...new Set(s.isolated.concat(...(s.preview.plain || s.preview.colors || []).filter((g) => g.kind === 'added').map((g) => g.ids)))] : s.isolated;
          // Kept until the view is drawn: a drawing that gives way to the next one leaves it the camera.
          const kept = s.lastView || null;
          // The linked models drawn as part of the model (federation, B-199).
          const left = await partLeft();
          fedMeshes = await federatedMeshes(candidate, stop.signal, left).catch((err) => { if (stop.signal.aborted) throw err; D.log('model-view', err); fedFiles = []; return null; });
          if (stop.signal.aborted) throw new DOMException('stopped', 'AbortError');
          if (my !== seq || !host) return;
          fedFor = ds.id;
          offerFileDrafts().catch((err) => D.log('model-view', 'drafts', err));
          shownNow = { own: visible }; D.require('data/shown').set(ds.id, visible);
          if (fedMeshes) visible = fedVisible(visible);
          if (!fedMeshes && s.colorBy === 'file') s.colorBy = '';
          // Färga efter fil is a choice once the files are known, after the head was drawn.
          syncParties();
          if (head.color) { head.color.options = colorChoices().map((v) => ({ value: v, label: t(colorKey(v)) })); head.color.value = colorChoice(s.colorBy); head.color.hidden = head.color.options.length < 2; }
          const chosenNow = () => (s.picked.length ? s.picked : s.selected ? [s.selected] : []);
          const asked = { where: s.isolated ? null : where, chosen: String(chosenNow()) };
          const hd = await draw.render(host, { datasetId: ds.id, meshes: fedMeshes || undefined, visible, selected: chosenNow(), bytes: candidate, quick: true, left, colors: s.preview && s.preview.colors ? s.preview.colors : null, view: kept }, {
            navigation: true, signal: stop.signal, from: spare,
            label: t('model.canvas'),
            onTogether: () => scene.together(),
            onProjection: (kind) => { if (orthoBtn) orthoBtn.toggleAttribute('active', kind === 'orthographic'); },
            menuTook: () => !!viewMenus && viewMenus.host.took(),
            onDouble: () => (s.object.open && s.picked.length === 1 && !recordOnly() ? objects().enterFrom(Number(s.picked[0])) : s.picked.length === 1 && !recordOnly() && (structuresRead() || mayHaveWholes()) ? wholes().enterSoon(Number(s.picked[0])) : false),
            onSection: (planes) => { s.sectionPlanes = planes.length ? planes : null; if (sectionBtn) sectionBtn.toggleAttribute('active', planes.length > 0); },
            onSelect: (id, opts) => { pickLayerItem(handle, id, opts && opts.at); return selectElement(id, 'draw', opts || {}); },
            onProgress: (n) => { if (my === seq) note.textContent = t('model.loading.n', { n: i18n.formatNumber(n) }); },
          });
          if (my !== seq || !host) { hd.destroy(); return; }
          spare = null;
          host.querySelector('.dm-model-loading')?.remove();
          host.querySelector('.dm-model-still')?.remove();
          still = null; s.lastView = null;
          // A model moved away (another place on the map, to the origin) is looked for where it now lies: the camera kept shows nothing (G345).
          if (kept && movedAway(hd, kept.middle)) hd.fit();
          // Nor does the camera of a mesh with another axis up (G461).
          else if (kept && kept.axis !== facts().up) hd.fit();
          drawnAxis = facts().up; drawnCandidate = candidate;
          drawnSteps = candidate && s.preview ? Number(s.preview.steps) || 0 : 0;
          handle = hd; if (!onPlan()) giveFocus();
          // The detail level chosen stands as the model is drawn anew, a part of it opened too (G583).
          if (s.detail && hd.setDetail) hd.setDetail(s.detail);
          sayFiltered();
          // What the steps make lies outside the picture: all is brought into it (G563).
          if (candidate && s.preview && s.preview.report && hd.anySeen && !onPlan()) { const made = (s.preview.report.created || []).map((/** @type {any} */ x) => Number(x.id)); if (!hd.anySeen(made)) hd.fit(null, hd.towards()); }
          for (const go of drawnWaiting.splice(0)) go(true);
          // A filter or a choice made while the view was being drawn had no view to go to: it goes to this one.
          if (!candidate && !s.isolated && whereSql() !== asked.where) applyFilter();
          if (String(chosenNow()) !== asked.chosen) hd.select(chosenNow());
          wireRooms(hd); wireWholes(hd);
          if (!candidate) { flowRead = null; runsRead = null; }
          if (s.flowMode && s.flowMode !== 'hidden') showFlow(hd);
          showShells(hd, candidate);
          if (s.planRead || details || analysing) drawGrids3d();
          if (s.preview && (s.preview.ai || s.preview.faults)) hd.setColors(s.preview.colors);
          hd.onView(() => { if (handle === hd && s.preview && s.preview.ai && !hd.through()) { clearTimeout(lookTimer); lookTimer = window.setTimeout(lookThrough, 300); } });
          if (s.preview && s.preview.overlay) applyOverlay().catch((err) => D.log('model-view', 'overlay', err));
          if (modelTools) { modelTools.attach(); takeUpStep(); }
          drawDraft3d();
          if (aligning) aligning.attach();
          if (findingMarks) findingMarks.attach(candidate ? null : hd);
          closeSpots(); if (askedSpots && !candidate) { spotMarks = D.require('ui/bearbeta/spot-marks').create(hd, askedSpots, { say: (text) => ui.toast.show(text, { kind: 'info' }), off: dropSpots }); }
          if (anyClass) anyClass.attach();
          if (siting) siting.attach();
          // Handles at the ends of the one wall chosen (G7 in 3D): a drag moves that end as the plan's handle does.
          if (shaping) shaping.sync();
          if (!options.onDraw) D.require('viz/model-handles').create(hd, { plan: () => (moved3d.moves && moved3d.read === s.planRead ? moved3d.plan : s.planRead), grab: grab3d, done: (how) => { if (how !== 'held' && modelTools && modelTools.state.tool === 'ends') modelTools.use(''); } });
          const fromViewpoint = !!s.pendingViewpoint;
          if (s.pendingViewpoint) { hd.setViewpoint(s.pendingViewpoint); s.pendingViewpoint = null; }
          if (s.pendingSeen) { const next = s.pendingSeen; s.pendingSeen = null; quietly(showIssueSeen(next)); }
          if (orthoBtn) orthoBtn.toggleAttribute('active', hd.projection() === 'orthographic');
          // A new drawing of the same model (a preview) keeps the section.
          if (s.sectionPlanes && !candidate) hd.setSection(s.sectionPlanes);
          if (sectionBtn) sectionBtn.toggleAttribute('active', hd.section().length > 0);
          if (siteBtn) siteBtn.toggleAttribute('active', s.siteOn);
          if (s.siteOn) drawSite().catch((err) => D.log('model-view', err));
          drawLinks().catch((err) => D.log('model-view', err));
          // Struktur read before the links were known lists them now.
          if (structureStale()) showStructure();
          if (s.viewNext) { const next = s.viewNext; s.viewNext = null; quietly(showSavedView(next)); }
          if (wholeMode) wholeMode.attach(); if (objectWanted !== null) { const id = objectWanted; objectWanted = null; objectAsked = false; openObject(id); shell.showInspector(); } else if (objectAsked) { objectAsked = false; quietly(objects().enter()); } else if (s.object.open) objects().refresh(); scene.attach(hd); cloudColor.attach(); terrainColor.attach(); lineStrip.attach(); designs.attach(); if (editor && editor.attach) editor.attach(); if (layers.hidden().size || putAway.size) { applyHidden(); sayFiltered(); }
          if (s.sectionOpen) sectionEl = sectionPanel();
          sectionHandles();
          if (isolateBtn) isolateBtn.toggleAttribute('active', !!s.isolated);
          // The view cube turns with the camera and takes it to the standard views.
          const cube = /** @type {any} */ (h('dm-viewcube'));
          host.appendChild(cube);
          cube.addEventListener('dm-view', (ev) => { if (handle) handle.standardView(ev.detail.view); });
          hd.onView((cam) => { cube.orientation = hd.orientation(cam); });
          // A new drawing of the same model keeps the colours of Färg efter, or those the issues panel chose; a candidate keeps its own.
          if (dayState) applyDay(dayState); else if (!candidate) applyColors().catch((err) => D.require('ui/overlays').failed(shell, err));
          s.error = '';
          if (!candidate && !(Number(ds.rowCount) > 60000)) readFurther();
          // A filter or a choice made while the model was drawn: the drawing began with the one before.
          if (!candidate && whereSql() !== where) applyFilter();
          if (!s.showSelected && s.picked.length) hd.select(s.picked, { fit: false });
          // A selection made elsewhere shows here: the walls found in Söka, marked in the model.
          const chosen = D.require('data/selection').whereOf(ds.id);
          // What is marked in the model goes before the selection, which is of another time (G755).
          if (chosen && !s.showSelected && !s.picked.length && s.selected === null) {
            const engine = (await datasets.ensureOpen(ds.id)).engine;
            const r = await engine.exec(`select id from data where ${chosen.sql}`);
            hd.select((r[0] ? r[0].values : []).map((row) => Number(row[0])), { fit: true });
          }
          if (s.showSelected && s.selected) {
            s.showSelected = false;
            const ids = s.pendingIds || [s.selected];
            hd.select(ids, { fit: !fromViewpoint });
            s.pendingIds = null;
            // Several (a control point, a clash): all of them marked, also in the inspector's list.
            if (ids.length > 1) s.picked = ids;
            selectElement(s.selected, ids.length > 1 ? 'list' : 'draw').catch((err) => D.log('model', err));
          }
          // The view bar answers for the camera; Markera gives the view the keys, Avmarkera clears the choice.
          // A type shown by itself lies over the model in a view of its own, which the bar then moves.
          const moves = Object.fromEntries(Object.keys(hd.adapter).map((k) => [k, (/** @type {any[]} */ ...a) => ((typeView && typeView.adapter()) || hd.adapter)[k](...a)]));
          actions3d = Object.assign({}, moves, {
            select: () => { leaveTool(); setBoxMode(false); const c = host && host.querySelector('canvas'); if (c) c.focus({ preventScroll: true }); },
            selectBox: () => setBoxMode(true),
            selectMany,
            // Esc goes out of Redigera form before it lets go of the element, as in plan.
            deselect: () => { if (s.boxMode) setBoxMode(false); else if (shaping && shaping.isOn()) shaping.set(false); else letAllGo(); },
          });
          // In plan the bar moves the plan until 3D shows again (arrange).
          if (barEl && !onPlan() && s.view !== 'step' && s.view !== 'graph') barEl.actions = actions3d;
          if (navMode !== 'orbit' && hd.setNavigation) { hd.setNavigation(navMode); scene.moving(navMode); }
          // The inspector is a turn of its own, after the view and its tools (P-893).
          await turns.next();
          if (my !== seq || !host || handle !== hd) return;
          renderInspector();
          await turns.next();
          if (my !== seq || !host || handle !== hd) return;
          if (!candidate) readGeoref(hd);
          // A schedule, costs or an empty site alone (P-734): an empty view says why, and what there is to open instead.
          if (!candidate) await nameMissed(hd);
          if (my !== seq || !host || handle !== hd) return;
          if (left) host.appendChild(D.require('ui/bearbeta/part-open').note(left.ids.length, { change: () => { void quietly(openPart()); }, whole: () => { D.require('ui/bearbeta/part-open').whole(ds.id); void quietly(redrawPart()); } }));
          else if (!candidate && !fedMeshes && facts().format === 'ifc' && !hd.meshes.stats.size) { host.appendChild(nothingDrawn()); drawDraft3d(); }
          // What the engine left out is said in the log too, with the way to IfcOpenShell in the inspector (P-186).
          if (!candidate && failedText()) { if (!host.querySelector('[data-model-nothing]')) sayMissed(hd); shell.log(failedText(), 'warn'); const said = slots.right.querySelector('[data-model-geometry-failed]'); if (said) said.textContent = failedText(); }
        } catch (err) {
          if (my !== seq || !host) return;
          const halted = stop.signal.aborted;
          s.error = halted ? '' : String((err && err.message) || err);
          still = null; drawnCandidate = null; drawFailed = !handle; letSpare();
          replace(host, !halted && err && err.engine ? engineFailed(err) : halted ? h('div', { class: 'dm-stack-sm dm-model-stopped', 'data-model-stopped': '' }, h('p', { class: 'dm-help dm-small', role: 'status', text: t('model.loading.stopped') }),
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.loading.again'), icon: 'refresh-cw', size: 'sm', title: t('model.loading.again.hint'), 'data-model-again': '', onClick: () => drawIfc(++seq) }),
              // It is now that a large model may be wanted in part (G541).
              mayPart() ? ui.button({ label: t('partopen.button'), icon: 'layers', size: 'sm', title: t('partopen.tip'), 'data-model-part-open': '', onClick: () => { void quietly(openPart()); } }) : null)) : h('p', { class: 'dm-error dm-small dm-model-stopped', text: s.error }));
          for (const go of drawnWaiting.splice(0)) go(true);
          shell.log(halted ? t('model.loading.stopped') : s.error, halted ? 'info' : 'error');
        } finally { clearTimeout(offer); }
        // The plan gets the linked models now that their meshes are read.
        if (planning) await planning;
        if (plan && my === seq) await drawLinkedPlan();
      }

      /** The engines that could not draw the model as it stands, so that one that has failed is not offered again. @type {{of: string, names: Set<string>}} */
      const failedWith = { of: '', names: new Set() };
      /** An engine could not draw the model: what it means and what can be done, with the other engine a press away (P-3280); the app changes engine by itself never. @param {any} err viz/model-draw's */
      function engineFailed(err) {
        const of = `${ds.id} ${ds.updatedAt}`; if (failedWith.of !== of) { failedWith.of = of; failedWith.names.clear(); } failedWith.names.add(err.engine);
        const other = err.other && !failedWith.names.has(err.other) ? err.other : null; const engine = other ? draw.nameOf(other) : '';
        return h('div', { class: 'dm-stack-sm dm-model-stopped', 'data-model-failed': err.engine }, h('p', { class: 'dm-error dm-small', role: 'alert', text: err.message }),
          other ? h('p', { class: 'dm-help dm-small', text: t(err.full ? 'model.err.draw.other.full' : 'model.err.draw.other', { engine }) }) : null,
          h('div', { class: 'dm-row-wrap' }, other ? ui.button({ label: t('model.err.draw.with', { engine }), size: 'sm', title: t('model.err.draw.with.hint', { engine }), 'data-model-other-engine': other, onClick: () => useGeometry(other) }) : null,
            ui.button({ label: t('model.err.draw.again'), icon: 'refresh-cw', size: 'sm', title: t('model.loading.again.hint'), 'data-model-again': '', onClick: () => drawIfc(++seq) }),
            mayPart() ? ui.button({ label: t('partopen.button'), icon: 'layers', size: 'sm', title: t('partopen.tip'), 'data-model-part-open': '', onClick: () => { void quietly(openPart()); } }) : null));
      }
      /** The line over a 3D view with nothing in it, with Tidplan and Kostnader when the file has them (P-734). */
      function nothingDrawn() {
        const has = (names) => (facts().types || []).some((x) => names.includes(String(x.name).toUpperCase()) && x.count > 0);
        const open = (kind, key) => ui.button({ label: t(key), size: 'sm', title: t(key + '.hint'), 'data-model-nothing-open': kind, onClick: () => { if (!strip || strip.kind !== kind) toggleStrip(kind); } });
        return h('div', { class: 'dm-plan-3d-note', role: 'status', 'data-model-nothing': '' }, h('span', { text: failedText() || t('model.nothing') }),
          failedText() && draw.geometryOf(ds.id) !== 'ifcopenshell' ? ui.button({ label: t('model.geometry.thorough'), size: 'sm', title: t('model.geometry.thorough.hint'), 'data-model-nothing-open': 'ifcopenshell', onClick: () => useGeometry('ifcopenshell') }) : null,
          has(['IFCTASK', 'IFCWORKSCHEDULE']) ? open('schedule4d', 'model.nothing.schedule') : null, has(['IFCCOSTITEM', 'IFCCOSTSCHEDULE']) ? open('costs5d', 'model.nothing.costs') : null);
      }

      // ---- The installations' flow (P-722) ------------------------------------------------------------------------
      /** The flow last read (analysis/network-flow), of the dataset's own version; a candidate shows the same. @type {{id: string, flow: any, done: Promise<any>}|null} */
      let flowRead = null;
      const hasInstallations = () => !isDxf() && facts().geometry !== 'server' && (facts().types || []).some((x) => D.require('analysis/network-checks').isPart(String(x.name)) && x.count !== 0);
      function readFlow() {
        const id = ds.id;
        if (!flowRead || flowRead.id !== id) {
          const mine = /** @type {any} */ ({ id, flow: null });
          mine.done = D.require('analysis/network-flow').read(id).then((flow) => { mine.flow = flow; return flow; });
          flowRead = mine;
        }
        return /** @type {any} */ (flowRead);
      }
      /** Flöde's choice on the drawing, read the first time it shows; chosen now, an answer without ports is said. @param {any} hd @param {boolean} [asked] */
      function showFlow(hd, asked = false) {
        const mode = s.flowMode || 'hidden';
        const show = (flow) => { const n = hd.setFlow(mode === 'hidden' ? null : flow, mode); host && host.setAttribute('data-model-flow', n.join(',')); };
        if (mode === 'hidden') { show(null); return; }
        readFlow().done.then((flow) => {
          if (handle !== hd || (s.flowMode || 'hidden') !== mode) return;
          show(flow);
          if (asked) saidFlow(flow, mode);
        }).catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** The insulation that parts only have in their material (P-1809), read once for a model's version: [] for none. @type {{key: string, list: Promise<any[]>}|null} */
      let shellsRead = null;
      /** Its switch among the view's fields. @type {any} */
      let shellsSwitch = null;
      function readShells(/** @type {Uint8Array|null} */ candidate) {
        const id = ds.id; const key = id + '|' + (candidate ? bytesKey(candidate) : ds.updatedAt);
        if (!shellsRead || shellsRead.key !== key) {
          const list = D.require('analysis/profile-insulation').shells(id, candidate);
          shellsRead = { key, list }; list.catch(() => { if (shellsRead && shellsRead.key === key) shellsRead = null; });
        }
        return shellsRead.list;
      }
      /** Isolering i materialet on the drawing, and its switch among the fields when the model has any; a proposal's own in its preview (P-1840). @param {any} hd @param {Uint8Array|null} [candidate] */
      function showShells(hd, candidate = drawnCandidate) {
        const piped = () => !!(ai && ai.state && ai.state.changeset) && ai.state.changeset.ops.some((/** @type {any} */ o) => JSON.stringify(o).match(/Ifc(Pipe|Duct|Flow)Segment/));
        if (!hd.setShells || !(hasInstallations() || (candidate && piped()))) return;
        const id = ds.id;
        readShells(candidate).then((list) => {
          if (handle !== hd || !ds || ds.id !== id) return;
          const n = hd.setShells(s.shellsOff ? null : list); if (host) host.setAttribute('data-model-shells', String(n));
          if (list.length && shellsSwitch) shellsSwitch.hidden = false;
        }).catch((err) => D.log('model-view', 'insulation in the material', err));
      }
      /** An answer without ports, or without a way, is said. @param {any} flow @param {string} mode */
      function saidFlow(flow, mode) {
        if (!(flow && (flow.arrows.length || flow.open.length))) ui.toast.show(t(flow && !flow.unplaced ? 'model.flow.none' : 'model.flow.noports'));
        else if (mode === 'flow' && !flow.arrows.length) ui.toast.show(t('model.flow.nodirection'));
      }
      /** The layer of the flow in the plan shown, made the first time it shows. @type {{view: any, layer: Promise<any>}|null} */
      let planFlow = null;
      /** Flöde's choice on the storey in plan (viz/plan-flow). @param {boolean} [asked] */
      function showPlanFlow(asked = false) {
        const view = plan; const mode = s.flowMode || 'hidden'; const box = planHost;
        if (!view || !box || (mode === 'hidden' && (!planFlow || planFlow.view !== view))) return;
        const module = D.require('viz/plan-flow');
        if (!planFlow || planFlow.view !== view) planFlow = { view, layer: module.create(view) };
        Promise.all([planFlow.layer, mode === 'hidden' ? null : readFlow().done]).then(([layer, flow]) => {
          if (plan !== view || (s.flowMode || 'hidden') !== mode) return;
          const floor = view.frame.origin[2]; const heights = ((s.planRead && s.planRead.storeys) || []).map((x) => olStorey.frameOf(x).origin[2]);
          const items = module.itemsOf(flow && { arrows: mode === 'flow' ? flow.arrows : [], open: flow.open }, { toPlan: view.toPlan, from: heights.some((z) => z < floor - 0.01) ? floor : -Infinity,
            to: Math.min(Infinity, ...heights.filter((z) => z > floor + 0.01)), drawn: new Set(view.drawnIds()) });
          box.setAttribute('data-model-plan-flow', layer.set(items).join(','));
          if (asked && mode !== 'hidden') saidFlow(flow, mode);
        }).catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** How many parts slabs would become by a rule per layer, as the core makes them (data/ifc-ops). @param {any[]} ids @param {any[]} layers @returns {Promise<any>} */
      async function countParts(ids, layers) {
        const cs = ai && ai.state ? ai.state.changeset : null; const names = ids.map(stepName); if (!ds || names.includes(null)) return null;
        return D.ensure(['ai'], () => D.require('data/ifc-ops')).then((ops) => ops.layerPartsOf(ds.id, names, layers, cs && cs.ops.length ? D.require('ai/write-tools').toModel(cs) : []));
      }
      /** Python runs already, so a count starts nothing. */
      const partsAtHand = () => { const b = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null; return !!b && (b.state === 'ready' || b.state === 'busy'); };
      /** How an element's body is made in the file shown (data/ifc-shape), for the tools that measure on it. @param {any} id */
      async function shapeRead(id) { const src = shownFile(); return src ? D.require('data/ifc-step').shape(src.key, src.bytes, Number(id)) : null; }
      /** The model's open ports for Rör, kanal och kabelstege, read when the tool first asks. */
      function openPorts() {
        if (!hasInstallations()) return [];
        const r = readFlow();
        r.done.catch((err) => D.log('model-view', 'ports', err));
        return r.flow ? r.flow.open : [];
      }
      /** The model's pipes, ducts and cable carriers that a run may branch off from (analysis/network-flow `segments`), read when the tool first asks. */
      let runsRead = /** @type {{id: string, now: any}|null} */ (null);
      function openRuns() {
        if (!hasInstallations()) return null;
        if (!runsRead || runsRead.id !== ds.id) { const mine = runsRead = { id: ds.id, now: null }; D.require('analysis/network-flow').segments(ds.id).then((got) => { mine.now = got; }).catch((err) => D.log('model-view', 'runs', err)); }
        return runsRead.now;
      }

      // ---- Rooms in 3D (B-189) ------------------------------------------------------------------------------------
      /** The rooms' shapes last read by file, two files at most, so that a new drawing of the same file reads them once. */
      const roomsRead = /** @type {Map<string, Promise<any[]>>} */ (new Map());
      /** The rooms' shapes of a file (engines/ifc `spaces` with `solid`). @param {string} id @param {Uint8Array} bytes @returns {Promise<any[]>} */
      function readRooms(id, bytes) {
        const mark = id + '/' + fileMark(bytes);
        if (!roomsRead.has(mark)) {
          if (roomsRead.size > 1) roomsRead.delete(roomsRead.keys().next().value);
          roomsRead.set(mark, D.require('engines/ifc-said').spaces(bytes, { solid: true }));
          /** @type {Promise<any[]>} */ (roomsRead.get(mark)).catch(() => roomsRead.delete(mark));
        }
        return /** @type {Promise<any[]>} */ (roomsRead.get(mark));
      }
      /** The STEP ids of the rooms (IfcSpace) of the dataset, read once. @type {{id: string, ids: Promise<Set<number>>}|null} */
      let roomIds = null;
      /** A cheap mark of a file: its length and a sample of its bytes. @param {Uint8Array} bytes */
      const fileMark = (bytes) => { let x = bytes.length; for (let i = 0; i < bytes.length; i += 4093) x = (x * 31 + bytes[i]) >>> 0; return x + ':' + bytes.length; };
      /**
       * The rooms on a drawing: hidden unless Rum shows them, or a room is chosen (in 3D, in Struktur, a zone's rooms, a hit from
       * Söka) or coloured; their shapes are read the first time they are wanted. @param {any} hd
       */
      function wireWholes(hd) {
        const plain = hd.select; let asked = /** @type {any} */ (null);
        const formless = (ids) => ids.some((id) => !hd.meshes.byElement.has(Number(id)));
        hd.select = (ids, o) => {
          asked = ids; const list = ids || [];
          if (!formless(list)) return plain(ids, o);
          const n = plain(wholes().expand(list), o);
          if (!structuresRead() && mayHaveWholes()) quietly(wholes().ready().then(() => { if (asked === ids && handle === hd) plain(wholes().expand(list), o); }));
          return n;
        };
      }
      function wireRooms(hd) {
        const plainSelect = hd.select; const plainColors = hd.setColors;
        let asked = null;
        const want = (ids, then) => {
          if (hd.rooms() || !ids.length || isDxf()) return;
          const id = ds.id;
          if (!roomIds || roomIds.id !== id) roomIds = { id, ids: model.rowsOf(id, "select id from data where typ = 'IfcSpace'").then((rows) => new Set(rows.map((r) => Number(r.id)))) };
          roomIds.ids.then((spaces) => (ids.some((x) => spaces.has(Number(x))) ? loadRooms(hd).then(then) : null)).catch((err) => D.log('model-view', 'rooms', err));
        };
        hd.select = (ids, o) => {
          asked = ids;
          const n = plainSelect(ids, o);
          want(ids || [], () => { if (asked === ids && o && o.fit && handle === hd) plainSelect(ids, o); });
          return n;
        };
        hd.setColors = (groups) => { const n = plainColors(groups); want((groups || []).flatMap((g) => g.ids || []), () => {}); return n; };
        showRooms(hd);
      }
      /** Rum's choice on the drawing, the shapes read first when they show. @param {any} hd */
      function showRooms(hd) {
        hd.setRoomMode(s.roomMode || 'hidden');
        if (s.roomMode && s.roomMode !== 'hidden') loadRooms(hd).catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** The rooms' shapes read (engines/ifc `spaces` with `solid`) and given to the drawing, once per drawing. @param {any} hd */
      function loadRooms(hd) {
        if (!hd.roomsLoading) {
          const id = ds.id;
          hd.roomsLoading = (async () => {
            const bytes = s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(id)) || {}).bytes;
            if (!bytes || !ds || ds.id !== id) return;
            const list = await readRooms(id, bytes);
            if (handle === hd) hd.setRooms(list);
          })();
        }
        return hd.roomsLoading;
      }

      // ---- DXF ------------------------------------------------------------------------------------------------
      /** What changes the drawing (P-453): the forms of the marked objects, Rita and its pointing. */
      const dxfEdit = dxfEditing.create(ctx, {
        datasetId: () => ds.id, svg: () => svgEl, layers: () => facts().layers || [], units: () => D.require('data/kinds').drawingUnit(facts()), fixed: (id) => id > (facts().entities || 0) - (facts().extra || 0), render: () => { if (slots) renderInspector(); },
        picked: () => (s.picked.length ? s.picked : s.selected ? [s.selected] : []).map(Number),
        select: (ids) => { s.picked = ids; selectElement(ids.length ? ids[ids.length - 1] : null, 'list'); },
        scale: () => { const r = svgEl.getBoundingClientRect(); return Math.max(box.w / Math.max(r.width, 1), box.h / Math.max(r.height, 1)); },
        place: (x, y) => {
          if (!svgEl || !box) return null;
          const r = svgEl.getBoundingClientRect(); const k = Math.min(r.width / box.w, r.height / box.h);
          const [ox, oy] = svgEl.dmOrigin;
          return k > 0 ? [ox + box.x + (x - r.left - (r.width - box.w * k) / 2) / k, -(oy + box.y + (y - r.top - (r.height - box.h * k) / 2) / k)] : null;
        },
      });
      async function drawDxf(my) {
        const text = await model.drawing(ds.id);
        if (my !== seq || !host) return;
        if (!text) { replace(host, h('p', { class: 'dm-error dm-small', text: t('model.err.nofile') })); return; }
        svgEl = D.require('viz/svg-clean').element(text);
        if (!svgEl) { replace(host, h('p', { class: 'dm-error dm-small', text: t('model.err.nofile') })); return; }
        svgEl.setAttribute('class', 'dm-dxf-svg');
        svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        const parts = String(svgEl.getAttribute('viewBox') || '0 0 1 1').split(/\s+/).map(Number);
        // What data/model took off a drawing in map coordinates (nearZero): the places pointed out and the draft count it in.
        svgEl.dmOrigin = String(svgEl.getAttribute('data-origin') || '0 0').split(' ').map(Number);
        if (s.dxfOf === ds.id && box && dxfOrigin && !s.sheet) box = Object.assign({}, box, { x: box.x + dxfOrigin[0] - svgEl.dmOrigin[0], y: box.y + dxfOrigin[1] - svgEl.dmOrigin[1] });
        dxfOrigin = svgEl.dmOrigin;
        svgEl.dmHome = { x: parts[0], y: parts[1], w: parts[2], h: parts[3] }; svgEl.dmModelBox = svgEl.getAttribute('viewBox');
        // A drawing drawn again after a change keeps its place on the screen.
        const kept = s.dxfOf === ds.id ? box : null; box = kept || Object.assign({}, svgEl.dmHome);
        s.dxfOf = ds.id;
        applyDxfBox();
        // The file's own colours, with enough contrast against the view: rules beside the drawing, which itself stays as it is.
        const contrast = D.require('viz/contrast'); const colours = h('style', { 'data-dxf-colours': '' });
        dxfColours = () => { colours.textContent = contrast.rules(text, contrast.theme().surface, '.dm-dxf-svg'); };
        dxfColours();
        replace(host, svgEl, colours);
        if (s.sheet) { showSheet(); if (kept) { box = kept; applyDxfBox(); } }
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
          dxfEdit.hover(ev);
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
          if (dxfEdit.click(ev)) return;
          const target = /** @type {Element} */ (ev.target);
          const hit = target && target.closest ? target.closest('[data-id]') : null;
          const id = hit ? Number(hit.getAttribute('data-id')) : null;
          // Shift or Ctrl adds the object to the marked, or takes it away.
          if (id && (ev.shiftKey || ev.ctrlKey || ev.metaKey)) selectElement(id, 'draw', { stack: [], toggle: true }); else selectElement(id, 'draw');
        };
        // The keys, while the drawing has focus: the arrows move, + and − zoom, Home shows all and F the marked object.
        const onKey = (ev) => {
          if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
          if (!looking() && dxfEdit.key(ev)) { ev.preventDefault(); return; }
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
      /** The model or one of the drawing's layouts (P-603), each with its own extent. */
      function sheetSelect() {
        const el = /** @type {any} */ (h('dm-select', { 'aria-label': t('dxf.sheet'), title: t('dxf.sheet.tip'), inline: true, 'data-dxf-sheet': '' }));
        el.options = [{ value: '', label: t('dxf.sheet.model') }].concat(facts().layouts.map((l, i) => ({ value: String(i + 1), label: l.name })));
        el.value = facts().layouts[Number(s.sheet) - 1] ? s.sheet : '';
        el.addEventListener('change', () => { s.sheet = el.value; showSheet(); if (dxfEdit.active()) dxfEdit.use(''); else renderInspector(); });
        s.sheetEl = el;
        return el;
      }
      /** Shows the sheet chosen and its extent; the model's own groups lie directly in the picture. */
      function showSheet() {
        if (!svgEl) return;
        const wanted = (facts().layouts || [])[Number(s.sheet) - 1];
        const shown = wanted ? Array.from(svgEl.children).find((g) => g.getAttribute('data-layout') === wanted.name) : null;
        for (const g of svgEl.children) { if (g.hasAttribute('data-layout')) g.style.display = g === shown ? 'inline' : ''; else g.style.visibility = shown ? 'hidden' : ''; }
        const parts = String((shown && shown.getAttribute('data-box')) || svgEl.dmModelBox).split(/\s+/).map(Number);
        box = { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
        svgEl.dmHome = Object.assign({}, box);
        applyDxfBox();
      }
      function markDxf(id) {
        for (const el of svgEl.querySelectorAll('.dm-dxf-selected')) el.classList.remove('dm-dxf-selected');
        if (!id) return;
        for (const one of s.picked.length ? s.picked : [id]) {
          const el = svgEl.querySelector(`[data-id="${Number(one)}"]`);
          if (el) el.classList.add('dm-dxf-selected');
        }
      }

      // ---- Georeferering (B-201) --------------------------------------------------------------------------------------
      /** The georeference of the model and its links read from their files, once the model is drawn (its extent is one of the facts). */
      function readGeoref(hd) {
        if (facts().points || facts().geometry === 'server' || !/^IFC/i.test(facts().schema || '')) return;
        if (!geo) {
          geo = georefSection.create({ look: looking, onRita: () => toRita({ keys: { openModelGeoref: { datasetId: ds.id } } }), datasetId: ds.id, name: () => (ds ? ds.name : ''), changed: () => { if (slots) renderInspector(); },
            waiting: (slot) => { const st = slot ? fileSessions.get(slot) && fileSessions.get(slot).state : ai && ai.state; return !!st && st.changeset.ops.some((op) => ['normalize_georeference', 'set_site', 'rebase_coordinates'].includes(op.tool)); },
            add: addGeoref, place: () => { if (!placing) togglePlacing(); }, align: (slot) => { if (fedFiles.some((f) => f.slot === slot)) toggleAligning(slot); }, building: toggleSiting });
        }
        const own = fedMeshes ? Array.from(fedMeshes.byElement.keys()).filter((id) => !fed.isLinked(id) && fedMeshes.stats.has(id)) : null;
        quietly(geo.read(own && !own.length ? null : hd.boundsIfc(own)));
      }
      /** A step normalize_georeference (or set_site) into the model's change set (slot 0) or a linked file's own. @returns {Promise<any>} write-tools' result */
      async function addGeoref(slot, args, tool = 'normalize_georeference') {
        const id = ds && ds.id;
        await D.ensure(['ai']);
        if (!slots || !ds || ds.id !== id) return {};
        const panel = slot ? fileSession(slot) : null;
        const out = (slot ? (panel ? panel.add(tool, args) : { error: t('model.federation.readonly') }) : toolAdd(tool, args)) || {};
        if (out.error) ui.toast.show(String(out.error), { kind: 'error' });
        renderInspector();
        return out;
      }
      /** The section: folded while all is well and open when something deviates, each remembered by itself, or as asked for by another mode. */
      function georefPart() {
        const got = geo && !isDxf() ? geo.content() : null;
        if (!got) return null;
        const el = /** @type {any} */ (inspector.fold({ view: 'model', id: got.deviations ? 'georef' : 'georef-ok', heading: t('georef.title'), memory: 'model.inspector', closed: !got.deviations, working: toolWorks(), held: geoAsked,
          tip: t('georef.tip'), count: got.deviations || '', attrs: { 'data-model-inspector-section': 'georef' } }, got.nodes));
        if (geoAsked) el.addEventListener('dm-toggle', (ev) => { if (ev.detail && !ev.detail.open) geoAsked = false; });
        return el;
      }

      // ---- the inspector --------------------------------------------------------------------------------------
      /** The words of properties and quantities, the same wherever they are listed (G577). */ const propertyPick = () => D.require('ui/bearbeta/property-pick');
      function kv(items) { const el = /** @type {any} */ (h('dm-kv')); el.items = items.filter(Boolean); return el; }
      function renderInspector() { return quietly(drawInspector()); }
      /**
       * A section of the inspector that folds (F585 d): its fold remembered while no tool works; while one works it starts folded,
       * so that the tool's options and Ändringar have the room, and a fold made by hand then lasts until the tool is let go.
       * @param {string} id @param {string} heading @param {boolean} closed folded by default @param {any[]} children
       */
      function section(id, heading, closed, children) {
        return inspector.fold({ view: 'model', id, heading, memory: 'model.inspector', closed, working: toolWorks(), attrs: { 'data-model-inspector-section': id } }, children);
      }
      /** The tool's head over its options in the small panel over the bar (under 1100 px). @param {any} head model-tools' `title` */
      const dockHeading = (head) => (head ? h('h4', { class: 'dm-model-tool-heading', 'data-model-tools-heading': head.tool, 'data-tip': head.tip || null, text: head.text }) : null);
      /** Whether a modelling tool is at work (its options then have the inspector's room). */
      const toolWorks = () => !!(modelTools && modelTools.state.tool) && !isDxf();
      /**
       * A panel opened from the bar's menus, as a section of the inspector headed as the panel (B-154); the panel's own heading,
       * which it draws again as it redraws itself, is hidden in it. @param {string} id @param {string} key the heading's text key
       * @param {HTMLElement} el
       */
      function panelSection(id, key, el, title = '') {
        return inspector.fromCard({ view: 'model', id, heading: title || t(key), memory: 'model.inspector', working: toolWorks(), held: true, attrs: { 'data-model-inspector-panel': id } }, el);
      }
      /** The classes of places, whose LongName stands where an element's Tag does. */ const PLACES = /^Ifc(Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatial(Structure)?Element|Facility|FacilityPart|FacilityPartCommon|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart)$/i;
      /** Whether what is chosen is a place. */ let placeChosen = false;
      /** The panels the inspector showed when it was drawn last, and for which model. */ let panelsShown = /** @type {{id: any, ids: Array<string|null>}|null} */ (null);
      /** The drawing of the inspector asked last: one asked before it, still reading, never draws over it with what was true then. */ let inspectorTurn = 0;
      async function drawInspector() {
        if (!slots) return;
        const my = seq; const turn = ++inspectorTurn; const inPanel = slots.right.contains(document.activeElement);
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
            D.require('data/kinds').drawingUnit(f) ? { label: t('model.field.units'), value: D.require('data/kinds').drawingUnit(f) } : null,
            f.place && f.place.crs ? { label: t('model.field.crs'), value: D.require('data/geo').crsText(f.place.crs) } : null,
            { label: t('model.field.entities'), value: i18n.formatNumber(f.entities || 0) },
            { label: t('model.field.blocks'), value: i18n.formatNumber(f.blocks || 0) },
            f.crs && !(f.place && f.place.crs) ? { label: t('dxf.field.crs'), value: String(f.crs) } : null,
            // What the reader has no picture of: it stays in the file, and follows when the drawing is changed (P-454).
            (f.unread || []).length ? { label: t('dxf.field.unread'), value: f.unread.map((x) => `${x.name} (${i18n.formatNumber(x.count)})`).join(', ') } : null,
            f.cut ? { label: t('dxf.field.cut'), value: t('dxf.field.cut.text') } : null,
          ]));
          facts_.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('dxf.geo.button'), icon: 'map', size: 'sm', title: t('dxf.geo.tip'), 'data-dxf-geo': '',
            onClick: () => D.ensure(['share'], () => D.require('ui/share/dxf-choices')).then((x) => x.toPlaces(ctx, ds, s.hidden)).catch((err) => D.require('ui/overlays').failed(shell, err)) })));
        } else {
          facts_.push(kv([
            { label: t('model.field.format'), value: f.schema || 'IFC' },
            f.project ? { label: t('model.field.project'), value: f.project } : null,
            f.building ? { label: t('model.field.building'), value: f.building } : null,
            f.application ? { label: t('model.field.application'), value: programOf(f.application) } : null,
            { label: t(/^la[sz]$/.test(f.format || '') ? 'las.field.classes' : 'model.field.elements'), value: i18n.formatNumber(f.elements || 0) },
            f.units && f.units.LENGTHUNIT ? { label: t('model.field.units'), value: f.units.LENGTHUNIT } : null,
            f.points ? { label: t('las.field.points'), value: D.require('data/kinds').pointsText(f) } : null,
            f.colorBy ? { label: t('las.field.colorBy'), value: t('las.colorBy.' + f.colorBy) } : null,
            handle && !f.points ? { label: t('model.field.triangles'), value: i18n.formatNumber(ownTriangles === null ? handle.info.triangles : ownTriangles) } : null,
          ].concat(party.facts(ds))));
          // A file that does not say which axis is up (G461): the person sees it lying, and turns it here.
          if (isMesh() && /^(obj|stl)$/.test(f.format || '')) facts_.push(D.require('ui/basic').select(t('meshifc.up'), ['y', 'z'].map((a) => ({ value: a, label: a.toUpperCase() })), f.up === 'y' ? 'y' : 'z',
            (v) => { const id = ds.id; D.ensure(['import'], () => D.require('io/importers/mesh')).then((x) => x.turnUp(id, v)).catch((err) => D.require('ui/overlays').failed(shell, err)); }, { title: t('mesh.up.tip'), 'data-model-mesh-up': '' }));
          // The responsible party is written in the file as a step of the recipe (ui/bearbeta/party); the new version redraws the view.
          if (f.geometry !== 'server' && !isMesh()) facts_.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t(party.of(ds) ? 'party.change' : 'party.set'), icon: 'building-2', size: 'sm', title: t('party.button.hint'), 'data-model-party': '',
            onClick: () => party.open(ctx, ds).catch((err) => D.require('ui/overlays').failed(shell, err)) }),
          /^IFC/i.test(f.schema || '') && !f.points && !(s.preview && s.preview.bytes) && !looking() ? ui.button({ label: t('party.parts.button'), icon: 'layers', size: 'sm', title: t('party.parts.tip'), 'data-model-party-parts': '', onClick: openPartyParts }) : null));
          // Öppna i FreeCAD and Öppna i Bonsai, when the bridge is connected and lets the app open models (--allow-edit).
          if (f.geometry !== 'server') { const edit = editApps.panel(ctx, ds); if (edit) facts_.push(edit); }
          if (proposals) facts_.push(proposals.el);
          if (!f.points) { const files = filesPart(); if (files) view.push(files); }
          if (!f.points) { const legend = colorPart(); if (legend) view.push(legend); }
          if (!f.points) { const detailSel = detailPart(); if (detailSel) detail.push(detailSel); }
          if (f.geometry !== 'server' && !f.points && /^IFC/i.test(f.schema || '') && !(s.preview && s.preview.bytes)) detail.push(geometryPart());
        }
        const pictures = handle && !isDxf() ? D.require('ui/bearbeta/surface-pictures').part({ id: ds.id, surfaces: handle.meshes.surfaces, editable: !looking() && f.geometry !== 'server' && !/^IFC2X3/i.test(f.schema || ''), ops: () => (ai ? ai.state.changeset.ops : []),
          addAll: (steps) => { const out = session('change').addSteps(steps, { from: 'pictures' }); dropSession(); renderInspector(); return out; }, redraw: () => { letGo(); return drawIfc(++seq); } }) : null;
        if (pictures) view.push(pictures);
        if (!isDxf() && cloudColor.any()) { cloudColor.draw(); view.push(cloudColor.el); }
        if (terrainColor.any()) { terrainColor.draw(); view.push(terrainColor.el); }
        const lineLegend = isDxf() ? null : lineStrip.part();
        if (filterEl) view.unshift(filterEl);
        // A site or a building chosen in Struktur is shown with Ändra though its elements are marked with it (#13).
        const own = (s.stackFrom === 'structure' || s.stackFrom === 'graph') && s.selected !== null && s.selected === s.structureOwn;
        const selected = s.selected && (s.picked.length <= 1 || own) ? (await elementRow(s.selected)) || (own ? ownRow() : null) : null;
        s.lastElement = selected; sayMeasures(selected);
        const linked = !!selected && fed.isLinked(Number(selected.id));
        const listed = handle && !isDxf() ? await stackPart() : null;
        if (my !== seq || turn !== inspectorTurn || !slots) return;
        // The class read for the element chosen gives its own tools in the strip where no plan holds it (F604 a).
        const type = selected && !isDxf() && !linked ? String(selected.typ || '') : '';
        if (type !== (s.selectedType || '')) { s.selectedType = type; if (modelTools) modelTools.render(); }
        if (listed) element.push(listed);
        if (selected) {
          element.push(...(isDxf() ? dxfSelected(selected) : linked ? await linkedSelected(selected) : await ifcSelected(selected)));
          const block = D.require('ui/kinds/comment-block');
          if (!linked) element.push(block.create(ctx, ds, block.targetOf(ds, `element:${s.selected}`, selected.namn || `${selected.typ} ${s.selected}`, () => s.selected)));
        } else if (isDxf() && s.picked.length > 1) { const rows = (await Promise.all(s.picked.slice(0, 1000).map(elementRow))).filter(Boolean); element.push(dxfEditing.several(rows), ...(looking() ? [] : dxfEdit.selected(rows))); }
        else if (!listed) element.push(h('p', { class: 'dm-help dm-small', text: t(isDxf() ? 'dxf.select.hint' : 'model.select.hint') }));
        if (modelTools && !isDxf() && !isMesh()) element.push(modelTools.library);
        if (my !== seq || turn !== inspectorTurn || !slots) return;
        // The top, what is being worked on (F585 d, B-150): the tool's options, Ändringar, then the panels opened from the bar's menus.
        const top = [];
        const working = toolWorks();
        const st = ai && ai.state;
        // Fråga AI, a section that opens the AI panel in it (B-153); it folds while a tool works unless the AI is busy or has changes.
        const askAi = isDxf() ? null : inspector.ai({ view: 'model', shown: aiShown, panel: ai && aiShown ? ai.el : null, working,
          held: !!st && (st.busy || st.previewing || st.approving || st.proposing || !!st.preview || st.changeset.ops.length > 0),
          toggleAttr: 'data-model-ai-toggle', onOpen: () => toggleAi(), onClose: () => toggleAi() });
        const toolOn = !!modelTools && !isDxf() && modelTools.active();
        // Under 1100 px, or with the inspector closed, the tool's options are a small panel over the bar.
        const docked = toolOn && narrow() && !!dockEl;
        const head = toolOn ? modelTools.title() : null;
        toolSection = toolOn && !docked ? inspector.tool({ heading: head ? head.text : t('model.edit.options'), tip: head ? head.tip : '',
          headAttrs: { 'data-model-tools-heading': head ? head.tool : '' }, attrs: { 'data-model-tools-panel': '' } }, modelTools.el) : null;
        if (toolSection) top.push(toolSection);
        if (!docked) toolFold.off();
        if (dockEl) { if (docked && head && toolFold.on() && modelTools.draws()) replace(dockEl, toolFold.show(dockHeading(head), head.tool, modelTools.el)); else if (docked) replace(dockEl, dockHeading(head), modelTools.el); else if (dockEl.firstChild) replace(dockEl); dockEl.hidden = !docked; }
        changesIn = changesShown() && !looking();
        syncWaiting(); syncStrip();
        // Ändringar, what it is and that Python previews it the heading's tip (B-151, B-154).
        changesSection = changesIn ? inspector.fold({ view: 'model', id: 'changes', heading: t('changes.title'), memory: 'model.inspector', working, held: !!st.changeset.ops.length || st.waiting.length > 0 || ai.comparing(),
          tip: `${t('changes.hint')} ${t('ai.change.python')}`, count: i18n.formatNumber(st.changeset.ops.length), headAttrs: { 'data-changes-heading': '' },
          attrs: { 'data-model-inspector-section': 'changes' } }, ai.changesEl) : null;
        if (changesSection) top.push(changesSection);
        // Ändringar i flera filer: tried, approved and undone together (P-12).
        if (!together && fileSessions.size && D.has('ui/bearbeta/changes-together') && Array.from(fileSessions.values()).some((p) => p.state.changeset.ops.length)) ensureTogether();
        const all = together ? together.part() : null;
        if (all && !looking()) top.push(inspector.fold({ view: 'model', id: 'changes-together', heading: t('together.title'), memory: 'model.inspector', working, held: true, tip: t('together.tip'), attrs: { 'data-model-inspector-section': 'changes-together' } }, all));
        // Ändringar i <fil>: each linked file's own change set (federation step 2).
        for (const [slot, panel] of fileSessions) {
          if (looking()) break;
          const fst = panel.state;
          if (!fst.changeset.ops.length && !fst.waiting.length && !fst.preview && !fst.previewing && !fst.approving) continue;
          const file = fedFiles.find((f) => f.slot === slot);
          top.push(inspector.fold({ view: 'model', id: 'changes-' + slot, heading: t('model.federation.changes', { name: file ? file.name : String(slot) }), memory: 'model.inspector', working, held: true,
            tip: `${t('model.federation.changes.tip')} ${t('ai.change.python')}`, count: i18n.formatNumber(fst.changeset.ops.length), headAttrs: { 'data-changes-heading': String(slot) },
            attrs: { 'data-model-inspector-section': 'changes-' + slot, 'data-model-file-changes': String(slot) } }, panel.changesEl));
        }
        // The chosen task's fields: over the chart where the inspector is not in sight, as the tool's options.
        const fields = isDxf() ? null : taskFields();
        if (fields) { if (narrow()) strip.view.dock(); else top.push(panelSection('schedule-task', 'schedule4d.title', fields)); }
        if (issues) top.push(panelSection('issues', 'issues.title', issues.el));
        if (compare) top.push(panelSection('compare', 'compare.title', compare.el));
        if (placing && !isDxf()) top.push(panelSection('place', 'place.title', placing.el));
        if (aligning && !isDxf()) top.push(panelSection('align', 'placelink.title', aligning.el));
        if (siting && !isDxf()) top.push(panelSection('site-building', 'sitebuilding.title', siting.el));
        if (coordinating && !isDxf()) top.push(panelSection('coordination', 'coord.title', coordinating.el));
        if (phasesPanel && !isDxf()) top.push(panelSection('phases', 'model.phases.title', phasesPanel.el));
        if (approvalsPanel && !isDxf()) top.push(panelSection('approvals', 'model.approvals.title', approvalsPanel.el));
        if (findingMarks && !isDxf()) top.push(panelSection('finding-marks', 'findingmarks.title', findingMarks.el));
        if (anyClass && !isDxf()) top.push(panelSection('anyclass', 'anyclass.title', anyClass.el));
        if (basisPanel && !isDxf()) top.push(panelSection('basis', 'basis.title', basisPanel.el));
        if (structureNew && structureNew.sync) structureNew.sync();
        if (structureNew && !isDxf()) top.push(panelSection('structure-new', structureNew.el.hasAttribute('data-structure-change') ? 'model.structure.change' : 'model.structure.new', structureNew.el, structureNew.title));
        panels3d = sees3d();
        if (s.sectionOpen && sectionEl && panels3d && !isDxf()) top.push(panelSection('section', 'model.section.title', sectionEl));
        if (!isDxf() && designs.state.open) top.push(panelSection('designs', 'designs.title', designs.el));
        if (!isDxf() && ways.state.open) top.push(panelSection('ways', 'ways.title', ways.el));
        if (!isDxf()) for (const [id, key, el] of scene.panels()) if (id !== 'scene' || panels3d) top.push(panelSection(id, key, el));
        const said = s.layerItem;
        if (said && s.siteLayers.has(said.layer.id)) top.push(section('layer-item', t('model.site.item.title'), false, [kv([{ label: t('model.site.item.layer'), value: said.layer.name }].concat(said.facts || [])),
          said.facts && !said.facts.length ? h('p', { class: 'dm-help dm-small', text: t('model.site.item.none') }) : null].filter(Boolean)));
        const georefEl = georefPart();
        // What the object chosen has, then what the model has with Fråga AI last, as it reads the model (P-3164, B-435); with nothing chosen the model first.
        const parts = [wholeSection(), flatOriginSection(), usedSection(), originSection(), needsSection(), shapeSection(), partsSection(), impactSection(), logSection(), historySection(), detailSection('bounds'), roadPlaceSection()];
        const ofObject = [section('element', t(isDxf() ? 'dxf.inspector.object' : 'model.inspector.element'), false, element), ...parts];
        const ofModel = [
          // The road is painted: what the colours mean stands open, not folded into Visning och filter.
          lineLegend ? section('line-strip', lineStrip.title(), false, [lineLegend]) : null, viewSection(view),
          section('model', t(isDxf() ? 'model.facts' : 'model.inspector.model'), false, facts_),
          figuresSection(), detailSection('alignments'), analysisSection(),
          isDxf() && !s.sheet && !looking() ? section('draw', t('dxf.draw.title'), true, dxfEdit.drawing()) : null,
          georefEl,
          heavySection(),
          detail.length ? section('detail', t('model.inspector.detail'), true, detail) : null, askAi];
        const chosen = !!selected || s.stack.length + s.picked.length > 0 || parts.some(Boolean);
        inspector.place(slots.right, [...top, ...(chosen ? [...ofObject, ...ofModel] : [...ofModel, ...ofObject])], `${s.id}|${s.selected}`);
        // Another object chosen in the view or the structure: its sections are seen, however far down the panel was read. Chosen in the panel itself, the panel stays.
        const chosenNow = chosen ? `${s.id}|${s.selected}|${s.picked.length > 1 ? s.picked.join(',') : ''}` : '';
        if (chosenNow && chosenNow !== chosenWas && !inPanel) slots.right.scrollTop = 0; chosenWas = chosenNow;
        // A panel opened by a button further down stands at the inspector's top: it is shown, not opened out of sight.
        const open = Array.from(slots.right.querySelectorAll('[data-model-inspector-panel]')); const known = panelsShown && panelsShown.id === s.id ? panelsShown.ids : null;
        panelsShown = { id: s.id, ids: open.map((x) => x.getAttribute('data-model-inspector-panel')) };
        const fresh = known && open.find((x) => !known.includes(x.getAttribute('data-model-inspector-panel')));
        // So is a tool's section when the tool was just chosen (G318).
        const asked = toolAsked && toolSection ? toolSection : fresh || (aiAsked && aiShown ? askAi : null); toolAsked = false; aiAsked = false;
        // And one opened under the others, below what is seen (G418): a third of the inspector of it, or all of a short one, is in sight.
        if (asked) { const at = asked.getBoundingClientRect(); const seen = slots.right.getBoundingClientRect(); if (at.top < seen.top || at.top + Math.min(at.height, seen.height / 3) > seen.bottom) asked.scrollIntoView({ block: 'start' }); }
        if (asked && asked === askAi && ai) inspector.follow(ai.el);
        if (compare) compare.followChosen();
        if (strip && strip.view.follow) strip.view.follow();
        // The form stands at the inspector's top, but is asked for further down (Helhet), or in Struktur while the inspector is shut.
        if (formAsked && structureNew) { formAsked = false; shell.showInspector(); (structureNew.el.closest('[data-model-inspector-panel]') || structureNew.el).scrollIntoView({ block: 'start' });
          // Asked for in a menu, whose button would have the focus: the name is written at once (G540).
          const first = /** @type {any} */ (structureNew.el.querySelector('dm-input')); if (first) setTimeout(() => { if (first.isConnected) first.focus(); }, 0); }
        if (georefEl && geoAsked) {
          georefEl.reveal();
          if (geoScroll) { geoScroll = false; shell.showInspector(); georefEl.scrollIntoView({ block: 'start' }); }
        }
        editorToTop();
      }
      /** The element whose shape Form reads: the one chosen alone, of this model's own file; null otherwise. */
      const shapeOf = () => (ds && !isDxf() && s.selected && s.picked.length <= 1 && !fed.isLinked(Number(s.selected)) && !recordOnly() && facts().geometry !== 'server' ? Number(s.selected) : null);
      /** The file shown, for what is read of an element there, or null. */
      function shownFile() {
        if (!ds) return null;
        const id = ds.id; const b = s.preview && s.preview.bytes ? s.preview.bytes : null;
        return { key: b ? bytesKey(b) : id + ':' + (ds.updatedAt || '') + datasets.waits(id), bytes: async () => b || ((await model.original(id)) || {}).bytes || null, ops: opsToCome() };
      }
      /** Form, made with the first element chosen; its steps go through the tools, so that Ångra steg takes one change back whole. */
      function ensureShape() {
        if (!shaping) shaping = D.require('ui/bearbeta/shape-section').create({ element: shapeOf, look: looking, view: () => (flat() || !handle || (modelTools && modelTools.state.tool) ? null : handle),
          onChange: () => { if (modelTools) modelTools.render(); renderInspector(); }, refused: (text) => ui.toast.show(text, { kind: 'info' }),
          snapping: () => (modelTools ? { on: modelTools.snapping.on, step: modelTools.state.grid } : { on: true, step: 0.1 }),
          source: shownFile,
          add: (steps) => withTools((tools) => { const id = shapeOf(); if (!tools.addAll(D.require('ui/bearbeta/wall-moves').along(steps, handle && handle.typeOf ? handle.typeOf(id) : '')) && tools.state.error) ui.toast.show(tools.state.error, { kind: 'error' }); renderInspector(); }) });
        return shaping;
      }
      /** Visning och filter, with the presentation layers of a file the app has, read when it is unfolded. @param {any[]} view */
      function viewSection(view) {
        const own = !isDxf() && !facts().points && facts().geometry !== 'server' && /^IFC/i.test(facts().schema || '');
        const el = viewPart = section('view', t('model.inspector.view'), true, own ? view.concat([layers.el]) : view); if (filtersOn()) el.setAttribute('count', i18n.formatNumber(filtersOn()));
        if (own) { el.addEventListener('dm-toggle', () => { void layers.sync(); }); queueMicrotask(() => { void layers.sync(); }); }
        return el;
      }
      /** Form in the inspector, read when it is unfolded. */
      function shapeSection() {
        if (shapeOf() === null) { if (shaping) shaping.sync(); return null; }
        const mine = ensureShape();
        // Moved to the new section its field loses the focus, which the drawing below gives back.
        mine.hold();
        const el = section('shape', t('model.shape.title'), true, [mine.el]);
        el.addEventListener('dm-toggle', () => mine.sync());
        queueMicrotask(() => mine.sync());
        return el;
      }
      /** A step from the inspector into the change set, waited for while the AI's group loads; {error} in the app's words. @param {string} name @param {any} args */
      async function toolStep(name, args) {
        let out = toolAdd(name, args) || {};
        if (out.pending) { await out.pending.catch(() => null); out = toolAdd(name, args) || {}; }
        return out.error && D.has('ai/core-words') ? { error: D.require('ai/core-words').wordsOf(String(out.error)) } : out;
      }
      /** Whether the same step waits in Ändringar already (P-1786): a button pressed twice adds it once. @param {string} tool @param {Record<string, any>} args */
      const waits = (tool, args) => !!(ai && ai.state && ai.state.changeset && ai.state.changeset.ops.some((op) => op.tool === tool && Object.keys(args).every((k) => JSON.stringify(op[k] === undefined ? null : op[k]) === JSON.stringify(args[k]))));
      /** Ändra linjen (P-82): the file's line, with the steps that change it already, in the dialog. @param {any} a data/ifc-details' alignment */
      function editLine(a) {
        withTools(() => {
          const ops = D.require('ai/many-steps').each(ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []);
          const x = D.require('ui/bearbeta/line-tools').linesOf([a], ops.filter((op) => op.tool !== 'create_alignment'))[0];
          const steps = () => (ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []).filter((op) => /^(edit_alignment|set_line_events)$/.test(op.tool)).length; const had = steps();
          // A road along the line does not follow its widths and crossfalls by itself, nor its markings the line: the tool that draws them anew is offered.
          const offer = () => { if (steps() > had && modelTools && (facts().types || []).some((y) => /^Ifc(Course|SurfaceFeature|TrackElement)$/i.test(String(y.name)))) ui.toast.show(t('model.edit.lineredraw.hint'), { kind: 'info', action: { label: t('model.edit.tool.lineredraw'), onClick: () => modelTools.use('lineredraw') } }); };
          D.require('ui/bearbeta/line-form').edit(x, toolStep).then(offer).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' }));
        });
      }
      /** Linjeföring and Rumsgränser (P-82, P-83), each offered when the model has any and read when it is unfolded. */
      let details = /** @type {any} */ (null);
      const DETAILS = { alignments: [/^IfcAlignment$/i, 'align.title'], bounds: [/^IfcRelSpaceBoundary/i, 'bounds.title'] };
      function detailSection(what) {
        const [cls, key] = DETAILS[what];
        // A room without boundaries has the section too, since they can be written there.
        const room = what === 'bounds' && !isDxf() && /^IfcSpace$/i.test(String((chosenOne() || { type: '' }).type));
        const has = !isDxf() && facts().geometry !== 'server' && (room || (facts().types || []).some((x) => cls.test(String(x.name))));
        if (!has || (what === 'bounds' && shapeOf() === null)) { if (details && what === 'bounds') void details.sync(what); return null; }
        if (!details) details = D.require('ui/bearbeta/detail-sections').create({ element: shapeOf, handle: () => handle, plan: () => (onPlan() ? plan : null), dataset: () => ds, redraw: drawGrids3d,
          ...(recordOnly() || options.onDraw ? {} : { edit: (a) => editLine(a), write: (tool, args) => { if (waits(tool, args)) { ui.toast.show(t('georef.waiting.already'), { kind: 'ok' }); return; } void toolStep(tool, args).then((out) => { ui.toast.show(out.error || t('georef.waiting'), { kind: out.error ? 'error' : 'ok' }); }); } }),
          source: shownFile, select: (id) => { void selectElement(id, 'table'); },
          saved: (made, text) => { shell.log(text, 'ok'); ui.toast.show(text, { kind: 'ok', action: { label: t('align.open'), onClick: () => { if (!made.chart) { D.require('data/open-in').open(ctx, made.dataset.id); return; } store.set({ selectedId: made.dataset.id, openChartId: made.chart.id }); shell.activate('visualisera'); } } }); },
          failed: (text) => ui.toast.show(text, { kind: 'error' }) });
        const el = section('details-' + what, t(key), what !== 'alignments', [details.parts[what].el]);
        el.addEventListener('dm-toggle', () => { void details.sync(what); });
        queueMicrotask(() => { void details.sync(what); });
        return el;
      }
      /** Läge längs väg (P-1935): the object chosen along the model's lines, read when it is unfolded. */
      let roadPlace = /** @type {any} */ (null);
      function roadPlaceSection() {
        if (shapeOf() === null || !(facts().types || []).some((x) => /^IfcAlignment$/i.test(String(x.name)))) return null;
        if (!roadPlace) roadPlace = h('div', { class: 'dm-stack-sm' }); const host = roadPlace; const el = section('road-place', t('road.place.title'), true, [host]);
        // The reading of roads (the group road) comes when the section is unfolded the first time.
        const sync = () => {
          if (!(/** @type {any} */ (el).open) || !el.isConnected) return;
          D.ensure(['road'], () => {
            if (!host._card) { host._card = D.require('ui/kinds/road-place-card').create({ source: shownFile, element: shapeOf, meshes: async () => { const b = s.preview && s.preview.bytes; return handle && handle.meshes ? handle.meshes : draw.meshesOf(ds.id, b ? { bytes: b } : {}); } }); host.append(host._card.el); }
            return host._card.sync();
          }).catch((err) => ctx.shell.partFailed(err));
        };
        el.addEventListener('dm-toggle', sync); queueMicrotask(sync);
        return el;
      }
      /** The analysis models of the file as it is without the steps (P-764), read once for each version of it; null without a file. */
      function analysisSource() {
        if (!ds || isDxf() || facts().geometry === 'server') return null;
        const id = ds.id; const key = id + ':' + (ds.updatedAt || '') + datasets.waits(id); const bytes = async () => ((await model.original(id)) || {}).bytes || null;
        const read = () => {
          if (!analysisRead || analysisRead.key !== key) {
            const mine = { key, got: bytes().then((b) => { if (!b) throw new Error(t('model.structure.nofile')); return D.require('data/model-analysis').load(b); }) };
            analysisRead = mine; mine.got.catch(() => { if (analysisRead === mine) analysisRead = null; });
          }
          return analysisRead.got;
        };
        return { key, read };
      }
      const allOps = () => { const ops = ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []; return D.has('ai/many-steps') ? D.require('ai/many-steps').each(ops) : ops; };
      /** Analysmodell (P-764): where the file has one, a step makes one, the tool is used or Struktur asks for it. */
      function analysisSection() {
        const has = !!analysisSource() && (!!analysisAsked || (facts().types || []).some((x) => /^IfcStructuralAnalysisModel$/i.test(String(x.name))) || allOps().some((op) => op.tool === 'create_structural_model'));
        if (!has) return null;
        if (!analysing) analysing = D.require('ui/bearbeta/analysis-section').create({ look: looking, source: analysisSource, ops: allOps, redraw: drawGrids3d, inHand: () => !!modelTools && modelTools.state.tool === 'analysis',
          element: () => { const e = s.lastElement; return e && e.guid && shapeOf() === Number(e.id) ? { guid: e.guid, name: e.namn || e.typ || e.guid } : null; },
          add: async (tool, args) => { const out = await toolStep(tool, args); if (!out.error) renderInspector(); return out; } });
        const mine = analysing; const el = section('analysis', t('analysis.title'), true, [mine.el]);
        // Asked for, it stays open through the inspector's redrawings until it is folded by hand.
        el.addEventListener('dm-toggle', () => { if (analysisAsked && el.isConnected && !(/** @type {any} */ (el).open)) analysisAsked = 'folded'; void mine.sync(); drawGrids3d(); });
        queueMicrotask(() => {
          if ((analysisAsked === 'now' || analysisAsked === 'open') && el.isConnected) { /** @type {any} */ (el).reveal(); if (analysisAsked === 'now') { analysisAsked = 'open'; shell.showInspector(); el.scrollIntoView({ block: 'start' }); } }
          void mine.sync();
        });
        return el;
      }
      /** A choice of Struktur's for an analysis model: its section opened with the form. @param {string} what @param {any} node */
      function openAnalysis(what, node) {
        analysisAsked = 'now'; renderInspector();
        D.ensure(['ai']).then(() => {
          if (!slots || !ds) return;
          if (!analysing) analysisSection();
          const guid = node && node.g ? String(node.g) : null; const inModel = node && node.c === 'IfcStructuralAnalysisModel';
          if (analysing) analysing.open(what === 'edit' ? { what: 'model', item: guid } : { what, model: inModel ? guid : null, on: what === 'load' ? guid : null });
        }).catch((err) => ctx.shell.partFailed(err));
      }
      /** Klimat och avfall (P-415), read when it is unfolded; the same element of the page while the view lives. */
      let impacting = /** @type {any} */ (null);
      function impactSection() {
        if (shapeOf() === null) return null;
        if (!impacting) impacting = D.require('ui/bearbeta/impact-section').create({ look: looking, dataset: () => ds, element: shapeOf, add: (steps) => withTools((tools) => { if (!tools.addAll(steps) && tools.state.error) ui.toast.show(tools.state.error, { kind: 'error' }); renderInspector(); }) });
        const el = section('impact', t('impact.title'), true, [impacting.el]);
        el.addEventListener('dm-toggle', () => { void impacting.sync(); });
        queueMicrotask(() => { void impacting.sync(); });
        return el;
      }
      /** Nyckeltal (P-990): the figures chosen, counted while it is unfolded; the same element of the page while the view lives. */
      let figures = /** @type {any} */ (null);
      function figuresSection() {
        // Measured from an IFC file: a point cloud or a mesh has none (J164).
        if (!ds || isDxf() || isMesh() || facts().geometry === 'server') return null;
        if (!figures) figures = D.require('ui/bearbeta/live-figures-section').create({ dataset: () => ds, draft: () => ({ ops: ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [], storeys: (s.planRead && s.planRead.storeys) || facts().storeys || [], candidate: s.preview && s.preview.bytes ? s.preview.bytes : null }) });
        const mine = figures; const el = section('figures', t('livefig.title'), true, [mine.el]);
        el.addEventListener('dm-toggle', () => mine.sync());
        queueMicrotask(() => mine.sync());
        return el;
      }
      /** Tyngsta byggdelarna (P-960), counted from what 3D draws while it is unfolded. */
      let heavy = /** @type {any} */ (null);
      function heavySection() {
        if (!ds || isDxf() || !handle || !handle.meshes || facts().points) return null;
        if (!heavy) heavy = D.require('ui/bearbeta/heavy-section').create({ dataset: () => ds, meshes: () => (handle ? handle.meshes : null), mark: (ids) => { void quietly(markMany(ids)); } });
        const el = section('heavy', t('heavy.title'), true, [heavy.el]); el.setAttribute('tip', t('heavy.tip'));
        el.addEventListener('dm-toggle', () => { void heavy.sync(); }); queueMicrotask(() => { void heavy.sync(); });
        return el;
      }
      /** Loggbok (P-2001): what has happened to the chosen element. The diary is read ahead for Ta bort, which asks about elements with events. */
      let logging = /** @type {any} */ (null); let logAsked = false; let logPart = '';
      function logSection() {
        if (!ds || isDxf() || isMesh() || recordOnly() || facts().geometry === 'server' || !(s.selected || s.picked.length)) return null;
        const mine = D.require('ui/bearbeta/log-section'); mine.prime(ds);
        const chosen = () => { const x = s.lastElement; const other = s.structureOwn !== null && x && Number(x.id) === s.structureOwn && !/^Ifc(Site|Building)/i.test((s.structureOwnNode || {}).c || ''); return ds && x && !other && s.picked.length <= 1 && !fed.isLinked(Number(x.id)) ? x : null; }; if (!chosen()) return null;
        if (!logging) logging = mine.create({ dataset: () => ds, element: () => { const x = chosen(); return x ? { id: Number(x.id) } : null; }, add: () => { if (strip && strip.kind === 'logbook') strip.view.compose(true); else { logAsked = true; toggleStrip('logbook'); } } });
        const at = logging; const el = section('logbook', t('logbook.diary'), true, [at.el]);
        el.addEventListener('dm-toggle', () => { void at.sync(); }); queueMicrotask(() => { void at.sync(); });
        return el;
      }
      /** Historik (P-844): the chosen element from version to version, read on its own buttons. */
      let historing = /** @type {any} */ (null);
      function historySection() {
        const chosen = () => { const x = s.lastElement; return ds && !isDxf() && x && s.picked.length <= 1 && !fed.isLinked(Number(x.id)) ? x : null; };
        if (!chosen()) return null;
        if (!historing) historing = D.require('ui/bearbeta/history-section').create({ dataset: () => ds, element: () => { const x = chosen(); return x ? { id: Number(x.id), guid: String(x.guid || '') } : null; } });
        historing.sync();
        return section('history', t('elhistory.title'), true, [historing.el]);
      }
      /** Helhet (P-947): the wholes over what is chosen and what can be done with them; none for what is neither a whole nor a part. */
      function wholeSection() {
        if (!ds || isDxf() || facts().geometry === 'server' || recordOnly()) return null;
        const el = wholes().section();
        return el ? section('whole', t('model.whole.title'), false, [el]) : null;
      }
      /** Hämtad lägenhet (P-3340): whether the file that what is chosen was fetched from has changed since; not while the change set's own drawing is shown, whose ids are its own. */
      let flatOrigin = /** @type {any} */ (null);
      function flatOriginSection() {
        const x = s.lastElement; if (!ds || isDxf() || facts().geometry === 'server' || !x || s.picked.length > 1 || (s.preview && s.preview.bytes) || fed.isLinked(Number(x.id))) return null;
        if (!flatOrigin) flatOrigin = D.require('ui/bearbeta/flat-origin').create({ dataset: () => ds, changed: () => renderInspector(), log: (/** @type {any} */ err) => D.log('flat-origin', err) });
        const el = flatOrigin.section(Number(x.id)); return el ? section('flatorigin', t('flatorigin.title'), false, [el]) : null;
      }
      /** Används i (P-2638), while Objekt is shown; the line at the view's foot follows the choice as this does. */
      function usedSection() {
        if (!s.object.open || !objectView) return null;
        objectView.draw(); const el = objectView.used();
        return el ? section('used', t('object.used'), false, [el]) : null;
      }
      /** Vad fattas (P-2663), beside Används i: what the requirement lists ask of the object, and the person's answers; read when it is unfolded. */
      let needing = /** @type {any} */ (null); let needsOpen = false; let needsAt = '';
      function needsSection() {
        const id = s.object.open && objectView && !isDxf() ? objectView.subject() : null; if (id === null || fed.isLinked(Number(id))) return null;
        if (!needing) needing = D.require('ui/bearbeta/object-needs').create(ctx, { dataset: () => ds, name: (x) => String((structureNodes[x] || {}).n || (structureNodes[x] || {}).c || ''), byType: () => s.object.type !== null, open: (x) => openObject(x), log: (err) => D.require('ui/overlays').failed(shell, err),
          shape: async (x) => { const src = shownFile(); return src ? ifcStep.shape(src.key, src.bytes, x) : null; } });
        const el = section('needs', t('loin.review.section'), !needsOpen, [needing.el]);
        const at = `${ds.id}:${ds.updatedAt || ''}`; const sync = () => { if (!needsOpen) return; const anew = at !== needsAt; needsAt = at; needing.sync(Number(id), anew); };
        el.addEventListener('dm-toggle', () => { needsOpen = !!(/** @type {any} */ (el).open); sync(); }); queueMicrotask(() => { needsOpen = !!(/** @type {any} */ (el).open); sync(); });
        return el;
      }
      /** Delar (P-713), where the core has its operations; read when it is unfolded. */
      function partsSection() {
        // A room or another place takes no material (IfcRelAssociatesMaterial), so it has no parts to give one.
        if (shapeOf() === null || placeChosen || !D.has('ui/bearbeta/parts-section') || !D.require('ui/bearbeta/parts-section').available()) return null;
        if (!partsForm) partsForm = D.require('ui/bearbeta/parts-section').create({ element: shapeOf, look: looking, source: shownFile, add: async (name, args) => { let out = toolAdd(name, args) || {}; if (out.pending) { await out.pending.catch(() => null); out = toolAdd(name, args) || {}; } if (!out.error) renderInspector(); return out; } });
        const mine = partsForm; const el = section('parts', t('parts.title'), false, [mine.el]);
        el.addEventListener('dm-toggle', () => mine.sync());
        queueMicrotask(() => mine.sync());
        return el;
      }
      function dxfSelected(e) {
        return [h('h4', { text: t('model.selected') }), kv([
          { label: t('model.col.typ'), value: e.typ }, { label: t('model.col.lager'), value: e.lager },
          e.langd ? { label: t('model.col.langd'), value: fmt(e.langd, 3) } : null, e.area ? { label: t('model.col.area'), value: fmt(e.area, 3) } : null,
          e.text ? { label: t('model.col.text'), value: e.text } : null,
          e.x !== null ? { label: t('model.field.position'), value: `${fmt(e.x, 3)}, ${fmt(e.y, 3)}` } : null,
        ]), ...(looking() ? [] : dxfEdit.selected([e]))];
      }
      /**
       * A classification on the elements marked, else on those that show, for example everything of one type on one storey: steps
       * set_classification in Ändringar, so that it is written as IfcClassificationReference in the file (P-1538).
       */
      async function classifyShown() {
        const marked = s.picked.map(Number).filter((id) => !fed.isLinked(id)); const where = whereSql().replace(/^\s*where\s*/i, '') || '1 = 1';
        const shown = async (/** @type {string} */ more) => (await model.rowsOf(ds.id, `select id from data where (${where})${more}`)).map((r) => Number(r.id));
        let ids = marked; if (!ids.length) { ids = await shown(" and kategori = 'byggdel'"); if (!ids.length) ids = await shown(''); }
        if (!ids.length) { ui.toast.show(t('model.classify.nothing'), { kind: 'info' }); return; }
        const field = (/** @type {string} */ key, /** @type {string} */ label, /** @type {string} */ tip) => /** @type {any} */ (h('dm-input', { label: t(label), title: tip ? t(tip) : null, 'data-model-classify': key }));
        const system = field('system', 'model.edit.class.system', 'element.edit.class.system.tip'); const code = field('code', 'model.edit.class.code', ''); const name = field('name', 'model.edit.class.name', '');
        const error = h('p', { class: 'dm-error dm-small', role: 'alert', hidden: true, text: t('model.classify.needs') });
        const value = (/** @type {any} */ x) => String(x.value || '').trim();
        const body = h('div', { class: 'dm-stack-sm' }, h('p', { text: t(marked.length ? 'model.classify.marked' : 'model.classify.prompt', { n: ids.length }) }), system, code, name, error);
        const go = await ui.dialog.open({ title: t('model.classify'), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('common.ok'), variant: 'primary', primary: true, value: true, check: () => { const ready = !!value(system) && !!(value(code) || value(name)); error.hidden = ready; return ready; } }] });
        if (!go) return;
        // From Bearbeta the steps go to Rita, where they are previewed and approved, as a sheet read back does.
        const steps = []; for (let i = 0; i < ids.length; i += sheet.MAX_IDS) steps.push({ tool: 'set_classification', args: { ids: ids.slice(i, i + sheet.MAX_IDS), system: value(system), code: value(code) || null, name: value(name) || value(code) } });
        const out = await addSheetSteps(steps);
        if (out.refused) { ui.toast.show(String(out.refused.error), { kind: 'error' }); return; }
        ui.toast.show(t('model.classify.done', { n: ids.length, value: [value(code), value(name)].filter(Boolean).join(' ') }), { kind: 'ok' });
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
        try {
          const server = await D.ensure(['cde'], () => D.require('data/model-server')); const cde = ds.source.cde;
          const read = await ui.dialog.waiting({ title: t('model.server.read'), label: t('model.server.reading') }, (signal, _share, say) => server.readElement(cde, e.guid, { signal, onWait: (n) => say(t('model.server.read.waiting', { n: Math.round(n) })) }));
          if (read) serverReads.set(e.guid, read);
        } catch (err) {
          const text = err && err.told ? err.message : t('model.server.read.failed', { error: err && err.message ? err.message : String(err) });
          shell.log(text, 'error');
          ui.toast.show(text, { kind: 'error' });
        } finally { serverReading = null; renderInspector(); }
      }
      /**
       * Utvalda egenskaper (P-229, ui/bearbeta/property-pick) of an element, from its properties and quantities as they are worded.
       * @param {any[]} properties @param {any[]} quantities @param {(r: any) => string} worded @param {(r: any) => string} measured
       */
      const pickedOf = (properties, quantities, worded, measured) => D.require('ui/bearbeta/property-pick').section(ds,
        properties.map((r) => ({ set: r.uppsattning || '', name: r.namn, own: r.kalla !== 'typ', value: worded(r) })).concat(quantities.map((r) => ({ set: r.uppsattning || '', name: r.namn, own: true, value: measured(r) }))),
        { kv, changed: () => renderInspector(), failed: (err) => D.require('ui/overlays').failed(shell, err) });
      async function ifcSelected(e) {
        placeChosen = PLACES.test(e.typ);
        // By IFC's kinds (B-191): the attributes the class defines, then the relationships; the properties and quantities below.
        const editable = facts().geometry !== 'server' && !looking();
        const also = furtherOf(Number(e.id));
        const related = [
          e.typnamn ? { label: t('model.field.type'), value: e.typnamn } : null, e.vaning ? { label: t('model.col.vaning'), value: e.vaning } : null,
          also.length ? { label: t('model.structure.further.label'), value: also.join(', ') } : null,
          e.material ? { label: t('model.col.material'), value: e.material } : null, e.klassificering ? { label: t('model.field.classification'), value: e.klassificering } : null,
        ].filter(Boolean);
        const out = [e.own || PLACES.test(e.typ) ? null : measuresTop(e, editable), h('h4', { 'data-model-kind': 'attributes', text: t('model.kind.attributes') }), kv([
          { label: t('model.field.class'), value: e.typ }, e.namn ? { label: t('model.col.namn'), value: e.namn } : null,
          e.beskrivning ? { label: t('model.field.description'), value: e.beskrivning } : null, e.objekttyp ? { label: t('model.col.objekttyp'), value: e.objekttyp } : null,
          e.tagg ? { label: t(PLACES.test(e.typ) ? 'record.attr.LongName' : 'model.col.tagg'), value: e.tagg } : null, e.guid ? { label: t('model.field.guid'), value: e.guid } : null,
        ].slice(e.own && editable ? 99 : 0)), e.own && editable ? recordPart(e) : null, related.length ? h('h4', { 'data-model-kind': 'relations', text: t('model.kind.relations') }) : null, related.length ? kv(related) : null].filter(Boolean);
        // What the object holds in Struktur (a building, a storey, a space), all chosen with one button (F618 a).
        const holdKey = structureTree ? (structureKeys.get(Number(e.id)) ?? (s.structureOwnNode && s.structureOwn === Number(e.id) && s.structureOwnNode.key !== undefined ? String(s.structureOwnNode.key) : undefined)) : undefined;
        const held = holdKey !== undefined ? contentsOf(structureTree, holdKey).length : 0;
        if (held) {
          if (!related.length) out.push(h('h4', { 'data-model-kind': 'relations', text: t('model.kind.relations') }));
          out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.structure.contents', { n: i18n.formatNumber(held) }), icon: 'list-checks', size: 'sm', variant: 'ghost',
            title: t('model.structure.contents.tip'), 'data-model-select-contents': String(held), onClick: () => markStructure(structureTree, holdKey, 'contents') })));
        }
        // A model from a CDE has a graph on the server: the element's neighbours there are one click away, where the tier and the
        // server's own tier hold the IFC graph (platform/tier).
        if (ds.source && ds.source.cde && e.guid && tier.shows('cde.ifc-graph', { server: ds.source.cde.connectorId })) out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('ifcgraph.title'), icon: 'network', size: 'sm', title: t('ifcgraph.open.element.hint'), 'data-model-graph': '', onClick: async () => { if (!(await D.require('api/graph-source').open(ctx, ds, { guid: e.guid }))) ui.toast.show(t('cde.err.noconnector', { host: ds.source.cde.host }), { kind: 'warn' }); } })));
        // Ändra (phase 3 a), for a model whose file is here; one from a server's graph alone is changed there. Välj lika beside it,
        // its values filled in once the element's properties and quantities are read below.
        /** @type {any} */ let similar = null;
        if (facts().geometry !== 'server' && (!e.own || e.guid)) {
          similar = h('dm-menu-button', { label: t('model.similar'), icon: 'copy', size: 'sm', title: t('model.similar.tip'), 'data-model-similar': '', hidden: e.own ? true : null });
          similar.items = similarItems(e, [], []);
          if (looking()) out.push(h('div', { class: 'dm-row-wrap' }, similar));
          else out.push(h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('element.edit.open'), icon: 'pencil', size: 'sm', title: t('element.edit.open.tip'), 'data-model-edit-element': '', pressed: String(!!(editor && editor.id === Number(e.id))), onClick: () => { if (editor && editor.id === Number(e.id)) { closeEditor(); renderInspector(); } else openEditor(e); } }), similar,
            PLACES.test(e.typ) || !options.draw || s.object.open ? null : ui.button({ label: t('object.open'), icon: 'shapes', size: 'sm', title: t('object.open.tip'), 'data-model-open-object': '', onClick: () => openObject(Number(e.id)) }),
            PLACES.test(e.typ) ? null : ui.button({ label: t('modelcopy.open'), icon: 'copy', size: 'sm', title: t('modelcopy.open.tip'), 'data-model-copy': '', onClick: () => copyElements(e) })));
          if (editor && editor.id === Number(e.id) && !looking()) out.push(editor.el);
          for (const offered of looking() ? [] : [chosenOffers(e), rebuildOffer(e)]) if (offered) out.push(offered);
        }
        // A model from the server without its file: the element's own record is read there on the person's asking (PLAN 25 T2).
        const fromServer = facts().geometry === 'server' && ds.source && ds.source.cde && e.guid ? serverReads.get(e.guid) || null : undefined;
        if (fromServer !== undefined) {
          // A server that could give neither when the model was fetched is not asked: that is said instead.
          const asks = facts().asks; const none = Array.isArray(asks) && !asks.length;
          out.push(none ? h('p', { class: 'dm-help dm-small', 'data-model-server-none': '', text: t('model.server.read.none') }) : h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.server.read'), icon: 'download', size: 'sm', title: t('model.server.read.hint'), loading: serverReading === e.guid, 'data-model-server-read': '', onClick: () => readOnServer(e) })));
          if (fromServer && fromServer.attributes.length) out.push(h('h4', { text: t('model.server.attributes') }), h('div', { 'data-model-server-attributes': String(fromServer.attributes.length) }, kv(fromServer.attributes.map((a) => ({ label: a.name, value: a.value })))));
          if (fromServer && !fromServer.properties) out.push(h('p', { class: 'dm-help dm-xs', 'data-model-server-noproperties': '', text: t('model.server.noproperties') }));
          if (fromServer && fromServer.truncated) out.push(h('p', { class: 'dm-help dm-xs', 'data-model-server-truncated': '', text: t('model.server.truncated') }));
        }
        out.push(...(await requirementsOf(e)));
        const st = handle && handle.meshes.stats.get(Number(e.id));
        if (st) out.push(h('h4', { text: t('model.measured') }), kv([{ label: t('model.measured.area'), value: fmt(st.area) + ' m²' }, { label: t('model.measured.volume'), value: fmt(st.volume, 3) + ' m³' }]));
        const group = (rows, valueOf) => {
          const sets = new Map();
          for (const r of rows) { if (!sets.has(r.uppsattning)) sets.set(r.uppsattning, []); sets.get(r.uppsattning).push({ label: propertyPick().wordOf(r.uppsattning, r.namn), tip: propertyPick().tipOf(r.uppsattning, r.namn), value: valueOf(r) }); }
          return Array.from(sets.entries()).map(([name, items]) => h('details', { class: 'dm-more', open: sets.size <= 3 ? true : null }, h('summary', { text: name || t('model.unnamed') }), kv(items)));
        };
        // Egenskaper (property sets) before Mängder (quantity sets), as B-191 orders IFC's kinds.
        const quantities = e.own ? [] : await model.quantities(ds.id, e.id);
        const properties = fromServer && fromServer.properties ? fromServer.properties.map((r) => Object.assign({ tal: null, enhet: '' }, r)) : e.own ? [] : await model.properties(ds.id, e.id);
        // What comes from the type, and what the element's own value overrides of it (B-194): a property both have.
        const bothKey = (r) => `${r.uppsattning}\u0000${r.namn}`;
        const typeOwn = new Set(properties.filter((r) => r.kalla === 'typ').map(bothKey));
        const elementOwn = new Set(properties.filter((r) => r.kalla !== 'typ').map(bothKey));
        const worded = (r) => {
          const shown = r.sammansatt ? t('model.server.complex') : r.varde === 'true' ? t('common.yes') : (r.varde === 'false' ? t('common.no') : (r.tal !== null ? fmt(r.tal, 3) : (r.varde === null ? '' : r.varde)));
          const from = r.kalla === 'typ' ? ' ' + t(elementOwn.has(bothKey(r)) ? 'model.from.type.overridden' : 'model.from.type') : typeOwn.has(bothKey(r)) ? ' ' + t('model.overrides.type') : '';
          return shown + (r.enhet ? ' ' + r.enhet : '') + from;
        };
        const measured = (r) => fmt(r.varde, 3) + (r.enhet ? ' ' + r.enhet : '');
        out.push(...(await pickedOf(properties, quantities, worded, measured)));
        if (properties.length) out.push(h('h4', { text: t('model.properties'), 'data-model-kind': 'properties', 'data-model-properties': String(properties.length) }), ...group(properties, worded));
        if (quantities.length) out.push(h('h4', { text: t('model.quantities'), 'data-model-kind': 'quantities' }), ...group(quantities, measured));
        if (similar) similar.items = similarItems(e, quantities, properties);
        return out;
      }
      /**
       * Välj lika's items for an element: the same class, type, material and storey (each disabled when the element has none), then
       * up to 15 of its quantities and properties as "Set.Name = value".
       * @param {any} e @param {any[]} quantities @param {any[]} properties @returns {any[]}
       */
      function similarItems(e, quantities, properties) {
        const run = (by, prop) => { selectSimilar(by, prop).catch((err) => D.require('ui/overlays').failed(shell, err)); };
        const fixed = [['class', 'model.similar.class'], ['type', 'model.similar.type'], ['material', 'model.similar.material'], ['container', 'model.similar.container']]
          .map(([by, key]) => ({ id: by, label: t(key), disabled: !model.similarWhere(e, /** @type {any} */ (by)), onSelect: () => run(by) }));
        const unit = (r) => (r.enhet ? ' ' + r.enhet : '');
        const values = quantities.filter((r) => typeof r.varde === 'number')
          .map((r) => ({ kind: 'quantity', set: r.uppsattning, name: r.namn, value: r.varde, shown: fmt(r.varde, 3) + unit(r) }))
          .concat(properties.filter((r) => r.varde !== null && r.varde !== undefined && r.varde !== '')
            .map((r) => ({ kind: 'property', set: r.uppsattning, name: r.namn, value: r.varde, shown: (r.varde === 'true' ? t('common.yes') : r.varde === 'false' ? t('common.no') : (r.tal !== null ? fmt(r.tal, 3) : r.varde)) + unit(r) })))
          .slice(0, 15);
        return fixed.concat(values.length ? [{ separator: true, label: '' }] : [], values.map((v, i) => ({ id: 'value-' + i, label: `${propertyPick().tipOf(v.set, v.name) ? propertyPick().wordOf(v.set, v.name) : `${v.set ? v.set + '.' : ''}${v.name}`} = ${v.shown}`, tip: `${v.set ? v.set + '.' : ''}${v.name}`, onSelect: () => run('value', v) })));
      }
      /** Marks the elements and lists them, with the last one chosen. @param {number[]} ids */
      function markMany(ids) {
        s.stack = ids.map((id) => ({ id, point: null }));
        s.stackFrom = 'similar';
        s.picked = ids;
        return selectElement(ids.length ? ids[ids.length - 1] : null, 'list');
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
        await markMany(ids);
        ui.toast.show(t('model.similar.done', { n: ids.length }), { kind: 'info' });
        return ids;
      }

      // ---- Struktur (B-144, B-155) ---------------------------------------------------------------------------
      /** Struktur's content in the object panel, kept for the view; the tree in it, and its nodes by the elements' STEP ids. */
      let structureSide = null; let structureSize = /** @type {ResizeObserver|null} */ (null); let structureView = null; let structureKeys = /** @type {Map<number, string>} */ (new Map());
      /** The tree drawn in Struktur, and the row a Shift+click counts from (F618 a). */
      let structureTree = /** @type {any} */ (null); let structureAnchor = /** @type {string|null} */ (null);
      /** The structures' reading the tree was last drawn from. */ let structureDrawn = null;
      /** The section Struktur lies in, listened to for its unfolding. @type {any} */ let structureFold = null;
      const onFold = () => { if (!structureSeen()) return; showStructure(); markInStructure(); };
      /** @param {any} section */
      function watchFold(section) {
        if (section === structureFold) return;
        if (structureFold) structureFold.removeEventListener('dm-toggle', onFold);
        structureFold = section;
        if (section) section.addEventListener('dm-toggle', onFold);
      }
      /**
       * Whether Struktur shows. What a folded section holds has a size all the same (browsers since 2024 skip its contents rather than
       * leave them out), so its width alone read and drew the tree of a large model for nobody (P-440).
       */
      const structureSeen = () => !!structureSide && structureSide.isConnected && !structureSide.closest('details:not([open])') && structureSide.offsetWidth > 0;
      /**
       * Struktur, a section of the object panel under the datasets (B-155; Bearbeta draws the sections, ui/pane-sections): the
       * model in one of IFC's structures as a searchable tree, chosen among those the file has, grouped by IFC's five kinds of
       * relationships (data/model-structure). @returns {Array<{id: string, title: string, content: any, closed?: boolean}>|null}
       */
      function leftPanel() {
        if (!ds || isDxf() || !slots) return null;
        if (!structureSide) {
          structureSide = h('section', { class: 'dm-model-structure-pane', 'aria-label': t('model.structure.tab'), 'data-model-structure': '' });
          // The structures are read when the section is first seen unfolded, not with every model.
          if (typeof ResizeObserver === 'function') { structureSize = new ResizeObserver(() => showStructure()); structureSize.observe(structureSide); }
        }
        showStructure();
        return (s.object.open && objectView ? objectView.sections() : []).concat([{ id: 'structure', title: t('model.structure.tab'), content: structureSide, closed: true }]);
      }
      /** The tree drawn, the structures read first, when Struktur shows. */
      function showStructure() {
        if (!structureSide || !ds || isDxf()) return;
        if (structureSide.isConnected) watchFold(structureSide.closest('dm-collapsible'));
        if (!structureSeen()) return;
        // Read again when the file drawn is another: a preview's candidate, its end, or a new version (what Ny … made shows).
        if (structureStale()) s.structureRead = null;
        if (!s.structureRead) readStructures();
        if (structureDrawn !== s.structureRead) drawStructure();
      }
      /** What the structures are read from: the preview's candidate, else the model's version. */
      const structureSource = () => (s.preview && s.preview.bytes ? s.preview.bytes : ds ? ds.id + ':' + (ds.updatedAt || '') + (fedFiles.length ? '|' + fedFiles.map((f) => f.id).join(',') : '') : null);
      /** Whether the structures read are of another file than the one drawn now. */
      const structureStale = () => !!s.structureRead && !s.structureRead.loading && s.structureFor !== structureSource();
      /** The structures of the file drawn, a federation's files as one. @returns {Promise<any>} */
      async function loadStructures() {
        const bytes = s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(ds.id)) || {}).bytes;
        if (!bytes) throw new Error(t('model.structure.nofile'));
        const read = await ifcStep.structures(bytes);
        if (fedFiles.length < 2) return read;
        // A federation's files as one, a root per file (data/federation).
        const parts = [{ slot: 0, name: ds.name, read }];
        for (const f of fedFiles.slice(1)) {
          const other = await model.original(f.id);
          parts.push({ slot: f.slot, name: f.name, read: other && other.bytes ? await ifcStep.structures(other.bytes).catch((err) => ({ error: String((err && err.message) || err) })) : { error: t('model.structure.nofile') } });
        }
        return fed.mergeStructures(parts);
      }
      /** The nodes of the structures last read, kept while they are read anew. @type {Record<string, any>} */ let structureNodes = {};
      /** The structures' reading under way. @type {Promise<any>} */ let structureReading = Promise.resolve();
      function readStructures() {
        if (!ds || isDxf() || s.structureRead || !ifcStep.structures) return;
        const id = ds.id;
        s.structureRead = { loading: true };
        s.structureFor = structureSource();
        structureReading = (async () => {
          try {
            const read = await loadStructures();
            if (!ds || ds.id !== id) return;
            s.structureRead = read;
            const had = structureNodes; structureNodes = read.nodes || {}; const own = String(s.structureOwn);
            // The object chosen went with a step that has been approved: nothing is chosen then.
            if (recordOnly() && had[own] && !structureNodes[own] && !(s.preview && s.preview.bytes)) { s.picked = []; s.stack = []; s.selected = null; s.structureOwn = null; s.structureOwnNode = null; renderInspector(); }
          } catch (err) {
            if (!ds || ds.id !== id) return;
            s.structureRead = { error: String((err && err.message) || err) };
          }
          drawStructure(); if (objectView && s.object.open) objectView.refresh();
        })();
        quietly(structureReading);
      }
      /** The rows folded out or in by the person: model, structure and row → open. @type {Map<string, boolean>} */
      const structureFolds = new Map();
      /** The side drawn anew: the choice of structure, the search and the tree. */
      function drawStructure() {
        if (!structureSide) return;
        // Folded: drawn when it is unfolded.
        if (!structureSeen()) { structureDrawn = null; return; }
        structureView = null; structureKeys = new Map(); structureTree = null; structureAnchor = null;
        const read = s.structureRead;
        structureDrawn = read;
        structureSide.setAttribute('data-model-structure', read && read.loading ? 'reading' : '');
        if (!read || read.loading) { replace(structureSide, h('p', { class: 'dm-muted', text: t('model.structure.reading') })); return; }
        if (read.error) { replace(structureSide, h('p', { class: 'dm-error', text: read.error })); return; }
        const ms = D.require('data/model-structure');
        const kinds = ms.kindsOf(read);
        const all = kinds.flatMap((k) => k.structures.map((x) => Object.assign({ kind: k.label }, x)));
        if (!all.length) { replace(structureSide, h('p', { class: 'dm-muted', text: t('model.structure.none') })); return; }
        if (!all.some((x) => x.id === s.structure)) s.structure = all[0].id;
        structureSide.setAttribute('data-model-structure', s.structure);
        const choose = /** @type {any} */ (h('dm-select', { label: t('model.structure.choose'), 'data-model-structure-choose': '' }));
        choose.options = all.map((x) => ({ value: x.id, label: t('model.structure.option', { kind: x.kind, name: x.label, n: i18n.formatNumber(x.count) }) }));
        choose.value = s.structure;
        choose.addEventListener('change', () => { s.structure = choose.value; drawStructure(); if (graph) graph.structureChanged(); });
        const find = /** @type {any} */ (h('dm-input', { type: 'search', 'aria-label': t('model.structure.search'), placeholder: t('model.structure.search'), 'data-model-structure-search': '' }));
        find.value = s.structureSearch;
        const tree = ms.treeOf(read, s.structure);
        for (const [key, n] of tree.byKey) if (n.x && typeof n.id === 'number' && !structureKeys.has(n.id)) structureKeys.set(n.id, String(key));
        // Jämför versioner's changes shown (store compareChanges): each element they touch named by a badge in its colour.
        const changes = ctx.store.get().compareChanges;
        // Those of the file the tree is read from: the version the changes start from, and what it lacks as rows of their own (P-282).
        const others = D.require('ui/bearbeta/compare-others');
        const changed = changes && changes.datasetId === ds.id ? (changes.drawn || changes).kinds : {};
        const lacked = others.nodesOf(changes, ds.id, tree);
        const changeOf = (n) => (typeof n.id === 'number' ? changed[n.id] : undefined);
        const TONES = others.TONES;
        // Ny … (PLAN 27 b and c): what IFC allows under a row of the structure shown and the core can make there, behind a button at
        // the row's end and in its snabbmeny; each choice opens its form in the inspector.
        const made = D.require('ui/bearbeta/structure-new'); const looksOnly = !!options.onDraw;
        const newContext = { schema: read.schema || facts().schema || null, sites: Object.values(read.nodes || {}).filter((x) => x && x.c === 'IfcSite').length };
        const newOf = (n) => (n && typeof n.id === 'number' && !fed.isLinked(n.id) ? made.choicesFor(n, Object.assign({ structure: s.structure }, newContext)) : []);
        const kindsNew = D.require('ui/bearbeta/structure-kinds');
        const kindItems = (n) => (n && typeof n.id === 'number' && !fed.isLinked(n.id) ? kindsNew.choicesFor(n, newContext) : []);
        const itemOf = (c, n) => ({ id: 'structure-new-' + c.id, label: c.label, icon: c.icon, tip: c.tip, onSelect: () => openStructureNew(c.id, n) });
        const newItems = (n) => looksOnly ? [] : newOf(n).map((c) => itemOf(Object.assign({}, c, made.wordsOf(c.id)), n)).concat(kindItems(n).map((c) => itemOf(c, n)));
        // Ändra … (ui/bearbeta/structure-change, P-672) after Ny …, in the row's snabbmeny.
        const changer = D.require('ui/bearbeta/structure-change'); const roadForm = D.require('ui/bearbeta/road-part-form');
        const changeItems = (n) => (n && !looksOnly && (typeof n.id !== 'number' || !fed.isLinked(n.id)) ? changer.choicesFor(n, newContext).concat(roadForm.choicesFor(n, newContext)) : []).map((c) => ({ id: 'structure-' + c.id, label: c.label, icon: c.icon, tip: c.tip, onSelect: () => openStructureNew(c.id, n) }))
          .concat(n && typeof n.id === 'number' && n.x ? wholes().items(s.picked.includes(n.id) ? s.picked : [n.id]).map((c) => Object.assign({}, c, { id: 'structure-whole-' + c.id })) : []);
        const newButton = (n) => {
          // Bearbeta only looks: nothing to add there, so no button for it.
          if (looksOnly) return undefined;
          if (!newOf(n).length && !kindItems(n).some((c) => !/^kind-(to-|analysis-edit$)/.test(c.id))) return undefined;
          const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.structure.new.menu', { name: n.n || n.c }), icon: 'plus', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.structure.new.menu.tip', { name: n.n || n.c }), 'data-structure-new-menu': String(n.id) }));
          btn.items = () => newItems(n);
          return btn;
        };
        const partsOf = (n) => { const x = ms.elementsUnder(tree, n.key).length; return x ? t('model.structure.systems.parts', { n: i18n.formatNumber(x) }) : ''; };
        const nodeOf = (n) => ({ id: n.key, label: n.n || n.c, sub: [n.l || '', s.structure === 'systems' && !n.x && n.file === undefined ? partsOf(n) : '', n.n && (n.s || !(n.l && n.p)) ? n.c : '', ms.kindWords(n.c, n.p || ''), n.note === 'referenced' ? t('model.structure.further') : n.note || ''].filter(Boolean).join(' · '), icon: n.file !== undefined ? 'file' : n.s ? 'building-2' : n.x ? 'box' : 'circle-dot',
          badges: changeOf(n) ? [{ text: t('compare.kind.label.' + changeOf(n)), kind: TONES[changeOf(n)] }] : undefined,
          rowAttrs: changeOf(n) ? { 'data-compare-change': changeOf(n) } : undefined, trailing: newButton(n),
          children: n.children.length || lacked.under.has(String(n.key)) ? n.children.map(nodeOf).concat(lacked.under.get(String(n.key)) || []) : undefined, data: n });
        const chosenKey = recordOnly() && s.structureOwnNode.key !== undefined ? String(s.structureOwnNode.key) : null;
        // What the group chosen holds shows when the tree is drawn anew, as a member just approved (G530).
        const firstOpen = (key) => { const n = tree.byKey.get(String(key)); return others.isNode(key) || String(key) === chosenKey || !!n && (n.depth < 2 || (!!n.s && !/^Ifc(BuildingStorey|Space)$/.test(n.c))); };
        // By the GlobalId, which a new version of the file keeps, within the model and the structure shown.
        const foldOf = (key) => { const n = tree.byKey.get(String(key)); return `${ds.id}|${s.structure}|${(n && n.g) || key}`; };
        const view = D.require('ui/tree').create({ label: t('model.structure.tree'), nodes: tree.roots.map(nodeOf).concat(lacked.last), simple: true, guides: true, filter: s.structureSearch,
          // What the person has folded out or in stands when the tree is drawn anew, as after a change (G286); the rest is open down to
          // the storeys in the spatial structure, two levels elsewhere.
          expansion: { isOpen: (key) => { const kept = structureFolds.get(foldOf(key)); return kept === undefined ? firstOpen(key) : kept; }, setOpen: (key, on) => { structureFolds.set(foldOf(key), !!on); } },
          match: (node, needle) => { const n = node.data || {}; return [n.n, n.l, n.c, n.g, n.p, ms.kindWords(n.c, n.p || ''), n.note === 'referenced' ? t('model.structure.further') : n.note].some((x) => typeof x === 'string' && x.toLocaleLowerCase('sv').includes(needle)); },
          // A click chooses what is clicked; Ctrl+click adds it or takes it away, Shift+click the rows between (F618 a).
          onActivate: (node, ev) => {
            if (others.isNode(node.id)) { if (node.data.other) showOther(node.data.other); return !node.children; }
            const how = ev && (ev.ctrlKey || ev.metaKey) ? 'toggle' : ev && ev.shiftKey && ev.type !== 'keydown' ? 'range' : 'self';
            markStructure(tree, node.id, how).catch((err) => D.require('ui/overlays').failed(shell, err));
            // Only the arrow folds a row that is an object; one that only groups has nothing else to do.
            return !node.children || ownOf(node.data) !== null;
          },
          // Shift+Enter and the snabbmeny's Välj innehållet mark everything under the row.
          onKey: (ev, node) => {
            if (ev.key !== 'Enter' || !ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey || others.isNode(node.id)) return false;
            markStructure(tree, node.id, 'contents').catch((err) => D.require('ui/overlays').failed(shell, err));
            return true;
          },
          menu: (node) => {
            if (others.isNode(node.id)) return [];
            const n = contentsOf(tree, node.id).length;
            const own = ownOf(tree.byKey.get(String(node.id)));
            const fresh = newItems(tree.byKey.get(String(node.id)));
            const change = changeItems(tree.byKey.get(String(node.id)));
            const self = tree.byKey.get(String(node.id)); const alonely = options.draw && self && typeof self.id === 'number' && !fed.isLinked(self.id) && facts().geometry !== 'server' && !PLACES.test(self.c) ? objects().opener(self.id) : null;
            return [own !== null ? { id: 'structure-self', label: t('model.structure.self'), icon: 'mouse-pointer-2', onSelect: () => { void markStructure(tree, node.id, 'self'); } } : null,
              alonely ? { id: 'structure-object', label: t('object.open'), icon: 'shapes', tip: t('object.open.tip'), onSelect: () => { wideAway(); alonely(); } } : null,
              n ? { id: 'structure-contents', label: t('model.structure.contents', { n: i18n.formatNumber(n) }), icon: 'list-checks', onSelect: () => { void markStructure(tree, node.id, 'contents'); } } : null]
              .filter(Boolean).concat(fresh.length ? [{ separator: true, label: t('model.structure.new') }] : [], fresh, change.length ? [{ separator: true, label: t('model.structure.change') }] : [], change);
          } });
        structureTree = tree;
        // A double click marks what is under the row the first click chose.
        view.el.addEventListener('dblclick', (ev) => {
          const row = /** @type {HTMLElement} */ (ev.target).closest('[data-tree-row]');
          if (!row || others.isNode(row.getAttribute('data-key')) || structureAnchor === null || !contentsOf(tree, structureAnchor).length) return;
          markStructure(tree, structureAnchor, 'contents').catch((err) => D.require('ui/overlays').failed(shell, err));
        });
        // A search that finds nothing says so, instead of an empty panel.
        const none = h('p', { class: 'dm-help dm-small', role: 'status', 'data-model-structure-none': '' });
        const told = () => { none.textContent = s.structureSearch && !view.el.querySelector('[data-tree-row]') ? t('model.graph.search.none') : ''; };
        let timer = null;
        find.addEventListener('input', () => {
          // Kept at once and given to the tree shown then: the side may be drawn anew while the search waits (a link's structures read).
          s.structureSearch = find.value.trim();
          clearTimeout(timer);
          timer = setTimeout(() => { if (structureView) structureView.update({ filter: s.structureSearch, openAll: !!s.structureSearch }); told(); }, 200);
        });
        // Ny struktur: a group, a system, a schedule … that the model has no row of yet, under its IfcProject (P-62).
        const project = Array.from(tree.byKey.values()).find((n) => n.c === 'IfcProject' && !fed.isLinked(n.id)) || Object.keys(read.nodes || {}).filter((id) => read.nodes[id].c === 'IfcProject' && !fed.isLinked(Number(id))).map((id) => Object.assign({ id: Number(id) }, read.nodes[id]))[0];
        const starts = project && !looksOnly ? kindsNew.startsFor(newContext) : [];
        const start = starts.length ? /** @type {any} */ (h('dm-menu-button', { label: t('model.structure.start'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('model.structure.start.tip'), 'data-structure-start': '' })) : null;
        if (start) start.items = () => starts.map((c) => itemOf(c, project));
        replace(structureSide, h('div', { class: 'dm-model-structure-head dm-stack-sm' }, choose, find, start), h('div', { class: 'dm-model-structure-tree', 'data-model-structure-tree': '' }, view.el, none)); told();
        structureView = view;
        markInStructure();
      }
      /**
       * A choice of Ny … for a row of Struktur (PLAN 27 b): its form in the inspector, whose step goes into Ändringar as the tools' do
       * (toolAdd); the AI's group, which holds the change set, is loaded at once so that the step is not refused as still loading.
       * @param {string} choice @param {any} node the tree's node
       */
      function openStructureNew(choice, node) {
        if (!ds || isDxf() || !node) return;
        closeStructureNew();
        if (!D.has('ui/bearbeta/ai-panel')) D.ensure(['ai']).catch((err) => ctx.shell.partFailed(err));
        const read = namedRead(s.structureRead || {}); if (typeof node.id === 'number' && typeof stepName(node.id) === 'string') node = Object.assign({}, node, { g: stepName(node.id) });
        // The objects marked now, as the tree knows them, for an assembly or a zone's or system's members.
        const marked = () => (recordOnly() ? s.keptMarks || [] : s.picked.length ? s.picked : s.selected !== null && s.selected !== undefined ? [s.selected] : [])
          .map((id) => Object.assign({}, (read.nodes && read.nodes[id]) || {}, { id: Number(id) }));
        const roadForm = D.require('ui/bearbeta/road-part-form');
        if (roadForm.is(choice)) {
          structureNew = roadForm.create({ row: node, source: /** @type {any} */ (shownFile()), add: toolAdd, onDone: () => { closeStructureNew(); renderInspector(); }, onClose: () => { closeStructureNew(); dropSession(); renderInspector(); } });
          formAsked = true; renderInspector();
          return;
        }
        const changer = D.require('ui/bearbeta/structure-change');
        if (changer.is(choice)) {
          const own = ds.id; let rows = /** @type {Promise<any[]>|null} */ (null);
          const documents = async () => changer.documentsIn(await (rows || (rows = changer.documentRows(own))), ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : []);
          structureNew = changer.create({ choice, row: node, read, marked, documents, add: toolAdd, onDone: () => { closeStructureNew(); renderInspector(); }, onClose: () => { closeStructureNew(); dropSession(); renderInspector(); } });
          formAsked = true; renderInspector();
          return;
        }
        const kindsNew = D.require('ui/bearbeta/structure-kinds');
        if (kindsNew.analysisOf(choice)) { openAnalysis(kindsNew.analysisOf(choice), node); return; }
        if (kindsNew.is(choice)) {
          structureNew = kindsNew.create({ choice, row: node, schema: read.schema || facts().schema || null, marked, add: toolAdd, onDone: () => { closeStructureNew(); renderInspector(); }, onClose: () => { closeStructureNew(); dropSession(); renderInspector(); } });
          formAsked = true; renderInspector();
          return;
        }
        const made = D.require('ui/bearbeta/structure-new');
        // A port cannot be marked (it is no element), so a connection chooses the other port from the model's (Struktur's reading).
        structureNew = made.create({ choice, row: node, storeys: (node.children || []).filter((c) => c.c === 'IfcBuildingStorey'), add: addDrawn, standOf: async (/** @type {any} */ row) => D.require('data/shape-edit').standOf(await shapeRead(row.id), opsToCome()),
          schema: read.schema || facts().schema || null, marked, ports: () => made.portsOf(read), source: /** @type {any} */ (shownFile()),
          onDone: () => { closeStructureNew(); renderInspector(); }, onClose: () => { closeStructureNew(); dropSession(); renderInspector(); } });
        formAsked = true; renderInspector();
      }
      /** The element chosen in the view shown and marked in the tree, the folders above it opened (B-155). */
      function markInStructure() {
        if (!structureView || !structureSeen()) return;
        let key = s.selected !== null && s.selected !== undefined ? structureKeys.get(Number(s.selected)) : undefined;
        // An object without a row of its own in the table, by the row it was chosen on (G530).
        if (key === undefined && recordOnly() && structureTree && structureTree.byKey.has(String(s.structureOwnNode.key))) key = String(s.structureOwnNode.key);
        structureView.follow(key === undefined ? null : key, s.stackFrom !== 'structure');
        structureView.markRows(s.picked.length > 1 ? s.picked.map((id) => structureKeys.get(Number(id))).filter((k) => k !== undefined) : []);
      }
      /**
       * The elements under a node of the tree marked in 3D, in the plan and in the table, as Välj lika marks its; the last is chosen.
       * @param {any} tree @param {string} key @returns {Promise<number[]>}
       */
      /**
       * The object a node of the tree is, by its STEP id: every record IFC has (P-510), a made-up node by the record it stands for (a
       * material within a set); a node that only groups (a property set's name, a function designation, a file) is none.
       * @param {any} node @returns {number|null}
       */
      function ownOf(node) {
        if (!node || node.file !== undefined) return null;
        return typeof node.id === 'number' ? node.id : node.ref ? fed.idOf(node.f || 0, node.ref) : null;
      }
      /** Whether what is chosen is an object without a row in the table (P-510): the tools for elements leave it alone. */
      const recordOnly = () => s.selected !== null && s.selected === s.structureOwn && !!s.structureOwnNode && !isRow(s.structureOwnNode);
      /** The elements under a node of the tree, without the node itself. @param {any} tree @param {string} key @returns {number[]} */
      function contentsOf(tree, key) {
        const own = ownOf(tree.byKey.get(String(key)));
        return D.require('data/model-structure').elementsUnder(tree, key).filter((x) => x !== own);
      }
      /**
       * What Välj innehållet marks when some of it stands on another storey and only belongs here too (P-1242): the person says whether it
       * comes along, since what is changed or removed next would be changed there. @param {any} node @param {number[]} all @param {number[]} standing
       * @returns {Promise<number[]|null>} null when let go
       */
      async function askFurther(node, all, standing) {
        const n = all.length - standing.length; if (!n) return all;
        const num = (/** @type {number} */ x) => i18n.formatNumber(x);
        const got = await ui.dialog.open({ title: t('model.structure.contents.further.title'), size: 'sm', body: t('model.structure.contents.further', { n: num(n), name: node.n || node.c }),
          actions: [{ label: t('common.cancel'), value: null }, { label: t('model.structure.contents.further.all', { n: num(all.length) }), value: 'all' }].concat(standing.length ? [/** @type {any} */ ({ label: t('model.structure.contents.further.standing', { n: num(standing.length) }), value: 'standing', variant: 'primary', primary: true })] : []) });
        return got === 'all' ? all : got === 'standing' ? standing : null;
      }
      /**
       * A row of Struktur chosen (F618 a). self: what is clicked is chosen itself, so that the inspector and Ändra show its own
       * attributes (#13, B-191); a node that only groups marks what is under it instead. contents: everything under the row marked
       * (Välj innehållet), to copy, remove or change them together. toggle (Ctrl+click): the row's object added to the marked or
       * taken away. range (Shift+click): the objects of the rows from the last row chosen to this one.
       * @param {any} tree @param {string} key @param {'self'|'contents'|'toggle'|'range'} [how] @returns {Promise<number[]>}
       */
      async function markStructure(tree, key, how = 'self') {
        const node = tree.byKey.get(String(key));
        const own = ownOf(node);
        let contents = contentsOf(tree, key);
        if (how === 'contents') { const chosen = await askFurther(node, contents, D.require('data/model-structure').elementsUnder(tree, key, true).filter((x) => x !== own)); if (!chosen) return s.picked; contents = chosen; }
        // Several rows' objects are marked as elements are: a row without an element of its own gives what is under it.
        const mine = how === 'contents' || own === null || ((how === 'toggle' || how === 'range') && !isRow(node)) ? contents : [own];
        const before = s.picked.filter((x) => !(recordOnly() && x === s.structureOwn));
        let ids;
        if (how === 'toggle') {
          const gone = mine.length && mine.every((x) => before.includes(x));
          ids = gone ? before.filter((x) => !mine.includes(x)) : before.concat(mine.filter((x) => !before.includes(x)));
        } else if (how === 'range' && structureAnchor !== null && tree.byKey.has(structureAnchor)) {
          // Only the rows seen: what the search or a fold hides is not marked unseen, to be moved or taken away with the others.
          const order = structureView.shownIds(); const b = order.indexOf(String(key)); const from = order.indexOf(structureAnchor); const a = from < 0 ? b : from;
          ids = [];
          for (const k of order.slice(Math.min(a, b), Math.max(a, b) + 1)) { const n = tree.byKey.get(k); const x = isRow(n) ? ownOf(n) : null; if (x !== null && !ids.includes(x)) ids.push(x); }
        } else ids = mine;
        if (how !== 'range') structureAnchor = String(key);
        // The object chosen itself, where one row's object is all that is chosen; the inspector shows it from the tree if it has no row.
        const single = ids.length === 1 && own !== null && ids[0] === own;
        if (single) keepMarks(node, before);
        s.structureOwnNode = single ? node : null;
        s.structureOwn = single ? own : null;
        s.stack = ids.map((id) => ({ id, point: null }));
        s.stackFrom = 'structure';
        s.picked = ids;
        await selectElement(ids.length ? ids[ids.length - 1] : null, 'list');
        return ids;
      }
      /** Whether a node is marked as an element is: it has a row in the table, or is the IfcProject. @param {any} node */
      const isRow = (node) => !!node && (!!node.x || /^IfcProject(Library)?$/.test(String(node.c || '')));
      /** The elements marked before an object without a row is chosen, which a group's card offers as members; its name for the list. */
      function keepMarks(node, before) {
        if (isRow(node)) { s.keptMarks = []; return; }
        if (before.length || !recordOnly()) s.keptMarks = before;
        s.names.set(ownOf(node), [node.c, node.n].filter(Boolean).join(' · '));
      }
      /**
       * The card of the chosen object without a row (ui/bearbeta/record-card), over its own file, with its steps into that file's
       * change set. @param {any} e the object as ownRow gives it @returns {HTMLElement}
       */
      function recordPart(e) {
        const { slot, id } = fed.split(Number(e.id));
        const nodes = () => (s.structureRead && s.structureRead.nodes) || {};
        const nodeOf = (local) => nodes()[String(fed.idOf(slot, local))] || null;
        if (!record || record.slot !== slot) {
          if (record) record.destroy();
          const panel = () => (slot ? fileSession(slot) : ai);
          record = Object.assign(D.require('ui/bearbeta/record-card').create(ctx, {
            add: async (name, args) => {
              await D.ensure(['ai']);
              if (slot) { const p = fileSession(slot); return p ? p.add(name, args) : { error: t('model.federation.readonly') }; }
              if (ai && ai.state.mode !== 'change' && ai.state.mode !== 'build') ai.setMode('change');
              return session('change').add(name, args);
            },
            ops: () => { const p = panel(); return p && p.state && p.state.changeset ? p.state.changeset.ops : []; },
            canEdit: (local) => (!slot && stepColors().some((g) => g.kind === 'added' && g.ids.includes(Number(local))) ? t('step.edit.new') : null),
            nodeOf,
            named: (local) => { const me = nodeOf(local); const zone = (n) => n.c === 'IfcZone'; return !!me && !!me.n && Object.values(nodes()).filter((n) => n && n.n === me.n && (n.f || 0) === slot && (zone(me) ? zone(n) : /^Ifc\w*(System|Circuit)$/.test(n.c))).length === 1; },
            marked: () => (s.keptMarks || []).filter((x) => fed.split(x).slot === slot).map((x) => Object.assign({}, nodes()[String(x)] || { c: '', x: 1 }, { id: fed.split(x).id })),
            accepts: (cls, list) => D.require('ui/bearbeta/structure-new').membersFor(cls, list, (s.structureRead && s.structureRead.schema) || facts().schema || null),
            choose: (local, node) => chooseObject(fed.idOf(slot, local), node),
            grid: slot ? undefined : (local, guid) => editGridOf(local, guid),
            gridHome: slot ? undefined : async (local) => { if (!s.planRead) await readPlanForSnapping(); return gridHomeText(local); },
            changed: () => { dropSession(); renderInspector(); } }), { slot });
        }
        const file = slot ? fedFiles.find((f) => f.slot === slot) : null;
        const candidate = !slot && s.preview && s.preview.bytes ? s.preview.bytes : null;
        const of = file ? file.id : ds.id;
        const at = file ? (store.get().datasets || []).find((d) => d.id === file.id) : ds;
        record.show({ id, key: candidate || of + ':' + ((at && at.updatedAt) || ''), bytes: async () => candidate || ((await model.original(of)) || {}).bytes || null });
        return record.el;
      }
      /** Ändra rutnätet from a grid's card (P-513): Rutnät's Ändra ett rutnät in 2D, on the storey shown if it has the grid, else its first. */
      function editGridOf(id, guid) {
        withTools((tools) => quietly((async () => {
          const mine = ds.id;
          const bytes = s.planRead ? null : s.preview && s.preview.bytes ? s.preview.bytes : ((await model.original(mine)) || {}).bytes;
          const read = s.planRead || (bytes ? await ifcStep.plan(bytes) : null);
          if (!slots || !ds || ds.id !== mine) return;
          const has = (st) => !!st && (st.grids || []).some((g) => g.id === id);
          // Not on a storey that the building stands clear of, when the building's own have the grid too.
          const those = ((read && read.storeys) || []).filter(has);
          const st = has(planStorey(read, s.plan)) ? null : those.find((x) => x.grids.some((g) => g.id === id && !g.away)) || those[0];
          const key = st ? (storeyKeys().find((x) => x.id === Number(st.id)) || { key: String(st.name) }).key : '';
          if (key && key !== s.plan) await showPlan(key);
          tools.editGrid(id, guid);
        })()));
      }
      /** An object chosen from another's card: an element in every view, another object as Struktur chooses it. @param {number} id @param {any} node */
      function chooseObject(id, node) {
        if (!node || node.x) return selectElement(id, 'bar');
        const key = structureTree ? [...structureTree.byKey.values()].find((n) => ownOf(n) === id) : null;
        s.structureOwnNode = Object.assign({}, node, { id }, key ? { key: key.key } : {});
        s.structureOwn = id; s.keptMarks = [];
        s.stack = [{ id, point: null }]; s.stackFrom = 'structure'; s.picked = [id];
        return selectElement(id, 'list');
      }
      /** The name of the object chosen itself, which the elements table lacks: its class and name; '' for another. @param {number} id */
      const objectName = (id) => {
        const x = s.structureOwn === id ? s.structureOwnNode : null;
        if (x) return [x.c, x.n].filter(Boolean).join(' · ');
        const dim = plansRead().flatMap((st) => st.dimensions || []).concat(plotLines()).find((d) => d.id === id);
        return dim ? ['IfcAnnotation', dim.name].filter(Boolean).join(' · ') : '';
      };
      /** The object chosen itself in Struktur that has no row in the table (the IfcProject), as a row: its class, name and GlobalId. */
      function ownRow() {
        const node = s.structureOwnNode;
        if (!node || s.structureOwn !== s.selected) return null;
        return { id: s.structureOwn, typ: String(node.c || ''), namn: node.n || null, guid: node.g || null, own: true };
      }
      /** The tabs' part: 3D, 2D (the storey in plan; F586 a, B-155), both beside each other (P-814), STEP-kod or Graf. @param {string} next */
      function setView(next) {
        if (next === 'object') { if (!options.draw || isDxf() || facts().geometry === 'server') return false; if (both()) setView(s.half); quietly(objects().enter()); syncTabs(); return true; }
        if (next !== '3d' && next !== '2d' && next !== 'both' && next !== 'step' && next !== 'graph') return false;
        if (isDxf() && next !== '3d') return false;
        // Refused before anything is taken down, so that the tab and what is shown stay the same.
        if (next === '2d' && !both() && !planKeys().length) return false;
        wideBoth = false; if (objectView) objectView.leave();
        if (next === 'both') return showBoth();
        if (next === 'step' || next === 'graph') {
          if (s.plan) { s.plan = ''; planSeq++; closePlan(); }
          if (next === 'step' && s.view === 'graph' && graph) graph.el.hidden = true;
          if (next === 'graph' && s.view === 'step' && step) step.el.hidden = true;
          s.view = next;
          if (next === 'step') showStep(); else showGraph();
          syncTabs();
          return true;
        }
        if (s.view === 'step') hideStep();
        if (s.view === 'graph') hideGraph();
        // From both to the storey alone: it stands drawn, and only the 3D view gives way.
        if (next === '2d' && both()) { workIn('2d'); s.view = '2d'; syncTabs(); arrange(); return true; }
        if (next === '2d') { if (!planKeys().length) return false; void showPlan(planKey()); return true; }
        s.view = next;
        if (s.plan) void showPlan(''); else syncTabs();
        return true;
      }

      // ---- STEP-kod (B-183) ------------------------------------------------------------------------------------
      /**
       * STEP-kod in place of the 3D view and the plan: the file shown (the preview's candidate when one is drawn), the choice and the
       * change colours on its lines, and its tools at the start of the bar; the bar's navigation is only Avmarkera there.
       */
      function showStep() {
        if (!ds || isDxf() || !slots) return;
        const pane = slots.center.querySelector('[data-model-pane]');
        if (!step) {
          step = stepView.create(ctx, { choose: (id) => selectElement(id, 'step'), isElement, add: toolAdd,
            // A record the preview adds has no STEP id of its own until the change set is approved (the core names it by ref).
            canEdit: (id) => (stepColors().some((g) => g.kind === 'added' && g.ids.includes(Number(id))) ? t('step.edit.new') : null),
            onAdded: () => { if (step) step.setColors(stepColors()); } });
        }
        if (pane && step.el.parentElement !== pane) pane.insertBefore(step.el, dockEl && dockEl.parentElement === pane ? dockEl : null);
        step.el.hidden = false;
        if (host) host.hidden = true;
        if (planHost) planHost.hidden = true;
        only3d(false);
        if (barEl) { barEl.lead = [step.tools, stepHistory()]; barEl.actions = { deselect: () => selectElement(null, 'bar') }; }
        step.setColors(stepColors());
        step.select(s.picked.length ? s.picked : s.selected ? [s.selected] : []);
        const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
        const id = ds.id;
        const key = candidate || id + ':' + (ds.updatedAt || '');
        step.show(key, async () => candidate || ((await model.original(id)) || {}).bytes || null).catch((err) => D.require('ui/overlays').failed(shell, err));
        if (brokenAt !== null) { const at = brokenAt; brokenAt = null; void step.setBroken(D.require('data/dangling').of(id), at); }
      }
      /** Ångra and Gör om beside STEP-kod's tools, as the drawing tools have them. */
      function stepHistory() {
        return h('div', { class: 'dm-model-tools-group', role: 'group', 'aria-label': t('model.edit.history') },
          ui.button({ label: t('model.edit.undo'), icon: 'undo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.undo.tip'), 'data-step-undo': '', 'data-bar-overflow': '', onClick: () => stepBack(false) }),
          ui.button({ label: t('model.edit.redo'), icon: 'redo-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.edit.redo.tip'), 'data-step-redo': '', 'data-bar-overflow': '', onClick: () => stepBack(true) }));
      }
      /** Back from STEP-kod: the 3D view, its bar and the modelling tools at the bar's start again. */
      function hideStep() {
        if (step) step.el.hidden = true;
        if (barEl) barEl.lead = modelTools ? [modelTools.strip] : [];
        arrange();
      }
      /** Whether a record is an element of the model with a row in the table. @param {number} id @returns {Promise<boolean>} */
      function isElement(id) {
        if (!ds) return Promise.resolve(false);
        // A linked file's element (federation, B-199): one the federated drawing holds.
        if (fed.isLinked(Number(id))) return Promise.resolve(!!fedMeshes && fedMeshes.byElement.has(Number(id)));
        const key = ds.id + ':' + (ds.updatedAt || '');
        if (!elementIds || elementIds.key !== key) {
          const of = ds.id;
          elementIds = { key, ids: datasets.ensureOpen(of).then((o) => o.engine.exec('select id from data where id is not null')).then((res) => new Set(res[0] ? res[0].values.map((r) => Number(r[0])) : [])) };
        }
        return elementIds.ids.then((set) => set.has(Number(id))).catch(() => false);
      }
      /**
       * The preview's change colours for STEP-kod's lines: each group's kind, given by Jämför versioner and Ändringar or else known
       * by its colour (the tokens `--dm-change-*`); another version's added elements are not in this file and have no line.
       * @returns {Array<{kind: string, ids: number[]}>}
       */
      function stepColors() {
        const p = s.preview;
        // The records the change set's Ändra attribut steps change (by STEP id), before any preview.
        const ops = ai && ai.state && ai.state.changeset ? ai.state.changeset.ops : [];
        const edited = ops.filter((op) => op && op.tool === 'set_entity_attributes' && Number.isInteger(op.id)).map((op) => Number(op.id));
        const own = edited.length ? [{ kind: 'changed', ids: edited }] : [];
        if (!p) return own;
        const kindOf = changeKinds();
        const groups = (p.plain || p.colors || []).concat(p.overlay && !p.overlay.bytes ? p.overlay.groups || [] : []);
        return groups.map((g) => ({ kind: kindOf(g), ids: (g.ids || []).map(Number) })).filter((g) => g.kind && g.ids.length).concat(own);
      }
      /** A colour group's change kind: given by Jämför versioner and Ändringar, or else known by its colour (`--dm-change-*`). */
      function changeKinds() {
        const css = (name) => ((globalThis.getComputedStyle ? getComputedStyle(document.documentElement).getPropertyValue(name) : '') || '').trim().toLowerCase();
        const tokens = stepView.KINDS.map((k) => [k, css('--dm-change-' + k)]);
        return (g) => (g && g.kind === 'shared' ? 'changed' : g && stepView.KINDS.includes(g.kind) ? g.kind : ((tokens.find(([, c]) => c && c === String((g && g.color) || '').trim().toLowerCase()) || [])[0] || null));
      }

      // ---- Graf (B-185, B-186) ---------------------------------------------------------------------------------------------
      /**
       * Graf in place of the 3D view, the plan and STEP-kod: the file shown (the preview's candidate when one is drawn), the choice and
       * the change colours on its nodes, its tools at the start of the bar and its navigation in the bar's middle.
       */
      function showGraph() {
        if (!ds || isDxf() || !slots) return;
        const pane = slots.center.querySelector('[data-model-pane]');
        if (!graph) graph = modelGraph.create(ctx, { choose: chooseFromGraph, isElement, show3d: showIn3d, structure: () => s.structure, changes: graphChanges, name: () => (ds ? ds.name : ''), files: () => (ds ? modelGraph.filesOf(ds.id, ds.name) : []) });
        if (pane && graph.el.parentElement !== pane) pane.insertBefore(graph.el, dockEl && dockEl.parentElement === pane ? dockEl : null);
        graph.el.hidden = false;
        if (step) step.el.hidden = true;
        if (host) host.hidden = true;
        if (planHost) planHost.hidden = true;
        only3d(false);
        if (barEl) { barEl.lead = [graph.tools]; barEl.actions = Object.assign(graph.actions(), { deselect: () => selectElement(null, 'bar') }); }
        graph.setColors(stepColors());
        graph.select(s.picked.length ? s.picked : s.selected ? [s.selected] : []);
        const candidate = s.preview && s.preview.bytes ? s.preview.bytes : null;
        const id = ds.id;
        graph.show(candidate ? bytesKey(candidate) : id + ':' + (ds.updatedAt || ''), async () => candidate || ((await model.original(id)) || {}).bytes || null)
          .catch((err) => D.require('ui/overlays').failed(shell, err));
      }
      /** Back from Graf: the 3D view, its bar and the modelling tools at the bar's start again. */
      function hideGraph() {
        if (graph) graph.el.hidden = true;
        if (barEl) barEl.lead = modelTools ? [modelTools.strip] : [];
        arrange();
      }
      /**
       * A node chosen in Graf: an element is chosen in every view; another object with a GlobalId (the IfcProject, a type, a property
       * set) is shown in the inspector as Struktur shows one without a row; any other record only in Graf's own card.
       * @param {{step?: number, c?: string, n?: string, g?: string}} node
       */
      async function chooseFromGraph(node) {
        const id = Number(node && node.step);
        if (!id || !ds) return;
        if (await isElement(id)) { await selectElement(id, 'graph'); return; }
        if (!node.g) return;
        s.structureOwnNode = { id, c: node.c || '', n: node.n || null, g: node.g };
        s.structureOwn = id;
        s.stack = [{ id, point: null }]; s.stackFrom = 'graph'; s.picked = [id];
        await selectElement(id, 'list');
      }
      /** *Visa i 3D* on a node: the 3D view, the element chosen there and in view. @param {number} id */
      async function showIn3d(id) {
        setView('3d');
        syncTabs();
        if (await isElement(id)) await selectElement(id, 'graph');
        if (handle) handle.select(s.picked, { fit: true });
      }
      /**
       * Ändringar's changes: the kinds by STEP id in the file shown, and the other file with its own (Jämför versioner's other version,
       * or the model's own when a candidate is drawn) for what the file shown lacks.
       * @returns {{groups: Array<{kind: string, ids: number[]}>, other: {key: string, bytes: () => Promise<Uint8Array|null>, groups: Array<{kind: string, ids: number[]}>}|null}|null}
       */
      function graphChanges() {
        const p = s.preview;
        if (!p || !ds) return null;
        const kindOf = changeKinds();
        const overlay = p.overlay && p.overlay.bytes ? p.overlay : null;
        let other = null;
        if (overlay) {
          const b = overlay.bytes;
          other = { key: bytesKey(b), bytes: async () => b, groups: (overlay.groups || []).map((g) => ({ kind: kindOf(g), ids: (g.ids || []).map(Number) })).filter((g) => g.kind && g.ids.length) };
        } else if (p.bytes) {
          const id = ds.id;
          other = { key: id + ':' + (ds.updatedAt || ''), bytes: async () => ((await model.original(id)) || {}).bytes || null, groups: [] };
        }
        return { groups: stepColors(), other };
      }

      // ---- Kalkylark ------------------------------------------------------------------------------------------
      /**
       * Kalkylark: the elements out to a spreadsheet and the cells changed there back into Ändringar by GlobalId (data/model-sheet).
       * The menu says which elements go out: the marked ones, else all that the filter shows.
       */
      function sheetMenu() {
        const btn = /** @type {any} */ (h('dm-menu-button', { label: t('model.sheet'), icon: 'file-spreadsheet', title: t('model.sheet.tip'), 'data-model-sheet': '', 'data-menu-one': 'sheet' }));
        const fail = (err) => { shell.log(String((err && err.message) || err), 'error'); ui.toast.show(String((err && err.message) || err), { kind: 'error' }); };
        btn.items = () => {
          const hint = s.picked.length ? t('model.sheet.marked', { n: i18n.formatNumber(s.picked.length) }) : t('model.sheet.shown');
          return [
            { id: 'model-sheet-export', label: t('model.sheet.export'), icon: 'download', hint, onSelect: () => { sheetExport('xlsx').catch(fail); } },
            { id: 'model-sheet-export-csv', label: t('model.sheet.export.csv'), icon: 'file-text', hint, onSelect: () => { sheetExport('csv').catch(fail); } },
            { id: 'model-sheet-export-ods', label: t('model.sheet.export.ods'), icon: 'download', hint, onSelect: () => { sheetExport('ods').catch(fail); } },
            ...schedules().map((x) => ({ id: 'model-sheet-schedule-' + x.id, label: t('model.sheet.export.schedule', { name: x.name }), icon: 'table', hint: t('model.sheet.export.schedule.hint'), onSelect: () => { sheetExport('xlsx', x.id).catch(fail); } })),
            { separator: true, label: '' },
            { id: 'model-sheet-import', label: t('model.sheet.import'), icon: 'upload', onSelect: () => { openSheetImport().catch(fail); } },
          ];
        };
        return btn;
      }
      /** The schedules saved from this model (analysis/schedule). */
      const schedules = () => (store.get().datasets || []).filter((d) => ds && d.source && d.source.tool === 'model:schedule' && d.source.from === ds.id);
      /**
       * The sheet as a file of the table exports (io/export tableBlob): the elements and columns of a saved schedule, else the marked
       * elements or those the filter shows. A CSV file has the Excel profile of Exportera (semicolons, decimal commas, BOM).
       * @param {'xlsx'|'csv'|'ods'} format @param {string} [scheduleId] @returns {Promise<{blob: Blob, filename: string, count: number}|null>}
       */
      async function sheetFile(format, scheduleId) {
        if (!ds || isDxf()) return null;
        const from = scheduleId ? await datasets.get(scheduleId) : null;
        const scope = s.picked.length ? { ids: s.picked.map(Number) } : { where: whereSql() };
        const table = from ? await sheet.rowsOfSchedule(ds.id, from.source.settings) : await sheet.rowsOf(ds.id, scope);
        const options = format === 'csv' ? { delimiter: ';', decimal: 'comma', bom: true } : { sheetName: t('model.sheet.name') };
        const blob = await exporter.tableBlob(table.columns.map((name) => ({ name })), table.rows, format, options);
        return { blob, filename: files.safeName(t('model.sheet.file', { name: from ? `${ds.name} ${from.name}` : ds.name }), format), count: table.rows.length };
      }
      /** Till kalkylark: the file saved to the computer as Exportera saves one. @param {'xlsx'|'csv'|'ods'} format @param {string} [scheduleId] */
      async function sheetExport(format, scheduleId) {
        const made = await sheetFile(format, scheduleId);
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
        if (diff.noTag) parts.push(t('model.sheet.diff.notag', { n: n(diff.noTag) }));
        if (diff.noLongName) parts.push(t('model.sheet.diff.nolongname', { n: n(diff.noLongName) }));
        if (diff.noStorey) parts.push(t('model.sheet.diff.nostorey', { n: n(diff.noStorey) }));
        if (diff.ignored.length) parts.push(t('model.sheet.diff.ignored', { columns: diff.ignored.join(', ') }));
        return parts.join(' ');
      }
      /**
       * The sheet's steps into Ändringar, as Python's go there: the change set that is open, else a new one, without the AI; refused
       * whole when the change set has no room for them.
       * @param {Array<{tool: string, args: any}>} steps @param {'sheet'} [from] read from a sheet, else chosen in a form @returns {Promise<{added: number, refused: any}>}
       */
      function addSheetSteps(steps, from) {
        return D.ensure(['ai'], () => {
          if (!slots || !ds) return { added: 0, refused: null };
          const room = sheet.MAX_STEPS - (ai ? ai.state.changeset.ops.length : 0);
          if (looking()) { const id = ds.id; setTimeout(() => toRita({ keys: { openModelAi: { datasetId: id, mode: 'change', steps, from } } }), 0); return { added: steps.length, refused: null }; }
          if (steps.length > room) return { added: 0, refused: { step: 0, tool: '', error: t('model.sheet.err.room', { n: i18n.formatNumber(steps.length), room: i18n.formatNumber(Math.max(0, room)) }) } };
          const out = session('change').addSteps(steps, { from });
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
            const out = await addSheetSteps(diff.steps, 'sheet');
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
            line.textContent = got.error ? '' : sheetDiffText(got);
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
        return ui.dialog.open({ title: t('model.sheet.import.title'), help: 'cad-bim', body: (finish) => {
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

      return { render, destroy, stepBack, keep, begun, mark, showOther, files: () => fedFiles.slice(), selectSimilar, sheetFile, readSheet, openSheetImport, commands, openDrawings, setView, part: shownPart, markStructure, leftPanel, state: s, get handle() { return handle; }, get step() { return step; }, get graph() { return graph; }, get strip() { return strip; } };
    }
    /**
     * The parts of a model's view that Bearbeta and Rita show as tabs (B-144, F586 a): 3D and 2D (a storey in plan, the storey chosen in
     * the bar), both beside each other where the window has room for them (P-814), STEP-kod (the file's records, B-183), Graf (the model as a graph, B-185), then Tabell; Struktur is a section of the object panel (B-155). A drawing (DXF) has only its own view. @param {any} ds
     * @returns {Array<{id: string, label: string, icon: string, hint: string, after?: boolean, locked?: string, draw?: boolean}>|null}
     */
    function subViews(ds) {
      if (!ds || (ds.model && (ds.model.format === 'dxf' || ds.model.geometry === 'mesh'))) return null;
      const locked = (ds.model && Array.isArray(ds.model.storeys) && ds.model.storeys.length) ? undefined : t('model.tab.2d.none');
      const wide = typeof matchMedia !== 'function' || !matchMedia('(max-width: 1099px)').matches;
      return [{ id: '3d', label: t('bearbeta.tab.model'), icon: 'box', hint: t('bearbeta.view.model.hint') },
        { id: '2d', label: t('model.tab.2d'), icon: 'map', hint: t('model.tab.2d.hint'), locked },
        ...(wide ? [{ id: 'both', label: t('model.tab.both'), icon: 'columns-3', hint: t('model.tab.both.hint'), locked }] : []),
        // One object by itself (P-2638), where the form is changed: Rita's alone.
        ...(ds.model && ds.model.geometry === 'server' ? [] : [{ id: 'object', label: t('object.tab'), icon: 'shapes', hint: t('object.tab.hint'), draw: true }]),
        { id: 'step', label: t('model.tab.step'), icon: 'code', hint: t('model.tab.step.hint') },
        { id: 'graph', label: t('model.tab.graph'), icon: 'share-2', hint: t('model.tab.graph.hint') }];
    }
    /**
     * Ritningar beside the tabs 3D and 2D (X2, F868 a): the one way in to the model's drawings, where they are printed and exported. A button and
     * no tab, since it leads to Visualisera and an arrow between the tabs must not. @param {any} ctx @param {any} ds @param {() => any} view the view as it is when pressed
     */
    function beside(ctx, ds, view) {
      if (!subViews(ds)) return null;
      const open = () => { const v = view(); if (v && v.openDrawings) return v.openDrawings(); ctx.store.set({ selectedId: ds.id, openModelDrawings: { datasetId: ds.id } }); return ctx.shell.activate('visualisera'); };
      return ctx.ui.button({ label: t('model.drawings'), icon: 'file-output', size: 'sm', variant: 'ghost', title: t('model.drawings.tip'), 'data-model-drawings-head': '', onClick: open });
    }
    /** The name of the mode a command of the palette leads to: the tools draw, the head looks. @param {'draw'|'look'} purpose */
    const modeOf = (purpose) => t('mode.' + D.require('data/open-in').modeFor(purpose));
    /** The form for a new storey, as a command beside the tools. */
    const NEW_STOREY = 'model-storey:new';
    /** The modelling tools as commands of the palette, without a view to use them in: `off` says what is missing (P-915). @param {string} off @returns {any[]} */
    function paletteTools(off) {
      const mt = D.require('ui/bearbeta/model-tools'); const keys = D.require('ui/bearbeta/model-keys').KEYS;
      return mt.GROUPS.flatMap(([group, names]) => names.map((name) => ({ id: 'model-tool:' + name, label: t('model.edit.palette', { tool: t('model.edit.tool.' + name) }), lead: t('model.edit.palette', { tool: '' }), hint: t('model.edit.tool.' + name + '.tip'), off,
        group: modeOf('draw'), icon: mt.ICONS[name], words: D.require('ui/find-words').of('tool', name), keywords: [t('model.edit.group.' + group), t('model.edit.tools'), keys[name] || ''] })))
        .concat(/** @type {any} */ ({ id: NEW_STOREY, label: t('model.edit.palette', { tool: t('model.edit.storey.new') }), lead: t('model.edit.palette', { tool: '' }), hint: t('model.edit.storey.new.tip'), off, group: modeOf('draw'), icon: 'layers', keywords: [t('model.edit.tools')] }));
    }
    /** The head's menu items that belong to Rita; the command palette leads to them there. */
    const DRAWN_ITEMS = ['place', 'phases', 'schedule4d', 'costs5d', 'basis', 'underlays', 'photos', 'links', 'set-out', 'dxf-model', 'mesh-ifc'];
    /** What people look for most in the head's groups, known before the view is drawn: group, id in its menu, name, tip and icon. */
    const HEAD = [['view', 'section', 'model.section', 'model.section.hint', 'layers'], ['view', 'scene', 'model.scene.title', 'model.scene.hint', 'sparkles'], ['view', 'isolate', 'model.isolate', 'model.isolate.hint', 'eye'], ['view', 'drawings', 'model.drawings', 'model.drawings.tip', 'file-output'],
      ['review', 'issues', 'issues.title', 'issues.button.hint', 'message-square'], ['review', 'compare', 'compare.button', 'compare.button.hint', 'history'], ['data', 'place', 'place.button', 'place.button.hint', 'map-pin'], ['data', 'phases', 'model.phases.button', 'model.phases.button.hint', 'list-ordered'],
      ['data', 'schedule4d', 'schedule4d.title', 'schedule4d.button.hint', 'chart-bar-big'], ['data', 'costs5d', 'costs5d.title', 'costs5d.button.hint', 'list'], ['data', 'logbook', 'logbook.diary', 'logbook.diary.button.hint', 'book-open'], ['data', 'labels', 'labels.title', 'labels.tip', 'qr-code']];
    /** The commands of HEAD, for a mode without the view (`commands` above gives all of them with it). @param {string} off why they cannot be used now, '' when they can @returns {any[]} */
    const paletteHead = (off) => HEAD.map(([group, id, key, tip, icon]) => { const g = t('model.group.' + group); return { id: `model-head:${group}:${id}`, label: t('model.head.palette', { group: g, action: t(key) }), lead: t('model.head.palette', { group: g, action: '' }), hint: t(tip), off, group: modeOf(DRAWN_ITEMS.includes(id) ? 'draw' : 'look'), icon, keywords: [g], draws: DRAWN_ITEMS.includes(id) }; });
    return { create, subViews, beside, paletteTools, paletteHead };
  });
})();
