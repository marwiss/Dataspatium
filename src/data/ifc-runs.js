// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Heavy work on a model as runs on the model's own server (P-2108, B-331, Dataregium's ADR 0043): a change set tried on its base version,
 * or proposed as an issue, and a version checked again. The server says itself whether the person may (`allowed`), why not (`reason`) and how
 * large the file may be; the app offers a run only on its yes, and orders one only at the person's press (ui/share/server-run). A run is
 * queued, runs and is over; the server keeps it seven days, so its id is remembered here with the model and followed again after a reload.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-runs', ['api/families/opencde', 'platform/storage/idb'], (opencde, idb) => {
    const t = (/** @type {string} */ key, /** @type {any} */ params) => D.require('ui/i18n').t(key, params);
    const RUNS = '/documents/1.0/projects/{project_id}/ifc-runs';
    const KEY = 'ifcRuns'; const KEPT = 50;
    /** Seconds between two questions about a run, when the server does not say (its Retry-After is five). */
    const WAIT = 5000;
    /** Questions in a row that may go unanswered, a net that is gone for a while, before the person is told. */
    const TRIES = 12;
    const STATES = ['queued', 'running', 'done', 'failed', 'cancelled', 'timed_out'];
    /** @param {any} run */
    const over = (run) => !!run && !['queued', 'running'].includes(run.state);
    const listUrl = (/** @type {any} */ caps, /** @type {string} */ projectId) => opencde.capPath(caps, 'ifc_runs', 'url', RUNS, { project_id: projectId });
    const runUrl = (/** @type {any} */ caps, /** @type {string} */ projectId, /** @type {string} */ runId) => opencde.capPath(caps, 'ifc_runs', 'run_url', RUNS + '/{run_id}', { project_id: projectId, run_id: runId });

    /** A run as the server gave it, with a state the app knows. @param {any} run */
    function read(run) {
      if (!run || typeof run.run_id !== 'string' || !STATES.includes(run.state)) throw new Error(t('serverrun.err.answer'));
      return Object.assign({}, run, { position: Number.isInteger(run.position) && run.position >= 0 ? run.position : null });
    }
    /**
     * What the server says of runs in a project: null when it has none, else whether the person may order one, why not, and the limits of
     * each kind. @param {any} connector signed in @param {string} projectId
     * @returns {Promise<{allowed: boolean, reason: string, change: {bytes: number, seconds: number}, check: {bytes: number, seconds: number}, most: number, orderBytes: number}|null>}
     */
    async function may(connector, projectId) {
      const caps = await opencde.capabilities(connector);
      if (!opencde.hasExtension(caps, 'ifc_runs')) return null;
      const got = await opencde.api(connector, listUrl(caps, projectId) + '?mine=true');
      const limit = (/** @type {string} */ kind) => { const l = (got && got.limits && got.limits[kind]) || {}; return { bytes: Number(l.max_file_bytes) || 0, seconds: Number(l.max_seconds) || 0 }; };
      return { allowed: !!got && got.allowed === true, reason: String((got && got.reason) || ''), change: limit('change'), check: limit('check'), most: Number(got && got.max_unfinished) || 0, orderBytes: Number(got && got.max_order_bytes) || 0 };
    }
    /**
     * The change set of a run, in the form of a proposal's (api/families/opencde proposeChanges): the operations alone, on the version
     * the model was fetched as. @param {any} connector
     * @param {{cde: any, user: string, ops: any[], madeBy?: string[]|null, changesetId?: string|null, aiModel?: string|null, toolCall?: string|null}} what
     */
    async function changeSetOf(connector, what) {
      const caps = await opencde.capabilities(connector); const ext = (caps.extensions && caps.extensions.ifc_changes) || {};
      const path = String(ext.schema || '/documents/1.0/ifc-changes/schema');
      const makers = what.madeBy && Array.isArray(ext.made_by) && what.madeBy.length === what.ops.length && what.madeBy.every((by) => ext.made_by.includes(by)) ? { made_by: what.madeBy } : {};
      return Object.assign({
        schema: /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : String(connector.baseUrl).replace(/\/+$/, '') + path,
        base: { document_id: String(what.cde.documentId), version_index: Number(what.cde.versionIndex) || 1 },
        provenance: { user: what.user, ai_model: what.aiModel || null, tool_call: what.toolCall ? String(what.toolCall).slice(0, 200) : null, created_at: new Date().toISOString() },
        changes: [], ops_form: opencde.OPS_FORM, ops: what.ops,
      }, makers, what.changesetId ? { changeset_id: String(what.changesetId).slice(0, 200) } : {});
    }
    /** Order a run; the same order again gives the run there is. @param {any} connector @param {string} projectId @param {any} body @param {number} [most] the largest order the server takes */
    async function order(connector, projectId, body, most = 0) {
      if (most > 0 && new TextEncoder().encode(JSON.stringify(body)).length > most) throw new Error(t('serverrun.err.order'));
      return read(await opencde.api(connector, listUrl(await opencde.capabilities(connector), projectId), { method: 'POST', json: body }));
    }
    /** @param {any} connector @param {string} projectId @param {string} runId */
    async function get(connector, projectId, runId) { return read(await opencde.api(connector, runUrl(await opencde.capabilities(connector), projectId, runId))); }
    /** Stop a run, also one that is being done. @param {any} connector @param {string} projectId @param {string} runId */
    async function cancel(connector, projectId, runId) { await opencde.api(connector, runUrl(await opencde.capabilities(connector), projectId, runId), { method: 'DELETE' }); }
    /**
     * A run followed until it is over, however long it takes: the server ends one that goes on too long. A net that is gone for a
     * while is waited for. @param {any} connector @param {string} projectId @param {string} runId
     * @param {{signal?: AbortSignal, pollMs?: number, onState?: (run: any) => void}} [options] @returns {Promise<any>} the run, or null when it was stopped being followed
     */
    async function follow(connector, projectId, runId, options = {}) {
      const gone = () => !!(options.signal && options.signal.aborted); let lost = 0;
      for (;;) {
        if (gone()) return null;
        let run = null;
        try { run = await get(connector, projectId, runId); lost = 0; } catch (/** @type {any} */ err) {
          if (gone()) return null;
          // An answer that says no is one; no answer, or a server that is starting again, is asked once more.
          if ((err && err.status && err.status < 500 && err.status !== 429) || ++lost >= TRIES) throw err;
        }
        if (gone()) return null;
        if (run) { if (options.onState) options.onState(run); if (over(run)) return run; }
        await new Promise((resolve) => { setTimeout(resolve, options.pollMs || WAIT); });
      }
    }
    /** A refusal in words the person can act on. @param {any} err @param {{most?: number, server?: string}} [known] */
    function refusal(err, known = {}) {
      const status = err && err.status; const reason = String((err && err.reason) || '');
      if (status === 403 && ['off', 'tier', 'role'].includes(reason)) return why(reason);
      if (status === 422 && reason === 'too_large') return t('serverrun.err.large');
      if (status === 409 && known.most) return t('serverrun.err.many', { n: known.most });
      if (status === 404) return t('serverrun.err.gone');
      if (status === 413) return t('serverrun.err.order');
      return String((err && err.message) || err);
    }
    /** Why the server says no. @param {string} reason */
    const why = (reason) => t('serverrun.no.' + (['off', 'tier', 'role'].includes(reason) ? reason : 'off'));

    /** @typedef {{connectorId: string, projectId: string, runId: string, steps: string, propose: boolean, title: string, salt: string}} Kept */
    /** The run ordered for a model, to be followed after a reload; it holds no steps and no names. @param {string} datasetId @returns {Promise<Kept|null>} */
    async function kept(datasetId) { const all = await idb.getSetting(KEY, null); return (all && all[datasetId]) || null; }
    /** @param {string} datasetId @param {Kept|null} run null forgets it */
    async function keep(datasetId, run) {
      await idb.changeSetting(KEY, {}, (/** @type {any} */ was) => {
        const rest = Object.entries(was || {}).filter(([id]) => id !== datasetId);
        const all = Object.fromEntries(run ? rest.concat([[datasetId, run]]).slice(-KEPT) : rest);
        return Object.keys(all).length ? all : null;
      });
    }
    return { may, changeSetOf, order, get, cancel, follow, over, refusal, why, kept, keep };
  });
})();
