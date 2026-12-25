// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Reading from a key's file host (Lantmäteriet's dl1), one way for all who do: the orthophoto (api/orthophoto-cog), the
 * topographic map (api/topo-map), the heights (api/heights) and the files of a search result (api/files). A request goes with the
 * key's token; when the host refuses it (401) and the connector names it in `files.basic`, the person's Geotorget login (api/auth
 * fileLogin) goes instead, asked for once per reading, as Basic and only to that host. A host that took the login gets it first
 * for the rest of the session. The login is never in an error, a log or a worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/file-host', ['api/auth'], (auth) => {
    const hostOf = (url) => { try { return new URL(url).host; } catch (_e) { return ''; } };
    /** File hosts that refused the key's token in this session and took the login: they get the login first. */
    const loginFirst = new Set();

    /**
     * What one reading keeps: the connector, the signal, `login` (asks the person for the login, resolves true when it is entered)
     * and the question while it is open.
     * @typedef {{connector: any, signal?: AbortSignal, login?: (() => Promise<boolean>)|null, asking?: any}} Reading
     */

    /**
     * The person's login for a connector's file host, asked in the key panel (ui/api/auth-panel). `product` names what the account
     * must have ordered. @param {any} connector @param {string} [product] @returns {() => Promise<boolean>}
     */
    function asker(connector, product) { return () => D.require('ui/api/auth-panel').askFileLogin(connector, { product }); }

    /** The file host's login: the one entered, or asked for once per reading through the caller's `login`; null without it. */
    function loginFor(ctx, url) {
      const now = auth.fileLogin(ctx.connector, url);
      if (now || !ctx.login) return Promise.resolve(now);
      const ask = ctx.login;
      if (!ctx.asking) ctx.asking = Promise.resolve().then(() => ask()).catch((err) => { D.log('file-host', err); return false; });
      return ctx.asking.then((ok) => (ok ? auth.fileLogin(ctx.connector, url) : null));
    }
    /**
     * A request to a file host: `get(null)` sends it with the key's headers, `get(login)` with the login in their place. Throws
     * with `code` 'login' when the host refused the token and there is no login.
     * @template {{status: number, ok: boolean}} T
     * @param {Reading} ctx @param {string} url @param {(login: string|null) => Promise<T>} get @returns {Promise<T>}
     */
    async function withLogin(ctx, url, get) {
      const host = hostOf(url);
      let login = loginFirst.has(host) ? auth.fileLogin(ctx.connector, url) : null;
      let res = await get(login);
      if (res.status === 401 && !login && auth.fileLoginHosts(ctx.connector).includes(host)) {
        login = await loginFor(ctx, url);
        if (!login) throw Object.assign(new Error(D.t('ortho.se.err.login', { host })), { code: 'login', status: 401 });
        res = await get(login);
        if (res.ok) loginFirst.add(host);
      }
      return res;
    }
    /**
     * One range of a file, read on the page with the page's fetch and no cookies, with the key or the login (withLogin). With
     * `partial` an answer that is not 206 is not read (a server that leaves the range out would send the whole file).
     * @param {Reading} ctx @param {string} href @param {Record<string, string>} headers the key's @param {string} range `bytes=a-b`
     * @param {{partial?: boolean}} [opts]
     * @returns {Promise<{ok: boolean, status: number, headers: Record<string, string>, data: ArrayBuffer|null}>}
     */
    async function readRange(ctx, href, headers, range, opts = {}) {
      const res = await withLogin(ctx, href, (login) => globalThis.fetch(href, { headers: Object.assign({}, login ? { Authorization: login } : headers, { Range: range }), signal: ctx.signal, credentials: 'omit' }));
      const out = {};
      for (const name of ['content-type', 'content-range', 'content-length']) { const v = res.headers.get(name); if (v !== null) out[name] = v; }
      if (opts.partial && res.status !== 206) {
        try { if (res.body) await res.body.cancel(); } catch (_e) { /* already closed */ }
        return { ok: false, status: res.status, headers: out, data: null };
      }
      return { ok: res.ok, status: res.status, headers: out, data: await res.arrayBuffer() };
    }
    /**
     * The error for a file the host refused, saying what to do, or null when the status is another or the host takes no login:
     * neither the token nor the login was taken (401), or the account has not ordered the product (403).
     * @param {any} connector @param {string} url @param {number} status @param {string} [product] what to order in Geotorget
     * @returns {Error|null}
     */
    function refused(connector, url, status, product) {
      const host = hostOf(url);
      if ((status !== 401 && status !== 403) || !auth.fileLoginHosts(connector).includes(host)) return null;
      const text = D.t(status === 401 ? 'api.files.err.both' : 'api.files.err.order', { host, name: connector.name, product: product || D.t('api.files.product') });
      return Object.assign(new Error(text), { code: 'file', status });
    }

    return { asker, withLogin, readRange, refused };
  });
})();
