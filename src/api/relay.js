// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The relay of a Dataregium source (`extensions.app_relay`, P-2963, B-418): an AI chat that cannot reach this device, Claude on a tablet
 * or a phone, puts its commands on the person's own server, and the app fetches them there and answers. This is only the way there:
 * api/remote runs the commands, with the same questions, Stop and log as for the bridge, and takes this in the bridge's place.
 *
 * The server's addresses, scope and field names stand in `WIRE` and nowhere else. The sign-in is its own (opencde.boundTo, `:relay`), asked
 * for when the person turns the control on; the source's own token never gets the scope and never goes to the relay, nor the other way.
 *
 * A command runs once: the server hands each out once, and one that comes again gets the answer it had, or none while it runs. A break in
 * the network, a page that has slept and a server that has restarted are waited out and connected to again; a person who is no longer let
 * in, and another tab that has taken over, end it. An answer is sent again until the server has it or knows nothing of the command.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/relay', ['api/families/opencde', 'api/secrets', 'platform/consent', 'ui/i18n'], (opencde, secrets, consent, i18n) => {
    const t = i18n.t;
    /** What Dataregium calls things (agreed 2026-12-26). `tab` is the server's name for this page; every body and question carries it. */
    const WIRE = {
      extension: 'app_relay', scope: 'app:serve', allowed: '/allowed',
      catalog: '/commands/catalog', next: '/commands/next', one: (/** @type {string} */ id) => '/commands/' + id, result: (/** @type {string} */ id) => `/commands/${id}/result`,
      tab: 'tab', takeOver: 'take_over',
    };
    /** The most characters of an answer's text and of its picture (MAX_PICTURE in tools/db_bridge.py). */
    const MAX_TEXT = 150000; const MAX_PICTURE = 1e6;
    /** The pauses before each new try, in ms; the last is kept to. The network coming back or the page being shown ends a pause. */
    const tuning = { pauses: [1000, 2000, 5000, 10000, 20000, 30000], last: 3000 };
    const KEPT = 200;

    class RelayError extends Error { /** @param {string} message @param {string} reason 'other' (another tab), 'signin', 'refused' or 'error' */ constructor(message, reason) { super(message); this.name = 'RelayError'; this.reason = reason; } }

    /** The source as a client of the relay, with a sign-in and a token of its own. @param {any} connector */
    const client = (connector) => opencde.boundTo(connector, 'relay', { resource: '', scope: WIRE.scope });
    const signedIn = (/** @type {any} */ connector) => opencde.signedIn({ id: connector.id + ':relay' });
    /** Where the server has its relay, when it has one that is on and lies on the server's own address; '' otherwise. The same for everybody. @param {any} connector @returns {Promise<string>} */
    async function endpoint(connector) {
      const caps = await opencde.capabilities(connector); const ext = opencde.hasExtension(caps, WIRE.extension) ? caps.extensions[WIRE.extension] : null;
      if (!ext || typeof ext.url !== 'string') return '';
      try { const u = new URL(ext.url, connector.baseUrl.replace(/\/*$/, '/')); return opencde.sameServer(u.href, connector.baseUrl) && !u.username && !u.password ? u.href.replace(/[?#].*$/, '').replace(/\/+$/, '') : ''; } catch (_e) { return ''; }
    }
    /** Whether the person signed in to the source may use its relay. The one question there that takes the source's own token. Asked only when the person has opened the dialog. @param {any} connector */
    async function offered(connector) {
      if (!opencde.signedIn(connector)) return false;
      try { const root = await endpoint(connector); return !!root && (await opencde.api(connector, root + WIRE.allowed, { retries: 0, direct: true }) || {}).allowed === true; } catch (err) { D.log('relay', 'allowed', err); return false; }
    }
    /** Signs in to the relay alone. The caller has asked the person. @param {any} connector @param {any} [options] as opencde.login's */
    async function signIn(connector, options = {}) {
      const early = options.window !== undefined ? options.window : options.popup ? null : opencde.openLoginWindow(connector);
      try {
        await opencde.ensureAuthUrls(connector);
        const own = client(connector); const kept = secrets.get(connector.id);
        if (kept && kept.clientSecret) secrets.set(own.id, { clientSecret: kept.clientSecret });
        await opencde.login(own, Object.assign({}, options, { window: early }));
      } catch (err) { if (early && !early.closed) { try { early.close(); } catch (_e) { /* already gone */ } } throw err; }
      // A server that grants less than was asked has not let this sign-in in.
      const got = String((secrets.get(connector.id + ':relay') || {}).scope || '');
      if (got && !got.split(/\s+/).includes(WIRE.scope)) { await opencde.logout(client(connector)); throw new RelayError(t('relay.err.refused'), 'refused'); }
    }

    /**
     * An answer that fits: the longest list in it is cut until it does, and the answer says so; what has no list is given as the beginning of its text.
     * Counted as if the server put a space after every comma and colon. @param {any} result @param {number} [most]
     */
    function fitted(result, most = MAX_TEXT) {
      const size = (/** @type {any} */ v) => { const s = JSON.stringify(v) || ''; let n = s.length; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 44 || c === 58) n++; } return n; };
      if (size(result) <= most) return result;
      const room = most - 600;
      if (result && typeof result === 'object' && !Array.isArray(result)) {
        const lists = Object.keys(result).filter((k) => Array.isArray(result[k]) && result[k].length > 1).sort((a, b) => size(result[b]) - size(result[a]));
        const key = lists[0];
        if (key) {
          const all = result[key]; let low = 0; let high = all.length;
          while (low < high) { const mid = Math.ceil((low + high) / 2); if (size(Object.assign({}, result, { [key]: all.slice(0, mid) })) <= room) low = mid; else high = mid - 1; }
          if (low) return Object.assign({}, result, { [key]: all.slice(0, low), cut: { field: key, given: low, of: all.length, note: t('relay.cut.list', { field: key, given: low, of: all.length }) } });
        }
      }
      const text = JSON.stringify(result);
      // As a text inside JSON each quote and backslash takes two characters.
      let end = Math.min(text.length, room); while (end > 0 && size(text.slice(0, end)) > room) end = Math.floor(end * 0.8);
      return { cut: { given: end, of: text.length, note: t('relay.cut.text', { given: end, of: text.length }) }, text: text.slice(0, end) };
    }
    /** What is sent for an outcome: cut to fit, a picture that is too large said instead of sent. @param {any} out */
    function answerOf(out) {
      const error = out.error ? String(out.error).slice(0, 4000) : null;
      if (!out.ok || !out.result) return { ok: !!out.ok, result: out.ok ? out.result : null, error };
      const image = out.result && typeof out.result === 'object' ? out.result.image : null;
      if (!image || !image.base64) return { ok: true, result: fitted(out.result), error };
      if (String(image.base64).length > MAX_PICTURE) return { ok: false, result: null, error: t('relay.err.picture') };
      const { image: _image, ...rest } = out.result;
      return { ok: true, result: Object.assign({}, fitted(rest, MAX_TEXT - 200), { image }), error };
    }

    /** The relays that are open, for the sign-out of their source. @type {Set<any>} */
    const open = new Set();
    opencde.onLeave(async (/** @type {any} */ connector) => { await Promise.all(Array.from(open).filter((x) => x.connectorId === connector.id).map((x) => x.end('signin'))); });

    /**
     * The way there for api/remote. @param {any} connector @param {{root: string, takeOver?: boolean}} options `root`: what `endpoint` gave; `takeOver`: the person has chosen that this tab goes on where another is
     */
    function transport(connector, options) {
      const own = client(connector); const host = opencde.hostOf(connector.baseUrl); const root = options.root;
      const over = new AbortController(); const listeners = new Set();
      let tab = ''; let takeOver = !!options.takeOver; let catalog = /** @type {any} */ (null); let away = false; let ended = ''; let view = /** @type {any} */ (undefined);
      /** What each command came with and what was answered, for as long as this tab is the server's. @type {Map<string, {asked: string, out: any}>} */
      const taken = new Map();
      const tell = () => { for (const fn of Array.from(listeners)) { try { fn(); } catch (err) { console.error('[relay]', err); } } };
      const setAway = (/** @type {boolean} */ v) => { if (away !== v) { away = v; tell(); } };
      const either = (/** @type {AbortSignal|undefined} */ signal) => { if (!signal) return over.signal; const c = new AbortController(); const stop = () => c.abort(); for (const s of [signal, over.signal]) { if (s.aborted) stop(); else s.addEventListener('abort', stop, { once: true }); } return c.signal; };
      function pause(/** @type {number} */ ms, /** @type {AbortSignal} */ signal) {
        return new Promise((resolve) => {
          if (signal.aborted) { resolve(undefined); return; }
          const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); removeEventListener('online', done); document.removeEventListener('visibilitychange', shown); resolve(undefined); };
          const shown = () => { if (!document.hidden) done(); };
          const timer = setTimeout(done, ms); signal.addEventListener('abort', done); addEventListener('online', done); document.addEventListener('visibilitychange', shown);
        });
      }
      const query = (/** @type {string} */ path) => { const [p, q] = path.split('?'); const params = new URLSearchParams(q || ''); params.set(WIRE.tab, tab); return `${root}${p}?${params}`; };
      /** One request. A 401 renews the token once: the server may have forgotten it before its time. @param {string} url @param {any} req @param {AbortSignal} signal */
      async function once(url, req, signal) {
        const send = () => opencde.api(own, url, Object.assign({ retries: 0, secret: true, direct: true, openView: view, signal }, req));
        try { return await send(); } catch (err) {
          if (!err || err.status !== 401 || signal.aborted) throw err;
          const had = secrets.get(own.id); if (had && had.token) secrets.set(own.id, Object.assign({}, had, { expiresAt: '0' }));
          return send();
        }
      }
      /** Whether a new try may help. @param {any} err */
      const passing = (err) => !!err && (['network', 'timeout', 'parse'].includes(err.kind) || err.status === 429 || err.status >= 500);
      /** What cannot be waited out, in the person's words. @param {any} err */
      function final(err) {
        if (!err || err.name === 'ConsentError' || err.name === 'RelayError') return err;
        if (err.kind === 'auth' || err.status === 401) return new RelayError(t('relay.err.signin'), 'signin');
        if (err.status === 403) return new RelayError(t('relay.err.refused'), 'refused');
        return new RelayError(String(err.message || err), 'error');
      }
      /** A request that is tried until it gets an answer; `known(err)` may take care of an error. @param {() => any} work @param {AbortSignal} signal @param {(err: any) => Promise<any>} [known] */
      async function until(work, signal, known) {
        for (let n = 0; ;) {
          if (signal.aborted) throw new RelayError(t('commands.err.cancelled'), 'ended');
          try { const got = await work(); setAway(false); return got; } catch (err) {
            if (signal.aborted) throw err;
            if (passing(err)) { setAway(true); await pause(Math.max(err.retryAfter ? Math.min(err.retryAfter, 60) * 1000 : 0, tuning.pauses[Math.min(n++, tuning.pauses.length - 1)]), signal); continue; }
            const handled = known ? await known(err) : undefined; if (handled !== undefined) return handled;
            throw final(err);
          }
        }
      }
      /** Tells the server which commands this tab has; 409: another tab is at it. @param {AbortSignal} signal */
      async function register(signal) {
        const got = await until(() => once(root + WIRE.catalog, { method: 'POST', json: Object.assign({}, catalog, tab ? { [WIRE.tab]: tab } : {}, takeOver ? { [WIRE.takeOver]: true } : {}) }, signal), signal,
          async (err) => { if (err.status === 409) throw new RelayError(t('relay.err.other'), 'other'); });
        const now = String((got && got[WIRE.tab]) || ''); if (!now) throw new RelayError(t('relay.err.answer'), 'error');
        if (now !== tab) taken.clear();
        // The choice to take over is made once: after a break this tab does not push another away.
        tab = now; takeOver = false; tell();
        // Turned off while the answer was on its way: the server is told, since the end had no tab to name.
        if (over.signal.aborted) { void bye(); throw new RelayError(t('commands.err.cancelled'), 'ended'); }
        return got || {};
      }
      /** The next command, or none; one that has been here before never runs again. @param {string} path @param {AbortSignal} signal */
      async function next(path, signal) {
        const got = await until(() => once(query(path), { waits: true, timeoutMs: 40000 }, signal), signal, async (err) => {
          if (err.status === 409) throw new RelayError(t('relay.err.other'), 'other');
          // The server has restarted, or gave the page up while it slept.
          if (err.status === 404 || err.status === 410) { await register(signal); return {}; }
        });
        if (!got || !got.id) return {};
        const id = String(got.id); const c = got.client || {}; const asked = JSON.stringify([got.name, got.args, c.id]);
        const before = taken.get(id);
        if (before) { if (before.out && before.asked === asked) await result(id, before.out, signal); return {}; }
        taken.set(id, { asked, out: null });
        for (const [k, v] of taken) { if (taken.size <= KEPT) break; if (v.out) v.out = null; }
        return { id, name: got.name, args: got.args, client: { name: c.name || t('relay.client.unknown'), version: '', session: c.id ? String(c.id) : '' } };
      }
      /** Sends an answer until the server has it, or no longer knows the command. @param {string} id @param {any} out @param {AbortSignal} signal */
      async function result(id, out, signal) {
        const post = (/** @type {any} */ body) => once(root + WIRE.result(encodeURIComponent(id)), { method: 'POST', json: Object.assign({}, body, { [WIRE.tab]: tab }) }, signal);
        return until(() => post(out), signal, async (err) => {
          if ([404, 409, 410].includes(err.status)) { D.log('relay', 'an answer nobody waits for', err.status); return {}; }
          // The server does not take it: the one who asked is told so, instead of nothing.
          if ([400, 413, 422].includes(err.status)) return until(() => post({ ok: false, result: null, error: t('relay.err.answer.size') }), signal, async () => ({}));
        });
      }
      /** Tells the server that this tab is no longer at it, without waiting for it: also as the page goes away. */
      function bye() {
        const creds = secrets.get(own.id); if (!tab || !creds || !creds.token) return Promise.resolve();
        const url = query(WIRE.catalog); tab = '';
        return fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer ' + creds.token }, keepalive: true, cache: 'no-store', credentials: 'omit' }).then(() => {}, (err) => D.log('relay', 'the end was not told', err));
      }
      let bidding = /** @type {Promise<void>|null} */ (null);
      /** Ends it for good. @param {string} [reason] why, for api/remote, when it was not the person's switch @returns {Promise<void>} */
      function end(reason = '') {
        if (!bidding) { ended = reason; over.abort(); open.delete(way); removeEventListener('pagehide', hide); bidding = bye(); tell(); }
        return bidding;
      }
      const hide = () => { void end('closed'); };
      const way = {
        way: 'relay', connectorId: connector.id, name: connector.name || host, host, tuning,
        isConnected: () => !over.signal.aborted, away: () => away, ended: () => ended,
        subscribe(/** @type {() => void} */ fn) { listeners.add(fn); return () => listeners.delete(fn); },
        /** Whether the person lets the internet question by, before anything is sent. @param {any} o */
        async info(o) { view = o.openView; await consent.require('opencde', { host, openView: view, wanted: o.wanted }); if (!signedIn(connector)) throw new RelayError(t('relay.err.signin'), 'signin'); return { commands: true }; },
        /** The bridge's paths, as api/remote asks. @param {string} path @param {any} [body] @param {any} [o] */
        async call(path, body, o = {}) {
          const signal = o.last ? either(AbortSignal.timeout(tuning.last)) : either(o.signal);
          if (path === '/commands/catalog') { catalog = body; return register(signal); }
          if (path.startsWith('/commands/next')) return next(path, signal);
          const done = /^\/commands\/([^/?]+)\/result$/.exec(path);
          if (done) { const id = decodeURIComponent(done[1]); const out = answerOf(body); const mine = taken.get(id); if (mine) mine.out = out; return result(id, out, signal); }
          return once(query(path), { waits: true, timeoutMs: 40000 }, signal);
        },
        end,
      };
      open.add(way); addEventListener('pagehide', hide);
      return way;
    }
    return { WIRE, MAX_TEXT, MAX_PICTURE, tuning, RelayError, client, signedIn, endpoint, offered, signIn, fitted, answerOf, transport };
  });
})();
