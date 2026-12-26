// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Signing in on a Dataregium on the own computer from the app opened as a file (P-2983). A file has no address a server can send the
 * browser back to, so the server's own page `/return-to-file` takes the answer, asks the person, and hands it to the window that opened
 * it. The code goes through a MessagePort: the app's first answer says no more than that it is here, and is sent to the server's origin alone.
 *
 * What the app trusts: only messages from the very window it opened, whose origin is the return page's; then only the port it made
 * itself; the address must be the return page's with the state of this sign-in, and it is taken once. PKCE applies as in every sign-in.
 * Nothing that passes here is logged or put in an error.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-file-return', ['api/families/opencde-answers'], (answers) => {
    const t = (k, p) => D.t(k, p);
    const EXTENSION = 'file_return';
    const parse = (url, base) => { try { return new URL(String(url || '').trim(), base); } catch (_e) { return null; } };
    /** How long the server's page has, from its hello, to hand over the answer; it waits as long for the app. */
    const HANDOVER = 10000;
    /** How often it is looked whether the window is closed. The person must see it closed twice: the page's last message may be on its way. */
    const LOOK = 500;

    /** Whether a source could be signed in to this way at all: the app opened as a file, and the server on this computer. @param {any} connector */
    function possible(connector) {
      const u = parse(connector && connector.baseUrl);
      return api.protocol() === 'file:' && !!u && /^https?:$/.test(u.protocol) && answers.isLoopback(u.hostname);
    }
    /**
     * The address of the server's return page, or '' when it has none for this app. It is on the server's public address, which must be
     * this computer at the port the source has; a page anywhere else is never used.
     * @param {any} connector @param {any} caps what /.well-known/dataregium says
     */
    function pageOf(connector, caps) {
      const said = caps && caps.extensions && caps.extensions[EXTENSION];
      if (!possible(connector) || !said || said.enabled !== true || typeof said.url !== 'string' || !said.url) return '';
      const own = /** @type {URL} */ (parse(connector.baseUrl));
      const here = (u) => !!u && u.protocol === own.protocol && u.port === own.port && answers.isLoopback(u.hostname) && !u.username && !u.password;
      const named = parse(caps.server && caps.server.public_url);
      const base = String((here(named) ? named : own)).replace(/\/*$/, '/');
      const page = /^\//.test(said.url) ? parse(said.url.replace(/^\/+/, ''), base) : parse(said.url, base);
      return page && here(page) && !page.search && !page.hash ? page.href : '';
    }
    /**
     * Waits for the return page in `win`, the window the sign-in was opened in. There is no time limit before the page speaks, since the
     * person signs in and answers meanwhile; a closed window is the person's no.
     * @param {any} win @param {{page: string, state: string, issuer: (iss: string) => boolean, handover?: number, look?: number}} expected
     * @returns {{answer: Promise<string>, cancel: () => void}} the callback address, and how to stop waiting
     */
    function wait(win, expected) {
      const origin = new URL(expected.page).origin;
      /** @type {MessagePort|null} */ let port = null; let over = false; let closed = 0; let timer = /** @type {any} */ (0);
      /** @type {(url: string) => void} */ let resolve; /** @type {(err: Error) => void} */ let reject;
      const answer = /** @type {Promise<string>} */ (new Promise((yes, no) => { resolve = yes; reject = no; }));
      const close = () => { try { win.close(); } catch (_e) { /* already gone */ } };
      /** @param {string} [failure] a text's key; without one the wait ended well */
      function end(failure) {
        if (over) return false;
        over = true; window.removeEventListener('message', hello); clearInterval(poll); clearTimeout(timer);
        // The acknowledgement is on its way through the port, so an end that went well leaves it a moment.
        const p = port; port = null; if (p) { p.onmessage = null; if (failure) p.close(); else setTimeout(() => p.close(), 2000); }
        if (failure) reject(new Error(t(failure)));
        return true;
      }
      const poll = setInterval(() => {
        if (!win.closed) { closed = 0; return; }
        if (++closed > 1) end('opencde.err.closed');
      }, expected.look || LOOK);
      /** The page has the person's yes: it gets a port, once. @param {MessageEvent} ev */
      function hello(ev) {
        if (over || port || ev.source !== win || ev.origin !== origin) return;
        const data = ev.data; if (!data || data.type !== 'dataregium-file-hello' || typeof data.id !== 'string' || !data.id) return;
        const id = data.id; const channel = new MessageChannel(); port = channel.port1;
        port.onmessage = (/** @type {MessageEvent} */ got) => take(got.data, id);
        timer = setTimeout(() => { if (end('opencde.err.file.handover')) close(); }, expected.handover || HANDOVER);
        win.postMessage({ type: 'dataregium-file-here', id }, origin, [channel.port2]);
      }
      /** The one answer. Another's state or issuer ends the sign-in: nothing is acknowledged. @param {any} data @param {string} id */
      function take(data, id) {
        if (over || !data || data.type !== 'dataspatium-oauth-callback' || data.id !== id || typeof data.url !== 'string') return;
        const u = parse(data.url); const q = u && u.searchParams;
        if (!u || !q || u.origin + u.pathname !== expected.page) { end('opencde.err.callback'); close(); return; }
        const iss = q.get('iss');
        if (q.get('state') !== expected.state || (iss && !expected.issuer(iss))) { end('opencde.err.state'); close(); return; }
        const p = /** @type {MessagePort} */ (port); const url = data.url;
        end(); p.postMessage({ type: 'dataspatium-oauth-ack', id }); resolve(url);
      }
      window.addEventListener('message', hello);
      return { answer, cancel: () => { if (end('opencde.err.cancelled')) close(); } };
    }
    const api = { EXTENSION, HANDOVER, possible, pageOf, wait, /** How the app was opened; the tests say otherwise. */ protocol: () => location.protocol };
    return api;
  });
})();
