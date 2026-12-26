// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A Dataregium on the person's own computer (P-2110, B-332): found at its usual port on the loopback, added as an OpenCDE source and
 * signed in to in one press, without an address or a client id to type. Nothing is asked before that press and the consent for
 * OpenCDE. Only 127.0.0.1 is ever asked here, never another machine.
 *
 * What a browser asks of a page from the internet that reaches the loopback: a secure page, the person's yes to the permission
 * `loopback-network` (Chrome, Edge, Firefox; Safari lets no https page there), and an answer that names the page's origin (CORS).
 * A request that fails says none of that to the page, so `why` puts together what can be known and says what is missing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/opencde-local', ['api/families/opencde', 'api/families/opencde-answers', 'api/families/databases', 'api/connectors', 'api/http', 'platform/consent'], (opencde, answers, databases, connectors, http, consent) => {
    const t = (k, p) => D.t(k, p);
    /** The port `opencde init --local` writes. */
    const PORT = 8000;
    /**
     * Dataregium's start files, which install and start the server. They come with its release `since`: until it is out `released` is
     * false and the form links to the guide alone, since the addresses do not answer yet. Turning them on is that one word.
     */
    const FILES = { released: true, since: '0.1.0', at: 'https://github.com/marwiss/Dataregium/releases/latest/download/', guide: 'https://github.com/marwiss/Dataregium/blob/main/docs/{lang}/deploy/local.md' };
    /**
     * The start files for the computer the page is open on, without containers first; none on a phone or a tablet, which cannot run the
     * server. An iPad calls itself a Mac, but has a touch screen. @param {{agent: string, touch: number}} [device]
     */
    function filesFor(device = { agent: navigator.userAgent, touch: navigator.maxTouchPoints || 0 }) {
      const mac = /Macintosh/.test(device.agent);
      if (/Android|iPhone|iPad|iPod/.test(device.agent) || (mac && device.touch > 1)) return [];
      const ending = /Windows/.test(device.agent) ? '.cmd' : mac || /Linux|X11|CrOS/.test(device.agent) ? '.sh' : '';
      return ending ? [{ id: 'plain', name: 'dataregium' + ending }, { id: 'containers', name: 'dataregium-containers' + ending }].map((f) => Object.assign(f, { url: FILES.at + f.name })) : [];
    }
    /** The guide in Swedish, or in English for every other language. @param {string} language */
    const guideFor = (language) => FILES.guide.replace('{lang}', language === 'sv' ? 'sv' : 'en');
    /** How long a sign-in offered to the source's page waits for that page to open. */
    const OFFERED = 10000;
    const parse = (url) => { try { return new URL(String(url || '').trim()); } catch (_e) { return null; } };
    /** Whether an address, or a source's, is this computer's own. @param {any} x */
    function isLocal(x) { const u = parse(x && typeof x === 'object' ? x.baseUrl : x); return !!u && /^https?:$/.test(u.protocol) && answers.isLoopback(u.hostname); }
    /** Whether Anslut reaches what an address names: this computer over http, whatever name it goes by, and no path of its own (P-2814). @param {any} url */
    function fits(url) { const u = parse(url); return isLocal(url) && !!u && u.protocol === 'http:' && u.pathname === '/'; }
    /** The source kept for this computer's server on a port, a signed-in one first; localhost, 127.0.0.1 and [::1] are one. @param {any[]} list @param {number} port */
    function sourceOn(list, port) {
      const here = list.filter((c) => opencde.isOpenCde(c) && isLocal(c) && portIn(c.baseUrl) === port);
      return here.find((c) => opencde.signedIn(c)) || here[0] || null;
    }
    /** The port as typed; empty is the usual one. @param {any} typed */
    function portOf(typed) {
      const text = String(typed === undefined || typed === null ? '' : typed).trim();
      if (!text) return PORT;
      const n = Number(text);
      if (!/^\d{1,5}$/.test(text) || n < 1 || n > 65535) throw new Error(t('opencde.local.err.port'));
      return n;
    }
    const portIn = (url) => { const u = parse(url); return u ? Number(u.port) || (u.protocol === 'https:' ? 443 : 80) : 0; };
    /** The page as the browser's rules see it. */
    const page = () => ({ protocol: location.protocol, origin: location.protocol === 'file:' ? 'null' : location.origin, local: location.protocol === 'file:' || answers.isLoopback(location.hostname), secure: !!globalThis.isSecureContext, agent: navigator.userAgent });
    /**
     * What the browser has been told about this page and the own computer: 'granted', 'denied' or 'prompt', null when it does not say.
     * The older name of the permission is not asked for: it brings down the page in some versions of Chrome.
     */
    async function permission() {
      try { return (await navigator.permissions.query(/** @type {any} */ ({ name: 'loopback-network' }))).state; } catch (_e) { return null; }
    }
    /** Whether anything answers there at all: an answer the page may not read is still an answer. @param {string} base */
    async function answersAt(base) {
      const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), 5000);
      try { await fetch(base + '/.well-known/dataregium', { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: stop.signal }); return true; } catch (_e) { return false; } finally { clearTimeout(timer); }
    }
    /** Whether an error is a request that got no answer the page may read. @param {any} err */
    const unanswered = (err) => !!err && (err.kind === 'network' || err.kind === 'timeout' || !!(err.problem && err.problem.reason === 'unreadable'));
    /**
     * Why the own computer's server could not be used, and what to do: 'denied', 'insecure', 'origin' (it answers, but not to this
     * page), 'safari' or 'silent'. The one request it makes goes to the same address as the one that failed, under the same consent.
     * @param {string} base @param {any} [at] the page, for the tests
     * @returns {Promise<{reason: string, text: string}>}
     */
    async function why(base, at = page()) {
      const say = (reason, more) => ({ reason, text: t('opencde.local.err.' + reason, Object.assign({ host: http.hostOf(base), origin: at.origin }, more)) });
      if (!at.local) {
        if (!at.secure) return say('insecure');
        if (await permission() === 'denied') return say('denied');
      }
      if (await answersAt(base)) return say('origin');
      if (at.local) return say('silent');
      return say(/AppleWebKit\/.*Version\/.*Safari\//.test(at.agent) && !/Chrom(e|ium)\/|Android/.test(at.agent) ? 'safari' : 'silent.web');
    }
    const failed = (reason, text) => Object.assign(new Error(text), { local: reason });

    /**
     * Finds the server, registers the app with it and keeps it as a source; one already here and signed in is given as it is. A source
     * that is not signed in registers anew, since a server set up again knows nothing of the app's old client.
     * @param {{port?: any, page?: any}} [options] @returns {Promise<{connector: any, added: boolean, version: string}>}
     */
    async function connect(options = {}) {
      const port = portOf(options.port);
      const known = sourceOn(await connectors.list(), port);
      const base = known ? String(known.baseUrl).replace(/\/+$/, '') : `http://127.0.0.1:${port}`;
      await consent.require('opencde', { host: http.hostOf(base) });
      const reached = async (work) => { try { return await work(); } catch (err) { if (!unanswered(err)) throw err; const out = await why(base, options.page); throw failed(out.reason, out.text); } };
      const res = await reached(() => http.request({ url: base + '/.well-known/dataregium', method: 'GET', headers: { Accept: 'application/json' }, retries: 0, purpose: 'opencde', direct: true }));
      let caps = null;
      try { caps = res.ok ? JSON.parse(res.text) : null; } catch (_e) { caps = null; }
      if (!caps || !caps.server || !caps.apis) throw failed('other', t('opencde.local.err.other', { host: http.hostOf(base) }));
      const version = String(caps.server.version || '');
      if (known && opencde.signedIn(known)) return { connector: known, added: false, version };
      // Opened from a folder the app has no page to come back to: the server's own takes the answer when it is on, else the person copies the address.
      const reg = await reached(() => opencde.registerHere(base, { caps }));
      const made = await databases.createConnector('opencde', { baseUrl: base, clientId: reg.clientId, clientSecret: reg.clientSecret || '' });
      if (made.discoveryError) throw new Error(made.discoveryError);
      if (reg.fileReturn) made.connector.auth.fileReturn = reg.fileReturn;
      const name = known ? known.name : port === PORT ? t('opencde.local.name') : t('opencde.local.name.port', { port: String(port) });
      return { connector: await connectors.save(Object.assign(made.connector, { name })), added: !known, version };
    }

    /** The sign-in that waits for a source's page, so that one press goes all the way. @type {null|{id: string, done: () => void}} */
    let offered = null;
    /** Offers a source's sign-in to its page; settles when the page has begun it, or did not open. @param {string} id @returns {Promise<void>} */
    function offerSignIn(id) {
      return new Promise((resolve) => {
        if (offered) offered.done();
        const timer = setTimeout(() => mine.done(), OFFERED);
        const mine = { id, done: () => { clearTimeout(timer); if (offered === mine) offered = null; resolve(); } };
        offered = mine;
      });
    }
    /** The source's page takes the sign-in it was offered: `begin` is called at once, inside the errand of the press. @param {string} id @param {() => any} begin */
    function takeSignIn(id, begin) {
      if (!offered || offered.id !== id) return false;
      const mine = offered;
      try { begin(); } finally { mine.done(); }
      return true;
    }
    return { PORT, FILES, filesFor, guideFor, isLocal, fits, sourceOn, portOf, portIn, permission, unanswered, why, connect, offerSignIn, takeSignIn };
  });
})();
