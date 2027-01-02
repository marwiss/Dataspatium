// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Application shell: builds the fixed layout (top bar with the nine modes, object panel, workspace,
 * inspector, log drawer, the tool row at the bottom; the status at the top bar's right end, F587 a), owns the store and hands
 * each mode the same slots and services.
 *
 * Mode contract: { id, activate(slots), deactivate(), update?(state, changed) } created by
 * `createMode(ctx)` in src/ui/modes/*.js. The modes beyond the start are registered with `registerLazyMode` and created
 * when their group of scripts (src/boot.js) has loaded; `activate` and `openRoute` wait for it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/shell', ['ui/components', 'ui/base', 'ui/icons', 'ui/basic', 'ui/overlays', 'ui/theme', 'ui/state', 'ui/dataset-list', 'data/datasets', 'data/workspace', 'io/import', 'io/export', 'platform/files', 'platform/storage/idb', 'ui/command-palette', 'ui/course', 'data/selection', 'platform/tier', 'ui/menu', 'ui/tool-row', 'ui/datasets/folder-clash', 'data/left-open'], (_components, base, icons, basic, overlays, theme, stateMod, datasetList, datasets, workspace, importer, exporter, files, idb, paletteMod, courseMod, selectionMod, tier, menu, toolRowMod, folderClash, leftOpen) => {
    /** The dataset open in this tab, for a page loaded anew (sessionStorage). */
    const OPEN_KEY = 'dataspatium.open';
      const { h, t, i18n, replace } = base;
      const bringsFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
      /** Every mode, in order. */
      const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
      /** The modes shown in the tier in effect: Rita only from its own (platform/tier). Alt and a digit go to them in order, and Alt+0 to the tenth. */
      const shownModes = () => MODES.filter((id) => tier.shows('mode:' + id));
      /** The mode an address or a request leads to: Bearbeta for Rita in a tier without it. @param {string} id */
      const modeShown = (id) => (id === 'rita' && !tier.shows('mode:rita') ? 'bearbeta' : id);
      /** Inhämta's old links to what is no source (ui/modes/inhamta TO_HANTERA): the forms of Ny datamängd and the saved fetches. */
      const INHAMTA_TO_HANTERA = ['newmodel', 'newsite', 'newplan', 'newdetailplan', 'newgermanplan', 'newlayer', 'newtable', 'saved'];
      /** The address of the settings, which are no mode: #/installningar, and #/installningar/<setting>. */
      const SETTINGS = 'installningar';
      const MODE_ICONS = { inhamta: 'download', hantera: 'database', soka: 'text-search', rita: 'pen-tool', bearbeta: 'wand-sparkles', kontrollera: 'list-checks', analysera: 'terminal', visualisera: 'chart-column', exportera: 'file-output', dela: 'share-2' };
      /** The steps the top bar is fitted by (fitTopbar). */
      const FIT_LEVELS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
      const THEME_ICON = { auto: 'sun', light: 'sun', dark: 'moon' };
      const ENGINE_STATES = { idle: 'shell.engine.state.idle', starting: 'shell.engine.state.starting', ready: 'shell.engine.state.ready', busy: 'shell.engine.state.busy', error: 'shell.engine.state.error' };
      /** How long a page is held after what it waited for ended without a page, in ms. */
      const LET_GO = 3000;
      /** Settings keys for the panel widths set with the splitters. */
      const WIDTH_SETTINGS = { left: 'ui.panel.left', right: 'ui.panel.right', drawer: 'ui.panel.drawer' };
      /** And for a side panel the person has closed on a wide window (N1). */
      const CLOSED_SETTINGS = { left: 'ui.panel.left.closed', right: 'ui.panel.right.closed' };
      /** Below these widths a side panel is a sheet over the workspace instead of a column (shell.css). */
      const SHEET_BREAKPOINT = { right: '(max-width: 1099px)', left: '(max-width: 759px)' };

      /** What a notice counts, past and near; a count of none is not said. @param {{overdue: number, near: number}} got @param {string} key */
      const dueList = (got, key) => ['overdue', 'near'].filter((k) => got[k]).map((k) => t(`${key}.${k}`, { n: got[k] })).join(', ');

      class Shell {
        /** @param {HTMLElement} root */
        constructor(root) {
          this.root = root;
          this.modes = new Map();
          /** Modes whose scripts are a group loaded at first use: id → {group, module} (registerLazyMode). */
          this.lazyModes = new Map();
          /** The mode asked for last, and a lazy one on its way ({id, done}); a mode that loads late opens only if still wanted. */
          this.wanted = null;
          this.pending = null;
          this.active = null;
          this.store = stateMod.createStore({ mode: null, datasets: [], trash: [], selectedId: null, selectedIds: [], /** The row marked in the dataset shown, for every mode that shows it: {datasetId, rowid}. */ markedRow: null, status: 'saved', pendingCode: null, openChartId: null, lastRun: null, lastExport: null, pendingSearch: null, lastSearch: null, pendingDocument: null });
          D.require('ui/typing').within('shell', () => { const now = this.store.get(); return `${now.mode}|${now.selectedId}`; });
          this.ctx = {
            store: this.store,
            shell: this,
            services: { datasets, workspace, importer, exporter, files, idb },
            ui: Object.assign({ h, t, i18n, replace, icon: icons.icon, button: basic.button, datasetList }, overlays),
          };
          // Every mode's dataset tree is the same: check boxes on the store's selection, the tools above it and drag and drop
          // (ui/batch-actions, which the start loads after the shell).
          this.ctx.ui.datasetList = datasetList.withDefaults(() => (D.has('ui/batch-actions') ? D.require('ui/batch-actions').treeOptions(this.ctx) : {}));
          // Command palette (Ctrl+K): modes register their own commands through ctx.palette.register().
          this.palette = paletteMod.create(this);
          this.ctx.palette = this.palette;
          this.palette.register(() => this.builtinCommands());
          // What is done on an OpenCDE server, and the control plan (P-2435).
          this.palette.register(() => D.require('ui/datasets/server-commands').list(this.ctx));
          // The handbook's documents (ui/help, the group 'help'), loaded when the palette first opens.
          this.palette.register(() => D.ensure(['help'], () => D.require('ui/help').commands()));
          // The modes not yet used add their commands when created: the first opening loads their groups, and the open
          // palette lists the commands as they come.
          this.palette.register(() => {
            const missing = Array.from(this.lazyModes.keys()).filter((id) => !this.modes.has(id) && modeShown(id) === id);
            if (missing.length) Promise.all(missing.map((id) => this.loadMode(id))).then(() => this.palette.refresh()).catch((err) => D.log('shell', 'modes for the palette', err));
            return [];
          });
          // Beginner's course (Grundkurs): opened from the first page of an empty workspace, from the help dialog and the palette.
          this.course = courseMod.create(this);
          // Internet access is asked for per purpose the first time it is needed (platform/consent).
          D.require('platform/consent').setAsker((purpose, info) => this.askConsent(purpose, info));
          this.build();
          this.wasOnPage = this.root.isConnected;
          this.store.subscribe((state, changed) => this.onState(state, changed));
          this.follow((fn) => datasets.subscribe(fn), (type, payload) => this.onDatasets(type, payload));
          this.follow((fn) => workspace.onFolder(fn), folderClash.watcher(this));
          // A shell that is not on the page has no keys: it would open its own palette beside the one on it.
          this.follow((fn) => document.addEventListener('keydown', fn), (e) => { if (this.root.isConnected) this.onKey(e); });
          // Files dropped beside a place for them: the browser would open them instead of the app, or in tabs of their own.
          this.follow((fn) => document.addEventListener('dragover', fn), (e) => { if (this.root.isConnected && !e.defaultPrevented && bringsFiles(e)) e.preventDefault(); });
          this.follow((fn) => document.addEventListener('drop', fn), (e) => { if (this.root.isConnected && !e.defaultPrevented && bringsFiles(e)) { e.preventDefault(); this.dropped(e.dataTransfer); } });
        }

        /** Files dropped anywhere: the place for files in sight takes them, else Inhämta does; none does under an open dialog. @param {DataTransfer} transfer */
        dropped(transfer) {
          const dialog = document.querySelector('dialog[open]');
          const zones = Array.from((dialog || this.el).querySelectorAll('dm-dropzone')).filter((z) => z.getClientRects().length);
          if (zones.length) { if (zones.length === 1 || this.store.get().mode === 'inhamta') /** @type {any} */ (zones[0]).take(transfer); return; }
          if (dialog) return;
          D.require('ui/dropzone').filesOf(transfer).then((files) => { if (files.length) { this.store.set({ pendingFiles: files }); this.activate('inhamta'); } }).catch((err) => D.log('shell', 'drop', err));
        }

        build() {
          this.slots = { left: h('div', { class: 'dm-pane-body' }), center: h('main', { class: 'dm-center', id: 'dm-center' }), right: h('div', { class: 'dm-pane-body' }) };
          this.modeNav = h('nav', { class: 'dm-modes', 'aria-label': t('shell.modes') });
          // Whether there are more modes to the side is seen at the edges of the row (fitTopbar), as the modes scroll under them.
          this.modeFrame = h('div', { class: 'dm-modes-frame' }, h('span', { class: 'dm-modes-more', 'data-side': 'start', 'aria-hidden': 'true' }, icons.icon('chevron-left', 16)), this.modeNav, h('span', { class: 'dm-modes-more', 'data-side': 'end', 'aria-hidden': 'true' }, icons.icon('chevron-right', 16)));
          this.modeNav.addEventListener('scroll', () => this.markMore(), { passive: true });
          this.drawModes();
          this.langBtn = basic.button({ label: t('lang.title') + ': ' + (i18n.LANGUAGES.find((l) => l.code === i18n.language()) || { label: '' }).label, icon: 'languages', 'icon-only': true, variant: 'ghost', 'data-topbar-language': '', onClick: () => this.chooseLanguage() });
          this.logList = h('ul', { class: 'dm-log', 'aria-live': 'polite', 'data-empty': t('shell.log.empty') });
          overlays.toast.keptBy((/** @type {string} */ text, /** @type {string} */ kind) => this.logOnce(text, kind));
          this.slots.center.setAttribute('tabindex', '-1');
          // The right end of the top bar (F587 a): the save state, the activity, the notices, the assistant, the panels and the
          // global controls, as symbols with tips; there is no status bar.
          // The save state: a symbol always in view, its text in the tip and for screen readers.
          this.statusEl = h('span', { class: 'dm-tb-save', role: 'status', 'data-state': 'saved', 'data-tip': t('shell.status.saved') }, icons.icon('circle-check', 16), h('span', { class: 'dm-visually-hidden', text: t('shell.status.saved') }));
          // The activity: the network's own mark, always in view (no traffic without the user's knowledge, rule 7), and a dot while an
          // engine, a load or a flow is at work; its panel lists the network, R and Python, the load with Avbryt, the flow with Stoppa
          // and the log.
          this.netMark = h('span', { class: 'dm-tb-net', 'data-net': 'idle', 'data-tip': t('shell.net.idle') }, icons.icon('globe', 14));
          this.activityBtn = h('button', { type: 'button', class: 'dm-tb-btn dm-tb-activity', 'data-activity': 'idle', 'aria-label': t('shell.activity') + ': ' + t('shell.net.idle'), 'data-tip': t('shell.activity.hint') },
            this.netMark, icons.icon('activity', 16), h('span', { class: 'dm-tb-dot', 'aria-hidden': 'true' }));
          const row = (attrs, ...kids) => h('button', Object.assign({ type: 'button', class: 'dm-pop-row' }, attrs), ...kids);
          const dot = () => h('span', { class: 'dm-tb-dot-inline', 'aria-hidden': 'true' });
          this.netEl = h('div', { class: 'dm-pop-row dm-pop-info', 'data-net': 'idle' }, icons.icon('globe', 16), h('span', { text: t('shell.net.idle') }));
          // One row per engine, which opens Analysera; Python's is shown once it has been started (a component fetched on demand).
          const engineRow = () => row({ 'data-engine': 'idle', title: t('shell.engine.hint'), onclick: () => { this.activityPop.close(false); this.activate('analysera'); } }, dot(), h('span', { text: '' }));
          this.engineEls = { r: engineRow(), python: engineRow(), ai: engineRow() }; // ai: the session of an AI's code, while there is one (data/ai-engines)
          this.engineEl = this.engineEls.r;
          this.engineEls.python.hidden = true; this.engineEls.ai.hidden = true;
          // Big assets loading: the bar, the text (the children's order is read by tests) and Avbryt for a download.
          this.loadingEl = h('div', { class: 'dm-pop-row dm-pop-info dm-pop-loading', hidden: true, 'data-loading': '', title: t('shell.loading.hint') }, h('dm-progress', { indeterminate: '' }), h('span', { text: '' }),
            basic.button({ label: t('shell.loading.abort'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-loading-abort': '', onClick: () => { if (D.downloads) D.downloads.abortAll(); } }));
          this.flowEl = row({ class: 'dm-pop-row dm-tb-flow', hidden: true, 'aria-label': t('shell.flow.hint'), title: t('shell.flow.hint'), onclick: () => { this.activityPop.close(false); this.openFlows('flows'); } }, icons.icon('play', 16), h('span'));
          // Stoppa: the flow stops before its next step or round (decision F33 b).
          this.flowStopEl = row({ class: 'dm-pop-row dm-tb-flow dm-tb-flow-stop', hidden: true, title: t('flows.cancel.hint'), onclick: () => D.ensure(['flows'], () => D.require('data/flows').cancel()) }, icons.icon('octagon-x', 16), h('span', { text: t('flows.cancel') }));
          const went = (id, icon, label, run) => row({ hidden: true, 'data-topbar-away': id, title: label, onclick: () => { this.activityPop.close(false); run(); } }, icons.icon(icon, 16), h('span', { text: label }));
          this.paletteRow = went('palette', 'search', t('palette.open'), () => this.palette.open());
          this.assistantRow = went('assistant', 'sparkles', t('assistant.open'), () => this.openAssistant());
          this.activityPanel = h('div', { class: 'dm-tb-panel' }, this.paletteRow, this.assistantRow, this.netEl, this.engineEls.r, this.engineEls.python, this.engineEls.ai, this.loadingEl, this.flowEl, this.flowStopEl,
            h('div', { class: 'dm-pop-sep', role: 'separator' }),
            row({ 'data-shell-log': '', title: t('shell.toggle.drawer'), onclick: () => { this.activityPop.close(false); this.toggle('drawer'); } }, icons.icon('panel-bottom', 16), h('span', { text: t('shell.log') })));
          this.activityPop = menu.popover(this.activityBtn, this.activityPanel, { label: t('shell.activity') });
          // The notices: a symbol with their number, shown only when there is something; one row per kind, doing what it did before.
          this.noticeCount = h('span', { class: 'dm-tb-count', 'aria-hidden': 'true', text: '' });
          this.noticeBtn = h('button', { type: 'button', class: 'dm-tb-btn dm-tb-notices', hidden: true, 'aria-label': t('shell.notices'), title: t('shell.notices.hint') }, icons.icon('message-square', 16), this.noticeCount);
          this.notices = { comments: 0, watches: 0, controls: 0, logbook: 0, servers: 0, remote: 0 };
          this.commentsEl = row({ class: 'dm-pop-row dm-tb-comments', hidden: true, title: t('shell.comments.hint'), onclick: () => { this.noticePop.close(false); this.openUnread(); } }, icons.icon('message-square', 16), h('span'));
          this.watchEl = row({ class: 'dm-pop-row dm-tb-watch', hidden: true, title: t('shell.watch.hint'), onclick: () => { this.noticePop.close(false); this.openFlows('watches'); } }, icons.icon('eye', 16), h('span'));
          // The control plans' days (P-389, data/control-due): past or near; opens the plan with the earliest one.
          this.dueEl = row({ class: 'dm-pop-row dm-tb-due', hidden: true, title: t('shell.due.hint'), onclick: () => { this.noticePop.close(false); this.openDue(); } }, icons.icon('list-checks', 16), h('span'));
          // The logbooks' days (P-2004, data/log-due): upkeep, warranties, documents that end and the ventilation control; opens the earliest.
          this.logDueEl = row({ class: 'dm-pop-row dm-tb-logdue', hidden: true, title: t('shell.logdue.hint'), onclick: () => { this.noticePop.close(false); this.openLogDue(); } }, icons.icon('book-open', 16), h('span'));
          // A new version or an answer on a server the person has asked to be told about (data/server-watch); opens the page Servrar.
          this.serverEl = row({ class: 'dm-pop-row dm-tb-server', hidden: true, title: t('shell.server.hint'), onclick: () => { this.noticePop.close(false); this.activate('hantera'); this.store.set({ selectedId: '__servers' }); } }, icons.icon('network', 16), h('span'));
          // Styrning utifrån (F30 a): shown while programs on the computer may run commands through the bridge; opens the settings.
          this.remoteEl = row({ class: 'dm-pop-row dm-tb-remote', hidden: true, title: t('remote.sb.hint'), onclick: () => { this.noticePop.close(false); this.openSetting('network'); } }, icons.icon('terminal', 16), h('span', { text: t('shell.remote') }));
          this.noticePanel = h('div', { class: 'dm-tb-panel' }, this.commentsEl, this.watchEl, this.dueEl, this.logDueEl, this.serverEl, this.remoteEl);
          this.noticePop = menu.popover(this.noticeBtn, this.noticePanel, { label: t('shell.notices') });
          // AI-assistent (F35 a): the AI that works with the app's commands, in a floating panel in every mode.
          this.assistantEl = basic.button({ label: t('assistant.open'), title: t('assistant.open.hint'), icon: 'sparkles', 'icon-only': true, variant: 'ghost', class: 'dm-tb-assistant', hidden: !tier.shows('status:assistant'), onClick: () => this.openAssistant() });
          // The panels are shown and hidden from the top bar at every width; under the breakpoints they open the sheets.
          this.panelToggles = {
            left: basic.button({ label: t('shell.toggle.left'), icon: 'panel-left', 'icon-only': true, variant: 'ghost', pressed: 'true', 'data-panel-toggle': 'left', onClick: () => this.toggle('left') }),
            right: basic.button({ label: t('shell.toggle.right'), icon: 'panel-right', 'icon-only': true, variant: 'ghost', pressed: 'true', 'data-panel-toggle': 'right', onClick: () => this.toggle('right') }),
          };
          // The language and the settings stand at the end at every width (B-464), and so does the help (F692 a). When the bar is short of room (fitTopbar) the
          // assistant and last of all the palette go into the activity's panel, where their rows are shown only then.
          this.paletteBtn = basic.button({ label: t('palette.open'), icon: 'search', 'icon-only': true, variant: 'ghost', class: 'dm-tb-palette', onClick: () => this.palette.open() });
          this.helpBtn = basic.button({ label: t('shell.help'), icon: 'circle-help', 'icon-only': true, variant: 'ghost', onClick: () => this.showHelp() });
          this.settingsBtn = basic.button({ label: t('shell.settings'), icon: 'settings', 'icon-only': true, variant: 'ghost', 'data-topbar-settings': '', onClick: () => this.openSettings() });
          // Urval: in a slim foot under the object panel, shown only while there is a selection.
          this.selectionEl = h('button', { type: 'button', class: 'dm-pane-selection', hidden: true, 'aria-label': t('selection.status.hint'), title: t('selection.status.hint'), onclick: () => this.selectionMenu() }, icons.icon('list-checks', 14), h('span'));
          this.selectionFoot = h('div', { class: 'dm-pane-foot', hidden: true, 'data-pane-foot': 'left' }, this.selectionEl);
          // The side panels have no heads (B-152): their names are the asides' accessible names. Shown as sheets they get a close
          // button in their top corner, for touch.
          const sheetClose = (side) => basic.button({ label: t('shell.sheet.close'), title: t('shell.sheet.close'), icon: 'x', 'icon-only': true, variant: 'ghost', class: 'dm-sheet-close', 'data-sheet-close': side, onClick: () => this.closeSheet(side) });
          this.follow((fn) => selectionMod.subscribe(fn), (s) => this.showSelection(s));
          this.setEngine('r', 'idle');
          this.setEngine('python', 'idle');
          this.setEngine('ai', 'idle'); // hidden until an AI's code runs, and named all the same
          // The tool row at the bottom, in the window's full width (F588 a): the active view's bar, docked or floating (B-149).
          this.toolRow = toolRowMod.create({ key: 'dataspatium.toolrow', watch: this.slots.center });
          this.el = h('div', { class: 'dm-shell', 'data-left': 'open', 'data-right': 'open', 'data-drawer': 'closed' },
            h('a', { class: 'dm-skip', href: '#dm-center', text: t('shell.skip'), onclick: (e) => { e.preventDefault(); this.slots.center.focus(); } }),
            (this.topbar = h('header', { class: 'dm-topbar' },
              h('div', { class: 'dm-brand' }, icons.icon('dataspatium', 18), h('span', { class: 'dm-brand-name', text: t('app.name') }), h('span', { class: 'dm-brand-version', 'data-app-version': D.version, text: D.version })),
              this.modeFrame,
              h('div', { class: 'dm-topbar-right' },
                this.statusEl,
                h('div', { class: 'dm-tb-pop' }, this.activityBtn, this.activityPanel),
                h('div', { class: 'dm-tb-pop' }, this.noticeBtn, this.noticePanel),
                this.assistantEl,
                h('span', { class: 'dm-tb-sep', 'aria-hidden': 'true' }),
                this.panelToggles.left,
                this.panelToggles.right,
                h('span', { class: 'dm-tb-sep', 'aria-hidden': 'true' }),
                this.paletteBtn,
                this.helpBtn,
                this.langBtn,
                this.settingsBtn))),
            (this.leftAside = h('aside', { class: 'dm-left', 'aria-label': t('shell.datasets') }, sheetClose('left'), this.slots.left, this.selectionFoot, h('dm-splitter', { for: 'left' }))),
            this.slots.center,
            (this.rightAside = h('aside', { class: 'dm-right', 'aria-label': t('shell.inspector') }, h('dm-splitter', { for: 'right' }), sheetClose('right'), this.slots.right)),
            h('section', { class: 'dm-drawer', 'aria-label': t('shell.drawer') },
              h('dm-splitter', { for: 'drawer' }),
              h('div', { class: 'dm-drawer-head' }, this.logTabs = /** @type {any} */ (h('dm-tabs', { 'aria-label': t('shell.drawer'), 'data-log-tabs': '' })), h('div', { class: 'dm-row' },
                (this.aiLogTools = h('div', { class: 'dm-row', hidden: true })),
                (this.eventTools = h('div', { class: 'dm-row' },
                basic.button({ label: t('common.copy'), title: t('shell.log.copy.tip'), icon: 'copy', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-log-copy': '', onClick: () => this.copyLog() }),
                basic.button({ label: t('shell.log.clear'), title: t('shell.log.clear.tip'), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-log-clear': '', onClick: () => replace(this.logList) }))),
                basic.button({ label: t('common.close'), title: t('common.close'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', onClick: () => this.toggle('drawer') }))),
              this.logList, (this.aiLogHost = h('div', { class: 'dm-ailog-host', hidden: true }))),
            this.toolRow.el);
          /** @type {any} */ (this.el).dmShell = this;
          this.logTabs.tabs = [{ id: 'events', label: t('shell.drawer.events'), hint: t('shell.drawer.events.tip') }, { id: 'ai', label: t('ailog.tab'), hint: t('ailog.tab.tip') }]; this.logTabs.active = 'events';
          this.logTabs.addEventListener('dm-change', (/** @type {any} */ e) => { this.logTab(e.detail.id).catch((err) => this.partFailed(err)); });
          // The panel buttons follow the panels, whoever opens or closes them (the sheets, Escape, a choice in the tree).
          new MutationObserver(() => this.syncPanelToggles()).observe(this.el, { attributes: true, attributeFilter: ['data-left', 'data-right'] });
          this.el.addEventListener('dm-resize', (e) => this.onPanelResize(/** @type {CustomEvent} */ (e).detail));
          /** The side panels that were hidden when the window was wide (turnPanel). @type {{left: boolean, right: boolean}} */
          this.hiddenWide = { left: false, right: false }; this.resting = false;
          // A side panel shown as a sheet closes when the workspace behind it is used or Escape is pressed; the
          // sheets start closed and the columns start open, following the window width.
          this.closeOnPress(this.slots.center);
          // A page held (holdView) answers nothing until another has taken its place.
          for (const el of [this.slots.center, this.slots.right]) toolRowMod.answersNot(el);
          // So do the view's own parts in the object panel (data-view-part), as long as the page is held; the datasets answer all the time (P-2065).
          toolRowMod.answersNot(this.slots.left, this.slots.center, '[data-view-part]');
          new MutationObserver(() => this.slots.center.removeAttribute('data-held')).observe(this.slots.center, { childList: true });
          /** Whether the browser's entry in front is the one Back takes to close a sheet (guardBack), and the address shown. */
          this.onGuard = !!(history.state && history.state.dmSheet); this.address = location.hash;
          /** The step back the shell is taking (goBack). @type {Promise<void>|null} */ this.going = null;
          window.addEventListener('popstate', (e) => this.popped(e));
          // A choice in the object panel's tree (ui/dataset-list: dm-choose) closes the panel when it is a sheet.
          this.slots.left.addEventListener('dm-choose', () => { if (this.el.getAttribute('data-left') === 'sheet') this.el.setAttribute('data-left', 'closed'); });
          this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeSheets(); });
          this.sheetBeforeCovered(this.slots.center);
          for (const side of ['left', 'right']) {
            const mq = matchMedia(SHEET_BREAKPOINT[side]);
            mq.addEventListener('change', () => this.turnPanel(/** @type {'left'|'right'} */ (side), mq.matches));
            if (mq.matches) this.el.setAttribute('data-' + side, 'closed');
          }
          // The engines are the group 'engines' (src/boot.js), loaded when one is first started: the activity follows them from then.
          D.groups.whenLoaded('recipes', () => this.follow((fn) => D.require('data/ai-engines').on(fn), (language, state) => this.setEngine('ai', language ? state : 'idle', language)));
          D.groups.whenLoaded('engines', () => {
            for (const [engine, name] of [['r', 'data/r-bridge'], ['python', 'data/python-bridge']]) {
              const bridge = D.require(name).bridge;
              this.setEngine(engine, bridge.state);
              this.follow((fn) => bridge.on(fn), (type, payload) => { if (type === 'state') this.setEngine(engine, payload.state); else if (type === 'rules') this.rulesFound(payload); });
            }
          });
          if (D.net && D.net.onActivity) this.follow((fn) => D.net.onActivity(fn), (active) => this.setNet(active));
          if (D.assets && D.assets.onProgress) this.follow((fn) => D.assets.onProgress(fn), (info, active) => this.showLoading(active));
          // Downloads over the network (components, and the app's files when served by a web server) redraw the same indicator.
          if (D.downloads && D.downloads.onChange) this.follow((fn) => D.downloads.onChange(fn), () => this.showLoading(D.assets && D.assets.loading ? D.assets.loading() : []));
          replace(this.root, this.el);
          this.syncPanelToggles();
          this.toolRow.place();
          // The top bar fits its parts to the window's width (the observer sees only the bar's own size, so fitting never loops).
          if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.fitTopbar()).observe(this.topbar);
          this.fitTopbar();
        }
        /**
         * Fit the top bar to its width (F587 a), a step at a time until the modes have their room:
         * 2 the app's name gives way to its symbol, 3 the lines between the buttons go, 4 the modes
         * stand closer, 5 they show their names only, so that a window of 1 280 px still names them all (P-1505), 6 the modes show
         * their icons only, with the text on the active one, 7 the active one its name only, 8 the AI assistant
         * goes into the activity's panel, which is what the longest name lacks on a tablet held upright (P-2387), 9 the active one its icon with the name small
         * under it, 10 the symbol goes, and last the palette, the way to everything for who does not know Ctrl+K (B-439), goes there too. The version stays at every width, so that a picture of the app always tells it.
         * Whatever still does not fit scrolls, and the row's edges say so. Under 1 100 px every mode has its name under its icon, on a row of
         * their own under the buttons (P-2401): there the steps are for the buttons alone, when they lack room beside the version. When the modes' own row is too long for its names
         * (a large text, a long language, a wide typeface) the names stand closer (dm-fit-modes-1) and then a little smaller (-2), if that shows
         * all ten; a phone's row is scrolled anyhow, so there they keep their size. Both are the same for every mode, so none moves when chosen.
         */
        fitTopbar() {
          const bar = this.topbar; const nav = this.modeNav;
          if (!bar || !bar.isConnected) return;
          for (const n of FIT_LEVELS) bar.classList.remove('dm-fit-' + n);
          const beyond = () => nav.scrollWidth > nav.clientWidth + 1;
          // With a row of their own for the modes the buttons are short of room when they no longer stand beside the version.
          const [brand, right] = ['.dm-brand', '.dm-topbar-right'].map((sel) => /** @type {Element} */ (bar.querySelector(sel))); const own = getComputedStyle(bar).flexWrap === 'wrap';
          const over = () => (own ? right.getBoundingClientRect().top >= brand.getBoundingClientRect().bottom - 1 : beyond());
          for (const n of FIT_LEVELS) { if (!over()) break; bar.classList.add('dm-fit-' + n); }
          bar.classList.remove('dm-fit-modes-1', 'dm-fit-modes-2');
          if (own && nav.children.length) {
            // In fractions of a pixel: scrollWidth is rounded, and differently by the engines.
            const long = () => nav.lastElementChild.getBoundingClientRect().right - nav.firstElementChild.getBoundingClientRect().left > nav.getBoundingClientRect().width + 0.5;
            for (const n of [1, 2]) if (long()) bar.classList.add('dm-fit-modes-' + n);
            if (long()) bar.classList.remove('dm-fit-modes-1', 'dm-fit-modes-2');
          }
          // The active mode in the middle when it lies at an edge or beyond, so that the ones beside it can be reached from it.
          const cur = nav.querySelector('[aria-current="page"]');
          if (cur && beyond()) {
            const nr = nav.getBoundingClientRect(); const cr = cur.getBoundingClientRect(); const edge = parseFloat(getComputedStyle(nav).scrollPaddingLeft) || 0;
            if (cr.left < nr.left + edge || cr.right > nr.right - edge) nav.scrollLeft += (cr.left + cr.right - nr.left - nr.right) / 2;
          }
          for (const [btn, line] of [[this.paletteBtn, this.paletteRow], [this.assistantEl, this.assistantRow]]) if (line) line.hidden = btn.hidden || btn.getClientRects().length > 0;
          this.markMore();
        }
        /** The edges of the modes' row beyond which there are more modes. */
        markMore() {
          const nav = this.modeNav; const left = nav.scrollWidth - nav.clientWidth - nav.scrollLeft;
          this.modeFrame.toggleAttribute('data-more-start', nav.scrollLeft > 1);
          this.modeFrame.toggleAttribute('data-more-end', left > 1);
        }

        /** Big assets loading (R, Python, three.js, pdf.js…): the activity names them, so a long first start is not a frozen app. */
        showLoading(active) {
          const el = this.loadingEl;
          if (!el) return;
          const bar = /** @type {any} */ (el.firstChild);
          const text = /** @type {HTMLElement} */ (el.children[1]);
          const abortBtn = /** @type {HTMLElement} */ (el.children[2]);
          const fmt = D.require('ui/i18n').formatBytes;
          const dl = D.downloads ? D.downloads.summary() : { count: 0 };
          if (dl.count) {
            // Over the network: what is being fetched, bytes of the total, the speed, and the time left at that speed.
            const known = dl.total > 0;
            text.textContent = D.downloads.describe(t, fmt);
            if (known) { bar.removeAttribute('indeterminate'); bar.setAttribute('value', String(Math.round((dl.received / dl.total) * 100))); } else bar.setAttribute('indeterminate', '');
            abortBtn.hidden = false;
            el.hidden = false;
            this.updateActivity();
            return;
          }
          const big = (active || []).filter((x) => (x.size || 0) >= 512 * 1024);
          if (!big.length) { el.hidden = true; this.updateActivity(); return; }
          const last = big[big.length - 1];
          const total = big.reduce((a, x) => a + (x.size || 0), 0);
          bar.setAttribute('indeterminate', '');
          text.textContent = t('shell.loading', { name: String(last.name).split('/')[0], size: fmt(total) });
          abortBtn.hidden = true;
          el.hidden = false;
          this.updateActivity();
        }
        /** Engine indicator in the activity panel: a dot coloured by state and the text "R redo". */
        setEngine(engine, state, language = 'python') {
          const el = this.engineEls && this.engineEls[engine];
          if (!el) return;
          el.setAttribute('data-engine', state);
          /** @type {HTMLElement} */ (el.lastChild).textContent = `${engine === 'ai' ? t('shell.engine.ai', { language: t('shell.engine.' + (language || 'python')) }) : t('shell.engine.' + engine)} ${t(ENGINE_STATES[state] || ENGINE_STATES.idle)}`;
          // Python appears once it has been started.
          if (engine !== 'r') el.hidden = state === 'idle';
          this.updateActivity();
        }

        /** The workspace's page in Hantera. '__workspace' is its id in the dataset list (WORKSPACE in ui/modes/hantera). */
        async openWorkspace() {
          await this.closeSettings();
          this.activate('hantera');
          this.store.set({ selectedId: '__workspace' });
          this.slots.center.focus({ preventScroll: true });
        }
        /**
         * Inställningar (ui/settings/page, P-3270) over the active mode, which stands as it was when they are closed. They are an entry in the
         * browser's history, so that Back closes them; a page loaded again there (another language) has them open again.
         */
        openSettings() {
          if (!this.settings) this.settings = this.showSettings().catch((err) => this.partFailed(err)).finally(() => { this.settings = null; this.settingsEl = null; });
          return this.settings;
        }
        async showSettings() {
          const page = await D.require('ui/settings/page').create(this.ctx);
          if (this.going) await this.going;
          if (this.leftPage()) { page.stop(); return; }
          this.closeSheets(); this.settingsEl = page.el; this.markSettings();
          const closed = overlays.dialog.open({ title: t('shell.settings'), body: page.el, size: 'lg', still: true, actions: [{ label: t('common.close'), value: true }] });
          // With fingers the field does not take the focus: the keyboard on the screen would lie over the rows.
          if (matchMedia('(pointer: coarse)').matches) /** @type {HTMLElement} */ (page.el.closest('dialog').querySelector('.dm-dialog-close button')).focus();
          await closed;
          page.stop(); this.settingsEl = null;
          if (this.onSettings()) await this.goBack();
          // Another country or other rules: the mode under them shows what holds now.
          if (page.changed()) this.redrawMode();
        }
        /** Whether the browser's entry in front is the one of the settings. */
        onSettings() { return !!(history.state && history.state.dmSettings); }
        markSettings() { try { if (!this.onSettings()) { history.pushState({ dmSettings: 1 }, ''); this.onGuard = false; } } catch (err) { D.log('shell', 'history', err); } }
        /** Close the settings, when they are open. @returns {Promise<any>} once the address is that of the mode again */
        closeSettings() {
          const dlg = this.settingsEl && this.settingsEl.closest('dialog'); if (!dlg) return Promise.resolve();
          dlg.dispatchEvent(new Event('cancel', { cancelable: true })); return this.settings || Promise.resolve();
        }
        /** A setting (`data-settings`, ui/settings/rows) folded out and in view, where it stands: among the settings or on the workspace's page. */
        openSetting(name) {
          const own = !D.require('ui/settings/page').ofWorkspace(name);
          if (own) this.openSettings(); else this.openWorkspace();
          const page = () => (own ? this.settingsEl : this.settingsEl ? null : this.slots.center);
          let frames = 0; let shown = /** @type {HTMLElement|null} */ (null); let acted = false;
          const stop = () => { acted = true; }; const EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart']; for (const x of EVENTS) addEventListener(x, stop, { capture: true, passive: true });
          // The page may be drawn again once the storage is counted, and what stands over the card may grow: it is followed for a second, until the person acts.
          const find = () => {
            const card = /** @type {any} */ (page()?.querySelector(`[data-settings="${name}"]`));
            if (card && card !== shown) { shown = card; if (card.reveal) card.reveal(); frames = Math.max(frames, 240); card.scrollIntoView({ block: 'start' }); card.tabIndex = -1; card.focus({ preventScroll: true }); at = card.getBoundingClientRect().top; } else if (card && Math.abs(card.getBoundingClientRect().top - at) > 1) { card.scrollIntoView({ block: 'start' }); at = card.getBoundingClientRect().top; }
            if (!acted && frames++ < 300) requestAnimationFrame(find); else for (const x of EVENTS) removeEventListener(x, stop, { capture: true });
          };
          let at = 0; requestAnimationFrame(find);
        }
        /** The left panel open, with a row of it in view and in focus. @param {string} selector @returns {HTMLElement|null} */
        showLeft(selector) {
          if (this.el.getAttribute('data-left') === 'closed') this.showPanel('left');
          const row = /** @type {HTMLElement|null} */ (this.slots.left.querySelector(selector)); if (!row) return null;
          const main = /** @type {HTMLElement} */ (row.querySelector('button') || row); row.scrollIntoView({ block: 'center' }); main.focus({ preventScroll: true }); return main;
        }
        /** Hantera's page for flows and watches. */
        openFlows(tab) {
          this.activate('hantera');
          this.store.set({ selectedId: '__flows', flowsTab: tab });
        }
        /** The mode switcher's buttons, when they are not those of the tier in effect. */
        drawModes() {
          const ids = shownModes(); const now = this.store.get().mode;
          if (String(Array.from(this.modeNav.children, (b) => b.getAttribute('data-mode'))) === String(ids)) return;
          replace(this.modeNav, ids.map((id, i) => h('button', {
            type: 'button', class: 'dm-mode-btn', 'data-mode': id, title: `${t('mode.' + id)} (Alt+${(i + 1) % 10})`, 'aria-current': now ? (id === now ? 'page' : 'false') : null, onclick: () => this.choose(id),
          }, icons.icon(MODE_ICONS[id], 16), h('span', { text: t('mode.' + id) }))));
        }
        /**
         * The tier changed (platform/tier): the top bar's items follow it, an open assistant closes when the tier no longer holds
         * it, and the active mode is drawn again, so that its entry points show what the tier now holds. A mode still loading draws with the new tier when
         * it opens. Nothing is loaded, no dataset changes, and the address stays as it is unless the mode went with the tier. A shell no longer on the page does nothing.
         */
        applyTier() {
          if (!this.root.isConnected) return;
          this.assistantEl.hidden = !tier.shows('status:assistant');
          this.drawModes();
          this.fitTopbar();
          if (!tier.shows('assistant') && D.has('ui/assistant')) { const open = D.require('ui/assistant').current(); if (open) open.panel.close(); }
          this.redrawMode();
        }
        /** The active mode drawn again, with its place and the focus kept. */
        redrawMode() {
          if (this.pending) return;
          const id = this.store.get().mode;
          if (!id || !this.modes.has(id)) return;
          const center = this.slots.center;
          // A page in a view's frame scrolls between its head and the tool row, any other the work area itself.
          const scroller = () => /** @type {HTMLElement} */ (center.querySelector(':scope > .dm-view-frame > .dm-view-body') || center);
          const top = scroller().scrollTop;
          const focused = /** @type {any} */ (document.activeElement);
          const inCenter = !!(focused && center.contains(focused));
          this.activate(id, { redraw: true });
          if (!top && !inCenter) return;
          // The modes draw asynchronously (Hantera's workspace awaits its cards): wait a few frames for the page, then put it back.
          let frames = 0;
          const settle = () => {
            if (this.store.get().mode !== id) return;
            if (!center.childElementCount && frames++ < 120) { requestAnimationFrame(settle); return; }
            scroller().scrollTop = top;
            if (inCenter && (!document.activeElement || document.activeElement === document.body)) center.focus({ preventScroll: true });
          };
          requestAnimationFrame(settle);
        }
        /** The floating AI assistant (ui/assistant, the group 'assistant'); one per page, kept while the app is open. */
        openAssistant() {
          return D.ensure(['assistant'], () => D.require('ui/assistant').open(this.ctx)).catch((err) => this.partFailed(err));
        }
        /** A group of scripts that did not load (src/boot.js), or another error: in the log and a toast, in words the user can act on. */
        partFailed(err) {
          const message = err && err.path ? t('shell.part.failed', { file: err.path }) : String((err && err.message) || err);
          this.log(message, 'error');
          // A group that did not load since a new version took over (src/boot.js): the page says so once, with Ladda om (src/app.js).
          if (err && err.stale) return;
          this.toast(message, { kind: 'error' });
        }
        /** What a flow is doing, in the activity panel and the log. */
        listenToFlows() {
          const watches = D.require('data/watches');
          // The flows are the group 'flows' (src/boot.js): their question and the activity are wired when it loads, whoever loads it.
          D.groups.whenLoaded('flows', () => this.wireFlows());
          // Styrning utifrån: the confirmation when it goes on, the approval of a writing command, the log line per command. The
          // approval is in the start list (ui/approve), so that it needs no group of a higher tier, nor a network for one.
          const remote = D.require('api/remote');
          remote.setAsker({
            confirm: () => overlays.dialog.confirm(...D.require('ui/careful').of('remote.on')),
            approve: (cmd, args, options) => D.require('ui/approve').approve(cmd, args, options),
            picture: (what) => D.ensure(['flows'], () => D.require('ui/picture-ask').ask(what)),
            connect: (what) => D.ensure(['relay'], () => D.require('ui/settings/relay').askClient(what)),
            ended: (text) => { this.log(text, 'warn'); this.toast(text, { kind: 'warn', timeout: 15000 }); },
            joined: (name) => this.toast(t('remote.joined', { name }), { kind: 'info', timeout: 15000 }),
            log: (text, kind) => this.log(text, kind),
          });
          // The app's commands from the person's Python and R (dm_run): the same approval.
          D.groups.whenLoaded('engines', () => this.wireCode());
          this.follow((fn) => remote.subscribe(fn), (s) => { this.remoteEl.hidden = !s.on; this.remoteEl.classList.toggle('dm-tb-remote-off', !s.connected || s.away); this.setNotice('remote', s.on ? 1 : 0); });
          const showWatches = async () => {
            const n = (await watches.pending()).length;
            this.watchEl.hidden = !n;
            this.watchEl.lastChild.textContent = t('shell.watch.new', { n });
            this.setNotice('watches', n);
          };
          this.follow((fn) => watches.subscribe(fn), showWatches);
          showWatches();
          this.follow((fn) => D.require('data/control-due').subscribe(fn), () => { void this.showDue(); });
          this.follow((fn) => D.require('data/log-due').subscribe(fn), () => { void this.showLogDue(); });
          this.follow((fn) => document.addEventListener('visibilitychange', fn), () => { if (!document.hidden) { void this.showDue(); void this.showLogDue(); } });
          void this.showDue(); void this.showLogDue();
          const serverWatch = D.require('data/server-watch');
          const showServers = async () => {
            const news = await serverWatch.pending(); const n = news.length;
            this.serverEl.hidden = !n;
            this.serverEl.lastChild.textContent = t(news.every((x) => x.kind === 'changed') ? 'shell.server.changed' : 'shell.server.new', { n });
            this.setNotice('servers', n);
          };
          const follow = () => { showServers().catch((err) => D.log('server-watch', err)); };
          this.follow((fn) => serverWatch.subscribe(fn), follow);
          follow();
          this.follow(() => serverWatch.start(this.store), () => {});
          // Comments from others, fetched from a repository and not yet looked at.
          const collab = D.require('data/collab');
          const showUnread = async () => {
            const { total } = await collab.unread();
            this.commentsEl.hidden = !total;
            this.commentsEl.lastChild.textContent = t('shell.comments.new', { n: i18n.formatNumber(total) });
            this.setNotice('comments', total);
          };
          this.follow((fn) => collab.onUnread(fn), () => { showUnread().catch((err) => D.log('collab', err)); });
          showUnread().catch((err) => D.log('collab', err));
          // Work at start waits until the page has settled, and never asks for anything.
          // A scheduled run without a window (`?korning=1`, tools/dataspatium.py headless) does the same and says when it is done.
          const unattended = new URLSearchParams(location.search).get('korning') === '1';
          setTimeout(() => {
            if (unattended) { this.runUnattended().catch((err) => D.log('shell', 'scheduled run', err)); return; }
            this.flowsOnStart().catch((err) => D.log('shell', 'flows at start', err));
            watches.checkOnStart().catch((err) => D.log('shell', 'watches at start', err));
          }, 1500);
        }
        /**
         * The flows that run at start (data/flows runOnStart). Their group loads only when a flow is marked so: data/flows keeps each
         * flow as the setting `flow:<id>`, read here without the group. They run once a session; `force` runs them again, as a new
         * start would (a test after the shell's own call).
         * @param {{force?: boolean}} [options]
         * @returns {Promise<{results: any[], skipped: number}>} the runs, and how many flows were skipped since they would have asked
         */
        async flowsOnStart(options = {}) {
          let skipped = 0;
          if (!D.groups.loaded('flows') && !(await idb.listSettings('flow:')).some((r) => r && r.value && r.value.onStart)) return { results: [], skipped };
          const results = await D.ensure(['flows'], () => D.require('data/flows').runOnStart({ force: !!options.force, onSkip: (flow, reasons) => { skipped++; this.log(t('flows.start.skipped', { name: flow.name, reason: reasons.join('; ') }) + ' ' + t('flows.start.hint'), 'info'); } }));
          return { results: results || [], skipped };
        }
        /**
         * A scheduled run without a window (IB-13): the flows marked to run at start and, when the person has chosen it, the check of
         * the watches, exactly as at any start (nothing asks), then one console line `DATASPATIUM-RUN: …` with the counts, which
         * tools/dataspatium.py headless waits for before it closes the browser. What the flows made stays in the profile's
         * IndexedDB, with each run in Flöden, as when the window is open.
         * @param {{force?: boolean}} [options]
         * @returns {Promise<{flows: number, ok: number, failed: number, skipped: number, watches: number, news: number, errors: number}>}
         */
        async runUnattended(options = {}) {
          const watches = D.require('data/watches');
          const out = { flows: 0, ok: 0, failed: 0, skipped: 0, watches: 0, news: 0, errors: 0 };
          try {
            const ran = await this.flowsOnStart(options);
            out.flows = ran.results.length; out.ok = ran.results.filter((r) => r && r.ok).length; out.failed = out.flows - out.ok; out.skipped = ran.skipped;
          } catch (err) { out.errors++; D.log('shell', 'flows at start', err); }
          try {
            const checked = await watches.checkOnStart({ force: !!options.force });
            out.watches = checked.length; out.news = checked.filter((w) => w.state === 'new').length;
          } catch (err) { out.errors++; D.log('shell', 'watches at start', err); }
          const line = 'DATASPATIUM-RUN: ' + Object.entries(out).map(([k, v]) => `${k}=${v}`).join(' ');
          console.log(line);
          this.log(t('shell.run.done', out), out.failed || out.errors ? 'error' : 'ok');
          return out;
        }
        /** dm_run in the person's code asks with the app's own dialog; the engines' group is in when this runs. */
        async wireCode() {
          const calls = await D.ensure(['engines'], () => D.require('data/code-commands'));
          calls.setAsker({ approve: (cmd, args, options) => D.require('ui/approve').approve(cmd, args, options), log: (text, kind) => this.log(text, kind) });
        }

        /** The flows' question to the person (the step ask, F34 a; a test may put its own answerer in place) and their activity row. */
        wireFlows() {
          // Who works in the app but the person, in the top bar and followed by the view (P-2840).
          this.aiWork = D.require('ui/ai/ai-work').create(this);
          const flows = D.require('data/flows');
          flows.setAsker((q) => D.require('ui/ask').ask(q));
          flows.setApprover((cmd, args, options) => D.require('ui/approve').approve(cmd, args, options));
          this.follow((fn) => flows.subscribe(fn), (type, p) => {
            if (type === 'step') {
              this.flowEl.hidden = false; this.flowStopEl.hidden = false;
              this.flowEl.lastChild.textContent = t('shell.flow.step', { name: p.name, n: p.index + 1, total: p.total, step: p.label });
              this.updateActivity();
            } else if (type === 'end') {
              this.flowEl.hidden = true; this.flowStopEl.hidden = true;
              this.updateActivity();
              // A long run with loops logs what failed, the remarks and how it ended, not every round.
              const lines = p.steps.length > 30 ? p.steps.filter((x, i) => !x.ok || x.warn || i === p.steps.length - 1) : p.steps;
              for (const x of lines) this.log(`${p.name}: ${x.path ? x.path + ' ' : ''}${t('flows.step.' + x.type)}: ${x.message}`, x.ok ? (x.warn ? 'warn' : 'info') : 'error');
              const text = t(p.ok ? 'flows.finished.ok' : (p.aborted ? 'flows.finished.aborted' : 'flows.finished.failed'), { name: p.name });
              const kind = p.ok ? 'ok' : p.aborted ? 'info' : 'error';
              this.log(text, kind);
              overlays.toast.show(text, { kind, action: p.files.length ? { label: t('flows.fetch'), onClick: async () => { const out = await flows.output(p.flowId); if (out) D.require('platform/files').download(out.blob, out.name); } } : undefined });
            }
          });
        }

        /** Network indicator: the mark on the activity symbol and the row in its panel, lit while real network requests are in flight. */
        setNet(active) {
          const state = active > 0 ? 'active' : 'idle';
          const text = active > 0 ? t('shell.net.active', { n: active }) : t('shell.net.idle');
          for (const el of [this.netEl, this.netMark]) el.setAttribute('data-net', state);
          this.netMark.setAttribute('data-tip', text);
          /** @type {HTMLElement} */ (this.netEl.lastChild).textContent = text;
          this.activityBtn.setAttribute('aria-label', t('shell.activity') + ': ' + text);
        }
        /** The activity symbol: a dot while an engine starts or works, a big load runs or a flow runs; red when an engine failed. */
        updateActivity() {
          if (!this.activityBtn) return;
          const states = Object.values(this.engineEls || {}).map((el) => el.getAttribute('data-engine'));
          const busy = states.some((s) => s === 'starting' || s === 'busy') || (this.loadingEl && !this.loadingEl.hidden) || (this.flowEl && !this.flowEl.hidden);
          this.activityBtn.setAttribute('data-activity', states.includes('error') ? 'error' : busy ? 'busy' : 'idle');
        }
        /** What the schema's rules found in the whole of a changed model, after the quick check at the approval (data/rules-later). @param {{name: string, n: number, unsure: number, rules: string[]}} got */
        rulesFound(got) {
          const said = t(got.n ? 'rules.later.new' : 'rules.later.unsure', { name: got.name, n: got.n || got.unsure, rules: got.rules.join(', ') });
          this.log(said, 'warn'); this.toast(said, { kind: 'warn', timeout: 15000, reminder: true });
        }
        /** The notices' symbol: their number, hidden when there are none. @param {'comments'|'watches'|'controls'|'servers'|'remote'|'logbook'} kind @param {number} n */
        setNotice(kind, n) {
          this.notices[kind] = n;
          const total = Object.values(this.notices).reduce((/** @type {number} */ sum, /** @type {any} */ x) => sum + (Number(x) || 0), 0);
          this.noticeBtn.hidden = !total;
          this.noticeCount.textContent = total ? i18n.formatNumber(total) : '';
          this.noticeBtn.setAttribute('aria-label', t('shell.notices') + ': ' + i18n.formatNumber(total));
          if (!total) this.noticePop.close(false);
          this.fitTopbar();
        }
        /** The panel buttons in the top bar say whether their panel shows (a column or an open sheet). */
        syncPanelToggles() {
          this.guardBack();
          for (const side of ['left', 'right']) {
            const v = this.el.getAttribute('data-' + side);
            this.panelToggles[side].setAttribute('pressed', String(v === 'open' || v === 'sheet'));
          }
        }
        /**
         * The tool row at the bottom of the window (F588 a): the active view hands it its bar (ui/view-bar does so for a bar in a
         * view's frame). One owner at a time; null empties it, and so does the mode's leaving or the anchor's leaving the page.
         * @param {HTMLElement|null} node @param {Element|null} [anchor] the element whose leaving the page empties the row
         * @returns {() => void} release: empties the row if `node` still owns it
         */
        setToolbar(node, anchor) { return this.toolRow.set(node, anchor); }
        /**
         * The view shown is closed, or about to be, and the next one is read (P-2028, P-2035): the page, the inspector and the tool row stand
         * as they are and answer nothing, so that no press lands on what was shown before, and with the page the view's own parts in the
         * object panel (P-2065). The page and its row are let go when the next page
         * takes their place, the inspector when it is drawn (ui/pane-sections, ui/bearbeta/inspector-sections). Only the mode shown holds:
         * one that was left while it read something would hold a page that is another's, and which no page of its own then lets go (P-2882).
         * @param {string} by the id of the mode that asks
         */
        holdView(by) {
          if (!this.active || this.active.id !== by) return;
          this.held = {}; this.toolRow.hold(); for (const el of [this.slots.center, this.slots.right]) if (el.firstChild) el.setAttribute('data-held', '');
        }
        /**
         * What the page held waits for: when it has ended without a page in its place, the held one never stands for good. One that failed
         * gives way to what happened and a way to try again; one that ended with nothing is let go after a while, as a view may have put its drawing off.
         * @param {Promise<any>} coming @param {string} name the dataset's @param {() => void} again
         */
        async awaitView(coming, name, again) {
          const mine = this.held; const err = await Promise.resolve(coming).then(() => null, (e) => e || new Error());
          await new Promise((done) => { setTimeout(done, err ? 0 : LET_GO); });
          if (!mine || this.held !== mine || !this.slots.center.hasAttribute('data-held')) return;
          if (err) this.viewFailed(err, name, again); else this.letView();
        }
        /** The work area when the page of a dataset did not come. @param {any} err @param {string} name @param {() => void} again */
        viewFailed(err, name, again) {
          console.error('[shell] the view of a dataset did not come', err); this.letView(); this.toolRow.set(null);
          replace(this.slots.center, h('dm-empty-state', { icon: 'triangle-alert', heading: t('shell.view.failed', { name }), text: String((err && err.message) || err), 'data-view-failed': '' },
            basic.button({ label: t('shell.mode.retry'), icon: 'refresh-cw', variant: 'primary', title: t('shell.view.retry.tip'), onClick: again })));
        }
        /** What was held answers again: the view stays after all, or another mode begins. */
        letView() { this.held = null; this.toolRow.el.removeAttribute('data-held'); for (const el of [this.slots.center, this.slots.right]) el.removeAttribute('data-held'); }

        /** The selection in the object panel's foot, in the units of its dataset; the foot is there only while there is one. */
        showSelection(sel) {
          this.selectionEl.hidden = !sel;
          this.selectionFoot.hidden = !sel;
          if (sel) this.selectionEl.lastChild.textContent = t('selection.status', { n: i18n.formatNumber(sel.rowids.length) });
        }
        /** What can be done with the selection, wherever the user happens to be. */
        async selectionMenu() {
          const sel = selectionMod.get();
          if (!sel) { this.showSelection(null); return; }
          let action = null;
          const pick = (id, label, help, primary) => h('button', { type: 'button', class: 'dm-op-tile', 'data-action': id, 'data-primary': primary ? '' : null, onclick: () => { action = id; const dlg = body.closest('dialog'); if (dlg) /** @type {HTMLElement} */ (dlg.querySelector('.dm-dialog-actions dm-button button')).click(); } }, h('strong', { text: label }), h('span', { class: 'dm-help', text: help }));
          const body = h('div', { class: 'dm-stack-sm' },
            pick('list', t('selection.menu.list'), t('selection.menu.list.hint')),
            pick('dataset', t('selection.menu.dataset'), t('selection.menu.dataset.hint')),
            pick('clear', t('selection.menu.clear'), t('selection.menu.clear.hint')));
          await overlays.dialog.open({ title: t('selection.status', { n: i18n.formatNumber(sel.rowids.length) }), help: 'lagen#hantera', body, actions: [{ label: t('common.close'), value: false }] });
          try {
            if (action === 'clear') selectionMod.clear();
            if (action === 'list') {
              const name = await overlays.dialog.prompt(t('soka.list.name'), { title: t('selection.menu.list'), value: '' });
              if (name) { const rec = await selectionMod.toList(name); overlays.toast.show(t('soka.list.saved', { name: rec.name }), { kind: 'ok' }); }
            }
            if (action === 'dataset') {
              const name = await overlays.dialog.prompt(t('text.dataset.name'), { title: t('selection.menu.dataset'), value: '' });
              if (name) { const meta = await selectionMod.toDataset(name); this.store.set({ selectedId: meta.id }); }
            }
          } catch (err) { this.log(String((err && err.message) || err), 'error'); overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        }

        /** Panel widths from the last session, set through the splitters. */
        async applyWidths() {
          for (const [side, key] of Object.entries(WIDTH_SETTINGS)) {
            try {
              const w = await idb.getSetting(key, null);
              if (typeof w === 'number' && w > 0) this.el.style.setProperty(side === 'drawer' ? '--dm-drawer-h' : side === 'left' ? '--dm-panel-w' : '--dm-inspector-w', w + 'px');
            } catch (_err) { /* defaults */ }
          }
          // A narrow window starts with its sheets closed; the panel is then hidden once the window is wide.
          for (const side of /** @type {Array<'left'|'right'>} */ (['left', 'right'])) {
            if (!(await idb.getSetting(CLOSED_SETTINGS[side], false).catch(() => false))) continue;
            if (matchMedia(SHEET_BREAKPOINT[side]).matches) this.hiddenWide[side] = true; else this.el.setAttribute('data-' + side, 'closed');
          }
        }
        /** The person has closed or opened a side panel: kept to the next start, as its width is; a sheet is not. @param {'left'|'right'} side */
        keepClosed(side) {
          const now = this.el.getAttribute('data-' + side); if (now === 'sheet' || matchMedia(SHEET_BREAKPOINT[side]).matches) return;
          (now === 'closed' ? idb.setSetting(CLOSED_SETTINGS[side], true) : idb.deleteSetting(CLOSED_SETTINGS[side])).catch((err) => D.log('shell', 'panel closed', err));
        }

        onPanelResize(detail) {
          const key = WIDTH_SETTINGS[detail.side];
          if (!key) return;
          (detail.width === null ? idb.deleteSetting(key) : idb.setSetting(key, detail.width)).catch((err) => D.log('shell', 'panel width', err));
        }

        /**
         * The consent question for a network purpose, in plain words with the addresses under Detaljer (ui/consent-dialog).
         * @returns {Promise<{allow: boolean, remember: boolean}>}
         */
        askConsent(purpose, info = {}) { return D.require('ui/consent-dialog').ask(this, purpose, info); }

        /**
         * The window crossed the width under which a side panel is a sheet, as when a tablet is turned (P-286). The inspector goes on
         * showing, as a sheet, so that what is chosen is not lost from sight; one that only tells what the view is makes way (P-3096), and the object panel makes way for the workspace. Back on a
         * wide window a panel is the column it was: hidden only when it was hidden there.
         * @param {'left'|'right'} side @param {boolean} narrow
         */
        turnPanel(side, narrow) {
          const key = 'data-' + side;
          if (narrow) {
            const shown = this.el.getAttribute(key) === 'open';
            this.hiddenWide[side] = !shown;
            this.el.setAttribute(key, shown && side === 'right' && !this.onlyTells() ? 'sheet' : 'closed');
          } else this.el.setAttribute(key, this.hiddenWide[side] && this.el.getAttribute(key) !== 'sheet' ? 'closed' : 'open');
        }
        /**
         * The view has nothing for the inspector (V6): its column is closed meanwhile and open again after, unless the person has turned it
         * on or off; one that was closed stays so. @param {boolean} on
         */
        restInspector(on) {
          if (on === this.resting) return;
          if (on) { if (this.el.getAttribute('data-right') !== 'open') return; this.resting = true; this.el.setAttribute('data-right', 'closed'); return; }
          this.resting = false;
          if (matchMedia(SHEET_BREAKPOINT.right).matches) this.hiddenWide.right = false; else this.el.setAttribute('data-right', 'open');
        }
        /** The inspector has only a line or two on what the view is: nothing chosen, and nothing to press. */
        onlyTells() { const el = this.slots.right; return !!el.querySelector('[data-pane-hint], [data-check-about]') && !el.querySelector('button, dm-button, input, dm-select, dm-kv, li'); }
        sheetOpen() { return ['left', 'right'].some((side) => this.el.getAttribute('data-' + side) === 'sheet'); }
        /**
         * A press beside a sheet closes it and does nothing else: the view under it never hears of the press, nor of what follows
         * until the finger is lifted and the click has come. @param {HTMLElement} area
         */
        closeOnPress(area) {
          let eating = false; let timer = 0;
          const eat = (/** @type {any} */ e) => {
            if (e.type === 'pointerdown' && !(eating && !e.isPrimary)) {
              clearTimeout(timer); eating = this.sheetOpen();
              if (eating) this.closeSheets();
            }
            if (!eating) return;
            e.stopPropagation();
            if (e.type === 'mousedown' || e.type === 'click') e.preventDefault();
            if (e.type === 'click') eating = false;
            // A press that ends without a click (a drag, a long press).
            else if (e.type === 'pointerup' || e.type === 'pointercancel') { clearTimeout(timer); timer = window.setTimeout(() => { eating = false; }, 400); }
          };
          for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) area.addEventListener(type, eat, { capture: true, passive: type.startsWith('touch') });
        }
        /** The address of what is shown, without a new entry in the browser's history. @param {string} hash */
        setAddress(hash) {
          if (location.hash !== hash) history.replaceState(history.state, '', hash);
          this.address = hash;
        }
        /** A sheet is open: an entry in the browser's history that Back takes instead of leaving the page. One left from a sheet closed otherwise serves again. */
        guardBack() {
          if (this.going || this.leftPage() || !this.sheetOpen()) return;
          if (history.state && history.state.dmSheet) { this.onGuard = true; return; }
          this.address = location.hash;
          try { history.replaceState({ dmUnder: 1 }, ''); history.pushState({ dmSheet: 1 }, ''); this.onGuard = true; } catch (err) { D.log('shell', 'history', err); }
        }
        /**
         * One step back that the shell takes itself. The browser takes it a moment later, so a sheet opened meanwhile gets its entry when the
         * step is done (P-3283): one put there before would be what the step takes. @returns {Promise<void>}
         */
        goBack() {
          if (!this.going) this.going = new Promise((resolve) => {
            const done = () => { clearTimeout(timer); window.removeEventListener('popstate', done); this.going = null; this.guardBack(); resolve(); };
            // With nothing before it in the history there is no step, and no event.
            const timer = setTimeout(done, 1000); window.addEventListener('popstate', done); history.back();
          });
          return this.going;
        }
        /** Back pressed: it closes a dialog over an open sheet, else the sheet; with none open it goes on to what lay before. @param {PopStateEvent} e */
        popped(e) {
          if (this.leftPage()) return;
          const was = this.onGuard;
          this.onGuard = !!(e.state && e.state.dmSheet);
          // The settings: Back closes a dialog over them, else the settings, and Forward opens them again.
          if (this.settingsEl && !this.onSettings()) {
            const over = /** @type {HTMLElement} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
            if (over === this.settingsEl.closest('dialog')) this.closeSettings(); else { over.dispatchEvent(new Event('cancel', { cancelable: true })); this.markSettings(); }
            return;
          }
          if (this.onSettings()) { this.openSettings(); return; }
          // Only the entry under the guard is Back from it; a link followed has an entry of its own, and a sheet still open there its guard.
          if (this.going) return;
          if (!was || !(e.state && e.state.dmUnder)) { this.guardBack(); return; }
          // The mode may have changed since the sheet opened: the address stays that of what is shown.
          if (location.hash !== this.address) history.replaceState(e.state, '', this.address || location.pathname + location.search);
          if (!this.sheetOpen()) { this.goBack(); return; }
          const dialog = Array.from(document.querySelectorAll('dialog[open]')).pop();
          if (dialog) { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); this.guardBack(); return; }
          this.closeSheets();
        }
        /**
         * The Tab key never stops at what an open sheet lies over: on its way into the workspace it takes the sheet first, and when it goes
         * on from the sheet the sheet closes, as it does at a press (P-1126). @param {HTMLElement} area
         */
        sheetBeforeCovered(area) {
          let tab = false;
          document.addEventListener('keydown', (e) => { tab = e.key === 'Tab'; }, true);
          document.addEventListener('pointerdown', () => { tab = false; }, true);
          area.addEventListener('focusin', (e) => {
            if (!tab || !this.sheetOpen() || area.contains(/** @type {any} */ (e.relatedTarget))) return;
            const sheet = this.el.getAttribute('data-right') === 'sheet' ? this.slots.right : this.slots.left;
            const panel = /** @type {HTMLElement} */ (sheet.closest('.dm-right, .dm-left') || sheet); const close = /** @type {HTMLElement|null} */ (panel.querySelector('.dm-sheet-close button, button.dm-sheet-close'));
            if (panel.contains(/** @type {any} */ (e.relatedTarget)) || !close) this.closeSheets(); else close.focus();
          });
        }
        /** Close side panels shown as sheets (narrow windows). */
        closeSheets() {
          for (const side of ['left', 'right']) if (this.el.getAttribute('data-' + side) === 'sheet') this.el.setAttribute('data-' + side, 'closed');
        }
        /**
         * Close one side panel shown as a sheet, from its close button, and give the focus to the top bar's button for the panel.
         * @param {'left'|'right'} side
         */
        closeSheet(side) {
          if (this.el.getAttribute('data-' + side) !== 'sheet') return;
          this.el.setAttribute('data-' + side, 'closed');
          const btn = this.panelToggles[side] && this.panelToggles[side].querySelector('button');
          if (btn) btn.focus();
        }
        /** Show a side panel: a column, or a sheet over the workspace on narrow windows, one sheet at a time. @param {'left'|'right'} side */
        showPanel(side) {
          const sheet = matchMedia(SHEET_BREAKPOINT[side]).matches;
          if (sheet) this.closeSheets();
          this.el.setAttribute('data-' + side, sheet ? 'sheet' : 'open');
        }
        /**
         * Show the inspector when something chosen in the workspace has its details there (a geodata source's layer or plan): as a
         * sheet over the workspace on narrow windows, where it starts closed, and as the column on wide ones.
         * @param {boolean} [narrow] only on narrow windows: a column the person has hidden stays hidden
         */
        showInspector(narrow) {
          const current = this.el.getAttribute('data-right');
          if (current === 'open' || current === 'sheet' || (narrow && !matchMedia(SHEET_BREAKPOINT.right).matches)) return;
          this.showPanel('right');
        }

        /** A mode chosen by the person: a sheet left open from the mode before would lie over what they came for. @param {string} id */
        choose(id) { if (this.active && this.active.id !== id) this.closeSheets(); return this.activate(id); }

        registerMode(mode) { this.modes.set(mode.id, mode); }
        /**
         * A mode whose scripts are a group loaded at first use (src/boot.js GROUPS): created when the group has run, at once
         * when it has already (the test page loads every group at start).
         * @param {string} id the mode's id @param {string} group the group's name @param {string} moduleName the module with createMode
         */
        registerLazyMode(id, group, moduleName) {
          this.lazyModes.set(id, { group, module: moduleName });
          if (D.groups.loaded(group)) this.loadMode(id).catch((err) => this.partFailed(err));
        }
        /**
         * The mode, its group loaded first for a lazy one; created synchronously when the group is loaded already.
         * @param {string} id
         * @returns {Promise<any>} the mode, or null for an unknown id
         */
        loadMode(id) {
          const lazy = this.lazyModes.get(id);
          if (this.modes.has(id) || !lazy) return Promise.resolve(this.modes.get(id) || null);
          return D.ensure([lazy.group], () => {
            if (!this.modes.has(id)) this.registerMode(D.require(lazy.module).createMode(this.ctx));
            return this.modes.get(id);
          });
        }

        async init() {
          // The very first start: let the user pick the language before anything else is shown.
          // A scheduled run without a window (?korning=1) has no one to answer, so it keeps the browser's language.
          if (!i18n.hasChoice() && new URLSearchParams(location.search).get('korning') !== '1') await this.chooseLanguage({ required: true });
          // The tier the user chose (platform/tier), before the first mode draws its entry points; later changes redraw.
          await tier.load();
          // The country for modelling (data/country, B-131), which decides the checks, rules and IDS templates offered.
          await D.require('data/country').load();
          await D.require('data/ruleset-choice').load();
          this.follow((fn) => tier.subscribe(fn), () => this.applyTier());
          this.assistantEl.hidden = !tier.shows('status:assistant');
          this.drawModes();
          // The deployment's Dataregium server (dataspatium.config.js) becomes a source once; it is not contacted. The OpenCDE family
          // loads with the group 'cde' (src/boot.js) only for a server not yet added.
          try {
            const server = tier.deployment().server;
            if (!(await D.require('api/connectors').deployedNoted(server))) await D.ensure(['cde'], () => D.require('api/families/opencde').addDeployed(server));
          } catch (err) { D.log('shell', 'deployed server', err); }
          // Datasets from versions before short names get one, derived from their name.
          try { await datasets.ensureShortNames(); } catch (err) { D.log('shell', 'short names', err); }
          await this.reloadDatasets();
          // What an AI has changed and nobody has sent is marked still (P-3054); what shows it is loaded only then.
          D.require('data/ai-marks').restore(async (id) => { const d = await datasets.get(id); return !!d && !d.trashed; }).then((n) => (n ? D.ensure(['flows']) : null)).catch((err) => D.log('shell', 'the marks of an AI', err));
          await this.applyWidths();
          this.listenToFlows();
          // Land where the user most likely wants to be: an empty workspace starts in Inhämta, one with
          // datasets in Hantera. An explicit #/mode in the URL wins.
          // A mode loaded at first use is active once its group has run; the object of the route waits for that.
          this.reopen();
          const route = this.parseRoute();
          const landing = this.store.get().datasets.length ? 'hantera' : 'inhamta';
          const reopened = this.onSettings();
          const shown = this.activate(shownModes().includes(route.mode) ? route.mode : landing);
          if (route.mode === SETTINGS) this.openSetting(route.object); else if (reopened) this.openSettings();
          if (route.object && route.mode !== SETTINGS) shown.then(() => this.openRoute(route)).catch((err) => D.log('shell', 'route', err));
          window.addEventListener('hashchange', (e) => {
            // A shell that has left the page no longer follows the address (LD-165): each one would switch mode and search again.
            // Nor one that Back has already given back (popped).
            if (this.leftPage() || (e.newURL && e.newURL !== location.href)) return;
            const r = this.parseRoute();
            // #/installningar[/<setting>] opens the settings over the mode shown, whose address stands again.
            if (r.mode === SETTINGS) { const old = this.address || '#/' + this.store.get().mode; history.replaceState(D.require('ui/settings/page').ofWorkspace(r.object) ? null : { dmSettings: 1 }, '', old); this.openSetting(r.object); return; }
            this.address = location.hash;
            if (!shownModes().includes(r.mode)) return;
            const there = r.mode !== this.store.get().mode ? this.activate(r.mode) : Promise.resolve();
            if (r.object) there.then(() => this.openRoute(r)).catch((err) => D.log('shell', 'route', err));
          });
          this.course.autoStart();
          this.remindBackup();
          this.versionNotice();
          this.safariNotice();
          // An installed app (served from a web server, added to the home screen) asks the browser to keep its storage.
          if (!D.capabilities.isFileProtocol && matchMedia('(display-mode: standalone)').matches) {
            idb.requestPersist().catch(() => {});
            // It works without a network after the first use only with every file in the service worker's cache (sw-coi.js keeps
            // what was fetched), so it loads the groups of scripts too, once the page has settled: every group up to the deployment's
            // ceiling, those of a tier above the one in effect too, so that raising the tier works offline. The mobile app has its own page.
            setTimeout(() => { D.ensure(D.groups.list().map((g) => g.name).filter((name) => name !== 'mobile' && tier.groupAllowed(name))).catch((err) => D.log('shell', 'groups for use offline', err)); }, 5000);
          }
        }

        /** Download a backup of the workspace (the action of reminders and notices). */
        async backupNow() {
          try {
            const { blob } = await workspace.backup();
            files.download(blob, t('datasets.backup.file', { stamp: i18n.formatDateTime(new Date()).replace(/[: ]/g, '-') }));
            this.log(t('datasets.backup.done'), 'ok');
            const models = this.store.get().datasets.filter((d) => d.kind === 'model');
            const without = models.length ? await D.ensure(['model'], () => D.require('ui/share/unapproved-note').words(models)) : '';
            if (without) { this.log(without, 'warn'); this.toast(without, { kind: 'warn', timeout: 12000 }); }
          } catch (err) { this.log(String((err && err.message) || err), 'error'); overlays.toast.show(t('common.error') + ': ' + ((err && err.message) || err), { kind: 'error' }); }
        }

        /** The first start after a new main version: suggest a backup, since the storage format moved on. */
        async versionNotice() {
          const KEY = 'app.lastVersion';
          let last = null;
          try { last = await idb.getSetting(KEY, null); } catch (_err) { last = null; }
          if (last !== D.version) idb.setSetting(KEY, D.version).catch(() => {});
          const major = (v) => Number(String(v || '').split('.')[0]) || 0;
          if (!last || !this.store.get().datasets.length || major(last) >= major(D.version)) return;
          const message = t('app.upgraded', { from: last, to: D.version });
          this.log(message, 'info');
          this.toast(message, { kind: 'info', timeout: 20000, action: { label: t('backup.now'), onClick: () => this.backupNow() } });
        }

        /** Once, in Safari only: a site's data goes after seven days without use, and how to keep it (P-583). @param {any} [env] */
        async safariNotice(env) {
          const advice = D.require('platform/storage/safari-advice');
          const where = await advice.pending('app', env);
          if (!where) return;
          const message = t('safari.advice.' + where);
          this.log(message, 'info');
          this.toast(message, { kind: 'info', timeout: 30000, action: this.store.get().datasets.length ? { label: t('backup.now'), onClick: () => this.backupNow() } : undefined });
          await advice.given('app').catch(() => {});
        }

        /** Once per start: a warning when the workspace has not been backed up within the interval set under Hantera. */
        async remindBackup() {
          try {
            const st = await workspace.backupStatus();
            if (!st.due) return;
            const message = st.lastAt ? t('backup.due', { days: st.daysSince }) : t('backup.due.never');
            this.log(message, 'warn');
            this.toast(message, { kind: 'warn', timeout: 15000, reminder: true, action: { label: t('backup.now'), onClick: () => this.backupNow() } });
          } catch (_err) { /* reminders are best effort */ }
        }

        /**
         * Deep links: `#/<mode>` and `#/<mode>/<object>`, where the object is a dataset's short name or id, a chart's
         * id or name (Visualisera), a search text (Söka) or a source (Inhämta). They work from file:// too and are what QR codes and
         * published pages point at.
         */
        parseRoute() {
          // #/inhamta?hamta=<https address>: a file to ask about (P-2735). Its address has slashes and codes of its own, so it goes on as written.
          const asked = /^#\/?inhamta\/?\?(hamta=[^]*)$/.exec(location.hash || ''); if (asked) return { mode: 'inhamta', object: '?' + asked[1] };
          // A server's link (Dataregium's Open in Dataspatium) has its values encoded one by one: openRoute reads them, and once is enough (P-3237).
          const cde = /^#\/?inhamta\/(opencde\?[^]*)$/.exec(location.hash || ''); if (cde) return { mode: 'inhamta', object: cde[1] };
          const parts = (location.hash || '').replace(/^#\/?/, '').split('/');
          let object = parts.slice(1).join('/');
          try { object = decodeURIComponent(object); } catch (_err) { /* keep as typed */ }
          return { mode: modeShown(parts[0] || ''), object };
        }
        /** The notice of the control plans' days; nothing where the country's package has no control plan. */
        async showDue() {
          try {
            const got = D.require('data/country').shows('card:control-plan') ? await D.require('data/control-due').pending() : { overdue: 0, near: 0, first: null };
            const n = got.overdue + got.near;
            this.dueFirst = got.first;
            this.dueEl.hidden = !n;
            this.dueEl.lastChild.textContent = t('shell.due', { list: dueList(got, 'shell.due') });
            this.setNotice('controls', n);
          } catch (err) { D.log('control-due', err); }
        }
        /** The notice of the logbooks' days. */
        async showLogDue() {
          try {
            const got = await D.require('data/log-due').pending(); const n = got.overdue + got.near; this.logDueFirst = got; this.logDueEl.hidden = !n;
            this.logDueEl.lastChild.textContent = t('shell.logdue', { list: dueList(got, 'shell.logdue') }); this.setNotice('logbook', n);
          } catch (err) { D.log('log-due', err); }
        }
        /** Loggbok under the view of the model with the earliest day, at the section it is in; the ventilation control on its card in Kontrollera. */
        openLogDue() { const { first: id, part } = this.logDueFirst || {}; if (id && part === 'ovk') { this.store.set({ selectedId: id, openCheck: { datasetId: id, check: 'ventilation' } }); this.activate('kontrollera'); } else if (id) { this.store.set({ selectedId: id, openModelStrip: { datasetId: id, kind: 'logbook', part } }); this.activate('rita'); } }
        /** The plan with the earliest day, on its card in Kontrollera. */
        openDue() { if (this.dueFirst) { this.store.set({ selectedId: this.dueFirst }); this.activate('kontrollera'); } }
        /** The first dataset with comments not yet looked at, on its tab for them. */
        async openUnread() {
          const { first } = await D.require('data/collab').unread();
          if (!first) return;
          this.store.set({ selectedId: first, datasetTab: 'comments' });
          this.activate('hantera');
        }
        /** The address of a mode and an object, for copying and QR codes. */
        link(mode, object) {
          const base = location.href.replace(/#.*$/, '');
          return base + '#/' + mode + (object ? '/' + encodeURIComponent(object) : '');
        }
        /** Apply the object part of a route in the mode that is already active. */
        async openRoute(route) {
          const { mode, object } = route;
          // A lazy mode's group first: its views pick up what the route leaves in the store.
          const view = await this.loadMode(mode);
          const state = this.store.get();
          const byName = (o) => state.datasets.find((d) => d.shortName === o || d.id === o || d.name === o) || null;
          let found = true; let gap = '';
          // #/inhamta/opencde?server=https://…[&project=…&document=…&version=…] : a server (Dataregium's "Open in Dataspatium") lands in
          // the source's form, filled in, or opens directly when it is a source already (this computer's own on its card with Anslut); a named project is chosen and a document fetched.
          if (mode === 'inhamta' && /^opencde(\?|$)/.test(object)) {
            const q = new URLSearchParams(object.split('?')[1] || '');
            const server = q.get('server');
            const version = q.get('version');
            if (server && /^https?:\/\//i.test(server)) {
              this.store.set({ pendingSource: { family: 'opencde', baseUrl: server, projectId: q.get('project') || null, documentId: q.get('document') || null, versionIndex: !version ? null : /^\d+$/.test(version) ? Number(version) : version.slice(0, 40), at: Date.now() } });
            } else this.store.set({ pendingImportSource: 'opencde' });
          } else if (mode === 'inhamta' && object.startsWith('?hamta=')) {
            // Inhämta shows what the link says; nothing is fetched before a press, and the address leaves the bar, so that a reload asks for nothing.
            this.setAddress('#/inhamta'); this.store.set({ pendingLink: { query: object.slice(1), at: Date.now() } }); return;
          } else if (mode === 'hantera' && object.startsWith('bryggan?')) {
            // The bridge's one-time link (P-2834): the code leaves the address at once, and nothing is called before the person's yes.
            this.setAddress('#/hantera'); await D.ensure(['chat'], () => D.require('ui/settings/chat').fromLink(this.ctx, object)); return;
          } else if (mode === 'inhamta' && INHAMTA_TO_HANTERA.includes(object)) {
            // A new dataset and the saved fetches were Inhämta's and are Hantera's pages now: the old link opens them there.
            this.store.set({ pendingManage: { page: object, at: Date.now() } });
            await this.activate('hantera');
            const there = '#/hantera';
            this.setAddress(there);
            return;
          } else if (mode === 'inhamta' && object) {
            // #/inhamta/<source> (exempeldata is `examples`): Inhämta opens the source when it is one (ui/modes/inhamta GROUPS).
            const ds = byName(object);
            gap = ds || !view.sourceGap ? '' : view.sourceGap(object);
            if (gap) found = false; else this.store.set({ pendingImportSource: object });
            if (ds) this.store.set({ selectedId: ds.id });
          } else if (mode === 'soka') { this.store.set({ pendingSearch: { text: object, at: Date.now() } }); }
          else if (mode === 'visualisera') {
            const charts = await D.require('viz/charts').list();
            const chart = charts.find((c) => c.id === object || c.name === object);
            if (chart) this.store.set({ selectedId: chart.datasetId || state.selectedId, openChartId: chart.id });
            else { const ds = byName(object); if (ds) this.store.set({ selectedId: ds.id }); else found = false; }
          } else if (D.require('data/deep-link').partsOf(object)) { if (!(await this.openElementLink(object, state.datasets))) return; }
          else { const ds = byName(object); if (ds) this.store.set({ selectedId: ds.id }); else found = false; }
          if (!found) {
            // The mode opens all the same; the address no longer names what is not here.
            this.setAddress('#/' + mode);
            this.toast(gap || t('shell.link.missing', { name: object }), { kind: 'warn', timeout: 15000, action: mode === 'inhamta' ? undefined : { label: t('mode.inhamta'), onClick: () => this.activate('inhamta') } });
            return;
          }
          this.hiddenByRoute(mode, byName(object));
          const wanted = '#/' + mode + '/' + encodeURIComponent(object);
          this.setAddress(wanted);
        }

        /**
         * A link to an element or a model by GlobalId (data/deep-link, the QR codes of labels and drawings); what this browser has not
         * got is said. @param {string} object @param {any[]} list @returns {Promise<boolean>} whether the model was found
         */
        async openElementLink(object, list) {
          const link = D.require('data/deep-link');
          const parts = /** @type {any} */ (link.partsOf(object));
          const got = await link.find(parts, list);
          if (!got.dataset) { this.toast(t(parts.view ? 'model.views.link.missing' : 'qrscan.missing'), { kind: 'warn', timeout: 15000 }); return false; }
          this.store.set(Object.assign({ selectedId: got.dataset.id }, got.element === null ? {} : { openElement: { datasetId: got.dataset.id, id: got.element, storey: got.storey || '' } }, parts.view ? { openModelView: { datasetId: got.dataset.id, view: parts.view } } : {}));
          if (parts.element && got.element === null) this.toast(t('qrscan.element.missing', { name: got.dataset.name }), { kind: 'warn', timeout: 15000 });
          return true;
        }

        /**
         * A deep link to a dataset whose kind's own views the tier hides (platform/tier): Bearbeta, Kontrollera and Hantera say so
         * on the page, and Visualisera does for a chart of a hidden type; the other modes say so here, with a way to raise the tier,
         * or what caps it when the deployment does. The dataset opens as a table either way.
         * @param {string} mode @param {any} ds
         */
        hiddenByRoute(mode, ds) {
          if (!ds || ['rita', 'bearbeta', 'kontrollera', 'hantera'].includes(mode) || !D.has('data/kinds') || D.require('data/kinds').shown(ds)) return;
          const feature = 'kind:' + ds.kind;
          const w = tier.why(feature);
          const text = tier.hiddenText(feature);
          this.log(text, 'info');
          const tierUi = D.require('ui/settings/tier');
          this.toast(text, { kind: 'info', timeout: 15000, action: w.canRaise ? { label: t('tier.raise', { tier: tierUi.nameOf(w.needs) }), onClick: () => { tierUi.choose(this.ctx, w.needs); } } : undefined });
        }

        /**
         * Switch mode. A lazy mode whose group has not run yet shows that it is loading and opens once the group has run,
         * unless another mode was asked for meanwhile; one whose group has run is created and opened at once. The address
         * becomes #/<mode>, a new step in the browser's history (Back goes to the mode before), except when the mode is only drawn again (`redraw`, a tier change): the browsers drop history calls
         * that come too often, and a redraw keeps a deep link's object in the address.
         * @param {string} id @param {{redraw?: boolean}} [options]
         * @returns {Promise<void>} resolved when the mode is active, or when the workspace says that it could not be loaded
         */
        activate(id, options = {}) {
          // Another mode asked for from the settings (the palette): they close first.
          if (this.settingsEl && !options.redraw) return this.closeSettings().then(() => this.activate(id, options));
          // A mode the tier no longer holds (Rita) gives way to another, and the address with it.
          if (modeShown(id) !== id) { id = modeShown(id); options = {}; }
          this.wanted = id;
          const lazy = this.lazyModes.get(id);
          if (lazy && !this.modes.has(id) && !D.groups.loaded(lazy.group)) {
            this.showModeLoading(id);
            if (this.pending && this.pending.id === id) return this.pending.done;
            const done = this.loadMode(id).then(
              () => { if (this.wanted === id) this.activate(id, options); },
              (err) => { if (this.wanted === id) this.showModeFailed(id, err); },
            ).finally(() => { if (this.pending && this.pending.id === id) this.pending = null; });
            this.pending = { id, done };
            return done;
          }
          if (lazy && !this.modes.has(id)) this.loadMode(id).catch((err) => this.partFailed(err));
          const mode = this.modes.get(id);
          if (!mode) return Promise.resolve();
          const held = this.heldFocus();
          if (this.active && this.active.deactivate) this.active.deactivate();
          for (const slot of Object.values(this.slots)) slot.replaceChildren();
          this.toolRow.set(null); this.letView();
          this.active = mode;
          // The side panels show no heads (B-152); they are named for screen readers after what the mode keeps there: the object
          // panel after the datasets unless the mode says otherwise (`leftTitle`: Källor in Inhämta, B-81.2), the inspector after
          // the properties unless the mode says otherwise (`rightTitle`).
          this.nameAsides(mode.leftTitle, mode.rightTitle);
          this.store.set({ mode: id });
          for (const btn of this.modeNav.children) btn.setAttribute('aria-current', btn.getAttribute('data-mode') === id ? 'page' : 'false');
          this.fitTopbar();
          // Another mode than the address names is a step in the browser's history, so that Back returns to the mode before.
          if (!options.redraw) {
            const next = '#/' + id; const here = this.parseRoute().mode;
            if (location.hash !== next && shownModes().includes(here) && here !== id) {
              history.pushState(null, '', next); this.onGuard = false; this.address = next;
              // A sheet still open over the new mode is what Back closes first.
              this.guardBack();
            } else this.setAddress(next);
          }
          mode.activate(this.slots);
          if (held) this.focusCenter();
          return Promise.resolve();
        }
        /** Whether the focus is in what a mode's change takes away: the three panes or the tool row. */
        heldFocus() {
          const at = document.activeElement;
          return !!at && at !== document.body && (Object.values(this.slots).some((slot) => slot !== at && slot.contains(at)) || !!at.closest('.dm-toolrow'));
        }
        /** The work area takes the focus that went with the page before, unless the new page has given it to something. */
        focusCenter() { if (!document.activeElement || document.activeElement === document.body) this.slots.center.focus({ preventScroll: true }); }

        /**
         * The side panels' accessible names: the mode's i18n keys, or Datamängder and Egenskaper.
         * @param {string} [leftKey] @param {string} [rightKey]
         */
        nameAsides(leftKey, rightKey) {
          if (this.leftAside) this.leftAside.setAttribute('aria-label', t(leftKey || 'shell.datasets'));
          if (this.rightAside) this.rightAside.setAttribute('aria-label', t(rightKey || 'shell.inspector'));
        }

        /** The workspace while a mode's group loads: the mode's name and that it is loading; the mode before is closed. */
        showModeLoading(id) {
          const held = this.heldFocus();
          if (this.active && this.active.deactivate) this.active.deactivate();
          this.active = null;
          for (const slot of Object.values(this.slots)) slot.replaceChildren();
          this.toolRow.set(null); this.letView();
          this.slots.center.append(h('dm-empty-state', { icon: MODE_ICONS[id], heading: t('mode.' + id), text: t('common.loading'), role: 'status', 'data-mode-loading': id }, h('dm-progress', { indeterminate: '' })));
          // The modes loaded at first use keep the datasets in the object panel (only Inhämta, in the start, names it otherwise).
          this.nameAsides();
          for (const btn of this.modeNav.children) btn.setAttribute('aria-current', btn.getAttribute('data-mode') === id ? 'page' : 'false');
          if (held) this.focusCenter();
        }
        /** The workspace when a mode's group did not load: what happened and a way to try again. */
        showModeFailed(id, err) {
          console.error('[shell] mode ' + id + ' did not load', err);
          const text = err && err.path ? t('shell.part.failed', { file: err.path }) : String((err && err.message) || err);
          const heading = t('shell.mode.failed', { mode: t('mode.' + id) });
          this.log(heading + ': ' + text, 'error');
          replace(this.slots.center, h('dm-empty-state', { icon: 'triangle-alert', heading, text, 'data-mode-failed': id },
            // A newer version in the folder: trying again would only fail again, and loading the page anew mends it.
            err && err.stale ? basic.button({ label: t('app.updated.reload'), icon: 'refresh-cw', variant: 'primary', title: t('app.updated.reload.tip'), 'data-mode-reload': '', onClick: () => location.reload() })
              : basic.button({ label: t('shell.mode.retry'), icon: 'refresh-cw', variant: 'primary', title: t('shell.mode.retry.hint'), onClick: () => this.activate(id) })));
        }

        onState(state, changed) {
          if (changed.includes('selectedId')) leftOpen.choose(state.selectedId);
          // The model shown last, which a page that asks for a model begins with (an IDS file in Kontrollera).
          if (changed.includes('selectedId')) { const model = state.datasets.find((d) => d.id === state.selectedId && d.kind === 'model'); if (model) this.shownModelId = model.id; }
          if (changed.includes('selectedId')) try { sessionStorage.setItem(OPEN_KEY, state.selectedId || ''); } catch (_err) { /* no session storage */ }
          if (changed.includes('status')) {
            const map = { saved: ['circle-check', 'shell.status.saved'], saving: ['loader-circle', 'shell.status.saving'], unsaved: ['triangle-alert', 'shell.status.unsaved'] };
            const [icon, key] = map[state.status] || map.saved;
            this.statusEl.setAttribute('data-state', state.status);
            this.statusEl.setAttribute('data-tip', t(key));
            replace(this.statusEl, icons.icon(icon, 16), h('span', { class: 'dm-visually-hidden', text: t(key) }));
          }
          if (this.active && this.active.update && !changed.includes('mode')) this.active.update(state, changed);
        }

        /** Whether the shell's root was on the page and has left it since (an app that a test started and ended). */
        leftPage() {
          if (this.root.isConnected) this.wasOnPage = true;
          return this.wasOnPage && !this.root.isConnected;
        }

        /**
         * Follow something shared by the page (the datasets, the flows, the network …) for as long as the shell is on it. A shell that
         * has left the page does nothing more: each one read the lists, wrote the log and showed its message at every change (LD-65).
         * At the first change after it left it also closes its mode, which follows the charts, the lists and the flows of its own.
         * @param {(fn: (...args: any[]) => any) => any} subscribe @param {(...args: any[]) => any} handler
         */
        follow(subscribe, handler) {
          subscribe((...args) => {
            if (!this.leftPage()) return handler(...args);
            const mode = this.active;
            this.active = null;
            if (mode && mode.deactivate) { try { mode.deactivate(); } catch (err) { D.log('shell', 'mode of a shell that left the page', err); } }
            return undefined;
          });
        }

        async onDatasets(type, payload) {
          if (type === 'protected-lost') {
            this.ctx.ui.toast.show(t('protected.lost', { columns: payload.columns.join(', ') }), { kind: 'warn', timeout: 15000, action: { label: t('common.undo'), onClick: () => { D.ensure(['recipes'], () => D.require('data/recipes').undo(payload.id)).catch((err) => D.require('ui/overlays').failed(this, err)); } } });
            return;
          }
          if (type === 'way-lost' || type === 'hand-lost') { this.ctx.ui.toast.show(t(`recipe.${type === 'way-lost' ? 'way' : 'hand'}.lost.${payload.action}`), { kind: 'warn', timeout: 15000 }); return; }
          if (type === 'dirty') { this.setStatus('unsaved'); return; }
          if (type === 'unsaved') { this.setStatus('unsaved'); const text = t('shell.save.failed', { name: payload.name, error: payload.error }); this.log(text, 'error'); this.ctx.ui.toast.show(text, { kind: 'error', timeout: 15000 }); return; }
          if (type === 'clash') { this.setStatus('unsaved'); this.sayClash(payload); return; }
          if (type === 'saved' || type === 'deleted') this.endClash(payload.id);
          if (type === 'created' || type === 'updated') this.watchVersions(type, payload);
          if (type === 'saving') { this.setStatus('saving'); return; }
          if (type === 'saved') { this.setStatus(datasets.hasPendingSaves() ? 'unsaved' : 'saved'); return; }
          // Not read again where the person has changes of their own (`held`), and a viewing aid is no news (`quiet`).
          const news = type === 'remote' && !payload.quiet && !(payload.held && payload.action === 'saved');
          if (news) this.log(t('sync.' + (['deleted', 'created', 'trashed', 'restored'].includes(payload.action) ? payload.action : payload.place ? 'saved.place' : 'saved'), { name: payload.name || payload.id || '', place: payload.place || '' }));
          const chosen = this.store.get().selectedId;
          // What the person is looking at changed under their hands (P-638): said where they look, not only in the log.
          if (news && payload.action === 'saved' && payload.id && payload.id === chosen) this.ctx.ui.toast.show(t(payload.place ? 'sync.saved.place' : 'sync.saved', { name: payload.name || payload.id, place: payload.place || '' }), { kind: 'info' });
          let moved = false;
          const watching = this.store.subscribe((state, changed) => { if (changed.includes('selectedId') && !this.choosing && !(payload && state.selectedId === payload.id)) moved = true; });
          // What went to the trash is gone from every mode, as what was deleted. It is let go of before the list is read: let go of after,
          // it took with it what the person had begun to write in the meantime (P-2316). One chosen while the list was read goes too.
          const gone = type === 'deleted' || type === 'trashed' || (type === 'remote' && (payload.action === 'deleted' || payload.action === 'trashed'));
          const letGo = () => { if (gone && ((payload.ids || [payload.id]).includes(this.store.get().selectedId))) this.store.set({ selectedId: null }); };
          letGo();
          try { await this.reloadDatasets(); } finally { watching(); }
          if (this.dueFirst || type === 'restored') void this.showDue();
          letGo();
          // A dataset that comes back into the trash (a backup with the trash in it) is not chosen.
          // A coordination model is saved from the panel of its host model, which stays in view (P-273), and so
          // does the table whose rows broke a rule: the next rule stands there; and the photos a model is measured out of (P-153).
          const beside = !!payload && !!payload.source && (payload.source.kind === 'coordination' || payload.source.op === 'rules' || !!payload.source.beside);
          // Nor is one chosen over what the user chose while the list was read; of several made in a row the last is.
          const now = this.store.get().selectedId;
          // What an analysis makes (a table of its result, a table written by code or SQL) stands beside the one analysed: choosing
          // it took the result off the page and gave the SQL name data another meaning. What is read in there is chosen.
          const analysed = type === 'created' && this.store.get().mode === 'analysera' && this.store.get().datasets.some((d) => d.id === now) && !/^(file|files|paste|api|url|access)$/.test((payload.source && payload.source.kind) || '');
          // Nor is a table made out of what is drawn in Rita, which cannot draw in it: the model stays, and the message leads to the table (G424, G427).
          const drawing = type === 'created' && this.store.get().mode === 'rita' && payload.kind === 'table' && !!payload.source && (payload.source.kind === 'derived' || (!!payload.source.cde && !!payload.source.cde.modelId));
          if (type === 'created' && !payload.trashed && !beside && !drawing && !analysed && !moved && (now === chosen || now === this.madeId)) { this.madeId = payload.id; this.choosing = true; try { this.store.set({ selectedId: payload.id }); } finally { this.choosing = false; } }
        }

        /**
         * A dataset changed here had been saved in another tab before it could be saved (P-2337): a message that stands until the person
         * chooses. No dialog opens by itself, and each try to save after it brings the message back. @param {{id: string, name: string}} x
         */
        sayClash({ id, name }) {
          const said = this.clashes || (this.clashes = new Map());
          if (said.has(id) && (said.get(id) === 'dialog' || said.get(id).isConnected)) return;
          // In the dataset's folder it was another computer or program that wrote it, and not another tab (P-2347).
          const where = datasets.clashOf(id) || { place: '', modified: 0 };
          const text = t(where.place ? 'datasets.clash.place' : 'datasets.clash', { name, place: where.place });
          if (!said.has(id)) this.log(text, 'warn');
          said.set(id, this.ctx.ui.toast.show(text, { kind: 'warn', timeout: 0, action: { label: t('datasets.clash.choose'), title: t('datasets.clash.choose.hint'), onClick: () => { void this.askClash(id, name); } } }));
        }
        /** The choice is made, or there is none any more. @param {string} id */
        endClash(id) {
          const el = this.clashes && this.clashes.get(id); if (!el || datasets.inClash(id)) return;
          if (el !== 'dialog') el.remove();
          this.clashes.delete(id);
        }
        /** Keep what was changed here, take the other tab's, or save one's own as a new dataset. @param {string} id @param {string} name */
        async askClash(id, name) {
          this.clashes.set(id, 'dialog');
          const where = datasets.clashOf(id) || { place: '', modified: 0 }; const own = where.place ? '.place' : '';
          const what = (/** @type {string} */ key) => t(key === 'theirs' ? 'datasets.clash.theirs.what' : `datasets.clash${own}.${key}.what`, { place: where.place });
          const row = (/** @type {string} */ key) => h('li', {}, h('strong', { text: t(`datasets.clash.${key}`) }), ' ', what(key));
          const choice = !datasets.inClash(id) ? null : await this.ctx.ui.dialog.open({
            title: t(own ? 'datasets.clash.place.title' : 'datasets.clash.title', { name }),
            body: h('div', { class: 'dm-stack-sm', 'data-clash': id }, h('p', { text: own ? t('datasets.clash.place.body', { place: where.place, time: where.modified ? i18n.formatDateTime(new Date(where.modified).toISOString()) : '–' }) : t('datasets.clash.body') }), h('ul', {}, ['copy', 'theirs', 'mine'].map(row))),
            actions: [
              { label: t('datasets.clash.later'), title: t('datasets.clash.later.hint'), value: null },
              ...['theirs', 'mine', 'copy'].map((key) => ({ label: t(`datasets.clash.${key}`), title: what(key), value: key, variant: key === 'copy' ? 'primary' : 'default', attrs: { 'data-clash-choice': key } })),
            ],
          });
          this.clashes.delete(id);
          if (!datasets.inClash(id)) return;
          if (choice !== 'mine' && choice !== 'theirs' && choice !== 'copy') { this.sayClash({ id, name }); return; }
          try {
            const got = await datasets.resolveClash(id, choice, { name: t('datasets.clash.copy.name', { name }) });
            if (choice === 'copy' && got && this.store.get().selectedId === id) this.store.set({ selectedId: got.id });
          } catch (err) { D.require('ui/overlays').failed(this, err); }
          if (datasets.inClash(id)) this.sayClash({ id, name });
          this.setStatus(datasets.hasPendingSaves() ? 'unsaved' : 'saved');
        }

        /** The checks chosen to run at a model's new version (data/version-watch), and what they show against the version before. */
        watchVersions(type, payload) {
          D.require('data/version-watch').on(type, payload, (meta, against) => {
            const got = Object.entries(against).map(([check, r]) => Object.assign(r, { check }));
            const state = ['worse', 'error', 'better'].find((x) => got.some((r) => r.state === x)) || 'same';
            const said = (r) => { const file = this.store.get().datasets.find((d) => 'ids:' + d.id === r.check); return (file ? file.name : t('versioncheck.' + (r.check.startsWith('ids:') ? 'ids.gone' : r.check))) + (r.n === null ? '' : ' ' + i18n.formatNumber(r.n)); };
            const text = t('versioncheck.done.' + state, { name: meta.name, list: got.filter((r) => r.state === state).map(said).join(', ') });
            const bad = state === 'worse' || state === 'error';
            this.log(text, bad ? 'warn' : 'ok');
            if (bad) this.ctx.ui.toast.show(text, { kind: 'warn', action: { label: t('kontrollera.ids.show'), onClick: () => { this.store.set({ selectedId: meta.id }); this.activate('kontrollera'); } } });
          }).catch((err) => D.log('version-watch', err));
        }

        /**
         * The page loaded anew (F5, a crashed tab given back): the dataset that was open in this tab is open again. A page opened
         * otherwise begins with none. @param {string} [how] the kind of load, as the browser tells it
         */
        reopen(how) {
          const nav = /** @type {any} */ (performance.getEntriesByType('navigation')[0]);
          if ((how || (nav && nav.type)) !== 'reload' || this.store.get().selectedId) return;
          let id = '';
          try { id = sessionStorage.getItem(OPEN_KEY) || ''; } catch (_err) { /* no session storage */ }
          if (id && this.store.get().datasets.some((d) => d.id === id)) this.store.set({ selectedId: id });
        }
        async reloadDatasets() {
          // One read gives the workspace and its trash; the modes see only the workspace (the tree shows the trash apart).
          const turn = this.readBegun = (this.readBegun || 0) + 1;
          const all = await datasets.list('all');
          // Two reads at a time may come back in the other order: an older one never takes the place of a newer, or what was just made is gone from the list.
          if (turn < (this.readShown || 0)) return this.store.get().datasets;
          this.readShown = turn;
          const list = all.filter((d) => !d.trashed);
          const trash = all.filter((d) => d.trashed);
          // Multi-selection (Hantera) keeps only datasets that still exist.
          const ids = new Set(list.map((d) => d.id));
          const current = this.store.get().selectedIds || [];
          const kept = current.filter((id) => ids.has(id));
          this.store.set(kept.length === current.length ? { datasets: list, trash } : { datasets: list, trash, selectedIds: kept });
          return list;
        }

        /**
         * Show or hide a panel. The drawer opens and closes in place; a side panel is a column on wide windows
         * ("open") and a sheet over the workspace on narrow ones ("sheet"), see SHEET_BREAKPOINT.
         * @param {'left'|'right'|'drawer'} which
         */
        toggle(which) {
          this.togglePanel(which); if (which !== 'drawer') this.keepClosed(which);
          if (which === 'drawer' && this.aiLogView) this.aiLogView.setShown(this.el.getAttribute('data-drawer') === 'open' && this.logTabs.active === 'ai').catch((/** @type {any} */ err) => this.partFailed(err));
        }
        /** What the log shows: what has happened, or what an AI has done (ui/ai/ai-log-view, with the flows' group). @param {string} id */
        async logTab(id) {
          this.logTabs.active = id; const ai = id === 'ai';
          this.logList.hidden = ai; this.eventTools.hidden = ai; this.aiLogHost.hidden = !ai; this.aiLogTools.hidden = !ai;
          if (ai && !this.aiLogView) {
            await D.ensure(['flows']);
            if (!this.aiLogView) { this.aiLogView = D.require('ui/ai/ai-log-view').create(this); replace(this.aiLogHost, this.aiLogView.el); replace(this.aiLogTools, this.aiLogView.tools); }
          }
          if (this.aiLogView) await this.aiLogView.setShown(this.logTabs.active === 'ai' && this.el.getAttribute('data-drawer') === 'open');
        }
        /** The log opened on what an AI has done. */
        showAiLog() {
          this.closeSheets();
          if (this.el.getAttribute('data-drawer') !== 'open') this.toggle('drawer');
          return this.logTab('ai').catch((err) => this.partFailed(err));
        }
        /** @param {'left'|'right'|'drawer'} which */
        togglePanel(which) {
          const key = 'data-' + which;
          const current = this.el.getAttribute(key);
          // A panel laid over the workspace would lie over the log too.
          if (which === 'drawer') { if (current !== 'open') this.closeSheets(); this.el.setAttribute(key, current === 'open' ? 'closed' : 'open'); this.logList.scrollTop = this.logList.scrollHeight; return; }
          if (which === 'right') this.resting = false;
          if (current === 'open' || current === 'sheet') this.el.setAttribute(key, 'closed'); else this.showPanel(which);
        }

        onKey(e) {
          if (e.altKey && !e.ctrlKey && !e.metaKey && /^\d$/.test(e.key) && shownModes()[(Number(e.key) + 9) % 10]) {
            e.preventDefault();
            // Under an open dialog the mode stays: it would change behind what is asked.
            if (Array.from(document.querySelectorAll('dialog.dm-dialog')).some((d) => /** @type {HTMLDialogElement} */ (d).open)) return;
            this.choose(shownModes()[(Number(e.key) + 9) % 10]);
            // What had the focus went with the mode before: the keys go on from the workspace, not from the top of the page.
            if (!document.activeElement || document.activeElement === document.body) this.slots.center.focus({ preventScroll: true });
          }
          else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); this.palette.open(); }
          else if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); this.showHelp(); }
        }

        toggleTheme() {
          const next = theme.cycle();
          this.toast(t('shell.theme.' + next));
        }

        /** The text sizes as a menu's ticked items. */
        /**
         * Language chooser: the choice is saved and the page reloads, after pending saves are flushed.
         * With `required` (the first start) the dialog cannot be dismissed; the detected language is
         * preselected and keeping it just records the choice without a reload.
         * @param {{required?: boolean}} [options]
         * @returns {Promise<string|null>} the chosen language code, or null when cancelled
         */
        async chooseLanguage(options = {}) {
          const required = !!options.required;
          let done = (_code) => {};
          const list = this.languageList((code) => done(code));
          const currentLabel = (i18n.LANGUAGES.find((l) => l.code === i18n.language()) || i18n.LANGUAGES.find((l) => l.code === 'sv')).label;
          const intro = required
            ? h('p', { class: 'dm-help' }, i18n.LANGUAGES.map((l, i) => h('span', { lang: l.locale.split('-')[0], text: i18n.tIn(l.code, 'lang.first.hint') + (i < i18n.LANGUAGES.length - 1 ? ' · ' : '') })))
            : h('p', { class: 'dm-help', text: t('lang.hint') });
          let chosen = await overlays.dialog.open({
            title: required ? t('lang.first.title') : t('lang.title'),
            body: (close) => { done = close; return h('div', { class: 'dm-stack' }, intro, list); },
            actions: required ? [{ label: t('lang.first.keep', { language: ['en', 'de'].includes(i18n.language()) ? currentLabel : currentLabel.toLowerCase() }), value: 'keep' }] : [{ label: t('common.cancel'), value: false }],
            closable: !required,
          });
          if (chosen === 'keep' || (required && !chosen)) chosen = i18n.language();
          if (!chosen) return null;
          await this.applyLanguage(chosen);
          return chosen;
        }
        /** The languages as a list to choose from, in the dialog and in the settings. @param {(code: string) => void} choose @returns {HTMLElement} */
        languageList(choose) {
          return h('div', { class: 'dm-list', role: 'radiogroup', 'aria-label': t('lang.title') }, i18n.LANGUAGES.map((l) => h('button', {
            type: 'button', class: 'dm-list-item', role: 'radio', lang: l.locale.split('-')[0], 'aria-checked': l.code === i18n.language() ? 'true' : 'false', 'aria-current': l.code === i18n.language() ? 'true' : null,
            onclick: () => choose(l.code),
          }, icons.icon('languages', 14), h('span', { class: 'dm-list-main' }, h('span', { text: l.label }), h('span', { class: 'dm-list-sub', text: l.locale })))));
        }
        /** Keep a language, and reload the page in it when it is another than now. @param {string} code */
        async applyLanguage(code) {
          if (code === i18n.language()) { i18n.setLanguage(code); return; }
          try { await datasets.flushSaves(); } catch (_err) { /* best effort before the reload */ }
          i18n.setLanguage(code);
          this.reload();
        }

        /** Reload the page; a new language applies everywhere after a reload. Tests replace this method. */
        reload() {
          const target = withoutLangParam(location.href);
          if (target) location.replace(target); else location.reload();
        }

        /** Commands always available in the palette: modes, datasets, the workspace, theme and help. */
        builtinCommands() {
          const state = this.store.get();
          const cmds = shownModes().map((id) => ({ id: 'mode:' + id, label: t('palette.goto', { mode: t('mode.' + id) }), lead: t('palette.goto', { mode: '|' }).split('|')[0], hint: t('mode.' + id + '.desc'), group: t('palette.group.modes'), icon: MODE_ICONS[id], place: 4, run: () => this.choose(id) }));
          const kinds = D.require('data/kinds');
          for (const d of state.datasets) {
            cmds.push({
              id: 'dataset:' + d.id, label: kinds.nameAmong(d, state.datasets), group: t('palette.group.datasets'), icon: kinds.lookOf(d).icon, keywords: [t('shell.datasets'), d.shortName || ''],
              hint: datasetList.kindSummary(d),
              run: () => { this.store.set({ selectedId: d.id }); if (!this.store.get().mode || this.store.get().mode === 'inhamta') this.activate('bearbeta'); },
            });
          }
          cmds.push({ id: 'workspace', label: t('datasets.storage.title'), hint: t('datasets.backup'), group: t('palette.group.actions'), icon: 'hard-drive', run: () => this.openWorkspace() });
          cmds.push({ id: 'settings', label: t('shell.settings'), hint: t('settings.app.tip'), group: t('palette.group.actions'), icon: 'settings', run: () => this.openSettings() });
          cmds.push({ id: 'theme', label: t('shell.theme'), group: t('palette.group.actions'), icon: THEME_ICON[theme.get()], run: () => this.toggleTheme() });
          for (const size of theme.TEXT_SIZES) cmds.push({ id: 'text:' + size, label: t('shell.textsize') + ': ' + D.inline(t('shell.textsize.' + size)), group: t('palette.group.actions'), icon: 'text-size', keywords: [t('shell.textsize.words')], run: () => { theme.setTextSize(size); this.fitTopbar(); } });
          // A deep link to the current mode and dataset (#/<mode>/<short name>), for notes, QR codes and e-mails.
          cmds.push({
            id: 'link', label: t('shell.link.copy'), hint: t('shell.link.hint'), group: t('palette.group.actions'), icon: 'link',
            run: () => {
              const s = this.store.get();
              const ds = s.datasets.find((d) => d.id === s.selectedId);
              const url = this.link(s.mode || 'hantera', ds ? (ds.shortName || ds.id) : '');
              return files.copyText(url).then(() => this.toast(t('shell.link.copied'), { kind: 'ok' }), () => this.toast(url, { kind: 'info', timeout: 15000 }));
            },
          });
          // Skanna QR-kod (P-222): a label's or a drawing's code opens its element or model here.
          cmds.push({ id: 'qr-scan', label: t('qrscan.title'), hint: t('qrscan.hint'), group: t('palette.group.actions'), icon: 'scan-line', keywords: ['QR', t('labels.title')],
            run: () => { D.ensure(['dela'], () => D.require('ui/share/element-qr')).then((m) => m.scan(this)).catch((err) => this.toast(String((err && err.message) || err), { kind: 'error' })); } });
          if (tier.shows('command:assistant')) cmds.push({ id: 'assistant', label: t('assistant.title'), hint: t('assistant.open.hint'), group: t('palette.group.actions'), icon: 'sparkles', keywords: ['AI'], run: () => this.openAssistant() });
          cmds.push({ id: 'tier', label: t('tier.title'), hint: t('tier.' + tier.keyOf(tier.current())), group: t('palette.group.actions'), icon: 'layers', keywords: [t('tier.documents'), t('tier.bim-gis'), t('tier.experimental')], run: () => this.openSetting('tier') });
          for (const [name, icon] of [['network', 'wifi'], ['components', 'package'], ['country', 'globe'], ['rulesets', 'book-open']]) {
            const title = { network: 'consent.settings.title', components: 'components.title', country: 'country.title', rulesets: 'rulesets.title' }[name];
            // The country is found by its own name too: a person writes Norge, not the setting's name (P-2412).
            const words = D.require('ui/find-words').of('setting', name).concat(name === 'country' ? D.require('data/country').PACKAGES.map((/** @type {any} */ c) => t('country.' + c.code)) : []);
            cmds.push({ id: 'setting:' + name, label: t(title), hint: t('shell.setting.hint'), group: t('palette.group.actions'), icon, keywords: [t('shell.settings')], words, run: () => this.openSetting(name) });
          }
          // The rest of the workspace's page (Hantera).
          // The theme and the text sizes are commands of their own and answer to those words; Utseende answers to its name.
          for (const [name, icon, title] of [['backup', 'download', 'datasets.backup'], ['restore', 'package', 'datasets.restore'], ['folder', 'folder', 'folder.title'], ['storage', 'hard-drive', 'datasets.storage.place'], ['look', 'sun', 'settings.look']]) cmds.push({ id: 'setting:' + name, label: t(title), words: name === 'look' ? [] : D.require('ui/find-words').of('setting', name), hint: t(name === 'look' ? 'shell.setting.hint' : 'datasets.setting.hint'), group: t('palette.group.actions'), icon, keywords: [t('shell.settings')], run: () => this.openSetting(name) });
          cmds.push({ id: 'log', label: t('shell.log'), hint: t('shell.toggle.drawer'), group: t('palette.group.actions'), icon: 'panel-bottom', run: () => this.toggle('drawer') });
          cmds.push({ id: 'ai-log', label: t('ailog.title'), hint: t('ailog.tab.tip'), group: t('palette.group.actions'), icon: 'sparkles', run: () => this.showAiLog() });
          cmds.push({ id: 'help', label: t('shell.help'), hint: t('app.version', { version: D.version }), group: t('palette.group.actions'), icon: 'circle-help', run: () => this.showHelp() });
          cmds.push({ id: 'lang', label: t('lang.title'), hint: i18n.LANGUAGES.map((l) => l.label).join(' · '), group: t('palette.group.actions'), icon: 'languages', run: () => this.chooseLanguage() });
          cmds.push({ id: 'course', label: t('course.open'), hint: t('course.open.hint'), group: t('palette.group.actions'), icon: 'graduation-cap', keywords: [t('course.title')], run: () => this.course.open() });
          cmds.push({ id: 'update', label: t('update.check'), group: t('palette.group.actions'), icon: 'refresh-cw', run: () => this.showHelp().then((p) => { if (p) p.checkUpdate(); }) });
          return cmds;
        }

        /** Append to the log drawer and the console. */
        log(message, kind = 'info') {
          const now = new Date();
          const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
          // The newest is in view, unless the person has scrolled up to read.
          const list = this.logList; const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
          list.appendChild(h('li', { 'data-kind': kind }, h('time', { text: time }), h('span', { text: message })));
          if (atEnd) list.scrollTop = list.scrollHeight;
          (kind === 'error' ? console.error : console.log)('[dataspatium] ' + message);
        }

        /** Writes down a message that found no free place and was taken away, unless the log has it already. @param {string} text @param {string} kind */
        logOnce(text, kind) { if (!Array.from(this.logList.children).slice(-20).some((li) => li.lastElementChild.textContent.includes(text))) this.log(text, kind); }
        toast(message, opts) { return overlays.toast.show(message, opts); }
        /** Said when something needs a dataset and none is chosen: choose one, or with an empty workspace take one in. */
        needDataset() {
          if (this.store.get().datasets.length) this.toast(t('shell.select.dataset'), { kind: 'warn' });
          else this.toast(t('shell.no.datasets.hint'), { kind: 'warn', timeout: 8000, action: { label: t('mode.inhamta'), onClick: () => this.activate('inhamta') } });
        }
        setStatus(status) { this.store.set({ status }); }

        /** The log as text, a line per event, to the clipboard. */
        copyLog() {
          const text = Array.from(this.logList.children, (li) => Array.from(li.children, (x) => x.textContent).join(' ')).join('\n');
          return files.copyText(text).then(() => this.toast(t('common.copied'), { kind: 'ok' }), () => this.toast(t('shell.log.copy.failed'), { kind: 'warn' }));
        }
        showHelp() {
          // The handbook (ui/help) opens at the chapter of the active mode; the update check lives in its footer.
          const st = this.store.get(); const chosen = st.datasets.find((d) => d.id === st.selectedId);
          return D.ensure(['help'], () => D.require('ui/help').openForMode(st.mode || 'inhamta', chosen ? chosen.kind : ''))
            .catch((err) => { console.error(err); this.toast(t('help.error'), { kind: 'warn' }); });
        }
      }

      /**
       * `href` without its `lang` parameter, which would override a newly chosen language at the reload;
       * null when there is none.
       * @param {string} href
       * @returns {string|null}
       */
      function withoutLangParam(href) {
        const url = new URL(href);
        if (!url.searchParams.has('lang')) return null;
        url.searchParams.delete('lang');
        return url.toString();
      }

      function create(root) { return new Shell(root); }
      return { create, Shell, MODES, shownModes, MODE_ICONS, withoutLangParam };
    });
})();
