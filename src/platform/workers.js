// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Worker management on the main thread.
 *
 * Replaces the global `Worker` with a subclass that (a) filters the shim's control messages
 * (`__dm: true`) out of the message stream the hosted code sees, and (b) answers them: on `hello`
 * it sends the assets registered for the worker's namespace, on `asset-request` it loads and sends a
 * single asset, and on `net` (a worker under net 'fetch') the namespace's provider decides whether the
 * worker may fetch an address. Third-party code that creates workers itself (webR) therefore gets the
 * shim's services without knowing about Dataspatium.
 *
 * `Dataspatium.workers.create()` builds Dataspatium's own Blob workers from a standalone function.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const RealWorker = globalThis.Worker;
  /**
   * Per namespace: the assets sent on hello, how misses are handled, `screen`, which sees every message the worker sends to the
   * hosted code on this thread and drops it by returning false (it may also change it), and `net`, which decides whether a worker
   * under net 'fetch' may fetch an address (true lets it go out; without `net` nothing does), given `wanted()`, which says whether the
   * worker still lives.
   * @type {Map<string, {initial?: () => Promise<any[]>, request?: (name: string) => Promise<boolean>, screen?: (data: any) => boolean, net?: (url: string, options: {wanted: () => boolean}) => Promise<boolean>}>}
   */
  const providers = new Map();
  /** A worker's own provider (create's `provider`), which two of the same namespace need not share, or its namespace's. @param {any} worker */
  const providerOf = (worker) => worker.dmProvider || (worker.dmNamespace === null ? undefined : providers.get(worker.dmNamespace));
  const live = new Set();
  const CHUNK = 16;
  /** Numbers the allowed internet calls of workers, so that each one's end can close its entry in the network log. */
  let tickets = 0;

  /**
   * Turn asset names (or ready-made entries) into transferable entries.
   * @param {any[]} items names or {name, kind, data}
   */
  async function collectEntries(items) {
    const entries = [];
    const transfer = [];
    for (const item of items) {
      if (typeof item === 'string') {
        let e = await D.assets.decode(item);
        if (e.kind === 'binary') {
          // The buffer is handed over to the worker. Workers asking for the same asset at once (the SQLite engines of
          // several datasets opening together) share one decode; the first send takes the entry and detaches the buffer
          // when it posts, so each of the others decodes until it has taken a copy of its own (the wrapper is injected
          // again): only what this send itself took is sent, or it fails with "ArrayBuffer is already detached".
          let own = D.assets.take(item);
          while (!own) { await D.assets.decode(item); own = D.assets.take(item); }
          e = own;
          transfer.push(e.data);
        }
        entries.push({ name: item, kind: e.kind, data: e.data });
      } else {
        entries.push({ name: item.name, kind: item.kind, data: item.data });
        if (item.kind === 'binary' && item.transfer !== false) transfer.push(item.data);
      }
    }
    return { entries, transfer };
  }

  function rawPost(worker, message, transfer) {
    RealWorker.prototype.postMessage.call(worker, message, transfer || []);
  }

  async function sendAssets(worker, items, final) {
    const { entries, transfer } = await collectEntries(items);
    rawPost(worker, { __dm: true, type: 'assets', entries, final: !!final }, transfer);
  }

  /**
   * The files a worker starts from did not come: it would wait for them for ever, and whoever asked it with it. Its owner is told as of any
   * error of a worker, with the reason (`dmFailed` too, for an owner whose library has words of its own), and starts a new one at the next try (P-3315).
   * @param {any} worker @param {any} err
   */
  function failed(worker, err) {
    console.error('[workers] the files of', worker.dmNamespace, 'did not come', err);
    if (!live.has(worker)) return;
    worker.dmFailed = err instanceof Error ? err : new Error(String(err));
    worker.dispatchEvent(new globalThis.ErrorEvent('error', { message: worker.dmFailed.message, error: worker.dmFailed }));
  }

  async function handleControl(worker, msg) {
    if (msg.type === 'hello') {
      // The first hello names the worker; code running in it cannot rename it later to get past its namespace's screen.
      if (worker.dmNamespace !== null) return;
      worker.dmNamespace = msg.namespace; worker.dmTag = msg.tag || null;
      const provider = providerOf(worker);
      try {
        const items = provider && provider.initial ? await provider.initial() : [];
        D.log('workers', 'hello from', msg.namespace, '->', items.length, 'assets');
        if (items.length === 0) { rawPost(worker, { __dm: true, type: 'assets', entries: [], final: true }); return; }
        for (let i = 0; i < items.length; i += CHUNK) {
          await sendAssets(worker, items.slice(i, i + CHUNK), i + CHUNK >= items.length);
        }
      } catch (err) { failed(worker, err); }
    } else if (msg.type === 'asset-request') {
      // A worker gets what its provider's `request` allows, or else its own namespace's assets: another engine's are not for it
      // (Python's runtime and wheels are held in memory once, and a transfer takes them).
      if (typeof msg.name !== 'string') return;
      const provider = providerOf(worker);
      try {
        const allowed = provider && provider.request ? (await provider.request(msg.name)) !== false : msg.name.startsWith(worker.dmNamespace + '/');
        if (!allowed) throw new Error('refused by provider');
        await sendAssets(worker, [msg.name], false);
      } catch (err) {
        D.log('workers', 'asset missing', msg.name, err);
        rawPost(worker, { __dm: true, type: 'asset-missing', name: msg.name });
      }
    } else if (msg.type === 'net') {
      // The answer names the address: code in the worker can post questions too, and one it posts for another address must not
      // answer the shim's. Only what the shim sends is taken (a number or short string for id, a string address); anything else,
      // such as an object that cannot be sent back, is dropped before it is asked about.
      const id = msg.id;
      if (!((typeof id === 'number' && Number.isFinite(id)) || (typeof id === 'string' && id.length <= 64)) || typeof msg.url !== 'string') return;
      const provider = providerOf(worker);
      const url = msg.url;
      let ok = false;
      // `wanted` lets the consent queue drop, unasked, a question whose worker ended while it waited.
      try { ok = !!(provider && provider.net) && (await provider.net(url, { wanted: () => live.has(worker) })) === true; } catch (err) { D.log('workers', 'internet access refused', url, err); }
      // A worker that ended while its question was open fetches nothing, so nothing is recorded for it.
      if (!live.has(worker)) ok = false;
      const ticket = ok ? ++tickets : null;
      try { rawPost(worker, { __dm: true, type: 'net-reply', id, url, ok, ticket }); } catch (err) { D.log('workers', 'internet answer not delivered', url, err); return; }
      // Recorded once the answer is on its way, in the same task, so its net-done cannot come first. The call then stays in the
      // network log, counted as active, until the worker reports its end or ends.
      if (ok) worker.dmNet.set(ticket, D.net.record(url, typeof msg.method === 'string' ? msg.method : 'GET'));
    } else if (msg.type === 'net-done') {
      const done = worker.dmNet.get(msg.ticket);
      if (done) { worker.dmNet.delete(msg.ticket); done(msg.status); }
    }
  }

  /** The app's own worker class on the Worker of a window: this page's, or a closed frame's (closedFrame). @param {typeof RealWorker} Base */
  const over = (Base) => class DataspatiumWorker extends Base {
    /** @param {string|URL} url @param {WorkerOptions} [options] */
    constructor(url, options) {
      super(url, options);
      this.dmNamespace = null;
      /** Which of its namespace it is, as its shim was told, and the provider that is its own. @type {string|null} */ this.dmTag = null; /** @type {any} */ this.dmProvider = null;
      /** Why it never got the files it starts from, when it did not. @type {Error|null} */
      this.dmFailed = null;
      /** @type {((this: Worker, ev: MessageEvent) => any)|null} */
      this.dmHandler = null;
      /** @type {Function[]} */
      this.dmListeners = [];
      /** @type {Map<number, (status: any) => void>} the worker's allowed internet calls still open in the network log */
      this.dmNet = new Map();
      /** @type {HTMLIFrameElement|null} the closed frame it lives in, which goes with it */
      this.dmFrame = null;
      live.add(this);
      super.addEventListener('message', (ev) => this.dmRoute(/** @type {MessageEvent} */ (ev)));
    }
    /** @param {MessageEvent} ev */
    dmRoute(ev) {
      const d = ev.data;
      if (d && d.__dm === true) { handleControl(this, d); return; }
      const provider = providerOf(this);
      if (provider && provider.screen && provider.screen(d) === false) return;
      if (this.dmHandler) this.dmHandler.call(this, ev);
      for (const fn of this.dmListeners) fn.call(this, ev);
    }
    // @ts-ignore accessor intentionally shadows Worker.prototype.onmessage
    get onmessage() { return this.dmHandler; }
    set onmessage(fn) { this.dmHandler = typeof fn === 'function' ? fn : null; }
    addEventListener(type, fn, options) {
      if (type === 'message') { this.dmListeners.push(fn); return; }
      super.addEventListener(type, fn, options);
    }
    removeEventListener(type, fn, options) {
      if (type === 'message') { this.dmListeners = this.dmListeners.filter((x) => x !== fn); return; }
      super.removeEventListener(type, fn, options);
    }
    terminate() {
      live.delete(this);
      for (const done of this.dmNet.values()) done(null);
      this.dmNet.clear();
      super.terminate();
      if (this.dmFrame) this.dmFrame.remove();
    }
  };
  const DataspatiumWorker = over(RealWorker);
  globalThis.Worker = /** @type {any} */ (DataspatiumWorker);

  /**
   * What a closed frame and its workers may do, by the browser's own rule and beside the page's policy, which they inherit: run the
   * scripts and the WebAssembly the app hands them, and reach no address at all. import() is syntax that the shim cannot take away, and
   * the page's policy lets it reach the app's own address; this one does not.
   */
  const CLOSED_POLICY = "default-src 'none'; script-src blob: 'wasm-unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
  /**
   * A hidden frame of the page's own origin, for `create`'s `frame`: a worker made there has CLOSED_POLICY (P-773). It is removed when the
   * worker is terminated. Rejects when the browser gives none, and then no worker is to be started.
   * @returns {Promise<HTMLIFrameElement>}
   */
  function closedFrame() {
    return new Promise((resolve, reject) => {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.setAttribute('aria-hidden', 'true');
      frame.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${CLOSED_POLICY}"><title>-</title>`;
      const end = (/** @type {Error|null} */ err) => {
        clearTimeout(timer);
        let ok = false;
        try { ok = !err && !!(/** @type {any} */ (frame.contentWindow).Worker) && frame.contentDocument?.title === '-'; } catch (_err) { /* not this page's own */ }
        if (ok) resolve(frame); else { frame.remove(); reject(err || new Error('the closed frame could not be opened')); }
      };
      const timer = setTimeout(() => end(new Error('the closed frame did not load')), 10000);
      frame.addEventListener('load', () => end(null), { once: true });
      document.body.append(frame);
    });
  }

  /** The internet of a worker: closed ('none') unless it is asked about per address ('fetch') or, explicitly, left open ('open'). */
  const NETS = ['none', 'fetch', 'open'];
  /**
   * Create one of Dataspatium's own shimmed workers; `net`, `netText`, `redirectText` and `evalAsScript` go to the shim (see platform/worker-shim).
   * A worker has no internet unless it says so (IB-01): `net` is 'none' by default, and 'fetch' (Python) asks the main thread about
   * each address. The worker carries its policy as `dmNetPolicy`, so that what runs can be listed.
   * @param {{namespace: string, source: string, name?: string, net?: 'none'|'fetch'|'open', netText?: string, redirectText?: string, evalAsScript?: boolean, frame?: HTMLIFrameElement, provider?: any}} options frame: from closedFrame, where the worker is to live; provider: this worker's own, instead of its namespace's
   */
  function create(options) {
    const net = NETS.includes(String(options.net)) ? String(options.net) : 'none';
    const netText = options.netText || (D.t ? D.t('workers.net.blocked') : undefined);
    const config = { namespace: options.namespace, name: options.name || options.namespace, net, netText, redirectText: options.redirectText, evalAsScript: options.evalAsScript };
    const text = D.workerShim.buildWorkerSource(config, options.source);
    // The address is made in the frame too: a browser takes the worker's policy from where one or the other was made.
    const realm = /** @type {any} */ (options.frame ? options.frame.contentWindow : globalThis);
    const url = realm.URL.createObjectURL(new realm.Blob([text], { type: 'text/javascript' }));
    const worker = /** @type {any} */ (new (options.frame ? over(realm.Worker) : DataspatiumWorker)(url, { name: options.name || options.namespace }));
    worker.dmFrame = options.frame || null; worker.dmProvider = options.provider || null;
    worker.dmBlobUrl = url;
    worker.dmNetPolicy = net;
    return worker;
  }

  /** Serialise a standalone named function as worker source that runs it. */
  function functionSource(fn) {
    if (!fn.name) throw new Error('Worker functions must be named');
    return fn.toString() + '\n;' + fn.name + '();\n';
  }

  D.workers = {
    /** Register which assets a namespace receives on hello, how misses are handled, and what its messages may do here. */
    provider(namespace, provider) { providers.set(namespace, provider); },
    create,
    closedFrame,
    functionSource,
    sendAssets,
    rawPost,
    list: () => Array.from(live),
  };
  D.define('platform/workers', [], () => D.workers);
})();
