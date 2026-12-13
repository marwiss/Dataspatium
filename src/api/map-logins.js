// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Logins for map services (PLAN 27 b): a WMS, WMTS or tile service that wants a user name and password (Basic) or a token (Bearer),
 * such as Lantmäteriet's cache service under an agreement or a municipality's own service. A login belongs to one host and is kept
 * as other keys are (api/secrets: for the session, or encrypted with a passphrase), under `maplogin:<host>`. It is sent only to
 * its own host, only over https (http only to the computer itself), never across a redirect, and never in an address; the
 * consent per host for "basemaps" is asked as before, by viz/leaflet. A picture of the map is fetched with the header and shown
 * from a blob, so the map's canvas stays clean for export.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/map-logins', ['api/secrets'], (secrets) => {
    const PREFIX = 'maplogin:';
    /** The two kinds of login a map service takes. */
    const SCHEMES = ['basic', 'bearer'];
    const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/i;

    /** A service address's URL, its template's placeholders filled, or null. @param {string} url */
    function parse(url) {
      try { return new URL(String(url || '').replace(/\{[a-z-]+\}/gi, '0')); } catch (_err) { return null; }
    }
    /** The host (with its port) a login belongs to, lower case, or '' for an address that is not http(s). @param {string} url */
    function hostOf(url) {
      const u = parse(url);
      return u && /^https?:$/.test(u.protocol) ? u.host.toLowerCase() : '';
    }
    /** Whether a login may go to the address: https, or http to the computer itself. @param {string} url */
    function safe(url) {
      const u = parse(url);
      return !!u && (u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL.test(u.hostname)));
    }
    const idOf = (host) => PREFIX + String(host).toLowerCase();
    /** The login kept for a host, or null. @param {string} host @returns {{scheme: string, username?: string, password?: string, token?: string}|null} */
    function get(host) {
      const v = host ? secrets.get(idOf(host)) : null;
      return v && SCHEMES.includes(v.scheme) ? /** @type {any} */ (v) : null;
    }
    /**
     * The login's values checked: Basic needs a user name and a password, Bearer a token; nothing else is kept.
     * @param {{scheme?: string, username?: string, password?: string, token?: string}} values
     */
    function clean(values) {
      const scheme = String(values.scheme || '').toLowerCase();
      if (!SCHEMES.includes(scheme)) throw new Error(D.t('map.login.err.scheme'));
      if (scheme === 'basic') {
        const username = String(values.username || '').trim(); const password = String(values.password || '');
        if (!username || !password) throw new Error(D.t('map.login.err.basic'));
        if (username.includes(':')) throw new Error(D.t('map.login.err.colon'));
        return { scheme, username, password };
      }
      const token = String(values.token || '').trim();
      if (!token || /\s/.test(token)) throw new Error(D.t('map.login.err.token'));
      return { scheme, token };
    }
    /** Keep a login for this session. @param {string} host @param {any} values */
    function set(host, values) { if (!host) throw new Error(D.t('map.login.err.host')); secrets.set(idOf(host), clean(values)); }
    /** Keep a login encrypted with a passphrase, and for this session. @param {string} host @param {any} values @param {string} passphrase */
    async function persist(host, values, passphrase) { if (!host) throw new Error(D.t('map.login.err.host')); await secrets.persist(idOf(host), clean(values), passphrase); }
    /** Forget a host's login, kept or not. @param {string} host */
    async function forget(host) { await secrets.forget(idOf(host)); }
    /** Whether the host's login is kept encrypted. @param {string} host */
    async function isPersisted(host) { return secrets.isPersisted(idOf(host)); }
    /** The hosts with a login kept encrypted, whether unlocked or not. @returns {Promise<string[]>} */
    async function persistedHosts() { return (await secrets.persistedIds()).filter((id) => id.startsWith(PREFIX)).map((id) => id.slice(PREFIX.length)); }

    /** @type {Set<(host: string, status: number) => void>} */
    const listeners = new Set();
    /** Listen for a host that refused its login (401 or 403 for a picture of the map). @param {(host: string, status: number, via?: string) => void} fn `via` for tiles that sign in through an OpenCDE source @returns {() => void} the end of listening */
    function onRefused(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; }
    function tell(host, status, via) { for (const fn of listeners) { try { fn(host, status, via); } catch (err) { console.error(err); } } }
    /** Tell those who listen that an address's host refused (401, 403): a vector tile of viz/ol (PLAN 0 d). @param {string} url @param {number} status @param {string} [via] */
    function refused(url, status, via) { const u = parse(url); tell((u && u.host) || String(url), status, via); }
    /** UTF-8 in base64, as Basic takes a user name and a password with letters outside ASCII. @param {string} text */
    const base64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));
    /**
     * The Authorization header for an address, or null: only for the host the login belongs to, and only where it may go (`safe`).
     * @param {string} url
     */
    function headerFor(url) {
      if (!safe(url)) return null;
      const v = get(hostOf(url));
      if (!v) return null;
      return v.scheme === 'basic' ? 'Basic ' + base64(`${v.username}:${v.password}`) : 'Bearer ' + v.token;
    }
    /**
     * fetch with the host's login when it has one: no cookies, no referrer, and a redirect refused, so that the header never
     * reaches another host. Without a login it is a plain fetch.
     * @param {string} url @param {RequestInit} [init] @returns {Promise<Response>}
     */
    function fetchWith(url, init = {}) {
      const header = headerFor(url);
      if (!header) return globalThis.fetch(url, init);
      const headers = new Headers(init.headers || {});
      headers.set('Authorization', header);
      return globalThis.fetch(url, Object.assign({}, init, { headers, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }));
    }
    /**
     * fetch for a map service that signs in through an OpenCDE source (`via`, the source's id: a CDE project's geodata and its
     * vector tiles, PLAN 0 d): the source's own token, from api/families/opencde's tokenFor, which gives it only for an address on
     * that source's server (whose address the person signed in to) and under the consent for it. Like fetchWith: no cookies, no
     * referrer, no redirect, never in the address.
     * @param {string} via @param {string} url @param {RequestInit} [init] @returns {Promise<Response>}
     */
    async function fetchVia(via, url, init = {}) {
      const token = await D.ensure(['families'], () => D.require('api/families/opencde').tokenFor({ name: '', auth: { via: String(via) } }, url));
      const headers = new Headers(init.headers || {});
      headers.set('Authorization', 'Bearer ' + token);
      return globalThis.fetch(url, Object.assign({}, init, { headers, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }));
    }
    /**
     * An OpenLayers load function for an image (ImageWMS) or a tile (XYZ, WMTS): a picture of a host with a login is fetched with
     * it and shown from a blob; any other picture is loaded as OpenLayers does. A refusal (401, 403) is told to those who listen
     * (`onRefused`) with the host, once per host and map, and the picture fails.
     * @returns {(item: any, src: string) => void}
     */
    function loader() {
      const told = new Set();
      return (item, src) => {
        const img = item.getImage();
        if (!headerFor(src)) { img.src = src; return; }
        fetchWith(src).then(async (res) => {
          if (!res.ok) {
            const host = hostOf(src);
            if ((res.status === 401 || res.status === 403) && !told.has(host)) { told.add(host); tell(host, res.status); }
            throw new Error('HTTP ' + res.status);
          }
          const url = URL.createObjectURL(await res.blob());
          const done = () => URL.revokeObjectURL(url);
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          img.src = url;
        // OpenLayers listens for the picture's error, for a tile as for an image.
        }).catch(() => img.dispatchEvent(new Event('error')));
      };
    }
    return { PREFIX, SCHEMES, hostOf, safe, get, set, persist, forget, isPersisted, persistedHosts, headerFor, fetchWith, fetchVia, loader, onRefused, refused };
  });
})();
