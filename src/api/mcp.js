// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The MCP endpoint of a Dataregium source (`extensions.mcp`, its ADR 0028) for the app's own AI (P-178): the server's tools that read
 * the project's models and work in a copy of one, beside the app's own tools. The endpoint takes only a token of its own (RFC 8707: a
 * sign-in with `resource` and the scopes `mcp` and `mcp:propose`), which is kept apart from the source's token, in this session only
 * (opencde.boundTo). Requests are plain JSON-RPC over POST, without a session. Only the tools named here are offered and called:
 * proposing is a person's button (`propose`), never a tool, as with the app's own change sets.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/mcp', ['api/families/opencde', 'api/http', 'api/secrets', 'platform/consent', 'ui/i18n'], (opencde, http, secrets, consent, i18n) => {
    const t = i18n.t;
    /** What the server's tools are called to the AI: apart from the app's own, whose names they may share. */
    const PREFIX = 'server_';
    /** The tools that read (`annotations.readOnlyHint` must say so too). */
    const READING = ['list_models', 'server_query', 'get_publication', 'get_proposal', 'list_proposals', 'list_type_libraries', 'ifc_summary', 'ifc_tree', 'ifc_info', 'ifc_select', 'ifc_relations', 'ifc_contexts', 'ifc_materials', 'ifc_validate', 'ifc_schedule', 'ifc_cost', 'ifc_schema'];
    /** The tools of a working copy, offered when the person has chosen that the AI may change. */
    const COPYING = ['ifc_open', 'ifc_list', 'ifc_docs', 'ifc_edit', 'ifc_quantify', 'ifc_shape_list', 'ifc_shape_docs', 'ifc_shape', 'ifc_close'];
    /** A call may take half a minute on a large model; the server itself stops it well before this. */
    const TIMEOUT = 180000;
    const DESCRIPTION_MAX = 2000;
    /** The server's words for a working copy that has gone, and for a worker that may have lost the last edits (its SA-187). */
    const GONE = /no such working copy/i;
    const LOST = /read it again|opens the copy again/i;
    let seq = 0;

    /** The endpoint of a source, when its server has one on its own address; null otherwise. @returns {Promise<{url: string, scopes: string[]}|null>} */
    async function endpoint(connector) {
      const caps = await opencde.capabilities(connector);
      const ext = caps && caps.extensions && caps.extensions.mcp;
      if (!ext || ext.enabled === false || typeof ext.url !== 'string') return null;
      let url = '';
      try { url = new URL(ext.url, connector.baseUrl.replace(/\/*$/, '/')).href; } catch (_e) { return null; }
      if (!opencde.sameServer(url, connector.baseUrl)) return null;
      return { url, scopes: Array.isArray(ext.scopes) ? ext.scopes.map(String) : [] };
    }
    /** Whether the source's server says that its endpoint is switched off, as a server may; one that says nothing of it is not told of. @param {any} connector */
    async function off(connector) {
      const caps = await opencde.capabilities(connector);
      const ext = caps && caps.extensions && caps.extensions.mcp;
      return !!ext && ext.enabled === false;
    }
    /** The source as a client of the endpoint. @param {any} connector @param {{url: string, scopes: string[]}} at */
    const client = (connector, at) => opencde.boundTo(connector, 'mcp', { resource: at.url, scope: ['mcp', 'mcp:propose'].filter((x) => x === 'mcp' || at.scopes.includes(x)).join(' ') });
    const signedIn = (connector) => opencde.signedIn({ id: connector.id + ':mcp' });

    /** Signs in to the endpoint: the same person and server, but a token that only the endpoint takes. @param {any} connector @param {any} [options] as opencde.login's */
    async function signIn(connector, options = {}) {
      const early = options.window !== undefined ? options.window : options.popup ? null : opencde.openLoginWindow(connector);
      try {
        const at = await endpoint(connector);
        if (!at) throw new Error(t('ai.server.none'));
        await opencde.ensureAuthUrls(connector);
        const own = client(connector, at);
        const kept = secrets.get(connector.id);
        if (kept && kept.clientSecret) secrets.set(own.id, { clientSecret: kept.clientSecret });
        await opencde.login(own, Object.assign({}, options, { window: early }));
      } catch (err) {
        if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } }
        throw err;
      }
    }
    /** Ends the sign-in to the endpoint alone; the source stays signed in. */
    async function signOut(connector) {
      const at = await endpoint(connector).catch(() => null);
      const own = client(connector, at || { url: '', scopes: [] });
      await opencde.logout(own);
      await secrets.forget(own.id);
    }

    /** One JSON-RPC request; a call that changes something is never sent twice. */
    async function rpc(connector, method, params, options = {}) {
      const at = await endpoint(connector);
      if (!at) throw new Error(t('ai.server.none'));
      await consent.require('opencde', { host: opencde.hostOf(connector.baseUrl) });
      let answer;
      try {
        answer = await opencde.api(client(connector, at), at.url, { method: 'POST', json: { jsonrpc: '2.0', id: ++seq, method, params }, signal: options.signal, retries: options.again ? 1 : 0, timeoutMs: TIMEOUT });
      } catch (err) {
        // A browser says no more than that the request failed: most often the server does not let pages of this address in.
        if (err && err.kind === 'network') throw new http.ApiError(t('ai.server.err.reach', { host: opencde.hostOf(connector.baseUrl) }), { kind: 'network', cause: err });
        // Switched off since its capabilities were read: they are read again, and the person is told so instead of "not found".
        if (err && err.status === 404) { await opencde.capabilities(connector, { force: true }).catch(() => null); throw new http.ApiError(t('ai.server.none'), { kind: 'http', status: 404, cause: err }); }
        throw err;
      }
      if (answer && answer.error) throw new http.ApiError(t('ai.server.err.answer', { detail: String(answer.error.message || answer.error.code || '').slice(0, 300) }), { kind: 'http' });
      return (answer && answer.result) || {};
    }
    /**
     * The endpoint's tools as the AI gets them. @param {any} connector @param {{copies?: boolean, signal?: AbortSignal}} [options]
     * @returns {Promise<Array<{name: string, description: string, parameters: any}>>}
     */
    async function tools(connector, options = {}) {
      const got = await rpc(connector, 'tools/list', {}, { again: true, signal: options.signal });
      return (Array.isArray(got.tools) ? got.tools : [])
        .filter((x) => x && ((READING.includes(x.name) && x.annotations && x.annotations.readOnlyHint === true) || (options.copies && COPYING.includes(x.name))))
        .map((x) => ({ name: PREFIX + x.name, description: `On the server: ${String(x.description || x.title || '').slice(0, DESCRIPTION_MAX)}`, parameters: x.inputSchema && typeof x.inputSchema === 'object' ? x.inputSchema : { type: 'object', properties: {} } }));
    }
    /** A tool's answer: its data, or the refusal in words. */
    function read(result) {
      const text = (Array.isArray(result.content) ? result.content : []).filter((x) => x && x.type === 'text').map((x) => String(x.text)).join('\n');
      if (!result.isError) return result.structuredContent !== undefined && result.structuredContent !== null ? result.structuredContent : { text };
      const out = { error: text || 'the server refused the call' };
      // A copy that has gone is opened again; one whose worker ended is read again before anything more is built on it.
      if (GONE.test(text)) return Object.assign(out, { next: 'open a new copy with server_ifc_open; the edits of the old one are gone', person: t('ai.server.copy.gone') });
      if (LOST.test(text)) return Object.assign(out, { next: 'read the copy again and check your last edits before you go on', person: t('ai.server.copy.lost') });
      return out;
    }
    /**
     * Calls a tool by the name the AI knows it by. Answers its data; a refusal or a failure is an answer with `error`, and with
     * `person` when the person is told in other words. A cancelled call throws. @param {any} connector @param {string} name @param {any} args @param {{signal?: AbortSignal}} [options]
     */
    async function call(connector, name, args, options = {}) {
      const own = String(name).startsWith(PREFIX) ? String(name).slice(PREFIX.length) : '';
      if (!READING.includes(own) && !COPYING.includes(own)) return { error: 'no such tool on the server: ' + String(name).slice(0, 60) };
      try {
        return read(await rpc(connector, 'tools/call', { name: own, arguments: args && typeof args === 'object' ? args : {} }, { signal: options.signal, again: READING.includes(own) }));
      } catch (err) {
        if (options.signal && options.signal.aborted) throw err;
        return { error: String((err && err.message) || err) };
      }
    }
    /** A working copy as a change proposal on its model, at the person's press. @param {any} connector @param {{copyId: string, title: string, description?: string, model?: string}} what */
    async function propose(connector, what) {
      const got = read(await rpc(connector, 'tools/call', { name: 'ifc_propose', arguments: { copy_id: what.copyId, title: what.title, description: what.description || null, ai_model: what.model || null } }));
      if (got.error) throw new Error(got.person || got.error);
      return got;
    }
    return { PREFIX, READING, COPYING, endpoint, off, signedIn, signIn, signOut, tools, call, propose, read };
  });
})();
