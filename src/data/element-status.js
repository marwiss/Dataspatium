// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements' status on site at the model's own server (P-270): Dataregium keeps, per information model, a journal of statuses by
 * GlobalId with who and when. `connect` finds the information models that hold the model's file and the codes the project's template
 * allows; `send` records statuses, many in one call where the server takes it and else one by one, each with an id of its own that is the same when it is sent again, so that nothing is
 * recorded twice; `refusal` says a refusal in plain words. The caller has asked the person; nothing here is done by itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-status', ['data/cde-lists'], (cdeLists) => {
    const t = (key, params) => D.require('ui/i18n').t(key, params);
    /** The most elements that get a status in one go, and in one call to the server. */
    const MAX = 500;
    /** The information models asked for their members, at most. */
    const MODELS = 100;

    /** The titles the server itself gives its five statuses, in English and in Swedish; the app has words of its own for them, and a project's own words stand as they are (G736). */
    const SERVER_WORDS = { not_started: ['Not started', 'Ej påbörjad'], in_progress: ['In progress', 'Pågår'], installed: ['Installed', 'Monterad'], inspected: ['Inspected', 'Kontrollerad'], deviation: ['Deviation', 'Avvikelse'] };
    /** @param {string} code @param {string} title as the project's template has it */
    const titleOf = (code, title) => ((SERVER_WORDS[code] || []).includes(title) ? t('elstatus.code.' + code) : title);

    /** Whether the model came from a server's document. @param {any} meta */
    const from = (meta) => { const cde = meta && meta.source && meta.source.cde; return cde && cde.connectorId && cde.projectId && cde.documentId ? cde : null; };
    /** The server's connector for a model, or null. @param {any} meta @returns {Promise<any|null>} */
    async function serverOf(meta) {
      const cde = from(meta);
      if (!cde) return null;
      const opencde = await D.ensure(['cde'], () => D.require('api/families/opencde'));
      const connector = await D.require('api/connectors').get(cde.connectorId);
      return connector && opencde.isOpenCde(connector) ? { cde, connector, opencde } : null;
    }
    /**
     * The information models with the model's file, and the template's statuses.
     * @param {any} server from serverOf, signed in @returns {Promise<{models: Array<{id: string, name: string}>, codes: Array<{code: string, title: string}>}>}
     */
    async function connect(server) {
      const { opencde, connector, cde } = server;
      const c = await opencde.containersOf(connector);
      if (!c || !c.parts.includes('element_status')) throw new Error(t('cde.status.none'));
      const models = [];
      for (const m of (await opencde.informationModels(connector, cde.projectId)).slice(0, MODELS)) {
        const one = await opencde.informationModel(connector, cde.projectId, m.model_id);
        const members = one.data && Array.isArray(one.data.members) ? one.data.members : [];
        if (members.some((x) => x && x.document_id === cde.documentId)) models.push({ id: String(m.model_id), name: String(m.name || m.model_id) });
      }
      if (!models.length) throw Object.assign(new Error(t('elstatus.err.nomodel', { add: t('cde.model.add'), create: t('cde.model.new') })), { code: 'nomodel' });
      const template = await opencde.containerTemplate(connector, cde.projectId);
      const codes = ((template && template.data && template.data.element_status_codes) || []).filter((x) => x && x.code).map((x) => ({ code: String(x.code), title: titleOf(String(x.code), String(x.title || x.code)) }));
      if (!codes.length) throw new Error(t('elstatus.err.nocodes'));
      return { models, codes };
    }
    /** The latest entry per GlobalId of a journal. @param {any[]} entries @returns {Map<string, any>} */
    function latest(entries) {
      const out = new Map();
      const when = (e) => Date.parse(e.at || e.recorded_at) || 0;
      for (const e of entries || []) { const had = out.get(e.global_id); if (!had || when(e) >= when(had)) out.set(e.global_id, e); }
      return out;
    }
    /** A UUID of version 4's form made of the words, the same each time. @param {string[]} words */
    async function idOf(words) {
      const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(['element-status'].concat(words).join('\n')))).slice(0, 16);
      b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      const x = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
      return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-');
    }
    /**
     * What of the entries the journal lacks. The same is an element's same status with the same time and note.
     * @param {Array<{global_id: string, status: string, at: string, note?: string}>} list @param {any[]} entries the journal
     */
    function missing(list, entries) {
      const key = (e) => [e.global_id, e.status, Date.parse(e.at) || 0, e.note || ''].join('\n');
      const have = new Set((entries || []).map(key));
      return list.filter((e) => !have.has(key(e)));
    }
    /**
     * Record statuses in the order given: `left` is what has not been recorded, to be sent again. A server that takes many in one
     * call (P-756) refuses one without stopping the others; one at a time, the first refusal stops the rest.
     * @param {any} server @param {string} modelId @param {Array<{global_id: string, status: string, at: string, note?: string, client_id?: string}>} list
     * @param {(done: number, now: number) => boolean|void} [onProgress] how many are done and how many go now; answers false to stop
     * @returns {Promise<{done: any[], left: any[], error: any|null}>}
     */
    async function send(server, modelId, list, onProgress) {
      const done = []; const refused = []; let first = null;
      for (let i = 0; i < list.length; i += MAX) {
        const part = list.slice(i, i + MAX); let answers;
        if (onProgress && onProgress(i, part.length) === false) return { done, left: refused.concat(list.slice(i)), error: first };
        try { answers = await server.opencde.addElementStatuses(server.connector, server.cde.projectId, modelId, part); } catch (error) { return { done, left: refused.concat(list.slice(i)), error }; }
        if (!answers) break;
        answers.forEach((a, n) => {
          if (a.result !== 'refused') { done.push(a.entry); return; }
          refused.push(part[n]);
          first = first || Object.assign(new Error(a.message), { status: 400, field: a.field });
        });
        if (i + MAX >= list.length) return { done, left: refused, error: first };
      }
      for (let i = 0; i < list.length; i++) {
        if (onProgress && onProgress(i, 1) === false) return { done, left: list.slice(i), error: null };
        try { done.push(await server.opencde.addElementStatus(server.connector, server.cde.projectId, modelId, list[i])); } catch (error) { return { done, left: list.slice(i), error }; }
      }
      return { done, left: [], error: null };
    }
    /** A refusal in the person's words. @param {any} err @returns {string} */
    function refusal(err) {
      const status = err && err.status;
      // Someone else's lock says already who and until when.
      if (status === 423) return err.heldBy ? t('elstatus.err.locked', { who: err.heldBy, until: err.until && !Number.isNaN(Date.parse(err.until)) ? D.require('ui/i18n').formatDateTime(err.until) : '?' }) : t('elstatus.err.closed');
      if (status === 403) return t('elstatus.err.role');
      if (status === 404) return t('elstatus.err.gone');
      if (status === 400 && err.field === 'status') return t('cde.field.status');
      return String((err && err.message) || err);
    }
    return { MAX, from, serverOf, connect, latest, idOf, missing, send, refusal, rows: cdeLists.statusRows };
  });
})();
