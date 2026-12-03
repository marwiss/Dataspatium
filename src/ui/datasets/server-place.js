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
 * The rows' ids: 's:<place>' the place, 's:<place>|p|<project>' a project, '…|f|<path>' a folder, '…|d|<key>' a document, and
 * '…|i|<what>' a line that says why nothing is listed. The family loads with the group 'families' the first time a server is
 * unfolded (src/boot.js); no token is ever kept with the place (platform/storage/places).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-place', ['ui/base', 'ui/basic', 'platform/storage/places'], (base, basic, places) => {
    const { t, i18n } = base;
    const PREFIX = 's:';
    /** A page of containers (Dataregium's highest $top). */
    const PAGE = 1000;
    /** What the tree that draws the rows lends them: choosing a dataset, a toast, and reading a row again. */
    const hooks = { onSelect: (/** @type {string} */ _id) => {}, toast: (/** @type {string} */ _text, /** @type {string} */ _kind) => {}, reload: (/** @type {string} */ _id) => {}, datasets: () => /** @type {any[]} */ ([]), /** Writing, lent by Hantera (ui/datasets/server-send); null elsewhere. @type {any} */ write: null };
    /** The documents being fetched, by row id. */
    const fetching = new Set();

    const owns = (id) => typeof id === 'string' && id.startsWith(PREFIX);
    const fixed = { checkable: false, draggable: false, droppable: false, renamable: false };
    /** The family, loaded with its group the first time a server is read. */
    const family = () => D.ensure(['families'], () => ({ opencde: D.require('api/families/opencde'), connectors: D.require('api/connectors') }));
    /** A line in the tree that is no document: why nothing is listed, with a button where something can be done. */
    const info = (parent, what, label, trailing) => Object.assign({ id: parent + '|i|' + what, label, icon: what === 'error' ? 'circle-alert' : 'info', trailing: trailing || null, rowAttrs: { 'data-server-info': what } }, fixed);

    /** The place's row. @param {{id: string, name: string, connectorId: string}} pl */
    function node(pl) {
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
          return [info(n.id, 'signin', t('places.server.signin.first'), basic.button({ label: t('places.server.signin'), icon: 'key-round', size: 'sm', title: t('places.server.signin.tip', { name: connector.name }), 'data-server-signin': pl.id, onClick: () => openSource(connector) }))];
        }
        if (parts.length === 1) {
          const list = await opencde.projects(connector);
          if (!list.length) return [info(n.id, 'none', t('opencde.projects.none'))];
          return list.map((p) => Object.assign({ id: n.id + '|p|' + p.project_id, label: p.name || p.project_id, icon: 'folder', iconOpen: 'folder-open', lazy: true, rowAttrs: { 'data-server-project': p.project_id } }, fixed, { droppable: true }));
        }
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
      const entries = ext && ext.enabled && Array.isArray(ext.parts) && ext.parts.includes('list') && ext.list_url
        ? await containers(opencde, connector, ext.list_url.replace('{project_id}', encodeURIComponent(project.project_id)))
        : (await opencde.filesList(connector, project.project_id)).map((f) => ({ key: f.documentId || f.reference, path: '/', label: f.filename, entry: f, sub: [f.versionIndex ? t('opencde.file.version', { n: f.versionIndex }) : '', f.date ? i18n.formatDateTime(f.date) : ''] }));
      if (!entries.length) return [info(projectRow, 'none', t('opencde.files.none'))];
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
      return build(top, '');
    }

    /** Every container the person may see, page by page. */
    async function containers(opencde, connector, url) {
      const out = [];
      for (let skip = 0; skip < 20000; skip += PAGE) {
        const page = await opencde.api(connector, url + (url.includes('?') ? '&' : '?') + `$top=${PAGE}&$skip=${skip}`, { page: true });
        const list = Array.isArray(page.data) ? page.data : (page.data && Array.isArray(page.data.containers) ? page.data.containers : []);
        for (const c of list) {
          const v = c.latest_version || null;
          const file = v && Array.isArray(v.files) && v.files[0] ? v.files[0] : null;
          const name = (file && file.file_name) || c.title || c.information_id || c.document_id;
          const entry = v && v.version_index ? { filename: String(name), reference: `/documents/1.0/documents/${encodeURIComponent(c.document_id)}/versions/${encodeURIComponent(String(v.version_index))}/download`, documentId: c.document_id, versionIndex: Number(v.version_index), ifcProject: null, model: /\.(ifc|ifczip)$/i.test(String(name)) } : null;
          const state = c.revision ? [c.revision.code, c.revision.status, c.revision.state ? t('places.server.state.' + c.revision.state) : ''].filter(Boolean).join(' ') : '';
          out.push({ key: c.document_id, path: c.path || '/', label: c.title || name, entry, container: true, actions: Array.isArray(c.actions) ? c.actions : [], sub: [c.information_id || '', v ? t('opencde.file.version', { n: v.version_index }) : t('places.server.noversion'), state, c.team && c.team.name ? c.team.name : ''] });
        }
        if (!page.more || list.length < PAGE) break;
      }
      return out;
    }

    /** A document's row: Hämta, or the dataset it became. */
    function docNode(connector, project, projectRow, e) {
      const id = projectRow + '|d|' + e.key;
      const had = e.entry && e.entry.documentId ? hooks.datasets().find((d) => d.source && d.source.cde && d.source.cde.connectorId === connector.id && d.source.cde.documentId === e.entry.documentId) : null;
      const haveText = had ? t('places.server.have', { n: had.source.cde.versionIndex || '?' }) : '';
      const sub = e.sub.filter(Boolean).concat(haveText ? [haveText] : []).join(' · ');
      const fetch = async () => {
        if (fetching.has(id) || !e.entry) return;
        fetching.add(id);
        try {
          const { opencde } = await family();
          const meta = await opencde.importFile(connector, project, e.entry);
          hooks.toast(t('places.server.fetched', { name: meta.name }), 'ok');
          hooks.reload(projectRow);
          hooks.onSelect(meta.id);
        } catch (err) {
          hooks.toast(String((err && err.message) || err), 'error');
        } finally { fetching.delete(id); }
      };
      return Object.assign({
        id, label: e.label, sub, icon: e.entry && e.entry.model ? 'box' : 'file', data: { datasetId: had ? had.id : '', connectorId: connector.id, container: !!e.container, actions: e.container ? e.actions : null },
        rowAttrs: { 'data-server-doc': e.key },
        trailing: e.entry ? basic.button({ label: t('places.server.fetch'), icon: 'download', 'icon-only': true, size: 'sm', variant: 'ghost', title: t(had ? 'places.server.fetch.again' : 'places.server.fetch.tip', { name: e.label }), 'data-server-fetch': e.key, onClick: fetch }) : null,
      }, fixed);
    }

    /** Inhämta's view of the source, where the person signs in. @param {any} connector */
    function openSource(connector) {
      const server = String(connector.baseUrl || '');
      location.hash = '#/inhamta/' + encodeURIComponent('opencde' + (/^https?:\/\//i.test(server) ? '?server=' + server : ''));
    }

    return { PREFIX, owns, node, loadChildren, hooks };
  });
})();
