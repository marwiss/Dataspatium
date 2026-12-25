// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The files attached to a model's logbook (data/log-files), which an IFC file only names by their sums, on a server with containers
 * (P-2647). A model is never seen there without them:
 *
 *   before the model goes up    each file that is not in the project already becomes a container of its own, with the model's team
 *   before the model is shared  or published, its files' containers are, one by one
 *
 * One that fails stops the model; those that went before it are found by their sums the next time. A file is known by its SHA-256 alone:
 * `sha256` in the containers' list where the server searches by it, else the list as it is (api/families/opencde containersBySum). What goes
 * is what the review before sharing let go: files it left out stay, and so do all of them on a server without containers, which is said.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/logbook-server', ['data/log-files', 'data/datasets', 'ui/i18n', 'platform/files'], (logFiles, datasets, i18n, files) => {
    const t = i18n.t;
    /** How far a container's latest revision has come. */ const STATES = ['wip', 'shared', 'published'];
    const stateOf = (/** @type {any} */ c) => Math.max(0, STATES.indexOf(String((c.revision && c.revision.state) || 'wip')));
    const teamOf = (/** @type {any} */ c) => String((c && c.team && c.team.team_id) || '');
    /**
     * The error of one file, in words that say what did not happen to the model. The server's status goes along only where it asks for a team, which
     * the form can answer: any other (a 412, a 403, a field) would be taken for the model's own. @param {string} key @param {string} name @param {any} err
     */
    const failed = (key, name, err) => (err && (err.name === 'AbortError' || err.kind === 'aborted') ? err
      : Object.assign(new Error(t(key, { name, detail: String((err && err.message) || err) })), { cause: err }, err && err.field === 'team_id' ? { status: err.status, field: err.field } : {}));

    const IFC = /\.(ifc|ifczip|ifcxml|ifcx)$/i;
    /** The files that go with a model's file: all but those the review left out, and none with a table made of the model. @param {any} d @param {any} file as ui/share/cde-send fileOf made it */
    const going = async (d, file) => (!d || d.kind !== 'model' || !file || !IFC.test(file.name) || (file.reviewedAs && file.reviewedAs.logbookfiles) ? [] : logFiles.list(d.id));
    /** Where a model's container stands: its team and its folder. @param {any} opencde @param {any} connector @param {string} project @param {string} documentId */
    async function placeOf(opencde, connector, project, documentId) {
      const one = await opencde.container(connector, project, documentId).catch((/** @type {any} */ err) => { if (err && err.status === 404) return null; throw err; });
      return { path: String((one && one.data && one.data.path) || '/'), team: teamOf(one && one.data) };
    }
    /**
     * Sends the files that are not in the project yet, before the model goes. @param {any} opencde @param {any} connector
     * @param {{project: string, documentId?: string, path?: string, team?: string}} at the model's document when it is there already, else where it is to stand
     * @param {any} d @param {any} file @returns {Promise<{sent: number, there: number, left: number}>} `left` stay on the computer: the server has no containers for them
     */
    async function before(opencde, connector, at, d, file) {
      const all = await going(d, file); const out = { sent: 0, there: 0, left: 0 };
      if (!all.length) return out;
      // A file that went up as it was read has not been looked into, so its logbook's files have not either: they stay.
      const c = at.project && file.reviewedAs ? await opencde.containersOf(connector) : null;
      if (!c || !c.parts.includes('create') || !c.parts.includes('list')) return Object.assign(out, { left: all.length });
      const place = at.documentId ? await placeOf(opencde, connector, at.project, at.documentId) : { path: at.path || '/', team: at.team || '' };
      const found = await opencde.containersBySum(connector, at.project, all.map((f) => f.sum));
      // One in work with another team is not seen by the model's, so it does not count.
      const seen = (/** @type {any} */ x) => stateOf(x) > 0 || !place.team || teamOf(x) === place.team;
      for (const f of all) {
        if ((found.get(f.sum) || []).some(seen)) { out.there++; continue; }
        try {
          const whole = await logFiles.get(d.id, f.sum); if (!whole) continue;
          const body = { title: f.name, path: place.path.replace(/\/+$/, '') + '/' + t('logbook.server.folder') };
          await opencde.createContainer(connector, at.project, place.team ? Object.assign(body, { team_id: place.team }) : body, new File([/** @type {any} */ (whole.bytes)], files.safeName(f.name.replace(/\.[^.]*$/, ''), (/\.([^.]+)$/.exec(f.name) || [])[1] || 'bin'), { type: f.type || 'application/octet-stream' }));
          out.sent++;
        } catch (err) { throw failed('logbook.server.err.send', f.name, err); }
      }
      return out;
    }
    /** What `before` did, as words after the receipt; '' when the model has no files. @param {{sent: number, there: number, left: number}|null} r */
    const said = (r) => (!r ? '' : (r.sent + r.there ? ' ' + t('logbook.server.with', { n: r.sent + r.there }) : '') + (r.left ? ' ' + t('logbook.server.left', { n: r.left }) : ''));

    /**
     * The files of a container's model and how far they have come, for the model's own move. Only a model that is in this browser says which
     * they are. @param {any} opencde @param {any} connector @param {string} project @param {any} container the model's, as the server gives it @param {'shared'|'published'} to
     * @returns {Promise<{behind: any[], missing: string[], unknown: number}>} `behind` the containers to move first, `unknown` 1 for an IFC model that is not here
     */
    async function ahead(opencde, connector, project, container, to) {
      const id = String(container.document_id).toLowerCase();
      const d = (await datasets.list()).find((/** @type {any} */ x) => { const cde = x.kind === 'model' && x.source && x.source.cde; return cde && cde.connectorId === connector.id && String(cde.documentId).toLowerCase() === id; });
      if (!d) return { behind: [], missing: [], unknown: ((container.latest_version && container.latest_version.files) || []).some((/** @type {any} */ f) => IFC.test(String(f && f.file_name))) ? 1 : 0 };
      const all = await logFiles.list(d.id); const behind = []; const missing = [];
      const found = all.length ? await opencde.containersBySum(connector, project, all.map((f) => f.sum)) : new Map();
      for (const f of all) {
        const there = (found.get(f.sum) || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => stateOf(b) - stateOf(a) || Number(teamOf(b) === teamOf(container)) - Number(teamOf(a) === teamOf(container)));
        if (!there.length) missing.push(f.name); else if (stateOf(there[0]) < STATES.indexOf(to) && !behind.some((x) => x.document_id === there[0].document_id)) behind.push(there[0]);
      }
      return { behind, missing, unknown: 0 };
    }
    /**
     * Moves the files' containers, one step at a time, before the model's own move. @param {any[]} list as `behind` @param {'shared'|'published'} to
     * @param {(container: any, step: 'shared'|'published', last: boolean) => Promise<any>} move one step, under the container's ETag as it is then
     */
    async function first(list, to, move) {
      for (const x of list) {
        try { for (let i = stateOf(x) + 1; i <= STATES.indexOf(to); i++) await move(x, /** @type {any} */ (STATES[i]), i === STATES.indexOf(to)); } catch (err) { throw failed('logbook.server.err.' + to, String(x.title || x.document_id), err); }
      }
    }
    return { before, said, ahead, first };
  });
})();
