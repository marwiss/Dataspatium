// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A pinned OpenCDE server as a place in Hantera's tree (PLAN 24 steps 2 and 3, decisions F177 a, F179 a, F184 b): its projects,
 * and in each project its documents, read from the server only when the person unfolds them, never at start. A document is
 * fetched into the browser with Hämta (api/families/opencde importFile, which remembers `source.cde`); one already fetched is
 * marked and opens its dataset.
 *
 * A server that announces information containers (`extensions.containers` with the part `list`, Dataregium's addition to the
 * Documents API) lists its containers with their identifier, title and latest version, under folders made of each container's
 * path, which is metadata and no storage (F184 b); any other server lists the project's files (BCF `files_information`). Nothing
 * here claims conformance with ISO 19650.
 *
 *   serverPlace.node(place, datasets)   the place's row (lazy, folded)      serverPlace.owns(id)   a row of a server
 *   serverPlace.loadChildren(node)      what an unfolded row holds          serverPlace.hooks      set by the tree each drawing
 *
 * The rows' ids: 's:<place>' the place, 's:<place>|p|<project>' a project, '…|f|<path>' a folder, '…|d|<key>' a document,
 * '…|p|<project>|r' its information requirements and '…|r|<requirement>' one, '…|p|<project>|m' the project's information models, '…|m|<model>' one model and '…|m|<model>|d|<key>' a container in it, and
 * 's:<place>|o' the organisations, '…|o|<organisation>' one and '…|o|<organisation>|<requirement>' its OIR or AIR, and
 * '…|i|<what>' a line that says why nothing is listed. A document's row says when the server has a newer version than the one
 * fetched, and who holds its lock. A project of a server that can search (`search` in `parts`, Dataregium's ADR 0035) lists only the
 * containers that match the person's search (`setQuery`), under a line that says what is searched for, and '…|p|<project>|g|<view>|<value>' is a
 * group of its containers when another view than the folders is chosen (ui/datasets/server-views). The family loads with the
 * group 'cde' the first time a server is
 * unfolded (src/boot.js); no token is ever kept with the place (platform/storage/places). A place drawn is read again when the person
 * signs in to its server or out of it, wherever that happened (api/secrets), so that the tree never asks for a sign-in already made.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-place', ['ui/base', 'ui/basic', 'platform/storage/places', 'api/secrets'], (base, basic, places, secrets) => {
    const { t, i18n } = base;
    const PREFIX = 's:';
    /** What the tree that draws the rows lends them: choosing a dataset, a toast, and reading a row again. */
    const hooks = { onSelect: (/** @type {string} */ _id) => {}, toast: (/** @type {string} */ _text, /** @type {string} */ _kind) => {}, reload: (/** @type {string} */ _id) => {}, datasets: () => /** @type {any[]} */ ([]), /** Writing, lent by Hantera (ui/datasets/server-send); null elsewhere. @type {any} */ write: null };
    /** The documents being fetched, by row id. */
    const fetching = new Set();
    /** What fetches each document shown, by row id: `(to) => Promise`, for Hämta, a drag and Klistra in. */
    const fetchers = new Map();
    /** Whether a row is a document that can be fetched. @param {string} id */
    const canBring = (id) => fetchers.has(id);
    /**
     * Fetch a document shown into a folder of the browser's workspace or a storage place (a drop, Klistra in).
     * @param {string} id the document's row @param {{folder?: string, place?: string}} [to] @returns {Promise<void>}
     */
    async function bring(id, to) { const f = fetchers.get(id); if (f) await f(to || {}); }
    /** The dataset fetched, put where it was asked for; the toast says where it is. */
    async function settle(meta, to) {
      const datasets = D.require('data/datasets');
      if (to.folder) await datasets.updateMeta(meta.id, { folder: to.folder });
      // Stopped in the review before sharing, the document stays in the browser.
      const placed = !!to.place && !!(await D.require('ui/datasets/place-send').send([meta.id], to.place));
      const where = placed ? (places.get(to.place) || {}).name : to.folder;
      hooks.toast(where ? t('places.server.fetched.to', { name: meta.name, where }) : t('places.server.fetched', { name: meta.name }), 'ok');
    }
    /** The containers searched for in a project, by the project's row id; kept for the session only. */
    const queries = new Map();
    /** Search a project's containers, or show them all again with null. @param {string} projectRow @param {any} query */
    function setQuery(projectRow, query) {
      if (query && Object.values(query).some((v) => (v && typeof v === 'object' ? Object.values(v).some(Boolean) : String(v || '').trim()))) queries.set(projectRow, query);
      else queries.delete(projectRow);
    }
    /** The search of a project's row, or null. @param {string} projectRow */
    const queryOf = (projectRow) => queries.get(projectRow) || null;

    const owns = (id) => typeof id === 'string' && id.startsWith(PREFIX);
    const fixed = { checkable: false, draggable: false, droppable: false, renamable: false };
    /** The family, loaded with its group the first time a server is read. */
    const family = () => D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), connectors: D.require('api/connectors') }));
    /** A line in the tree that is no document: why nothing is listed, with a button where something can be done. */
    const info = (parent, what, label, trailing) => Object.assign({ id: parent + '|i|' + what, label, icon: what === 'error' ? 'circle-alert' : 'info', trailing: trailing || null, rowAttrs: { 'data-server-info': what } }, fixed);

    /** The places drawn, by id: their connector and whether its server was signed in to when they were last drawn or read. */
    const drawn = new Map();
    const signedIn = (connectorId) => { const c = secrets.get(connectorId); return !!(c && c.token); };
    // A sign-in or a sign-out (in Inhämta, or by a token's end) reads the place again; a renewed token changes nothing here.
    secrets.subscribe(() => {
      for (const [id, seen] of drawn) {
        const now = signedIn(seen.connectorId);
        if (now !== seen.signedIn) { seen.signedIn = now; hooks.reload(PREFIX + id); }
      }
    });

    /** The place's row. @param {{id: string, name: string, connectorId: string}} pl */
    function node(pl) {
      drawn.set(pl.id, { connectorId: pl.connectorId, signedIn: signedIn(pl.connectorId) });
      return Object.assign({
        id: PREFIX + pl.id, label: pl.name, sub: t('places.sub.cde'), icon: 'globe', iconOpen: 'globe', lazy: true,
        rowAttrs: { 'data-node': 'place', 'data-place': 'cde', 'data-place-id': pl.id },
        trailing: basic.button({ label: t('places.server.reload'), icon: 'refresh-cw', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.server.reload.tip', { name: pl.name }), 'data-server-reload': pl.id, onClick: () => hooks.reload(PREFIX + pl.id) }),
      }, fixed);
    }

    /** What an unfolded row of a server holds. @param {any} n @returns {Promise<any[]>} */
    async function loadChildren(n) {
      const parts = String(n.id).slice(PREFIX.length).split('|');
      const pl = places.get(parts[0]);
      if (!pl) return [];
      try {
        const { opencde, connectors } = await family();
        const connector = await connectors.get(pl.connectorId);
        if (!connector) return [info(n.id, 'gone', t('places.server.gone'))];
        if (!opencde.signedIn(connector)) {
          return [info(n.id, 'signin', t('places.server.signin.first'), basic.button({ label: t('places.server.signin'), icon: 'key-round', size: 'sm', title: t('places.server.signin.tip', { name: connector.name }), 'data-server-signin': pl.id, onClick: () => signInHere(opencde, connector) }))];
        }
        if (parts.length === 1) {
          const list = await opencde.projects(connector);
          const caps = await opencde.containersOf(connector).catch(() => null);
          // The organisations the person belongs to, with their OIR and AIR, before the projects (Dataregium's d3).
          const orgs = caps && caps.parts.includes('organisations') ? [Object.assign({ id: n.id + '|o', label: t('places.server.organisations'), icon: 'building-2', lazy: true, rowAttrs: { 'data-server-organisations': '' } }, fixed)] : [];
          if (!list.length) return orgs.concat([info(n.id, 'none', t('opencde.projects.none'))]);
          // A project's row carries the parts, so that its menu offers the closing where the server has it (Dataregium's 10 e).
          const projectData = caps ? { connectorId: connector.id, project: true, parts: caps.parts.slice() } : undefined;
          return orgs.concat(list.map((p) => Object.assign({ id: n.id + '|p|' + p.project_id, label: p.name || p.project_id, icon: 'folder', iconOpen: 'folder-open', lazy: true, rowAttrs: { 'data-server-project': p.project_id }, data: projectData }, fixed, { droppable: true })));
        }
        if (parts[1] === 'o') return await organisations(opencde, connector, n, parts);
        if (parts[1] === 'p' && parts[3] === 'm') return await models(opencde, connector, n, parts);
        if (parts[1] === 'p' && parts[3] === 'r') return await requirements(opencde, connector, n, parts);
        if (parts[1] === 'p') return await documents(opencde, connector, n.id, { project_id: parts[2], name: n.label });
        return [];
      } catch (err) {
        D.log('server-place', err);
        return [info(n.id, 'error', String((err && err.message) || err))];
      }
    }

    /** A project's documents: its containers under their paths, or its files. */
    async function documents(opencde, connector, projectRow, project) {
      const caps = await opencde.capabilities(connector).catch(() => null);
      const ext = caps && caps.extensions && caps.extensions.containers;
      const parts = ext && ext.enabled && Array.isArray(ext.parts) ? ext.parts : [];
      // The project's information models (Dataregium's step 10 d1) come first, as one row that is read when it is unfolded.
      const modelsRow = (parts.includes('information_models') ? [Object.assign({ id: projectRow + '|m', label: t('places.server.models'), icon: 'layers', lazy: true, rowAttrs: { 'data-server-models': project.project_id }, data: { connectorId: connector.id, models: true } }, fixed)] : [])
        // The project's information requirements (PIR and EIR, Dataregium's step 10 d2), beside the models.
        .concat(parts.includes('requirements') ? [Object.assign({ id: projectRow + '|r', label: t('places.server.requirements'), icon: 'list-checks', lazy: true, rowAttrs: { 'data-server-requirements': project.project_id }, data: { connectorId: connector.id, requirements: true } }, fixed)] : []);
      // A search narrows the list on the server, all fields together (ADR 0035); the line above the rows says what and clears it.
      const query = parts.includes('search') ? queryOf(projectRow) : null;
      const params = query ? opencde.searchParams(query) : '';
      if (params) modelsRow.unshift(info(projectRow, 'search', t('places.server.search.line', { what: searchText(query) }), basic.button({ label: t('places.server.search.clear'), icon: 'x', size: 'sm', variant: 'ghost', title: t('places.server.search.clear.tip'), 'data-server-search-clear': '', onClick: () => { setQuery(projectRow, null); hooks.reload(projectRow); } })));
      const entries = parts.includes('list') && ext.list_url
        ? await containers(opencde, connector, ext.list_url.replace('{project_id}', encodeURIComponent(project.project_id)) + (params ? '?' + params : ''), parts)
        : (await opencde.filesList(connector, project.project_id)).map((f) => ({ key: f.documentId || f.reference, path: '/', label: f.filename, entry: f, sub: [f.versionIndex ? t('opencde.file.version', { n: f.versionIndex }) : '', f.date ? i18n.formatDateTime(f.date) : ''] }));
      // A closed project says so first: everything in it reads, nothing changes (K17, `handover_state` of its containers).
      const closed = entries.map((e) => e.handover).find((s) => s === 'closed' || s === 'expired');
      if (closed) modelsRow.unshift(info(projectRow, 'closed', t('places.server.closed.' + closed)));
      if (!entries.length) return modelsRow.concat([info(projectRow, 'none', t(params ? 'places.server.search.none' : 'opencde.files.none'))]);
      // Another view than the folders (F184 b): the same containers grouped by state, status, classification, type or team.
      const views = D.require('ui/datasets/server-views');
      const view = parts.includes('list') ? views.viewOf(projectRow) : 'path';
      if (view !== 'path') {
        const tpl = view === 'state' || view === 'team' ? null : await opencde.containerTemplate(connector, project.project_id).then((x) => x && x.data, () => null);
        modelsRow.unshift(Object.assign(info(projectRow, 'view', t('places.server.view.' + view), basic.button({ label: t('places.server.view.folders'), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.server.view.folders.tip'), 'data-server-view-clear': '', onClick: () => { views.setView(projectRow, 'path'); hooks.reload(projectRow); } })), { sub: t('places.server.view.line') }));
        const byLabel = (a, b) => String(a.label).localeCompare(String(b.label), i18n.locale());
        return modelsRow.concat(views.groups(view, entries, views.titles(tpl)).map((g) => Object.assign({
          id: projectRow + '|g|' + view + '|' + g.key, label: g.label, icon: 'layers', sub: t('places.server.model.members', { n: g.entries.length }), rowAttrs: { 'data-server-group': g.key },
          children: g.entries.slice().sort(byLabel).map((e) => docNode(connector, project, projectRow, e.path === '/' ? e : Object.assign({}, e, { sub: e.sub.concat([e.path]) }))),
        }, fixed)));
      }
      // The folders of the paths (metadata, F184 b), each with its documents; the top level holds what lies at '/'.
      const top = { folders: new Map(), docs: [] };
      for (const e of entries) {
        let at = top;
        for (const name of String(e.path || '/').split('/').filter(Boolean)) {
          if (!at.folders.has(name)) at.folders.set(name, { folders: new Map(), docs: [] });
          at = at.folders.get(name);
        }
        at.docs.push(e);
      }
      const byName = (a, b) => String(a).localeCompare(String(b), i18n.locale());
      const build = (at, prefix) => Array.from(at.folders.keys()).sort(byName).map((name) => {
        const path = prefix + '/' + name;
        return Object.assign({ id: projectRow + '|f|' + path, label: name, children: build(at.folders.get(name), path), rowAttrs: { 'data-server-folder': path } }, fixed, { droppable: true });
      }).concat(at.docs.sort((a, b) => byName(a.label, b.label)).map((e) => docNode(connector, project, projectRow, e)));
      return modelsRow.concat(build(top, ''));
    }

    /**
     * The models row unfolded: the project's information models, each a row that takes containers dropped on it; a model unfolded:
     * its members, the containers the person sees, as rows of their own that fetch as the container's row does.
     */
    async function models(opencde, connector, n, parts) {
      const projectRow = PREFIX + parts.slice(0, 3).join('|');
      const project = { project_id: parts[2], name: '' };
      if (parts.length === 4) {
        const list = await opencde.informationModels(connector, parts[2]);
        const caps = await opencde.containersOf(connector).catch(() => null);
        // The model's geodata layers together, when the server lists them by model (P-533).
        const all = await opencde.capabilities(connector).catch(() => null);
        const geo = !!(all && opencde.hasExtension(all, 'geo') && all.extensions.geo.model_collections_url);
        if (!list.length) return [info(n.id, 'none', t('places.server.models.none'))];
        // An IFC5 model as a graph of its layers, from a server that takes changes of it (P-840).
        const ifcx = await D.require('api/families/opencde-ifcx').offered(connector).catch(() => null);
        const graphOf = (m) => basic.button({ label: t('ifcxserver.open'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('ifcxserver.open.tip', { name: m.name || m.model_id }), 'data-server-ifcx': m.model_id, onClick: async () => {
          const id = n.id + '|' + m.model_id;
          if (fetching.has(id)) return;
          fetching.add(id);
          try { const meta = await D.require('api/families/opencde-ifcx').fetchModel(connector, { id: parts[2] }, m.model_id); await settle(meta, {}); hooks.onSelect(meta.id); } catch (err) { hooks.toast(String((err && err.message) || err), 'error'); } finally { fetching.delete(id); }
        } });
        return list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), i18n.locale())).map((m) => Object.assign({
          id: n.id + '|' + m.model_id, label: m.name || m.model_id, icon: 'layers', lazy: true,
          sub: [t('places.server.model.members', { n: Number(m.member_count) || 0 }), m.team && m.team.name ? m.team.name : ''].filter(Boolean).join(' · '),
          rowAttrs: { 'data-server-model': m.model_id }, data: { connectorId: connector.id, model: m.model_id, actions: Array.isArray(m.actions) ? m.actions : [], parts: caps ? caps.parts : [], geo },
        }, ifcx ? { trailing: graphOf(m) } : {}, fixed, { droppable: true }));
      }
      const one = await opencde.informationModel(connector, parts[2], parts[4]);
      const members = (one.data && Array.isArray(one.data.members)) ? one.data.members : [];
      if (!members.length) return [info(n.id, 'none', t('places.server.model.empty'))];
      const actions = one.data && Array.isArray(one.data.actions) ? one.data.actions : [];
      const cs = await opencde.containersOf(connector).catch(() => null);
      return members.map((c) => Object.assign(entryOf(c, cs ? cs.parts : []), { member: true, modelActions: actions }))
        .sort((a, b) => String(a.label).localeCompare(String(b.label), i18n.locale()))
        .map((e) => docNode(connector, project, projectRow, e, n.id));
    }

    /** The requirements row unfolded: the project's requirements, each with its level, team, check and file types. */
    async function requirements(opencde, connector, n, parts, owner) {
      const list = await opencde.informationRequirements(connector, owner || parts[2]);
      if (!list.length) return [info(n.id, 'none', t(owner ? 'places.server.organisations.noreq' : 'places.server.requirements.none'))];
      // The organisation's (OIR, then AIR for an asset) before the project's (PIR, then EIR for a team), then by code.
      const order = (r) => Math.max(0, LEVELS.indexOf(r.level)) + String(r.code || '');
      return list.slice().sort((a, b) => order(a).localeCompare(order(b), i18n.locale())).map((r) => Object.assign({
        id: n.id + '|' + r.requirement_id, label: [r.code, r.title].filter(Boolean).join(' '), icon: 'list-checks',
        sub: [r.level, r.asset && r.asset.name ? r.asset.name : r.organisation && r.organisation.name && !owner ? r.organisation.name : '', r.team && r.team.name ? r.team.name : '', r.check && r.check.kind ? checkText(r.check) : '', Array.isArray(r.file_types) ? r.file_types.join(', ') : ''].filter(Boolean).join(' · '),
        rowAttrs: { 'data-server-requirement': r.requirement_id }, data: { connectorId: connector.id, requirement: r.requirement_id, actions: Array.isArray(r.actions) ? r.actions : [], idsFile: !!(r.check && r.check.kind === 'ids' && 'ids_file' in r.check) },
      }, fixed));
    }

    /**
     * A requirement's check in words: its name where the app has one (else the server's word) and its options (the coordinate
     * system, the layers, the specification's version).
     * @param {any} check @returns {string}
     */
    function checkText(check) {
      const kind = String(check.kind);
      const name = i18n.has('cde.req.check.' + kind) ? t('cde.req.check.' + kind) : kind;
      const layers = Array.isArray(check.layers) ? check.layers.map((l) => String((l && l.name) || '')).filter(Boolean).join(', ') : '';
      // An organisation's IDS requirement holds its own file (SA-376): its name, or that none is uploaded yet.
      const file = check.kind === 'ids' && 'ids_file' in check ? (check.ids_file && check.ids_file.name ? String(check.ids_file.name) : t('cde.req.idsfile.none')) : '';
      const more = [check.crs ? String(check.crs) : '', layers, check.version ? String(check.version) : '', file].filter(Boolean).join(', ');
      return more ? name + ' (' + more + ')' : name;
    }

    /**
     * An asset's handed-over information: each container's revision from a closed project, with the project, the revision and the
     * day, and *Hämta* that brings its file into the app as a dataset that remembers where it came from.
     */
    async function assetInformation(opencde, connector, n, organisation, asset) {
      const list = await opencde.assetInformation(connector, organisation, asset);
      if (!list.length) return [info(n.id, 'none', t('places.server.asset.none'))];
      return list.map((x) => {
        const id = n.id + '|d|' + x.document_id;
        const name = x.title || x.information_id || x.document_id;
        const project = x.project || {};
        const fetch = async (/** @type {any} */ to = {}) => {
          if (fetching.has(id)) return;
          fetching.add(id);
          try {
            const entry = await opencde.assetEntry(connector, organisation, asset, x);
            const meta = await opencde.importFile(connector, { project_id: project.project_id || '', name: project.name || '' }, entry, x.title ? { name: String(x.title) } : {});
            await settle(meta, to);
            hooks.onSelect(meta.id);
          } catch (err) {
            hooks.toast(String((err && err.message) || err), 'error');
          } finally { fetching.delete(id); }
        };
        fetchers.set(id, fetch);
        return Object.assign({
          id, label: String(name), icon: 'file',
          sub: [x.information_id && x.information_id !== name ? x.information_id : '', project.name || '', x.code || (x.revision_number ? 'r' + x.revision_number : ''), x.handed_over_at ? t('places.server.asset.handed', { when: i18n.formatDateTime(x.handed_over_at) }) : ''].filter(Boolean).join(' · '),
          rowAttrs: { 'data-server-handed': x.document_id },
          trailing: basic.button({ label: t('places.server.fetch'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('places.server.fetch.tip', { name }), 'data-server-fetch': x.document_id, onClick: () => fetch() }),
        }, fixed, { draggable: true });
      });
    }

    /** The levels of requirements in the order they are listed. */
    const LEVELS = ['OIR', 'AIR', 'PIR', 'EIR'];

    /**
     * The organisations row: the person's organisations with their role and assets, and an organisation's OIR and AIR, which a
     * manager keeps (`actions` has `requirements`); the projects they reach show them among their own.
     */
    async function organisations(opencde, connector, n, parts) {
      if (parts[3] === 'a' && parts[4]) return assetInformation(opencde, connector, n, parts[2], parts[4]);
      if (parts.length > 3) return [];
      if (parts.length === 3) {
        // What each asset has been handed over from the projects closed on it (Dataregium's 10 e), before the requirements.
        const caps = await opencde.containersOf(connector).catch(() => null);
        const assets = caps && caps.parts.includes('handover') && n.data && Array.isArray(n.data.assets) ? n.data.assets : [];
        const rows = assets.map((a) => Object.assign({ id: n.id + '|a|' + a.asset_id, label: t('places.server.asset.information', { name: a.name || a.asset_id }), icon: 'package', lazy: true, rowAttrs: { 'data-server-asset': a.asset_id } }, fixed));
        return rows.concat(await requirements(opencde, connector, n, parts, { organisation: parts[2] }));
      }
      const list = await opencde.organisations(connector);
      if (!list.length) return [info(n.id, 'none', t('places.server.organisations.none'))];
      return list.map((o) => Object.assign({
        id: n.id + '|' + o.organisation_id, label: o.name || o.organisation_id, icon: 'building-2', lazy: true,
        sub: [t('places.server.organisations.role.' + (o.role === 'manager' ? 'manager' : 'member')), (Array.isArray(o.assets) ? o.assets : []).map((a) => a.name || a.asset_id).join(', ')].filter(Boolean).join(' · '),
        rowAttrs: { 'data-server-organisation': o.organisation_id },
        data: { connectorId: connector.id, organisation: o.organisation_id, assets: Array.isArray(o.assets) ? o.assets : [], actions: Array.isArray(o.actions) ? o.actions : [] },
      }, fixed));
    }

    /** What a search asks for, as one line: the text in quotes, then the state, status, revision and fields. */
    function searchText(query) {
      const out = [];
      if (String(query.q || '').trim()) out.push(`"${String(query.q).trim()}"`);
      if (query.state) out.push(t('places.server.state.' + query.state));
      if (query.status) out.push(String(query.status));
      if (query.revision) out.push(String(query.revision));
      for (const [name, code] of Object.entries(query.fields || {})) if (code) out.push(`${name}: ${code}`);
      return out.join(' · ');
    }
    /** Who holds a container's lock, as a row says it. */
    function lockText(lock) {
      const until = lock.until && !Number.isNaN(Date.parse(lock.until)) ? i18n.formatDateTime(lock.until) : '';
      return lock.mine ? t('places.server.locked.mine', { until }) : t('places.server.locked', { who: lock.heldBy || '?', until });
    }
    /** Every container the person may see, page by page. */
    async function containers(opencde, connector, url, parts) {
      return (await opencde.containersIn(connector, null, url)).map((c) => entryOf(c, parts, opencde.lockOf));
    }

    /** A container as a row's entry: its identifier, latest version, revision and team, and the parts of the server it is on. */
    function entryOf(c, parts, lockOf) {
      const v = c.latest_version || null;
      const file = v && Array.isArray(v.files) && v.files[0] ? v.files[0] : null;
      const name = (file && file.file_name) || c.title || c.information_id || c.document_id;
      const entry = v && v.version_index ? { filename: String(name), reference: `/documents/1.0/documents/${encodeURIComponent(c.document_id)}/versions/${encodeURIComponent(String(v.version_index))}/download`, documentId: c.document_id, versionIndex: Number(v.version_index), ifcProject: null, model: /\.(ifc|ifczip)$/i.test(String(name)) } : null;
      const rev = c.revision || null;
      const state = rev ? [rev.code, rev.status, rev.state ? t('places.server.state.' + rev.state) : ''].filter(Boolean).join(' ') : '';
      // How many of the revision's requirements are met, when the server sums them up (Dataregium's `requirements_summary`).
      const sum = c.requirements_summary || null;
      const counted = sum ? (Number(sum.passed) || 0) + (Number(sum.failed) || 0) + (Number(sum.not_checked) || 0) : 0;
      const met = counted ? t('places.server.requirements.met', { n: Number(sum.passed) || 0, of: counted }) : '';
      const lock = lockOf ? lockOf(c) : null;
      // The team the server holds for the container, as an object or as team_id and team_name (SA-388).
      const team = c.team && typeof c.team === 'object' ? c.team : c.team_id ? { team_id: c.team_id, name: c.team_name || c.team_id } : null;
      return { key: c.document_id, path: c.path || '/', label: c.title || name, entry, container: true, handover: String(c.handover_state || ''), state: rev && rev.state ? rev.state : '', status: rev && rev.status ? String(rev.status) : '', classification: String(c.classification || ''), type: String(c.container_type || ''), parts, actions: Array.isArray(c.actions) ? c.actions : [], team, file: name, lock, sub: [c.information_id || '', v ? t('opencde.file.version', { n: v.version_index }) : t('places.server.noversion'), state, c.container_type ? D.require('ui/datasets/server-views').typeName(String(c.container_type)) : '', c.classification ? String(c.classification) : '', team && team.name ? team.name : '', met, lock ? lockText(lock) : ''] };
    }

    /**
     * A document's row: Hämta, or the dataset it became, and whether the server has a newer version than the one fetched. A
     * container's row can be dragged onto an information model, and a row with a file to a folder or a place, which fetches it; a member's row lies under its model (`parentRow`).
     */
    function docNode(connector, project, projectRow, e, parentRow) {
      const id = (parentRow || projectRow) + '|d|' + e.key;
      // Of the datasets from the document (fetched twice, or a copy) the one with the newest version stands for it (B-168).
      const newest = () => (e.entry && e.entry.documentId ? hooks.datasets().filter((d) => d.source && d.source.cde && d.source.cde.connectorId === connector.id && d.source.cde.documentId === e.entry.documentId)
        .sort((x, y) => (Number(y.source.cde.versionIndex) || 0) - (Number(x.source.cde.versionIndex) || 0))[0] || null : null);
      const had = newest(); const markOf = (/** @type {any} */ d) => (d ? d.id + ' ' + d.source.cde.versionIndex : ''); const mark = markOf(had);
      const haveN = had ? Number(had.source.cde.versionIndex) || 0 : 0;
      const newer = !!(had && e.entry && haveN && e.entry.versionIndex > haveN);
      const haveText = had ? (newer ? t('places.server.have.newer', { n: haveN, latest: e.entry.versionIndex }) : t('places.server.have', { n: had.source.cde.versionIndex || '?' })) : '';
      const sub = e.sub.filter(Boolean).concat(haveText ? [haveText] : []).join(' · ');
      const fetch = async (/** @type {any} */ to = {}) => {
        if (fetching.has(id) || !e.entry) return;
        fetching.add(id);
        try {
          const { opencde } = await family();
          // Named as the row names it: a container by its title, not by its file's name (B-168).
          const meta = await opencde.importFile(connector, project, e.entry, e.container && e.label ? { name: String(e.label) } : {});
          await settle(meta, to);
          hooks.reload(projectRow);
          hooks.onSelect(meta.id);
        } catch (err) {
          hooks.toast(String((err && err.message) || err), 'error');
        } finally { fetching.delete(id); }
      };
      if (e.entry) fetchers.set(id, fetch); else fetchers.delete(id);
      return Object.assign({
        id, label: e.label, sub, icon: e.lock ? 'lock' : e.entry && e.entry.model ? 'box' : 'file', data: { datasetId: had ? had.id : '', connectorId: connector.id, container: !!e.container, actions: e.container ? e.actions : null, parts: e.parts || [], state: e.state || '', member: !!e.member, modelActions: e.modelActions || null, lock: e.lock || null },
        rowAttrs: Object.assign({ 'data-server-doc': e.key }, newer ? { 'data-server-newer': String(e.entry.versionIndex) } : {}, e.lock ? { 'data-server-locked': e.lock.mine ? 'mine' : 'other' } : {}),
        trailing: e.entry ? basic.button({ label: t('places.server.fetch'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', title: t(had ? 'places.server.fetch.again' : 'places.server.fetch.tip', { name: e.label }), 'data-server-fetch': e.key, onClick: () => fetch() }) : null,
      }, fixed, { draggable: !!e.entry || (!!e.container && !e.member), renew: () => (markOf(newest()) === mark ? null : docNode(connector, project, projectRow, e, parentRow)) });
    }

    /**
     * Signs in from the tree, in a window opened at the click as Inhämta does (Firefox blocks a later one); the place reads itself
     * again on the sign-in (api/secrets). Under file://, or when the window fails, Inhämta's view of the source takes over (B-168).
     * @param {any} opencde @param {any} connector
     */
    function signInHere(opencde, connector) {
      if (!opencde.redirectUri() && !opencde.answersApp(connector)) { openSource(connector); return; }
      const early = opencde.openLoginWindow(connector);
      opencde.login(connector, { window: early }).catch((err) => {
        if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } }
        if (String((err && err.message) || '') === t('opencde.err.cancelled')) return;
        hooks.toast(t('places.server.signin.failed', { name: connector.name, error: String((err && err.message) || err) }), 'warn');
        openSource(connector);
      });
    }
    /** Inhämta's view of the source, where the person signs in. @param {any} connector */
    function openSource(connector) {
      const server = String(connector.baseUrl || '');
      location.hash = '#/inhamta/' + encodeURIComponent('opencde' + (/^https?:\/\//i.test(server) ? '?server=' + server : ''));
    }

    /** Something was sent to a project from another place of the app: its rows are read again where they are drawn (G715). @param {string} connectorId @param {string} projectId */
    function changed(connectorId, projectId) { for (const fn of Array.from(watching)) fn(connectorId, projectId); for (const [id, seen] of drawn) if (seen.connectorId === connectorId && projectId) hooks.reload(`${PREFIX}${id}|p|${projectId}`); }

    /** Those who show a project's files elsewhere (Inhämta's source). @type {Set<(connectorId: string, projectId: string) => void>} */
    const watching = new Set();
    /** Told when something was sent to a project. @param {(connectorId: string, projectId: string) => void} fn @returns {() => void} what stops it */
    function subscribe(fn) { watching.add(fn); return () => { watching.delete(fn); }; }

    return { PREFIX, changed, subscribe, entryOf, checkText, owns, node, loadChildren, hooks, setQuery, queryOf, canBring, bring };
  });
})();
