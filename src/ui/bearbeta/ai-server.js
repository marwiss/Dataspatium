// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The server's tools in the AI panel (P-178): a switch, shown when the model came from a Dataregium whose MCP endpoint is on, that
 * lets the AI use the server's reading tools beside the app's own, and in the modes that change the model also a working copy on the
 * server. A server whose endpoint is off is said to have none. The person signs in to the endpoint the first time (api/mcp), and a copy the AI has changed becomes a change proposal only
 * with the button here. The local engine serves every project whatever its AI policy says, so its tools go to a local model only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-server', ['ui/base', 'ui/basic', 'api/mcp', 'ai/providers', 'ui/share/change-proposal'], (base, basic, mcp, providers, changeProposal) => {
    const { h, t, i18n } = base;
    const GUIDE = ' The tools whose names begin with server_ run on the server (Dataregium) the model came from: they read the versions kept there, also of other models in the projects the person belongs to. Find a model with server_list_models first and give each call every argument, null for what does not apply. Their STEP ids belong to the version or copy they came from, never to the app\'s model. A call may take half a minute on a large model, so ask for little at a time and use the app\'s own tools for the open model.';
    const GUIDE_COPY = ' Change the open model with the app\'s own write tools; only when they cannot make a change, open a working copy with server_ifc_open, edit it with server_ifc_edit after reading server_ifc_docs, and tell the person what the copy holds: the person proposes it with a button, you cannot. When an answer says that the copy is gone or was lost, do what its next says.';
    /** The tools whose success changes a copy. */
    const EDITS = ['ifc_edit', 'ifc_quantify', 'ifc_shape'];

    /** @param {{connector: () => any, render: () => void, log: (text: string, kind?: string) => void, file?: boolean}} options `file`: whether the app is opened as a file (as it is when left out) */
    function create(options) {
      const s = { known: /** @type {string|null} */ (null), offered: false, off: false, on: false, busy: '', error: '', done: '', copies: /** @type {Map<string, number>} */ (new Map()) };
      /** Whether the source's server has the endpoint, read once for each source. */
      async function know() {
        const connector = options.connector();
        const id = connector ? String(connector.id) : '';
        if (s.known === id) return;
        Object.assign(s, { known: id, offered: false, off: false, on: false, error: '', done: '' }); s.copies.clear();
        if (!connector || !D.require('platform/tier').shows('tool:server_query', { server: connector.id })) return;
        const at = await mcp.endpoint(connector).catch((err) => { D.log('ai-server', err); return null; });
        const off = !at && await mcp.off(connector).catch(() => false);
        if (s.known === id) { s.offered = !!at; s.off = off; }
      }
      /** The endpoint takes no call from an app opened as a file (its Origin is `null`); the other ways to the server work there. */
      const asFile = options.file === undefined ? globalThis.location.protocol === 'file:' : options.file;
      /** The local engine's tools do not follow the projects' AI policy, so a model in the cloud does not get them. */
      const held = (provider) => !!provider && providers.isLocal(options.connector().baseUrl) && !providers.isLocal(provider.baseUrl);
      async function turn(on) {
        s.error = ''; s.done = '';
        if (!on || asFile) { s.on = false; options.render(); return; }
        const connector = options.connector();
        if (!mcp.signedIn(connector)) {
          s.busy = 'signin'; options.render();
          try { await mcp.signIn(connector); } catch (err) { s.error = String((err && err.message) || err); D.log('ai-server', err); }
          s.busy = '';
        }
        s.on = !s.error; options.render();
      }
      async function signOut() {
        s.on = false; s.copies.clear(); s.error = '';
        try { await mcp.signOut(options.connector()); } catch (err) { s.error = String((err && err.message) || err); }
        options.render();
      }
      /** What a call did to the copies, from its answer. */
      function follow(name, args, result) {
        const tool = name.slice(mcp.PREFIX.length); const id = String((args && args.copy_id) || '');
        if (tool === 'ifc_open' && result && typeof result.copy_id === 'string') s.copies.set(result.copy_id, 0);
        else if (result && result.error) { if (result.person && result.next && /server_ifc_open/.test(result.next)) s.copies.delete(id); } else if (tool === 'ifc_close') s.copies.delete(id);
        else if (EDITS.includes(tool)) s.copies.set(id, (s.copies.get(id) || 0) + 1);
      }
      /**
       * What the loop gets for a question (ai/agent's `server`), or null when the switch is off. @param {{changing: boolean, provider: any, signal?: AbortSignal}} run
       */
      async function forRun(run) {
        const connector = options.connector();
        if (!connector || !s.on || asFile || held(run.provider)) return null;
        const tools = await mcp.tools(connector, { copies: run.changing, signal: run.signal });
        const names = new Set(tools.map((x) => x.name));
        return {
          tools, guide: GUIDE + (run.changing ? GUIDE_COPY : ''), has: (name) => names.has(name),
          call: async (name, args, how) => {
            // The copy's steps are the AI's, so the person's own are refused here too; what an instance is, the server alone knows.
            const persons = D.require('ai/person-only').inCall(args); if (persons) return { error: persons };
            const result = await mcp.call(connector, name, D.require('ai/write-tools').nameless(args), how); follow(name, args, result); return result; },
        };
      }
      async function propose(copyId, defaults) {
        const values = await changeProposal.askWords({ title: defaults.title, description: defaults.description, hint: t('ai.server.propose.hint', { server: options.connector().name }) });
        if (!values) return;
        s.busy = 'propose'; s.error = ''; options.render();
        try {
          await mcp.propose(options.connector(), { copyId, title: values.title || defaults.title, description: values.description, model: defaults.model });
          s.copies.set(copyId, 0); s.done = t('ai.server.proposed', { title: values.title || defaults.title }); options.log(s.done, 'ok');
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = ''; options.render();
      }
      /** The switch and what belongs to it, or null. @param {{provider: any, busy: boolean, defaults: () => {title: string, description: string, model?: string}}} now */
      function view(now) {
        const connector = options.connector();
        if (connector && s.off) return h('p', { class: 'dm-help dm-xs', 'data-ai-server-off': '', text: t('ai.server.off', { server: connector.name }) });
        if (!connector || !s.offered) return null;
        const stop = asFile || held(now.provider);
        const sw = /** @type {any} */ (h('dm-switch', { label: t('ai.server.use', { server: connector.name }), 'data-tip': t('ai.server.use.hint'), 'data-ai-server': '' }));
        sw.checked = s.on && !stop;
        if (stop || now.busy || s.busy) sw.setAttribute('disabled', '');
        sw.addEventListener('change', () => { turn(sw.checked); });
        const copies = Array.from(s.copies).filter(([, n]) => n > 0);
        return h('div', { class: 'dm-stack-xs' },
          h('div', { class: 'dm-row-wrap' }, sw,
            s.busy === 'signin' ? h('span', { class: 'dm-help dm-xs', role: 'status', text: t('ai.server.signin') }) : null,
            mcp.signedIn(connector) && !now.busy && !s.busy ? basic.button({ label: t('ai.server.signout'), size: 'sm', variant: 'ghost', title: t('ai.server.signout.hint'), 'data-ai-server-signout': '', onClick: signOut }) : null),
          stop ? h('p', { class: 'dm-help dm-xs', 'data-ai-server-held': '', text: t(asFile ? 'ai.server.file' : 'ai.server.held') }) : null,
          now.busy ? null : copies.map(([id, n]) => h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('ai.server.propose', { n: i18n.formatNumber(n) }), icon: 'share-2', size: 'sm', loading: s.busy === 'propose', title: t('ai.server.propose.tip'), 'data-ai-server-propose': id, onClick: () => propose(id, now.defaults()) }))),
          s.done ? h('p', { class: 'dm-help dm-xs', role: 'status', 'data-ai-server-done': '', text: s.done }) : null,
          s.error ? h('p', { class: 'dm-error dm-small', role: 'alert', 'data-ai-server-error': '', text: s.error }) : null);
      }
      return { know, view, forRun, turn, state: s };
    }
    return { create };
  });
})();
