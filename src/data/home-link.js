// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The link from a person's own copy to the shared document, kept on the own server beside the file (P-2300): one line of the document's
 * description there, in words, with the shared document's address in the Documents API, the project, and which version of the own copy it
 * is true of. The IFC file carries nothing of it. When the copy is fetched on another computer the line is read, and the model has its
 * two homes again (data/two-homes), if the shared server is a source there. The line is read only from a server on this computer or in
 * the own network, names nothing but an address, and that address is asked nothing until the person does something with the shared model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/home-link', ['data/datasets', 'data/two-homes', 'api/connectors', 'api/families/opencde'], (datasets, homes, connectors, opencde) => {
    const t = (k, p) => D.t(k, p);
    /** What the description holds at most on Dataregium. */
    const MAX = 4000;
    const LINE = /^.*?(https?:\/\/[^\s/]+)\/documents\/1\.0\/documents\/([^\s/]+)\/versions\/(\d{1,9})\/details(?:\?project=([^\s&#]+))?\s*\(\D*(\d{1,9})\D*\)\s*$/;
    const decode = (x) => { try { return decodeURIComponent(x || ''); } catch (_e) { return ''; } };
    /** The address of a source as a browser writes it: the scheme, the host and the port. @param {any} c */
    const originOf = (c) => { try { return new URL(String(c.baseUrl)).origin; } catch (_e) { return ''; } };

    /** The line for a shared home, true of version `n` of the own copy. @param {string} origin @param {any} shared a source.cde @param {number} n */
    const line = (origin, shared, n) => t('cde.homes.line', { url: `${origin}/documents/1.0/documents/${encodeURIComponent(shared.documentId)}/versions/${Number(shared.versionIndex)}/details${shared.projectId ? '?project=' + encodeURIComponent(shared.projectId) : ''}`, n: String(n) });
    /** What a description says of the shared document, or null. @param {any} description */
    function parse(description) {
      for (const row of String(description || '').split(/\r?\n/)) {
        const m = LINE.exec(row);
        if (m && decode(m[2])) return { origin: m[1], documentId: decode(m[2]), versionIndex: Number(m[3]), projectId: decode(m[4]), at: Number(m[5]) };
      }
      return null;
    }
    /** A description with this line instead of the one it had; the person's own words stay. @param {any} description @param {string} row */
    const withLine = (description, row) => [String(description || '').split(/\r?\n/).filter((x) => !LINE.test(x)).join('\n').trim(), row].filter(Boolean).join('\n');

    /**
     * Writes the line on the own server after a version went there. What it cannot write is left: the version is saved all the same.
     * @param {any} connector @param {string} id the dataset @returns {Promise<boolean>} whether the server has it now
     */
    async function write(connector, id) {
      try {
        const d = await datasets.get(id); const other = homes.otherOf(d); const own = other && d.source.cde;
        if (!other || own.connectorId !== connector.id || !homes.isOwn(own) || homes.isOwn(other) || !own.projectId) return false;
        const shared = await connectors.get(other.connectorId); const c = shared && await opencde.containersOf(connector);
        if (!c || !c.parts.includes('update')) return false;
        const got = await opencde.container(connector, own.projectId, own.documentId); const had = (got.data && got.data.description) || '';
        const next = withLine(had, line(originOf(shared), other, Number(own.versionIndex)));
        if (next.length > MAX) return false;
        if (next !== had) await opencde.updateContainer(connector, own.projectId, own.documentId, { description: next }, got.etag);
        return true;
      } catch (err) { D.log('home-link', 'the link to the shared model was not written', err); return false; }
    }

    /**
     * Whether a server is the person's own to read the line from: this computer, or a name or an address that only the own network has.
     * @param {any} connector
     */
    function isNear(connector) {
      let host = ''; try { host = new URL(String(connector.baseUrl)).hostname; } catch (_e) { return false; }
      return homes.isOwn({ host }) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+$/.test(host) || /^[a-z0-9-]+$/i.test(host) || /\.(local|lan|home\.arpa)$/i.test(host);
    }
    /**
     * Gives a copy just fetched from the own server its shared home back. Only the version the line is true of gets it: an older one
     * builds on an older shared version, and a merge from the wrong base would take back the others' changes.
     * @param {any} connector @param {string} id @returns {Promise<{state: 'linked'|'none'|'older'|'nosource', host?: string}>}
     */
    async function read(connector, id) {
      const none = { state: /** @type {'none'} */ ('none') };
      try {
        const d = await datasets.get(id); const own = d && d.source && d.source.cde;
        if (!own || own.connectorId !== connector.id || own.kind !== 'document' || !own.projectId || homes.otherOf(d) || !isNear(connector)) return none;
        if (!(await opencde.containersOf(connector))) return none;
        const said = parse(((await opencde.container(connector, own.projectId, own.documentId)).data || {}).description);
        if (!said) return none;
        const host = opencde.hostOf(said.origin);
        if (said.at !== Number(own.versionIndex)) return { state: 'older', host };
        const shared = (await connectors.list()).find((c) => opencde.isOpenCde(c) && originOf(c) === said.origin);
        if (!shared || shared.id === connector.id) return { state: 'nosource', host };
        const now = await datasets.get(id);
        const other = { connectorId: shared.id, connectorName: shared.name, host, projectId: said.projectId, projectName: '', kind: 'document', documentId: said.documentId, versionIndex: said.versionIndex, ifcProject: null, carried: true,
          reference: `/documents/1.0/documents/${encodeURIComponent(said.documentId)}/versions/${said.versionIndex}/download`, fetchedAt: String(own.fetchedAt || '') };
        await datasets.updateMeta(id, { source: Object.assign({}, now.source, { cde: Object.assign({}, now.source.cde, { own: true }), other }) });
        return { state: 'linked', host };
      } catch (err) { D.log('home-link', 'the link to the shared model was not read', err); return none; }
    }
    return { line, parse, withLine, write, read, isNear };
  });
})();
