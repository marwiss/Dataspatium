// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A made-up server with two projects, one whose data no AI outside the computer may read ("Vanadinprojektet") and one open to it
 * ("Granprojektet"), with the words that stand only in the closed data, for the tests of what an AI is told. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/closed-projects', ['data/ai-policy', 'data/commands', 'data/datasets'], (policy, commands, datasets) => {
    const CDE = 'dataspatium-asset://tests/closed-projects-cde'; const json = (/** @type {any} */ data, status = 200) => Promise.resolve({ kind: 'text', data: JSON.stringify(data), status });
    /** What stands only in the data that is held back: names, columns, values and the project. */ const SECRET = /Zirkon|Obsidian|Kryptonit|Vanadin/i;
    function server(/** @type {string} */ url) {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: { ai_policy: { enabled: true, url: '/documents/1.0/projects/{project_id}/ai-policy', default: 'cloud' } } });
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' });
      if (path === '/foundation/oauth2/token') return json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 });
      if (path === '/foundation/1.0/current-user') return json({ id: 'anna', name: 'Anna' });
      if (path === '/bcf/3.0/projects') return json([{ project_id: 'l-shut', name: 'Vanadinprojektet' }, { project_id: 'l-open', name: 'Granprojektet' }]);
      if (path === '/bcf/3.0/projects/l-open/topics') return json([{ guid: 't-1', title: 'Fukt i källaren', topic_status: 'Open', creation_date: '2026-12-01T10:00:00Z', creation_author: 'anna@example.test' }]);
      if (/^\/bcf\/3\.0\/projects\/l-open\/topics\/t-1\/(comments|viewpoints)$/.test(path)) return json([]);
      const asked = /\/projects\/([^/]+)\/ai-policy$/.exec(path); if (asked) return json({ project_id: asked[1], ai_policy: asked[1] === 'l-shut' ? 'local' : 'cloud' });
      return json({ message: 'Not Found' }, 404);
    }
    const WAYS = [{ way: 'bridge', name: 'Prov' }, { way: 'relay', name: 'Prov' }, { way: 'assistant', name: 'Moln' }];
    /** A command as an AI outside asks it, by one of its three ways. @param {string} name @param {any} args @param {number} [n] @param {any} [more] @returns {Promise<any>} */
    const outside = (name, args, n = 0, more = {}) => commands.run(name, args, Object.assign({ ai: true, approve: async () => true, unattended: true, by: WAYS[n % 3] }, more));
    /** Runs something with the network as the person who says no has it: only the stubbed server answers. @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
    async function alone(fn) {
      const consent = D.require('platform/consent'); const { require: required } = consent; const wrote = console.error; console.error = () => {};
      consent.require = async (/** @type {string} */ purpose, /** @type {any} */ ...rest) => { if (purpose === 'opencde' || purpose === 'api') return required(purpose, ...rest); throw Object.assign(new Error('no'), { name: 'ConsentError', reason: 'denied' }); };
      try { return await fn(); } finally { consent.require = required; console.error = wrote; }
    }
    /** What is kept beside the datasets. */ const SAVED = ['viz/charts', 'viz/dashboards', 'docgen/documents', 'data/lists', 'data/flows'];
    /** Signed in to the server; `shut` and `open` are the source of a dataset of each project, and `end` takes away all that has been made since. */
    async function connect() {
      const before = new Set((await datasets.list('all')).map((/** @type {any} */ d) => d.id)); const kept = new Map(); for (const m of SAVED) kept.set(m, new Set((await D.require(m).list()).map((/** @type {any} */ x) => x.id)));
      D.net.virtual('tests/closed-projects-cde/', server);
      const opencde = D.require('api/families/opencde'); const connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (/** @type {string} */ url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' }); policy.forget();
      const home = (/** @type {string} */ projectId, /** @type {string} */ projectName) => ({ cde: { connectorId: connector.id, connectorName: connector.name, host: 'x', projectId, projectName, documentId: 'd-1' } });
      const shut = home('l-shut', 'Vanadinprojektet');
      return { connector, before, shut, open: home('l-open', 'Granprojektet'),
        /** Lets a dataset belong to the closed project. @param {string} id */
        async close(id) { await datasets.updateMeta(id, { source: Object.assign({}, (await datasets.get(id)).source, shut) }); await datasets.flushSaves(); },
        async end() {
          for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); await D.require('api/connectors').remove(connector.id).catch(() => {});
          for (const m of SAVED) for (const x of await D.require(m).list()) if (!kept.get(m).has(x.id)) await D.require(m).remove(x.id).catch(() => {}); policy.forget();
        } };
    }
    return { SECRET, outside, alone, connect };
  });
})();
