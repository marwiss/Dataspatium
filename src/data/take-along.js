// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Taking a server's model along to work without the net (P-166): whether everything the work needs is in this browser, and fetching
 * what is missing on the person's press. The model's file, the server's version it builds on (the base of the merge afterwards), the
 * tools that change a model (Python with IfcOpenShell, pinned components) and, when the app comes from a web server, the app's own
 * files. `readiness` reads this browser only; `prepare` fetches, with the consents the parts have themselves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/take-along', ['data/work-copies', 'data/datasets', 'platform/storage/idb', 'platform/components', 'api/connectors', 'api/families/opencde'], (work, datasets, idb, components, connectors, opencde) => {
    const t = (k, p) => D.t(k, p);
    const PACKAGES = ['ifcopenshell'];
    const APP = 'takealong.app';
    /** The groups of scripts and the assets that showing, changing, joining and sending a model use, for the service worker's cache. */
    const GROUPS = ['bearbeta', 'recipes', 'merge', 'cde', 'dela'];
    const ASSETS = ['web-ifc/web-ifc-api-iife.js', 'web-ifc/web-ifc.wasm', 'ifc-lite/ifc-lite_bg.wasm', 'ifc-lite/ifc-lite.js', 'python/dataspatium.py', 'python/ifc-model-ops/ifc_model_ops.py', 'presets/ifc3way/ifc3way.js'];
    const catalog = () => D.ensure(['engines'], () => D.require('engines/python/catalog'));
    /** The name of the service worker's cache, new with every version of the files; empty where there is none. */
    async function appCache() {
      if (typeof navigator === 'undefined' || !navigator.serviceWorker || !navigator.serviceWorker.controller || typeof caches === 'undefined') return '';
      return (await caches.keys()).filter((n) => n.startsWith('dataspatium-') && n !== 'dataspatium-inbox').sort((a, b) => (stampOf(a) < stampOf(b) ? -1 : 1)).pop() || '';
    }
    /** When a cache's files were made, the end of its name; the version before it does not sort as text (0.10 after 0.9). */
    const stampOf = (name) => (/\d{8}-\d{4}$/.exec(name) || [''])[0];
    /**
     * Ask for every file the page has used through the service worker, and see that it kept them: after an update the worker's cache is
     * new and empty while the page still runs. @param {{urls?: string[], ask?: (url: string) => Promise<any>, match?: (url: string) => Promise<any>, tries?: number}} [o] replaced by tests
     * @returns {Promise<string[]>} the files that are not kept
     */
    async function keepApp(o = {}) {
      const here = location.href.split('#')[0]; const ask = o.ask || ((url) => fetch(url, { credentials: 'same-origin' })); const match = o.match || ((url) => caches.match(url));
      const used = Array.from(document.scripts, (s) => s.src).concat(performance.getEntriesByType('resource').map((e) => e.name));
      const urls = o.urls || Array.from(new Set(used.filter((url) => url.startsWith(location.origin + '/') && !/\/inbox\//.test(url)).concat([here, new URL('./', here).href])));
      const missing = [];
      const one = async (url) => {
        try {
          if (!(await match(url))) await ask(url);
          for (let i = 0; i < (o.tries || 20); i++) { if (await match(url)) return; await new Promise((r) => setTimeout(r, 50)); }
        } catch (err) { D.log('take-along', 'not kept', url, err); }
        missing.push(url);
      };
      for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(one));
      return missing;
    }
    const fromFile = () => typeof location !== 'undefined' && location.protocol === 'file:';

    /**
     * What is here: file, base, tools and app, each `ok`; `can` false where `prepare` cannot help and `why` says what the person can do;
     * `server` is the source the base is fetched from, for the sign-in.
     * @param {any} d a copy of a server's document
     * @returns {Promise<{ready: boolean, parts: {id: 'file'|'base'|'tools'|'app', ok: boolean, can: boolean, why?: string, server?: string}[]}>}
     */
    async function readiness(d) {
      const cde = work.documentOf(d);
      const whole = !!cde && work.mergeable(d) && !work.isTable(d);
      const base = whole ? await opencde.keptBase({ id: cde.connectorId }, String(cde.documentId), Number(cde.versionIndex)).catch(() => null) : null;
      const tools = await (await catalog()).cachedPackages(PACKAGES).catch(() => false);
      const cache = fromFile() ? '' : await appCache();
      const app = fromFile() || (!!cache && (await idb.getSetting(APP, '')) === cache);
      const parts = /** @type {any[]} */ ([
        { id: 'file', ok: whole, can: false, why: whole ? '' : t('takealong.file.why') },
        { id: 'base', ok: !!base, can: whole, server: whole ? String(cde.connectorId) : '' },
        { id: 'tools', ok: !!tools, can: true },
        { id: 'app', ok: app, can: !fromFile() && !!cache, why: app || cache ? '' : t('takealong.app.why') },
      ]);
      return { ready: parts.every((p) => p.ok), parts };
    }
    /**
     * Fetch what is missing. A part that fails does not stop the others. @param {string} id
     * @param {{onStep?: (words: string) => void, components?: {verified: Function, ensure: Function}}} [options] components replaces the component store (tests)
     * @returns {Promise<{ready: boolean, parts: any[], errors: string[]}>}
     */
    async function prepare(id, options = {}) {
      if (work.offline()) throw new Error(t('work.err.offline'));
      const d = await datasets.get(id);
      const cde = work.documentOf(d);
      const store = options.components || components;
      const say = options.onStep || (() => {});
      const before = await readiness(d); const errors = [];
      const missing = (part) => before.parts.some((p) => p.id === part && !p.ok && p.can);
      const step = async (part, fn) => { if (!missing(part)) return; try { await fn(); } catch (err) { errors.push(`${t('takealong.' + part)}: ${String((err && err.message) || err)}`); } };
      await step('base', async () => {
        say(t('takealong.doing.base'));
        const connector = await connectors.get(cde.connectorId);
        if (!connector) throw new Error(t('cde.err.noconnector', { host: cde.host || '' }));
        if (!opencde.signedIn(connector)) throw new Error(t('opencde.err.signin.first', { name: connector.name }));
        await opencde.baseBytesOf(connector, String(cde.documentId), Number(cde.versionIndex));
      });
      await step('tools', async () => {
        const specs = await (await catalog()).specsFor(PACKAGES);
        for (let i = 0; i < specs.length; i++) { say(t('takealong.doing.tools', { i: i + 1, n: specs.length })); await store.ensure(specs[i]); }
      });
      await step('app', async () => {
        say(t('takealong.doing.app'));
        await D.ensure(GROUPS);
        for (const name of ASSETS) await D.assets.load(name);
        const cache = await appCache(); const missing = await keepApp();
        if (missing.length) throw new Error(t('takealong.err.app', { n: missing.length }));
        await idb.setSetting(APP, cache);
      });
      // The browser is asked to keep what is stored here also when the disk runs short. Not waited for: Firefox asks the person, and
      // answers nothing until the question is answered.
      idb.requestPersist().catch(() => false);
      return Object.assign(await readiness(await datasets.get(id)), { errors });
    }
    return { readiness, prepare, keepApp };
  });
})();
