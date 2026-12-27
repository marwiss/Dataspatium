// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Browser for an OpenCDE source in Inhämta: sign in with the server's OAuth2 flow (popup, or paste the callback
 * address under file://), choose a project, and fetch its topics, comments, viewpoint components, events or files
 * as tables with "Spara som datamängd". "Hämta dokument" opens the server's own selection page (Documents API);
 * the chosen files are downloaded and imported like files dropped on the app (IFC models become model datasets). The card IFC-DB shows
 * the server's graph through its read-only graph query (ui/api/graph-workbench), or says how to reach it when that is off. The card
 * Projektets geodata (ui/api/cde-geo-panel) offers the project's geodata as a geodata source, and its files where the server takes them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/opencde-view', ['ui/base', 'ui/basic', 'ui/overlays', 'api/families/opencde', 'api/families/opencde-admin', 'api/graph-source', 'api/secrets', 'api/runner', 'io/import', 'ui/api/cde-log-card', 'ui/api/admin-panel', 'ui/api/graph-workbench', 'ui/api/manage-panel', 'ui/api/cde-geo-panel', 'platform/tier', 'platform/storage/places', 'platform/consent', 'ui/api/cde-addresses', 'api/families/opencde-answers', 'api/families/opencde-local'], (base, basic, overlays, opencde, admin, graphSource, secrets, runner, importer, cdeLogCard, adminPanel, workbench, managePanel, geoPanel, tier, places, consent, cdeAddresses, answers, local) => {
    const { h, t, i18n, replace } = base;
    const PREVIEW_ROWS = 500;
    const KINDS = [
      { id: 'topics', fetch: (c, p) => opencde.fetchTopics(c, p) },
      { id: 'comments', fetch: (c, p) => opencde.fetchComments(c, p) },
      { id: 'components', fetch: (c, p) => opencde.fetchComponents(c, p) },
      { id: 'events', fetch: (c, p) => opencde.fetchEvents(c, p) },
      { id: 'files', fetch: (c, p) => opencde.fetchFiles(c, p) },
    ];

    /** @param {{connector: any, log?: Function, onDataset?: Function}} api */
    function create(api) {
      const { connector } = api;
      const s = { busy: '', error: '', user: null, projects: null, projectId: '', result: null, saving: false, saved: '', manual: null, callback: '', files: null, rights: null, fetching: '', note: '', readingOf: '', picking: null, revisions: false, fallback: false, answers: false, addresses: false };
      // The kept consent read now, without asking, so that Logga in can open its window while the click still counts.
      consent.state('opencde').catch(() => null);
      answers.recall(connector);
      /** Stops listening for the callback page of a sign-in in a tab of its own (the fallback). */
      let stopListening = () => {};
      const el = h('div', { class: 'dm-stack' });
      const unsubscribe = secrets.subscribe(() => render());
      /** Fäst i Hantera follows the places, also when the pin is taken away in Hantera. */
      const unsubPlaces = places.subscribe(() => render());
      places.load().then(() => render()).catch(() => {});
      /** Something was sent to the project shown, from another place of the app: its files are read again if they are listed (P-2429). */
      const unsubSent = D.require('ui/datasets/server-place').subscribe((id, projectId) => { if (id === connector.id && projectId === s.projectId) void rereadFiles(); });
      /** Fäst i Hantera or Ta bort från Hantera: the server as a place in Hantera's tree (ui/datasets/server-place); no token is kept with it. */
      function pinButton() {
        const pinned = places.serverOf(connector.id);
        return basic.button({
          label: t(pinned ? 'places.server.unpin' : 'places.server.pin'), icon: pinned ? 'x' : 'database', size: 'sm', variant: 'ghost',
          title: t(pinned ? 'places.server.unpin.tip' : 'places.server.pin.tip', { name: connector.name }), 'data-opencde-pin': pinned ? 'on' : 'off',
          onClick: async () => {
            try {
              if (pinned) await places.forget(pinned.id); else await places.pinServer(connector);
              overlays.toast.show(t(pinned ? 'places.server.unpinned' : 'places.server.pinned', { name: connector.name }), { kind: 'ok' });
            } catch (err) { fail(err); render(); }
          },
        });
      }
      const project = () => (s.projects || []).find((p) => p.project_id === s.projectId) || null;
      const log = (msg, kind) => { if (api.log) api.log(msg, kind || 'ok'); };
      /** What the app has sent to this server, in a card of its own at the bottom. */
      const logCard = cdeLogCard.create(connector, { log, onDataset: (m) => { if (api.onDataset) api.onDataset(m); } });
      /** The server's administration (Dataregium's extension), a card of its own that stays hidden for servers without the API. */
      const adminUi = adminPanel.create({ connector, ctx: api.ctx, log, onDataset: (m) => { if (api.onDataset) api.onDataset(m); } });
      /** The project's members for a manager (Dataregium's project administration), hidden for servers without it. */
      const manageUi = managePanel.create({ connector, log });
      /** The project's geodata (Dataregium's geodata module), hidden for servers without it. */
      const geoUi = geoPanel.create({ connector, ctx: api.ctx, log, onConnector: (c) => { if (api.onConnector) api.onConnector(c); } });
      /** The server's addresses, typed when its own answers cannot be used (ui/api/cde-addresses). */
      const addressUi = cdeAddresses.create({ connector, onChange: (message) => { s.addresses = false; s.error = ''; log(message); overlays.toast.show(message, { kind: 'ok' }); render(); }, onProblem: () => render() });
      /** The answer about personal data in what is saved on this server (P-2410). */ const answerEl = h('div');
      D.ensure(['server-answer'], () => answerEl.append(D.require('ui/share/server-answer').row(connector.id))).catch((err) => D.log('opencde', 'server-answer', err));
      const profileUi = D.require('ui/api/profile-card').create({ connector, log, ctx: api.ctx });
      const fail = (err) => {
        const said = String((err && err.message) || err);
        s.error = said; log(`${connector.name}: ${said}`, 'error');
        // This computer's own server: what is missing is said instead, once it is known.
        if (local.isLocal(connector) && local.unanswered(err)) local.why(connector.baseUrl).then((out) => { if (s.error === said) { s.error = out.text; render(); } }).catch((e) => D.log('opencde', 'local', e));
      };
      /** A link that named a project and a document waits here while the user still has to sign in. */
      let pendingLink = null;
      /** The card IFC-DB, which appears when the server says it has a graph. */
      const graphEl = h('div', { class: 'dm-card dm-stack-sm', 'data-ifcgraph-card': '' });
      graphEl.hidden = true;
      /** The workbench, made once the session may use the graph query, and a model's request that waits for that sign-in. */
      let graphBench = null; let graphLink = null;
      function benchOnce() {
        if (!graphBench) {
          graphBench = workbench.create({
            connector, via: 'admin', ctx: api.ctx, log, onDataset: (m) => { if (api.onDataset) api.onDataset(m); }, onInspector: () => { if (api.refreshRight) api.refreshRight(); },
            run: graphSource.adminRunner(connector), store: opencde.graphStoreOf(s.caps),
            hint: t('ifcgraph.card.hint', { host: opencde.hostOf(connector.baseUrl) }),
          });
          graphBench.start();
        }
        return graphBench;
      }
      /** A model's page asked for its graph and the session may now read it, where the tier holds the IFC graph. */
      function followGraphLink() {
        if (!graphLink || !s.caps || !opencde.hasExtension(s.caps, 'graph_query') || !admin.hasAdminScope(connector) || !shows('cde.ifc-graph')) return;
        const link = graphLink; graphLink = null;
        benchOnce().follow(link).catch((err) => D.log('opencde-view', err));
      }
      async function graphSignIn() {
        await adminUi.signIn();
        if (opencde.signedIn(connector) && !s.projects) { try { await afterSignIn(); } catch (err) { fail(err); } }
        render();
        followGraphLink();
      }
      /** The Neo4j source dialog, with the address the server announces. @param {string} [address] */
      async function addBoltSource(address) {
        const created = await D.require('ui/api/family-dialog').open(api.ctx, { family: 'neo4j', values: { baseUrl: address || '' } });
        if (created && api.onConnector) api.onConnector(created);
      }
      /** What the tier in effect and this server's own tier show (platform/tier). @param {string} feature */
      const shows = (feature) => tier.shows(feature, { server: connector.id });
      function renderGraphCard() {
        const caps = s.caps;
        graphEl.hidden = !caps || !opencde.hasExtension(caps, 'ifcgraph') || !shows('cde.ifc-graph');
        if (graphEl.hidden) { replace(graphEl); return; }
        const viaQuery = opencde.hasExtension(caps, 'graph_query');
        const bolt = caps.extensions.ifcgraph.bolt || '';
        const head = h('strong', { text: t('ifcgraph.title') });
        if (viaQuery && admin.hasAdminScope(connector)) { replace(graphEl, head, benchOnce().el); return; }
        replace(graphEl, head,
          viaQuery ? h('p', { class: 'dm-help dm-small', text: t(graphLink ? 'ifcgraph.card.signin.link' : 'ifcgraph.card.signin') }) : null,
          bolt ? h('p', { class: 'dm-help dm-small', text: t('ifcgraph.card.bolt', { url: bolt }) }) : null,
          !viaQuery && !bolt ? h('p', { class: 'dm-help dm-small', text: t('ifcgraph.card.closed') }) : null,
          h('div', { class: 'dm-row-wrap' },
            viaQuery ? basic.button({ title: t('tip.admin.signin'), label: t('admin.signin'), icon: 'lock', size: 'sm', 'data-ifcgraph-signin': '', onClick: graphSignIn }) : null,
            basic.button({ label: t('ifcgraph.card.add'), icon: 'database', size: 'sm', title: t('ifcgraph.card.add.hint'), 'data-ifcgraph-bolt': '', onClick: () => addBoltSource(bolt) })));
      }

      /** The sign-in and what is read after it are one errand (K41). */
      const signIn = () => D.require('platform/consent').during(signInNow);
      async function signInNow() {
        if (s.busy) return;
        // Opened before anything is awaited: Firefox blocks a sign-in window opened later than the click.
        const early = opencde.openLoginWindow(connector);
        s.busy = 'login'; s.error = ''; render();
        try {
          const known = opencde.redirectUri(); s.answers = !known && opencde.answersApp(connector); if (s.answers) render();
          if (known || await opencde.returnPage(connector)) await opencde.login(connector, { window: early });
          else { if (early) early.close(); s.manual = await opencde.manualStart(connector, answers.MANUAL_REDIRECT); window.open(s.manual.url, '_blank', 'noopener'); s.busy = ''; render(); return; }
          await afterSignIn();
        } catch (err) {
          if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } }
          // The popup could not answer (blocked, closed, or cut off by the server's opener policy): the same sign-in in a tab of its
          // own. The app listens for its callback page and goes on by itself; the field for the address is the reserve. A blocked
          // window is not opened again unasked (the browser would block it too): the user opens the tab with the button.
          // A wait the user stopped is no error. The tab goes on with the popup's own request: a popup cut off by the opener policy
          // is still open, and the user who signs in there must not get an address of a sign-in the app has forgotten.
          const unfinished = opencde.resumeStart(connector);
          if (isCancelled(err)) { /* the user pressed Avbryt */ } else if (opencde.redirectUri() && isPopupFailure(err)) {
            try {
              s.manual = unfinished || await opencde.manualStart(connector, opencde.redirectUri());
              const blocked = String(err.message) === t('opencde.err.popup');
              listenForTab();
              if (!blocked) window.open(s.manual.url, '_blank', 'noopener');
              s.note = t(blocked ? 'opencde.manual.blocked' : 'opencde.manual.fallback'); s.fallback = true;
            } catch (err2) { fail(err2); }
          } else {
            fail(err);
            // From a file a closed window is the person's no; one the browser stopped leaves the way with the pasted address.
            if (!opencde.redirectUri() && String(err && err.message) === t('opencde.err.popup')) { try { s.manual = await opencde.manualStart(connector, answers.MANUAL_REDIRECT); } catch (err2) { fail(err2); } }
          }
        }
        s.busy = ''; render();
        await followLink();
      }
      const isPopupFailure = (err) => { const m = String((err && err.message) || ''); return [t('opencde.err.popup'), t('opencde.err.timeout'), t('opencde.err.closed')].includes(m); };
      const isCancelled = (err) => String((err && err.message) || '') === t('opencde.err.cancelled');
      /** The sign-in in its own tab answers through its callback page: only the address of this sign-in (its state) is taken. */
      function listenForTab() {
        stopListening();
        const started = s.manual;
        const ours = (href) => { try { return new URL(href).searchParams.get('state') === started.state; } catch (_e) { return false; } };
        stopListening = opencde.listenCallback((href) => { if (s.manual !== started) return; s.callback = href; finishManual(); }, ours);
      }
      /** The fallback is over: signed in (here or in another card), or abandoned. */
      function endFallback() {
        stopListening(); stopListening = () => {};
        s.manual = null; s.callback = '';
        if (s.fallback) { s.note = ''; s.fallback = false; }
      }
      /** Shown while a popup is waiting for the user, who may otherwise sit for five minutes if the window was closed unseen. */
      const cancelButton = () => basic.button({ label: t('common.cancel'), size: 'sm', title: t('opencde.cancel.hint'), 'data-opencde-cancel': '', onClick: () => opencde.cancelPopup() });
      async function finishManual() {
        if (!s.manual) return;
        if (!s.callback.trim()) { s.error = t('opencde.manual.empty'); render(); return; }
        s.busy = 'login'; s.error = ''; render();
        try { await opencde.manualFinish(connector, s.manual, s.callback.trim()); endFallback(); s.note = ''; await afterSignIn(); } catch (err) { fail(err); }
        s.busy = ''; render();
        await followLink();
      }
      /** Who is signed in. A server that does not let the browser read that still gives its projects. */
      async function readUser() {
        try { s.user = await opencde.currentUser(connector); } catch (err) {
          if (err && (err.kind === 'auth' || err.status === 401)) throw err;
          s.user = { id: '', name: '' };
          log(t('opencde.user.unread', { host: opencde.hostOf(connector.baseUrl), error: String((err && err.message) || err) }), 'warn');
        }
      }
      async function afterSignIn() {
        if (!read) readServer();
        await readUser();
        const who = s.user.name || s.user.id;
        log(who ? t('opencde.signed.in', { name: who, host: opencde.hostOf(connector.baseUrl) }) : t('opencde.signed.in.plain', { host: opencde.hostOf(connector.baseUrl) }));
        await loadProjects();
      }
      async function loadProjects() {
        // The projects are the BCF API's. A server with the Documents API alone has none to list: its documents come through its
        // own page, which asks for the project itself.
        if (!opencde.hasBcf(connector)) { s.projects = []; s.projectId = ''; s.rights = null; s.files = null; return; }
        s.projects = await opencde.projects(connector);
        if (!s.projectId || !project()) s.projectId = s.projects[0] ? s.projects[0].project_id : '';
        await loadRights();
      }
      /** Another project is chosen: what was read of the one before goes, and what is still being read of it writes nothing here (P-2239). @param {string} id */
      function useProject(id) { s.projectId = id; s.result = null; s.saved = ''; s.files = null; s.error = ''; if (s.busy && s.busy === s.readingOf) s.busy = ''; s.readingOf = ''; reading = null; }
      /** What the user may do in the chosen project, said in words so that nobody wonders why a button is missing later. */
      async function loadRights() {
        s.rights = null; s.files = null;
        if (!s.projectId) return;
        const id = s.projectId;
        try { const rights = await opencde.rights(connector, id); if (s.projectId === id) s.rights = rights; } catch (err) { D.log('opencde', 'rights', err); }
      }
      /** The reading of the project under way (its files, or a kind of table): only the last one begun writes here. @type {any} */ let reading = null;
      /** The project's files, as the server lists them. */
      async function loadFiles() {
        if (s.busy || !s.projectId) return;
        const id = s.projectId; const read = {}; reading = read; const here = () => s.projectId === id && reading === read;
        s.busy = s.readingOf = 'files'; s.error = ''; render();
        try { const files = await opencde.filesList(connector, id); if (!here()) return; s.files = files; log(t('opencde.files.loaded', { n: i18n.formatNumber(s.files.length) })); s.canGeometry = await opencde.canGeometry(connector).catch(() => false); const may = await D.require('data/ifc-runs').may(connector, id).catch(() => null); s.canCheck = !!may && may.allowed; const caps = await opencde.containersOf(connector).catch(() => null); s.revisions = !!caps && caps.parts.includes('transitions'); if (caps && caps.parts.includes('list')) await addTitles(id, files); } catch (err) { if (here()) fail(err); }
        if (!here()) return;
        s.busy = ''; render();
      }
      /** Each document's title on the server beside its file's name: two documents can have files of the same name. @param {string} id the project @param {any[]} files */
      async function addTitles(id, files) {
        try {
          const titles = new Map((await opencde.containersIn(connector, id)).map((/** @type {any} */ c) => [c.document_id, String(c.title || '')]));
          for (const f of files) { const title = titles.get(f.documentId) || ''; f.title = title !== f.filename ? title : ''; }
        } catch (err) { D.log('opencde', 'titles', err); }
      }
      /** The files listed are read again after what may have changed them; nothing is read that the person has not asked to see. */
      async function rereadFiles() { if (s.files && !s.busy && opencde.signedIn(connector)) await loadFiles(); }
      /** The link's request waits in the store until this source's view starts; it is taken once. */
      function takeDeepLink() {
        const st = api.ctx && api.ctx.store;
        const p = st && typeof st.get === 'function' ? st.get().pendingCde : null;
        if (!p || p.connectorId !== connector.id) return null;
        st.set({ pendingCde: null });
        return p;
      }
      /** A link named a project and maybe a document (#/inhamta/opencde?…&project=…&document=…&version=…): choose and fetch them. */
      async function applyDeepLink(p) {
        if (!s.projects) await loadProjects();
        if (p.projectId) {
          if (!(s.projects || []).some((x) => x.project_id === p.projectId)) { s.error = t('opencde.deeplink.noproject'); render(); return; }
          if (s.projectId !== p.projectId) { useProject(p.projectId); await loadRights(); }
          log(t('opencde.deeplink.project', { project: (project() || {}).name || p.projectId }));
        }
        render();
        if (!p.documentId) return;
        await loadFiles();
        const latest = (s.files || []).find((f) => f.documentId === p.documentId);
        if (!latest) { s.error = t('opencde.deeplink.nodocument'); render(); return; }
        // The list has the latest version of each document only: another one is asked for by itself, and the latest never stands in for it (P-3237).
        const entry = p.versionIndex == null || Number(latest.versionIndex) === Number(p.versionIndex) ? latest : await opencde.versionEntry(connector, p.documentId, Number(p.versionIndex));
        if (!entry) { s.error = t('opencde.deeplink.noversion', { version: String(p.versionIndex), name: latest.title || latest.filename }); render(); return; }
        await fetchFile(entry);
      }
      /** After a sign-in: the link that waited is followed. */
      async function followLink() {
        if (!pendingLink || !opencde.signedIn(connector)) return;
        const p = pendingLink; pendingLink = null; s.note = '';
        try { await applyDeepLink(p); } catch (err) { fail(err); }
        render();
      }
      const isBundle = (f) => /\.dataspatium\.zip$/i.test(String(f.filename || ''));
      /** One file becomes a dataset of its own kind: a model, a document, a table; a bundle is received as a whole. */
      async function fetchFile(entry) {
        if (s.fetching) return;
        s.fetching = entry.reference; s.error = ''; render();
        try {
          if (isBundle(entry)) {
            // A workspace bundle from a colleague: the same door as a bundle file dropped in Inhämta.
            const file = await opencde.downloadFile(connector, entry);
            const res = await D.require('ui/share/bundle').receiveFile(api.ctx, file);
            if (res) log(t('opencde.file.received', { name: entry.filename }));
            s.fetching = ''; render();
            return;
          }
          const meta = await opencde.importFile(connector, project() || { project_id: s.projectId, name: '' }, entry);
          log(t('opencde.file.imported', { name: meta.name }));
          overlays.toast.show(t('opencde.file.imported', { name: meta.name }), { kind: 'ok' });
          if (api.onDataset) api.onDataset(meta);
        } catch (err) { fail(err); }
        s.fetching = ''; render();
      }
      /** A model too large to read here (step 4): the server's geometry and the elements from its queries, after a choice of detail. */
      async function fetchLarge(entry) {
        if (s.fetching) return;
        const choice = { lod: 'full' };
        const body = h('div', { class: 'dm-stack-sm', 'data-opencde-large': '' },
          h('p', { class: 'dm-help dm-small', text: t('large.hint') }),
          basic.select(t('large.lod'), [{ value: 'full', label: t('large.lod.full') }, { value: 'box', label: t('large.lod.box') }], choice.lod, (v) => { choice.lod = v; }));
        const ok = await overlays.dialog.open({ title: t('large.title'), help: 'server', body, actions: [{ label: t('common.cancel'), value: false }, { label: t('large.run'), variant: 'primary', value: true, primary: true }] });
        if (ok !== true) return;
        s.fetching = entry.reference; s.error = ''; render();
        try {
          log(t('large.working'));
          const meta = await overlays.dialog.waiting({ title: t('large.title'), label: t('large.working') }, (signal, _share, say) => D.require('data/model-server').fetchLarge(connector, project() || { project_id: s.projectId, name: '' }, entry,
            { lod: choice.lod, signal, onWait: (n) => say(t('large.waiting', { n: Math.round(n) })) }));
          if (!meta) { s.fetching = ''; render(); return; }
          const done = t('large.done', { name: meta.name, n: i18n.formatNumber((meta.model && meta.model.rows) || 0), lod: t('large.lod.' + choice.lod) });
          log(done); overlays.toast.show(done, { kind: 'ok' });
          if (api.onDataset) api.onDataset(meta);
        } catch (err) { fail(err); }
        s.fetching = ''; render();
      }
      async function signOut() {
        s.busy = 'logout'; render();
        try { await opencde.logout(connector); } catch (err) { fail(err); }
        s.user = null; s.projects = null; s.result = null; s.busy = ''; render();
      }
      async function fetchKind(kind) {
        if (s.busy || !s.projectId) return;
        const id = s.projectId; const read = {}; reading = read; const here = () => s.projectId === id && reading === read;
        s.busy = s.readingOf = kind.id; s.error = ''; s.saved = ''; render();
        try {
          const out = await kind.fetch(connector, id);
          if (!here()) return;
          s.result = Object.assign(out, { kind: kind.id, name: `${(project() || {}).name || connector.name}: ${t('opencde.kind.' + kind.id)}` });
          log(t('opencde.fetched', { what: t('opencde.kind.' + kind.id), n: i18n.formatNumber(out.rows.length) }));
        } catch (err) { if (!here()) return; s.result = null; fail(err); }
        s.busy = ''; render();
      }
      async function saveTable(name) {
        const r = s.result; if (!r || s.saving) return;
        s.saving = true; render();
        try {
          const meta = await runner.toDataset({ columns: r.columns, rows: r.rows, meta: {} }, { name: name || r.name, description: opencde.describe(connector, t('opencde.kind.' + r.kind), (project() || {}).name), source: { kind: 'api', connectorId: connector.id, connectorName: connector.name, family: 'opencde', opencde: { kind: r.kind, projectId: s.projectId }, fetchedAt: new Date().toISOString() } });
          s.saved = t('api.saved', { name: meta.name, rows: i18n.formatNumber(meta.rowCount) });
          log(s.saved);
          if (api.onDataset) api.onDataset(meta);
        } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); }
        s.saving = false; render();
      }
      /** Documents API: the user selects on the server's page; every chosen file is downloaded and imported. */
      async function fetchDocuments() {
        // Pressed again while the server's window waits: that one is let go and another opened (P-2432).
        if (s.picking && (s.picking.chosen || !opencde.cancelPopup())) return;
        if (!opencde.redirectUri()) { s.error = t('opencde.err.file.documents'); render(); return; }
        // Not `busy`: the rest of the view answers while the window is open.
        const pick = { chosen: false }; s.picking = pick; s.error = ''; render();
        try {
          const selected = await opencde.selectDocuments(connector);
          pick.chosen = true; render();
          if (!selected) { log(t('opencde.documents.cancelled'), 'warn'); }
          else {
            let n = 0;
            for (const version of selected.documents || []) {
              let meta;
              try {
                const file = await opencde.downloadVersion(connector, version);
                meta = await importer.run(file, {}, null, version.title || undefined);
              } catch (err) {
                // A file the tier does not read (a BCF file below BIM och GIS) is skipped in the tier's words, and the rest come.
                if (err && err.tierFeature) { log(`${version.title || ''}: ${err.message}`, 'warn'); continue; }
                throw err;
              }
              // The dataset remembers its document and version (source.cde), as one fetched from the project's files does: Föreslå,
              // the proposals and Jämför versioner need it. The server's page chose the project, so it is found among the person's.
              // A server with the Documents API alone has no projects to name, and its model only learns its STEP ids.
              if (meta && version.document_id && version.version_index && !opencde.hasBcf(connector)) { if (meta.kind === 'model') await opencde.seedStepIds(connector, meta.id, String(version.document_id), Number(version.version_index)); }
              else if (meta && version.document_id && version.version_index) {
                const docId = String(version.document_id);
                const where = await opencde.projectOfDocument(connector, docId, s.projects || await opencde.projects(connector).catch(() => []), s.projectId);
                const entry = { filename: (version.file_description && version.file_description.name) || version.title || 'document', reference: opencde.versionReference(connector, version), documentId: docId, versionIndex: Number(version.version_index), ifcProject: null };
                if (where) await opencde.linkDocument(connector, where, entry, meta.id);
                else {
                  log(t('opencde.documents.unlinked', { name: meta.name }), 'warn');
                  if (meta.kind === 'model') await opencde.seedStepIds(connector, meta.id, docId, Number(version.version_index));
                }
              }
              n++;
              if (api.onDataset && meta) api.onDataset(meta);
            }
            log(t('opencde.documents.imported', { n: i18n.formatNumber(n) }));
            overlays.toast.show(t('opencde.documents.imported', { n: i18n.formatNumber(n) }), { kind: 'ok' });
          }
        } catch (err) { if (s.picking === pick) fail(err); }
        if (s.picking !== pick) return;
        s.picking = null; render();
        // The server's page can take files in as well as give them out.
        await rereadFiles();
      }

      function render() {
        const signed = opencde.signedIn(connector);
        if (signed && (s.manual || s.fallback)) endFallback();
        const bcfApi = opencde.hasBcf(connector);
        // Why the server's answers cannot be used, with the fields to type them, until they hold or the person has typed them.
        const problem = !signed && connector.family && connector.family.problem;
        const typing = !signed && (!!problem || s.addresses);
        if (typing) addressUi.render();
        const lacks = lacksText();
        const head = h('div', { class: 'dm-card dm-stack-sm' },
          h('div', { class: 'dm-row' }, h('strong', { text: t('opencde.title') }), local.isLocal(connector) ? h('dm-badge', { text: t('opencde.local.badge'), 'data-tip': t('opencde.local.badge.tip'), 'data-opencde-local': '' }) : null, h('dm-badge', { kind: signed ? 'ok' : 'warn', text: !signed ? t('opencde.status.out') : s.user && (s.user.name || s.user.id) ? t('opencde.status.in', { name: s.user.name || s.user.id }) : t('opencde.status.in.plain') })),
          h('p', { class: 'dm-help dm-small', text: t(bcfApi && !opencde.hasDocuments(connector) ? 'opencde.hint.bcf' : 'opencde.hint', { host: opencde.hostOf(connector.baseUrl) }) }),
          s.caps && s.caps.present ? h('p', { class: 'dm-help dm-xs', 'data-opencde-capabilities': '', text: capsText(s.caps) }) : null,
          shows('cde.bcf') && bcfApi && !(problem && !connector.family.bcfVersions) ? versionRow() : null,
          lacks ? h('p', { class: 'dm-help dm-xs', 'data-opencde-lacks': '', text: lacks }) : null,
          h('div', { class: 'dm-row-wrap' },
            signed ? basic.button({ label: t('opencde.signout'), title: t('tip.signout'), icon: 'lock', size: 'sm', loading: s.busy === 'logout', onClick: signOut }) : basic.button({ title: t('tip.cde.signin'), label: t('opencde.signin'), icon: 'chevron-right', variant: s.manual ? null : 'primary', loading: s.busy === 'login', 'data-opencde-signin': '', onClick: signIn }),
            !signed && s.busy === 'login' && !s.manual && (opencde.redirectUri() || s.answers) ? cancelButton() : null,
            pinButton(),
            !signed && !problem ? basic.button({ label: t('opencde.addresses.title'), icon: 'settings', size: 'sm', variant: 'ghost', title: t('opencde.addresses.open.hint'), 'aria-pressed': String(s.addresses), 'data-opencde-addresses': '', onClick: () => { s.addresses = !s.addresses; addressUi.state.values = null; render(); } }) : null,
            signed && !s.projects ? basic.button({ title: t('tip.cde.projects'), label: t('opencde.projects.load'), size: 'sm', onClick: async () => { s.busy = 'projects'; render(); try { if (!s.user) await readUser(); await loadProjects(); } catch (err) { fail(err); } s.busy = ''; render(); } }) : null),
          s.manual ? manualBox() : null,
          s.error && !(problem && s.error === answers.textOf(problem)) ? h('p', { class: 'dm-error', text: s.error }) : null,
          s.note ? h('p', { class: 'dm-help', text: s.note }) : null, answerEl);
        // What the server told an administrator or a manager goes with the sign-in, and so does the graph with its chosen node (J119, J131).
        adminUi.sync(); manageUi.sync();
        if (graphBench && !admin.hasAdminScope(connector)) { graphBench.destroy(); graphBench = null; if (api.refreshRight) api.refreshRight(); }
        const nodes = typing ? [head, addressUi.el] : [head];
        /** Hämta dokument: the server's own page (Documents API), which needs no project of the BCF API. */
        const documents = () => (opencde.hasDocuments(connector) ? [
          basic.button({ label: t('opencde.documents.fetch'), icon: 'download', size: 'sm', loading: !!s.picking && s.picking.chosen, title: t('opencde.documents.hint'), 'data-opencde-documents': '', onClick: fetchDocuments }),
          s.picking && !s.picking.chosen ? cancelButton() : null,
          s.picking && !s.picking.chosen ? h('p', { class: 'dm-help dm-xs', 'data-opencde-picking': '', text: t('opencde.documents.waiting') }) : null] : []);
        if (signed && s.projects && bcfApi) {
          const sel = /** @type {any} */ (h('dm-select', { label: t('opencde.project') }));
          sel.options = s.projects.map((p) => ({ value: p.project_id, label: p.name }));
          sel.value = s.projectId;
          sel.addEventListener('change', () => { useProject(sel.value); loadRights().then(render); render(); });
          nodes.push(h('div', { class: 'dm-card dm-stack-sm' },
            s.projects.length ? sel : h('p', { class: 'dm-help', text: t('opencde.projects.none') }),
            h('div', { class: 'dm-row-wrap' },
              (shows('cde.bcf') ? KINDS : []).map((k) => basic.button({ title: t('tip.cde.kind'), label: t('opencde.kind.' + k.id), icon: k.id === 'topics' ? 'list' : k.id === 'components' ? 'box' : k.id === 'events' ? 'history' : k.id === 'files' ? 'file' : 'message-square', size: 'sm', loading: s.busy === k.id, variant: k.id === 'topics' ? 'primary' : undefined, onClick: () => fetchKind(k) })),
              documents()),
            shows('cde.bcf') ? h('p', { class: 'dm-help dm-xs', text: t('opencde.components.hint') }) : null,
            s.rights ? h('p', { class: 'dm-help dm-xs', 'data-opencde-rights': '', text: rightsText(s.rights) }) : null));
          nodes.push(filesCard());
          profileUi.update({ projectId: s.projectId, projectName: (project() || {}).name || '', files: s.files || [] });
          if (shows('cde.profile')) nodes.push(profileUi.el);
        } else {
          // A server with the Documents API alone has no projects to choose, and one whose projects could not be read still gives
          // its documents.
          if (signed && opencde.hasDocuments(connector) && s.busy !== 'projects') nodes.push(h('div', { class: 'dm-card dm-stack-sm', 'data-opencde-documents-card': '' }, h('div', { class: 'dm-row-wrap' }, documents())));
          profileUi.update({ projectId: '', files: [] });
        }
        const resultEl = h('div');
        // The project's geodata: the project chosen above, or one named by its id on a server without the BCF API's projects (or
        // whose projects could not be read); while they are read, no field.
        geoUi.update({ caps: s.caps, listed: !!(bcfApi && (s.projects || s.busy === 'projects')), projectId: s.projectId, projectName: (project() || {}).name || '' });
        nodes.push(resultEl, geoUi.el, graphEl, manageUi.el, adminUi.el, logCard.el);
        renderGraphCard();
        replace(el, nodes);
        renderResult(resultEl);
      }
      /** What the server is without, in words, once it has been asked or the person has said; a Dataregium of the geodata module alone has a view of its own. */
      function lacksText() {
        if (!connector.family || connector.family.geoOnly) return '';
        if (!opencde.hasBcf(connector)) return t('opencde.lacks.bcf');
        return opencde.hasDocuments(connector) ? '' : t('opencde.lacks.documents');
      }
      function rightsText(r) {
        const can = [];
        if (r.project.includes('createTopic')) can.push(t('opencde.rights.topics'));
        if (r.project.includes('createDocument')) can.push(t('opencde.rights.documents'));
        return can.length ? t('opencde.rights.can', { what: can.join(', ') }) : t('opencde.rights.read');
      }
      /** The project's files with a button each; models are marked, since they become model datasets. */
      function filesCard() {
        const rows = (s.files || []).map((f) => h('div', { class: 'dm-row dm-opencde-file', 'data-opencde-file': f.filename },
          h('span', { class: 'dm-grow dm-truncate' }, h('span', { text: f.title || f.filename }), h('span', { class: 'dm-help dm-xs', text: ' ' + [f.title ? f.filename : '', f.model ? t('opencde.file.model') : '', f.source, f.versionIndex ? t('opencde.file.version', { n: f.versionIndex }) : '', f.date ? i18n.formatDateTime(f.date) : ''].filter(Boolean).join(' · ') })),
          f.model && s.canGeometry && shows('cde.geometry') ? basic.button({ label: t('opencde.file.large'), icon: 'box', size: 'sm', loading: s.fetching === f.reference, title: t('opencde.file.large.hint'), 'data-opencde-large-button': f.filename, onClick: () => fetchLarge(f) }) : null,
          f.model && f.documentId && f.versionIndex && s.canCheck ? basic.button({ label: t('serverrun.check'), icon: 'cpu', size: 'sm', title: t('serverrun.check.tip'), 'data-opencde-check': f.documentId, onClick: () => D.require('ui/share/server-run').openCheck({ connectorId: connector.id, projectId: s.projectId, documentId: f.documentId, versionIndex: f.versionIndex }, f.title || f.filename) }) : null,
          s.revisions && f.documentId ? basic.button({ label: t('cde.actions.open'), icon: 'share-2', size: 'sm', title: t('cde.actions.open.tip'), 'data-opencde-actions': f.documentId, onClick: () => D.require('ui/datasets/server-actions').openFor(api.ctx, { connectorId: connector.id, projectId: s.projectId, documentId: f.documentId }) }) : null,
          basic.button({ label: t(isBundle(f) ? 'opencde.file.receive' : 'opencde.file.fetch'), icon: isBundle(f) ? 'package' : 'download', size: 'sm', loading: s.fetching === f.reference, title: t(isBundle(f) ? 'opencde.file.receive.hint' : 'opencde.file.fetch.hint'), onClick: () => fetchFile(f) })));
        return h('div', { class: 'dm-card dm-stack-sm', 'data-opencde-files': '' },
          h('div', { class: 'dm-row' }, h('strong', { class: 'dm-grow', text: t('opencde.files.title') }), basic.button({ title: t('tip.cde.files'), label: s.files ? t('opencde.files.again') : t('opencde.files.show'), icon: 'folder-open', size: 'sm', loading: s.busy === 'files', onClick: loadFiles })),
          h('p', { class: 'dm-help dm-xs', text: t('opencde.files.hint') }),
          opencde.bcfVersion(connector) === '2.1' ? h('p', { class: 'dm-help dm-xs', 'data-opencde-files-bcf21': '', text: t(opencde.hasDocuments(connector) ? 'opencde.files.bcf21.documents' : 'opencde.files.bcf21') }) : null,
          s.files && !s.files.length ? h('p', { class: 'dm-help', text: t('opencde.files.none') }) : null,
          rows.length ? h('div', { class: 'dm-stack-xs' }, rows) : null);
      }
      function manualBox() {
        const input = /** @type {any} */ (h('dm-input', { label: t('opencde.manual.paste'), placeholder: 'http://127.0.0.1/dataspatium-callback?code=…&state=…' }));
        input.value = s.callback;
        input.addEventListener('input', () => { s.callback = input.value; });
        return h('div', { class: 'dm-stack-sm' },
          h('p', { class: 'dm-help dm-small', text: t(s.fallback ? 'opencde.manual.hint.tab' : 'opencde.manual.hint') }),
          !s.fallback && opencde.lacksReturn(connector) ? h('p', { class: 'dm-help dm-small', 'data-opencde-file-return': '', text: t('opencde.manual.hint.local') }) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ title: t('tip.cde.manual'), label: t('opencde.manual.open'), icon: 'external-link', size: 'sm', onClick: () => window.open(s.manual.url, '_blank', 'noopener') })),
          input,
          h('div', { class: 'dm-row-wrap' }, basic.button({ title: t('tip.cde.finish'), label: t('opencde.manual.finish'), icon: 'check', variant: 'primary', size: 'sm', loading: s.busy === 'login', onClick: finishManual }), basic.button({ title: t('tip.cde.manual.cancel'), label: t('common.cancel'), variant: 'ghost', size: 'sm', onClick: () => { endFallback(); render(); } })));
      }
      function renderResult(resultEl) {
        const r = s.result; if (!r) { replace(resultEl); return; }
        const table = /** @type {any} */ (h('dm-table', { class: 'dm-table-tall' }));
        const rows = r.rows.slice(0, PREVIEW_ROWS);
        const nameInput = /** @type {any} */ (h('dm-input', { label: t('api.name') })); nameInput.value = r.name;
        replace(resultEl, h('div', { class: 'dm-card dm-stack' },
          h('div', { class: 'dm-row-wrap' }, h('strong', { text: t('api.result', { rows: i18n.formatNumber(r.rows.length), cols: r.columns.length }) })),
          h('div', { class: 'dm-table-wrap' }, table),
          s.saved ? h('p', { class: 'dm-success', text: s.saved }) : h('div', { class: 'dm-row-wrap dm-api-save' }, nameInput, basic.button({ label: t('api.save'), title: t('tip.dataset'), icon: 'save', variant: 'primary', loading: s.saving, onClick: () => saveTable(nameInput.value.trim()) }))));
        requestAnimationFrame(() => table.setData({ columns: r.columns.map((c) => ({ key: c, label: c, type: 'text' })), rowCount: rows.length, rowProvider: async (start, count) => rows.slice(start, start + count) }));
      }
      /** Which version of the BCF API this source speaks, with a choice when the server offers more than one. */
      function versionRow() {
        const list = opencde.bcfVersionsOf(connector, s.caps);
        const current = opencde.bcfVersion(connector);
        if (list.length < 2) return h('p', { class: 'dm-help dm-xs', 'data-opencde-bcf': current, text: t('opencde.bcf.speaks', { version: current }) });
        const sel = /** @type {any} */ (h('dm-select', { label: t('families.field.bcfVersion'), inline: true, title: t('opencde.bcf.choose.hint'), 'data-opencde-bcf-select': '' }));
        sel.options = list.map((v) => ({ value: v, label: 'BCF API ' + v }));
        sel.value = current;
        sel.addEventListener('change', () => changeVersion(sel.value));
        return h('div', { class: 'dm-row-wrap', 'data-opencde-bcf': current }, sel);
      }
      /** The same server through another version: what was read through the old one goes, and the projects are read again. */
      async function changeVersion(version) {
        if (version === opencde.bcfVersion(connector)) return;
        reading = null; s.busy = 'projects'; s.error = ''; s.result = null; s.files = null; s.rights = null; render();
        try {
          await opencde.setBcfVersion(connector, version);
          log(t('opencde.bcf.changed', { version }));
          if (opencde.signedIn(connector)) { await readUser(); await loadProjects(); }
        } catch (err) { fail(err); }
        s.busy = ''; render();
      }
      /** What the server offers beyond the specifications, for the line under the heading. */
      function capsText(caps) {
        const server = caps.server ? `${caps.server.name || 'Dataregium'}${caps.server.version ? ' ' + caps.server.version : ''}` : 'Dataregium';
        // An extension the app has no word for is counted, not named by the server's own (J128).
        const keys = Object.keys(caps.extensions).filter((k) => opencde.hasExtension(caps, k)); const known = keys.filter((k) => i18n.has('opencde.ext.' + k));
        const list = known.map((k) => t('opencde.ext.' + k)).concat(keys.length > known.length ? [t('opencde.ext.more', { n: keys.length - known.length })] : []);
        return t('opencde.caps', { server, list: list.length ? list.join(', ') : t('opencde.caps.none') });
      }
      /** What the server says of itself, for the page and its panels. */
      let read = false;
      function readServer() {
        read = true;
        opencde.capabilities(connector).then((caps) => { s.caps = caps; render(); followGraphLink(); }).catch((err) => D.log('opencde', 'capabilities', err));
        adminUi.start().catch((err) => D.log('opencde', 'admin', err));
        manageUi.start().catch((err) => D.log('opencde', 'manage', err));
      }
      function start() {
        s.caps = null;
        graphLink = graphSource.takeLink(api.ctx, connector);
        // A server on this computer is not called before the press: a link opened the page, and the browser may ask about the computer.
        if (opencde.signedIn(connector) || !local.isLocal(connector)) readServer();
        const link = takeDeepLink();
        const signed = opencde.signedIn(connector);
        if (link && !signed) { pendingLink = link; s.note = t('opencde.deeplink.signin'); }
        render();
        if (!signed) local.takeSignIn(connector.id, signIn);
        if (signed && !s.projects) {
          s.busy = 'projects'; render();
          Promise.resolve().then(async () => {
            try { await readUser(); await loadProjects(); } catch (err) { fail(err); }
            s.busy = ''; render();
            if (link) { try { await applyDeepLink(link); } catch (err) { fail(err); } render(); }
          });
        } else if (link && signed) {
          Promise.resolve().then(async () => { try { await applyDeepLink(link); } catch (err) { fail(err); } render(); });
        }
      }
      return { el, start, state: s, signIn, signOut, fetchKind, saveTable, fetchDocuments, loadFiles, fetchFile, changeVersion, graphSignIn, addresses: () => addressUi, graph: () => graphBench, manage: () => manageUi, geo: () => geoUi, inspector: () => (graphBench ? graphBench.inspector() : null), inspectorTitle: () => (graphBench ? graphBench.inspectorTitle() : ''), destroy: () => { stopListening(); unsubscribe(); unsubPlaces(); unsubSent(); logCard.destroy(); adminUi.destroy(); if (graphBench) graphBench.destroy(); }, KINDS };
    }
    return { create, KINDS };
  });
})();
