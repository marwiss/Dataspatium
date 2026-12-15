// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * OpenCDE servers as a source: buildingSMART's Foundation API 1.0 (discovery, OAuth2 authorization code with PKCE),
 * BCF API 3.0 or 2.1 (projects, topics, comments, viewpoints with their components, events) and Documents API 1.0 (the
 * user picks documents on the server's own page; the files are then downloaded and imported). A connector speaks the BCF version in
 * family.bcfVersion, the newest the server offers unless the user chose; a server of 2.1 alone has neither the Foundation API nor the
 * Documents API, so discovery does without them and the views leave out what needs them. The connector
 * (family {type: 'opencde'}) keeps the server address and the OAuth2 client id the server's administrator issued;
 * tokens live in api/secrets for the session. The family joins the "Lägg till databaskälla" dialog and gets its own
 * browser in Inhämta (ui/api/opencde-view). Signing in happens in a popup when the app is served over http(s);
 * from file:// the user pastes the address the server redirected to.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde', ['api/families/databases', 'api/http', 'api/secrets', 'platform/consent', 'api/connectors', 'api/cde-log', 'platform/tier'], (databases, http, secrets, consent, connectors, cdeLog, tier) => {
    const t = (k, p) => D.t(k, p);
    /** Whether the UI has a text for a key the server's answer names (asking t() for an unknown key would load Swedish). */
    const hasText = (k) => D.require('ui/i18n').has(k);
    const SCOPES = 'profile bcf documents';
    const CALLBACK_PAGE = 'oauth-callback.html';
    /** The versions of the BCF API this source speaks, the newest first. */
    const BCF_VERSIONS = ['3.0', '2.1'];
    const trimUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
    const hostOf = (url) => { try { return new URL(url).host || String(url); } catch (_e) { return String(url); } };
    /** A server's address as its source's id takes it: the host, then the path without its last slash. */
    const addressOf = (url) => { try { const u = new URL(String(url || '').trim()); return u.host + u.pathname.replace(/\/+$/, ''); } catch (_e) { return hostOf(url); } };

    /** The family entry for the dialog: address and client id; the token comes from signing in. */
    const FAMILY = {
      id: 'opencde', name: 'OpenCDE (BCF, Documents)', docs: 'https://github.com/buildingSMART/foundation-API',
      // The client id is optional: left empty, the dialog registers the app with the server (RFC 7591) when the server allows it.
      fields: [{ name: 'baseUrl', type: 'url', required: true, placeholder: 'https://cde.example.org' }, { name: 'clientId', type: 'text' }, { name: 'clientSecret', type: 'secret' },
        { name: 'bcfVersion', type: 'select', advanced: true, options: [{ value: 'auto', labelKey: 'families.bcfVersion.auto' }].concat(BCF_VERSIONS.map((v) => ({ value: v, label: 'BCF API ' + v }))) }],
      auth: (v) => ({ type: 'oauth2_pkce', clientId: String(v.clientId || '').trim(), scope: SCOPES }),
      secrets: (v) => (v.clientSecret ? { clientSecret: v.clientSecret } : null),
      // The host and the path: two servers on one host under different paths are two sources (LD-127); a server at the root
      // keeps the id it had before.
      idHint: (v) => addressOf(v.baseUrl),
      endpoints: () => [],
      family: (v) => ({ type: 'opencde', clientId: String(v.clientId || '').trim(), bcfVersion: BCF_VERSIONS.includes(v.bcfVersion) ? v.bcfVersion : '' }),
      /** The dialog asks the server where to sign in, so that the connector can do so later; a failure is shown there. */
      async discover(v, connector) {
        learn(connector, await discover(v.baseUrl, { bcfVersion: v.bcfVersion }));
        return [];
      },
    };
    if (!databases.FAMILIES.some((f) => f.id === 'opencde')) databases.FAMILIES.push(FAMILY);
    /** True when a connector is an OpenCDE source. */
    const isOpenCde = (connector) => !!(connector && connector.family && connector.family.type === 'opencde');
    /** The version of the BCF API a connector speaks. One saved before there was a choice speaks 3.0, as does one still to learn what the server offers. @param {any} connector */
    function bcfVersion(connector) {
      const chosen = connector && connector.family && connector.family.bcfVersion;
      return BCF_VERSIONS.includes(chosen) ? chosen : '3.0';
    }
    /** Where a connector's version of the BCF API lives: the server's own address for it when it named one. @param {any} connector */
    function bcfBase(connector) {
      const version = bcfVersion(connector);
      const bases = (connector && connector.family && connector.family.bcfBases) || {};
      return bases[version] || `/bcf/${version}`;
    }
    /** Whether the server has the Documents API. A connector that has not been told otherwise is assumed to. @param {any} connector */
    const hasDocuments = (connector) => !(connector && connector.family && connector.family.documents === false);
    /**
     * Whether the server has the BCF API: false when discovery found none of its versions (a server with the Documents API alone,
     * such as a Dataregium at the tier Dokument). A connector that has not been told otherwise is assumed to. @param {any} connector
     */
    const hasBcf = (connector) => !(connector && connector.family && Array.isArray(connector.family.bcfVersions) && !connector.family.bcfVersions.length);
    /**
     * The versions of the BCF API to choose between on a connector: what discovery found, or what the capabilities say for a source saved
     * before there was a choice. @param {any} connector @param {any} [caps]
     */
    function bcfVersionsOf(connector, caps) {
      const known = (connector && connector.family && connector.family.bcfVersions) || (caps && caps.present && caps.bcfVersions) || [bcfVersion(connector)];
      return BCF_VERSIONS.filter((v) => known.includes(v));
    }
    /** Keep what discovery found on the connector. @param {any} connector @param {any} found the answer of `discover` */
    function learn(connector, found) {
      Object.assign(connector.auth, { authUrl: found.authUrl, tokenUrl: found.tokenUrl, revocationUrl: found.revocationUrl });
      Object.assign(connector.family, { bcfVersion: found.bcfVersion || '', bcfVersions: found.bcfVersions, bcfBases: found.bcfBases, documents: !!found.apis.documents });
      if (found.geoOnly) connector.family.geoOnly = true;
      // OAuth2 makes an unknown scope an error and no scope no error. The names are the Foundation API's, so a server without it gets
      // none, unless it named its own (a server of the geodata module alone asks for the documents scope).
      if (!found.foundation) connector.auth.scope = found.scope || '';
    }
    /** Speak another version of the BCF API on this connector. @param {any} connector @param {string} version */
    async function setBcfVersion(connector, version) {
      if (!BCF_VERSIONS.includes(version)) throw new Error(t('opencde.err.bcf.version', { host: hostOf(connector.baseUrl), version, offered: BCF_VERSIONS.join(', ') }));
      connector.family.bcfVersion = version;
      if (connector.id) await connectors.save(connector);
      return connector;
    }

    // ---------------------------------------------------------------------------- PKCE helpers
    const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    /** 64 URL-safe random characters (RFC 7636 §4.1). */
    function verifier() { return b64url(crypto.getRandomValues(new Uint8Array(48))); }
    /** BASE64URL(SHA-256(verifier)), method S256 (RFC 7636 §4.2). */
    async function challenge(v) { return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); }
    function randomState() { return b64url(crypto.getRandomValues(new Uint8Array(24))); }

    /** The redirect URI of this app: its own callback page at the app's root, when served over http(s); null under file://. */
    function redirectUri() {
      if (!/^https?:$/.test(location.protocol)) return null;
      return new URL(CALLBACK_PAGE, new URL(globalThis.DATASPATIUM_BASE || './', location.href.split('#')[0].split('?')[0])).href;
    }

    // ---------------------------------------------------------------------------- discovery
    async function getJson(url, headers) {
      const res = await send(null, { url, method: 'GET', headers: Object.assign({ Accept: 'application/json' }, headers || {}), retries: 1 });
      if (!res.ok) throw http.httpError(res, hostOf(url));
      try { return JSON.parse(res.text); } catch (_e) { throw new http.ApiError(t('api.err.json', { text: String(res.text || '').slice(0, 120) }), { kind: 'parse', url }); }
    }
    /**
     * The path of an API under a connector's address, from the `api_base_url` the server names; null when that is where it would be anyway.
     * The same machine keeps the address the user gave, since a server behind a proxy or a test stack knows itself by another name; another
     * machine is taken at its word, as the specification says. @param {any} entry @param {string} base @param {string} usual
     */
    function basePath(entry, base, usual) {
      if (!entry || !entry.api_base_url) return null;
      const machine = (host) => (host === '127.0.0.1' || host === '[::1]' ? 'localhost' : host);
      try {
        const given = new URL(entry.api_base_url, base + '/');
        const mine = new URL(base);
        const path = given.pathname.replace(/\/+$/, '');
        if (machine(given.hostname) !== machine(mine.hostname)) return given.href.replace(/\/+$/, '');
        const prefix = mine.pathname.replace(/\/+$/, '');
        if (prefix && !path.startsWith(prefix + '/')) return mine.origin + path;
        const own = path.slice(prefix.length);
        return own === usual ? null : own;
      } catch (_e) { return null; }
    }
    /**
     * The APIs the server offers and where to sign in: from the Foundation API, or on a server of BCF API 2.1 alone from what that version
     * has in its place. `apis` has the newest version of each API, `bcfVersions` the versions of the BCF API both sides speak, `bcfVersion`
     * the one to speak (`options.bcfVersion` if it names one, otherwise the newest), and `bcfBases` where a version lives when the server
     * says it is somewhere else than usual.
     * @param {string} baseUrl @param {{bcfVersion?: string}} [options]
     */
    async function discover(baseUrl, options = {}) {
      const base = trimUrl(baseUrl);
      await consent.require('opencde', { host: hostOf(base) });
      let foundation = true;
      let versions = null;
      try { versions = await getJson(base + '/foundation/versions'); } catch (first) {
        // A server of 2.1 alone answers 404, or nothing the browser may read if only its APIs have CORS headers. The first error says more.
        foundation = false;
        try { versions = await getJson(base + '/bcf/versions'); } catch (_second) {
          const geo = await geoOnlyServer(base);
          if (!geo) throw first;
          return geo;
        }
      }
      const entries = (Array.isArray(versions) ? versions : (versions && versions.versions) || []).map((v) => Object.assign({ api_id: 'bcf' }, v));
      const apis = {};
      for (const v of entries) if (!(v.api_id in apis)) apis[v.api_id] = v.version_id;
      if (!apis.bcf && !apis.documents) throw new Error(t('opencde.err.not.opencde', { host: hostOf(base) }));
      const bcfEntries = entries.filter((v) => v.api_id === 'bcf');
      const bcfVersions = BCF_VERSIONS.filter((id) => bcfEntries.some((v) => v.version_id === id));
      if (bcfEntries.length && !bcfVersions.length) throw new Error(t('opencde.err.bcf.unsupported', { host: hostOf(base), offered: bcfEntries.map((v) => v.version_id).join(', '), ours: BCF_VERSIONS.join(', ') }));
      if (bcfVersions.length) apis.bcf = bcfVersions[0];
      const wanted = options.bcfVersion && options.bcfVersion !== 'auto' ? options.bcfVersion : '';
      if (wanted && !bcfVersions.includes(wanted)) throw new Error(t('opencde.err.bcf.version', { host: hostOf(base), version: wanted, offered: bcfVersions.join(', ') || '–' }));
      const chosen = wanted || bcfVersions[0] || null;
      const bcfBases = {};
      for (const id of bcfVersions) { const path = basePath(bcfEntries.find((v) => v.version_id === id), base, `/bcf/${id}`); if (path) bcfBases[id] = path; }
      // A client of 2.1 reads what 2.1 says about signing in: its registration address is another, and it promises nothing about PKCE.
      const authBase = bcfBases['2.1'] && !/^[a-z][a-z0-9+.-]*:/i.test(bcfBases['2.1']) ? base + bcfBases['2.1'] : (bcfBases['2.1'] || `${base}/bcf/2.1`);
      const auth = await getJson(chosen === '2.1' || !foundation ? authBase + '/auth' : base + '/foundation/1.0/auth');
      if (!auth || !auth.oauth2_auth_url || !auth.oauth2_token_url) throw new Error(t('opencde.err.no.oauth'));
      return { apis, foundation, bcfVersions, bcfVersion: chosen, bcfBases, authUrl: auth.oauth2_auth_url, tokenUrl: auth.oauth2_token_url, revocationUrl: auth.oauth2_revocation_url || '', registrationUrl: auth.oauth2_dynamic_client_reg_url || null, pkceRequired: auth.oauth2_pkce_required !== false };
    }
    /**
     * A Dataregium of the geodata module alone (without its OpenCDE module) has neither the Foundation API nor BCF: its capabilities
     * name the module (`extensions.geo`), and its authorization server's metadata (RFC 8414) where to sign in. Null for any other server.
     * @param {string} base
     */
    async function geoOnlyServer(base) {
      let caps = null; let meta = null;
      try { caps = await getJson(base + '/.well-known/dataregium'); meta = caps && caps.extensions && caps.extensions.geo && caps.extensions.geo.enabled ? await getJson(base + '/.well-known/oauth-authorization-server') : null; } catch (_e) { return null; }
      if (!meta || !meta.authorization_endpoint || !meta.token_endpoint) return null;
      const offered = Array.isArray(meta.scopes_supported) ? meta.scopes_supported : null;
      const scope = ['profile', String(caps.extensions.geo.scope || 'documents')].filter((x) => !offered || offered.includes(x)).join(' ');
      return { apis: {}, foundation: false, geoOnly: true, scope, bcfVersions: [], bcfVersion: null, bcfBases: {}, authUrl: meta.authorization_endpoint, tokenUrl: meta.token_endpoint, revocationUrl: meta.revocation_endpoint || '', registrationUrl: meta.registration_endpoint || null, pkceRequired: true };
    }

    // ---------------------------------------------------------------------------- signing in
    /** A connector made while the server did not answer learns the addresses now, and keeps them. */
    async function ensureAuthUrls(connector) {
      const auth = connector.auth || (connector.auth = { type: 'oauth2_pkce' });
      if (auth.authUrl && auth.tokenUrl) return connector;
      learn(connector, await discover(connector.baseUrl, { bcfVersion: connector.family && connector.family.bcfVersion }));
      if (connector.id) { try { await connectors.save(connector); } catch (err) { D.log('opencde', 'could not keep the addresses', err); } }
      return connector;
    }
    const CALLBACK_CHANNEL = 'dataspatium-oauth';
    const CALLBACK_KEY = 'dataspatium.oauth.callback';
    const POPUP_NAME = 'dataspatium-opencde-login';
    const POPUP_FEATURES = 'popup,width=520,height=760';
    /**
     * Listen for the callback page (oauth-callback.html), which reports its address through window.opener when the browser lets the
     * two talk, and through a BroadcastChannel (with a storage event as reserve) when it has no opener: a tab opened with noopener,
     * or a popup in another browsing context group of an isolated app (sw-coi.js on http). The first address `accept` takes (all
     * when it is left out) is acknowledged on the channel, so that the page may close itself, and handed to `onCallback` once.
     * @param {(href: string) => void} onCallback @param {(href: string) => boolean} [accept]
     * @returns {() => void} stops listening
     */
    function listenCallback(onCallback, accept) {
      let channel = null; let heard = false;
      const stop = () => {
        window.removeEventListener('message', onMessage); window.removeEventListener('storage', onStorage);
        if (channel) { const c = channel; channel = null; setTimeout(() => c.close(), 2000); }
      };
      const hear = (href, id) => {
        if (heard || (accept && !accept(String(href)))) return;
        heard = true;
        if (id && channel) { try { channel.postMessage({ type: 'dataspatium-oauth-ack', id }); } catch (_e) { /* the page closes anyway */ } }
        stop();
        onCallback(String(href));
      };
      const onMessage = (ev) => { if (ev.origin !== location.origin || !ev.data || ev.data.type !== 'dataspatium-oauth-callback') return; hear(ev.data.url, ev.data.id); };
      const onStorage = (ev) => {
        if (ev.key !== CALLBACK_KEY || !ev.newValue) return;
        try { const data = JSON.parse(ev.newValue); localStorage.removeItem(CALLBACK_KEY); hear(data.url, data.id); } catch (_e) { /* not ours */ }
      };
      try { localStorage.removeItem(CALLBACK_KEY); } catch (_e) { /* storage blocked */ }
      window.addEventListener('message', onMessage);
      window.addEventListener('storage', onStorage);
      try { channel = new BroadcastChannel(CALLBACK_CHANNEL); channel.onmessage = (ev) => { if (ev.data && ev.data.type === 'dataspatium-oauth-callback') hear(ev.data.url, ev.data.id); }; } catch (_e) { channel = null; }
      return stop;
    }
    /**
     * An empty sign-in window opened while the user's click still counts, for a flow that reaches the server's page only after its
     * awaits: Firefox blocks a window opened after them, but lets the page point one it already has. Only over http(s) and when the
     * consent is already known to be given (`consent.known`), so that no empty window covers the question; otherwise null.
     */
    function openLoginWindow() {
      if (!redirectUri() || consent.known('opencde') !== 'granted') return null;
      try { return window.open('', POPUP_NAME, POPUP_FEATURES) || null; } catch (_e) { return null; }
    }
    /** The popup flows waiting for a callback page, so that the user can stop waiting (an isolated app cannot see a closed popup). */
    const pendingPopups = new Set();
    /** Stops every waiting popup flow: the popup is closed and the flow fails with `opencde.err.cancelled`. Returns how many. */
    function cancelPopup() {
      const flows = Array.from(pendingPopups);
      for (const flow of flows) flow.cancel();
      return flows.length;
    }
    /** Whether a popup flow is waiting for the user. */
    const popupPending = () => pendingPopups.size > 0;
    /**
     * How long a popup that looks closed is still listened to. The callback page gets Cross-Origin-Opener-Policy same-origin from
     * sw-coi.js, so an opener that is not isolated (loaded past the worker, or before it took over) sees the window as closed the
     * moment the page arrives, a little before the page speaks.
     */
    const CLOSED_GRACE = 3000;
    /**
     * Default popup: open the page (in `early`, the window openLoginWindow gave, when it is still open) and wait for the callback
     * page through listenCallback. An isolated opener sees the popup as closed as soon as it leaves our origin, so that signal
     * counts only when the app is not isolated.
     * @param {string} url @param {Window|null} [early]
     */
    function popupFlow(url, early) {
      return new Promise((resolve, reject) => {
        let win = early && !early.closed ? early : null;
        if (win) { try { win.location.replace(url); } catch (_e) { win = null; } }
        if (!win) win = window.open(url, POPUP_NAME, POPUP_FEATURES);
        if (!win) { reject(new Error(t('opencde.err.popup'))); return; }
        const isolated = !!globalThis.crossOriginIsolated;
        const flow = { cancel: () => { cleanup(); try { win.close(); } catch (_e) { /* already gone */ } reject(new Error(t('opencde.err.cancelled'))); } };
        pendingPopups.add(flow);
        const cleanup = () => { pendingPopups.delete(flow); clearTimeout(timer); clearInterval(poll); stop(); };
        const timer = setTimeout(() => { cleanup(); reject(new Error(t('opencde.err.timeout'))); }, 300000);
        let closedAt = 0;
        const poll = setInterval(() => {
          if (isolated || !win.closed) return;
          if (!closedAt) closedAt = Date.now();
          else if (Date.now() - closedAt >= CLOSED_GRACE) { cleanup(); reject(new Error(t('opencde.err.closed'))); }
        }, 500);
        const stop = listenCallback((href) => {
          cleanup();
          try { win.close(); } catch (_e) { /* the popup may already be gone */ }
          resolve(href);
        });
      });
    }
    /**
     * Dataregium renders the pages it opens in a popup (sign-in, upload, document selection) in the app's language when asked with
     * `lang=`; the parameter wins over its cookie and an unknown code falls back quietly. Decided from the capabilities the source's
     * view already read (no request of its own, so the log stays as it was); other servers' addresses are left alone.
     */
    function withLang(connector, url) {
      try {
        const hit = capsCache.get(trimUrl(connector.baseUrl));
        if (!hit || !hit.caps || !hit.caps.present) return url;
        const u = new URL(url);
        u.searchParams.set('lang', D.require('ui/i18n').language());
        return u.href;
      } catch (_e) { return url; }
    }
    /** The code of a callback address; refuses a wrong state or an error from the server. */
    function parseCallback(url, state) {
      let q;
      try { q = new URL(String(url).trim()).searchParams; } catch (_e) { throw new Error(t('opencde.err.callback')); }
      if (q.get('error')) throw new Error(t('opencde.err.denied', { error: q.get('error_description') || q.get('error') }));
      if (q.get('state') !== state) throw new Error(t('opencde.err.state'));
      const code = q.get('code');
      if (!code) throw new Error(t('opencde.err.callback'));
      return code;
    }
    async function tokenRequest(connector, body) {
      const auth = connector.auth || {};
      const creds = secrets.get(connector.id) || {};
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
      const params = new URLSearchParams(body);
      if (creds.clientSecret) headers.Authorization = 'Basic ' + btoa(`${auth.clientId}:${creds.clientSecret}`);
      else params.set('client_id', auth.clientId);
      const res = await send(connector, { url: auth.tokenUrl, method: 'POST', headers, body: params.toString(), retries: 0, rateKey: connector.id }, { kind: 'token' });
      if (!res.ok) { const e = describeOAuthError(res.text); throw new http.ApiError(t('opencde.err.token', { detail: e.text }), { kind: 'auth', status: res.status, code: e.code, detail: e.message }); }
      const data = JSON.parse(res.text);
      const ttl = Number(data.expires_in) > 0 ? Number(data.expires_in) * 1000 : 3600000;
      const stored = Object.assign({}, creds, { token: data.access_token, refreshToken: data.refresh_token || creds.refreshToken || '', expiresAt: String(Date.now() + ttl), scope: data.scope || '' });
      secrets.set(connector.id, stored);
      return stored;
    }
    /**
     * Sign in with the authorization code flow and PKCE. `options.popup(url)` must resolve with the callback address
     * (the default opens a popup and listens for the callback page); `options.redirectUri` overrides the app's own. The default
     * popup opens empty before the first await (openLoginWindow), unless `options.window` brings one opened earlier still.
     */
    async function login(connector, options = {}) {
      const early = options.window !== undefined ? options.window : (options.popup ? null : openLoginWindow());
      try { return await signInWith(connector, options, early); } catch (err) {
        if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } }
        throw err;
      }
    }
    /**
     * The sign-in requests whose popup failed, by source: the popup may still be open (an opener with
     * Cross-Origin-Opener-Policy same-origin sees a window on another origin as closed), so the fallback in a tab of its own goes on
     * with the same request and state, and the user may finish in either window. Kept out of errors, so that no log shows the
     * verifier; taken once.
     * @type {Map<string, {url: string, state: string, verifier: string, redirect: string}>}
     */
    const unfinished = new Map();
    /** The request of the source's sign-in whose popup failed, once; null when there is none. @param {any} connector */
    function resumeStart(connector) {
      const key = String(connector && connector.id);
      const started = unfinished.get(key) || null;
      unfinished.delete(key);
      return started;
    }
    async function signInWith(connector, options, early) {
      unfinished.delete(String(connector.id));
      await consent.require('opencde', { host: hostOf(connector.baseUrl) });
      await ensureAuthUrls(connector);
      const auth = connector.auth || {};
      if (!auth.authUrl || !auth.tokenUrl) throw new Error(t('opencde.err.no.oauth'));
      const redirect = options.redirectUri || redirectUri();
      if (!redirect) throw new Error(t('opencde.err.file'));
      const v = verifier(); const state = randomState();
      const url = new URL(auth.authUrl);
      const params = { response_type: 'code', client_id: auth.clientId, redirect_uri: redirect, scope: auth.scope === '' ? '' : (auth.scope || SCOPES), state, code_challenge: await challenge(v), code_challenge_method: 'S256' };
      for (const [k, val] of Object.entries(params)) if (val) url.searchParams.set(k, val);
      const started = { url: withLang(connector, url.href), state, verifier: v, redirect };
      let callback;
      try { callback = await (options.popup || popupFlow)(started.url, early); } catch (err) { unfinished.set(String(connector.id), started); throw err; }
      const code = parseCallback(callback, state);
      return tokenRequest(connector, { grant_type: 'authorization_code', code, code_verifier: v, redirect_uri: redirect });
    }
    /** The authorization address and state for the manual flow (file://): the user opens it and pastes the result. */
    async function manualStart(connector, redirect) {
      await ensureAuthUrls(connector);
      const auth = connector.auth || {};
      const v = verifier(); const state = randomState();
      const url = new URL(auth.authUrl);
      const params = { response_type: 'code', client_id: auth.clientId, redirect_uri: redirect, scope: auth.scope === '' ? '' : (auth.scope || SCOPES), state, code_challenge: await challenge(v), code_challenge_method: 'S256' };
      for (const [k, val] of Object.entries(params)) if (val) url.searchParams.set(k, val);
      return { url: url.href, state, verifier: v, redirect };
    }
    async function manualFinish(connector, started, callbackUrl) {
      const code = parseCallback(callbackUrl, started.state);
      return tokenRequest(connector, { grant_type: 'authorization_code', code, code_verifier: started.verifier, redirect_uri: started.redirect });
    }
    function signedIn(connector) { const c = secrets.get(connector.id); return !!(c && c.token); }
    /** The refresh under way per source: requests at the same time (a map's tiles) share it, so a rotated refresh token is used once. */
    const refreshing = new Map();
    /** A valid access token: refreshed when it is about to expire. */
    async function ensureToken(connector) {
      const creds = secrets.get(connector.id);
      if (!creds || !creds.token) throw new http.ApiError(t('opencde.err.signin.first', { name: connector.name }), { kind: 'auth' });
      if (Number(creds.expiresAt) - Date.now() > 60000) return creds.token;
      if (!creds.refreshToken) throw new http.ApiError(t('opencde.err.expired'), { kind: 'auth' });
      if (!refreshing.has(connector.id)) {
        const job = tokenRequest(connector, { grant_type: 'refresh_token', refresh_token: creds.refreshToken })
          .then((stored) => stored.token, (err) => { secrets.set(connector.id, { clientSecret: creds.clientSecret || '' }); throw new http.ApiError(t('opencde.err.expired'), { kind: 'auth', cause: err }); })
          .finally(() => refreshing.delete(connector.id));
        refreshing.set(connector.id, job);
      }
      return refreshing.get(connector.id);
    }
    /** Whether two addresses are on the same server: scheme, host and port. @param {string} a @param {string} b */
    function sameServer(a, b) {
      try { const x = new URL(a); const y = new URL(b); return x.protocol === y.protocol && x.host === y.host && !!x.host; } catch (_e) { return false; }
    }
    /**
     * The bearer token for a request of a source (api/auth, `oauth2_pkce`). A source that signs in through an OpenCDE source
     * (`auth.via`, the project's geodata on the CDE) gets that source's own token, only for an address on that source's server and
     * under the consent for it; the token is never put in an address.
     * @param {any} connector @param {string} url the request's address @param {{ask?: boolean}} [options]
     */
    async function tokenFor(connector, url, options = {}) {
      const via = connector && connector.auth && connector.auth.via;
      if (!via) return ensureToken(connector);
      const cde = await connectors.get(via);
      if (!cde || !isOpenCde(cde)) throw new http.ApiError(t('cdegeo.err.nocde', { name: connector.name }), { kind: 'auth' });
      if (!sameServer(url, cde.baseUrl)) throw new http.ApiError(t('cdegeo.err.host', { host: hostOf(url), cde: hostOf(cde.baseUrl) }), { kind: 'auth', url });
      await consent.require('opencde', { host: hostOf(cde.baseUrl), ask: options.ask });
      return ensureToken(cde);
    }
    /** Revoke the refresh token (RFC 7009) and forget the tokens. */
    async function logout(connector) {
      const creds = secrets.get(connector.id);
      const auth = connector.auth || {};
      if (creds && creds.refreshToken && auth.revocationUrl) {
        const params = new URLSearchParams({ token: creds.refreshToken, token_type_hint: 'refresh_token' });
        const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        if (creds.clientSecret) headers.Authorization = 'Basic ' + btoa(`${auth.clientId}:${creds.clientSecret}`); else params.set('client_id', auth.clientId);
        try { await send(connector, { url: auth.revocationUrl, method: 'POST', headers, body: params.toString(), retries: 0, rateKey: connector.id }, { kind: 'token' }); } catch (_e) { /* best effort */ }
      }
      secrets.set(connector.id, creds && creds.clientSecret ? { clientSecret: creds.clientSecret } : {});
    }

    // ---------------------------------------------------------------------------- what the server offers beyond the specifications
    /** @type {Map<string, {at: number, caps: any}>} */
    const capsCache = new Map();
    const CAPS_TTL = 5 * 60 * 1000;
    const EMPTY_CAPS = { present: false, server: null, apis: {}, scopes: [], extensions: {}, limits: {}, links: {} };
    /**
     * Dataregium describes its extensions in GET /.well-known/dataregium (no sign-in, outside the specifications): the server's version, the
     * enabled extensions (dynamic_client_registration, request_log, admin_api, ifcgraph, graph_query), limits and links, and its tier
     * (`tier`, noted in platform/tier; none announced caps nothing). A server from
     * before the name change (Kontroll, up to 3.0.0) only answers on /.well-known/kontroll, which is asked when the first address gives
     * no document. A server without the document has no extensions; unknown keys count as absent. Cached a few minutes per server
     * address; every source on the address is noted with the server's tier, also from the cache.
     * @param {any} connector @param {{force?: boolean}} [options]
     * @returns {Promise<{present: boolean, server: any, tier?: string|null, apis: any, scopes: string[], extensions: Record<string, any>, limits: any, links: any}>}
     */
    async function capabilities(connector, options = {}) {
      const key = trimUrl(connector.baseUrl);
      const hit = capsCache.get(key);
      if (hit && !options.force && Date.now() - hit.at < CAPS_TTL) {
        if (hit.answered) tier.noteServer(connector, hit.caps.tier);
        return hit.caps;
      }
      // The first request to a server asks for the purpose OpenCDE, as discovering and signing in do (a source the deployment
      // added was never discovered); a refusal is not kept as "no capabilities".
      await consent.require('opencde', { host: hostOf(connector.baseUrl) });
      let caps = EMPTY_CAPS; let answered = false;
      try {
        const ask = (path) => send(connector, { url: trimUrl(connector.baseUrl) + path, method: 'GET', headers: { Accept: 'application/json' }, retries: 0, rateKey: connector.id });
        let res = await ask('/.well-known/dataregium');
        const missing = res.status === 404;
        if (!res.ok) res = await ask('/.well-known/kontroll');
        if (res.ok) {
          const data = JSON.parse(res.text || '{}') || {};
          caps = { present: true, server: data.server || null, tier: typeof data.tier === 'string' ? data.tier : null, apis: data.apis || {}, bcfVersions: Array.isArray(data.bcf_versions) ? data.bcf_versions : null, scopes: Array.isArray(data.scopes) ? data.scopes : [], extensions: data.extensions && typeof data.extensions === 'object' ? data.extensions : {}, limits: data.limits || {}, links: data.links || {} };
        }
        // Only a definite answer counts: the document, or none at either address (a server without it caps nothing). An error of
        // the moment (429, 5xx, 401, 403) says nothing about the server's tier.
        answered = res.ok || (missing && res.status === 404);
      } catch (err) { D.log('opencde', 'capabilities', err); }
      // The server's tier (Dataregium announces `tier`: documents, bim-gis or experimental) caps the features that need it; a server
      // that did not answer, or answered with an error, leaves what it announced before.
      if (answered) tier.noteServer(connector, caps.tier);
      capsCache.set(key, { at: Date.now(), caps, answered });
      return caps;
    }
    /**
     * The Dataregium server a deployment names (dataspatium.config.js, platform/tier.deployment): added as a source once, without
     * contacting it; the user opens it and signs in, after the consent, like any other. Nothing happens when a source with that
     * address exists already or the same server was added before. A source's id comes from its host alone, so a source on the same
     * host under another address (scheme, port or path) is the user's own and is never replaced: the server is then not added.
     * api/connectors remembers the server (deployedNoted, noteDeployed), so that the start asks it without the families.
     * @param {{baseUrl: string, name?: string}|null} server
     * @returns {Promise<any>} the new connector, or null
     */
    async function addDeployed(server) {
      if (!server || !server.baseUrl) return null;
      if (await connectors.deployedNoted(server)) return null;
      const address = trimUrl(server.baseUrl).toLowerCase();
      const all = await connectors.list();
      const known = all.some((c) => isOpenCde(c) && trimUrl(c.baseUrl).toLowerCase() === address);
      const id = databases.build(FAMILY, { baseUrl: server.baseUrl }).id;
      const taken = !known && all.some((c) => c.id === id);
      if (taken) console.warn('[dataspatium.config.js] a source on the same host exists already, so the server was not added:', server.baseUrl);
      const made = known || taken ? null : (await databases.createConnector('opencde', { baseUrl: server.baseUrl, name: server.name || '' }, { discover: false })).connector;
      await connectors.noteDeployed(server);
      return made;
    }
    /** Whether an extension is enabled in a capabilities answer. @param {any} caps @param {string} name */
    const hasExtension = (caps, name) => !!(caps && caps.extensions && caps.extensions[name] && caps.extensions[name].enabled);
    /**
     * The database that holds the server's IFC graph, as a capabilities answer announces it (`extensions.ifcgraph.graph_store`):
     * 'neo4j' or 'memgraph', later 'grafeo' or 'postgresql'; in lower case, '' when nothing is announced.
     * @param {any} caps @returns {string}
     */
    const graphStoreOf = (caps) => { const g = caps && caps.extensions && caps.extensions.ifcgraph; return g && typeof g.graph_store === 'string' ? g.graph_store.trim().toLowerCase() : ''; };
    /** The database of the server's IFC graph (see graphStoreOf), '' when the server announces none. @param {any} connector @returns {Promise<string>} */
    async function graphStore(connector) { return graphStoreOf(await capabilities(connector)); }
    /** The server's error in the user's words: a known `code` is translated, otherwise the server's message is shown. */
    /** RFC 6749's error at the token endpoint, in the user's words when the error is one of the six the standard names. */
    function describeOAuthError(text) {
      let data = null;
      try { data = JSON.parse(text); } catch (_e) { /* not JSON */ }
      const error = data && typeof data.error === 'string' ? data.error : '';
      const description = (data && data.error_description) || String(text || '').replace(/\s+/g, ' ').slice(0, 200);
      if (error) {
        const key = 'opencde.err.oauth.' + error;
        if (hasText(key)) return { code: error, message: description, text: t(key) };
      }
      return { code: error, message: description, text: description };
    }
    function describeError(data) {
      const code = data && typeof data.code === 'string' ? data.code : '';
      const message = (data && data.message) || '';
      // Someone else holds the container's lock (Dataregium's ADR 0035): who, and until when.
      if (code === 'locked' && hasText('opencde.err.locked')) return { code, message, text: lockedText(data) };
      if (code) {
        const key = 'opencde.err.code.' + code;
        if (hasText(key)) return { code, message, text: t(key, { detail: message }) };
      }
      return { code, message, text: message };
    }

    // ---------------------------------------------------------------------------- API calls
    /**
     * Every request to a server goes through here, so the CDE log sees it. A saved connector sends X-Request-Id unless it has been
     * turned off; a server whose CORS refuses the header makes the request fail before it leaves, so one retry goes without the
     * header and the connector remembers (`requestId: false`).
     * @param {any} connector the connector, or null before one exists @param {any} req @param {{kind?: string}} [extra]
     */
    async function send(connector, req, extra) {
      const done = cdeLog.begin(connector, req, extra);
      try { const res = await http.request(req); done(res); return res; } catch (err) {
        done(null, err);
        if (connector && connector.id && req.headers && req.headers['X-Request-Id'] && err && err.kind === 'network') {
          delete req.headers['X-Request-Id'];
          connector.requestId = false;
          try { await connectors.save(connector); } catch (_e) { /* the copy in memory is enough for this session */ }
          const again = cdeLog.begin(connector, req, extra);
          try { const res = await http.request(req); again(res); return res; } catch (err2) { again(null, err2); throw err2; }
        }
        throw err;
      }
    }
    /** GET or POST JSON with the bearer token; absolute addresses (links the server hands out) are used as they are. */
    async function api(connector, path, options = {}) {
      const token = await ensureToken(connector);
      const url = /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : trimUrl(connector.baseUrl) + path;
      const headers = Object.assign({ Authorization: 'Bearer ' + token, Accept: 'application/json' }, options.headers || {});
      const req = { url, method: options.method || 'GET', headers, signal: options.signal, retries: 1, rateKey: connector.id, responseType: options.responseType, notModifiedOk: !!options.notModifiedOk };
      if (options.json !== undefined) { headers['Content-Type'] = 'application/json'; req.body = JSON.stringify(options.json); }
      else if (options.body !== undefined) req.body = options.body;
      // A body that carries a secret (a forge's token on its way to the server) is never kept in the CDE log, as a token request's.
      const res = await send(connector, req, { kind: options.secret ? 'token' : options.responseType === 'arraybuffer' ? 'binary' : 'json' });
      if (!res.ok) throw failure(connector, res, url);
      if (options.responseType === 'arraybuffer') return res.buffer;
      const text = (res.text || '').trim();
      const data = text ? JSON.parse(text) : null;
      // The answer with its ETag, for a PUT with If-Match after it (Dataregium's control-plan properties).
      if (options.withEtag) return { data, etag: res.headers && res.headers.get ? res.headers.get('ETag') : null };
      // One page of a list as it came, with the server's count and whether it names a next page, for a view that pages itself.
      if (options.page) {
        const header = (name) => (res.headers && res.headers.get ? res.headers.get(name) : null);
        const total = Number(header('X-Total-Count'));
        return { data, total: Number.isInteger(total) && total >= 0 && header('X-Total-Count') !== null ? total : null, more: !!http.linkHeader(header('Link'), 'next') };
      }
      return req.method === 'GET' && Array.isArray(data) ? rest(connector, req, res, data) : data;
    }
    /** The error of an answer that is not OK, with the server's code, report and conflicts when it gives them. */
    function failure(connector, res, url) {
      let data = null;
      try { data = JSON.parse(res.text); } catch (_e) { /* not JSON */ }
      return bodyError(connector, data, res.status, url);
    }
    /**
     * The error a body describes (`code`, `message`, `report`, `conflicts`), as the status says it or as the body came at 200. A 412 of
     * Dataregium's ifcmerge also names the branch the upload that did not merge was kept on (`conflict_commit`, its phase 5.5) and until
     * when (`conflict_expires_at`).
     */
    function bodyError(connector, data, status, url) {
      const { code, message, text } = describeError(data);
      const branch = data && typeof data.conflict_commit === 'string' && /^[0-9a-f]{7,64}$/i.test(data.conflict_commit) ? data.conflict_commit.toLowerCase() : undefined;
      return new http.ApiError(`${connector.name}: ${http.describeStatus(status)}${text ? ' ' + text : ''}`, { kind: 'http', status, url, detail: message, code, report: data && typeof data.report === 'string' ? data.report : undefined, conflicts: data && Array.isArray(data.conflicts) ? data.conflicts.map(String) : undefined, conflictDetails: data && Array.isArray(data.conflict_details) ? data.conflict_details : undefined, merge: data && data.merge && typeof data.merge === 'object' ? { baseVersionIndex: Number(data.merge.base_version_index) || null, latestVersionIndex: Number(data.merge.latest_version_index) || null } : undefined,
        heldBy: data && data.code === 'locked' && typeof data.held_by === 'string' ? data.held_by : undefined, until: data && data.code === 'locked' && typeof data.until === 'string' ? data.until : undefined,
        conflictCommit: branch, field: data && typeof data.field === 'string' ? data.field : undefined, conflictExpiresAt: branch && typeof data.conflict_expires_at === 'string' ? data.conflict_expires_at : undefined });
    }
    /** The status of Dataregium's error codes (its opencde/errors.py), for a refusal that comes as 200 after the keep-alive. */
    const CODE_STATUS = { locked: 423, validation_error: 400, invalid_token: 401, unauthenticated: 401, forbidden: 403, insufficient_scope: 403, not_found: 404, conflict: 409, version_conflict: 412, payload_too_large: 413, upload_too_large: 413, ifc_validation_failed: 422, rate_limited: 429, internal_error: 500, unavailable: 503 };
    const MAX_LINK_PAGES = 200;
    /**
     * The rest of a list the server has capped (Dataregium at 1000 items): its answer says where the next part is with
     * Link rel="next" until the last. Only addresses on the same server are followed, so the token never goes elsewhere.
     */
    async function rest(connector, req, res, first) {
      const origin = new URL(req.url).origin;
      const seen = new Set([req.url]);
      let all = first; let last = res;
      for (let n = 0; n < MAX_LINK_PAGES; n++) {
        const link = http.linkHeader(last.headers && last.headers.get ? last.headers.get('Link') : null, 'next');
        if (!link) break;
        const next = new URL(link, req.url);
        if (next.origin !== origin || seen.has(next.href)) break;
        seen.add(next.href);
        last = await send(connector, Object.assign({}, req, { url: next.href }), { kind: 'json' });
        if (!last.ok) throw failure(connector, last, next.href);
        const page = JSON.parse((last.text || '').trim() || '[]');
        if (!Array.isArray(page)) break;
        all = all.concat(page);
      }
      return all;
    }
    const bcf = (connector, path, options) => api(connector, bcfBase(connector) + path, options);
    /** A file or picture from the server, with its type. @returns {Promise<{buffer: ArrayBuffer, contentType: string}>} */
    async function binary(connector, path, accept) {
      const token = await ensureToken(connector);
      const url = /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : trimUrl(connector.baseUrl) + path;
      const res = await send(connector, { url, method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: accept || '*/*' }, retries: 1, rateKey: connector.id, responseType: 'arraybuffer' }, { kind: 'binary' });
      if (!res.ok) throw new http.ApiError(`${connector.name}: ${http.describeStatus(res.status)}`, { kind: 'http', status: res.status, url });
      return { buffer: res.buffer, contentType: (res.contentType || '').split(';')[0].trim() };
    }
    const encode = encodeURIComponent;
    function odata(params) { const q = new URLSearchParams(); for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); const s = q.toString(); return s ? '?' + s : ''; }

    /** 3.0 leaves the signed-in user to the Foundation API; 2.1 has a service of its own. */
    // A server of the geodata module alone has no service that names the user.
    const currentUser = (connector) => (connector.family && connector.family.geoOnly ? Promise.resolve({ id: '', name: '' }) : bcfVersion(connector) === '2.1' ? bcf(connector, '/current-user') : api(connector, '/foundation/1.0/current-user'));
    const projects = (connector) => bcf(connector, '/projects');
    /** The project's allowed values. 2.1 calls the list of users `user_id_type`, and the rest of the app reads `users`. */
    async function extensions(connector, projectId) {
      const ext = await bcf(connector, `/projects/${encode(projectId)}/extensions`);
      return ext && ext.user_id_type && !ext.users ? Object.assign({}, ext, { users: ext.user_id_type }) : ext;
    }
    const topics = (connector, projectId, params) => bcf(connector, `/projects/${encode(projectId)}/topics${odata(params)}`);
    /** Every topic of a project, page by page. Paging is optional in 2.1, so a page that starts over ends the reading. */
    async function allTopics(connector, projectId, options = {}) {
      const all = [];
      for (let skip = 0; ; skip += 500) {
        const page = await topics(connector, projectId, Object.assign({ $top: 500, $skip: skip }, options.filter ? { $filter: options.filter } : {}));
        if (page.length && all.length && page[0].guid === all[0].guid) break;
        all.push(...page);
        if (page.length < 500 || all.length >= 20000) break;
      }
      return all;
    }
    const comments = (connector, projectId, topicGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/comments`);
    const viewpoints = (connector, projectId, topicGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/viewpoints`);
    const selection = (connector, projectId, topicGuid, vpGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/viewpoints/${encode(vpGuid)}/selection`);
    const coloring = (connector, projectId, topicGuid, vpGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/viewpoints/${encode(vpGuid)}/coloring`);
    const topicEvents = (connector, projectId, params) => bcf(connector, `/projects/${encode(projectId)}/topics/events${odata(params)}`);
    const bcfDocuments = (connector, projectId) => bcf(connector, `/projects/${encode(projectId)}/documents`);
    const filesInformation = (connector, projectId) => bcf(connector, `/projects/${encode(projectId)}/files_information`);

    // ---------------------------------------------------------------------------- tables
    const cell = (v) => (v === undefined ? null : v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
    function table(columns, items, pick) { return { columns, rows: items.map((it) => columns.map((c) => cell(pick(it)[c]))) }; }
    const TOPIC_COLUMNS = ['server_assigned_id', 'guid', 'title', 'topic_type', 'topic_status', 'priority', 'stage', 'labels', 'assigned_to', 'creation_author', 'creation_date', 'modified_author', 'modified_date', 'due_date', 'description'];
    function topicsTable(list) { return table(TOPIC_COLUMNS, list, (tp) => Object.assign({}, tp, { labels: Array.isArray(tp.labels) ? tp.labels.join(', ') : tp.labels })); }
    const COMMENT_COLUMNS = ['topic_guid', 'topic', 'guid', 'date', 'author', 'comment', 'viewpoint_guid', 'modified_date', 'modified_author', 'reply_to_comment_guid'];
    function commentsTable(list) { return table(COMMENT_COLUMNS, list, (c) => c); }
    const COMPONENT_COLUMNS = ['topic', 'topic_guid', 'viewpoint_guid', 'role', 'ifc_guid', 'color', 'originating_system', 'authoring_tool_id', 'snapshot'];
    function componentsTable(list) { return table(COMPONENT_COLUMNS, list, (c) => c); }
    const EVENT_COLUMNS = ['topic_guid', 'date', 'author', 'type', 'value'];
    function eventsTable(list) { return table(EVENT_COLUMNS, list, (e) => e); }
    const FILE_COLUMNS = ['filename', 'ifc_project', 'date', 'reference', 'source'];

    /** Every topic of a project (all pages of 500) as a table. */
    async function fetchTopics(connector, projectId, options = {}) {
      return topicsTable(await allTopics(connector, projectId, options));
    }
    /** All comments of all topics (or of the given topics) as one table. */
    async function fetchComments(connector, projectId, topicList) {
      const list = topicList || (await allTopics(connector, projectId));
      const out = [];
      for (const tp of list) for (const c of await comments(connector, projectId, tp.guid)) out.push(Object.assign({ topic: tp.title }, c));
      return commentsTable(out);
    }
    /** The components of every viewpoint (selection and coloring) as one table: one row per component. */
    async function fetchComponents(connector, projectId, topicList) {
      const list = topicList || (await allTopics(connector, projectId));
      const out = [];
      for (const tp of list) {
        for (const vp of await viewpoints(connector, projectId, tp.guid)) {
          const base = { topic: tp.title, topic_guid: tp.guid, viewpoint_guid: vp.guid, snapshot: vp.snapshot ? vp.snapshot.snapshot_type : null };
          const [sel, col] = await Promise.all([selection(connector, projectId, tp.guid, vp.guid), coloring(connector, projectId, tp.guid, vp.guid)]);
          for (const c of (sel && sel.selection) || []) out.push(Object.assign({}, base, c, { role: 'selection', color: null }));
          for (const group of (col && col.coloring) || []) for (const c of group.components || []) out.push(Object.assign({}, base, c, { role: 'coloring', color: group.color }));
        }
      }
      return componentsTable(out);
    }
    /** Topic events of the project, one row per action. */
    async function fetchEvents(connector, projectId) {
      const events = await topicEvents(connector, projectId, { $top: 5000 });
      const out = [];
      for (const ev of events) for (const a of ev.actions || []) out.push({ topic_guid: ev.topic_guid, date: ev.date, author: ev.author, type: a.type, value: a.value === undefined ? null : a.value });
      return eventsTable(out);
    }
    /**
     * The project's files as the server lists them (BCF 3.3.1): BCF documents and Documents API files, with the address to fetch
     * each from. A Documents API address names the document and the version, which the version check needs later.
     * @returns {Promise<Array<{filename: string, ifcProject: string|null, date: string|null, reference: string, source: string, documentId: string|null, versionIndex: number|null, model: boolean}>>}
     */
    async function filesList(connector, projectId) {
      if (bcfVersion(connector) === '2.1') {
        // 2.1 has no files information. Its documents are the files it can name, and a server may have none.
        const documents = await bcfDocuments(connector, projectId).catch((err) => { if (err && err.status === 404) return []; throw err; });
        return documents.map((d) => { const name = String(d.filename || d.file_name || 'document'); return { filename: name, ifcProject: null, date: null, reference: `${bcfBase(connector)}/projects/${encode(projectId)}/documents/${encode(d.guid)}`, source: 'BCF', documentId: null, versionIndex: null, model: /\.(ifc|ifczip)$/i.test(name) }; });
      }
      const info = await filesInformation(connector, projectId);
      return info.map((entry) => {
        const f = entry.file || {};
        const shown = (name) => { const d = (entry.display_information || []).find((x) => x.field_display_name === name); return d ? String(d.field_value || '') : ''; };
        // Dataregium names the document and the version in display fields; other servers may only give the address.
        const m = /\/documents\/([^/]+)\/versions\/(\d+)\/download/.exec(String(f.reference || ''));
        const fromApi = /documents api/i.test(shown('Source')) || !!m;
        const documentId = fromApi ? (shown('Document id') || (m ? decodeURIComponent(m[1]) : null) || null) : null;
        const versionIndex = fromApi ? (Number(shown('Version index')) || (m ? Number(m[2]) : null) || null) : null;
        return { filename: String(f.filename || shown('File name') || 'document'), ifcProject: f.ifc_project || null, date: f.date || null, reference: String(f.reference || ''), source: shown('Source'), documentId, versionIndex, model: /\.(ifc|ifczip)$/i.test(String(f.filename || '')) };
      });
    }
    /** What the signed-in user may do in a project, from the extensions (BCF 3.1.4). */
    async function rights(connector, projectId) {
      const ext = await extensions(connector, projectId);
      return { project: ext.project_actions || [], topic: ext.topic_actions || [], comment: ext.comment_actions || [] };
    }
    /** One of the project's files as a File named as on the server. */
    async function downloadFile(connector, entry) {
      if (!entry.reference) throw new Error(t('opencde.err.noreference'));
      const got = await binary(connector, entry.reference, '*/*');
      return new File([got.buffer], entry.filename, { type: got.contentType || 'application/octet-stream' });
    }
    /**
     * A file from the project as a dataset of its own kind, which remembers where it came from (`source.cde`), so that Hantera
     * can tell whether a newer version exists and fetch it beside this one.
     * @param {any} connector @param {any} project {project_id, name} @param {any} entry from filesList
     * @param {{name?: string}} [options] @returns {Promise<any>} the dataset
     */
    async function importFile(connector, project, entry, options = {}) {
      const file = await downloadFile(connector, entry);
      const importer = D.require('io/import');
      const datasets = D.require('data/datasets');
      const meta = await importer.run(file, {}, null, options.name || entry.filename.replace(/\.[^.]+$/, ''));
      const cde = { connectorId: connector.id, connectorName: connector.name, host: hostOf(connector.baseUrl), projectId: project.project_id, projectName: project.name || '', kind: entry.documentId ? 'document' : 'bcf-document', reference: entry.reference, documentId: entry.documentId, versionIndex: entry.versionIndex, ifcProject: entry.ifcProject, fetchedAt: new Date().toISOString() };
      const source = Object.assign({}, meta.source || { kind: 'file', fileName: entry.filename }, { cde });
      await datasets.updateMeta(meta.id, { source });
      if (meta.kind === 'model' && entry.documentId && entry.versionIndex) await seedStepIds(connector, meta.id, entry.documentId, entry.versionIndex);
      return datasets.get(meta.id);
    }
    /**
     * The highest STEP id the server knows a model document has had (Dataregium's version metadata `ifc_max_step_id`, an integer)
     * into the model dataset's facts (data/model.raiseMaxId), so that the wheel gives no new instance an id an earlier version had
     * (decision F70 d). A server without the entry, or an answer that fails, leaves the facts as the file gives them.
     * @param {any} connector @param {string} datasetId @param {string} documentId @param {number} versionIndex
     * @returns {Promise<boolean>} whether the facts were raised
     */
    async function seedStepIds(connector, datasetId, documentId, versionIndex) {
      try {
        const entry = (await versionMetadata(connector, documentId, versionIndex)).find((x) => x && x.name === 'ifc_max_step_id');
        const value = entry ? (Array.isArray(entry.value) ? entry.value[0] : entry.value) : null;
        if (value === null || value === undefined || !/^\s*\d+\s*$/.test(String(value))) return false;
        return await D.require('data/model').raiseMaxId(datasetId, Number(value));
      } catch (err) { D.log('opencde', 'version metadata for the STEP ids not read', err); return false; }
    }
    /**
     * The latest versions the server has of some documents (Documents API `POST document-versions`).
     * @param {any} connector @param {string[]} documentIds @returns {Promise<any[]>} DocumentVersion objects
     */
    async function documentVersions(connector, documentIds) {
      const out = await api(connector, '/documents/1.0/document-versions', { method: 'POST', json: { document_ids: documentIds } });
      return (out && out.versions) || [];
    }
    /**
     * Whether the server has a newer version of the document a dataset came from; null when the dataset has no version.
     * @param {any} connector @param {any} ds @returns {Promise<{newer: boolean, version: any|null, have: number|null}>}
     */
    async function newerVersion(connector, ds) {
      const cde = ds.source && ds.source.cde;
      if (!cde || !cde.documentId) return { newer: false, version: null, have: null };
      const versions = await documentVersions(connector, [cde.documentId]);
      const latest = versions.find((v) => v.document_id === cde.documentId) || versions[0] || null;
      return { newer: !!(latest && Number(latest.version_index) > Number(cde.versionIndex || 0)), version: latest, have: cde.versionIndex };
    }
    const versionPath = (documentId, versionIndex) => `/documents/1.0/documents/${encode(documentId)}/versions/${encode(String(versionIndex))}`;
    /**
     * The server's own page of a document version (Dataregium's details page: the version, its validation, its differences and its
     * download), for *Öppna på servern*; null for an address that is not http(s) or a source without the document. Only a link: the
     * browser opens it in a tab of its own, with the person's own session on the server.
     * @param {any} connector @param {string} documentId @param {number|string} versionIndex @returns {string|null}
     */
    function serverPage(connector, documentId, versionIndex) {
      const base = String((connector && connector.baseUrl) || '').replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(base) || !documentId || !versionIndex) return null;
      return base + versionPath(documentId, versionIndex) + '/details';
    }
    /**
     * A document version's metadata (Documents API): the entries given at upload and, on Dataregium from 3.0.0, the server's
     * check of an IFC file (`ifc_validation_*`).
     * @param {any} connector @param {string} documentId @param {number} versionIndex @returns {Promise<any[]>} DocumentMetadataEntry objects
     */
    async function versionMetadata(connector, documentId, versionIndex) {
      const out = await api(connector, versionPath(documentId, versionIndex) + '/metadata');
      return (out && Array.isArray(out.metadata)) ? out.metadata : [];
    }
    /**
     * The server's report of its check of an IFC version, an extension of Dataregium's; null when the version was never checked.
     * The address is built here and never taken from the metadata, so the token goes to the source's own server only.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @returns {Promise<any|null>}
     */
    async function validationReport(connector, documentId, versionIndex) {
      try { return await api(connector, versionPath(documentId, versionIndex) + '/ifc-validation'); }
      catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /**
     * A capability's address on the server, its placeholders filled in. Only a path is taken from the capabilities, never a whole
     * address, so the token stays with the source's own server.
     */
    function capPath(caps, name, field, fallback, values) {
      const raw = caps && caps.extensions && caps.extensions[name] ? caps.extensions[name][field] : null;
      let path = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback;
      for (const [k, v] of Object.entries(values)) path = path.split('{' + k + '}').join(encode(String(v)));
      return path;
    }
    const PUBLICATION = '/documents/1.0/documents/{document_id}/versions/{version_index}/publication';
    /**
     * How a version is published (Dataregium's publication): {published_at, published_by, file_name, size_in_bytes, sha256}, or null
     * when it is not published or the server has no publication. Every member may ask.
     * @param {any} connector @param {string} documentId @param {number} versionIndex
     */
    async function publication(connector, documentId, versionIndex) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'publication')) return null;
      try { return await api(connector, capPath(caps, 'publication', 'url', PUBLICATION, { document_id: documentId, version_index: versionIndex })); }
      catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /** Whether the server can publish versions at all. @param {any} connector */
    async function canPublish(connector) { return hasExtension(await capabilities(connector), 'publication'); }
    /**
     * Publish a version, as a manager of the project: once, and not while the version is checked or after its check found
     * errors (409). @param {any} connector @param {string} documentId @param {number} versionIndex
     */
    /**
     * Publish a version. `decision` (Dataregium's control plans, KPL-6): the committee's case number and the day of its decision, which
     * the publication and the version's metadata then carry; left out when empty.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @param {{decision_case?: string, decision_date?: string}} [decision]
     */
    async function publish(connector, documentId, versionIndex, decision) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'publication')) throw new Error(t('cde.publication.unsupported'));
      const body = {};
      if (decision && String(decision.decision_case || '').trim()) body.decision_case = String(decision.decision_case).trim().slice(0, 200);
      if (decision && /^\d{4}-\d{2}-\d{2}$/.test(String(decision.decision_date || ''))) body.decision_date = decision.decision_date;
      return api(connector, capPath(caps, 'publication', 'url', PUBLICATION, { document_id: documentId, version_index: versionIndex }), Object.keys(body).length ? { method: 'POST', json: body } : { method: 'POST' });
    }
    const REVERT = '/documents/1.0/documents/{document_id}/revert';
    /** Whether the server can go back to an older version of a document (Dataregium's `extensions.revert`, its ADR 0037). @param {any} caps */
    const canRevert = (caps) => hasExtension(caps, 'revert');
    /**
     * Go back to an older version of a document on the server (Dataregium's revert, its F248 b and ADR 0037; F199 b): the server makes
     * a new version with the content of `versionIndex`, on top of `baseVersionIndex`, the version this copy came from, as an upload
     * does. Nothing is lost: the versions after the older one stay in the history. 412 version_conflict when someone added a version
     * after the base, 422 when the version cannot be gone back to (`field` version_index), 403 without the right, 404 for a version
     * that is not the document's. The person's own action only: nothing calls it unasked.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @param {number} baseVersionIndex @param {string} [message]
     * @returns {Promise<{versionIndex: number|null, versionNumber: string, revertedFrom: number|null, baseVersionIndex: number|null}>}
     */
    async function revert(connector, documentId, versionIndex, baseVersionIndex, message) {
      const caps = await capabilities(connector);
      if (!canRevert(caps)) throw new Error(t('cde.revert.unsupported'));
      const v = Number(versionIndex); const b = Number(baseVersionIndex);
      if (!Number.isInteger(v) || v < 1 || !Number.isInteger(b) || b < 1) throw new Error(t('cde.revert.invalid'));
      const body = { version_index: v, base_version_index: b };
      const text = versionMessage(message, await messageMax(connector));
      if (text) body.message = text;
      const out = await api(connector, capPath(caps, 'revert', 'url', REVERT, { document_id: documentId }), { method: 'POST', json: body });
      return { versionIndex: intOrNull(out && out.version_index), versionNumber: String((out && (out.version_number || out.version_index)) || ''),
        revertedFrom: intOrNull(out && out.reverted_from_version_index), baseVersionIndex: intOrNull(out && out.base_version_index) };
    }
    /** The published archive (.ifczip, or .zip for another file) as a File. */
    async function publicationFile(connector, documentId, versionIndex, fileName) {
      const caps = await capabilities(connector);
      const got = await binary(connector, capPath(caps, 'publication', 'url', PUBLICATION, { document_id: documentId, version_index: versionIndex }) + '/download', '*/*');
      return new File([got.buffer], fileName || 'publicering.zip', { type: got.contentType || 'application/zip' });
    }
    /**
     * Ask the server to propose removing what no GlobalId reaches in a version (Dataregium's ifc-unreachable): a topic whose change
     * set deletes those instances, tried and approved like any other. Null when the server has no such proposal; 409 when nothing
     * is out of reach, 404 when the version has no converted model.
     * @returns {Promise<{topic_guid: string, title: string, changes: number, proposal_url: string}|null>}
     */
    async function proposeUnreachable(connector, projectId, documentId, versionIndex) {
      const caps = await capabilities(connector);
      const changes = caps && caps.extensions && caps.extensions.ifc_changes;
      if (!changes || !changes.enabled || !changes.unreachable_url) return null;
      const path = capPath(caps, 'ifc_changes', 'unreachable_url', '/documents/1.0/projects/{project_id}/ifc-unreachable', { project_id: projectId, id: projectId });
      return api(connector, path, { method: 'POST', json: { document_id: documentId, version_index: Number(versionIndex) } });
    }
    /**
     * An address the server hands out for a job or a report, used only when it is on the server itself (else the path the app
     * builds), so that the token never goes elsewhere. Behind a proxy the server may name another host than the connector's; then
     * the app's own path is the one that holds. @param {any} connector @param {string} url @param {string} path
     */
    function ownUrl(connector, url, path) {
      const base = trimUrl(connector.baseUrl);
      try { const u = new URL(String(url || ''), base + '/'); if (url && u.origin === new URL(base).origin) return u.href; } catch (_e) { /* not an address */ }
      return base + path;
    }
    /**
     * Ask again until a job is over: `done`, `failed`, `conflict` or `expired` end it, `queued`, `waiting` and `running` go on. The wait
     * grows from one second (`pollMs`) to five, and ends with an error after `timeoutMs` (ten minutes).
     * @param {() => Promise<any>} once @param {{timeoutMs?: number, pollMs?: number, onState?: (job: any) => void, signal?: AbortSignal}} [options]
     */
    async function untilOver(once, options = {}) {
      const end = Date.now() + (options.timeoutMs || 600000);
      const step = Number(options.pollMs) > 0 ? Number(options.pollMs) : 1000;
      for (let wait = step; ; wait = Math.min(5 * step, wait + step)) {
        const job = await once();
        if (options.onState) options.onState(job);
        if (!job || !['queued', 'waiting', 'running', 'pending'].includes(String(job.state))) return job;
        if (Date.now() > end) throw new Error(t('opencde.job.timeout'));
        if (options.signal && options.signal.aborted) throw new http.ApiError('Avbrutet.', { kind: 'aborted' });
        await http.sleep(wait, options.signal);
      }
    }
    const CLASH = '/documents/1.0/projects/{project_id}/ifc-clash';
    const GEOMETRY = '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-geometry';
    const QUERIES = '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-queries';
    /** Whether the server gives a version's geometry as binary glTF (Dataregium's ifc_geometry). @param {any} connector */
    async function canGeometry(connector) { return hasExtension(await capabilities(connector), 'ifc_geometry'); }
    /**
     * A version's geometry as binary glTF (Dataregium's ifc_geometry, step 4): `lod` full or box, `classes` IFC classes comma-separated,
     * `storey` a GlobalId. The server answers 404 when it has no geometry for the version and 409 while it converts.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @param {{lod?: string, classes?: string, storey?: string}} [options]
     * @returns {Promise<ArrayBuffer>}
     */
    async function ifcGeometry(connector, documentId, versionIndex, options = {}) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_geometry')) throw new Error(t('large.err.unsupported'));
      const q = new URLSearchParams();
      q.set('lod', options.lod === 'box' ? 'box' : 'full');
      if (options.classes) q.set('classes', String(options.classes));
      if (options.storey) q.set('storey', String(options.storey));
      const path = capPath(caps, 'ifc_geometry', 'url', GEOMETRY, { document_id: documentId, version_index: versionIndex });
      return api(connector, path + '?' + q.toString(), { responseType: 'arraybuffer', headers: { Accept: 'model/gltf-binary' } });
    }
    /**
     * A named query of a version's model (Dataregium's ifc_queries): {name, columns, rows, truncated}.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @param {string} name @param {Record<string, any>} [params]
     */
    async function ifcQuery(connector, documentId, versionIndex, name, params = {}) {
      const caps = await capabilities(connector);
      const base = capPath(caps, 'ifc_queries', 'url', QUERIES, { document_id: documentId, version_index: versionIndex });
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
      const qs = q.toString();
      return api(connector, base + '/' + encode(String(name)) + (qs ? '?' + qs : ''));
    }
    /**
     * The names of the named queries the server offers on a version's model (Dataregium's ifc_queries list).
     * @param {any} connector @param {string} documentId @param {number} versionIndex @returns {Promise<string[]>}
     */
    async function ifcQueryNames(connector, documentId, versionIndex) {
      const caps = await capabilities(connector);
      const out = await api(connector, capPath(caps, 'ifc_queries', 'url', QUERIES, { document_id: documentId, version_index: versionIndex }));
      const list = out && Array.isArray(out.queries) ? out.queries : [];
      return list.map((q) => String(q && typeof q === 'object' ? q.name : q)).filter(Boolean);
    }
    /** Whether the server checks for clashes itself (Dataregium's ifc_clash). @param {any} connector */
    async function canClash(connector) { return hasExtension(await capabilities(connector), 'ifc_clash'); }
    /**
     * The server's clash check between two versions of the project: started, waited for, and its report with the clashes.
     * @param {any} connector @param {string} projectId
     * @param {{a: {document_id: string, version_index: number, types?: string[]}, b: any, mode: string, tolerance?: number, clearance?: number}} body
     * @param {{onState?: (job: any) => void, signal?: AbortSignal, timeoutMs?: number}} [options]
     */
    async function serverClash(connector, projectId, body, options = {}) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_clash')) throw new Error(t('clash.server.unsupported'));
      const path = capPath(caps, 'ifc_clash', 'url', CLASH, { project_id: projectId });
      const job = await api(connector, path, { method: 'POST', json: body });
      const url = ownUrl(connector, job && job.url, path + '/' + encode(String(job && job.id)));
      const report = await untilOver(() => api(connector, url), options);
      return Object.assign({ id: job.id }, report);
    }
    /** Topics of chosen clashes of a server report, a hundred at a time, each with its viewpoint. @returns {Promise<any[]>} */
    async function serverClashTopics(connector, projectId, clashId, indices) {
      const caps = await capabilities(connector);
      const path = capPath(caps, 'ifc_clash', 'url', CLASH, { project_id: projectId }) + '/' + encode(String(clashId)) + '/topics';
      const out = [];
      for (let i = 0; i < indices.length; i += 100) out.push(...((await api(connector, path, { method: 'POST', json: { clashes: indices.slice(i, i + 100) } })) || []));
      return out;
    }
    const MERGE = '/documents/1.0/projects/{project_id}/ifc-merge';
    /** Whether the server can bring a building of one model into another (Dataregium's ifc_merge). @param {any} connector */
    async function canMerge(connector) { return hasExtension(await capabilities(connector), 'ifc_merge'); }
    async function mergePaths(connector, projectId) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_merge')) throw new Error(t('merge.unsupported'));
      const values = { project_id: projectId };
      const url = capPath(caps, 'ifc_merge', 'url', MERGE, values);
      return { url, report: capPath(caps, 'ifc_merge', 'report_url', MERGE + '/report', values), prepare: capPath(caps, 'ifc_merge', 'prepare_url', MERGE + '/prepare', values) };
    }
    /**
     * What bringing B's building into A's model would do: `objects`, `instances`, `collisions` [{global_id, ifc_class, same,
     * choice}], `left_out`, `contexts` and `placements`. 422 when it cannot be done, such as for another schema or unit.
     * @param {any} connector @param {string} projectId @param {any} body {base, other, building, site?, choices?, default?}
     */
    async function mergeReport(connector, projectId, body) {
      return api(connector, (await mergePaths(connector, projectId)).report, { method: 'POST', json: body });
    }
    /**
     * The merge itself, as a manager of A's project: a job that ends `done` with the new `version_index` of A's document,
     * `conflict` with what still lacks a choice, or `failed`. 412 when A's version is not the latest.
     */
    async function merge(connector, projectId, body, options = {}) {
      const paths = await mergePaths(connector, projectId);
      const job = await api(connector, paths.url, { method: 'POST', json: body });
      return untilOver(() => api(connector, ownUrl(connector, job && job.url, paths.url + '/' + encode(String(job && job.merge_id)))), options);
    }
    /** A copy of B migrated to A's schema and unit, for a day: the job, whose `merge_id` goes into `other.prepared`. */
    async function prepareMerge(connector, projectId, body, options = {}) {
      const paths = await mergePaths(connector, projectId);
      // A copy made earlier is not named when preparing again: the server refuses `prepared` here (400).
      const other = Object.assign({}, body.other);
      delete other.prepared;
      const job = await api(connector, paths.prepare, { method: 'POST', json: { base: body.base, other } });
      return untilOver(() => api(connector, ownUrl(connector, job && job.url, paths.url + '/' + encode(String(job && job.merge_id)))), options);
    }
    // ---------------------------------------------------------------------------- writing
    const createTopic = (connector, projectId, body) => bcf(connector, `/projects/${encode(projectId)}/topics`, { method: 'POST', json: body });
    const updateTopic = (connector, projectId, topicGuid, body) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}`, { method: 'PUT', json: body });
    const deleteTopic = (connector, projectId, topicGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}`, { method: 'DELETE' });
    const createComment = (connector, projectId, topicGuid, body) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/comments`, { method: 'POST', json: body });
    const updateComment = (connector, projectId, topicGuid, commentGuid, body) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/comments/${encode(commentGuid)}`, { method: 'PUT', json: body });
    /** A viewpoint as the version wants it: a camera's aspect ratio came with 3.0, and a server of 2.1 may refuse what it does not know. */
    function viewpointFor(connector, body) {
      if (bcfVersion(connector) !== '2.1') return body;
      const out = Object.assign({}, body);
      for (const key of ['perspective_camera', 'orthogonal_camera']) if (out[key]) { out[key] = Object.assign({}, out[key]); delete out[key].aspect_ratio; }
      return out;
    }
    const createViewpoint = (connector, projectId, topicGuid, body) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/viewpoints`, { method: 'POST', json: viewpointFor(connector, body) });
    /** Deleting a viewpoint came with 3.0, so a connector of 2.1 says so instead of getting a 405 from the server. */
    async function deleteViewpoint(connector, projectId, topicGuid, vpGuid) {
      if (bcfVersion(connector) === '2.1') throw new Error(t('opencde.err.bcf21.deleteviewpoint'));
      return bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/viewpoints/${encode(vpGuid)}`, { method: 'DELETE' });
    }
    /**
     * A file as a BCF document of the project (3.8.2): the body is the file, its media type (octet-stream when the file has none) in
     * Content-Type, the name in Content-Disposition. @param {any} connector @param {string} projectId @param {File} file
     * @param {{signal?: AbortSignal}} [options] @returns {Promise<any>} the document {guid, filename}
     */
    /**
     * The address of a BCF document of the project (3.8.3), whole, as another file names it (the control plan's IfcDocumentReference,
     * KPL-20). @param {any} connector @param {string} projectId @param {string} guid @returns {string}
     */
    function bcfDocumentUrl(connector, projectId, guid) {
      const base = bcfBase(connector);
      return (/^[a-z][a-z0-9+.-]*:/i.test(base) ? trimUrl(base) : trimUrl(connector.baseUrl) + base) + `/projects/${encode(projectId)}/documents/${encode(guid)}`;
    }
    async function uploadBcfDocument(connector, projectId, file, options = {}) {
      const name = String(file.name || 'document').replace(/["\\\r\n]/g, '_');
      return bcf(connector, `/projects/${encode(projectId)}/documents`, { method: 'POST', body: await file.arrayBuffer(), signal: options.signal, headers: { 'Content-Type': String(file.type || '').split(';')[0].trim() || 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}` } });
    }
    /**
     * A document reference on a topic (3.7.2): `{document_guid, description}` for a document of the project, `{url, description}` for an
     * address elsewhere; a server of 2.1 takes `{referenced_document, description}` with an address (4.7.2). The body goes as given.
     * @param {any} connector @param {string} projectId @param {string} topicGuid @param {any} body @param {{signal?: AbortSignal}} [options]
     */
    const createDocumentReference = (connector, projectId, topicGuid, body, options = {}) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/document_references`, { method: 'POST', json: body, signal: options.signal });
    /** A topic's document references (3.7.1). @param {any} connector @param {string} projectId @param {string} topicGuid @returns {Promise<any[]>} */
    async function documentReferences(connector, projectId, topicGuid) {
      const out = await bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/document_references`);
      return Array.isArray(out) ? out : [];
    }
    /** A document of the project (3.8.3), its bytes. @param {any} connector @param {string} projectId @param {string} guid @returns {Promise<Uint8Array>} */
    async function bcfDocument(connector, projectId, guid) {
      return new Uint8Array(await bcf(connector, `/projects/${encode(projectId)}/documents/${encode(guid)}`, { responseType: 'arraybuffer', headers: { Accept: '*/*' } }));
    }
    /** A topic by its guid (3.2.3), or null when the server has none (404). @param {any} connector @param {string} projectId @param {string} guid */
    async function oneTopic(connector, projectId, guid) {
      try { return await bcf(connector, `/projects/${encode(projectId)}/topics/${encode(guid)}`); } catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /**
     * The server's signing keys as a JWK set (F266 d, RFC 7517), from `jwks_url` among the containers' capabilities; null when the
     * server gives none. @param {any} connector @returns {Promise<{keys: any[]}|null>}
     */
    async function jwks(connector) {
      const c = await containersOf(connector);
      if (!c || !c.jwksUrl) return null;
      const out = await api(connector, c.jwksUrl, { headers: { Accept: 'application/jwk-set+json, application/json' } });
      return out && Array.isArray(out.keys) ? { keys: out.keys } : { keys: [] };
    }

    // ---------------------------------------------------------------------------- a topic's model file and documents
    /**
     * Whether the signed-in person may do something with a topic: the topic's own `authorization` when it has one, the project's
     * defaults in its extensions otherwise (BCF 3.2.8). @param {any} ext the project's extensions @param {any} topic @param {string} action
     */
    function topicMay(ext, topic, action) {
      const own = topic && topic.authorization && Array.isArray(topic.authorization.topic_actions) ? topic.authorization.topic_actions : null;
      return (own || (ext && Array.isArray(ext.topic_actions) ? ext.topic_actions : [])).includes(action);
    }
    /** Whether the project's extensions allow an action on the project (BCF 3.1.5), such as createDocument. */
    const projectMay = (ext, action) => !!(ext && Array.isArray(ext.project_actions) && ext.project_actions.includes(action));
    /** The model files in a topic's header (3.3.2). */
    const topicFiles = (connector, projectId, topicGuid) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/files`);
    /**
     * Files in the form the connector's version takes: 3.0 names the file `filename`, 2.1 `file_name`; empty values are left out.
     * @param {any} connector @param {any[]} files @returns {any[]}
     */
    function filesBody(connector, files) {
      const nameKey = bcfVersion(connector) === '2.1' ? 'file_name' : 'filename';
      return (files || []).filter(Boolean).map((f) => {
        const out = {};
        for (const key of ['ifc_project', 'ifc_spatial_structure_element', 'date', 'reference']) if (f[key] !== undefined && f[key] !== null && f[key] !== '') out[key] = f[key];
        const name = f.filename || f.file_name;
        if (name) out[nameKey] = name;
        return out;
      });
    }
    /** The topic's header files replaced (3.3.3); the server allows it with `updateFiles`. */
    const setTopicFiles = (connector, projectId, topicGuid, files) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/files`, { method: 'PUT', json: filesBody(connector, files) });
    /**
     * The model file a topic is about: the project's own entry (files_information, 3.3.1) for the document version the model dataset
     * came from, which the server must take, with the IfcProject added when the entry has none; otherwise `fallback`, the file's own
     * header facts (data/bcf-xml.headerOf). Null when there is neither.
     * @param {any} connector @param {string} projectId @param {any} cde the model dataset's `source.cde` @param {any} [fallback]
     */
    async function modelFile(connector, projectId, cde, fallback) {
      if (cde && bcfVersion(connector) !== '2.1' && cde.connectorId === connector.id && cde.projectId === projectId && (cde.reference || cde.documentId)) {
        const info = await filesInformation(connector, projectId).catch(() => []);
        const sameVersion = (ref) => { const m = /\/documents\/([^/]+)\/versions\/(\d+)\/download/.exec(String(ref || '')); return !!m && decodeURIComponent(m[1]) === cde.documentId && Number(m[2]) === Number(cde.versionIndex); };
        const hit = (Array.isArray(info) ? info : []).map((e) => e && e.file).filter(Boolean).find((f) => (cde.reference && f.reference === cde.reference) || (cde.documentId && sameVersion(f.reference)));
        if (hit) return Object.assign({}, hit, { filename: hit.filename || hit.file_name || (fallback && fallback.filename) || undefined }, !hit.ifc_project && fallback && fallback.ifc_project ? { ifc_project: fallback.ifc_project } : {});
      }
      return fallback || null;
    }
    /**
     * Ties a topic to its model file (3.3.3) when the person may (`updateFiles`). Returns the files the server keeps, or null when it does
     * not offer it or there is no file. @param {any} connector @param {string} projectId @param {any} topic @param {any} ext @param {any} file
     */
    async function linkTopic(connector, projectId, topic, ext, file) {
      if (!file || !topic || !topic.guid || !topicMay(ext, topic, 'updateFiles')) return null;
      return setTopicFiles(connector, projectId, topic.guid, [file]);
    }
    /**
     * A file attached to a topic as a document of the project (3.8.2) and a document reference to it (3.7.2), when the person may do
     * both (`createDocument`, `updateDocumentReferences`) and the server speaks 3.0. Null when not, so that the caller can do otherwise.
     * @param {any} connector @param {string} projectId @param {string} topicGuid @param {File} file @param {string} description @param {any} ext
     * @returns {Promise<{document: any, reference: any}|null>}
     */
    async function attachDocument(connector, projectId, topicGuid, file, description, ext) {
      if (bcfVersion(connector) === '2.1' || !projectMay(ext, 'createDocument') || !topicMay(ext, null, 'updateDocumentReferences')) return null;
      const document = await uploadBcfDocument(connector, projectId, file);
      if (!document || !document.guid) throw new Error(t('api.err.service', { message: connector.name }));
      const reference = await createDocumentReference(connector, projectId, topicGuid, Object.assign({ document_guid: document.guid }, description ? { description } : {}));
      return { document, reference };
    }
    /** The signed-in person's id on the server, for the author of a BCF file; null when not signed in or the server does not say. */
    async function identity(connector) {
      if (!connector || !signedIn(connector)) return null;
      try { const me = await currentUser(connector); const id = me && (me.id || me.email || me.name); return id ? String(id) : null; } catch (_e) { return null; }
    }

    // ---------------------------------------------------------------------------- Documents API: upload
    /**
     * Upload a file through the Documents API (1.0 upload flow): the server's own page asks the user for title, version and
     * project in a popup; then the parts go up and the version is completed. `documentId` makes it a new version of that document,
     * `baseVersionIndex` the version it builds on and `message` what the version changes (Dataregium's extensions). An IFC file that
     * went up as a new version and was renumbered by the server carries `renumbered` ({pairs, count}) in the answer.
     * @param {any} connector @param {File} file
     * @param {{documentId?: string|null, baseVersionIndex?: number|null, message?: string, redirectUri?: string, popup?: Function, onProgress?: (p: {done: number, total: number}) => void}} [options]
     * @returns {Promise<any|null>} the DocumentVersion, or null when the user cancelled on the page
     */
    async function uploadDocument(connector, file, options = {}) {
      const redirect = options.redirectUri || redirectUri();
      if (!redirect) throw new Error(t('opencde.err.file.documents'));
      const entry = { file_name: file.name, session_file_id: 'f1' };
      if (options.documentId) entry.document_id = options.documentId;
      // Dataregium's extension: the version this upload builds on; the completion answers 412 version_conflict when a newer one exists.
      if (options.documentId && options.baseVersionIndex !== undefined && options.baseVersionIndex !== null) entry.base_version_index = Number(options.baseVersionIndex);
      // And the message of the new version (the commit's message once Dataregium keeps a git history per project; ignored before).
      const message = options.documentId && options.message ? versionMessage(options.message, await messageMax(connector)) : '';
      if (message) entry.message = message;
      const started = await api(connector, '/documents/1.0/upload-documents', { method: 'POST', json: { callback: { url: redirect, expires_in: 600 }, files: [entry] } });
      if (Number(started.max_size_in_bytes) > 0 && file.size > Number(started.max_size_in_bytes)) throw new Error(t('cde.err.toolarge', { max: D.require('ui/i18n').formatBytes(Number(started.max_size_in_bytes)) }));
      const callback = await (options.popup || popupFlow)(withLang(connector, started.upload_ui_url), options.window);
      const q = new URL(callback).searchParams;
      if (q.get('user_cancelled_upload') === 'true') return null;
      const instructionsUrl = q.get('upload_documents_url');
      if (!instructionsUrl) throw new Error(t('opencde.err.callback'));
      const plan = await api(connector, instructionsUrl, { method: 'POST', json: { files: [{ session_file_id: 'f1', size_in_bytes: file.size }] } });
      const todo = (plan.documents_to_upload || [])[0];
      if (!todo) throw new Error(t('opencde.err.callback'));
      return uploadParts(connector, todo, file, { onProgress: options.onProgress, metadata: !!entry.document_id });
    }
    /**
     * Upload a file's parts as the server's DocumentsToUpload entry says, then complete it: the DocumentVersion it answers, with
     * what Dataregium did to an IFC file (`metadata`: a new version of a document, whose ids may be moved or merged).
     * @param {any} connector @param {any} todo @param {File} file @param {{onProgress?: Function, metadata?: boolean}} [options]
     */
    async function uploadParts(connector, todo, file, options = {}) {
      const bytes = await file.arrayBuffer();
      let done = 0;
      const token = await ensureToken(connector);
      for (const part of todo.upload_file_parts || []) {
        const start = Number(part.content_range_start) || 0; const end = Number(part.content_range_end);
        let chunk = bytes.slice(start, end + 1);
        const form = part.multipart_form_data;
        if (form) chunk = new Blob([String(form.prefix || ''), chunk, String(form.suffix || '')]);
        const headers = { 'Content-Type': 'application/octet-stream' };
        for (const hv of ((part.additional_headers || {}).values || [])) headers[hv.name] = hv.value;
        // The token goes only to the source's own server; a part elsewhere (a storage's signed address) goes without it.
        if (part.include_authorization !== false && sameServer(trimUrl(connector.baseUrl), new URL(part.url, trimUrl(connector.baseUrl) + '/').href)) headers.Authorization = 'Bearer ' + token;
        const res = await send(connector, { url: part.url, method: part.http_method || 'PUT', headers, body: chunk, retries: 1, rateKey: connector.id, timeoutMs: 600000 }, { kind: 'part' });
        if (!res.ok) throw new http.ApiError(`${connector.name}: ${http.describeStatus(res.status)}`, { kind: 'http', status: res.status, url: part.url });
        done += (end - start + 1);
        if (options.onProgress) options.onProgress({ done: Math.min(done, file.size), total: file.size });
      }
      const finished = await api(connector, todo.upload_completion.url, { method: 'POST' });
      // A completion that took long answers 200 with spaces to keep the connection open, and a refusal then comes as an error body
      // after them (Dataregium's keep-alive): any code in the body decides, not the status, so that 412 version_conflict with its
      // conflicts and 422 ifc_validation_failed with the report's address (Dataregium's OB-28) read the same either way.
      if (finished && typeof finished.code === 'string' && finished.code && finished.version_index === undefined) {
        throw bodyError(connector, finished, CODE_STATUS[finished.code] || 400, todo.upload_completion.url);
      }
      // Dataregium's safety net (its phase 5.0) may move ids the file reused from the document's history above it, and from its
      // phase 5.3 an upload built on an older version is merged with the latest by ifcmerge; the version's metadata then says so
      // (ifc_renumbered, merged_with_version_index), and the stored file is not the one that went up.
      if (finished && options.metadata && /\.ifc$/i.test(file.name) && finished.document_id && finished.version_index !== undefined) {
        try {
          const metadata = await versionMetadata(connector, String(finished.document_id), Number(finished.version_index));
          finished.renumbered = renumberedOf(metadata);
          finished.merged = mergedOf(metadata);
          finished.reading = readingOf(metadata);
          finished.alignment = alignmentOf(metadata);
        } catch (err) { D.log('opencde', 'version metadata after the upload not read', err); }
      }
      return finished;
    }
    // ---------------------------------------------------------------------- information containers (Dataregium's extension)
    /**
     * The server's information containers as its capabilities announce them (`extensions.containers`, SA-274–SA-276), or null:
     * `parts` says what is built (list, template, update, create, versions, transitions, revisions, journal), and only those are
     * offered. `checkKinds` is the checks a requirement may name there, each with its file types (`check_kinds`, the geodata
     * module's among them), or null from a server that does not say. Nothing here claims conformance with ISO 19650.
     * `revisionSignature` says the server signs a revision's status (ADR 0039), at `url('revisionSignature', …)` with `{revision_id}` left
     * for the caller when the server names the address (`revisionSignatureUrl`), with its keys at `signingKeyUrl`.
     * @param {any} connector @returns {Promise<null|{parts: string[], states: string[], checkKinds: Object<string, string[]>|null, revisionSignature: boolean, revisionSignatureUrl: boolean, signingKeyUrl: string|null, url: (what: string, project: string, doc?: string, model?: string, requirement?: string) => string}>}
     */
    async function containersOf(connector) {
      const caps = await capabilities(connector).catch(() => null);
      const ext = caps && caps.extensions && caps.extensions.containers;
      if (!ext || !ext.enabled || !Array.isArray(ext.parts)) return null;
      const urls = { list: ext.list_url, one: ext.container_url, template: ext.template_url, models: ext.information_models_url, model: ext.information_model_url, requirements: ext.requirements_url, requirement: ext.requirement_url, containerRequirements: ext.container_requirements_url, lock: ext.lock_url, organisations: ext.organisations_url, organisation: ext.organisation_url, orgRequirements: ext.organisation_requirements_url, orgRequirement: ext.organisation_requirement_url, orgRequirementIds: ext.organisation_requirement_ids_url, projectOrganisation: ext.project_organisation_url, handover: ext.handover_url, assetInformation: ext.asset_information_url, typeLibraries: ext.type_libraries_url, revisionSignature: ext.revision_signature_url,
        // A revision's decision (L4) and a model's element status (T5), at the addresses the server names, else beside the container and
        // the model as Dataregium has given them (SA-388).
        decision: ext.decision_url || (typeof ext.container_url === 'string' ? ext.container_url + '/revisions/{revision_id}/decision' : ''),
        elementStatus: ext.element_status_url || (typeof ext.information_model_url === 'string' ? ext.information_model_url + '/element-status' : '') };
      const url = (what, project, doc, model, requirement, organisation, asset) => {
        const tpl = String(urls[what] || '');
        // Only a path is taken from the capabilities, never another server (as ownUrl).
        if (!tpl.startsWith('/')) throw new Error(t('cde.container.badurl'));
        return tpl.replace('{project_id}', encodeURIComponent(project)).replace('{document_id}', encodeURIComponent(doc || '')).replace('{model_id}', encodeURIComponent(model || '')).replace('{requirement_id}', encodeURIComponent(requirement || '')).replace('{organisation_id}', encodeURIComponent(organisation || '')).replace('{asset_id}', encodeURIComponent(asset || ''));
      };
      const kinds = ext.check_kinds && typeof ext.check_kinds === 'object' && !Array.isArray(ext.check_kinds) ? ext.check_kinds : null;
      const checkKinds = kinds ? Object.fromEntries(Object.entries(kinds).filter(([k]) => /^[a-z_]{1,40}$/.test(k)).map(([k, v]) => [k, Array.isArray(v) ? v.map(String) : []])) : null;
      // The server's signature on a revision's status (ADR 0039); its keys' address is taken as a path only.
      const signingKeyUrl = typeof ext.signing_key_url === 'string' && ext.signing_key_url.startsWith('/') && !ext.signing_key_url.startsWith('//') ? ext.signing_key_url : null;
      // The server's keys as a JWK set (F266 d, RFC 7517), beside them; a path too.
      const jwksUrl = typeof ext.jwks_url === 'string' && ext.jwks_url.startsWith('/') && !ext.jwks_url.startsWith('//') ? ext.jwks_url : null;
      return { parts: ext.parts.slice(), states: Array.isArray(ext.states) ? ext.states.slice() : [], checkKinds, url, revisionSignature: ext.revision_signature === true, revisionSignatureUrl: typeof ext.revision_signature_url === 'string', signingKeyUrl, jwksUrl };
    }
    /** A project's container template (its identifier fields and code lists), with its ETag. */
    async function containerTemplate(connector, project) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('template')) return null;
      return api(connector, c.url('template', project), { withEtag: true });
    }
    /** One container with its ETag. */
    async function container(connector, project, documentId) {
      const c = await containersOf(connector);
      if (!c) throw new Error(t('cde.container.none'));
      return api(connector, c.url('one', project, documentId), { withEtag: true });
    }
    /**
     * A new container, with its first file when one is given: POST …/containers, then the parts with the person's own token (no
     * page of the server's in between) and the completion. Revision 1 is in WIP.
     * @param {any} connector @param {string} project
     * @param {{title: string, fields?: Record<string, string>, description?: string, container_type?: string, path?: string, message?: string}} body
     * @param {File|null} file @param {{onProgress?: Function}} [options] @returns {Promise<{container: any, version: any}>}
     */
    async function createContainer(connector, project, body, file, options = {}) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('create')) throw new Error(t('cde.container.nocreate'));
      const json = Object.assign({}, body);
      if (json.message) json.message = versionMessage(json.message, await messageMax(connector));
      if (file) json.file = { file_name: file.name, size_in_bytes: file.size };
      const made = await api(connector, c.url('list', project), { method: 'POST', json });
      const todo = made && made.upload && (made.upload.documents_to_upload || [])[0];
      const version = file && todo ? await uploadParts(connector, todo, file, { onProgress: options.onProgress }) : null;
      return { container: made && made.container, version };
    }
    /**
     * A new version of a container under If-Match (its ETag from the last GET, or read now): in the open WIP revision, or a new
     * one when the latest is shared or published. `baseVersionIndex` lets the server merge as in the Documents API.
     * @param {any} connector @param {string} project @param {string} documentId @param {File} file
     * @param {{etag?: string, baseVersionIndex?: number, message?: string, onProgress?: Function}} [options]
     */
    async function containerVersion(connector, project, documentId, file, options = {}) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('versions')) throw new Error(t('cde.container.noversions'));
      const etag = options.etag || (await container(connector, project, documentId)).etag;
      const json = { file: { file_name: file.name, size_in_bytes: file.size } };
      if (options.baseVersionIndex !== undefined && options.baseVersionIndex !== null) json.base_version_index = Number(options.baseVersionIndex);
      if (options.message) json.message = versionMessage(options.message, await messageMax(connector));
      const started = await api(connector, c.url('one', project, documentId) + '/versions', { method: 'POST', json, headers: { 'If-Match': etag } });
      const todo = started && started.upload && (started.upload.documents_to_upload || [])[0];
      if (!todo) throw new Error(t('opencde.err.callback'));
      return uploadParts(connector, todo, file, { onProgress: options.onProgress, metadata: true });
    }
    /**
     * Change a container's metadata under If-Match (fields, title, description, type, classification, path); what is not sent
     * stays. A stale ETag is 412: the caller reads the container again.
     * @param {any} connector @param {string} project @param {string} documentId @param {Record<string, any>} changes @param {string} [etag]
     */
    async function updateContainer(connector, project, documentId, changes, etag) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('update')) throw new Error(t('cde.container.noupdate'));
      const match = etag || (await container(connector, project, documentId)).etag;
      return api(connector, c.url('one', project, documentId), { method: 'PATCH', json: changes, headers: { 'If-Match': match }, withEtag: true });
    }
    /**
     * Ask for a revision's move: to shared (an editor, when it has a version), to published (a manager), or a new WIP revision.
     * 409 says the move cannot be made from where it stands, 403 that the role may not.
     * @param {any} connector @param {string} project @param {string} documentId @param {'shared'|'published'|'wip'} to
     * @param {{outcome?: 'approved'|'rejected', reason?: string, status?: string, etag?: string}} [options]
     */
    async function transitionContainer(connector, project, documentId, to, options = {}) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('transitions')) throw new Error(t('cde.container.notransitions'));
      const match = options.etag || (await container(connector, project, documentId)).etag;
      const json = { to };
      if (options.outcome) json.outcome = options.outcome;
      if (options.reason) json.reason = String(options.reason).slice(0, 2000);
      if (options.status) json.status = options.status;
      return api(connector, c.url('one', project, documentId) + '/transitions', { method: 'POST', json, headers: { 'If-Match': match }, withEtag: true });
    }
    /**
     * A container's revisions (`number`, `code`, `state`, `status`, when it was opened, shared and published) and its journal
     * (`at`, `username`, `action`, `from_state`, `to_state`, `reason`), where the server has built those parts; null where it has not.
     * @param {any} connector @param {string} project @param {string} documentId @param {'revisions'|'journal'} what
     * @returns {Promise<any[]|null>}
     */
    async function containerList(connector, project, documentId, what) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes(what)) return null;
      const list = await api(connector, c.url('one', project, documentId) + '/' + what);
      return Array.isArray(list) ? list : [];
    }
    /** The outcomes of a decision on a revision (L4, SA-388). */
    const DECISION_OUTCOMES = ['granted', 'refused', 'supplement_requested'];
    /**
     * A decision as the server takes it, or an error naming the field in the person's words: `case_number` (1–100 characters),
     * `outcome`, `decided_on` (YYYY-MM-DD), `authority` (1–200) and `note` (up to 4000, left out when empty).
     * @param {{case_number?: any, outcome?: any, decided_on?: any, authority?: any, note?: any}} x
     */
    function decisionBody(x) {
      const s = (v) => String(v === null || v === undefined ? '' : v).trim();
      const bad = (field) => Object.assign(new Error(t('cde.decision.err.' + field)), { field });
      const body = { case_number: s(x.case_number), outcome: s(x.outcome), decided_on: s(x.decided_on), authority: s(x.authority) };
      if (!body.case_number || body.case_number.length > 100) throw bad('case_number');
      if (!DECISION_OUTCOMES.includes(body.outcome)) throw bad('outcome');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.decided_on) || Number.isNaN(Date.parse(body.decided_on + 'T00:00:00Z'))) throw bad('decided_on');
      if (!body.authority || body.authority.length > 200) throw bad('authority');
      const note = s(x.note);
      if (note.length > 4000) throw bad('note');
      return note ? Object.assign(body, { note }) : body;
    }
    /** The address of a revision's decision, or null where the server has none. */
    async function decisionUrl(connector, project, documentId, revisionId) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('decision')) return null;
      return c.url('decision', project, documentId).replace('{revision_id}', encodeURIComponent(String(revisionId)));
    }
    /**
     * The decision on a revision (L4), signed by the server (`signature`, kind `container_revision_decision`), or null when there is
     * none or the server keeps none. @param {any} connector @param {string} project @param {string} documentId @param {string|number} revisionId
     */
    async function revisionDecision(connector, project, documentId, revisionId) {
      const url = await decisionUrl(connector, project, documentId, revisionId);
      if (!url) return null;
      try { return await api(connector, url); } catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    /**
     * Records the decision on a revision, by a project's manager, under the container's If-Match; one per revision (409 when there is
     * one). @param {any} connector @param {string} project @param {string} documentId @param {string|number} revisionId
     * @param {any} decision as decisionBody takes it @param {string} [etag] the container's, read again when not given
     */
    async function recordDecision(connector, project, documentId, revisionId, decision, etag) {
      const body = decisionBody(decision);
      const url = await decisionUrl(connector, project, documentId, revisionId);
      if (!url) throw new Error(t('cde.decision.none'));
      const match = etag || (await container(connector, project, documentId)).etag;
      return api(connector, url, { method: 'POST', json: body, headers: { 'If-Match': match } });
    }
    /** A random UUID (version 4) where `crypto.randomUUID` is missing (a page not counted as secure). */
    const uuid4 = () => {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      const x = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
      return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
    };
    /** How many pages of a model's element status are read at most (each as long as the server makes it). */
    const STATUS_PAGES = 200;
    /**
     * A model's element-status journal (T5) from `since` (the server's cursor, or none for all), page after page as `next` says;
     * null where the server keeps none. @param {any} connector @param {string} project @param {string} model @param {string} [since]
     * @returns {Promise<{entries: any[], next: string|null}|null>}
     */
    async function elementStatus(connector, project, model, since) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('element_status')) return null;
      const base = c.url('elementStatus', project, '', model);
      const entries = [];
      let cursor = since || '';
      for (let i = 0; i < STATUS_PAGES; i++) {
        const page = await api(connector, base + (cursor ? '?since=' + encodeURIComponent(cursor) : ''));
        const list = Array.isArray(page) ? page : page && Array.isArray(page.items) ? page.items : page && Array.isArray(page.entries) ? page.entries : [];
        entries.push(...list);
        const next = page && !Array.isArray(page) && typeof page.next === 'string' && page.next ? page.next : null;
        if (!next || next === cursor || !list.length) return { entries, next: next || cursor || null };
        cursor = next;
      }
      return { entries, next: cursor || null };
    }
    /**
     * One status for an element or a zone (T5): its GlobalId (22 characters), a code of the template's `element_status_codes`, when,
     * a note, and the client's own id for the entry so that it is sent once. @param {any} connector @param {string} project
     * @param {string} model @param {{global_id: string, status: string, at?: string, note?: string, client_id?: string}} entry
     */
    async function addElementStatus(connector, project, model, entry) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('element_status')) throw new Error(t('cde.status.none'));
      const gid = String(entry.global_id || '');
      if (!/^[0-9A-Za-z_$]{22}$/.test(gid)) throw Object.assign(new Error(t('cde.status.err.global_id')), { field: 'global_id' });
      const body = { global_id: gid, status: String(entry.status || '').slice(0, 40), at: entry.at || new Date().toISOString(), client_id: entry.client_id || uuid4() };
      if (entry.note) body.note = String(entry.note).slice(0, 4000);
      return api(connector, c.url('elementStatus', project, '', model), { method: 'POST', json: body });
    }
    /** The refusal of a write while someone else holds the lock, in the person's words: who has it and until when. */
    function lockedText(data) {
      const until = data && typeof data.until === 'string' && !Number.isNaN(Date.parse(data.until)) ? D.require('ui/i18n').formatDateTime(data.until) : '';
      return t('opencde.err.locked', { who: String((data && data.held_by) || '?'), until: until || '?' });
    }
    /**
     * The query of a container search (Dataregium's ADR 0035, `search` in `parts`) as the list address's parameters: `q` (1–200
     * characters of text in the title, description or identifier), `state`, `status`, `revision` and `field=name:code` for up to 12
     * fields of the identifier, all together. What is empty is left out; a query of nothing is ''.
     * @param {{q?: string, state?: string, status?: string, revision?: string, fields?: Record<string, string>}|null|undefined} query
     * @returns {string} the parameters without '?' or '&'
     */
    function searchParams(query) {
      if (!query) return '';
      const p = new URLSearchParams();
      const q = String(query.q || '').trim().slice(0, 200);
      if (q) p.set('q', q);
      for (const k of ['state', 'status', 'revision']) { const v = String(query[k] || '').trim(); if (v) p.set(k, v.slice(0, 200)); }
      for (const [name, code] of Object.entries(query.fields || {}).slice(0, 12)) if (String(code || '').trim()) p.append('field', `${name}:${String(code).trim()}`);
      return p.toString();
    }
    /** Whether a query asks for anything. */
    const searching = (query) => !!searchParams(query);
    /**
     * Take or renew a container's lock (`lock` in `parts`): `minutes` 1–1440 (240 when left out) and a note of at most 200 characters.
     * Answers with the container and its new ETag; someone else's lock is 423 with who has it and until when.
     * @param {any} connector @param {string} project @param {string} documentId @param {{minutes?: number, note?: string}} [options]
     * @returns {Promise<{data: any, etag: string|null}>}
     */
    async function lockContainer(connector, project, documentId, options = {}) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('lock')) throw new Error(t('cde.lock.none'));
      const json = {};
      const minutes = Math.round(Number(options.minutes));
      if (Number.isFinite(minutes) && minutes > 0) json.minutes = Math.min(1440, Math.max(1, minutes));
      const note = String(options.note || '').trim();
      if (note) json.note = note.slice(0, 200);
      return api(connector, c.url('lock', project, documentId), { method: 'PUT', json, withEtag: true });
    }
    /** Release a container's lock: the holder's own, or anyone's for a project's manager (journalled as overridden). */
    async function unlockContainer(connector, project, documentId) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('lock')) throw new Error(t('cde.lock.none'));
      return api(connector, c.url('lock', project, documentId), { method: 'DELETE', withEtag: true });
    }
    /**
     * A container's lock as the server gives it, or null when nobody holds it or the time has passed (a lock binds no one after
     * `until`): who holds it, since and until when, the note, and whether it is the person's own.
     * @param {any} c a container @param {number} [now] @returns {null|{heldBy: string, since: string, until: string, note: string, mine: boolean}}
     */
    function lockOf(c, now = Date.now()) {
      const l = c && c.lock;
      if (!l || typeof l !== 'object') return null;
      const until = typeof l.until === 'string' ? l.until : '';
      if (until && !Number.isNaN(Date.parse(until)) && Date.parse(until) <= now) return null;
      return { heldBy: String(l.held_by || ''), since: String(l.since || ''), until, note: String(l.note || ''), mine: l.mine === true };
    }
    // ---------------------------------------------------------------------- information models (Dataregium's step 10 d1, SA-279)
    /** The containers' capability when it has information models, else an error the person can read. */
    async function modelsOf(connector) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('information_models')) throw new Error(t('cde.model.none'));
      return c;
    }
    /**
     * A project's information models the person may see: `model_id`, `name`, `description`, `team`, `member_count` (only the
     * containers the person sees), `actions` and when and by whom it was made and changed. Every page is read.
     * @param {any} connector @param {string} project @returns {Promise<any[]>}
     */
    async function informationModels(connector, project) {
      const c = await modelsOf(connector);
      const list = await api(connector, c.url('models', project));
      return Array.isArray(list) ? list : [];
    }
    /** One information model with its `members` (the containers the person sees) and its ETag, which is of what the person sees. */
    async function informationModel(connector, project, modelId) {
      const c = await modelsOf(connector);
      return api(connector, c.url('model', project, '', modelId), { withEtag: true });
    }
    /**
     * A new information model (201 with the model and its ETag); a name the project has already is 409 with `field: "name"`.
     * @param {any} connector @param {string} project @param {{name: string, description?: string, team_id?: string}} body
     */
    async function createModel(connector, project, body) {
      const c = await modelsOf(connector);
      return api(connector, c.url('models', project), { method: 'POST', json: body, withEtag: true });
    }
    /** Change a model's name, description or team under If-Match (read now when no ETag is given). */
    async function updateModel(connector, project, modelId, changes, etag) {
      const c = await modelsOf(connector);
      const match = etag || (await informationModel(connector, project, modelId)).etag;
      return api(connector, c.url('model', project, '', modelId), { method: 'PATCH', json: changes, headers: { 'If-Match': match }, withEtag: true });
    }
    /**
     * Put a container in a model or take it out, under If-Match; the answer is the model with its new ETag. Membership belongs to
     * the container, not to its revision, and changes the container's own ETag too.
     * @param {any} connector @param {string} project @param {string} modelId @param {string} documentId @param {boolean} add @param {string} [etag]
     */
    async function modelMember(connector, project, modelId, documentId, add, etag) {
      const c = await modelsOf(connector);
      const match = etag || (await informationModel(connector, project, modelId)).etag;
      return api(connector, c.url('model', project, '', modelId) + '/members/' + encodeURIComponent(documentId), { method: add ? 'PUT' : 'DELETE', headers: { 'If-Match': match }, withEtag: true });
    }
    /** Delete a model (a manager; 204); its containers stay. */
    async function deleteModel(connector, project, modelId, etag) {
      const c = await modelsOf(connector);
      const match = etag || (await informationModel(connector, project, modelId)).etag;
      await api(connector, c.url('model', project, '', modelId), { method: 'DELETE', headers: { 'If-Match': match } });
    }
    /** A model's journal as the server orders it: `at`, `username`, `action` and `document_id`. */
    async function modelJournal(connector, project, modelId) {
      const c = await modelsOf(connector);
      const list = await api(connector, c.url('model', project, '', modelId) + '/journal');
      return Array.isArray(list) ? list : [];
    }
    // ---------------------------------------------------------------------- information requirements (Dataregium's step 10 d2, SA-281)
    /** The containers' capability when it has information requirements, else an error the person can read. */
    async function requirementsOf(connector, part = 'requirements') {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes(part)) throw new Error(t(part === 'organisations' ? 'cde.org.none' : part === 'handover' ? 'cde.handover.none' : 'cde.req.none'));
      return c;
    }
    /**
     * Where a requirement lives: a project's (PIR, EIR) when `owner` is a project id, an organisation's (OIR, AIR) when it is
     * `{organisation}`. The address of the list, or of one requirement when `requirementId` is given.
     * @param {any} connector @param {string|{organisation: string}} owner @param {string} [requirementId] @returns {Promise<string>}
     */
    async function requirementUrl(connector, owner, requirementId) {
      if (owner && typeof owner === 'object') {
        const c = await requirementsOf(connector, 'organisations');
        return c.url(requirementId ? 'orgRequirement' : 'orgRequirements', '', '', '', requirementId, owner.organisation);
      }
      const c = await requirementsOf(connector);
      return c.url(requirementId ? 'requirement' : 'requirements', /** @type {string} */ (owner), '', '', requirementId);
    }
    /**
     * The information requirements of a project or an organisation as every member sees them: `requirement_id`, `level` (OIR, AIR,
     * PIR, EIR), `organisation`, `asset`, `team`, `code`, `title`, `description`, `check` {kind, ids_document_id?}, `file_types`,
     * `container_types`, `classifications`, `retired_at` and `actions`. A project's list also holds the OIR and AIR that reach it,
     * managed in their organisation. Retired ones only with `retired`. Every page is read.
     * @param {any} connector @param {string|{organisation: string}} owner @param {{retired?: boolean}} [options] @returns {Promise<any[]>}
     */
    async function informationRequirements(connector, owner, options = {}) {
      const list = await api(connector, (await requirementUrl(connector, owner)) + (options.retired ? '?retired=true' : ''));
      return Array.isArray(list) ? list : [];
    }
    /** A file type as requirements name it: lower case, without a leading dot. @param {any} v */
    const fileTypeOf = (v) => String(v || '').trim().toLowerCase().replace(/^\./, '');
    /**
     * The IDS files a project's requirements set for a file (F502 d): its PIR that are not retired, whose check is an IDS document,
     * and the OIR and AIR that reach it with an IDS file of their own (SA-376), whose file types name the file's type, or none (every
     * type). `key` tells them apart: the IDS container's id, or the requirement's. No reference to the requirement or the IDS goes
     * into the file: the project's requirements say it. @param {any} connector @param {string} projectId @param {string} fileName the model's file
     * @returns {Promise<Array<{requirementId: string, code: string, title: string, level: string, documentId: string, organisation: string, name: string, key: string}>>}
     */
    async function projectIds(connector, projectId, fileName) { return idsRequirementsOf(await informationRequirements(connector, projectId), fileName); }
    /** projectIds on a list of requirements already read. @param {any[]} list @param {string} fileName */
    function idsRequirementsOf(list, fileName) {
      const type = fileTypeOf(String(fileName || '').split('.').pop());
      const own = (r) => (r.level === 'OIR' || r.level === 'AIR') && r.organisation && r.organisation.organisation_id && r.check.ids_file && r.check.ids_file.sha256;
      return (list || []).filter((r) => r && !r.retired_at && r.check && r.check.kind === 'ids' && ((r.level === 'PIR' && r.check.ids_document_id) || own(r))
        && (!Array.isArray(r.file_types) || !r.file_types.length || r.file_types.map(fileTypeOf).includes(type)))
        .map((r) => {
          const org = r.level === 'PIR' ? '' : String(r.organisation.organisation_id);
          const documentId = org ? '' : String(r.check.ids_document_id);
          return { requirementId: String(r.requirement_id || ''), code: String(r.code || ''), title: String(r.title || ''), level: String(r.level), documentId, organisation: org,
            name: org ? String(r.check.ids_file.name || '') : '', key: org ? 'req:' + String(r.requirement_id || '') : documentId };
        });
    }
    /** The latest version of a document on the server as a File, or null when it has none. @param {any} connector @param {string} documentId */
    async function latestFile(connector, documentId) {
      const versions = await documentVersions(connector, [documentId]);
      const v = versions.filter((x) => x && x.links && x.links.document_version_download).sort((a, b) => Number(b.version_index) - Number(a.version_index))[0];
      return v ? downloadVersion(connector, v) : null;
    }
    // ---------------------------------------------------------------------- type libraries (Dataregium's extension, SA-346)
    /**
     * The type libraries a file of the project reaches on the server (`type_libraries` among the containers' parts, ADR 0038):
     * the file's, the user's, its team's, the project's, the asset's (the asset the project is linked to, SA-371), the
     * organisation's and the server's, each with `id`, `level`, `name`, `version`, `types` (how many, or null while the
     * server has not read it), `document_id` and `updated_at`; null from a server without them. A change set's append_type names
     * one by its `id`. The names are the files' own: data, never instructions.
     * @param {any} connector @param {string} project @param {string|null} [containerId] the file they are reached from
     * @returns {Promise<any[]|null>}
     */
    async function typeLibraries(connector, project, containerId) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('type_libraries')) return null;
      const path = c.url('typeLibraries', project) + (containerId ? `?container_id=${encodeURIComponent(containerId)}` : '');
      const out = await api(connector, path);
      return Array.isArray(out && out.items) ? out.items.filter((x) => x && x.id) : [];
    }
    /**
     * The types of one of the server's type libraries, at the latest version the user sees: each with `guid`, `name`, `ifc_class`,
     * `predefined_type` and `description`; the library's own fields beside them.
     * @param {any} connector @param {string} project @param {string} libraryId @param {string|null} [containerId]
     */
    async function typeLibraryTypes(connector, project, libraryId, containerId) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('type_libraries')) throw new Error(t('model.types.server.none'));
      const path = `${c.url('typeLibraries', project)}/${encodeURIComponent(libraryId)}/types` + (containerId ? `?container_id=${encodeURIComponent(containerId)}` : '');
      const out = await api(connector, path);
      return { library: out, types: Array.isArray(out && out.items) ? out.items.filter((x) => x && x.guid) : [] };
    }
    /**
     * The file of a type library the project's list gave, at the latest version the user reaches: from the address its entry names
     * (`links.file`: the Documents API's download for a container's library, the library's own `/file` for one uploaded to the user,
     * the organisation or the server), only on the connector's own server, so that the token goes nowhere else, and checked against
     * the entry's `file.sha256` when it gives one. Null when the entry names no file.
     * @param {any} connector @param {any} library an entry of typeLibraries
     * @returns {Promise<Uint8Array|null>}
     */
    /**
     * A type's picture as the server draws it (Dataregium's `preview.gltf_url`, F521 a, SA-362): the type's RepresentationMaps as
     * binary glTF, Y up and in metres, from the address the type list gave, only on the connector's own server so that the token goes
     * nowhere else. Null when the server has none for it (404). @param {any} connector @param {string} href
     * @returns {Promise<Uint8Array|null>}
     */
    async function typePreview(connector, href) {
      const base = new URL(trimUrl(connector.baseUrl) + '/');
      const url = new URL(String(href || ''), base);
      if (url.origin !== base.origin) throw new Error(t('model.types.server.elsewhere'));
      try { return new Uint8Array(await api(connector, url.href, { responseType: 'arraybuffer', headers: { Accept: 'model/gltf-binary' } })); }
      catch (err) { if (err && err.status === 404) return null; throw err; }
    }
    async function typeLibraryFile(connector, library) {
      const href = library && library.links && typeof library.links.file === 'string' ? library.links.file.trim() : '';
      if (!href) return null;
      const base = new URL(trimUrl(connector.baseUrl) + '/');
      const url = new URL(href, base);
      if (url.origin !== base.origin) throw new Error(t('model.types.server.elsewhere'));
      const buffer = await api(connector, url.href, { responseType: 'arraybuffer' });
      const want = library.file && typeof library.file.sha256 === 'string' ? library.file.sha256.trim().toLowerCase() : '';
      if (want && (await D.require('platform/components').sha256Hex(buffer)) !== want) throw new Error(t('model.types.server.checksum', { name: String(library.name || library.id) }));
      return new Uint8Array(buffer);
    }
    // ---------------------------------------------------------------------- the closing and handover to operation (K17)
    /**
     * A project's closing (Dataregium's step 10 e, `handover` in the containers' parts, SA-319): `state` (open, closed, expired),
     * `closed_at`, `closed_by`, `retain_until`, `reason`, `asset_id`, `model_id`, `handed_over` and `not_handed_over` (the
     * containers the caller sees) and `actions` (`close` for a manager of an open project), with its ETag.
     * @param {any} connector @param {string} project
     */
    async function handover(connector, project) {
      const c = await requirementsOf(connector, 'handover');
      return api(connector, c.url('handover', project), { withEtag: true });
    }
    /**
     * Close a project and hand its published revisions over to its asset (or archive it without one), by a manager under If-Match
     * (read now when not given): `retain_until` YYYY-MM-DD, `reason` and `model_id` (only that model's containers) optional. 428
     * without the ETag, 412 when it is stale, 400 with `field` for a date or a model that does not hold, 403 for anyone else.
     * @param {any} connector @param {string} project @param {{retain_until: string, reason?: string, model_id?: string}} body
     * @param {string} [etag]
     */
    async function closeProject(connector, project, body, etag) {
      const c = await requirementsOf(connector, 'handover');
      const match = etag || (await handover(connector, project)).etag;
      const json = { retain_until: String(body.retain_until) };
      if (body.reason) json.reason = String(body.reason).slice(0, 2000);
      if (body.model_id) json.model_id = String(body.model_id);
      return api(connector, c.url('handover', project), { method: 'POST', json, headers: { 'If-Match': match }, withEtag: true });
    }
    /**
     * What an asset of an organisation has been handed over from the projects closed on it, for the organisation's members: each
     * with `project`, `document_id`, `information_id`, `title`, `container_type`, `revision_number`, `code`, `handed_over_at`,
     * `file` and `links.download`.
     * @param {any} connector @param {string} organisation @param {string} asset @returns {Promise<any[]>}
     */
    async function assetInformation(connector, organisation, asset) {
      const c = await requirementsOf(connector, 'handover');
      const got = await api(connector, c.url('assetInformation', '', '', '', '', organisation, asset));
      return Array.isArray(got) ? got : (got && Array.isArray(got.data) ? got.data : []);
    }
    /**
     * The entry that fetches a handed-over file into the app (`importFile`): its address built from the capabilities' own path
     * for the asset's information, never a link of the answer, and the container and version it came from.
     * @param {any} connector @param {string} organisation @param {string} asset @param {any} item from `assetInformation`
     */
    async function assetEntry(connector, organisation, asset, item) {
      const c = await requirementsOf(connector, 'handover');
      const f = item && item.file ? item.file : {};
      return {
        filename: String(f.file_name || item.title || item.information_id || item.document_id),
        reference: c.url('assetInformation', '', '', '', '', organisation, asset) + '/' + encodeURIComponent(String(item.document_id)) + '/download',
        documentId: String(item.document_id), versionIndex: Number(item.version_index) || null, ifcProject: null,
      };
    }
    /**
     * A new requirement, by a manager: in a project {level PIR|EIR, team_id (EIR), …}, in an organisation {level OIR|AIR, asset_id
     * (AIR), …}, both with code, title, description?, check, container_types?, classifications?; a code the owner has already is
     * 409 with `field: "code"`, a wrong asset or check 400 with `field`.
     */
    async function createRequirement(connector, owner, body) {
      return api(connector, await requirementUrl(connector, owner), { method: 'POST', json: body, withEtag: true });
    }
    /** One requirement with its ETag. */
    async function requirement(connector, owner, requirementId) {
      return api(connector, await requirementUrl(connector, owner, requirementId), { withEtag: true });
    }
    /** Change a requirement under If-Match (a manager). */
    async function updateRequirement(connector, owner, requirementId, changes, etag) {
      const match = etag || (await requirement(connector, owner, requirementId)).etag;
      return api(connector, await requirementUrl(connector, owner, requirementId), { method: 'PATCH', json: changes, headers: { 'If-Match': match }, withEtag: true });
    }
    /**
     * Give an organisation's IDS requirement (OIR, AIR) its IDS file, or replace it, under If-Match with the requirement's ETag (a
     * manager; Dataregium's `requirement_ids`, SA-376): the body is the file as XML, its name in `Content-Disposition` (RFC 6266:
     * `filename` in ASCII and `filename*` in UTF-8, so that å, ä and ö come along; a header that CORS lets through, which
     * `X-File-Name` was not). The projects it reaches are checked again; frozen revisions keep their verdict.
     * @param {any} connector @param {string} organisation @param {string} requirementId @param {{name: string, bytes: Uint8Array}} file
     * @param {string} [etag] @returns {Promise<{data: any, etag: string|null}>} the requirement with its new `check.ids_file`
     */
    async function putRequirementIds(connector, organisation, requirementId, file, etag) {
      const c = await requirementsOf(connector, 'requirement_ids');
      const match = etag || (await requirement(connector, { organisation }, requirementId)).etag;
      return api(connector, c.url('orgRequirementIds', '', '', '', requirementId, organisation), { method: 'PUT', body: file.bytes, headers: { 'Content-Type': 'application/xml', 'If-Match': match, 'Content-Disposition': dispositionOf(file.name || 'krav.ids') }, withEtag: true });
    }
    /**
     * A file's name as a Content-Disposition header (RFC 6266): `filename` with the ASCII letters only, and `filename*` with the
     * whole name in UTF-8, percent-encoded (RFC 5987), since a header carries no other letters.
     * @param {string} name @returns {string}
     */
    function dispositionOf(name) {
      const whole = String(name).slice(0, 200);
      const ascii = whole.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
      const encoded = encodeURIComponent(whole).replace(/['()*]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
      return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
    }
    /**
     * The IDS file of an IDS requirement as a File: a PIR's from the latest version of its IDS container, an OIR's or AIR's from its
     * organisation (for the organisation's members), named as the server holds it. Null when there is none yet.
     * @param {any} connector @param {{documentId?: string, organisation?: string, requirementId: string, name?: string}} entry one of idsRequirementsOf
     * @returns {Promise<File|null>}
     */
    async function requirementIdsFile(connector, entry) {
      if (!entry.organisation) return entry.documentId ? latestFile(connector, entry.documentId) : null;
      const c = await requirementsOf(connector, 'requirement_ids');
      const bytes = await api(connector, c.url('orgRequirementIds', '', '', '', entry.requirementId, entry.organisation), { responseType: 'arraybuffer', headers: { Accept: 'application/xml' } });
      return new File([bytes], entry.name || (entry.code || entry.requirementId) + '.ids', { type: 'application/xml' });
    }
    /** Retire a requirement (a manager; 204): new revisions no longer get it, frozen ones keep their copy. */
    async function retireRequirement(connector, owner, requirementId, etag) {
      const match = etag || (await requirement(connector, owner, requirementId)).etag;
      await api(connector, await requirementUrl(connector, owner, requirementId), { method: 'DELETE', headers: { 'If-Match': match } });
    }
    /**
     * The organisations the person is a member of (Dataregium's d3): {organisation_id, name, description, role: member|manager,
     * assets: [{asset_id, name, description}], actions (`requirements` for a manager)}. Empty when the server has none.
     * @param {any} connector @returns {Promise<any[]>}
     */
    async function organisations(connector) {
      const c = await containersOf(connector);
      if (!c || !c.parts.includes('organisations')) return [];
      const list = await api(connector, c.url('organisations', ''));
      return Array.isArray(list) ? list : [];
    }
    /** The organisation and asset a project belongs to: {organisation: null|{organisation_id, name}, asset: null|{asset_id, name}}. */
    async function projectOrganisation(connector, project) {
      const c = await requirementsOf(connector, 'organisations');
      return api(connector, c.url('projectOrganisation', project));
    }
    /**
     * A container's requirements for its latest revision the person sees, or revision `revision`: {revision, frozen, frozen_at?,
     * requirements: [{requirement_id, level, code, title, check, source, applies, reason, status, version_index, checked_at?,
     * detail?}]}, with its ETag.
     * @param {any} connector @param {string} project @param {string} documentId @param {number} [revision]
     */
    async function containerRequirements(connector, project, documentId, revision) {
      const c = await requirementsOf(connector);
      return api(connector, c.url('containerRequirements', project, documentId) + (revision ? '?revision=' + encodeURIComponent(String(revision)) : ''), { withEtag: true });
    }
    /**
     * Say whether a requirement applies to a container's revision in WIP, under the container's If-Match (read now when not given);
     * one that does not apply needs a reason, which goes in the container's journal. 409 outside WIP.
     * @param {any} connector @param {string} project @param {string} documentId @param {string} requirementId @param {boolean} applies
     * @param {string} [reason] @param {string} [etag]
     */
    async function setRequirement(connector, project, documentId, requirementId, applies, reason, etag) {
      const c = await requirementsOf(connector);
      const match = etag || (await container(connector, project, documentId)).etag;
      const json = { applies: !!applies };
      if (reason) json.reason = String(reason).slice(0, 2000);
      return api(connector, c.url('containerRequirements', project, documentId) + '/' + encodeURIComponent(requirementId), { method: 'PUT', json, headers: { 'If-Match': match }, withEtag: true });
    }
    /** At most as long as Dataregium keeps a version's message (its phase 5.2). */
    const MESSAGE_MAX = 2000;
    /**
     * A version's message as Dataregium keeps it: no control characters but line breaks, no space at the ends, at most `max`
     * characters (MESSAGE_MAX unless the server says otherwise); '' when nothing is left. @param {any} text @param {number} [max]
     * @returns {string}
     */
    function versionMessage(text, max = MESSAGE_MAX) {
      return String(text || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '').trim().slice(0, max).trim();
    }
    /**
     * How long a version's message may be on this server: Dataregium's capability `git` says `max_message` (its phase 5.2); otherwise,
     * or when the capabilities cannot be read, MESSAGE_MAX. @param {any} connector @returns {Promise<number>}
     */
    async function messageMax(connector) {
      try {
        const caps = await capabilities(connector);
        const n = hasExtension(caps, 'git') ? Number(caps.extensions.git.max_message) : NaN;
        return Number.isInteger(n) && n > 0 && n <= 100000 ? n : MESSAGE_MAX;
      } catch (_e) { return MESSAGE_MAX; }
    }
    /**
     * The commit a version is in, when the server keeps a git history per project (Dataregium's version metadata `git_commit`, its
     * phase 5.2); null when it has none or the metadata cannot be read. @param {any} connector @param {string} documentId
     * @param {number} versionIndex @returns {Promise<string|null>}
     */
    async function gitCommit(connector, documentId, versionIndex) {
      try {
        const entry = (await versionMetadata(connector, documentId, versionIndex)).find((x) => x && x.name === 'git_commit');
        const value = entry ? String(Array.isArray(entry.value) ? entry.value[0] : entry.value) : '';
        return /^[0-9a-f]{7,64}$/i.test(value) ? value.toLowerCase() : null;
      } catch (_e) { return null; }
    }
    /**
     * The ids Dataregium's safety net moved in a stored version (version metadata `ifc_renumbered`, "old>new" for at most the first
     * 1000, and `ifc_renumbered_count` when there were more); null when the entry is missing, which means nothing was moved.
     * @param {any} connector @param {string} documentId @param {number} versionIndex
     * @returns {Promise<{pairs: string[], count: number}|null>}
     */
    async function renumbered(connector, documentId, versionIndex) { return renumberedOf(await versionMetadata(connector, documentId, versionIndex)); }
    /** The moved ids in a version's metadata (see renumbered). @param {any[]} metadata @returns {{pairs: string[], count: number}|null} */
    function renumberedOf(metadata) {
      const entry = metadata.find((x) => x && x.name === 'ifc_renumbered');
      const pairs = entry ? (Array.isArray(entry.value) ? entry.value : [entry.value]).map(String).filter((p) => /^\d+>\d+$/.test(p)) : [];
      if (!pairs.length) return null;
      const counted = metadata.find((x) => x && x.name === 'ifc_renumbered_count');
      const n = counted ? Number(Array.isArray(counted.value) ? counted.value[0] : counted.value) : NaN;
      return { pairs, count: Number.isFinite(n) && n > pairs.length ? Math.floor(n) : pairs.length };
    }
    /**
     * What a merged version's metadata says of the files' text under Dataregium's ifc3way engine: `ifc_merge_encodings`, one JSON
     * object per input {side, encoding, certain, mixed, replaced}, and `ifc_merge_reencoded`, the strings written in another form.
     * Only the sides worth a word are kept (not ASCII or UTF-8, a guess, mixed, or bytes lost), as data/ifc-merge.reading does;
     * null when the metadata has neither. @param {any[]} metadata
     * @returns {{sides: {side: string, encoding: string, certain: boolean, mixed: boolean, replaced: number}[], reencoded: number, lost: number}|null}
     */
    function readingOf(metadata) {
      const list = metadata || [];
      const enc = list.find((x) => x && x.name === 'ifc_merge_encodings');
      const re = list.find((x) => x && x.name === 'ifc_merge_reencoded');
      if (!enc && !re) return null;
      const values = enc ? (Array.isArray(enc.value) ? enc.value : [enc.value]) : [];
      const sides = [];
      for (const v of values) {
        let o = null;
        try { o = typeof v === 'string' ? JSON.parse(v) : v; } catch (_e) { o = null; }
        if (!o || typeof o !== 'object' || !['base', 'ours', 'theirs'].includes(o.side)) continue;
        const x = { side: o.side, encoding: String(o.encoding || ''), certain: o.certain !== false, mixed: !!o.mixed, replaced: Math.max(0, Math.floor(Number(o.replaced) || 0)) };
        if ((x.encoding && !/^(ascii|utf-8)$/i.test(x.encoding)) || !x.certain || x.mixed || x.replaced > 0) sides.push(x);
      }
      const n = re ? Number(Array.isArray(re.value) ? re.value[0] : re.value) : 0;
      const reencoded = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      return { sides, reencoded, lost: sides.reduce((s, x) => s + x.replaced, 0) };
    }
    /**
     * What a merged version's metadata says of the alignment and the settled owner-history conflicts (Dataregium's B-102 and its
     * 0.4.0, SA-259, SA-265): `ifc_merge_aligned`, one JSON object {pairs: {globalId, references, loose}, unpaired: {base, side},
     * blocked: {base, side}}, present only when an upload written anew was aligned to its base before the merge, and
     * `ifc_merge_resolved`, the number of owner-history conflicts the merge settled for the latest version; null when neither.
     * @param {any[]} metadata
     * @returns {{aligned: {paired: number, unpaired: number, blocked: number}|null, resolved: number}|null}
     */
    function alignmentOf(metadata) {
      const list = metadata || [];
      const one = (name) => { const x = list.find((m) => m && m.name === name); return x ? (Array.isArray(x.value) ? x.value[0] : x.value) : undefined; };
      const count = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
      let aligned = null;
      const raw = one('ifc_merge_aligned');
      if (raw !== undefined) {
        let o = null;
        try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (_e) { o = null; }
        if (o && typeof o === 'object') {
          const sum = (g) => (g && typeof g === 'object' ? Object.values(g).reduce((s, v) => s + count(v), 0) : 0);
          aligned = { paired: sum(o.pairs), unpaired: sum(o.unpaired), blocked: sum(o.blocked) };
        }
      }
      const resolved = count(one('ifc_merge_resolved'));
      return aligned || resolved ? { aligned, resolved } : null;
    }
    /**
     * The merge engine the server says it runs (`extensions.git.merge_engine`): 'ifcmerge', 'ifc3way', or '' when it does not say.
     * @param {any} caps
     */
    function mergeEngine(caps) {
      const g = caps && caps.extensions && caps.extensions.git;
      const e = g && typeof g.merge_engine === 'string' ? g.merge_engine : '';
      return e === 'ifcmerge' || e === 'ifc3way' ? e : '';
    }
    /**
     * Whether the server merges an upload built on an older version with the latest itself (Dataregium's `extensions.git.ifcmerge`,
     * its phase 5.3); false when it does not say, or the capabilities cannot be read. @param {any} connector
     */
    async function mergesUploads(connector) {
      const caps = await capabilities(connector).catch(() => null);
      const g = caps && caps.extensions && caps.extensions.git;
      return !!(g && g.enabled !== false && g.ifcmerge === true);
    }
    /**
     * The version an upload was merged with, when Dataregium's ifcmerge took in what came between its base and the latest (version
     * metadata `merged_with_version_index`, its phase 5.3); null when it was not merged. @param {any[]} metadata
     * @returns {{withVersion: number}|null}
     */
    function mergedOf(metadata) {
      const entry = (metadata || []).find((x) => x && x.name === 'merged_with_version_index');
      const n = entry ? Number(Array.isArray(entry.value) ? entry.value[0] : entry.value) : NaN;
      return Number.isInteger(n) && n > 0 ? { withVersion: n } : null;
    }
    /**
     * The file of the version a dataset was fetched as (`source.cde`: its document and version index), from the source's own server:
     * the base a change proposal is made against (decision F123 a). The app keeps no copy of it, since each step on a model replaces
     * the model's file. The address is built from the Documents API's path, never taken from elsewhere, so the token goes nowhere else.
     * @param {any} connector @param {{documentId?: string, versionIndex?: any}} cde @returns {Promise<Uint8Array>}
     */
    async function baseFile(connector, cde) {
      if (!cde || !cde.documentId || !(Number(cde.versionIndex) >= 1)) throw new Error(t('opencde.err.noreference'));
      const got = await binary(connector, `${versionPath(String(cde.documentId), Number(cde.versionIndex))}/download`, '*/*');
      return new Uint8Array(got.buffer);
    }
    /** Whether the server takes change proposals (Dataregium's capability `ifc_changes`). @param {any} connector @returns {Promise<boolean>} */
    async function takesChanges(connector) {
      try { return hasExtension(await capabilities(connector), 'ifc_changes'); } catch (_e) { return false; }
    }
    /**
     * Where a version's file is fetched from: the server's own link when it is on the source's server, so that the token goes nowhere
     * else, otherwise the Documents API's path. @param {any} connector @param {any} version a DocumentVersion @returns {string}
     */
    function versionReference(connector, version) {
      const link = version.links && version.links.document_version_download ? version.links.document_version_download.url : '';
      return ownUrl(connector, link, `${versionPath(String(version.document_id), Number(version.version_index))}/download`);
    }
    /**
     * The stored version of a model that went up as a new version and came back renumbered or merged: its file becomes the dataset's model,
     * as an undoable step (data/ifc-ops `ifc_stored`) in the history but not in the recipe, so that the next change and the next
     * version build on the ids the server keeps; the dataset then points at that version, and its facts take the version's highest id.
     * @param {any} connector @param {string} datasetId @param {any} version the DocumentVersion with `renumbered`
     * @returns {Promise<any>} the dataset
     */
    async function adoptStored(connector, datasetId, version) {
      const datasets = D.require('data/datasets');
      const meta = await datasets.get(datasetId);
      const cde = meta && meta.source && meta.source.cde;
      if (!cde) throw new Error(t('opencde.err.noreference'));
      const reference = versionReference(connector, version);
      const fileName = (version.file_description && version.file_description.name) || (meta.model && meta.model.file) || 'model.ifc';
      const file = await downloadFile(connector, { reference, filename: fileName });
      const count = version.renumbered ? version.renumbered.count : 0;
      const label = String(version.version_number || version.version_index);
      const description = version.merged ? t('cde.stored.merged.log', { version: label, other: String(version.merged.withVersion) }) : t('cde.stored.log', { n: count, version: label });
      D.require('data/ifc-ops').hold(datasetId, new Uint8Array(await file.arrayBuffer()), fileName);
      await D.require('data/recipes').apply(datasetId, 'ifc_stored', { version: Number(version.version_index), renumbered: count }, { logAction: 'refresh', description });
      const next = Object.assign({}, cde, { documentId: String(version.document_id), versionIndex: Number(version.version_index), reference, fetchedAt: new Date().toISOString() });
      await datasets.updateMeta(datasetId, { source: Object.assign({}, meta.source, { cde: next }) });
      await seedStepIds(connector, datasetId, String(version.document_id), Number(version.version_index));
      return datasets.get(datasetId);
    }
    /**
     * Dataregium's precheck (OB-28): the server checks an IFC file against the schema, buildingSMART's rules and the project's IDS
     * without making it a version. The report has the form of a version's validation report with `status` pending, passed, warnings,
     * issues or unknown; this polls until it is done. Null when the server has no precheck.
     * @param {any} connector @param {string} projectId @param {Uint8Array|ArrayBuffer} bytes @param {string} fileName
     * @param {{signal?: AbortSignal, pollMs?: number, timeoutMs?: number, onStatus?: (status: string) => void}} [options]
     */
    async function precheck(connector, projectId, bytes, fileName, options = {}) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_precheck')) return null;
      const path = String(caps.extensions.ifc_precheck.url || '/documents/1.0/projects/{project_id}/ifc-precheck').replace('{project_id}', encode(projectId));
      const safe = String(fileName || 'model.ifc').replace(/["\\\r\n]/g, '_');
      let report = await api(connector, path, { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${safe}"` }, signal: options.signal });
      const t0 = Date.now();
      while (report && report.status === 'pending' && report.url && Date.now() - t0 < (options.timeoutMs || 180000)) {
        if (options.onStatus) options.onStatus('pending');
        await new Promise((resolve) => setTimeout(resolve, options.pollMs || 2000));
        if (options.signal && options.signal.aborted) break;
        report = await api(connector, report.url, { signal: options.signal });
      }
      return report;
    }
    /**
     * Dataregium's change proposal (its OB-25/OB-26): a BCF topic whose bim_snippet is a change set of the type
     * DataregiumIfcChangeSet, held to the schema the capabilities name (`ifc_changes`). The snippet is uploaded after the topic;
     * when the server refuses it (400 with what is wrong) the topic is removed again. Null when the server has no `ifc_changes`.
     * @param {any} connector @param {string} projectId
     * With `ops` (the write tools' operations, `ai/write-tools.toWheel`) and a server whose capability names `ops_form`
     * "dataspatium-tools/1", the snippet also carries `ops_form` and `ops`, so that created elements, deletions and relationships
     * are part of the proposal; `changes` then may be empty.
     * @param {any} connector @param {string} projectId
     * @param {{title: string, description?: string, topicType?: string, changeSet: {base: any, provenance: any, changes: any[]}, ops?: any[]}} options
     * @returns {Promise<{topic: any, schemaUrl: string, snippetType: string, tried: boolean, proposalUrl: string|null, approveUrl: string|null, changeSet: any, opsForm: string|null}|null>}
     */
    async function proposeChanges(connector, projectId, options) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_changes')) return null;
      const ext = caps.extensions.ifc_changes;
      const schemaPath = String(ext.schema || '/documents/1.0/ifc-changes/schema');
      const schemaUrl = /^[a-z][a-z0-9+.-]*:/i.test(schemaPath) ? schemaPath : trimUrl(connector.baseUrl) + schemaPath;
      const changes = options.changeSet && Array.isArray(options.changeSet.changes) ? options.changeSet.changes : [];
      // A server that announces the write tools' own form takes their operations as well (decision F43 b, step 5): created
      // elements, deletions and relationships reach the proposal, and the server applies them to the base with the same code.
      const ops = ext.ops_form === OPS_FORM && Array.isArray(options.ops) && options.ops.length ? options.ops : null;
      if (!changes.length && !ops) throw new Error(t('opencde.err.changes.none'));
      const max = Number(ext.max_changes) || 10000;
      if (changes.length > max || (ops && ops.length > max)) throw new Error(t('opencde.err.changes.max', { n: String(max) }));
      const changeSet = ops ? Object.assign({}, options.changeSet, { ops_form: OPS_FORM, ops }) : options.changeSet;
      const snippetType = String(ext.snippet_type || 'DataregiumIfcChangeSet');
      const body = { title: String(options.title || '').trim() || snippetType, description: options.description || '', bim_snippet: { snippet_type: snippetType, is_external: false, reference: 'changes.json', reference_schema: schemaUrl } };
      if (options.topicType) body.topic_type = options.topicType;
      const topic = await createTopic(connector, projectId, body);
      try {
        await putChangeSet(connector, projectId, topic.guid, schemaUrl, changeSet);
      } catch (err) {
        await deleteTopic(connector, projectId, topic.guid).catch(() => {});
        throw err;
      }
      const fill = (template) => (template ? String(template).replace('{project_id}', encode(projectId)).replace('{topic_guid}', encode(topic.guid)) : null);
      const proposalUrl = fill(ext.proposal_url);
      return { topic, schemaUrl, snippetType, tried: !!ext.tried && !!proposalUrl, proposalUrl, approveUrl: fill(ext.approve_url), changeSet, opsForm: ops ? OPS_FORM : null };
    }
    /**
     * The change set of a proposal's topic, uploaded as its snippet; a new one replaces the server's trial (Dataregium's OB-26).
     * @param {any} connector @param {string} projectId @param {string} topicGuid @param {string} schemaUrl
     * @param {{base: any, provenance: any, changes: any[]}} changeSet
     */
    /**
     * Whether the signed-in person may propose changes in a project: Dataregium's floor is the role editor (its decision F35 a), which
     * the BCF project's `authorization.project_actions` shows as "createDocument" (contributor has only "createTopic"). True when the
     * server says nothing about it, so that an older server's own answer decides.
     * @param {any} connector @param {string} projectId @returns {Promise<boolean>}
     */
    async function canPropose(connector, projectId) {
      const project = await bcf(connector, `/projects/${encode(projectId)}`);
      const actions = project && project.authorization && Array.isArray(project.authorization.project_actions) ? project.authorization.project_actions : null;
      return actions === null ? true : actions.includes('createDocument');
    }
    /**
     * A project's AI policy on Dataregium (its decision F29 a): "local" (only a model on the person's own computer) or "cloud", read at
     * the capability's template `extensions.ai_policy.url` ({project_id}; also `extensions.mcp.ai_policy_url`), where an unknown or
     * missing value reads as local; the capability's default (local) when the endpoint fails; null when the server announces no
     * policy, so that only the app's own policy applies.
     * @param {any} connector @param {string} projectId @returns {Promise<'local'|'cloud'|null>}
     */
    async function aiPolicy(connector, projectId) {
      const caps = await capabilities(connector);
      const ext = (caps && caps.extensions) || {};
      const own = ext.ai_policy && ext.ai_policy.enabled !== false && ext.ai_policy.url ? ext.ai_policy : null;
      const mcp = ext.mcp && ext.mcp.ai_policy_url ? ext.mcp : null;
      if (!own && !mcp) return null;
      const url = own ? own.url : mcp.ai_policy_url;
      const fallback = (own ? own.default : mcp.default_ai_policy) === 'cloud' ? 'cloud' : 'local';
      try {
        const got = await api(connector, String(url).replace('{project_id}', encode(projectId)));
        return got && got.ai_policy === 'cloud' ? 'cloud' : 'local';
      } catch (err) {
        D.log('opencde', 'the AI policy could not be read', err);
        return fallback;
      }
    }
    /** The form of the write tools' operations a proposal can carry, when the server's capability names it (`ifc_changes.ops_form`). */
    const OPS_FORM = 'dataspatium-tools/1';
    /** OPS_FORM when the server takes the operations in a proposal, otherwise null. @param {any} connector */
    async function opsForm(connector) {
      const caps = await capabilities(connector);
      return hasExtension(caps, 'ifc_changes') && caps.extensions.ifc_changes.ops_form === OPS_FORM ? OPS_FORM : null;
    }
    const putChangeSet = (connector, projectId, topicGuid, schemaUrl, changeSet) => bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/snippet`, { method: 'PUT', body: JSON.stringify(Object.assign({ schema: schemaUrl }, changeSet)), headers: { 'Content-Type': 'application/json' } });
    /**
     * A manager makes a clean proposal the document's next version (Dataregium's OB-27): POST at the capability's approve_url. The
     * answer is the new version in the Documents API's form, with base_version_index, change_set_id, proposed_by and approved_by in its
     * metadata. 403 for other roles, 409 when the trial is not clean or was approved already. Against a stale base (OB-17 there) the
     * server tries the changes again on the latest version in the same call and approves against it when clean; when they collide with
     * what came between it answers 412 version_conflict with `conflicts`, keys like "#123.Name" or "<guid>/<path>.Name", or ["*"] when a
     * whole file was uploaded in between; the error carries them, and `conflictDetails` with the value in the base (`base`), in the
     * latest version (`theirs`) and in the proposal (`ours`) for each key the person decides (OB-19 d).
     * @param {any} connector @param {string} approveUrl from proposeChanges
     */
    const approveProposal = (connector, approveUrl) => api(connector, approveUrl, { method: 'POST' });
    /**
     * The change proposals the server holds against a document (Dataregium's list): one row per topic with a proposal against the
     * document, newest first: topic_guid, title, description, state (queued, running, clean, issues, failed, approved),
     * base_version_index, change_count, author, checked_at, version_index when approved, proposal_url and approve_url. The address is
     * the capability's template `ifc_changes.ifc_proposals_url` ({project_id}, {document_id}); null when the server has no list.
     * @param {any} connector @param {string} projectId @param {string} documentId
     * @returns {Promise<any[]|null>}
     */
    async function ifcProposals(connector, projectId, documentId) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_changes') || !caps.extensions.ifc_changes.ifc_proposals_url) return null;
      const url = String(caps.extensions.ifc_changes.ifc_proposals_url).replace('{project_id}', encode(projectId)).replace('{document_id}', encode(documentId));
      const got = await api(connector, url);
      return Array.isArray(got) ? got : (got && Array.isArray(got.proposals) ? got.proposals : []);
    }
    /**
     * The server's trial of a change proposal (Dataregium's OB-26): after the snippet is uploaded the server applies the changes to
     * the base version's file and checks the result. The report has state queued, running, clean, issues or failed, `applied` of
     * `change_count`, and `issues` in the form of the validation report (kind "proposal" for a change that could not be applied,
     * with the reason); this polls until the state is final. Null when the server does not try proposals.
     * @param {any} connector @param {string|null} proposalUrl from proposeChanges
     * @param {{signal?: AbortSignal, pollMs?: number, timeoutMs?: number, onStatus?: (state: string) => void}} [options]
     */
    async function proposalTrial(connector, proposalUrl, options = {}) {
      if (!proposalUrl) return null;
      const t0 = Date.now();
      let report = await api(connector, proposalUrl, { signal: options.signal });
      while (report && (report.state === 'queued' || report.state === 'running') && Date.now() - t0 < (options.timeoutMs || 180000)) {
        if (options.onStatus) options.onStatus(report.state);
        await new Promise((resolve) => setTimeout(resolve, options.pollMs || 2000));
        if (options.signal && options.signal.aborted) break;
        report = await api(connector, proposalUrl, { signal: options.signal });
      }
      return report;
    }
    /**
     * The change set a document version was approved from (Dataregium's OB-23): change_set_id (the topic), base, proposed_by,
     * approved_by and the changes in the change set's form. Null for a version uploaded as a whole file (404).
     * @param {any} connector @param {string} documentId @param {number} versionIndex
     */
    async function versionChanges(connector, documentId, versionIndex) {
      try {
        return await api(connector, `/documents/1.0/documents/${encode(documentId)}/versions/${encode(String(versionIndex))}/ifc-changes`);
      } catch (err) {
        if (err && err.status === 404) return null;
        throw err;
      }
    }
    /**
     * Dataregium's diff of two document versions (its OB-30): added (only in the other), removed (only in this one) and changed
     * elements by GlobalId with the attributes that differ (`path`, `old`, `new`), `same` unchanged rooted entities and `truncated`.
     * Null when the server has no `ifc_diff`; 400 for the same version or a file that is not IFC.
     * @param {any} connector @param {string} documentId @param {number} versionIndex @param {number} otherIndex
     * @param {{otherDocumentId?: string, signal?: AbortSignal}} [options]
     */
    async function versionDiff(connector, documentId, versionIndex, otherIndex, options = {}) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'ifc_diff')) return null;
      const path = String(caps.extensions.ifc_diff.url || '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}')
        .replace('{document_id}', encode(documentId)).replace('{version_index}', encode(String(versionIndex))).replace('{other_index}', encode(String(otherIndex)));
      const query = options.otherDocumentId ? '?other_document_id=' + encode(options.otherDocumentId) : '';
      return api(connector, path + query, { signal: options.signal });
    }
    // ---------------------------------------------------------------------------- the history in git (Dataregium's phase 5.5)
    const HISTORY = '/documents/1.0/documents/{document_id}/history';
    const COMMIT = '/documents/1.0/documents/{document_id}/versions/{version_index}/commit';
    const SIDES = '/documents/1.0/documents/{document_id}/ifc-diff?a={a}&b={b}';
    /** At most as many commits as Dataregium gives on a page of a history, and as many as it gives unasked. */
    const HISTORY_MAX = 500;
    const HISTORY_TOP = 100;
    const HISTORY_KINDS = ['version', 'upload', 'proposal', 'conflict'];
    const isCommit = (v) => typeof v === 'string' && /^[0-9a-f]{7,64}$/i.test(v);
    const intOrNull = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && v !== null && v !== '' ? Number(v) : null);
    /** Whether the server compares two sides that are each a version or a commit (`ifc_diff.sides_url`). @param {any} caps */
    const canSides = (caps) => hasExtension(caps, 'ifc_diff') && typeof caps.extensions.ifc_diff.sides_url === 'string';
    /** Whether the server lists a document's history and compares its points (`git.history_url` and `ifc_diff.sides_url`). @param {any} caps */
    const canHistory = (caps) => hasExtension(caps, 'git') && typeof caps.extensions.git.history_url === 'string' && canSides(caps);
    /**
     * A page of a document's history in its project's repository (Dataregium's phase 5.5): the commits that change the document's
     * file, newest first, each with `commit`, `parents`, `kind` (version, upload, proposal or conflict), `versionIndex`,
     * `baseVersionIndex`, `mergedWith`, `expiresAt` (a conflict's), `author` (a user name), `date` and `subject`. `top` is at most 500
     * (100 unless asked), `skip` where the page starts; `total` is the server's X-Total-Count and `more` whether it names a next page
     * (Link rel="next"), both only when there is more than the page. Null when the server keeps no history.
     * @param {any} connector @param {string} documentId @param {{top?: number, skip?: number, signal?: AbortSignal}} [options]
     * @returns {Promise<{entries: any[], total: number|null, more: boolean, top: number, skip: number}|null>}
     */
    async function history(connector, documentId, options = {}) {
      const caps = await capabilities(connector);
      if (!canHistory(caps)) return null;
      const top = Math.min(HISTORY_MAX, Math.max(1, Math.floor(Number(options.top) || HISTORY_TOP)));
      const skip = Math.max(0, Math.floor(Number(options.skip) || 0));
      const query = new URLSearchParams({ $top: String(top), $skip: String(skip) }).toString();
      const page = await api(connector, capPath(caps, 'git', 'history_url', HISTORY, { document_id: documentId }) + '?' + query, { page: true, signal: options.signal });
      const entries = (Array.isArray(page.data) ? page.data : []).filter((e) => e && isCommit(e.commit)).map((e) => ({
        commit: String(e.commit).toLowerCase(), parents: Array.isArray(e.parents) ? e.parents.filter(isCommit).map(String) : [],
        kind: HISTORY_KINDS.includes(e.kind) ? e.kind : 'upload', versionIndex: intOrNull(e.version_index), baseVersionIndex: intOrNull(e.base_version_index),
        mergedWith: intOrNull(e.merged_with_version_index), expiresAt: typeof e.expires_at === 'string' ? e.expires_at : null,
        author: String(e.author || ''), date: String(e.date || ''), subject: String(e.subject || '') }));
      return { entries, total: page.total, more: page.more, top, skip };
    }
    /**
     * The trailers of a commit's message (the last paragraph's "Name: value" lines, Dataregium's `Dataregium-` ones among them).
     * @param {any} message @returns {Array<{name: string, value: string}>}
     */
    function trailersOf(message) {
      const paragraphs = String(message || '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/);
      if (paragraphs.length < 2) return [];
      const lines = paragraphs[paragraphs.length - 1].split('\n');
      const out = [];
      for (const line of lines) {
        const m = /^([A-Za-z][A-Za-z0-9-]{0,63}):\s*(.*)$/.exec(line.trim());
        if (!m) return [];
        out.push({ name: m[1], value: m[2].slice(0, 200) });
      }
      return out;
    }
    /**
     * A version's commit in its project's repository (Dataregium's phase 5.5, `git.commit_url`): `commit`, `parents`, `author` and
     * `committer` (user names), `date`, the whole `message` with its trailers (`trailers`), `baseVersionIndex`, `mergedWith`,
     * `sideCommit` (the upload as it came, when the version merged one) and `proposalCommit` (the trial it was approved from). Null when
     * the server has no commits or the version none (404).
     * @param {any} connector @param {string} documentId @param {number} versionIndex
     */
    async function versionCommit(connector, documentId, versionIndex) {
      const caps = await capabilities(connector);
      if (!hasExtension(caps, 'git') || typeof caps.extensions.git.commit_url !== 'string') return null;
      let c = null;
      try { c = await api(connector, capPath(caps, 'git', 'commit_url', COMMIT, { document_id: documentId, version_index: versionIndex })); }
      catch (err) { if (err && err.status === 404) return null; throw err; }
      if (!c || !isCommit(c.commit)) return null;
      return { commit: String(c.commit).toLowerCase(), parents: Array.isArray(c.parents) ? c.parents.filter(isCommit).map(String) : [], author: String(c.author || ''), committer: String(c.committer || ''), date: String(c.date || ''),
        message: String(c.message || ''), subject: String(c.message || '').split('\n')[0], trailers: trailersOf(c.message), baseVersionIndex: intOrNull(c.base_version_index), mergedWith: intOrNull(c.merged_with_version_index),
        sideCommit: isCommit(c.side_commit) ? String(c.side_commit).toLowerCase() : null, proposalCommit: isCommit(c.proposal_commit) ? String(c.proposal_commit).toLowerCase() : null };
    }
    /**
     * Dataregium's diff of two sides of a document (its phase 5.5, `ifc_diff.sides_url`), each a version's index or a commit of its
     * history: what `b` has that `a` lacks (added), what it lacks (removed) and what differs, in the form of versionDiff. Null when the
     * server has no such diff; 404 when a side is not the document's, such as a conflict's branch after the server took it away.
     * @param {any} connector @param {string} documentId @param {number|string} a @param {number|string} b @param {{signal?: AbortSignal}} [options]
     */
    async function sidesDiff(connector, documentId, a, b, options = {}) {
      const caps = await capabilities(connector);
      if (!canSides(caps)) return null;
      return api(connector, capPath(caps, 'ifc_diff', 'sides_url', SIDES, { document_id: documentId, a, b }), { signal: options.signal });
    }
    /** Whether a conflict's branch is past the time the server keeps it. @param {string|null|undefined} expiresAt @param {number} [now] */
    function expired(expiresAt, now = Date.now()) {
      const at = Date.parse(String(expiresAt || ''));
      return Number.isFinite(at) && at <= now;
    }

    // ---------------------------------------------------------------------------- a whole file as a proposal (F204 a, F124 a)
    /** The snippet type of a whole file the server takes, or '' (Dataregium's `ifc_changes.file_snippet_type`). @param {any} caps */
    const fileSnippetType = (caps) => (hasExtension(caps, 'ifc_changes') && typeof caps.extensions.ifc_changes.file_snippet_type === 'string' ? caps.extensions.ifc_changes.file_snippet_type : '');
    /** Whether the server takes a whole IFC file as a change proposal. @param {any} connector @returns {Promise<boolean>} */
    async function takesFiles(connector) {
      try { return !!fileSnippetType(await capabilities(connector)); } catch (_e) { return false; }
    }
    /** The provenance as Dataregium keeps it in the snippet's query: no control characters, at most 200 characters; null when empty. */
    function provenanceValue(v) {
      const text = String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 200).trim();
      return text || null;
    }
    /** The specification of an IFC file's schema, for the snippet's reference_schema (BCF requires one). */
    const SCHEMA_URLS = { IFC2X3: 'https://standards.buildingsmart.org/IFC/RELEASE/IFC2x3/TC1/HTML/', IFC4: 'https://standards.buildingsmart.org/IFC/RELEASE/IFC4/ADD2_TC1/HTML/', IFC4X3: 'https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/' };
    /** The file's schema from its header (FILE_SCHEMA), and whether it is STEP at all. @param {Uint8Array} bytes */
    function stepHeader(bytes) {
      const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
      const head = new TextDecoder('latin1').decode(bytes.subarray(bom, Math.min(bytes.byteLength, 8192)));
      const step = /^\s*ISO-10303-21;/.test(head);
      const m = /FILE_SCHEMA\s*\(\s*\(\s*'([A-Za-z0-9_]+)'/i.exec(head);
      const name = m ? m[1].toUpperCase() : '';
      return { step, schema: name.startsWith('IFC4X3') ? 'IFC4X3' : name.startsWith('IFC4') ? 'IFC4' : name.startsWith('IFC2X3') ? 'IFC2X3' : '' };
    }
    /**
     * A whole IFC file as a change proposal (Dataregium's F204 a, the app's F124 a): a BCF topic whose bim_snippet is the topic's own
     * file ({snippet_type: DataregiumIfcFile, is_external: false, reference: the file's name}), the file uploaded with PUT …/snippet as
     * application/octet-stream with its name in Content-Disposition, on the base version in the query (`base_document_id`,
     * `base_version_index`) with `ai_model` and `tool_call` when given (at most 200 characters, no control characters); the server sets
     * the user and the time. The server tries it and a manager approves it as a change set. Refused before anything goes when it is not
     * STEP or larger than the server's `limits.max_upload_bytes`; a refused upload removes the topic again. Null when the server takes no
     * whole files. Only paths go to the server's own address, so the token goes nowhere else.
     * @param {any} connector @param {string} projectId
     * @param {{title: string, description?: string, topicType?: string|null, bytes: Uint8Array|ArrayBuffer, fileName?: string, base: {document_id: string, version_index: number}, aiModel?: string|null, toolCall?: string|null}} options
     * @returns {Promise<{topic: any, kind: 'file', snippetType: string, fileName: string, tried: boolean, proposalUrl: string|null, approveUrl: string|null}|null>}
     */
    async function proposeFile(connector, projectId, options) {
      const caps = await capabilities(connector);
      const snippetType = fileSnippetType(caps);
      if (!snippetType) return null;
      const ext = caps.extensions.ifc_changes;
      const bytes = options.bytes instanceof Uint8Array ? options.bytes : new Uint8Array(options.bytes);
      const header = stepHeader(bytes);
      if (!header.step) throw new Error(t('opencde.err.file.step'));
      const max = Number(caps.limits && caps.limits.max_upload_bytes) || 0;
      if (max > 0 && bytes.byteLength > max) throw new Error(t('cde.err.toolarge', { max: D.require('ui/i18n').formatBytes(max) }));
      if (!options.base || !options.base.document_id || !(Number(options.base.version_index) >= 1)) throw new Error(t('opencde.err.noreference'));
      const plain = String(options.fileName || 'proposal.ifc').replace(/["\\\r\n/]/g, '_').replace(/\.ifc$/i, '').slice(0, 120) || 'proposal';
      const fileName = plain + '.ifc';
      const body = { title: String(options.title || '').trim() || snippetType, description: options.description || '',
        bim_snippet: { snippet_type: snippetType, is_external: false, reference: fileName, reference_schema: SCHEMA_URLS[header.schema] || SCHEMA_URLS.IFC4 } };
      if (options.topicType) body.topic_type = options.topicType;
      const topic = await createTopic(connector, projectId, body);
      try {
        await putFile(connector, projectId, topic.guid, bytes, fileName, options);
      } catch (err) {
        await deleteTopic(connector, projectId, topic.guid).catch(() => {});
        throw err;
      }
      const fill = (template) => (template ? String(template).replace('{project_id}', encode(projectId)).replace('{topic_guid}', encode(topic.guid)) : null);
      const proposalUrl = fill(ext.proposal_url);
      return { topic, kind: 'file', snippetType, fileName, tried: !!ext.tried && !!proposalUrl, proposalUrl, approveUrl: fill(ext.approve_url) };
    }
    /**
     * The file of a whole-file proposal uploaded as its topic's snippet; a new one replaces the trial. @param {any} connector
     * @param {string} projectId @param {string} topicGuid @param {Uint8Array} bytes @param {string} fileName
     * @param {{base: {document_id: string, version_index: number}, aiModel?: string|null, toolCall?: string|null}} options
     */
    function putFile(connector, projectId, topicGuid, bytes, fileName, options) {
      const q = new URLSearchParams({ base_document_id: String(options.base.document_id), base_version_index: String(Number(options.base.version_index)) });
      const aiModel = provenanceValue(options.aiModel); if (aiModel) q.set('ai_model', aiModel);
      const toolCall = provenanceValue(options.toolCall); if (toolCall) q.set('tool_call', toolCall);
      return bcf(connector, `/projects/${encode(projectId)}/topics/${encode(topicGuid)}/snippet?${q.toString()}`, { method: 'PUT', body: bytes,
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}` } });
    }
    /**
     * Register this app as a client (Foundation API 2.2.3, RFC 7591) when the server allows it; the answer holds the client id
     * and, for a confidential client, the secret, which the caller keeps in api/secrets.
     * @param {string} baseUrl @param {{redirectUri: string, name?: string, bcfVersion?: string}} options
     */
    async function register(baseUrl, options) {
      const found = await discover(baseUrl, { bcfVersion: options.bcfVersion });
      if (!found.registrationUrl) throw new Error(t('opencde.err.noregistration'));
      const body = { client_name: options.name || 'Dataspatium', client_url: 'https://github.com/marwiss/Dataspatium', software_id: 'dataspatium', software_version: D.version, redirect_uris: [options.redirectUri], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'] };
      const res = await send(null, { url: found.registrationUrl, method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), retries: 0 });
      if (!res.ok) {
        // The server's error in the app's language when it has a code, its message otherwise, and the raw text only as a last resort.
        let refusal = null;
        try { refusal = JSON.parse(res.text); } catch (_err) { refusal = null; }
        const detail = describeError(refusal).text || String(res.text || '').replace(/\s+/g, ' ').slice(0, 160);
        throw new http.ApiError(t('opencde.err.registration', { detail }), { kind: 'http', status: res.status });
      }
      const data = JSON.parse(res.text);
      return { clientId: data.client_id, clientSecret: data.client_secret || '', found };
    }

    /** The project's files (BCF documents and Documents API files) as a table. */
    async function fetchFiles(connector, projectId) {
      if (bcfVersion(connector) === '2.1') {
        const files = await filesList(connector, projectId);
        return table(FILE_COLUMNS, files.map((f) => ({ filename: f.filename, ifc_project: f.ifcProject, date: f.date, reference: f.reference, source: f.source })), (r) => r);
      }
      const info = await filesInformation(connector, projectId);
      const rows = info.map((entry) => { const f = entry.file || {}; const source = (entry.display_information || []).find((d) => d.field_display_name === 'Source'); return { filename: f.filename, ifc_project: f.ifc_project, date: f.date, reference: f.reference, source: source ? source.field_value : null }; });
      return table(FILE_COLUMNS, rows, (r) => r);
    }

    // ---------------------------------------------------------------------------- Documents API
    /** Start a selection; the user picks on the server's page (popup) and the callback page reports back. */
    async function selectDocuments(connector, options = {}) {
      const redirect = options.redirectUri || redirectUri();
      if (!redirect) throw new Error(t('opencde.err.file'));
      const started = await api(connector, '/documents/1.0/select-documents', { method: 'POST', json: Object.assign({ callback: { url: redirect, expires_in: 600 } }, options.extensions ? { supported_file_extensions: options.extensions } : {}) });
      const callback = await (options.popup || popupFlow)(withLang(connector, started.select_documents_url), options.window);
      const q = new URL(callback).searchParams;
      if (q.get('user_cancelled_selection') === 'true') return null;
      const url = q.get('selected_documents_url');
      if (!url) throw new Error(t('opencde.err.callback'));
      return api(connector, url);
    }
    /** Download a DocumentVersion's file as a File (named as on the server). */
    async function downloadVersion(connector, version) {
      const buffer = await api(connector, version.links.document_version_download.url, { responseType: 'arraybuffer', headers: { Accept: '*/*' } });
      const name = (version.file_description && version.file_description.name) || version.title || 'document';
      return new File([buffer], name, { type: 'application/octet-stream' });
    }
    /** A readable description for a dataset's source. */
    function describe(connector, what, projectName) { return t('opencde.source', { host: hostOf(connector.baseUrl), what, project: projectName || '' }); }
    const FETCHERS = { topics: fetchTopics, comments: fetchComments, components: fetchComponents, events: fetchEvents, files: fetchFiles };
    /**
     * Fetch again what a dataset's source recorded (api/runner calls this for family 'opencde'). `ask: false` (a flow or a watch at
     * start): nothing may be asked, so the consents for the server's requests (API fetches and OpenCDE servers) must be kept for good,
     * or it fails unasked with a ConsentError that says how to allow them; signing in is never offered here either way.
     * @param {any} connector @param {any} source @param {{ask?: boolean}} [options]
     */
    async function refetch(connector, source, options = {}) {
      if (options.ask === false) for (const purpose of ['opencde', 'api']) await consent.require(purpose, { host: hostOf(connector.baseUrl), ask: false });
      const spec = (source && source.opencde) || {};
      // Administration lists (api/families/opencde-admin) record kind 'admin' and fetch again through their own module.
      if (spec.kind === 'admin' && D.has('api/families/opencde-admin')) return D.require('api/families/opencde-admin').refetch(connector, spec);
      const fetcher = FETCHERS[spec.kind];
      if (!fetcher || !spec.projectId) throw new Error(t('api.err.nosource'));
      const out = await fetcher(connector, spec.projectId);
      return Object.assign(out, { meta: {} });
    }

    const tables = { topics: topicsTable, comments: commentsTable, components: componentsTable, events: eventsTable };
    return { documentReferences, bcfDocument, oneTopic, jwks, typeLibraries, typeLibraryTypes, typeLibraryFile, typePreview, containersOf, containerTemplate, container, containerList, DECISION_OUTCOMES, decisionBody, revisionDecision, recordDecision, elementStatus, addElementStatus, searchParams, searching, lockContainer, unlockContainer, lockOf, createContainer, containerVersion, updateContainer, transitionContainer, uploadParts, informationModels, informationModel, createModel, updateModel, modelMember, deleteModel, modelJournal, informationRequirements, createRequirement, requirement, updateRequirement, retireRequirement, organisations, projectOrganisation, containerRequirements, setRequirement, handover, closeProject, assetInformation, assetEntry, serverPage, readingOf, alignmentOf, mergeEngine, mergesUploads, history, trailersOf, versionCommit, sidesDiff, canSides, canHistory, expired, HISTORY_MAX, HISTORY_TOP, takesFiles, fileSnippetType, provenanceValue, proposeFile, putFile, addDeployed, ifcProposals, opsForm, OPS_FORM, canPropose, aiPolicy, canGeometry, ifcGeometry, ifcQuery, ifcQueryNames, canClash, serverClash, serverClashTopics, canMerge, mergeReport, merge, prepareMerge, untilOver, ownUrl, versionReference, publication, canPublish, publish, publicationFile, canRevert, revert, projectIds, idsRequirementsOf, latestFile, putRequirementIds, requirementIdsFile, dispositionOf, proposeUnreachable, FAMILY, BCF_VERSIONS, bcfVersion, bcfBase, bcfVersionsOf, setBcfVersion, hasDocuments, hasBcf, allTopics, viewpointFor, isOpenCde, discover, capabilities, hasExtension, graphStore, graphStoreOf, describeError, describeOAuthError, ensureAuthUrls, redirectUri, cancelPopup, popupPending, listenCallback, openLoginWindow, binary, filesList, rights, downloadFile, importFile, seedStepIds, documentVersions, newerVersion, versionMetadata, validationReport, createTopic, updateTopic, deleteTopic, createComment, updateComment, createViewpoint, deleteViewpoint, uploadBcfDocument, bcfDocumentUrl, uploadDocument, versionMessage, MESSAGE_MAX, messageMax, gitCommit, renumbered, mergedOf, adoptStored, baseFile, takesChanges, precheck, proposeChanges, putChangeSet, proposalTrial, approveProposal, versionChanges, versionDiff, register, tables, login, resumeStart, manualStart, manualFinish, signedIn, ensureToken, tokenFor, sameServer, logout, api, currentUser, projects, extensions, topics, comments, viewpoints, topicEvents, bcfDocuments, filesInformation, fetchTopics, fetchComments, fetchComponents, fetchEvents, fetchFiles, FETCHERS, refetch, selectDocuments, downloadVersion, topicsTable, commentsTable, componentsTable, eventsTable, parseCallback, verifier, challenge, describe, hostOf, SCOPES, CALLBACK_PAGE, popupFlow, CALLBACK_CHANNEL, CALLBACK_KEY, CLOSED_GRACE, createDocumentReference,
      topicMay, projectMay, topicFiles, filesBody, setTopicFiles, modelFile, linkTopic, attachDocument, identity };
  });
})();
