// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Mode "Inhämta": import wizard for files and pasted text (steps: file, options with preview, columns,
 * done) and open APIs (connector presets and imported configurations, see src/ui/api/api-view.js).
 *
 * The left column is a tree of groups of sources (B-81, ui/tree in the simple mode), folded per browser; everything a source
 * shows, also the forms that add a source, is drawn in the workspace (F126 a). A source is a post in GROUPS: its id is the
 * deep link #/inhamta/<id> and its command in the palette.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/modes/inhamta', ['ui/base', 'data/encoding', 'data/types', 'api/connectors', 'api/bridge', 'data/linked', 'data/kinds', 'ui/kinds/sketches', 'platform/tier', 'ui/settings/tier', 'ui/tree', 'ui/import/source-forms', 'io/formats', 'ui/import/sample-models', 'ui/pane-sections', 'ui/datasets/new-dataset', 'ui/consent-way'], (base, encoding, types, connectors, bridge, linked, kinds, sketches, tier, tierUi, treeMod, sourceForms, formats, sampleModels, paneSections, newDataset, consentWay) => {
    const { h, t, i18n, replace } = base;
    const STEPS = [{ id: 'file', label: t('import.step.file') }, { id: 'options', label: t('import.step.options') }, { id: 'columns', label: t('import.step.columns') }, { id: 'done', label: t('import.step.done') }];
    const DECIMALS = [{ value: 'auto', label: t('import.decimal.auto') }, { value: 'comma', label: t('import.decimal.comma') }, { value: 'point', label: t('import.decimal.point') }];
    const FORMATS = ['csv', 'fixed', 'excel', 'tables', 'json', 'xml', 'sqlite', 'access', 'shapefile', 'geo', 'gml', 'citygml', 'cityjson', 'landxml', 'osm', 'mif', 'fgb', 'raster', 'detaljplan', 'planarchive', 'xplanarchive', 'opdelivery', 'graph', 'model', 'mesh', 'las', 'cloud', 'ids', 'bcf', 'epd', 'icdd', 'kontrollplan', 'permitpackage', 'datapackage', 'r', 'documents', 'images'];
    /** An IFCX file is read as a graph of its layers where the tier has that (P-799), and as a building model when the person says so. */
    const asGraph = (file) => !!file && /\.ifcx$/i.test(file.name || '') && tier.shows('import:ifcx');
    /** A country's own format is listed under its package only (data/country SCOPES); what is in a file is recognised under every one. */
    const listed = (/** @type {string} */ id) => D.require('data/country').shows('format:' + id);
    const formatsOf = (file, /** @type {string} */ now = '') => (asGraph(file) ? FORMATS.concat('ifcx') : FORMATS).filter((f) => f === now || listed(f));
    /** Formats read whole into columns of their own (issues, a control plan, a permit package): there is nothing to choose but the name. */
    const WHOLE = ['bcf', 'epd', 'icdd', 'kontrollplan', 'permitpackage'];
    /** Formats without a header-row switch (structure carries the names). */
    const NO_HEADER = ['json', 'xml', 'sqlite', 'access', 'shapefile', 'geo', 'gml', 'citygml', 'cityjson', 'landxml', 'osm', 'mif', 'fgb', 'raster', 'detaljplan', 'planarchive', 'xplanarchive', 'opdelivery', 'graph', 'ifcx', 'model', 'mesh', 'las', 'cloud', 'ids', 'datapackage', 'r', 'documents', 'images'].concat(WHOLE);
    /** Formats whose values are already typed (no decimal-separator choice). */
    const TYPED = ['sqlite', 'access', 'shapefile', 'mif', 'fgb', 'raster', 'detaljplan', 'planarchive', 'xplanarchive', 'opdelivery', 'graph', 'ifcx', 'model', 'mesh', 'las', 'cloud', 'ids', 'datapackage', 'r', 'documents', 'images'].concat(WHOLE);
    /** Formats with fixed columns where one or many files become one dataset (no column step): documents, rasters and pictures. */
    const COLLECTIONS = ['documents', 'raster', 'images'];
    /** What the file picker offers: every extension of the table of formats (io/formats; tests/io.test.js keeps it with the importers). */
    const ACCEPT = formats.accept();
    /** The pictures shown of a collection before it is imported, and the rows of its table. */
    const PICTURES = 12;
    /**
     * Formats by group, as a list under the drop zone or the text box: the group's name, then its formats.
     * @param {Array<{group: string, formats: any[]}>} groups @param {string} attr the list's data attribute
     */
    function formatList(groups, attr) {
      const kv = /** @type {any} */ (h('dm-kv', { [attr]: '' }));
      kv.items = groups.map((g) => ({ label: t('import.formats.group.' + g.group), value: g.formats.map(formats.nameOf).join(', ') }));
      return kv;
    }
    /**
     * The left column, group by group in this order (B-81): each source has an id (the deep link #/inhamta/<id>), an icon, its
     * name and the line under it (keys, or a function), and the tier's feature that shows it. Tillagda källor lists what the
     * person has added. A new source is one more post here and a branch in renderCenter. `within`: a part of another source's
     * page, which its link and its command open; it has a row of its own only where the tier hides that page.
     */
    const GROUPS = [
      { id: 'common', label: 'import.sources.common', items: [
        { id: 'file', icon: 'folder-open', label: 'import.sources.files', sub: 'import.sources.files.hint' },
        { id: 'paste', icon: 'clipboard-paste', label: 'import.sources.paste', sub: 'import.sources.paste.hint', within: 'file' },
        { id: 'url', icon: 'link', label: 'import.sources.url', sub: 'import.sources.url.hint', within: 'file' },
        { id: 'opencde', icon: 'building-2', label: 'families.opencde.add', sub: 'families.opencde.add.hint' },
        { id: 'mobile', icon: 'smartphone', label: 'import.sources.mobile', sub: 'import.sources.mobile.hint' }] },
      { id: 'databases', label: 'import.sources.databases', items: [
        { id: 'database', icon: 'database', label: 'families.add.short', sub: 'import.sources.database.hint' },
        { id: 'bridge', icon: 'hard-drive', label: 'bridge.title', sub: 'bridge.hint', within: 'database' },
        { id: 'neo4j', icon: 'share-2', label: 'families.neo4j.add', sub: 'families.neo4j.add.hint', within: 'database' }] },
      { id: 'apis', label: 'import.sources.apis', items: [
        { id: 'catalog', icon: 'globe', label: 'api.sources', sub: 'api.catalog.hint' },
        { id: 'apifile', icon: 'file-json', label: 'api.add.file.short', sub: 'import.sources.api.hint' }] },
      { id: 'geodata', label: 'import.sources.geodata', items: [
        { id: 'geodata', icon: 'map', label: 'geodata.add.short', sub: 'geodata.ready.sub', feature: 'source:geodata' },
        { id: 'owngeodata', icon: 'map-pin', label: 'geodata.own.short', sub: 'geodata.add.hint', feature: 'source:geodata', within: 'geodata' },
        { id: 'geoportal', icon: 'search', label: 'geoportal.title', sub: 'geoportal.hint', feature: 'source:geodata', within: 'geodata' },
        { id: 'boundaries', icon: 'grid-2x2', label: 'presets.geo.label', sub: 'import.sources.boundaries.hint', within: 'geodata' }] },
      { id: 'added', label: 'import.sources.added', items: [] },
      { id: 'other', label: 'import.sources.other', items: [
        { id: 'examples', icon: 'sparkles', label: 'examples.title', sub: 'examples.hint' },
        { id: 'samplemodels', icon: 'box', label: 'samples.title', sub: 'samples.hint' },
        { id: 'guides', icon: 'graduation-cap', label: 'guides.title', sub: 'guides.hint' }] },
    ];
    /** Deep links to sources that moved: Insamling i fält is a part of Mobilen, Databaskälla is Databas. */
    const MOVED = { field: 'mobile', family: 'database' };
    /** A form of Ny datamängd among the tree's rows: the way to it, no source. */
    const NEW = 'new:';
    /**
     * Deep links to what is no source and moved to Hantera (a source holds datasets): the forms that make
     * a new dataset (ui/datasets/new-dataset) and the saved fetches, a list of datasets already in the workspace.
     */
    const TO_HANTERA = ['newmodel', 'newsite', 'newplan', 'newdetailplan', 'newgermanplan', 'newlayer', 'newtable', 'saved'];
    /** The sources whose form adds a source of a family (ui/api/family-dialog), with the form's options and its lead. */
    const FAMILY_FORMS = {
      opencde: { options: { family: 'opencde' }, lead: 'families.opencde.add.hint' },
    };
    /** Under this key the tree keeps which groups are folded, per browser (ui/tree memory). */
    const GROUPS_KEY = 'inhamta.groups';
    /** @param {string} id */
    const itemOf = (id) => { for (const g of GROUPS) { const it = g.items.find((x) => x.id === id); if (it) return it; } return null; };

    function createMode(ctx) {
      const { ui, services, store, shell } = ctx;
      let slots = null;
      let source = 'file';
      const wiz = reset();
      let previewTimer = 0;
      let connectorList = [];
      /** @type {(() => void)|null} */ let unsubBridge = null;
      let unsubConnectors = null;
      /** @type {any} */ let apiUi = null;
      let apiId = null;
      /** What is chosen as Typ on the page Databas (I4): a family of ui/api/family-dialog, or bridge:<kind> for a kind of ui/api/bridge-view. */ let dbType = 'postgrest'; /** Its list. @type {any} */ let dbSelect = null;
      /** @type {any} */ let bridgeUi = null;
      /** @type {any} */ let guidesUi = null;
      /** Geodata (ui/api/geodata-page), kept with its word and hits from one visit to the next. @type {any} */ let geodataUi = null;
      /** The part of it asked for next: {part, given}. @type {{part: string, given?: any}|null} */ let geodataWanted = null;
      /** Rita ett hus of the first page: the model is being made, and why it could not be. */
      let houseBusy = false; let houseError = '';
      /** Mobilen (ui/field/mobile-source), kept while it is the source. @type {any} */ let mobileUi = null;
      /** Exempeldata (ui/import/source-forms) or Exempelmodeller (ui/import/sample-models), as `examplesFor` says. @type {any} */ let examplesUi = null;
      let examplesFor = '';
      /** The form in the workspace that adds a source: {id, el, title}, built once per opening. @type {any} */ let formUi = null;
      /** What a deep link asks of the next form: {id, values, after(connector)}. @type {any} */ let formWanted = null;
      /** The tree of the left column (ui/tree), kept while the mode is active. @type {any} */ let leftTree = null;
      /** The source was opened by another way than its row, which is brought into sight (I3): again when the sources added, which stand above most of the others, have been read. */ let seek = false; let sourcesRead = false; /** Waits for a closed column to be opened. @type {ResizeObserver|null} */ let opening = null;
      /** The importers' modules, set once the group 'import' has loaded (importersReady). @type {any} */
      let csv = null; /** @type {any} */ let qgis = null; /** @type {any} */ let fileSense = null; /** @type {any} */ let leaflet = null;

      /**
       * `hidden`: the entry of a file the tier does not read (platform/tier), shown as the tier's notice in place of an error;
       * `refused`: the files of a raster that its preview passed over, with their words ({file, message}); the import leaves them out.
       */
      function reset() { return { dwg: null, asModel: false, placeOf: null, step: 'file', answers: {}, sorted: null, results: null, file: null, files: [], progress: null, project: null, handle: null, text: '', pasted: null, url: '', fetched: null, kept: false, stale: false, options: { format: '', encoding: '', delimiter: 'auto', header: undefined, sheet: '', path: '', decimal: 'auto', recordTag: '', table: '', layer: '', simplify: 0, breaks: '' }, preview: null, specs: [], name: '', busy: false, result: null, error: '', hidden: '', refused: [] }; }
      /** What went wrong with the file chosen: the tier's notice for a file the tier does not read, else the error. */
      /** A file changed on disk since it was chosen can no longer be read: said in the UI's language, not in the browser's. @param {any} err */
      const errorText = (err) => (err && err.name === 'NotReadableError' ? t('import.err.changed') : (err && err.message) || String(err));
      /** What went wrong, with the way on when it was a refused internet access: the same thing is done once more (`wiz.again`). */
      const said = () => {
        if (!wiz.error) return null;
        const line = h('p', { class: 'dm-error dm-small', text: wiz.error }); const way = wiz.again && wiz.again.error === wiz.error ? consentWay.button(wiz.error, wiz.again.run) : null;
        return way ? h('div', { class: 'dm-stack-sm' }, line, way) : line;
      };
      const problem = () => (wiz.hidden ? tierUi.notice(ctx, wiz.hidden) : said());
      /** A reading on its way of the file before no longer counts. */
      function restart() { previews++; clearTimeout(previewTimer); previewTimer = 0; freeThumbs(); Object.assign(wiz, reset()); render(); }
      /** Back from the options to the choice of a file: the file and what was chosen for it are kept until another is given. */
      function back() { wiz.stale = !!previewTimer || !!wiz.error; clearTimeout(previewTimer); previewTimer = 0; wiz.step = 'file'; wiz.error = ''; wiz.kept = true; render(); }
      /** Something new to read: nothing chosen for the one before goes with it. */
      function fresh() { if (wiz.kept) { freeThumbs(); Object.assign(wiz, reset(), { text: wiz.text, url: wiz.url, busy: wiz.busy }); } }
      /** The way on again to the options of the file kept (back). @param {string} [text] what stands in the box for pasted text */
      function onAgain(text) {
        if (!wiz.kept || !wiz.preview) return null;
        const name = wiz.pasted || !wiz.file ? t('import.kept.text') : wiz.files.length > 1 ? wiz.name : wiz.file.name;
        return h('div', { class: 'dm-card dm-row-wrap', 'data-import-kept': '' }, h('span', { class: 'dm-grow', text: t('import.kept', { name }) }),
          ui.button({ label: t('import.kept.on'), icon: 'chevron-right', title: t('import.kept.tip'), 'data-import-on': '', onClick: () => {
            const box = text === undefined ? null : slots.center.querySelector('dm-input[type="textarea"]');
            if (box && /** @type {any} */ (box).value !== text) { usePasted(/** @type {any} */ (box).value); return; }
            wiz.kept = false; wiz.step = 'options';
            if (wiz.stale) runPreview(); else render();
          } }));
      }
      /** Pictures chosen but not yet read, shown from the files themselves. @type {Map<File, string>} */
      const thumbs = new Map();
      function thumbOf(file) {
        if (!thumbs.has(file)) thumbs.set(file, URL.createObjectURL(file));
        return thumbs.get(file);
      }
      function freeThumbs() { for (const url of thumbs.values()) URL.revokeObjectURL(url); thumbs.clear(); }
      /**
       * The importers load with the groups plan and import (src/boot.js), as services.importer.ready() loads them: Inhämta waits
       * for them before it reads a file, a text, an address or an example. False, with the shell's notice, when they could not load.
       * @returns {Promise<boolean>}
       */
      async function importersReady() {
        if (csv) return true;
        const waiting = !D.groups.loaded('import');
        if (waiting) { wiz.busy = true; render(); }
        try {
          // The preview's map pictures (viz/leaflet) are the group 'maps', which the importers need too.
          await D.ensure(['import', 'maps'], () => { csv = D.require('io/importers/csv'); qgis = D.require('io/importers/qgis'); fileSense = D.require('io/file-sense'); leaflet = D.require('viz/leaflet'); });
          return true;
        } catch (err) { shell.partFailed(err); return false; } finally { if (waiting) { wiz.busy = false; if (!csv) render(); } }
      }

      let unsubStore = null; /** @type {(() => void)|null} */ let unsubSecrets = null;
      /** A source signed in to, or given its key, no longer says that it needs one (K44); the module comes with the first source. */
      const watchSecrets = () => { if (!unsubSecrets && D.has('api/secrets')) unsubSecrets = D.require('api/secrets').subscribe(() => { if (slots) renderLeft(); }); };
      function activate(s) {
        slots = s;
        // The national package may have changed since the mode was last open (data/country).
        countryFilter = loadCountryFilter();
        // An import that is done was seen as done: the next one starts anew.
        if (wiz.step === 'done' && !wiz.busy) { freeThumbs(); Object.assign(wiz, reset()); }
        unsubConnectors = connectors.subscribe(reloadConnectors);
        unsubBridge = bridge.subscribe(() => { reloadConnectors(); });
        watchSecrets();
        // Exempeldata marks what the workspace already has.
        unsubStore = store.subscribe((state, changed) => {
          if (changed.includes('pendingSource') && state.pendingSource && slots) { consumePendingSource(state); return; }
          if (changed.includes('pendingImportSource') && state.pendingImportSource && slots) { consumeRoute(state); return; }
          if (changed.includes('pendingFiles') && state.pendingFiles && slots) { consumeFiles(state); return; }
          if (changed.includes('pendingLink') && state.pendingLink && slots) { void consumeLink(state); return; }
          if (!changed.includes('datasets') || !slots) return;
          if (source === examplesFor && examplesUi) examplesUi.render(slots.center);
        });
        if (store.get().pendingImportSource) consumeRoute(store.get());
        if (store.get().pendingSource) consumePendingSource(store.get());
        reloadConnectors();
        render();
        if (store.get().pendingFiles) consumeFiles(store.get());
        if (store.get().pendingLink) void consumeLink(store.get());
        services.importer.loadAhead();
        document.addEventListener('paste', onPaste);
      }
      /** Geodata is left for another source or mode. */
      const leaveGeodata = () => { if (geodataUi && slots && slots.center.contains(geodataUi.el)) geodataUi.leave(slots.center); };
      function deactivate() {
        document.removeEventListener('paste', onPaste);
        leaveGeodata(); if (linkCard) linkCard.stop();
        slots = null;
        freeThumbs();
        if (unsubConnectors) unsubConnectors();
        if (unsubBridge) { unsubBridge(); unsubBridge = null; }
        if (unsubSecrets) { unsubSecrets(); unsubSecrets = null; }
        if (unsubStore) { unsubStore(); unsubStore = null; }
        if (apiUi) { apiUi.destroy(); apiUi = null; apiId = null; }
        if (bridgeUi) { bridgeUi.destroy(); bridgeUi = null; }
        if (guidesUi) { guidesUi.destroy(); guidesUi = null; }
        // Its word, hits and switch stay for the next visit; only the maps and what is on its way go.
        if (geodataUi) geodataUi.rest();
        if (mobileUi) { mobileUi.destroy(); mobileUi = null; }
        if (examplesUi) { examplesUi.destroy(); examplesUi = null; }
        if (leftTree) { leftTree.destroy(); leftTree = null; }
        leaveForm();
      }
      /** The forms left with something in them, by source: another source or mode does not lose what was typed. @type {Map<string, any>} */
      const leftForms = new Map();
      /** What is typed for a text to import and an address to fetch, until it is used. */
      const typed = { text: '', url: '', open: false };
      /** The form open is put aside; its keys and passwords are emptied, which never wait in a form out of sight. */
      function leaveForm() {
        if (!formUi) return;
        for (const el of formUi.el.querySelectorAll('dm-input[type="password"]')) if (el.value) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
        leftForms.set(formUi.type ? formUi.id + ':' + formUi.type : formUi.id, formUi); formUi = null;
      }
      /** The tab Mobilen opens at next, when a deep link names Insamling i fält. */
      let mobileTab = '';
      /**
       * A source asked for by its id: a deep link (#/inhamta/<id>, through the store), a command in the palette, or a link.
       * @param {string} id @returns {boolean} false when there is no such source, or the tier hides it
       */
      function openSource(id) {
        // A new dataset and the saved fetches are Hantera's pages; their old links and commands open them there.
        if (TO_HANTERA.includes(id)) { store.set({ pendingManage: { page: id, at: Date.now() } }); shell.activate('hantera'); return true; }
        const wanted = MOVED[id] || id;
        if (!itemOf(wanted) || !shownItem(itemOf(wanted))) return false;
        if (id === 'field') mobileTab = 'field';
        const page = pageOf(wanted); askPart(page, wanted);
        if (store.get().mode !== 'inhamta' || !slots) { source = page; seek = true; shell.activate('inhamta'); return true; }
        choose(page);
        return true;
      }
      /** The part of a page that is asked for; '' of it when the page itself is. @param {string} page @param {string} part */
      function askPart(page, part) {
        if (page === 'geodata') geodataWanted = { part: part === page ? '' : part };
        else if (page === 'database' && part === 'bridge') { if (!dbType.startsWith('bridge:')) dbType = 'bridge:' + (bridgeUi ? bridgeUi.state.source.kind : 'access'); } else if (page === 'database' && part !== page) dbType = part;
        else if (page === 'file') { openWanted = part === 'url' || part === 'paste' ? part : ''; if (openWanted !== 'paste' && !typed.text) typed.open = false; }
      }
      /** Why a link to a source cannot open it: there is no such source, or the tier hides it; '' when it can. @param {string} id */
      function sourceGap(id) {
        if (TO_HANTERA.includes(id)) return '';
        const item = itemOf(MOVED[id] || id);
        return !item ? t('import.link.missing', { name: id }) : shownItem(item) ? '' : tier.hiddenText(item.feature);
      }
      function consumeRoute(state) {
        const id = String(state.pendingImportSource || '');
        store.set({ pendingImportSource: null });
        openSource(id);
      }
      /** Files dropped somewhere else in the app (ui/shell dropped). */
      function consumeFiles(state) {
        const files = state.pendingFiles;
        store.set({ pendingFiles: null });
        if (wiz.busy) { ui.toast.show(t('import.drop.busy'), { kind: 'info' }); return; }
        choose('file');
        if (wiz.step !== 'file') restart();
        void chooseFiles(files);
      }
      /** The card for a file that a link to the app names (ui/import/link-card), on the page Öppna until it is fetched or closed. @type {any} */ let linkCard = null;
      const leaveLink = () => { if (linkCard) { linkCard.stop(); linkCard = null; } };
      async function consumeLink(state) {
        const { query } = state.pendingLink; store.set({ pendingLink: null });
        if (wiz.busy) { ui.toast.show(t('import.drop.busy'), { kind: 'info' }); return; }
        if (!(await importersReady())) return;
        leaveLink(); choose('file'); if (wiz.step !== 'file') restart();
        linkCard = D.require('ui/import/link-card').create({ address: D.require('io/link-import').addressIn(query),
          onFile: (url, file, license) => { leaveLink(); if (slots) { choose('file'); void useFetched(url, file, { config: false, license }); } }, onClose: () => { leaveLink(); render(); } });
        render();
      }
      /** The presets the user has added; the other presets wait in the catalogue of open APIs. */
      let addedPresets = new Set();
      /** Databases opened through the bridge, remembered without secrets. */
      let bridgeSources = [];
      async function reloadConnectors() {
        const first = !connectorList.length;
        connectorList = await connectors.list();
        addedPresets = await connectors.added();
        try { bridgeSources = await bridge.remembered(); } catch (_e) { bridgeSources = []; }
        sourcesRead = true;
        if (slots) renderLeft();
        // Chosen before the sources were read: the centre says Laddar … until now.
        if (slots && first && (source === 'catalog' || source.startsWith('api:'))) renderCenter();
      }
      const isAddedConnector = (c) => !c.preset || addedPresets.has(c.id);
      // The sources of a family or a preset the tier hides (platform/tier) are kept and left out of the lists.
      const addedConnectors = () => connectorList.filter((c) => isAddedConnector(c) && tier.showsConnector(c));
      const catalogueConnectors = () => connectorList.filter((c) => c.preset && !addedPresets.has(c.id) && tier.showsConnector(c));

      function render() {
        if (!slots) return;
        // A source the tier now hides (after the tier was lowered) gives way to the files.
        const hiddenApi = source.startsWith('api:') && connectorList.some((c) => c.id === source.slice(4) && !tier.showsConnector(c));
        const item = itemOf(source);
        if (hiddenApi || (item && !shownItem(item))) source = 'file';
        else if (pageOf(source) !== source) { askPart(pageOf(source), source); source = pageOf(source); }
        // A file the tier did not read: once the tier is raised the notice goes, with the refusal it stood for, and the file can be
        // chosen again.
        if (wiz.hidden && tier.shows(wiz.hidden)) { wiz.hidden = ''; wiz.error = ''; }
        if (wiz.project && !tier.shows('import:qgis')) { wiz.project = null; wiz.step = 'file'; wiz.hidden = 'import:qgis'; }
        renderLeft(); renderCenter(); renderRight();
      }

      // ---- left: the groups of sources, a tree in the simple mode (B-81) ----
      /** @param {any} item a post of GROUPS */
      const shownItem = (item) => !item.feature || tier.shows(item.feature);
      /** The source whose page a source is a part of, where the tier shows it; else the source itself. @param {string} id */
      const pageOf = (id) => { const item = itemOf(id); const page = item && item.within ? itemOf(item.within) : null; return page && shownItem(page) ? page.id : id; };
      /** The line under a source's name. @param {any} item */
      const subOf = (item) => t(item.sub);
      function sourceNode(item) {
        const id = item.id;
        return { id, label: t(item.label), sub: subOf(item), icon: item.icon, mainAttrs: { 'data-source': id, 'data-course': id === 'examples' ? 'example' : null, onpointerenter: () => loadAhead(id), onfocus: () => loadAhead(id) } };
      }
      /** An added source, with a button at the end of its row that takes it out of the list. */
      function addedNode(id, icon, label, sub, onRemove) {
        return {
          id, label, sub, icon, rowAttrs: { 'data-added': id }, mainAttrs: { 'data-source': id, onpointerenter: () => loadAhead(id), onfocus: () => loadAhead(id) },
          trailing: ui.button({ label: t('common.delete'), icon: 'x', size: 'sm', 'icon-only': true, variant: 'ghost', title: t('import.sources.remove.hint'), 'data-remove-source': id, onClick: onRemove }),
        };
      }
      function addedNodes() {
        const list = bridgeSources.map((b, i) => addedNode('bridge:' + i, 'database', b.label, t('bridge.added.sub'), () => forgetBridge(b)))
          .concat(addedConnectors().map((c) => addedNode('api:' + c.id, connectorIcon(c), c.name, connectorSub(c), () => removeConnector(c))));
        return list.length ? list : [{ id: 'added:none', label: t('import.sources.added.none'), icon: 'info', mainClass: 'dm-tree-note', mainAttrs: { 'data-added-sources': 'empty' } }];
      }
      /** The tree's nodes: a group per post of GROUPS with the sources the tier shows; a group without any is left out. */
      function leftNodes() {
        const nodes = [];
        for (const g of GROUPS) {
          const children = g.id === 'added' ? addedNodes() : g.items.filter((item) => shownItem(item) && pageOf(item.id) === item.id).map(sourceNode);
          if (children.length) nodes.push({ id: 'group:' + g.id, label: t(g.label), icon: false, mainClass: 'dm-tree-heading', mainAttrs: { 'data-source-group': g.id }, children });
        }
        // After the common sources, where it is seen without scrolling, and no sources (B-103): the way to the forms of Ny datamängd for who looks for them here (P-897). A tap opens the form in Hantera.
        const forms = newDataset.shownItems().map((it) => ({ id: NEW + it.id, label: t(it.label), sub: t(it.sub), icon: it.icon,
          mainAttrs: { 'data-new-form': it.id, onpointerenter: () => newDataset.loadAhead(it.id), onfocus: () => newDataset.loadAhead(it.id) } }));
        if (forms.length) nodes.splice(1, 0, { id: 'group:new', label: t('newdataset.inhantera'), icon: false, mainClass: 'dm-tree-heading', mainAttrs: { 'data-new-forms': '' }, children: forms });
        return nodes;
      }
      function renderLeft() {
        if (!slots) return;
        const nodes = leftNodes();
        if (!leftTree) {
          leftTree = treeMod.create({ label: t('import.sources'), simple: true, memory: GROUPS_KEY, nodes, activeId: source, onActivate: activateNode });
          leftTree.el.classList.add('dm-source-tree');
        } else leftTree.update({ nodes, activeId: source });
        if (leftTree.el.parentNode !== slots.left) replace(slots.left, leftTree.el);
        if (seek && nodes.some((n) => n.children.some((/** @type {any} */ c) => c.id === source))) { seek = !sourcesRead; void showRow(source); }
      }
      /** The row of a source in sight: its group unfolded, and the column rolled as little as it takes; a closed column, as the sheet of a phone, when it is opened. @param {string} id */
      async function showRow(id) {
        await treeMod.memory(GROUPS_KEY).ready; // the groups folded before
        if (!slots || !leftTree || source !== id) return;
        leftTree.reveal(id); const row = leftTree.el.querySelector(`[data-key="${CSS.escape(id)}"]`); let box = leftTree.el.parentElement;
        while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        if (opening) { opening.disconnect(); opening = null; }
        if (!row || !box) return;
        if (!box.clientHeight) { const pane = box; opening = new ResizeObserver(() => { if (pane.clientHeight) void showRow(id); }); opening.observe(pane); return; }
        const r = row.getBoundingClientRect(); const b = box.getBoundingClientRect();
        if (r.top < b.top) box.scrollTop -= b.top - r.top; else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
      }
      /** A tap on a group folds it; one on a source opens it (and closes the column when it is a sheet). */
      function activateNode(node) {
        if (node.id.startsWith('group:')) return false;
        if (node.id === 'added:none') return true;
        if (node.id.startsWith(NEW)) { openSource(node.id.slice(NEW.length)); return true; }
        if (node.id === 'geodata') geodataWanted = { part: '' };
        choose(node.id, true);
        if (slots) slots.left.dispatchEvent(new CustomEvent('dm-choose', { bubbles: true }));
        return true;
      }
      /** @param {string} id @param {boolean} [pressed] on its row in the column */
      function choose(id, pressed = false) {
        seek = !pressed;
        const other = source !== id;
        source = id; if (other || id === 'file') leaveLink();
        // What went wrong with one source says nothing about the next.
        // The same source pressed again starts over: the card of a DWG waits only for the one who comes back from the bridge.
        wiz.error = ''; wiz.hidden = ''; if (!other) wiz.dwg = null;
        // A file being taken in keeps what was chosen for it (its link, its part of a model, its address) until it is in.
        if (!id.startsWith('api:') && !wiz.importing && (wiz.step !== 'file' || (wiz.kept && other))) restart(); else render();
      }

      /** A preset goes back to the catalogue; a source of the user's own is deleted with its keys. */
      async function removeConnector(c) {
        const preset = !!c.preset;
        const ok = await ui.dialog.confirm(t(preset ? 'import.sources.remove.preset.confirm' : 'import.sources.remove.confirm', { name: c.name }), { okLabel: t('common.delete'), danger: !preset });
        if (!ok) return;
        if (preset) await connectors.setAdded(c.id, false);
        else { await connectors.remove(c.id); await D.require('api/secrets').forget(c.id); }
        if (source === 'api:' + c.id) { if (apiUi) { apiUi.destroy(); apiUi = null; apiId = null; } source = preset ? 'catalog' : 'file'; }
        shell.log(t('import.sources.removed', { name: c.name }), 'ok');
        await reloadConnectors(); render();
      }
      /** A remembered bridge database is forgotten; the datasets fetched from it stay. */
      async function forgetBridge(b) {
        if (!(await ui.dialog.confirm(t('bridge.forget.confirm', { name: b.label }), { okLabel: t('common.delete') }))) return;
        await bridge.forget(b.label);
        if (source.startsWith('bridge:')) source = 'bridge';
        shell.log(t('import.sources.removed', { name: b.label }), 'ok');
        await reloadConnectors(); render();
      }
      /** A preset from the catalogue of open APIs becomes an added source and opens. */
      async function addPreset(c) {
        await connectors.setAdded(c.id, true);
        shell.log(t('api.added', { name: c.name }), 'ok');
        await reloadConnectors();
        source = 'api:' + c.id; seek = true; render();
      }

      // ---- the catalogue of open APIs, in the workspace: country chips, a search, and Lägg till per preset ----
      let catalogFilter = '';
      function renderCatalog() {
        const listEl = h('div', { class: 'dm-list dm-catalog', 'data-api-catalog': '' });
        const draw = () => {
          const q = catalogFilter.trim().toLowerCase();
          const list = catalogueConnectors().filter((c) => !countryFilter || !c.country || countryFilter.has(c.country)).filter((c) => !q || [c.name, c.publisher, c.description].join(' ').toLowerCase().includes(q));
          replace(listEl, list.length ? list.map((c) => h('div', { class: 'dm-list-row', 'data-catalog': c.id },
            h('div', { class: 'dm-list-item dm-list-item-static' }, ui.icon(connectorIcon(c), 16), h('span', { class: 'dm-list-main' }, h('span', { text: c.name }), h('span', { class: 'dm-list-sub', text: connectorSub(c) }))),
            ui.button({ title: t('tip.preset.add'), label: t('api.catalog.add'), icon: 'plus', size: 'sm', 'data-catalog-add': c.id, onClick: () => addPreset(c) }))) : h('p', { class: 'dm-help', text: t(connectorList.length ? 'api.catalog.none' : 'common.loading') }));
        };
        const search = /** @type {any} */ (h('dm-input', { type: 'search', placeholder: t('api.catalog.search'), 'aria-label': t('api.catalog.search'), inline: true }));
        search.value = catalogFilter;
        search.addEventListener('input', () => { catalogFilter = search.value; draw(); });
        replace(slots.center,
          h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('globe', 20), t('api.sources'))),
          h('p', { class: 'dm-help', text: t('api.catalog.hint') }),
          h('div', { class: 'dm-row-wrap' }, search, renderCountryChips()),
          listEl);
        draw();
      }
      /** The line under a source's name: where it comes from, or at least its address. */
      function connectorSub(c) {
        const reason = D.require('api/reach').blocked(c);
        const parts = [c.family && c.family.type === 'opencde' && /^https?:\/\/(127(\.\d+){3}|localhost|\[::1\])([:/]|$)/i.test(String(c.baseUrl)) ? t('opencde.local.badge') : '', c.country ? t('country.' + c.country) : '', c.publisher, c.level === 2 && !(D.has('api/secrets') && D.require('api/secrets').ready(c)) ? t(c.family && c.family.type === 'opencde' ? 'api.level2.signin' : 'api.level2') : '', reason ? D.require('api/reach').label(reason) : ''].filter(Boolean);
        if (parts.length) return parts.join(' · ');
        try { return new URL(c.baseUrl).host || c.baseUrl; } catch (_err) { return c.baseUrl || c.name; }
      }
      /** The same mark for the same kind of source, wherever it came from. */
      function connectorIcon(c) {
        const type = c.family && c.family.type;
        if (type === 'geodata' || type === 'geoportal') return 'map';
        if (type === 'neo4j') return 'share-2';
        if (type === 'opencde') return 'building-2';
        return connectors.isDatabase(c) ? 'database' : 'globe';
      }

      // ---- country filter for the API sources (remembered per browser) ----
      const COUNTRY_KEY = 'dataspatium.api.countries';
      /** @type {Set<string>|null} null means every country */
      let countryFilter = loadCountryFilter();
      /**
       * The chips' choice: the one saved in this browser ("all" for every country); without one, the national package's (F592 a):
       * its own code, Norden for a Nordic package, the EU and the international (data/country applies). Alla länder stays a chip.
       * @returns {Set<string>|null}
       */
      function loadCountryFilter() {
        try {
          const raw = localStorage.getItem(COUNTRY_KEY);
          const saved = raw ? JSON.parse(raw) : null;
          if (saved === 'all') return null;
          if (Array.isArray(saved)) return new Set(saved);
        } catch (_e) { /* storage may be unavailable: the package's choice */ }
        const country = D.require('data/country');
        return new Set(country.CODES.filter((code) => country.applies(code)));
      }
      function saveCountryFilter() {
        try { localStorage.setItem(COUNTRY_KEY, JSON.stringify(countryFilter ? Array.from(countryFilter) : 'all')); } catch (_e) { /* storage may be unavailable */ }
      }
      function availableCountries() { return connectors.COUNTRIES.filter((code) => connectorList.some((c) => c.country === code)); }
      function toggleCountry(code) {
        const all = availableCountries();
        if (!countryFilter) countryFilter = new Set(all.filter((c) => c !== code));
        else if (countryFilter.has(code)) countryFilter.delete(code);
        else countryFilter.add(code);
        if (all.every((c) => countryFilter.has(c))) countryFilter = null;
        saveCountryFilter();
        renderCenter();
      }
      function renderCountryChips() {
        const all = availableCountries();
        if (all.length < 2) return null;
        const chip = (label, pressed, onclick) => h('button', { type: 'button', class: 'dm-chip', 'aria-pressed': pressed ? 'true' : 'false', onclick }, label);
        return h('div', { class: 'dm-chips', role: 'group', 'aria-label': t('api.countries'), title: t('api.countries.hint') },
          chip(t('api.countries.all'), !countryFilter, () => { countryFilter = null; saveCountryFilter(); renderCenter(); }),
          all.map((code) => chip(t('country.' + code), !countryFilter || countryFilter.has(code), () => toggleCountry(code))));
      }
      /**
       * The scripts a source's view needs, loaded ahead when the pointer or the focus reaches its item: the views of the sources
       * (the group 'sources', with the families it needs) for an API source, the forms that add one, the bridge and the guides, and
       * the groups dela and field (the panel for devices) for Mobilen (src/boot.js). Loading them asks nothing and sends nothing to a
       * source.
       * @param {string} id
       */
      function loadAhead(id) {
        const sources = id.startsWith('api:') || id.startsWith('bridge') || id === 'guides' || id === 'geodata' || id === 'database' || !!FAMILY_FORMS[id];
        const wanted = sources ? D.ensure(['sources']) : id === 'mobile' ? D.ensure(['dela', 'field']) : null;
        if (wanted) wanted.catch((err) => D.log('inhamta', 'load ahead', id, err));
      }

      // ---- centre ----
      function renderCenter() {
        if (source !== 'geodata') leaveGeodata();
        // What a source keeps while it is shown goes when another one is chosen.
        if (source !== 'mobile' && mobileUi) { mobileUi.destroy(); mobileUi = null; }
        if (source !== examplesFor && examplesUi) { examplesUi.destroy(); examplesUi = null; }
        if (formUi && (formUi.id !== source || (source === 'database' && formUi.type !== dbType))) leaveForm();
        if (source === 'catalog') { renderCatalog(); return; }
        if (source === 'database' || source.startsWith('bridge:')) { renderDatabase(bridgeSources[Number(source.slice(7))]); return; }
        if (source.startsWith('api:')) { renderApi(); return; }
        if (source === 'mobile') { renderMobile(); return; }
        if (source === 'guides') { renderGuides(); return; }
        if (source === 'geodata') { renderGeodata(); return; }
        if (source === 'examples' || source === 'samplemodels') { renderExamples(); return; }
        if (source === 'boundaries' || source === 'apifile' || FAMILY_FORMS[source]) { renderForm(); return; }
        const stepper = /** @type {any} */ (h('dm-stepper'));
        stepper.steps = STEPS; stepper.active = wiz.step === 'sort' ? 'options' : wiz.step;
        const body = wiz.project ? stepProject() : wiz.step === 'file' ? stepFile() : wiz.step === 'sort' ? stepSort() : wiz.step === 'options' ? stepOptions() : wiz.step === 'columns' ? stepColumns() : stepDone();
        replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('download', 20), t('import.title')), stepper), body);
        if (openWanted && wiz.step === 'file' && !linkCard) {
          const field = /** @type {any} */ (slots.center.querySelector(`[data-open-part="${openWanted}"]`));
          if (field) { field.focus(); field.scrollIntoView({ block: 'nearest' }); }
        }
        // A start draws the page more than once: the field asked for is kept until this turn is over.
        if (openWanted) setTimeout(() => { openWanted = ''; }, 0);
      }

      function renderApi() {
        const id = source.slice(4);
        const connector = connectorList.find((c) => c.id === id);
        if (!connector) { replace(slots.center, h('p', { class: 'dm-help', text: t('common.loading') })); return; }
        if (!sourcesReady()) return;
        if (!apiUi || apiId !== id) {
          if (apiUi) apiUi.destroy();
          apiId = id;
          watchSecrets(); apiUi = D.require('ui/api/api-view').create(ctx, connector, {
            onDataset: () => {},
            onRemoved: () => { apiUi = null; apiId = null; source = 'file'; reloadConnectors().then(render); },
            // A geodata source added from a catalogue search opens in place of the search.
            onConnector: (c) => openConnector(c),
            geoportal: geoportalActions,
          });
          apiUi.start();
          replace(slots.center, apiUi.el);
          // The first time, the group of the sources comes after the inspector was drawn.
          renderRight();
          return;
        }
        replace(slots.center, apiUi.el);
      }

      /**
       * The views of the sources are a group of scripts (src/boot.js, 'sources'): true when it is loaded; otherwise the
       * workspace says that it is loading, and the centre is drawn again once it has, unless another source was chosen.
       */
      function sourcesReady() { return groupReady('sources', () => D.ensure(['sources'])); }
      /** Like sourcesReady, for the group `name` that `load` loads. @param {string} name @param {() => Promise<any>} load */
      function groupReady(name, load) {
        if (D.groups.loaded(name)) return true;
        const wanted = source;
        replace(slots.center, h('p', { class: 'dm-help', text: t('common.loading') }));
        load().then(() => { if (slots && source === wanted) renderCenter(); }, (err) => {
          // Not Laddar … for ever: the centre says why (a new version: reload the page).
          if (slots && source === wanted) replace(slots.center, h('p', { class: 'dm-help', 'data-inhamta-failed': '', text: String((err && err.message) || err) }));
          shell.partFailed(err);
        });
        return false;
      }
      /**
       * A server handed over by a deep link (#/inhamta/opencde?server=…&project=…&document=…&version=…) or by a model's IFC graph: a
       * server the workspace already has as a source opens directly, a new one opens the source's form with the address filled in; one
       * on this computer is known by its port, and a new one opens on its card with Anslut (P-2814). Nothing is called before a press.
       * A named project and document wait in the store for the source's view (ui/api/opencde-view), which chooses and fetches them.
       */
      async function consumePendingSource(state) {
        const p = state.pendingSource;
        store.set({ pendingSource: null });
        if (!p || !p.baseUrl) return;
        const family = p.family || 'opencde';
        const same = (u) => String(u || '').trim().replace(/\/+$/, '').toLowerCase();
        const list = await connectors.list();
        let known = list.find((c) => c.family && c.family.type === family && same(c.baseUrl) === same(p.baseUrl));
        if (family === 'opencde') {
          await D.ensure(['sources']);
          const local = D.require('api/families/opencde-local');
          if (local.fits(p.baseUrl)) known = local.sourceOn(list, local.portIn(p.baseUrl)) || known;
        }
        const then = (connector) => {
          if (p.projectId || p.documentId) store.set({ pendingCde: { connectorId: connector.id, projectId: p.projectId || null, documentId: p.documentId || null, versionIndex: p.versionIndex == null ? null : p.versionIndex, at: Date.now() } });
        };
        if (known) { then(known); await openConnector(known); return; }
        const id = FAMILY_FORMS[family] ? family : 'database';
        if (id === 'database') { await D.ensure(['sources']); const types = D.require('ui/api/family-dialog').databases(); dbType = types.some((/** @type {any} */ f) => f.id === family) ? family : types[0].id; }
        formWanted = { id, values: { baseUrl: p.baseUrl }, after: then };
        formUi = null;
        if (slots) choose(id); else { source = id; seek = true; }
      }
      /** Show a connector that was just created or added. */
      async function openConnector(connector) {
        await reloadConnectors();
        source = 'api:' + connector.id; seek = true;
        render();
        // The button that added it went with its form: the keys go on from the source's page.
        if (slots && (!document.activeElement || document.activeElement === document.body)) slots.center.focus({ preventScroll: true });
      }

      // ---- the forms that add a source, in the workspace with their help (F126 a) ----
      /**
       * The form of the source chosen, built once per opening: OpenCDE and a database without the bridge
       * (ui/api/family-dialog in the group 'sources'), API från fil and, where the tier hides the page Geodata, Gränser för kartor
       * (ui/import/source-forms). The same forms open as dialogs from other places. A form that adds a source opens the source
       * when it is saved.
       */
      function renderForm() {
        const id = source;
        const family = FAMILY_FORMS[id];
        if (family && !sourcesReady()) return;
        const el = h('div', { class: 'dm-source-form', 'data-source-form': id }, formOf(id, family ? family.options : null));
        const item = itemOf(id);
        const lead = family ? family.lead : id === 'apifile' ? 'apifile.lead' : 'boundaries.lead';
        replace(slots.center,
          h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon(item.icon, 20), t(item.label))),
          h('p', { class: 'dm-help', 'data-source-lead': id, text: t(lead) }), el);
      }
      /** The form itself: the one being filled in, the one left with something in it, or a new one. @param {string} id @param {any} options for ui/api/family-dialog, null for the other forms @param {string} [type] the kind of database @returns {HTMLElement} */
      function formOf(id, options, type = '') {
        const kept = type ? id + ':' + type : id;
        const wanted = !formUi && formWanted && formWanted.id === id ? formWanted : null;
        if (!formUi && !wanted && leftForms.has(kept)) formUi = leftForms.get(kept);
        leftForms.delete(kept);
        if (!formUi) {
          formWanted = null;
          const opened = async (/** @type {any} */ connector) => {
            if (!connector) return;
            try {
              if (wanted && wanted.after) wanted.after(connector);
              if (formUi === mine) formUi = null;
              if (leftForms.get(kept) === mine) leftForms.delete(kept);
              await openConnector(connector);
            } catch (err) { D.require('ui/overlays').failed(shell, err); }
          };
          const f = options
            ? D.require('ui/api/family-dialog').form(ctx, Object.assign({ opened }, options, wanted ? { values: wanted.values } : {}))
            : id === 'apifile' ? sourceForms.apiFileForm.form(ctx) : sourceForms.boundariesForm.form(ctx);
          const mine = { id, type, el: f.el, title: f.title };
          formUi = mine;
          if (!options && id !== 'boundaries') f.done.then(opened);
        }
        return formUi.el;
      }
      function renderExamples() {
        if (!examplesUi) { examplesFor = source; examplesUi = source === 'samplemodels' ? sampleModels.view(ctx) : sourceForms.examplesView(ctx); }
        examplesUi.render(slots.center);
      }
      function renderMobile() {
        // Mobilen and the field's forms are the group 'field' (src/boot.js).
        if (!groupReady('field', () => D.ensure(['field']))) return;
        if (!mobileUi) mobileUi = D.require('ui/field/mobile-source').create(ctx);
        if (mobileTab) { mobileUi.setTab(mobileTab); mobileTab = ''; }
        mobileUi.render({ center: slots.center, right: slots.right });
      }
      // ---- Geodata: the ready-made services, Geodataportalen, an address of one's own and the boundaries (ui/api/geodata-page) ----
      /**
       * What a post of Geodataportalen does in Inhämta: a service opens the form of a source of one's own with its family and address
       * filled in, and asks consent for its host as it came from content (F103 a); a fetched file goes to the import wizard as a file
       * from an address, and the bridge's own view opens when a service shuts the browser out.
       */
      const geoportalActions = {
        add: (family, url, rec) => { geodataWanted = { part: 'owngeodata', given: { values: { baseUrl: url, name: String((rec && rec.titel) || '').trim().slice(0, 120) }, family, perHost: true } }; choose('geodata'); },
        open: (file, url) => { source = 'file'; restart(); useFetched(url, file, { config: false }); },
        bridge: () => choose('bridge'),
        // A layer fetched straight from a catalogue post: chosen in the list, opened where the person goes next.
        fetched: (meta) => { store.set({ selectedId: meta.id }); },
      };
      function renderGeodata() {
        if (!sourcesReady()) return;
        if (!geodataUi) geodataUi = D.require('ui/api/geodata-page').create(ctx, { opened: openConnector, actions: geoportalActions, onPart: () => { if (slots && source === 'geodata') renderRight(); } });
        if (!slots.center.contains(geodataUi.el)) {
          replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('map', 20), t('geodata.add.short'))), h('div', { 'data-source-form': 'geodata' }, geodataUi.el));
        }
        const next = geodataWanted; geodataWanted = null;
        if (next) geodataUi.show(next.part, next.given);
        geodataUi.back(slots.center, !!(next && next.part));
      }
      function renderGuides() {
        // The guides fetch through the families and are part of the group 'sources' (src/boot.js).
        if (!sourcesReady()) return;
        if (!guidesUi) guidesUi = D.require('ui/guides/guides-view').create(ctx);
        guidesUi.render(slots.center);
      }
      const viaBridge = () => source.startsWith('bridge:') || (source === 'database' && dbType.startsWith('bridge:'));
      /**
       * Databas (I4): one list of every kind of database, and under it the form of the kind chosen; those that go through the bridge
       * have its view, which says so. @param {any} [remembered] a database opened through the bridge before (Tillagda källor)
       */
      function renderDatabase(remembered) {
        if (!sourcesReady()) return;
        if (remembered) dbType = 'bridge:' + remembered.source.kind; else if (source !== 'database') askPart('database', 'bridge');
        dbSelect = h('dm-select', { label: t('import.database.type'), 'data-database-type': '' });
        dbSelect.addEventListener('change', () => { dbType = dbSelect.value; source = 'database'; render(); dbSelect.focus({ preventScroll: true }); });
        const list = h('div', { class: 'dm-form-grid' }, dbSelect);
        const form = viaBridge() ? bridgeEl(remembered) : h('div', { class: 'dm-source-form', 'data-source-form': dbType === 'neo4j' ? dbType : 'database' }, formOf('database', dbType === 'neo4j' ? { family: dbType } : { group: 'databases', family: dbType, fixed: true }, dbType));
        replace(slots.center, h('div', { class: 'dm-page-head' }, h('h1', null, ui.icon('database', 20), t('families.add.short'))), list, form);
        drawTypes();
      }
      /** The list of kinds: those the browser reaches itself, then those through the bridge, which tells its own once it has answered. */
      function drawTypes() {
        if (!dbSelect) return;
        const kinds = bridgeUi ? bridgeUi.kinds() : Object.keys(D.require('ui/api/bridge-view').FIELDS);
        dbSelect.options = D.require('ui/api/family-dialog').databases().map((/** @type {any} */ f) => ({ value: f.id, label: f.name, group: t('import.database.direct') }))
          .concat(kinds.map((/** @type {string} */ k) => ({ value: 'bridge:' + k, label: t('bridge.kind.' + k), group: t('import.database.bridge') })));
        dbSelect.value = dbType;
      }
      /** The bridge's view at the kind chosen, or at a remembered database. @param {any} [remembered] @returns {HTMLElement} */
      function bridgeEl(remembered) {
        if (!bridgeUi) { bridgeUi = D.require('ui/api/bridge-view').create(ctx, Object.assign({ onConnected: () => { if (slots && viaBridge()) renderRight(); },
          onKinds: () => { if (!slots || !bridgeUi) return; if (viaBridge()) dbType = 'bridge:' + bridgeUi.state.source.kind; drawTypes(); } }, remembered ? { source: remembered.source } : {})); if (!remembered) bridgeUi.choose(dbType.slice(7)); bridgeUi.start(); }
        else if (remembered) bridgeUi.select(remembered.source).catch((err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' })); else bridgeUi.choose(dbType.slice(7));
        return bridgeUi.el;
      }
      /** Fetch a web address: configurations are added directly, data files continue in the wizard. */
      async function fetchUrl(url) {
        wiz.url = url;
        if (!(await importersReady())) return;
        wiz.busy = true; wiz.error = ''; render();
        let file = null;
        try { file = await D.require('io/url-import').fetchFile(url); } catch (err) {
          wiz.error = errorText(err); wiz.again = { error: wiz.error, run: () => fetchUrl(url) };
          shell.log(t('import.error', { message: wiz.error }), 'error');
          wiz.busy = false; render();
          return;
        }
        await useFetched(url, file);
      }
      /**
       * A file fetched from an address (here, or by a post of Geodataportalen): a configuration is added, data goes on in the wizard.
       * A file a catalogue post chose is only data (`config: false`): what content links to never adds a source by itself.
       */
      async function useFetched(url, file, options = {}) {
        wiz.url = url; typed.url = '';
        if (!(await importersReady())) return;
        wiz.busy = true; wiz.error = ''; render();
        try {
          const urlImport = D.require('io/url-import');
          if (options.config !== false && (/\.(json|ipynb)$/i.test(file.name) || /json/.test(file.type))) {
            const text = await file.text();
            if (urlImport.configFormat(text) || /\.ipynb$/i.test(file.name)) { await addConfig(text, file.name); wiz.busy = false; render(); return; }
          }
          fresh();
          wiz.file = file; wiz.fetched = { url, file, license: options.license || null }; wiz.files = []; wiz.text = ''; wiz.pasted = null; wiz.options.format = ''; wiz.options.sheet = ''; wiz.options.recordTag = ''; wiz.options.table = ''; wiz.options.header = undefined;
          wiz.busy = false;
          await runPreview();
          return;
        } catch (err) {
          wiz.error = errorText(err);
          shell.log(t('import.error', { message: wiz.error }), 'error');
        }
        wiz.busy = false; render();
      }

      /** What one of the app's own files became, as a line, what it left out, and the way to it. @param {any} res (io/url-import importConfig) @param {string} name the file's */
      function ownDone(res, name) {
        const text = t('import.url.config.done', { kind: t('import.url.kind.' + res.kind), name: res.record && res.record.name ? res.record.name : name });
        const to = { notebook: ['analysera', 'openNotebookId'], chart: ['visualisera', 'openChartId'], dashboard: ['visualisera', 'openDashboardId'], document: ['exportera'] }[res.kind];
        const open = res.kind === 'flow' ? () => shell.openFlows('flows') : to ? () => { if (to[1]) store.set({ [to[1]]: res.record.id }); shell.activate(to[0]); } : null;
        // What a Jupyter notebook had that did not come along (analysis/ipynb).
        const left = (res.record && res.record.left) || '';
        shell.log(text, 'ok'); if (left) shell.log(left, 'warn');
        return { text, left, open };
      }
      /** One of the app's own files (a notebook, a chart, a dashboard, a template, a flow, an API source) added, with the way to it. */
      async function addConfig(text, name) {
        const res = await D.require('io/url-import').importConfig(text, name);
        const done = ownDone(res, name);
        ui.toast.show(done.left ? done.text + ' ' + done.left : done.text, { kind: 'ok', timeout: done.left ? 20000 : 8000, action: done.open ? { label: t('viz.gallery.open'), onClick: done.open } : undefined });
        if (res.kind === 'api') await reloadConnectors();
      }

      /**
       * What an empty workspace shows first (P-2396): what the app is good for, and four ways to begin. Rita ett hus is the first
       * page of Rita (ui/bearbeta/draw-start) begun from here; the example data are pointed at by the course (F128 a).
       * @param {HTMLElement} dz the drop zone, whose picker Öppna en fil opens
       */
      function emptyPage(dz) {
        const course = ctx.shell.course;
        const canDraw = newDataset.shownItems().some((/** @type {any} */ x) => x.id === 'newmodel');
        const tile = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {() => void} */ onclick, /** @type {any} */ attrs) => h('button', Object.assign({ type: 'button', class: 'dm-op-tile', 'data-first-way': id, onclick }, attrs),
          ui.icon(icon, 24), h('strong', { text: t('first.' + id) }), h('span', { class: 'dm-help', text: t(id === 'house' && houseBusy ? 'rita.start.making' : `first.${id}.what`) }));
        return h('section', { class: 'dm-first', 'data-first': '', 'aria-label': t('first.title') },
          h('p', { class: 'dm-first-lead', text: t('first.lead') }),
          h('div', { class: 'dm-draw-start-ways' },
            tile('file', 'folder-open', () => dz.click(), null),
            canDraw ? tile('house', 'house-size', () => { void drawHouse(); }, { disabled: houseBusy ? '' : null, 'aria-busy': houseBusy ? 'true' : null }) : null,
            tile('example', 'sparkles', () => choose('examples'), { 'data-course': 'example' }),
            course ? tile('course', 'graduation-cap', () => course.open(), null) : null),
          houseError ? h('p', { class: 'dm-error', role: 'alert', text: houseError }) : null);
      }
      /** A new model with Hus ur mått in hand, as in Rita. */
      async function drawHouse() {
        if (houseBusy) return;
        houseBusy = true; houseError = ''; render();
        try {
          await D.ensure(['bearbeta']);
          const start = D.require('ui/bearbeta/draw-start').create(ctx, { alive: () => !!slots, onMade: () => {}, redraw: () => {} });
          await start.begin('house');
          houseError = start.error();
        } catch (err) { houseError = t('rita.start.error', { message: (err && /** @type {any} */ (err).message) || String(err) }); ctx.shell.log(houseError, 'error'); }
        houseBusy = false;
        if (slots && source === 'file') render();
      }

      function stepFile() {
        if (linkCard) return linkCard.el;
        // A DWG waits for the user's own converter through the bridge (P-493).
        if (wiz.dwg) { wiz.dwg.refresh(); return wiz.dwg.el; }
        const dz = h('dm-dropzone', { text: t('import.drop'), hint: t('import.drop.hint'), accept: ACCEPT + ',.dwg,.ipynb', multiple: true });
        dz.addEventListener('dm-files', (e) => chooseFiles(/** @type {any} */ (e).detail.files));
        const first = store.get().datasets.length ? null : emptyPage(dz);
        const address = /** @type {any} */ (h('dm-input', { class: 'dm-grow', type: 'url', label: t('import.url.label'), placeholder: 'https://', value: typed.url || wiz.url || '', 'data-open-part': 'url' }));
        address.addEventListener('input', () => { typed.url = address.value; });
        address.addEventListener('keydown', (e) => { if (/** @type {any} */ (e).key === 'Enter') fetchUrl(address.value.trim()); });
        // A finger has no Ctrl+V: there the clipboard has a button.
        const byHand = matchMedia('(any-pointer: coarse)').matches ? ui.button({ label: t('import.sources.paste'), icon: 'clipboard-paste', title: t('import.sources.paste.hint'), 'data-paste-here': '', onClick: pasteByButton }) : null;
        return h('div', { class: 'dm-stack' }, first, onAgain(wiz.pasted ? wiz.text : undefined), dz,
          h('div', { class: 'dm-row-end dm-open-link' }, address, ui.button({ title: t('tip.url.fetch'), label: t('import.url.fetch'), icon: 'download', loading: wiz.busy, onClick: () => fetchUrl(address.value.trim()) })),
          problem(),
          h('div', { class: 'dm-row-wrap' }, byHand,
            ui.button({ label: t('import.folder'), icon: 'folder', title: t('import.folder.hint'), onClick: async () => chooseFiles(await services.files.pick({ directory: true })) }),
            linked.supported() ? ui.button({ title: t('linked.pick.hint'), label: t('linked.pick'), icon: 'link', onClick: pickLinked }) : null),
          h('details', { class: 'dm-more' }, h('summary', { text: t('import.formats.which') }), formatList(formats.grouped((f) => listed(f.id)), 'data-import-formats')),
          typedText());
      }
      /** The part of Öppna asked for next, by a link, a command or the clipboard: the field to stand in. @type {''|'url'|'paste'} */
      let openWanted = '';
      /** Fler alternativ of Öppna: a text written or corrected by hand, a picture of a table, and what an address needs. */
      function typedText() {
        const ta = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '12', label: t('import.paste.label'), mono: true, 'data-open-part': 'paste' }));
        ta.value = typed.text || wiz.text;
        ta.addEventListener('input', () => { typed.text = ta.value; });
        // A picture of a table becomes text in the box first, so that it can be corrected before the import reads it.
        const fromPicture = async (file) => {
          // The reading of pictures is the group 'ocr' (src/boot.js).
          await D.ensure(['ocr']);
          const res = await D.require('ui/kinds/ocr-dialog').open(ctx, { title: t('import.paste.picture'), lead: t('ocr.lead.table'), pick: !file, file, progress: () => t('ocr.running'), run: (o, f) => D.require('data/ocr').readTable(f, { language: o.language }) });
          if (!res) return;
          ta.value = res.text; typed.text = res.text;
          ui.toast.show(t('ocr.table.done', { confidence: i18n.formatNumber(res.confidence) }), { kind: 'ok', timeout: 8000 });
        };
        ta.addEventListener('paste', (e) => {
          const item = Array.from(/** @type {any} */ (e).clipboardData ? /** @type {any} */ (e).clipboardData.items : []).find((/** @type {any} */ x) => x.type.startsWith('image/'));
          if (!item) return;
          e.preventDefault();
          fromPicture(/** @type {any} */ (item).getAsFile());
        });
        const more = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-import-more': '', open: typed.open || openWanted === 'paste' || wiz.pasted ? '' : null }, h('summary', { text: t('common.more') }),
          h('div', { class: 'dm-stack' }, ta,
            h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('import.paste.picture'), icon: 'scan-line', title: t('import.paste.picture.hint'), onClick: () => fromPicture(null) }), ui.button({ title: t('tip.paste.use'), label: t('import.paste.use'), icon: 'check', loading: wiz.busy, onClick: () => usePasted(ta.value) })),
            // The formats a text is recognised as, from the table that io/sniff recognises them by (io/formats pasted).
            h('details', { class: 'dm-more' }, h('summary', { text: t('import.paste.which') }), h('p', { class: 'dm-help', text: t('import.paste.formats') }), formatList(formats.grouped((f) => !!f.text && listed(f.id)), 'data-paste-formats'),
              h('p', { class: 'dm-help dm-small', text: t('import.paste.formats.other') })),
            h('p', { class: 'dm-help dm-small', text: t('import.url.help') }))));
        more.addEventListener('toggle', () => { typed.open = more.open; });
        return more;
      }
      /** Ctrl+V anywhere on Öppna but in a field: what is on the clipboard is taken in as if it were dropped there. @param {ClipboardEvent} e */
      function onPaste(e) {
        if (e.defaultPrevented || !slots || !slots.center.isConnected || source !== 'file' || wiz.step !== 'file' || wiz.project || wiz.dwg || linkCard || document.querySelector('dialog[open]')) return;
        const at = /** @type {any} */ (e.target); if (at && at.closest && at.closest('input, textarea, select, [contenteditable], .CodeMirror')) return;
        const data = e.clipboardData; if (!data) return;
        const text = data.getData('text/plain'); const files = Array.from(data.files || []);
        if (!text.trim() && !files.length) return;
        e.preventDefault(); takePasted(text, files);
      }
      /**
       * A spreadsheet puts a picture of its cells beside their text, and some systems the name of a copied file beside the file: the
       * text counts in the first case, the file in the second. An address waits in its field for Hämta.
       * @param {string} text @param {File[]} files
       */
      function takePasted(text, files) {
        if (wiz.busy) { ui.toast.show(t('import.drop.busy'), { kind: 'info' }); return; }
        const clean = text.trim();
        if (files.length && (!clean || files.some((f) => f.name === clean || !f.type.startsWith('image/')))) { void chooseFiles(files); return; }
        if (/^https?:\/\/\S+$/i.test(clean)) { typed.url = clean; wiz.error = ''; openWanted = 'url'; render(); return; }
        void usePasted(text);
      }
      /** The button for the clipboard; a browser that does not hand it out gets the box to paste in. */
      async function pasteByButton() {
        let text = '';
        try { text = await navigator.clipboard.readText(); } catch (err) { D.log('inhamta', 'clipboard', err); }
        if (!slots || source !== 'file' || wiz.step !== 'file') return;
        if (text.trim()) takePasted(text, []); else { openWanted = 'paste'; render(); }
      }

      /**
       * A pasted text, recognised as a file without a name would be (io/import recognise and io/sniff, F83 a): a table goes on as a
       * pasted table with its delimiter to choose; anything else goes on as a file of the format it is (JSON, XML, IFC, Markdown
       * and the others of io/formats pasted), and a text that is none of them as a text document.
       * @param {string} text
       */
      async function usePasted(text) {
        if (wiz.busy) return;
        if (!text.trim()) { wiz.error = t('import.paste.empty'); render(); return; }
        wiz.text = text; typed.text = ''; typed.open = false;
        if (!(await importersReady())) return;
        fresh();
        const file = await services.importer.recognise(new File([text], t('import.paste.file')));
        const found = services.importer.recognisedAs(file) || { ext: 'txt', format: t('import.recognised.text.format'), document: true };
        if (found.ext === 'csv' || found.ext === 'tsv') {
          wiz.file = null; wiz.files = []; wiz.handle = null; wiz.pasted = found; wiz.name = ''; wiz.options.format = ''; wiz.options.header = undefined;
          await runPreview();
          return;
        }
        await chooseFiles([file], found);
      }

      /**
       * Files from the drop zone. Several documents, or several pictures, become one collection with fixed
       * columns; any other choice of several files takes the first one through the wizard as before. `pasted`: what a pasted text
       * was recognised as, when the file is one (usePasted).
       * @param {File[]} list @param {any} [pasted]
       */
      async function chooseFiles(list, pasted) {
        if (!list || !list.length || !(await importersReady())) return;
        // A DWG keeps its name, for its own card below.
        const dwg = D.require('ui/import/dwg-convert');
        // One of the app's own files, or a Jupyter notebook, is added to what it is, not read as a table.
        if (list.length === 1) {
          const own = await D.require('io/url-import').configText(list[0]);
          if (own) {
            wiz.error = ''; wiz.hidden = '';
            try { await addConfig(own, list[0].name); } catch (err) { wiz.error = String((err && err.message) || err); shell.log(t('import.error', { message: wiz.error }), 'error'); }
            render();
            return;
          }
        }
        // A file whose name has no extension the app knows is recognised by its contents first (io/import recognise, F83 a), after
        // a shapefile's parts have gone with its .shp (io/importers/shapefile bundle: a .prj is no text document); the files of an
        // archive package keep their paths, which its checksums name (io/import sortFiles reads the rest).
        if (!D.require('io/importers/plan-archive').isPackage(list)) list = await Promise.all(D.require('io/ascii-grid').bundle(D.require('io/importers/mif').bundle(D.require('io/importers/shapefile').bundle(Array.from(list)))).map((f) => (dwg.isDwg(f) ? f : services.importer.recognise(f))));
        // A form or rows from the field are not a table to read: they go where bundles go.
        if (list.length === 1 && /\.(insamling|formular)\.zip$/i.test(list[0].name)) { await D.require('ui/share/bundle').receiveFile(ctx, list[0]); return; }
        // A QGIS project (with or without its data files) becomes a map view, not a dataset; the map view belongs to BIM och GIS.
        wiz.hidden = ''; wiz.dwg = null;
        if (Array.from(list).some(dwg.isDwg)) {
          source = 'file'; restart();
          wiz.dwg = dwg.card({ files: Array.from(list), onBack: restart, onBridge: () => choose('bridge'), onDone: (files, notes) => {
            for (const note of notes) { shell.log(note, 'warn'); ui.toast.show(note, { kind: 'warn' }); }
            chooseFiles(files);
          } });
          render();
          return;
        }
        const projectFile = list.find((f) => qgis.detect(f));
        if (projectFile && !tier.shows('import:qgis')) { wiz.error = ''; wiz.hidden = 'import:qgis'; render(); return; }
        if (projectFile) { await openProject(projectFile, list.filter((f) => f !== projectFile)); return; }
        // A ZIP with a digital översiktsplan (GeoPackages with Word files, manifest.xml or metadata.xml) is sorted like a folder.
        const deliveryImp = D.require('io/importers/plan-delivery');
        if (list.length === 1 && /\.zip$/i.test(list[0].name) && await deliveryImp.sniff(list[0])) { await sortChosen(await deliveryImp.filesOfZip(list[0])); return; }
        // A Dataspatium bundle or backup goes where bundles go (Dela's Ta emot); any other ZIP of files is sorted as a folder.
        const zipped = list.length === 1 ? await services.importer.zipKind(list[0]) : null;
        if (zipped === 'bundle') { await D.require('ui/share/bundle').receiveFile(ctx, list[0]); return; }
        if (zipped === 'unknown') { await sortChosen(list); return; }
        const collection = services.importer.collectionFor(list);
        if (list.length > 1 && !collection) { await sortChosen(list); return; }
        fresh();
        wiz.answers = {}; wiz.sorted = null; wiz.results = null; wiz.pasted = pasted || null;
        wiz.files = collection && list.length > 1 ? list : [];
        wiz.file = list[0]; wiz.handle = null; wiz.text = pasted ? wiz.text : ''; wiz.name = '';
        wiz.options.format = wiz.files.length ? collection.id : asGraph(wiz.file) ? 'ifcx' : ''; wiz.options.sheet = ''; wiz.options.recordTag = ''; wiz.options.table = ''; wiz.options.header = undefined; wiz.options.plan = undefined; wiz.options.layers = undefined; wiz.options.model = undefined; wiz.options.lod = ''; wiz.nameFromPlan = false;
        if (wiz.files.length) wiz.name = services.importer.folderOf(list) || t('import.collection.' + collection.id, { n: list.length });
        await runPreview();
      }
      /** A mixed choice: one kind of files goes on as usual; anything else is shown sorted before it is read. */
      async function sortChosen(list) {
        wiz.busy = true; wiz.error = ''; render();
        const sorted = await services.importer.sortFiles(list);
        wiz.busy = false;
        const only = sorted.groups.length === 1 && !sorted.skipped.length && !sorted.delivery ? sorted.groups[0] : null;
        if (only) { await chooseFiles(only.files); return; }
        if (!sorted.groups.length && !sorted.delivery) { wiz.error = t('import.sort.none'); render(); return; }
        fresh();
        sorted.groups.forEach((g) => { g.include = true; });
        // A digital översiktsplan in several files: one plan by default when a GeoPackage follows the ÖP model.
        if (sorted.delivery) sorted.delivery.include = !!sorted.delivery.op;
        wiz.sorted = sorted; wiz.results = null; wiz.step = 'sort';
        render();
      }
      const KIND_OF_IMPORTER = { images: 'images', documents: 'document', raster: 'raster', detaljplan: 'plan', planarchive: 'plan', xplanarchive: 'plan', opdelivery: 'plan', graph: 'graph', ifcx: 'ifcx', model: 'model', las: 'model', mesh: 'model', cloud: 'model', permitpackage: 'model', ids: 'ids' };
      /** The importers of map layers, whose tables have places. */
      const PLACES = new Set(['geo', 'gml', 'fgb', 'osm', 'shapefile', 'mif', 'landxml', 'citygml', 'cityjson']);
      /** The groups a sorted choice imports: the delivery as one plan when it is chosen, else the groups that are on. */
      function sortedChoice() {
        const d = wiz.sorted.delivery;
        return d && d.include ? [d] : wiz.sorted.groups.filter((g) => g.include);
      }
      function stepSort() {
        const { groups, skipped } = wiz.sorted;
        const row = (g) => {
          const sw = /** @type {any} */ (h('dm-switch', { 'aria-label': t('import.sort.include') }));
          sw.checked = g.include;
          sw.addEventListener('change', () => { g.include = sw.checked; render(); });
          const title = g.collection ? g.name : g.files[0].name;
          const places = g.importer === 'json' && /\.geojson$/i.test(g.files[0].name);
          // A text file can be a table or a text to read (an older plan's provisions, G621): the person says which.
          const as = g.files.length === 1 && /\.txt$/i.test(g.files[0].name) && ['csv', 'documents'].includes(g.importer) ? /** @type {any} */ (h('dm-select', { label: t('import.sort.as'), 'data-import-sort-as': g.files[0].name })) : null;
          if (as) { as.options = [{ value: 'csv', label: t('import.sort.as.table') }, { value: 'documents', label: t('import.format.documents.short') }]; as.value = g.importer; as.addEventListener('change', () => { g.importer = as.value; g.collection = as.value === 'documents'; g.name = g.files[0].name.replace(/\.txt$/i, ''); render(); }); }
          const icon = places || PLACES.has(g.importer) || (g.importer === 'json' && /\.(geojsonl|geojsons|topojson)$/i.test(g.files[0].name)) ? 'map' : g.importer === 'own' ? 'file-text' : KIND_OF_IMPORTER[g.importer] === 'model' && /\.dxf$/i.test(g.files[0].name) ? kinds.DRAWING.icon : kinds.PROFILES[g.whole ? (g.whole.plan ? 'plan' : 'layers') : KIND_OF_IMPORTER[g.importer]] ? kinds.PROFILES[g.whole ? (g.whole.plan ? 'plan' : 'layers') : KIND_OF_IMPORTER[g.importer]].icon : 'table';
          return h('div', { class: 'dm-card dm-sort-row' }, ui.icon(icon, 18),
            h('div', { class: 'dm-list-main' }, h('strong', { class: 'dm-truncate', text: title }),
              h('span', { class: 'dm-list-sub dm-truncate', text: g.collection || g.files[0].dmLayers ? (g.files[0].dmLayers || g.files).map((f) => f.name).slice(0, 6).join(', ') : g.whole ? t(g.whole.plan ? 'plan.import.sorted' : 'layers.import.sorted', { n: i18n.formatNumber(g.whole.layers || 0) }) : t(places ? 'export.format.geojson' : 'import.format.' + g.importer) }),
              (g.files[0].dmPictures || []).length ? h('span', { class: 'dm-list-sub dm-truncate', 'data-import-pictures': '', text: picturesText(g.files[0].dmPictures.map((f) => f.name)) }) : null, as),
            sw);
        };
        const chosen = sortedChoice();
        // A delivery (data/plan-delivery): every file as one digital översiktsplan, or each file on its own as before.
        const delivery = wiz.sorted.delivery;
        let whole = null;
        if (delivery) {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('plan.delivery.switch'), 'data-import-delivery': '' }));
          sw.checked = !!delivery.include;
          sw.addEventListener('change', () => { delivery.include = sw.checked; render(); });
          whole = h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-small', text: t(delivery.op ? 'plan.delivery.switch.hint.op' : 'plan.delivery.switch.hint') }));
        }
        const one = !!(delivery && delivery.include);
        return h('div', { class: 'dm-stack' },
          h('p', { class: 'dm-help', text: t('import.sort.help', { n: i18n.formatNumber(chosen.reduce((sum, g) => sum + g.files.length, 0)) }) }),
          whole,
          one ? row(delivery) : groups.map(row),
          !one && chosen.some((g) => g.importer === 'model' && /\.(ifc|ifczip)$/i.test(g.files[0].name)) ? D.require('ui/import/model-intake-form').create({ choice: intakeChoice(), schema: null, redraw: render, part: partField() }) : null,
          skipped.length && !one ? h('p', { class: 'dm-help dm-small', text: t('import.sort.skipped', { list: skipped.map((f) => (f.reason ? t('import.zip.left.' + f.reason, { name: f.name }) : f.name)).slice(0, 8).join(', ') }) }) : null,
          wiz.busy ? progressNode() : null,
          h('div', { class: 'dm-row' },
            ui.button({ title: t('tip.import.restart'), label: t('common.back'), icon: 'chevron-left', disabled: wiz.busy, onClick: restart }),
            ui.button({ title: t('tip.import.chosen'), label: t('import.sort.run'), icon: 'check', variant: 'primary', loading: wiz.busy, disabled: !chosen.length, onClick: runSortedChoice })));
      }
      async function runSortedChoice() {
        if (wiz.busy) return;
        wiz.busy = true; wiz.importing = true; wiz.progress = null; render();
        try {
          const models = sortedChoice().filter((g) => g.importer === 'model');
          for (const g of models) g.options = { intake: D.require('ui/import/model-intake-form').chosen(intakeChoice()) };
          const results = await services.importer.runSorted(sortedChoice(), (p) => { wiz.progress = p; render(); });
          for (const r of results) {
            if (r.own) r.done = ownDone(r.own, r.group.files[0].name);
            else if (r.meta) { shell.log(doneText(r.meta), 'ok'); logAlso(r.meta); logNotes(r.meta); for (const line of leftOut(r.meta)) shell.log(line, 'warn'); logIntake(r.meta); if (models.includes(r.group)) r.joined = await joinPart(r.meta); }
            else shell.log(t('import.error', { message: `${r.group.files[0].name}: ${r.error}` }), 'error');
          }
          intakeChoice().part = '';
          if (results.some((r) => r.own && r.own.kind === 'api')) await reloadConnectors();
          wiz.results = results; wiz.step = 'done';
        } finally { wiz.busy = false; wiz.importing = false; render(); }
      }
      /**
       * A QGIS project: read the layers, match them to datasets in the workspace or to the files dropped with it, and
       * offer to create a map view (io/importers/qgis).
       */
      async function openProject(file, companions) {
        if (!(await importersReady())) return;
        wiz.busy = true; wiz.error = ''; render();
        try {
          const project = await qgis.parseFile(file);
          const matches = qgis.matchDatasets(project, store.get().datasets);
          const lower = (s) => String(s || '').toLowerCase();
          const plan = project.layers.map((layer) => {
            if (layer.type !== 'vector') return { layer, status: 'raster' };
            if (matches.has(layer.id)) return { layer, status: 'matched', dataset: matches.get(layer.id) };
            const companion = companions.find((f) => lower(f.name) === lower(layer.source.file));
            return companion ? { layer, status: 'import', file: companion } : { layer, status: 'missing' };
          });
          wiz.project = { file, project, matches, plan, name: project.title || services.importer.baseName(file.name), result: null };
          wiz.step = 'options';
        } catch (err) {
          wiz.error = errorText(err);
          shell.log(t('import.error', { message: wiz.error }), 'error');
        }
        wiz.busy = false; render();
      }
      /** Import the dropped data files of the project, build the map layers and save the map view. */
      async function createProjectMap() {
        const p = wiz.project;
        if (!p || wiz.busy) return;
        wiz.busy = true; wiz.error = ''; render();
        try {
          for (const item of p.plan) {
            if (item.status !== 'import') continue;
            wiz.progress = { file: item.file.name }; render();
            const opts = item.layer.source.layer ? { table: item.layer.source.layer, layer: item.layer.source.layer } : {};
            const meta = await services.importer.run(item.file, opts, null, item.layer.name);
            p.matches.set(item.layer.id, meta); item.status = 'matched'; item.dataset = meta;
          }
          const { layers, missing } = await qgis.toMapLayers(p.project, p.matches, (id) => services.datasets.columns(id));
          if (!layers.length) throw new Error(t('import.project.none'));
          const charts = D.require('viz/charts');
          const first = layers.find((l) => l.kind === 'dataset');
          const base = first ? { id: first.datasetId, name: first.datasetName, shortName: first.datasetShort } : null;
          const chart = charts.create('map', base, wiz.name || p.name);
          chart.map = leaflet.defaultMap([], null);
          chart.map.layers = layers;
          chart.thumbnail = await leaflet.thumbnail(chart);
          const saved = await charts.save(chart);
          p.result = { chart: saved, layers: layers.length, missing };
          shell.log(t('import.project.created', { name: saved.name, n: layers.length }), 'ok');
          ui.toast.show(t('import.project.created', { name: saved.name, n: layers.length }), { kind: 'ok' });
        } catch (err) {
          wiz.error = errorText(err);
          shell.log(t('import.error', { message: wiz.error }), 'error');
        }
        wiz.busy = false; wiz.progress = null; render();
      }
      function stepProject() {
        const p = wiz.project;
        if (p.result) {
          return h('div', { class: 'dm-success' },
            h('h2', null, ui.icon('circle-check', 20), ' ', t('import.project.created', { name: p.result.chart.name, n: p.result.layers })),
            p.result.missing.length ? h('p', { class: 'dm-help', text: t('import.project.skipped', { n: p.result.missing.length, names: p.result.missing.map((m) => m.layer.name).join(', ') }) }) : null,
            h('div', { class: 'dm-row' },
              ui.button({ title: t('tip.project.open'), label: t('import.project.open'), variant: 'primary', icon: 'map', onClick: () => { store.set({ openChartId: p.result.chart.id }); shell.activate('visualisera'); } }),
              ui.button({ title: t('tip.import.another'), label: t('import.another'), icon: 'plus', onClick: restart })));
        }
        const name = /** @type {any} */ (h('dm-input', { label: t('import.project.name'), value: wiz.name || p.name }));
        name.addEventListener('input', () => { wiz.name = name.value; });
        const statusText = (item) => item.status === 'matched' ? t('import.project.layer.matched', { name: item.dataset.name }) : item.status === 'import' ? t('import.project.layer.import', { file: item.file.name }) : item.status === 'raster' ? t('import.project.layer.raster') : t('import.project.layer.missing', { file: item.layer.source.file || item.layer.source.raw });
        const statusKind = (item) => (item.status === 'matched' || item.status === 'import' ? 'ok' : item.status === 'raster' ? null : 'warn');
        const usable = p.plan.filter((i) => i.status === 'matched' || i.status === 'import').length;
        return h('div', { class: 'dm-stack' },
          h('p', { class: 'dm-help', text: t('import.project.hint') }),
          h('div', { class: 'dm-form-grid' }, name),
          h('h3', { text: t('import.project.layers', { n: p.plan.length }) }),
          h('ul', { class: 'dm-list' }, p.plan.map((item) => h('li', { class: 'dm-list-item dm-list-item-static' }, ui.icon(item.status === 'raster' ? 'image' : 'map', 14),
            h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: item.layer.name + (item.layer.visible ? '' : ' · ' + t('import.project.layer.hidden')) }), h('span', { class: 'dm-list-sub dm-truncate', text: statusText(item) })),
            h('dm-badge', Object.assign({ text: t('import.project.status.' + item.status) }, statusKind(item) ? { kind: statusKind(item) } : {}))))),
          wiz.busy ? h('dm-progress', { indeterminate: true, label: wiz.progress && wiz.progress.file ? t('import.project.importing', { file: wiz.progress.file }) : t('import.running') }) : null,
          said(),
          !usable ? h('p', { class: 'dm-help dm-small', text: t('import.project.none') }) : null,
          h('div', { class: 'dm-row' },
            ui.button({ title: t('tip.import.restart'), label: t('common.back'), icon: 'chevron-left', disabled: wiz.busy, onClick: restart }),
            ui.button({ title: t('tip.project.create'), label: t('import.project.create'), icon: 'map', variant: 'primary', loading: wiz.busy, disabled: !usable, onClick: createProjectMap })));
      }
      /** The chosen files of a collection, with their sizes. */
      function fileList() {
        const shown = wiz.files.slice(0, 40);
        const total = wiz.files.reduce((n, f) => n + f.size, 0);
        return h('div', { class: 'dm-stack-sm' },
          h('p', { class: 'dm-help', text: t('import.files.summary', { n: wiz.files.length, size: i18n.formatBytes(total) }) }),
          h('ul', { class: 'dm-list dm-fill dm-import-files' }, shown.map((f) => h('li', { class: 'dm-list-item dm-list-item-static' }, ui.icon(wiz.options.format === 'images' || wiz.options.format === 'raster' ? 'image' : 'file-text', 14), h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: f.name }), h('span', { class: 'dm-list-sub', text: i18n.formatBytes(f.size) }))))),
          wiz.files.length > shown.length ? h('p', { class: 'dm-help dm-xs', text: t('import.files.more', { n: wiz.files.length - shown.length }) }) : null);
      }
      /** Progress of a collection import: file by file, and page by page inside a PDF. */
      function progressNode() {
        const p = wiz.progress;
        if (p && p.step === 'upgrade') return D.require('ui/import/model-intake-form').upgrading(p.stop, undefined, p.along);
        if (p && p.step === 'repair') return h('dm-progress', { indeterminate: true, label: t('intake.progress.' + p.step) });
        if (!p || p.total === undefined) return h('dm-progress', { indeterminate: true, label: t('import.running') });
        const pct = Math.round(((p.index || 0) + (p.pages ? Math.min(1, (p.page || 0) / p.pages) : 0)) / Math.max(1, p.total) * 100);
        const label = p.pages ? t('import.progress.pages', { file: p.file, page: p.page, pages: p.pages }) : t('import.progress.files', { done: (p.index || 0) + 1, total: p.total, file: p.file });
        return h('div', { class: 'dm-stack-sm' }, h('dm-progress', { value: String(pct), label }), h('p', { class: 'dm-help dm-small', text: label }));
      }

      /** A file chosen with the File System Access picker stays linked: the dataset can be read again from disk. */
      async function pickLinked() {
        try {
          const { handle, file } = await linked.pick();
          if (!(await importersReady())) return;
          fresh(); wiz.name = '';
          wiz.file = await services.importer.recognise(file); wiz.files = []; wiz.handle = handle; wiz.text = ''; wiz.pasted = null; wiz.options.format = ''; wiz.options.sheet = ''; wiz.options.recordTag = ''; wiz.options.table = ''; wiz.options.header = undefined; wiz.options.plan = undefined; wiz.options.layers = undefined; wiz.options.model = undefined; wiz.options.lod = ''; wiz.nameFromPlan = false;
          await runPreview();
        } catch (err) { if (!err || err.name !== 'AbortError') { wiz.error = errorText(err); render(); } }
      }

      /** The format a file is read as: OpenStreetMap's by the file's own form, the others by how they are read. @param {any} p */
      function formatName(p) {
        const own = p.importer === 'osm' && wiz.file ? formats.FORMATS.find((f) => f.importer === 'osm' && f.ext.some((e) => wiz.file.name.toLowerCase().endsWith('.' + e))) : null;
        return own ? formats.nameOf(own) : formatsOf(wiz.file, p.importer).includes(p.importer) ? t('import.format.' + p.importer) : p.importer;
      }
      /** The first picture's preview with a row for each of the others that shows above the table. @param {any} p @param {File} first */
      async function everyPicture(p, first) {
        const shown = wiz.files.slice(0, PICTURES).filter((f) => f !== first); const rows = p.dataRows.slice();
        for (const f of shown) { try { rows.push(...(await services.importer.preview(f, { format: 'images' })).dataRows); } catch (err) { D.log('import', err); } }
        return Object.assign({}, p, { dataRows: rows, totalRows: Math.max(rows.length, wiz.files.length) });
      }

      /**
       * The preview of the chosen file. In a raster of several files a file refused in the person's words (one without a place, a
       * rotated one) gives way to the next, and its words are kept in `wiz.refused`: the import leaves such files out and imports
       * the others (data/raster importFiles). The first refusal stands only when every file is refused.
       */
      /** How many previews have been begun: one of a file or a format chosen before writes nothing over the newer one's (P-2239). */ let previews = 0;
      /** @param {any} opts @param {() => boolean} newest */
      async function previewFile(opts, newest) {
        wiz.refused = [];
        const list = wiz.options.format === 'raster' && wiz.files.length > 1 ? wiz.files : [wiz.file];
        let first = null;
        for (const file of list) {
          try {
            const p = await services.importer.preview(file, opts);
            if (!newest()) return p;
            wiz.file = file;
            return p.importer === 'images' ? await everyPicture(p, file) : p;
          } catch (err) {
            if (!newest()) throw err;
            if (list.length < 2 || !err || typeof err.code !== 'string' || err.tierFeature) { wiz.refused = []; throw err; }
            first = first || err;
            wiz.refused.push({ file, message: String(err.message || err) });
          }
        }
        wiz.refused = []; wiz.file = list[0];
        throw first;
      }
      async function runPreview() {
        const turn = ++previews; const newest = () => turn === previews;
        if (!(await importersReady()) || !newest()) return;
        wiz.busy = true; wiz.error = ''; wiz.hidden = ''; wiz.refused = []; render();
        try {
          const opts = cleanOptions();
          const shown = wiz.file ? await previewFile(opts, newest) : await services.importer.previewText(wiz.text, opts);
          if (!newest()) return;
          wiz.preview = shown;
          wiz.options.format = wiz.preview.importer;
          // A LandXML file with only terrain is offered as a model from the start (P-2606).
          if (wiz.options.model === undefined && shown.modelAble && shown.modelAble.only) wiz.options.model = true;
          if (wiz.preview.encoding && !wiz.options.encoding) wiz.options.encoding = wiz.preview.encoding;
          if (wiz.preview.sheet !== undefined) wiz.options.sheet = wiz.preview.sheet;
          if (wiz.options.header === undefined) wiz.options.header = wiz.preview.header;
          wiz.specs = wiz.preview.inferred.map((c) => Object.assign({}, c));
          wiz.answers = {};
          if (!wiz.name) wiz.name = wiz.file ? services.importer.baseName(wiz.file.name) : t('import.paste.name');
          wiz.step = wiz.step === 'file' ? 'options' : wiz.step;
        } catch (err) {
          if (!newest()) return;
          wiz.error = errorText(err); wiz.again = { error: wiz.error, run: () => runPreview() };
          // Another format was chosen and the file is not of it: what was shown of the file as something else goes (G526).
          if (wiz.preview && wiz.preview.importer !== wiz.options.format) { wiz.preview = null; wiz.specs = []; }
          // A file the tier does not read (a BCF file below BIM och GIS) shows the tier's notice, with the way to raise it.
          if (err && err.tierFeature) { wiz.hidden = err.tierFeature; wiz.step = 'file'; }
          shell.log(t('import.error', { message: wiz.error }), wiz.hidden ? 'info' : 'error');
        }
        wiz.busy = false; render();
      }

      function cleanOptions() {
        const o = Object.assign({}, wiz.options);
        if (!o.format) delete o.format;
        if (!wiz.preview || wiz.placeOf !== wiz.preview) delete o.place;
        if (!o.encoding) delete o.encoding;
        if (!o.sheet) delete o.sheet;
        if (!o.path) delete o.path;
        if (!o.recordTag) delete o.recordTag;
        if (!o.table) delete o.table;
        if (!o.layer) delete o.layer;
        if (!o.simplify) delete o.simplify;
        if (!o.breaks) delete o.breaks;
        if (o.decimal === 'auto') delete o.decimal;
        return o;
      }

      function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(() => { previewTimer = 0; runPreview(); }, 250); }

      function stepOptions() {
        const p = wiz.preview;
        const left = h('div', { class: 'dm-stack' });
        // How the file is read is folded: the preview shows whether it was read right, and most files need no change (P-2397).
        const how = h('div', { class: 'dm-stack' });
        if (wiz.file && !wiz.pasted) left.appendChild(h('p', { class: 'dm-help', text: t('import.file', { name: wiz.file.name, size: i18n.formatBytes(wiz.file.size) }) }));
        // A pasted text says what it was recognised as (usePasted), and that the format can be chosen.
        if (wiz.pasted) left.appendChild(h('p', { class: 'dm-help dm-small', 'data-paste-recognised': '', text: wiz.pasted.document ? t('import.paste.recognised.text') : t('import.paste.recognised', { format: wiz.pasted.format }) }));
        // A file recognised by its contents, since its name has no extension the app knows (F83 a).
        if (wiz.file && !wiz.pasted && p && p.recognised) left.appendChild(h('p', { class: 'dm-help dm-small', 'data-import-recognised': '', text: p.recognisedGrid ? t('import.recognised.grid') : p.recognisedText ? t('import.recognised.text') : t('import.recognised', { format: p.recognised }) }));
        const sense = p ? senseCard(p) : null;
        if (sense) left.appendChild(sense);
        // A coordinate system the app cannot convert: said before the import (the places would otherwise land in the wrong place).
        if (p && p.crsUnknown) left.appendChild(h('p', { class: 'dm-error dm-small', 'data-import-crs-unknown': '', text: t('import.crs.unknown', { crs: p.crsUnknown }) }));
        // A file whose coordinate system the app does not know by its name (a MIF's CoordSys): the person says which it is.
        if (p && p.crsAsk) {
          const sel = /** @type {any} */ (h('dm-select', { label: t('import.crs.ask'), help: t('import.crs.ask.help', { text: p.crsAsk.text || '–' }), 'data-import-crs-ask': '' }));
          sel.options = [{ value: '4326', label: 'WGS 84', group: 'WGS 84' }].concat(D.require('data/geo').SYSTEMS);
          sel.value = String(wiz.options.crs || '3006');
          sel.addEventListener('change', () => { wiz.options.crs = sel.value; schedulePreview(); });
          left.appendChild(sel);
        }
        // Lantmäteriet's reference objects of several plans are a map of the plans, not one plan (as an API answer of many, FU-3230).
        if (p && p.planMany) left.appendChild(h('p', { class: 'dm-help dm-small', 'data-plan-many-file': String(p.planMany), text: t('plan.many.file', { n: i18n.formatNumber(p.planMany) }) }));
        const collection = COLLECTIONS.includes(wiz.options.format);
        const format = select(t('import.format'), formatsOf(wiz.file, wiz.options.format).map((f) => ({ value: f, label: t('import.format.' + f) })), wiz.options.format, (v) => { wiz.options.format = v; wiz.options.header = undefined; wiz.options.recordTag = ''; wiz.options.table = ''; schedulePreview(); });
        // Several files are always one collection, so the format is fixed then.
        if (wiz.file && wiz.files.length < 2) how.appendChild(format);
        // An IFCX file can also be read as the graph it is, where the tier has that (G527).
        if (wiz.options.format === 'model' && wiz.file && /\.ifcx$/i.test(wiz.file.name) && !tier.shows('import:ifcx')) left.appendChild(tierUi.notice(ctx, 'import:ifcx'));
        if (wiz.files.length > 1) left.appendChild(fileList());
        // The IFCX files read as one model: their order, or each on its own (P-253).
        const layered = wiz.file && (wiz.options.format === 'model' || wiz.options.format === 'ifcx') ? D.require('ui/import/ifcx-layers-form').create({ file: wiz.file, busy: wiz.busy, onChange: (file) => { wiz.file = file; runPreview(); },
          onApart: () => { wiz.sorted = { groups: /** @type {any} */ (wiz.file).dmLayers.map((f) => ({ importer: wiz.options.format, collection: false, files: [f], include: true })), skipped: [], delivery: null }; wiz.results = null; wiz.step = 'sort'; render(); } }) : null;
        if (layered) left.appendChild(layered);
        // The files of a raster that are refused: named with what to do, before the others are imported.
        if (wiz.refused.length) left.appendChild(h('div', { class: 'dm-stack-xs', 'data-import-refused': '' }, h('p', { class: 'dm-help dm-small', text: t('raster.refused') }), wiz.refused.map((r) => h('p', { class: 'dm-warn dm-small', text: r.message }))));
        if (wiz.options.format === 'csv' || wiz.options.format === 'fixed') {
          const encOptions = encoding.ENCODINGS.map((e) => ({ value: e.value, label: e.label + (p && p.encodingDetected && p.encodingDetected.encoding === e.value ? t('import.encoding.detected') : '') }));
          if (wiz.file && !wiz.pasted) how.appendChild(select(t('import.encoding'), encOptions, wiz.options.encoding || 'utf-8', (v) => { wiz.options.encoding = v; schedulePreview(); }));
          if (wiz.options.format === 'csv') how.appendChild(select(t('import.delimiter'), csv.DELIMITERS.map((d) => ({ value: d.value, label: d.value === 'auto' ? t('import.delimiter.auto') + (p && p.delimiter ? ` (${describeDelimiter(p.delimiter)})` : '') : t(d.key) })), wiz.options.delimiter, (v) => { wiz.options.delimiter = v; schedulePreview(); }));
          else {
            const breaks = /** @type {any} */ (h('dm-input', { label: t('import.breaks'), help: t('import.breaks.help'), placeholder: p && p.breaksText ? p.breaksText : '0, 12, 20' }));
            breaks.value = wiz.options.breaks || '';
            breaks.addEventListener('change', () => { wiz.options.breaks = breaks.value; schedulePreview(); });
            how.appendChild(breaks);
          }
        }
        if (wiz.options.format === 'excel' && p && p.sheets) {
          (p.sheets.length > 1 ? left : how).appendChild(select(t('import.sheet'), p.sheets.map((s) => ({ value: s, label: s })), wiz.options.sheet || p.sheet, (v) => { wiz.options.sheet = v; wiz.options.header = undefined; schedulePreview(); }));
        }
        if (wiz.options.format === 'json') {
          const path = /** @type {any} */ (h('dm-input', { label: t('import.jsonpath'), placeholder: p && p.pathSuggestions && p.pathSuggestions.length ? p.pathSuggestions.join(', ') : 'data.items', value: wiz.options.path }));
          path.addEventListener('change', () => { wiz.options.path = path.value; schedulePreview(); });
          how.appendChild(path);
        }
        if (wiz.options.format === 'json' && p && p.jsonStat) left.appendChild(h('p', { class: 'dm-help dm-small', 'data-import-stat': p.statFormat || '', text: t(p.statFormat === 'sdmx-json' ? 'import.sdmx' : 'import.jsonstat') }));
        if (wiz.options.format === 'xml' && p && p.pathSuggestions && p.pathSuggestions.length) {
          how.appendChild(select(t('import.recordtag'), p.pathSuggestions.map((s) => ({ value: s, label: s })), wiz.options.recordTag || p.recordTag, (v) => { wiz.options.recordTag = v; schedulePreview(); }));
        }
        if (wiz.options.format === 'sqlite' && p) {
          if (p.dataspatium) left.appendChild(h('p', { class: 'dm-help dm-small', text: t('import.sqlite.dataspatium') }));
          else {
            // A GeoPackage in Boverket's ÖP model: the whole comprehensive plan as one plan dataset, or one table.
            if (p.planGpkg) {
              if (wiz.options.plan === undefined) wiz.options.plan = true;
              const op = p.planGpkg === 'oversiktsplan';
              const sw = /** @type {any} */ (h('dm-switch', { label: t(op ? 'plan.import.op' : 'plan.import.whole') }));
              sw.checked = !!wiz.options.plan;
              sw.addEventListener('change', () => { wiz.options.plan = sw.checked; render(); });
              left.appendChild(sw);
              left.appendChild(h('p', { class: 'dm-help dm-small', text: op ? t('plan.import.op.hint') : t('plan.import.whole.hint', { format: t('plan.gpkg.' + p.planGpkg) }) }));
            }
            // Any GeoPackage with several layers: all of them as one dataset (kind layers), the layers chosen for display afterwards.
            if (p.gpkg && !wiz.options.plan && (p.layerCount || 0) > 1) {
              const sw = /** @type {any} */ (h('dm-switch', { label: t('layers.import.whole'), 'data-import-layers': '' }));
              sw.checked = !!wiz.options.layers;
              sw.addEventListener('change', () => { wiz.options.layers = sw.checked; render(); });
              left.appendChild(sw);
              left.appendChild(h('p', { class: 'dm-help dm-small', text: t('layers.import.whole.hint', { n: i18n.formatNumber(p.layerCount) }) }));
            }
            if (!wiz.options.plan && !wiz.options.layers && p.tables && p.tables.length) left.appendChild(select(t('import.table'), p.tables.map((s) => ({ value: s, label: s })), wiz.options.table || p.table, (v) => { wiz.options.table = v; schedulePreview(); }));
          }
        }
        // CityJSON, CityGML and LandXML in 3D (data/mesh-model): a switch, and the level of detail when the city model has several.
        if (p && p.modelAble && (wiz.options.format === 'cityjson' || wiz.options.format === 'citygml' || wiz.options.format === 'landxml')) {
          const sw = /** @type {any} */ (h('dm-switch', { label: t('import.model.switch'), 'data-import-model': '' }));
          sw.checked = !!wiz.options.model;
          sw.addEventListener('change', () => { wiz.options.model = sw.checked; schedulePreview(); });
          left.appendChild(sw);
          left.appendChild(h('p', { class: 'dm-help dm-small', text: t('import.model.hint.' + wiz.options.format, { n: i18n.formatNumber(p.modelAble.count || 0) }) }));
          const lods = p.modelAble.lods || [];
          if (wiz.options.model && lods.length > 1) left.appendChild(select(t('model.field.lod'), lods.map((l) => ({ value: l, label: l })), wiz.options.lod || p.modelAble.lod, (v) => { wiz.options.lod = v; schedulePreview(); }));
        }
        // A plan file or an archive package (a ZIP with metadata/PREMIS.xml): the plan's facts and Import without the column step.
        const planFile = !!(p && p.kind === 'plan' && (wiz.options.format === 'detaljplan' || wiz.options.format === 'planarchive' || wiz.options.format === 'xplanarchive' || wiz.options.format === 'opdelivery'));
        if (planFile) {
          const info = p.plan || {};
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('plan.field.slag'), value: kinds.planName({ plan: info }) },
            info.namn ? { label: t('common.name'), value: info.namn } : null,
            info.beteckning ? { label: t('plan.field.beteckning'), value: info.beteckning } : null,
            info.kommun || info.kommunkod ? { label: t('plan.field.kommun'), value: [info.kommun, info.kommunkod].filter(Boolean).join(' ') } : null,
            info.status ? { label: t('plan.field.status'), value: info.status } : null,
            { label: t('plan.field.objects'), value: i18n.formatNumber(p.totalRows || 0) },
            kinds.unreadOf(info) ? { label: t('plan.field.unread'), value: kinds.unreadOf(info) } : null,
            { label: t('plan.field.format'), value: t('plan.format.' + (p.planFormat || 'detaljplan')) },
            info.crs ? { label: t('plan.field.crs'), value: D.require('data/geo').crsText(info.crs) } : null,
            info.arkivpaket ? { label: t('plan.archive.title'), value: info.arkivpaket.andrade.length + info.arkivpaket.saknas.length ? t('plan.archive.bad', { n: info.arkivpaket.andrade.length + info.arkivpaket.saknas.length }) : t('plan.archive.ok', { n: info.arkivpaket.stammer }) } : null,
            info.arkivpaket && info.arkivpaket.planprovad === false ? { label: t('plan.archive.plan'), value: t('plan.archive.unproved') } : null,
            info.leverans ? { label: t('plan.delivery.files'), value: info.leverans.filer.map((f) => `${f.namn} (${t('plan.files.role.' + f.roll)})`).join(', ') } : null,
            info.leverans && p.sections ? { label: t('plan.delivery.sections'), value: t('plan.delivery.sections.n', { n: i18n.formatNumber(p.sections), links: i18n.formatNumber(p.links || 0) }) } : null,
          ].filter(Boolean);
          left.appendChild(h('div', { class: 'dm-card', 'data-plan-preview': '' }, kv));
          // What a delivery's check found (a bookmark missing in the text document, a checksum that does not match), as text.
          const warnings = info.leverans && Array.isArray(info.leverans.varningar) ? info.leverans.varningar : [];
          if (warnings.length) left.appendChild(h('div', { class: 'dm-stack-xs', 'data-plan-warnings': '' }, warnings.slice(0, 8).map((w) => h('p', { class: 'dm-warn dm-small', text: String(w) }))));
          left.appendChild(h('p', { class: 'dm-help dm-small', text: t('plan.import.hint') }));
        }
        const opPlan = !!(wiz.options.format === 'sqlite' && p && ((p.planGpkg && wiz.options.plan) || (p.gpkg && wiz.options.layers && !wiz.options.plan)));
        // A graph file: the graph's facts (nodes, edges, labels, types) and one Import button; the nodes are the preview table.
        const graphFile = !!(p && p.kind === 'graph' && (wiz.options.format === 'graph' || wiz.options.format === 'ifcx'));
        if (graphFile) {
          const g = p.graph || {};
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('plan.field.format'), value: t('graph.format.' + (p.graphFormat || 'nodelink')) },
            ...(p.ifcx ? kinds.ifcxFacts(p.ifcx) : []),
            { label: t('graph.nodes'), value: i18n.formatNumber(g.nodes || 0) },
            { label: t('graph.edges'), value: i18n.formatNumber(g.edges || 0) },
            { label: t('graph.directed'), value: g.directed === false ? t('common.no') : t('common.yes') },
            g.labels && g.labels.length ? { label: t('graph.labels'), value: g.labels.slice(0, 12).map((l) => `${l.name || t('graph.nolabel')} (${i18n.formatNumber(l.count)})`).join(', ') } : null,
            g.types && g.types.length ? { label: t('graph.types'), value: g.types.slice(0, 12).map((l) => `${l.name || t('graph.notype')} (${i18n.formatNumber(l.count)})`).join(', ') } : null,
          ].filter(Boolean);
          left.appendChild(h('div', { class: 'dm-card' }, kv));
          left.appendChild(h('p', { class: 'dm-help dm-small', text: p.ifcx ? t('ifcxgraph.import.hint', { model: t('import.format.model') }) : t('graph.import.hint') }));
        }
        // An environmental product declaration: what it says, and which one when the ZIP has several.
        if (p && p.epd && wiz.options.format === 'epd') {
          if (p.processes.length > 1) left.appendChild(select(t('epd.choose'), p.processes.map((x) => ({ value: x.id, label: x.name })), wiz.options.process || p.epd.uuid, (v) => { wiz.options.process = v; wiz.nameFromPlan = false; schedulePreview(); }));
          left.appendChild(h('div', { 'data-import-epd': '' }, D.require('ui/import/epd-view').facts(p.epd)));
        }
        // A linked container: what it holds and lacks, and which of its two tables to take in; its documents are opened beside.
        if (p && p.icdd && wiz.options.format === 'icdd') {
          left.appendChild(select(t('import.table'), ['documents', 'links'].map((x) => ({ value: x, label: t('icddfile.' + x) })), p.table, (v) => { wiz.options.table = v; wiz.nameFromPlan = false; schedulePreview(); }));
          left.appendChild(D.require('ui/import/icdd-view').facts(p.icdd));
        }
        // An IDS file: its info and one Import button; the specifications are the preview table.
        const idsFile = !!(p && p.kind === 'ids' && wiz.options.format === 'ids');
        if (idsFile) {
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = kinds.idsFacts(p.ids || {});
          left.appendChild(h('div', { class: 'dm-card', 'data-import-ids': '' }, kv));
          left.appendChild(h('p', { class: 'dm-help dm-small', text: t('ids.import.hint') }));
        }
        // A building model or drawing: the file's facts and one Import button; the counts per type are the preview table.
        const modelFile = !!(p && p.kind === 'model' && (wiz.options.format === 'model' || wiz.options.format === 'mesh' || wiz.options.format === 'las' || wiz.options.format === 'cloud' || wiz.options.model)) || !!(p && p.kind === 'package');
        if (modelFile) {
          const m = p.model || {};
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = (m.geometry === 'mesh' ? [
            { label: t('model.field.format'), value: m.schema || '' },
            { label: t(/^la[sz]$/.test(m.format || '') ? 'las.field.classes' : 'model.field.elements'), value: i18n.formatNumber(m.elements || 0) },
            m.points ? { label: t('las.field.points'), value: kinds.pointsText(m) } : { label: t('model.field.triangles'), value: i18n.formatNumber(m.triangles || 0) },
            m.lod ? { label: t('model.field.lod'), value: m.lod } : null,
            m.crs ? { label: t('model.field.crs'), value: D.require('data/geo').crsText(m.crs) } : null,
          ] : m.format === 'dxf' ? [
            { label: t('model.field.format'), value: 'DXF' + (m.version ? ' · ' + m.version : '') },
            { label: t('model.field.entities'), value: i18n.formatNumber(m.entities || 0) },
            { label: t('model.layers'), value: i18n.formatNumber((m.layers || []).length) },
          ] : [
            { label: t('model.field.format'), value: m.schema || 'IFC' },
            m.project ? { label: t('model.field.project'), value: m.project } : null,
            m.building ? { label: t('model.field.building'), value: m.building } : null,
            m.application ? { label: t('model.field.application'), value: m.application } : null,
            { label: t('model.field.storeys'), value: i18n.formatNumber((m.storeys || []).length) },
            { label: t('model.field.entities'), value: i18n.formatNumber(m.entities || 0) },
          ]).filter(Boolean);
          left.appendChild(h('div', { class: 'dm-card' }, kv));
          if (m.heavy) left.appendChild(h('p', { class: 'dm-warn dm-small', 'data-import-heavy': '', text: m.heavy }));
          if (m.cut) left.appendChild(h('p', { class: 'dm-warn dm-small', 'data-import-cut': '', text: t('model.import.cut') }));
          left.appendChild(h('p', { class: 'dm-help dm-small', text: t(m.points ? (wiz.options.format === 'cloud' ? 'cloud.import.hint' : 'las.import.hint') : m.geometry === 'mesh' ? 'mesh.import.hint' : m.format === 'dxf' ? 'dxf.import.hint' : 'model.import.hint') }));
          if (m.texturesMissing) left.appendChild(h('p', { class: 'dm-warn dm-small', 'data-import-textures-missing': String(m.texturesMissing), text: t('mesh.import.textures.missing', { n: i18n.formatNumber(m.texturesMissing) }) }));
          if (m.geometry === 'mesh' && /^(obj|stl)$/.test(m.format || '')) left.appendChild(select(t('meshifc.up'), ['y', 'z'].map((a) => ({ value: a, label: a.toUpperCase() })), wiz.options.up || m.up, (v) => { wiz.options.up = v; }, { title: t('mesh.up.tip'), 'data-import-up': '' }));
          for (const [what, n] of Object.entries(m.left || {})) if (n) left.appendChild(h('p', { class: 'dm-warn dm-small', 'data-import-left': what, text: t('mesh.import.left.' + what, { n: i18n.formatNumber(n) }) }));
          if (p.place) left.appendChild(drawingChoices(p));
          if (takesIn(p)) how.appendChild(D.require('ui/import/model-intake-form').create({ choice: intakeChoice(), schema: m.schema || '', instances: m.entities, bytes: m.bytes, redraw: render, part: partField() }));
          if (m.points && m.kept === false) left.appendChild(h('p', { class: 'dm-help dm-small', 'data-import-las-kept': 'false', text: t('las.notKept', { max: i18n.formatBytes(D.require('io/importers/las').KEEP_MAX) }) }));
        }
        // A GeoTIFF: the raster's facts as Hantera will show them (system, resolution, pixels, bands and data type, what becomes
        // of the original, the attribution); several files make one raster, and the first one speaks for them here.
        if (p && p.kind === 'raster' && wiz.options.format === 'raster') {
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = kinds.facts({ kind: 'raster', raster: p.raster, rowCount: p.totalRows });
          left.appendChild(h('div', { class: 'dm-card', 'data-import-raster': '' }, kv));
          const lost = heightsLostText(p); if (lost) left.appendChild(h('p', { class: 'dm-warn dm-small', 'data-import-heights-lost': '', text: lost }));
        }
        if (wiz.options.format === 'access' && p && p.tables && p.tables.length) {
          left.appendChild(select(t('import.table'), p.tables.map((s) => ({ value: s, label: s })), wiz.options.table || p.table, (v) => { wiz.options.table = v; schedulePreview(); }));
        }
        if (wiz.options.format === 'tables' && p && p.tables && p.tables.length > 1) {
          left.appendChild(select(t('import.table'), p.tables.map((s) => ({ value: s, label: s })), wiz.options.table || p.table, (v) => { wiz.options.table = v; wiz.options.header = undefined; schedulePreview(); }));
        }
        if ((wiz.options.format === 'geo' || wiz.options.format === 'gml') && p && p.layers && p.layers.length > 1) {
          left.appendChild(select(t(wiz.options.format === 'gml' ? 'import.gml.layer' : 'import.geo.layer'), p.layers.map((s) => ({ value: s, label: s })), wiz.options.layer || p.layer, (v) => { wiz.options.layer = v; schedulePreview(); }));
        }
        if (wiz.options.format === 'shapefile' && p) {
          if (p.layers && p.layers.length > 1) left.appendChild(select(t('import.layer'), p.layers.map((s) => ({ value: s, label: s })), wiz.options.layer || p.layer, (v) => { wiz.options.layer = v; schedulePreview(); }));
          const simp = /** @type {any} */ (h('dm-input', { type: 'number', label: t('import.simplify'), help: t('import.simplify.help'), min: '0' }));
          simp.value = String(wiz.options.simplify || 0);
          simp.addEventListener('change', () => { wiz.options.simplify = Number(simp.value) || 0; schedulePreview(); });
          how.appendChild(simp);
          left.appendChild(h('p', { class: 'dm-help dm-small', text: t('import.shapefile.info', { crs: p.crs || t('import.shapefile.crs.unknown'), points: i18n.formatNumber(p.points || 0) }) }));
        }
        const viaR = !!(p && p.viaR); const whole = !!p && WHOLE.includes(wiz.options.format);
        if (viaR) left.appendChild(h('p', { class: 'dm-help', text: t('import.r.hint', { pkg: p.pkg, reader: p.reader }) }));
        if (!NO_HEADER.includes(wiz.options.format)) {
          const header = /** @type {any} */ (h('dm-switch', { label: t('import.header') }));
          header.checked = !!wiz.options.header;
          header.addEventListener('change', () => { wiz.options.header = header.checked; schedulePreview(); });
          how.appendChild(header);
        }
        if (!TYPED.includes(wiz.options.format)) how.appendChild(select(t('import.decimal'), DECIMALS, wiz.options.decimal, (v) => { wiz.options.decimal = v; schedulePreview(); }));
        const fixed = viaR || collection || planFile || opPlan || graphFile || modelFile || idsFile || whole;
        if (!fixed) {
          const name = /** @type {any} */ (h('dm-input', { label: t('import.name'), value: wiz.name }));
          name.addEventListener('input', () => { wiz.name = name.value; });
          left.appendChild(name);
          how.appendChild(h('div', { class: 'dm-row' }, ui.button({ title: t('tip.import.next'), label: t('import.columns.open'), icon: 'columns-3', size: 'sm', disabled: !p || !p.columns.length || wiz.busy, 'data-import-columns': '', onClick: () => { wiz.step = 'columns'; render(); } })));
        }
        if (fixed) {
          // No column step: R reads the file and dm_write() sets the types; documents, pictures and plans have fixed columns.
          // The preview of what was chosen before still stands while the next is read: its name is not taken.
          const chosen = !!p && (p.epd ? !wiz.options.process || p.epd.uuid === wiz.options.process : !!p.icdd && p.table === (wiz.options.table || 'documents'));
          if ((planFile || opPlan || graphFile || modelFile || idsFile || chosen) && !wiz.nameFromPlan && p && p.datasetName) { wiz.name = p.datasetName; wiz.nameFromPlan = true; }
          const name = /** @type {any} */ (h('dm-input', { label: t('import.name'), value: wiz.name }));
          name.addEventListener('input', () => { wiz.name = name.value; });
          left.appendChild(name);
          // SPSS, Stata and SAS keep their value labels as column metadata; the column holds labels or codes.
          if (viaR && /^(spss|stata|sas)/.test(p.format || '')) {
            left.appendChild(select(t('import.valuelabels'), [{ value: 'labels', label: t('import.valuelabels.labels') }, { value: 'codes', label: t('import.valuelabels.codes') }], wiz.options.valueLabels || 'labels', (v) => { wiz.options.valueLabels = v; }));
          }
          if (collection) left.appendChild(h('p', { class: 'dm-help dm-small', text: t('import.collection.hint.' + wiz.options.format) }));
          // Pictures may keep their originals (for photos placed in a model: lens and full resolution in the BCF issue).
          if (collection && wiz.options.format === 'images') {
            const keep = /** @type {any} */ (h('dm-switch', { label: t('import.images.originals'), 'data-import-originals': '' }));
            const bytes = (wiz.files.length ? wiz.files : wiz.file ? [wiz.file] : []).reduce((sum, f) => sum + (f.size || 0), 0);
            if (wiz.options.originals === undefined && p && p.dataRows[0] && D.require('io/importers/images').isScan(p.dataRows[0], bytes)) wiz.options.originals = true;
            keep.checked = !!wiz.options.originals;
            keep.addEventListener('change', () => { wiz.options.originals = !!keep.checked; });
            left.appendChild(h('div', { class: 'dm-stack-xs' }, keep, h('p', { class: 'dm-help dm-xs', text: t('import.images.originals.hint', { size: i18n.formatBytes(bytes) }) })));
          }
          if (wiz.busy) left.appendChild(viaR ? h('dm-progress', { indeterminate: true, label: t('import.r.running') }) : progressNode());
        }
        if (!fixed && wiz.busy && wiz.importing) left.appendChild(h('dm-progress', { indeterminate: true, label: wiz.progress ? t('import.progress', { rows: i18n.formatNumber(wiz.progress.rows) }) : t('import.running') }));
        if (wiz.error) left.appendChild(/** @type {HTMLElement} */ (said()));
        if (how.childNodes.length) {
          const fold = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', open: wiz.howOpen || wiz.error ? '' : null, 'data-import-how': '' }, h('summary', { text: t('import.how') }), how));
          fold.addEventListener('toggle', () => { wiz.howOpen = fold.open; });
          left.appendChild(fold);
        }
        left.appendChild(h('div', { class: 'dm-row' },
          ui.button({ title: t('tip.import.back'), label: t('common.back'), icon: 'chevron-left', disabled: wiz.busy, onClick: back }),
          ui.button({ title: t('tip.import.run'), label: t('common.import'), icon: 'check', variant: 'primary', loading: wiz.busy, disabled: !fixed && (!p || !p.columns.length), onClick: runImport })));
        const right = h('div', { class: 'dm-table-wrap' },
          p ? kindPreview(p) : null, p && p.epd && wiz.options.format === 'epd' ? h('div', { class: 'dm-import-values' }, D.require('ui/import/epd-view').values(p.epd)) : null,
          p && p.icdd && wiz.options.format === 'icdd' ? D.require('ui/import/icdd-view').documents(ui, wiz.file, p.icdd, { open: (f) => chooseFiles([f]), several: (files) => sortChosen(files), failed: (err) => { wiz.error = errorText(err); render(); } }) : null,
          p && p.dataRows.length ? h('h3', { text: t('import.preview', { n: p.dataRows.length }) }) : null,
          p && p.columns.length ? previewTable(p) : h('p', { class: 'dm-help', text: wiz.busy ? t('common.loading') : viaR ? t('import.r.nopreview') : t('import.no.rows') }));
        return h('div', { class: 'dm-two-col-box' }, h('div', { class: 'dm-two-col' }, left, right));
      }

      /** Whether the previewed file is an IFC file taken in with the choices of ui/import/model-intake-form (an IFCX file is not). */
      const takesIn = (p) => !!p && p.kind === 'model' && p.importer === 'model' && !!p.model && p.model.format === 'ifc' && !p.model.converted;
      /** The choices, kept while Inhämta is open. */
      function intakeChoice() { wiz.intake = wiz.intake || D.require('data/model-intake').defaults(); return wiz.intake; }
      /** A drawing's unit and place to confirm (P-604), and a building model made of it in the same step (P-605). */
      function drawingChoices(p) {
        if (wiz.placeOf !== p) { wiz.placeOf = p; wiz.options.place = { units: p.place.units, crs: p.place.crs, swapped: p.place.swapped }; }
        const sw = /** @type {any} */ (h('dm-switch', { label: t('dxf.model.at.import'), 'data-dxf-as-model': '' }));
        sw.checked = !!wiz.asModel;
        sw.addEventListener('change', () => { wiz.asModel = !!sw.checked; });
        return h('div', { class: 'dm-stack-sm' },
          D.require('ui/datasets/dxf-place-form').create({ proposal: p.place, summary: p.model, value: wiz.options.place, onChange: (v) => { wiz.options.place = v; } }),
          h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-xs', text: t('dxf.model.at.import.help') })));
      }
      /** What the file is, and what is worth asking about it. */
      function senseCard(p) {
        const sense = fileSense.describe(p, { files: wiz.files.filter((f) => !wiz.refused.some((r) => r.file === f)) });
        if (!sense) return null;
        const answers = wiz.answers;
        const coords = fileSense.coordinates(p);
        const parts = fileSense.questions(p).filter((q) => !(q.id === 'graph' && wiz.handle)).map((q) => {
          if (q.id === 'crs') {
            const sel = /** @type {any} */ (h('dm-select', { label: t('import.q.crs'), help: t(q.hint) }));
            sel.options = fileSense.SYSTEMS;
            sel.value = answers.crs || q.system;
            sel.addEventListener('change', () => { answers.crs = sel.value; render(); });
            return sel;
          }
          const sw = /** @type {any} */ (h('dm-switch', { label: t('import.q.' + q.id, q.params) }));
          sw.checked = !!answers[q.id];
          sw.addEventListener('change', () => {
            answers[q.id] = sw.checked;
            if (q.id === 'swap') fileSense.swapNames(wiz.specs, coords.lon, coords.lat);
            render();
          });
          return h('div', { class: 'dm-stack-sm' }, sw, h('p', { class: 'dm-help dm-small', text: t(q.hint, q.params) }));
        });
        return h('div', { class: 'dm-card dm-sense dm-stack-sm' },
          h('div', { class: 'dm-sense-head' }, ui.icon(sense.icon, 18), h('strong', { text: t(sense.key, Object.fromEntries(Object.entries(sense.params || {}).map(([k, v]) => [k, typeof v === 'number' && v >= 1000 ? i18n.formatNumber(v) : v]))) })),
          parts);
      }
      /** The file in its own form, above the rows: a map, pictures, a network, a drawing, a first page. */
      function kindPreview(p) {
        if (p.importer === 'images') {
          const list = wiz.files.length ? wiz.files : (wiz.file ? [wiz.file] : []);
          return h('div', { class: 'dm-photos dm-import-photos' }, list.slice(0, PICTURES).map((f) => h('img', { src: thumbOf(f), alt: f.name, class: 'dm-import-photo' })));
        }
        // A GeoTIFF the browser cannot draw: the picture data/raster made of it in its own grid, when it is small enough to read
        // quickly (a large file without overviews has none before the import).
        if (p.importer === 'raster') {
          const shots = Array.isArray(p.pictures) ? p.pictures.filter((src) => /^data:image\//.test(String(src))) : [];
          const files = (p.raster && Array.isArray(p.raster.files)) ? p.raster.files : [];
          return shots.length ? h('div', { class: 'dm-photos dm-import-photos' }, shots.map((src, i) => h('img', { src, alt: (files[i] && files[i].name) || t('datasets.picture.raster'), class: 'dm-import-photo', 'data-import-raster-picture': '' }))) : null;
        }
        if (p.sample) return h('div', { class: 'dm-ds-picture' }, sketches.network(sketches.networkOf(p.sample.nodes, p.sample.edges), t('datasets.picture.graph')));
        if (p.drawing) {
          const holder = h('div', { class: 'dm-ds-picture', 'data-import-drawing': '' });
          D.ensure(['model'], () => holder.appendChild(sketches.imageOfSvg(D.require('viz/contrast').onSurface(p.drawing), t('datasets.picture.drawing')))).catch((err) => { D.log('import', err); holder.remove(); });
          return holder;
        }
        if (p.importer === 'documents' && wiz.file && /\.pdf$/i.test(wiz.file.name)) return firstPage(wiz.file);
        const table = fileSense.mapTable(p, wiz.answers);
        const text = table ? leaflet.tableSvg(table, { width: 640, height: 240, limit: 5000 }) : null;
        if (!text) return null;
        const note = h('p', { class: 'dm-help dm-small' });
        if (table.columns[0] === 'lon' && table.columns.length === 2) {
          fileSense.placeName(table.rows).then((name) => { note.textContent = name ? t('import.sense.where', { name }) : t('import.sense.where.none'); }).catch((err) => D.log('import', err));
        }
        return h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-api-map' }, D.require('viz/svg-clean').element(text)), note);
      }
      function firstPage(file) {
        const holder = h('div', { class: 'dm-ds-picture' });
        const cached = wiz.page && wiz.page.file === file ? wiz.page.url : null;
        if (cached) { holder.appendChild(h('img', { src: cached, alt: t('datasets.picture.page'), class: 'dm-ds-page' })); return holder; }
        file.arrayBuffer().then(async (buffer) => {
          const pdf = D.require('engines/pdf');
          const doc = await pdf.open(new Uint8Array(buffer));
          try {
            const canvas = document.createElement('canvas');
            await pdf.render(doc, 1, canvas, { width: 220 });
            wiz.page = { file, url: canvas.toDataURL('image/png') };
            holder.appendChild(h('img', { src: wiz.page.url, alt: t('datasets.picture.page'), class: 'dm-ds-page' }));
          } finally { await doc.destroy(); }
        }).catch((err) => { D.log('import', err); holder.remove(); });
        return holder;
      }

      function describeDelimiter(d) { return d === ';' ? t('import.delimiter.semicolon') : d === ',' ? t('import.delimiter.comma') : d === '\t' ? t('import.delimiter.tab') : d === '|' ? t('import.delimiter.pipe') : JSON.stringify(d); }

      function previewTable(p) {
        const table = /** @type {any} */ (h('dm-table', { class: 'dm-table-preview' }));
        const rows = p.dataRows.map((r) => r.map((v) => (v instanceof Date ? types.parseDateTime(v) : v)));
        requestAnimationFrame(() => table.setData({
          // As wide as what they hold, so that as many columns as fit are seen whole (G30); a long text does not push the others out.
          columns: D.require('ui/table').fitWidths(p.columns.map((name, i) => ({ key: name, label: name, type: p.inferred && p.inferred[i] ? p.inferred[i].type : 'text' })), rows, 240),
          rowCount: rows.length,
          rowProvider: async (start, count) => rows.slice(start, start + count),
        }));
        return table;
      }

      function select(label, options, value, onChange, attrs = {}) {
        const el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attrs)));
        el.options = options; el.value = value;
        el.addEventListener('change', () => onChange(el.value));
        return el;
      }

      function stepColumns() {
        const name = /** @type {any} */ (h('dm-input', { label: t('import.name'), value: wiz.name }));
        name.addEventListener('input', () => { wiz.name = name.value; });
        const rows = wiz.specs.map((spec, i) => {
          const include = /** @type {any} */ (h('dm-switch', { label: '' }));
          include.checked = spec.include !== false;
          include.addEventListener('change', () => { spec.include = include.checked; });
          const nameIn = /** @type {any} */ (h('dm-input', { value: spec.name, 'aria-label': t('common.name') }));
          nameIn.addEventListener('change', () => { spec.name = nameIn.value.trim() || spec.name; spec.label = spec.name; });
          const typeSel = select('', types.TYPES.map((ty) => ({ value: ty, label: t('type.' + ty) })), spec.type, (v) => { spec.type = v; spec.asked = true; });
          typeSel.setAttribute('aria-label', t('common.type'));
          const sample = (wiz.preview.dataRows.slice(0, 3).map((r) => r[i]).filter((v) => v !== null && v !== undefined && String(v) !== '').map(String).join(', ')).slice(0, 60);
          return h('tr', null, h('td', null, include), h('td', null, nameIn), h('td', null, typeSel), h('td', { class: 'dm-muted dm-small', text: sample }), h('td', { class: 'dm-faint dm-xs', text: spec.reason === 'leading-zero' ? t('import.reason.leading') : spec.reason === 'big-integer' ? t('import.reason.big') : '' }));
        });
        const importBtn = ui.button({ title: t('tip.import.run'), label: t('common.import'), icon: 'check', variant: 'primary', loading: wiz.busy, onClick: runImport });
        return h('div', { class: 'dm-stack' },
          h('div', { class: 'dm-form-grid' }, name),
          h('p', { class: 'dm-help', text: t('import.columns.help') }),
          h('table', { class: 'dm-columns-table' }, h('thead', null, h('tr', null, h('th', { text: t('import.column.include') }), h('th', { text: t('common.name') }), h('th', { text: t('common.type') }), h('th', { text: t('import.column.sample') }), h('th'))), h('tbody', null, rows)),
          wiz.busy ? h('dm-progress', { indeterminate: true, label: wiz.progress ? t('import.progress', { rows: i18n.formatNumber(wiz.progress.rows) }) : t('import.running') }) : null,
          said(),
          h('div', { class: 'dm-row' }, ui.button({ title: t('tip.import.back.options'), label: t('common.back'), icon: 'chevron-left', disabled: wiz.busy, onClick: () => { wiz.step = 'options'; render(); } }), importBtn));
      }

      /** What was fetched, in the dataset's own terms: pages, pictures and nodes rather than rows and columns. */
      function doneText(m) {
        if (!kinds.isCollection(m)) return t('import.done', { name: m.name, rows: i18n.formatNumber(m.rowCount), cols: m.columnCount });
        return t('import.done.kind', { name: m.name, summary: kinds.summary(m) });
      }
      /**
       * What a raster's import left out, one line each with its words (data/raster importFiles): a refused file says what to do, and
       * the files over the number a raster holds are named together.
       * @returns {string[]}
       */
      function leftOut(m) {
        const list = m && m.raster && Array.isArray(m.raster.skipped) ? m.raster.skipped.filter(Boolean) : [];
        const many = list.filter((s) => s.code === 'many');
        const lines = list.filter((s) => s.code !== 'many').map((s) => (String(s.error).includes(String(s.name)) ? String(s.error) : `${s.name}: ${s.error}`));
        if (many.length) lines.push(`${many[0].error} ${many.slice(0, 8).map((s) => s.name).join(', ')}${many.length > 8 ? ' …' : ''}`);
        return lines;
      }
      /** The lines of `leftOut` under a result, or nothing. */
      function leftOutNode(m) {
        const lines = leftOut(m);
        return lines.length ? h('div', { class: 'dm-stack-xs', 'data-import-skipped': '' }, h('p', { class: 'dm-help dm-small', text: t('raster.skipped.done') }), lines.map((line) => h('p', { class: 'dm-warn dm-small', text: line }))) : null;
      }
      /** What an import says of its values (io/import notesOf): the zone of the times, and what the chosen types could not hold. */
      const notesOf = (m) => { const lost = heightsLostText(m); return ((m && m.importNotes) || []).concat(lost ? [{ kind: 'warn', text: lost }] : []); };
      /** That the heights of a file too large to be kept cannot be measured afterwards, '' when none is. @param {any} m */
      function heightsLostText(m) { const names = kinds.heightsLost(m); return names.length ? t('raster.heights.lost', { names: i18n.listOf(names, 5), max: i18n.formatBytes(kinds.RASTER_KEEP.file), total: i18n.formatBytes(kinds.RASTER_KEEP.total) }) : ''; }
      function logNotes(m) { for (const n of notesOf(m)) shell.log(n.text, n.kind); }
      const notesNode = (m) => (notesOf(m).length ? h('div', { class: 'dm-stack-xs', 'data-import-notes': '' }, notesOf(m).map((n) => h('p', { class: (n.kind === 'warn' ? 'dm-warn' : 'dm-help') + ' dm-small', text: n.text }))) : null);
      /** That the pictures on a model's surfaces went with it, and are no images of their own. @param {string[]} names */
      const picturesText = (names) => t('import.pictures.with', { names: i18n.listOf(names, 5) });
      /** The files one dataset was made of, when they are several: its name says how many, not which (P-1677). @param {any} m */
      function filesText(m) {
        const names = ((m && m.source && m.source.files) || []).map((/** @type {any} */ f) => f.name).filter(Boolean);
        return names.length > 1 ? t('import.done.files', { names: i18n.listOf(names, 20) }) : '';
      }
      const filesNode = (m) => (filesText(m) ? h('p', { class: 'dm-help dm-small', 'data-import-files': '', text: filesText(m) }) : null);
      /** The datasets an import made beside its own (an IFCX file's point cloud, P-256), or why one was not made. */
      function logAlso(m) { if (filesText(m)) shell.log(filesText(m), 'ok'); for (const x of (m && m.also) || []) shell.log(doneText(x), 'ok'); if (m && m.alsoPictures) shell.log(picturesText(m.alsoPictures), 'ok'); if (m && m.alsoFailed) shell.log(m.alsoFailed, 'warn'); }
      const alsoNode = (m) => (m && (m.also || m.alsoPictures || m.alsoFailed) ? h('div', { class: 'dm-stack-xs', 'data-import-also': '' }, (m.also || []).map((x) => h('p', { class: 'dm-help dm-small', text: doneText(x) })), m.alsoPictures ? h('p', { class: 'dm-help dm-small', text: picturesText(m.alsoPictures) }) : null, m.alsoFailed ? h('p', { class: 'dm-warn dm-small', text: m.alsoFailed }) : null) : null);
      /** The outcome of a model's choices in the log (ui/import/model-intake-form). */
      function logIntake(m) { if (m && m.intake) for (const l of D.require('ui/import/model-intake-form').lines(m.intake)) shell.log(l.text, l.kind); }
      /** An IFC file as a part of a model of the workspace, or a model of its own (ui/import/model-part, P-89). */
      const partField = () => D.require('ui/import/model-part').field({ choice: intakeChoice(), datasets: store.get().datasets });
      async function joinPart(m) {
        const joined = await D.require('ui/import/model-part').join(m, intakeChoice().part, store.get().datasets);
        if (joined) shell.log(joined.text, joined.kind);
        return joined;
      }
      const partResult = (joined) => D.require('ui/import/model-part').result(joined, (id) => { D.require('data/open-in').open({ store, shell }, id); });
      const intakeResult = (m) => (m && m.intake ? D.require('ui/import/model-intake-form').result(m, { check: () => { store.set({ selectedId: m.id, openModelDefects: { datasetId: m.id } }); shell.activate('kontrollera'); } }) : null);
      /** The way on from an import: read, look at, or work in the table (a kind whose own views the tier hides opens as a table). */
      function openAfter(m) {
        const own = kinds.shown(m) ? kinds.lookOf(m).open : null;
        return own ? { label: t(own.label), icon: own.icon } : { label: t('import.open.bearbeta'), icon: 'pencil' };
      }
      /**
       * A dataset fetched from an address remembers it (`source.url`), and a GitHub file its repository, branch, path and blob,
       * so that a proposal on GitHub goes to the same file and merges against what was fetched. Its import has succeeded either way.
       * The licence that a link's host told goes into the description. @param {string} id @param {{url: string, file: File, license?: {name: string, url: string}|null}} fetched
       */
      async function rememberAddress(id, fetched) {
        try {
          const add = await D.require('io/url-import').sourceOf(fetched.url, new Uint8Array(await fetched.file.arrayBuffer()));
          const meta = await services.datasets.get(id);
          const l = fetched.license; const said = l ? `${t('api.license')}: ${l.name}${l.url ? ` (${l.url})` : ''}` : '';
          await services.datasets.updateMeta(id, Object.assign({ source: Object.assign({}, (meta && meta.source) || {}, add, l ? { license: l.name } : {}) }, said ? { description: [meta && meta.description, said].filter(Boolean).join('\n') } : {}));
        } catch (err) { D.log('import', 'the address not remembered', err); }
      }
      async function runImport() {
        if (wiz.busy) return;
        // A choice of how the file is read changed a moment ago: the file is read again with it first, or the columns would be those of the reading before.
        if (previewTimer) {
          clearTimeout(previewTimer); previewTimer = 0; wiz.busy = true; const turn = previews;
          await runPreview(); if (previews === turn || !wiz.preview) wiz.busy = false; if (previews === turn || wiz.busy || wiz.error || !wiz.preview) return;
        }
        wiz.busy = true; wiz.importing = true; wiz.error = ''; wiz.progress = null; render();
        const t0 = performance.now();
        try {
          const opts = cleanOptions();
          if (wiz.handle) opts.linked = true;
          if (takesIn(wiz.preview)) opts.intake = D.require('ui/import/model-intake-form').chosen(intakeChoice());
          if (wiz.pasted && wiz.file) opts.pasted = true;
          const reproject = wiz.preview ? fileSense.reprojectOption(wiz.preview, wiz.answers) : null;
          if (reproject) opts.reproject = reproject;
          const specs = wiz.specs.map((s) => ({ name: s.name, type: s.type, include: s.include !== false, decimal: s.decimal, label: s.label || s.name, asked: !!s.asked }));
          if (specs.length && !specs.some((s) => s.include)) throw new Error(t('import.err.nonetaken'));
          // Two columns given the same name are told apart by a number.
          const taken = new Set(specs.map((s) => s.label)); const given = new Set();
          for (const s of specs.filter((x) => x.include)) {
            const label = s.label;
            for (let n = 2; given.has(s.label) || (s.label !== label && taken.has(s.label)); n++) s.label = `${label} (${n})`;
            given.add(s.label);
          }
          // Large delimited files are streamed; the progress callback shows the rows read so far.
          const onProgress = (p) => { wiz.progress = p; render(); };
          const meta = wiz.files.length > 1 ? await services.importer.runFiles(wiz.files, opts, wiz.name, onProgress)
            : wiz.file ? await services.importer.run(wiz.file, opts, specs, wiz.name, onProgress) : await services.importer.runText(wiz.text, opts, specs, wiz.name);
          if (wiz.handle && !kinds.of(meta).computed) await linked.link(meta.id, wiz.handle);
          if (wiz.fetched && wiz.fetched.file === wiz.file && !wiz.files.length) await rememberAddress(meta.id, wiz.fetched);
          const network = wiz.answers.graph ? fileSense.questions(wiz.preview).find((q) => q.id === 'graph') : null;
          const result = network ? Object.assign({}, await fileSense.toGraph(meta, network.params), { importNotes: meta.importNotes }) : meta;
          wiz.joined = takesIn(wiz.preview) ? await joinPart(result) : null; intakeChoice().part = '';
          wiz.result = result; wiz.step = 'done';
          shell.log(doneText(result) + ` (${Math.round(performance.now() - t0)} ms)`, 'ok');
          logAlso(result); logNotes(result);
          for (const line of leftOut(result)) shell.log(line, 'warn');
          logIntake(result);
          ui.toast.show(doneText(result), { kind: 'ok' });
          if (wiz.asModel && result.model && result.model.format === 'dxf') await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/drawing-model').make({ ui, shell, store }, result.id));
        } catch (err) {
          wiz.error = errorText(err); wiz.again = { error: wiz.error, run: () => runImport() };
          shell.log(t('import.error', { message: wiz.error }), 'error');
          // A file that did not come in whole can be read again at once, with the same choices.
          if (err && err.code === 'model.part') { const own = wiz; ui.toast.show(wiz.error, { kind: 'warn', timeout: 0, action: { label: t('modelwhole.retry'), onClick: () => { if (wiz === own) void runImport(); } } }); }
        }
        wiz.busy = false; wiz.importing = false; render();
        // Imported: the way to what came in has the focus, as Importera went with its page.
        const at = document.activeElement;
        const next = wiz.step === 'done' && slots && (!at || at === document.body || at === slots.center) ? /** @type {HTMLElement|null} */ (slots.center.querySelector('.dm-success button')) : null;
        if (next) next.focus({ preventScroll: true });
      }

      /** Whether a PDF is more likely a drawing than a text: few words on each page. @param {any} m */
      const looksDrawn = (m) => { const docs = m.kind === 'document' && Array.isArray(m.documents) ? m.documents : []; return docs.length > 0 && docs.every((/** @type {any} */ d) => /\.pdf$/i.test(d.name || '') && Number(d.words) <= 250 * (Number(d.pages) || 1)); };
      /**
       * Vad vill du göra? (P-2397): what a table or a building model is mostly brought in for, one press away; the first is to look at
       * it. The actions are Bearbeta's own, run there. Other kinds have the way to their own view.
       * @param {any} m @returns {HTMLElement[]}
       */
      function wayOn(m) {
        const look = () => D.require('data/open-in').open({ store, shell }, m.id, undefined, 'look');
        const inBearbeta = (/** @type {string} */ command) => async () => { await look(); await ctx.viewCommand.bearbeta(command); };
        const first = (/** @type {string|null} */ label) => ui.button(Object.assign(openAfter(m), label ? { label: t(label) } : {}, { variant: 'primary', 'data-way-on': 'look', onClick: look }));
        const more = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {() => any} */ onClick) => ui.button({ label: t('import.then.' + id), icon, title: t('import.then.' + id + '.tip'), 'data-way-on': id, onClick });
        const epd = m.source && m.source.format === 'epd'; const table = (m.kind || 'table') === 'table'; const model = m.kind === 'model' && kinds.shown(m);
        // A product's environmental figures are first of all laid on a material (P-2444); its table is the other way.
        const ways = epd ? [ui.button({ label: t('epd.lay'), icon: 'box', variant: 'primary', title: t('epd.lay.tip'), 'data-epd-open': '', onClick: () => D.ensure(['epd'], () => D.require('ui/import/epd-dialog').open(ctx, m)).catch((/** @type {any} */ err) => shell.partFailed(err)) }), ui.button(Object.assign(openAfter(m), { label: t('import.then.table'), 'data-way-on': 'look', onClick: look }))]
          : table ? [first('import.then.table'), more('sum', 'table', inBearbeta('op:aggregate')),
          more('chart', 'chart-column', () => { store.set({ selectedId: m.id, openNewChart: m.id }); return shell.activate('visualisera'); }), more('join', 'link', inBearbeta('op:join'))]
          : model ? [first('import.then.model'), more('measure', 'ruler', inBearbeta('model-tool:measure')),
            kinds.isDxf(m) || (m.model || {}).geometry === 'mesh' ? null : more('drawing', 'file-output', () => { store.set({ selectedId: m.id, openModelDrawings: { datasetId: m.id } }); return shell.activate('visualisera'); })]
            : [first(null), looksDrawn(m) ? ui.button({ label: t('dxf.model.make'), icon: 'box', title: t('rita.start.drawing.what'), 'data-way-on': 'model', onClick: () => D.ensure(['bearbeta'], () => D.require('ui/bearbeta/drawing-model').make({ ui, shell, store }, m.id)).catch((/** @type {any} */ err) => shell.partFailed(err)) }) : null];
        return [ways.filter(Boolean).length > 1 ? h('h3', { text: t('import.then') }) : null, h('div', { class: 'dm-row-wrap', 'data-ways-on': '' }, ways)].filter(Boolean);
      }
      function stepDone() {
        if (wiz.results) {
          const open = (m) => { D.require('data/open-in').open({ store, shell }, m.id); }; const unread = wiz.results.filter((r) => !r.meta && !r.own).length;
          return h('div', { class: (unread === wiz.results.length ? 'dm-warn' : 'dm-success') + ' dm-stack', 'data-import-unread': String(unread) },
            h('h2', null, ui.icon('circle-check', 20), ' ', t('import.sort.done', { n: i18n.formatNumber(wiz.results.filter((r) => r.meta || r.own).length) }), unread ? ' ' + t('import.sort.unread', { n: unread }) : ''),
            wiz.results.map((r) => (r.own ? h('div', { class: 'dm-stack-xs', 'data-import-own': r.own.kind }, h('div', { class: 'dm-row' }, h('span', { class: 'dm-list-main dm-truncate', text: r.done.text }), r.done.open ? ui.button({ title: t('tip.import.show'), label: t('viz.gallery.open'), size: 'sm', onClick: r.done.open }) : null), r.done.left ? h('p', { class: 'dm-help dm-small', text: r.done.left }) : null) : r.meta
              ? h('div', { class: 'dm-stack-xs' }, h('div', { class: 'dm-row' }, h('span', { class: 'dm-grow dm-truncate', title: doneText(r.meta), text: doneText(r.meta) }), ui.button(Object.assign(openAfter(r.meta), { size: 'sm', onClick: () => open(r.meta) }))), filesNode(r.meta), alsoNode(r.meta), notesNode(r.meta), leftOutNode(r.meta), intakeResult(r.meta))
              : h('p', { class: 'dm-error dm-small', text: `${r.group.files[0].name}: ${r.error}` }))),
            wiz.results.map((r) => partResult(r.joined)),
            h('div', { class: 'dm-row' }, ui.button({ title: t('tip.import.another'), label: t('import.another'), icon: 'plus', onClick: restart })));
        }
        const m = wiz.result;
        return h('div', { class: 'dm-success' },
          h('h2', null, ui.icon('circle-check', 20), ' ', doneText(m)),
          filesNode(m), alsoNode(m), notesNode(m), leftOutNode(m), intakeResult(m), partResult(wiz.joined),
          ...wayOn(m),
          h('div', { class: 'dm-row' }, ui.button({ title: t('tip.import.another'), label: t('import.another'), icon: 'plus', onClick: restart })));
      }

      // ---- right ----
      /**
       * The inspector as sections (ui/pane-sections, B-154): the file, the project or the choices read from them; a source's page
       * has one short line whose tip says what the page does (B-151), or the service's own sections (ui/api/api-view).
       */
      function renderRight() {
        if (source === 'mobile') return;
        const inspect = (sections) => paneSections.render(slots.right, 'pane.right.inhamta', sections);
        const hintRight = (text, tip) => inspect([{ id: 'hint', content: paneSections.hint(text, tip) }]);
        if (source === 'examples' || source === 'samplemodels') { if (examplesUi) examplesUi.renderRight(slots.right); return; }
        if (source === 'boundaries' || source === 'geodata') { const key = { owngeodata: 'import.form.right', geoportal: 'geoportal.right', boundaries: 'boundaries.right' }[source === 'geodata' ? (geodataUi ? geodataUi.part() : '') : source] || 'geodata.ready.right'; hintRight(t(key + '.short'), t(key)); return; }
        if (source === 'apifile') { hintRight(t('apifile.right.short'), t('apifile.right')); return; }
        if (FAMILY_FORMS[source] || (source === 'database' && !viaBridge())) { const key = source === 'opencde' ? 'opencde.form.right' : 'import.form.right'; hintRight(t(key + '.short'), t(key)); return; }
        if (source === 'guides') { hintRight(t('guides.right')); return; }
        if (source.startsWith('api:')) { if (apiUi) apiUi.renderRight(slots.right); else inspect([]); return; }
        if (source === 'catalog') { hintRight(t('api.catalog.hint.short'), t('api.catalog.hint')); return; }
        if (viaBridge()) { hintRight(t(bridge.isConnected() ? 'bridge.help.connected' : 'bridge.help.short'), t('bridge.help')); return; }
        const items = [];
        if (wiz.project) {
          const p = wiz.project;
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('common.name'), value: p.file.name },
            p.project.title ? { label: t('document.title'), value: p.project.title } : null,
            p.project.version ? { label: t('import.project.version'), value: p.project.version } : null,
            p.project.crs ? { label: t('import.project.crs'), value: p.project.crs } : null,
            { label: t('map.layers'), value: `${p.plan.filter((i) => i.status === 'matched' || i.status === 'import').length} / ${p.plan.length}` },
          ].filter(Boolean);
          // What is taken from the project is the tip of its heading (B-151).
          inspect([{ id: 'project', title: t('import.project.title'), tip: t('import.project.help'), content: kv }]);
          return;
        }
        if (wiz.files.length > 1) {
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('import.files.count'), value: i18n.formatNumber(wiz.files.length) },
            { label: t('common.size'), value: i18n.formatBytes(wiz.files.reduce((n, f) => n + f.size, 0)) },
            { label: t('import.format'), value: t('import.format.' + wiz.options.format + '.short') },
          ];
          items.push({ id: 'file', title: t('import.step.file'), content: kv });
        } else if (wiz.file) {
          const kv = /** @type {any} */ (h('dm-kv'));
          kv.items = [
            { label: t('common.name'), value: wiz.file.name },
            { label: t('common.size'), value: i18n.formatBytes(wiz.file.size) },
            { label: t('common.type'), value: wiz.file.type || wiz.file.name.split('.').pop() },
            { label: t('common.updated'), value: wiz.file.lastModified ? i18n.formatDateTime(new Date(wiz.file.lastModified)) : '' },
          ];
          items.push({ id: 'file', title: t('import.step.file'), content: kv });
        }
        if (wiz.preview) {
          const kv2 = /** @type {any} */ (h('dm-kv'));
          const p = wiz.preview; const made = !p.columns.length && wiz.step === 'done' ? wiz.result : null;
          const columns = made ? made.columnCount : p.columns.length; const rows = made ? made.rowCount : p.totalRows;
          kv2.items = [
            { label: t('import.format'), value: formatName(p) },
            p.reader ? { label: t('import.r.reader'), value: `${p.reader} (${p.pkg})` } : null,
            p.encoding ? { label: t('import.encoding'), value: (encoding.ENCODINGS.find((e) => e.value === p.encoding) || { label: p.encoding }).label + (p.encodingDetected && p.encodingDetected.encoding === p.encoding ? t(p.encodingDetected.confidence === 'high' ? 'import.encoding.detected' : 'import.encoding.guess') : '') } : null,
            p.delimiter ? { label: t('import.delimiter'), value: describeDelimiter(p.delimiter) } : null,
            // R reads the file at the import, and its columns are known first then.
            columns ? { label: t('datasets.columns'), value: i18n.formatNumber(columns) } : null,
            rows !== undefined ? { label: t('datasets.rows'), value: i18n.formatNumber(rows) } : null,
            // A document: pages, words, title and author of the first file.
            p.document ? { label: t('document.pages'), value: i18n.formatNumber(p.document.pages || 1) } : null,
            p.document && p.document.words !== undefined ? { label: t('document.words'), value: i18n.formatNumber(p.document.words) } : null,
            p.document && p.document.title ? { label: t('document.title'), value: p.document.title } : null,
            p.document && p.document.author ? { label: t('document.author'), value: p.document.author } : null,
          ].filter(Boolean);
          items.push({ id: 'options', title: t('import.step.options'), content: kv2 });
        }
        if (!items.length) items.push({ id: 'hint', content: paneSections.hint(t('mode.inhamta.desc')) });
        inspect(items);
      }

      // The palette finds every source the tier shows, as the deep links do (#/inhamta/<id>).
      if (ctx.palette) {
        ctx.palette.register(() => GROUPS.flatMap((g) => g.items.filter(shownItem).map((item) => ({
          id: 'source:' + item.id, label: t(item.label), hint: subOf(item), group: t('palette.group.sources'), icon: item.icon, keywords: [t('mode.inhamta'), t(g.label)], words: item.id === 'file' ? formats.FORMATS.flatMap((f) => (f.name ? [f.name] : []).concat(f.ext)) : [],
          run: () => openSource(item.id),
        }))));
      }

      // The object panel is named Källor for screen readers (B-81.2); it shows no head (B-152).
      return { id: 'inhamta', leftTitle: 'import.sources', activate, deactivate, openSource, sourceGap, get bridgeView() { return bridgeUi; }, get mobileView() { return mobileUi; }, get sourceTree() { return leftTree; } };
    }
    return { createMode, GROUPS };
  });
})();
