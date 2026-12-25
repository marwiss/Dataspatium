// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The same file in several projects (P-382). An OpenCDE document lies in one project, so a file used in several is a document of its own
 * in each. On the person's press the projects of the servers signed in to are read, and each document is held against the working copy's
 * own document: its content by the SHA-256 the server states, against every version of ours, else its file name. A document whose latest
 * version is one of ours can take what we have now as its next version; one with the name and other content cannot, since someone has
 * changed it there. Nothing is fetched but lists, nothing is written, and what was found is kept with the dataset.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/same-file', ['platform/storage/idb', 'platform/consent', 'api/connectors', 'api/families/opencde', 'data/work-copies', 'data/datasets'], (idb, consent, connectors, opencde, work, datasets) => {
    const PREFIX = 'samefile:';
    const PAGE = 1000;
    /** At most: our own versions held against, the documents read per project, and the places kept. */
    const MAX_VERSIONS = 30;
    const MAX_DOCUMENTS = 20000;
    const MAX_PLACES = 200;
    /** @typedef {{connectorId: string, host: string, projectId: string, project: string, documentId: string, title: string, version: number, container: boolean, state: 'current'|'behind'|'differs'|'name', ours: number}} Place */

    const sha = (v) => (/^[0-9a-f]{64}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
    const plain = (v) => String(v || '').trim().toLowerCase();

    /** The documents of a project with what the server says of their latest files. @returns {Promise<Array<{documentId: string, title: string, file: string, version: number, sha256: string, container: boolean}>>} */
    async function documentsOf(connector, projectId) {
      const c = await opencde.containersOf(connector);
      if (!c || !c.parts.includes('list')) {
        return (await opencde.filesList(connector, projectId)).filter((f) => f.documentId).map((f) => ({ documentId: String(f.documentId), title: String(f.filename || ''), file: String(f.filename || ''), version: Number(f.versionIndex) || 0, sha256: '', container: false }));
      }
      const out = [];
      for (let skip = 0; skip < MAX_DOCUMENTS; skip += PAGE) {
        const page = await opencde.api(connector, `${c.url('list', projectId)}?$top=${PAGE}&$skip=${skip}`, { page: true });
        const list = Array.isArray(page.data) ? page.data : page.data && Array.isArray(page.data.containers) ? page.data.containers : [];
        for (const x of list) {
          const v = x.latest_version; const f = v && Array.isArray(v.files) && v.files[0];
          if (f) out.push({ documentId: String(x.document_id), title: String(x.title || f.file_name || ''), file: String(f.file_name || ''), version: Number(v.version_index) || 0, sha256: sha(f.sha256), container: c.parts.includes('versions') });
        }
        if (!page.more || list.length < PAGE) break;
      }
      return out;
    }

    /**
     * Where else the working copy's file is. @param {string} id @param {{onProgress?: (words: string) => void}} [options]
     * @returns {Promise<{places: Place[], errors: string[], checkedAt: string, base: number}>}
     */
    async function find(id, options = {}) {
      const d = await datasets.get(id);
      const cde = work.documentOf(d);
      if (!cde) throw new Error(D.t('cde.err.noconnector', { host: '' }));
      if (work.offline()) throw new Error(D.t('work.err.offline'));
      const home = await connectors.get(cde.connectorId);
      if (!home) throw new Error(D.t('cde.err.noconnector', { host: cde.host || '' }));
      if (!opencde.signedIn(home)) throw new Error(D.t('opencde.err.signin.first', { name: home.name }));
      await consent.require('opencde', { host: opencde.hostOf(home.baseUrl) });
      const base = Number(cde.versionIndex);
      // The content of each of our versions, the newest first, so that a content sent twice counts as its latest.
      const ours = new Map(); let file = '';
      for (let v = base; v > Math.max(0, base - MAX_VERSIONS); v--) {
        const meta = await opencde.versionMetadata(home, String(cde.documentId), v).catch(() => []);
        const s = opencde.shaOf(meta);
        if (s && !ours.has(s)) ours.set(s, v);
      }
      const places = /** @type {Place[]} */ ([]); const errors = /** @type {string[]} */ ([]); const all = /** @type {any[]} */ ([]);
      const servers = (await connectors.list()).filter((c) => c.family && c.family.type === 'opencde' && opencde.hasDocuments(c) && opencde.signedIn(c));
      for (const c of servers) {
        try {
          for (const p of (await opencde.projects(c)) || []) {
            if (options.onProgress) options.onProgress(`${c.name}: ${p.name || p.project_id}`);
            try { for (const doc of await documentsOf(c, String(p.project_id))) all.push({ c, p, doc }); } catch (err) { errors.push(err && err.status === 403 ? D.t('samefile.err.forbidden', { project: p.name || p.project_id }) : `${p.name || p.project_id}: ${String((err && err.message) || err)}`); }
          }
        } catch (err) { errors.push(`${c.name}: ${String((err && err.message) || err)}`); }
      }
      const isHome = (x) => x.c.id === cde.connectorId && x.doc.documentId === String(cde.documentId);
      const mine = all.find(isHome);
      file = plain(mine ? mine.doc.file : '');
      for (const x of all) {
        if (isHome(x)) continue;
        const v = x.doc.sha256 ? ours.get(x.doc.sha256) : undefined;
        const named = !!file && plain(x.doc.file) === file;
        if (v === undefined && !named) continue;
        places.push({ connectorId: x.c.id, host: opencde.hostOf(x.c.baseUrl), projectId: String(x.p.project_id), project: String(x.p.name || x.p.project_id), documentId: x.doc.documentId, title: x.doc.title, version: x.doc.version, container: x.doc.container,
          state: v === base ? 'current' : v !== undefined ? 'behind' : x.doc.sha256 && ours.size ? 'differs' : 'name', ours: v || 0 });
        if (places.length >= MAX_PLACES) break;
      }
      const rec = { places, errors, checkedAt: new Date().toISOString(), base, documentId: String(cde.documentId) };
      await idb.setSetting(PREFIX + id, rec);
      return rec;
    }
    /** What was found last, as long as the dataset is a copy of the same document. @param {any} d */
    async function kept(d) {
      const cde = work.documentOf(d);
      const rec = cde ? await idb.getSetting(PREFIX + d.id, null) : null;
      return rec && rec.documentId === String(cde.documentId) ? rec : null;
    }
    /**
     * Whether what we have now may go to a place as its next version: its latest is one of ours, and ours has moved on since.
     * @param {Place} place @param {number} base the version the copy builds on @param {number} steps the steps made here since
     */
    const takes = (place, base, steps) => place.ours > 0 && (place.ours < base || steps > 0);

    datasets.subscribe((type, payload) => { if (type === 'deleted' && payload && payload.id) idb.deleteSetting(PREFIX + payload.id).catch(() => {}); });
    return { find, kept, takes };
  });
})();
