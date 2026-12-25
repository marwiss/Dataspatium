// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A new issue on its way to a server (PLAN 25 T3, P-1928): the topic, its viewpoints, a photo as a document, and the tie to the
 * model's file. The issue is kept in this browser before anything goes and until all of it has arrived, with what has reached the
 * server after each step, so that a page closed or a connection lost in between leaves no issue without its view: it waits in
 * Ärenden, whoever sent it (the issue form, the AI check or a photo placed in the model), until the rest is sent.
 *
 * The topic and the viewpoints have their guids from the start: one whose answer was lost is there already, which the server
 * says with a 409, and is not made again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/issue-drafts', ['platform/storage/idb', 'data/bcf-xml', 'platform/text'], (idb, bcfXml, text) => {
    /** One list for every server and project; each draft names its own. */
    const DRAFTS = 'issues.drafts';
    /** Whether an error means that the server could not be reached, so that the issue waits. */
    const isOffline = (/** @type {any} */ err) => !!(err && err.kind === 'network') || (typeof navigator !== 'undefined' && navigator.onLine === false);
    const listOf = (/** @type {any} */ was) => (Array.isArray(was) ? was : []);
    async function list() { return listOf(await idb.getSetting(DRAFTS, [])); }
    /** @param {(all: any[]) => any[]} change */
    const changeAll = (change) => idb.changeSetting(DRAFTS, [], (/** @type {any} */ was) => change(listOf(was)));
    const without = (/** @type {string} */ id) => changeAll((all) => all.filter((d) => d.id !== id));

    /**
     * @typedef {{id: string, connectorId: string, projectId: string, at: string, step: number, body: any, viewpoints: any[], topic: any, linked: boolean,
     *   doc?: {bytes: Uint8Array, name: string, type: string, text: string, orView?: boolean, guid: string, document?: string}|null, model?: {cde: any, header: any}|null}} Draft
     */
    /**
     * @param {{connectorId: string, projectId: string, body: any, viewpoints: any[], doc?: any, model?: any}} parts `doc.orView`: as a
     *   viewpoint when the person may not add documents; `model`: the model dataset's `source.cde` and its file's header facts
     * @returns {Draft}
     */
    function make(parts) {
      return { id: 'draft-' + bcfXml.newGuid(), connectorId: parts.connectorId, projectId: parts.projectId, at: new Date().toISOString(), step: 0,
        body: Object.assign({ guid: bcfXml.newGuid() }, parts.body), viewpoints: parts.viewpoints.map((v) => Object.assign({ guid: bcfXml.newGuid() }, v)),
        doc: parts.doc ? Object.assign({ guid: bcfXml.newGuid() }, parts.doc) : null, model: parts.model || null, topic: null, linked: false };
    }
    /** There already, from a try whose answer was lost. @template T @param {Promise<T>} work @param {() => Promise<any>} [found] */
    const orThere = (work, found) => work.catch((/** @type {any} */ err) => { if (!err || err.status !== 409) throw err; return found ? found() : null; });
    /** One page at a time sends a draft; another waits, and finds it done. @template T @param {string} id @param {() => Promise<T>} work @returns {Promise<T>} */
    const alone = (id, work) => (globalThis.navigator && navigator.locks ? navigator.locks.request('dataspatium.issue.' + id, work) : work());

    /**
     * Sends what of a draft has not arrived. What fails is thrown and the draft waits, unless the server refused the topic itself:
     * then there is nothing to go on with, and `waits(draft)` is false.
     * @param {{opencde: any, connector: any, ext: any, log?: (message: string, kind?: string) => void}} server @param {any} draft @returns {Promise<any>} the topic
     */
    function send(server, draft) {
      const { opencde, connector, ext } = server; const projectId = draft.projectId;
      const log = server.log || (() => {});
      return alone(draft.id, async () => {
        const kept = (await list()).find((d) => d.id === draft.id);
        // Sent or taken away meanwhile, from Ärenden or another tab.
        if (draft.kept && !kept) { draft.kept = false; draft.done = true; return draft.topic; }
        if (kept && (kept.step || 0) >= (draft.step || 0)) Object.assign(draft, kept);
        /** What is left, written after each step; where the browser has no room the sending goes on without. */
        const keep = async () => {
          draft.step = (draft.step || 0) + 1;
          const copy = Object.assign({}, draft); delete copy.kept; delete copy.done;
          try { await changeAll((all) => (all.some((d) => d.id === draft.id) ? all.map((d) => (d.id === draft.id ? copy : d)) : all.concat([copy]))); draft.kept = true; } catch (err) { D.log('issue-drafts', 'not kept', err); }
        };
        await keep();
        if (!draft.topic) {
          try {
            const topic = await orThere(opencde.createTopic(connector, projectId, draft.body), () => opencde.oneTopic(connector, projectId, draft.body.guid));
            if (!topic || !topic.guid) throw new Error(D.t('api.err.service', { message: connector.name }));
            draft.topic = topic;
          } catch (err) { if (!isOffline(err)) { await without(draft.id); draft.kept = false; } throw err; }
          await keep();
        }
        const guid = draft.topic.guid;
        while (draft.viewpoints.length) { await orThere(opencde.createViewpoint(connector, projectId, guid, draft.viewpoints[0])); draft.viewpoints.shift(); await keep(); }
        if (draft.doc) {
          const doc = draft.doc;
          const attached = await opencde.attachDocument(connector, projectId, guid, new File([doc.bytes], doc.name, { type: doc.type }), doc.text, ext,
            { guid: doc.document, uploaded: async (/** @type {string} */ document) => { doc.document = document; await keep(); } });
          if (!attached && doc.orView) {
            const fitted = await bcfXml.fitSnapshot({ bytes: doc.bytes, type: doc.type });
            await orThere(opencde.createViewpoint(connector, projectId, guid, { guid: doc.guid, snapshot: { snapshot_type: fitted.type === 'image/png' ? 'png' : 'jpg', snapshot_data: text.base64Of(fitted.bytes) } }));
          }
          draft.doc = null; await keep();
        }
        if (!draft.linked && draft.model) {
          try {
            const file = await opencde.modelFile(connector, projectId, draft.model.cde, draft.model.header);
            if (await opencde.linkTopic(connector, projectId, draft.topic, ext, file)) log(D.t('issues.files.linked', { file: file.filename || file.reference || '' }), 'info');
          } catch (err) { log(D.t('issues.files.failed', { message: String((/** @type {any} */ (err) && /** @type {any} */ (err).message) || err) }), 'warn'); }
        }
        draft.linked = true;
        await without(draft.id); draft.kept = false; draft.done = true;
        return draft.topic;
      });
    }
    /** Whether a draft waits with something left. @param {any} draft */
    const waits = (draft) => !!(draft && !draft.done && (draft.kept || draft.topic));
    return { DRAFTS, isOffline, list, make, send, waits, drop: without };
  });
})();
