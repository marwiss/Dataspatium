// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Type libraries put on a Dataregium server (P-532, its ADR 0038; reading them is in api/families/opencde): an IFC file uploaded to
 * the person's own libraries, the organisation's or its asset's, as a new library or the next version of one, and a container of the
 * project made a library of the project. Where a library can go follows from the addresses the server announces; who may is the
 * server's to say. An upload never goes twice by itself, since each makes a library or a version.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-libraries', ['api/families/opencde', 'ui/i18n'], (opencde, i18n) => {
    const t = i18n.t;
    /** A large library over a slow line. */
    const TIMEOUT = 900000;

    /**
     * Where the person's libraries can go from a project: `user`, and the `asset` and the `organisation` the project is linked to, each
     * with the address of its list; empty on a server without them. @param {any} connector @param {string} project
     * @returns {Promise<Array<{level: 'user'|'asset'|'organisation', name: string, url: string}>>}
     */
    async function homes(connector, project) {
      const caps = await opencde.capabilities(connector);
      const ext = caps && caps.extensions && caps.extensions.containers;
      if (!ext || !ext.enabled || !Array.isArray(ext.parts) || !ext.parts.includes('type_libraries')) return [];
      // A path only, never another server's address (as the family's own).
      const path = (tpl, organisation, asset) => (typeof tpl === 'string' && /^\/(?![/\\])/.test(tpl) ? tpl.replace('{organisation_id}', encodeURIComponent(organisation || '')).replace('{asset_id}', encodeURIComponent(asset || '')) : '');
      const out = [];
      const mine = path(ext.my_type_libraries_url);
      if (mine) out.push({ level: /** @type {'user'} */ ('user'), name: '', url: mine });
      if (ext.parts.includes('organisations') && (ext.organisation_type_libraries_url || ext.asset_type_libraries_url)) {
        const linked = await opencde.projectOrganisation(connector, project).catch((err) => { D.log('opencde', 'the project\'s organisation', err); return null; });
        const org = linked && linked.organisation; const asset = linked && linked.asset;
        if (org && asset && path(ext.asset_type_libraries_url)) out.push({ level: /** @type {'asset'} */ ('asset'), name: String(asset.name || ''), url: path(ext.asset_type_libraries_url, org.organisation_id, asset.asset_id) });
        if (org && path(ext.organisation_type_libraries_url)) out.push({ level: /** @type {'organisation'} */ ('organisation'), name: String(org.name || ''), url: path(ext.organisation_type_libraries_url, org.organisation_id) });
      }
      return out;
    }
    /** The libraries already there, each with its latest version. @param {any} connector @param {{url: string}} home @returns {Promise<Array<{id: string, name: string, version: number|null}>>} */
    async function kept(connector, home) {
      const got = await opencde.api(connector, home.url);
      return (got && Array.isArray(got.items) ? got.items : []).filter((x) => x && x.id).map((x) => ({ id: String(x.id), name: String(x.name || x.id), version: Number(x.version) || null }));
    }
    /** The server's refusal in words of the person's own. @param {any} err */
    function said(err) {
      if (err && err.status === 403) return Object.assign(new Error(t('library.send.err.role')), { status: 403, cause: err });
      if (err && err.status === 413) return Object.assign(new Error(t('library.send.err.size')), { status: 413, cause: err });
      if (err && err.status === 409) return Object.assign(new Error(t('library.send.err.there')), { status: 409, cause: err });
      return err;
    }
    /**
     * Uploads a file as a new library, or as the next version of `library`. @param {any} connector @param {{url: string}} home
     * @param {{name: string, fileName: string, bytes: Uint8Array, library?: string|null}} what @returns {Promise<any>} the library
     */
    async function upload(connector, home, what) {
      const url = what.library ? `${home.url}/${encodeURIComponent(what.library)}/versions` : `${home.url}?name=${encodeURIComponent(what.name.slice(0, 200))}`;
      try {
        return await opencde.api(connector, url, { method: 'POST', body: what.bytes, headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': opencde.dispositionOf(what.fileName) }, retries: 0, once: true, timeoutMs: TIMEOUT });
      } catch (err) { throw said(err); }
    }
    /** Makes a container of the project one of the project's libraries; nothing is uploaded. @param {any} connector @param {string} project @param {string} documentId */
    async function publish(connector, project, documentId) {
      const c = await opencde.containersOf(connector);
      if (!c || !c.parts.includes('type_libraries')) throw new Error(t('model.types.server.none'));
      try { return await opencde.api(connector, c.url('typeLibraries', project), { method: 'POST', json: { document_id: documentId, level: 'project' }, retries: 0, once: true }); } catch (err) { throw said(err); }
    }
    return { homes, kept, upload, publish };
  });
})();
