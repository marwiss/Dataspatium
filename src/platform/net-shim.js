// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Main-thread network shim.
 *
 * Third-party code running on the main thread (notably webR, which loads its worker script over
 * XMLHttpRequest when the base URL is cross-origin) must be able to request `dataspatium-asset://`
 * URLs. This file routes such requests through Dataspatium.assets (and through "virtual" providers for
 * generated content such as the shimmed worker source) and passes every other URL to the real
 * fetch / XMLHttpRequest untouched.
 *
 * It also patches `URL` when the page reports `location.origin === "null"` (Firefox on file://),
 * because `new URL(x, "null")` throws and webR uses exactly that call.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const SCHEME = 'dataspatium-asset://';
  /** @type {Map<string, () => Promise<{kind: 'text'|'binary', data: any}>>} */
  const virtual = new Map();

  /** @param {string} url @returns {string|null} */
  function assetName(url) {
    const s = String(url);
    if (!s.startsWith(SCHEME)) return null;
    return s.slice(SCHEME.length).replace(/[?#].*$/, '').replace(/\/{2,}/g, '/').replace(/^\//, '');
  }

  /** @param {string} name */
  function mimeFor(name) {
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
    switch (ext) {
      case 'wasm': return 'application/wasm';
      case 'js': case 'mjs': return 'text/javascript';
      case 'json': case 'metadata': return 'application/json';
      case 'txt': case 'conf': case 'pem': return 'text/plain';
      default: return 'application/octet-stream';
    }
  }

  function lookupAsync(name, url, init) {
    let provider = virtual.get(name);
    // A name ending in a slash answers for everything under it.
    if (!provider) for (const [key, fn] of virtual) if (key.endsWith('/') && name.startsWith(key)) { provider = fn; break; }
    if (provider) return provider(url, init);
    return D.assets.decode(name);
  }
  function lookupSync(name) { return D.assets.peek(name); }

  // Activity count and a short log of real network calls, for the status bar and the network settings view.
  const activity = { active: 0, listeners: new Set(), log: [] };
  const LOG_MAX = 200;
  function notify() { for (const fn of Array.from(activity.listeners)) { try { fn(activity.active); } catch (err) { console.error('[net] listener failed', err); } } }
  function isNetworkUrl(url) {
    // Read as the browser reads it: blanks before the address, and line breaks in it, are no part of it.
    try { return /^https?:$/.test(new URL(url, globalThis.location ? location.href : undefined).protocol); } catch (_e) { return false; }
  }
  /**
   * Record one request: counted while in flight, with url, method, status and duration in the log. The returned function ends it
   * once, with the HTTP status, or 'redirect' for a redirect that was not followed (anything else counts as an error).
   * One that `waits` (a program on this computer is asked whether it has anything to say, api/remote) is in the log but not in the count:
   * it stands open the whole time and says nothing of what the app is doing.
   * @param {string} url @param {string} [method] @param {{waits?: boolean}} [o] @returns {((status: any) => void) & {answered: (status: any) => void}}
   */
  function record(url, method, o = {}) {
    const one = o.waits ? 0 : 1;
    const entry = { at: Date.now(), url: String(url), method: String(method || 'GET').toUpperCase(), status: null, ms: null };
    activity.log.push(entry);
    if (activity.log.length > LOG_MAX) activity.log.shift();
    activity.active += one;
    notify();
    let open = true;
    const said = (status) => { entry.ms = Date.now() - entry.at; entry.status = typeof status === 'number' ? status : status === 'redirect' ? 'redirect' : 'error'; };
    const done = (status) => {
      if (!open) return;
      open = false;
      activity.active -= one;
      said(status);
      notify();
    };
    /** The headers have come: the log has the status and the time so far, and the request is still in flight. */
    done.answered = (status) => { if (open) said(status); };
    return done;
  }
  /** How long an answer that nobody has begun to read counts as in flight (ms): only its status was asked for. */
  const UNREAD_MS = 1000;
  /**
   * Call `end` once when the answer's body has been read, been cancelled or failed (P-1075). The answer is the same object, read as
   * before; what cannot be followed (a clone, a body handed to the browser itself) ends after UNREAD_MS.
   * @param {any} res @param {() => void} end @param {number} [unread] @returns {any} res
   */
  function follow(res, end, unread = UNREAD_MS) {
    const body = res && res.body;
    if (!body) { end(); return res; }
    let reading = false;
    const own = (target, name, value) => Object.defineProperty(target, name, { value, configurable: true, writable: true });
    const until = (promise) => { reading = true; promise.then(end, end); return promise; };
    for (const name of ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text']) if (typeof res[name] === 'function') { const real = res[name].bind(res); own(res, name, () => until(real())); }
    const { getReader, pipeTo } = body;
    own(body, 'getReader', (...args) => {
      const reader = getReader.apply(body, args); const read = reader.read.bind(reader); const cancel = reader.cancel.bind(reader); const release = reader.releaseLock.bind(reader);
      reading = true;
      own(reader, 'read', (...a) => { const got = read(...a); got.then((x) => { if (x.done) end(); }, end); return got; });
      own(reader, 'cancel', (why) => until(cancel(why)));
      own(reader, 'releaseLock', () => { end(); release(); });
      return reader;
    });
    if (pipeTo) {
      own(body, 'pipeTo', (to, o) => until(pipeTo.call(body, to, o)));
      own(body, 'pipeThrough', (pair, o) => { until(pipeTo.call(body, pair.writable, o)); return pair.readable; });
    }
    const drop = body.cancel.bind(body); own(body, 'cancel', (why) => until(drop(why)));
    setTimeout(() => { if (!reading) end(); }, unread);
    return res;
  }
  /** Track one request made here, until its answer has been read. */
  function track(url, init, promise) {
    const done = record(url, init && init.method, { waits: !!(init && init.waits) });
    return promise.then((res) => { const status = res && res.status; done.answered(status); return follow(res, () => done(status)); }, (err) => { done(null); throw err; });
  }

  // fetch()
  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = function fetch(input, init) {
    const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url) || String(input));
    const name = assetName(url);
    if (name === null) { const p = realFetch(input, init); return isNetworkUrl(url) ? track(url, init, p) : p; }
    return lookupAsync(name, url, init).then((entry) => {
      const buf = entry.kind === 'text' ? new TextEncoder().encode(entry.data).buffer : entry.data.slice(0);
      // A virtual provider may answer with another status (the tests use it for server errors).
      const status = typeof entry.status === 'number' ? entry.status : 200;
      // ... and with headers of its own (a Link to the next page of a list).
      // A status without a body (304 to a conditional request) cannot carry one.
      return new Response([101, 204, 205, 304].includes(status) ? null : buf, { status, statusText: status === 200 ? 'OK' : 'Error', headers: Object.assign({ 'Content-Type': mimeFor(name), 'Content-Length': String(buf.byteLength) }, entry.headers || {}) });
    }, (err) => new Response(String((err && err.message) || err), { status: 404, statusText: 'Not Found' }));
  };

  // XMLHttpRequest
  globalThis.XMLHttpRequest = D.workerShim.makeXHR(globalThis.XMLHttpRequest, lookupSync, lookupAsync, assetName, mimeFor);

  // URL base "null" (Firefox on file://)
  if (globalThis.location && location.origin === 'null') {
    const RealURL = globalThis.URL;
    /** @this {any} */
    const PatchedURL = function URL(url, base) {
      if (base === undefined || base === null || base === 'null') return new RealURL(url);
      return new RealURL(url, base);
    };
    PatchedURL.prototype = RealURL.prototype;
    Object.setPrototypeOf(PatchedURL, RealURL);
    for (const key of ['createObjectURL', 'revokeObjectURL', 'canParse', 'parse']) {
      if (typeof RealURL[key] === 'function') PatchedURL[key] = RealURL[key].bind(RealURL);
    }
    globalThis.URL = /** @type {any} */ (PatchedURL);
  }

  D.net = {
    SCHEME,
    assetName,
    mimeFor,
    /** Serve generated content for an asset name (takes precedence over the manifest). */
    virtual(name, provider) { virtual.set(name, provider); },
    unvirtual(name) { virtual.delete(name); },
    assetUrl(name) { return SCHEME + name; },
    /** Number of real network requests in flight. */
    get active() { return activity.active; },
    /** Subscribe to changes of the in-flight count; returns the unsubscribe function. */
    onActivity(fn) { activity.listeners.add(fn); return () => activity.listeners.delete(fn); },
    /** The most recent real network requests (newest last): {at, url, method, status, ms}. */
    log() { return activity.log.slice(); },
    /** Record a request made elsewhere (a worker's fetch after consent); call the returned function with its status when it ends. */
    record,
    follow,
  };
  D.define('platform/net', [], () => D.net);
})();
