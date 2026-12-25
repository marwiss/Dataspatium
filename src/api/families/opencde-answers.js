// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an OpenCDE server's first answers mean, for servers that answer otherwise than expected (P-925): the same version of an API
 * listed twice, any version of the Foundation API, answers the browser may not read, JSON that does not hold, and sign-in addresses
 * on other hosts. Nothing is guessed or repaired: a problem says which address answered wrongly, and the person may type the version
 * and the addresses (api/families/opencde setAddresses). A sign-in and its token go only to https, or to this computer, and to
 * another host than the source's own only after a consent for that host (F103 a).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-answers', ['api/http', 'platform/consent'], (http, consent) => {
    const t = (k, p) => D.t(k, p);
    /** Where a sign-in ends when the app is opened from a folder: the person copies the address from there. */
    const MANUAL_REDIRECT = 'http://127.0.0.1/dataspatium-callback';
    const parse = (url) => { try { return new URL(String(url || '').trim()); } catch (_e) { return null; } };
    const isLoopback = (name) => name === 'localhost' || name.endsWith('.localhost') || name === '[::1]' || /^127(\.\d{1,3}){3}$/.test(name);
    /** The machine of an address; the names of this computer are one. */
    const machine = (u) => (isLoopback(u.hostname) ? 'localhost' : u.hostname);

    // ---------------------------------------------------------------------------- versions
    /** Major and minor of a version as a server writes it ("3.0", "v2.1", "1.0-beta"), or ''. @param {any} id */
    function numberOf(id) {
      const m = /^v?(\d+)(?:\.(\d+))?/i.exec(String(id === undefined || id === null ? '' : id).trim());
      return m ? `${Number(m[1])}.${Number(m[2] || 0)}` : '';
    }
    const byNumber = (a, b) => { const [a1, a2] = a.split('.').map(Number); const [b1, b2] = b.split('.').map(Number); return b1 - a1 || b2 - a2; };
    const isPreview = (id) => /[a-z]/i.test(String(id).trim().replace(/^v/i, ''));
    /**
     * The versions of each API, newest first and each once. Of the same version listed twice the finished one goes before a preview,
     * then the one whose address is on the server's own machine, then the first.
     * @param {any} answer the body of /foundation/versions or /bcf/versions @param {string} base
     * @returns {Record<string, Array<{number: string, id: string, api_base_url?: string}>>}
     */
    function versionsOf(answer, base) {
      const list = Array.isArray(answer) ? answer : answer && Array.isArray(answer.versions) ? answer.versions : [];
      const home = parse(base);
      const rank = (e) => { const at = e.api_base_url ? parse(e.api_base_url) : home; return (isPreview(e.id) ? 2 : 0) + (at && home && machine(at) === machine(home) ? 0 : 1); };
      /** @type {Record<string, any[]>} */
      const out = {};
      for (const v of list) {
        const number = v && typeof v === 'object' ? numberOf(v.version_id) : '';
        if (!number) continue;
        const api = String(v.api_id || 'bcf').toLowerCase();
        const entry = { number, id: String(v.version_id).trim(), api_base_url: typeof v.api_base_url === 'string' ? v.api_base_url : undefined };
        const known = out[api] || (out[api] = []);
        const at = known.findIndex((e) => e.number === number);
        if (at < 0) known.push(entry); else if (rank(entry) < rank(known[at])) known[at] = entry;
      }
      for (const api of Object.keys(out)) out[api].sort((a, b) => byNumber(a.number, b.number));
      return out;
    }

    // ---------------------------------------------------------------------------- what went wrong
    /** Whether an answer was meant as JSON but does not hold; a web page in its place says only that nothing is there. @param {any} err */
    const isBroken = (err) => !!(err && err.kind === 'parse' && err.broken);
    /**
     * An error with its problem ({reason, url, host}), which the source keeps so that its view can say it again and offer the fields.
     * @param {'unreadable'|'json'|'versions'|'login'|'https'} reason @param {string} url @param {any} [cause]
     */
    function problem(reason, url, cause) {
      const host = http.hostOf(url);
      const err = new http.ApiError(t('opencde.problem.' + reason, { url, host }), { kind: (cause && cause.kind) || 'parse', status: cause && cause.status, url, cause });
      return Object.assign(err, { problem: { reason, url, host } });
    }
    /** A first question that failed, told as what it means for the person; a fault of the moment (5xx, a limit) is left as it was. @param {any} err @param {string} url */
    function explain(err, url) {
      if (err && err.problem) return err;
      if (isBroken(err)) return problem('json', url, err);
      // A bridge that could not fetch says why itself.
      if (err && err.kind === 'network') return err.code === 'bridge' ? Object.assign(err, { problem: { reason: 'unreadable', url, host: http.hostOf(url) } }) : problem('unreadable', url, err);
      if (err && (err.kind === 'parse' || err.status === 404)) return problem('versions', url, err);
      return err;
    }
    /** The kept problem in the language of now. @param {any} kept */
    const textOf = (kept) => t('opencde.problem.' + kept.reason, { url: kept.url, host: kept.host });

    // ---------------------------------------------------------------------------- where a sign-in may go
    /** Whether a sign-in may go to the address: https, or this computer (and the tests' own scheme, which never leaves the page). @param {any} url */
    function isSafe(url) {
      const u = parse(url);
      if (!u || u.username || u.password) return false;
      return (u.protocol === 'https:' && !!u.hostname) || u.protocol === 'dataspatium-asset:' || (u.protocol === 'http:' && isLoopback(u.hostname));
    }
    /** The address, or the error that says why no sign-in goes there. @param {any} url @returns {string} */
    function safe(url) {
      if (!isSafe(url)) throw problem('https', String(url || ''));
      return String(url).trim();
    }
    /** Hosts allowed in this page's session, also by a yes that is not kept. */
    const allowed = new Set();
    consent.subscribe((purpose, value, host) => { if (purpose === 'opencde' && value !== 'granted') { if (host) allowed.delete(host); else allowed.clear(); } });
    const hostKey = (url) => { const u = parse(url); return u ? u.host.toLowerCase() : ''; };
    /** Whether an address is on another machine than the source's own. @param {string} base @param {any} url */
    function isForeign(base, url) { const a = parse(base); const b = parse(url); return !!(a && b && b.host && machine(a) !== machine(b)); }
    /** The hosts beside the server's own that its answers, or the person, named for the sign-in and the APIs. @param {any} connector */
    function namedHosts(connector) {
      const auth = (connector && connector.auth) || {}; const family = (connector && connector.family) || {};
      const urls = [auth.authUrl, auth.tokenUrl, auth.revocationUrl, ...Object.values(family.bcfBases || {}), ...Object.values(family.bases || {})];
      return Array.from(new Set(urls.filter((u) => isForeign(connector && connector.baseUrl, u)).map(hostKey)));
    }
    /** Whether a sign-in would have to ask about a host first. @param {any} connector */
    const unasked = (connector) => namedHosts(connector).some((h) => !allowed.has(h));
    /**
     * Make sure the hosts may be reached: one question names those not answered before. With `ask: false` only what is allowed counts.
     * @param {string} baseUrl @param {string[]} hosts @param {{ask?: boolean}} [options]
     */
    async function allow(baseUrl, hosts, options = {}) {
      const open = hosts.filter((h) => !allowed.has(h));
      if (!open.length) return;
      const yes = await consent.allowHosts('opencde', open, { ask: options.ask, label: t('opencde.hosts.named', { host: http.hostOf(baseUrl) }) });
      for (const h of open) if (yes.has(h)) allowed.add(h);
      const refused = open.filter((h) => !allowed.has(h));
      if (refused.length) throw new http.ApiError(t('opencde.err.hosts', { host: http.hostOf(baseUrl), hosts: refused.join(', ') }), { kind: 'consent' });
    }
    /** Take up the answers kept for a source's hosts, without asking, so that its sign-in window can open at the click. @param {any} connector */
    const recall = (connector) => allow(connector.baseUrl, namedHosts(connector), { ask: false }).catch(() => {});
    /** Before a sign-in: its addresses are safe, and their hosts allowed. @param {any} connector */
    async function allowSignIn(connector) {
      safe(connector.auth.authUrl); safe(connector.auth.tokenUrl);
      await allow(connector.baseUrl, namedHosts(connector));
    }
    /** Before a request of a source: a host the server named must have been allowed; nothing is asked here. @param {any} connector @param {string} url */
    async function allowRequest(connector, url) {
      const host = hostKey(url);
      if (isForeign(connector.baseUrl, url) && namedHosts(connector).includes(host)) await allow(connector.baseUrl, [host], { ask: false });
    }
    /** Before a request to an address that a server's answer named and no source holds yet. @param {string} base @param {string} url */
    async function allowAddress(base, url) { safe(url); if (isForeign(base, url)) await allow(base, [hostKey(url)]); }

    /** What to ask the vendor for, as lines to read and copy. @param {string|null} redirect the app's redirect address, null when opened from a folder */
    function vendorRequest(redirect) {
      const lines = [t('opencde.vendor.client'), t('opencde.vendor.pkce'), t('opencde.vendor.redirect', { url: redirect || MANUAL_REDIRECT }), t('opencde.vendor.addresses')];
      if (redirect) lines.push(t('opencde.vendor.cors', { origin: new URL(redirect).origin })); else lines.push(t('opencde.vendor.cors.file'));
      return lines;
    }
    return { MANUAL_REDIRECT, isLoopback, numberOf, versionsOf, isBroken, problem, explain, textOf, isSafe, safe, isForeign, namedHosts, unasked, allow, recall, allowSignIn, allowRequest, allowAddress, vendorRequest };
  });
})();
