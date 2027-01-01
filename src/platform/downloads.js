// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Downloads in flight: components fetched after consent (platform/components) and the app's own big files when the
 * app is served over http (platform/assets). Each download reports what it is, the bytes received of the total, the
 * speed measured over the last seconds and the time left at that speed, and can be aborted. The status bar shows
 * the list with an abort button; the test harness extends a test's time limit while bytes keep arriving; the latest
 * measured speed gives an estimate before a download starts. Under file:// nothing is downloaded: the files are on
 * disk and this list stays empty.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** The speed is measured over this window, so that a stalled connection shows as such. */
  const WINDOW_MS = 4000;
  /** A download is given up when nothing at all has come for this long. It is a limit on silence, never on how long a download takes. */
  const SILENCE_MS = 60000;
  /** What is waited for now, each with how long it has been silent. @type {Set<{quiet: number}>} */
  const waits = new Set();
  const listeners = new Set();
  /** @type {Map<string, any>} */
  const active = new Map();
  let lastSpeed = 0;
  let seq = 0;

  function list() { return Array.from(active.values()).map((d) => d.view()); }
  function notify() { for (const fn of Array.from(listeners)) { try { fn(list()); } catch (err) { console.error('[downloads] listener failed', err); } } }

  /** Bytes per second over the last window of the samples [{t, received}]. */
  function speedOf(samples, now) {
    const recent = samples.filter((s) => now - s.t <= WINDOW_MS);
    const first = recent.length > 1 ? recent[0] : samples[0];
    const last = samples[samples.length - 1];
    if (!first || !last || last.t <= first.t) return 0;
    return ((last.received - first.received) * 1000) / (last.t - first.t);
  }

  /**
   * Begin a download. `abort` is what stops the transfer (an AbortController's abort, for example).
   * @param {{id?: string, name: string, label?: string, total?: number|null, abort?: () => void}} spec
   * @returns {{id: string, aborted: boolean, update(received: number): void, done(): void, fail(err?: any): void, abort(): void, view(): any}}
   */
  function begin(spec) {
    const id = spec.id || ('dl' + (++seq));
    const started = Date.now();
    const samples = [{ t: started, received: 0 }];
    const d = {
      id, name: String(spec.name), label: String(spec.label || spec.name), total: spec.total || null, received: 0, started, aborted: false,
      view() {
        const now = Date.now();
        const speed = speedOf(samples, now);
        const remaining = d.total && speed > 0 ? Math.max(0, (d.total - d.received) / speed) : null;
        return { id: d.id, name: d.name, label: d.label, total: d.total, received: d.received, speed, remaining, started: d.started };
      },
      update(received) {
        d.received = Number(received) || 0;
        // More bytes than the total said: the total was wrong, so it is unknown from now on (never "2 MB of 70 kB").
        if (d.total && d.received > d.total) d.total = null;
        samples.push({ t: Date.now(), received: d.received });
        if (samples.length > 400) samples.splice(1, samples.length - 400);
        const s = speedOf(samples, Date.now());
        if (s > 0) lastSpeed = s;
        notify();
      },
      done() { if (active.delete(id)) notify(); },
      fail() { if (active.delete(id)) notify(); },
      abort() {
        d.aborted = true;
        try { if (spec.abort) spec.abort(); } catch (err) { console.error('[downloads] abort failed', err); }
        if (active.delete(id)) notify();
      },
    };
    active.set(id, d);
    notify();
    return d;
  }

  /**
   * Waits for the next that a connection gives (its answer, or a piece of it), and gives up when it breaks or falls silent, with an
   * error for the person and `lost: true`. Bytes of any download count as life for all: one that stands in the browser's queue behind
   * another is silent without being lost. The time is counted in short steps, so that a computer that slept, or a page that was busy,
   * is not taken for a silent connection. `alone`: it goes by its own bytes, as an answer that has begun does (one asked for again and again
   * elsewhere would else keep a lost one waiting). The error of a silent one has `silent: true` too.
   * @template T @param {Promise<T>} promise @param {{name: string, stop?: () => void, silence?: number, alone?: boolean}} spec stop: ends the transfer
   * @returns {Promise<T>}
   */
  function heard(promise, spec) {
    const limit = spec.silence || SILENCE_MS; const step = Math.min(5000, limit / 4);
    const lost = (/** @type {string} */ key, /** @type {any} */ cause) => Object.assign(new Error(D.t ? D.t(key, { name: spec.name }) : spec.name + ': ' + key), { lost: true, cause });
    return new Promise((resolve, reject) => {
      const own = { quiet: 0 }; let last = performance.now(); if (!spec.alone) waits.add(own);
      const end = () => { clearInterval(timer); waits.delete(own); };
      const timer = setInterval(() => {
        const now = performance.now(); own.quiet += Math.min(now - last, 2 * step); last = now;
        if (own.quiet < limit) return;
        end(); reject(Object.assign(lost('downloads.err.silent'), { silent: true }));
        try { if (spec.stop) spec.stop(); } catch (err) { console.error('[downloads] stop failed', err); }
      }, step);
      promise.then((value) => { end(); if (!spec.alone) for (const w of waits) w.quiet = 0; resolve(value); },
        // An abort is the person's own; anything else is the connection's.
        (err) => { end(); reject(isAbort(err) ? err : lost('downloads.err.broken', err)); });
    });
  }

  /**
   * The whole body of an answer, each piece waited for with `heard`. @param {Response} res @param {{name: string, silence?: number, alone?: boolean}} spec
   * @returns {Promise<ArrayBuffer>}
   */
  async function bytesOf(res, spec) {
    const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null; if (!reader) return heard(res.arrayBuffer(), spec);
    const parts = []; let n = 0; const stop = () => { reader.cancel().catch(() => {}); };
    for (;;) { const { done, value } = await heard(reader.read(), Object.assign({ stop }, spec)); if (done) break; parts.push(value); n += value.byteLength; }
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.byteLength; } return out.buffer;
  }

  /**
   * Everything in flight as one picture: bytes, total, speed and the time left at that speed (null when unknown). The total is
   * known only when every download's is (0 otherwise), so that the received and the total always count the same downloads.
   */
  function summary() {
    const items = list();
    const received = items.reduce((a, x) => a + x.received, 0);
    const total = items.every((x) => x.total > 0) ? items.reduce((a, x) => a + x.total, 0) : 0;
    const speed = items.reduce((a, x) => a + x.speed, 0);
    const remaining = total > 0 && speed > 0 ? Math.max(0, (total - received) / speed) : null;
    return { count: items.length, received, total, speed, remaining, items };
  }
  /** Seconds a download of `bytes` would take at the latest measured speed, or null before anything has been measured. */
  function estimate(bytes) { return lastSpeed > 0 && bytes > 0 ? bytes / lastSpeed : null; }
  function abortAll() { for (const d of Array.from(active.values())) d.abort(); }
  /** Abort one download by its id. */
  function abort(id) { const d = active.get(id); if (d) d.abort(); }
  /** @param {Function} fn called with the list of downloads in flight after every change */
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  /** Whether an error came from an aborted download. */
  const isAbort = (err) => !!(err && (err.name === 'AbortError' || err.aborted === true));
  /** Seconds as a short text: 45 s, 3 min, 1 h 20 min. */
  function formatSeconds(seconds) {
    const s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s < 90) return s + ' s';
    const m = Math.round(s / 60);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }

  /**
   * What is being fetched and how far it has come, as one line, or '' when nothing is (the top bar and Förhandsvisa, P-2376).
   * @param {(key: string, params?: any) => string} t @param {(bytes: number) => string} fmt
   */
  function describe(t, fmt) {
    const now = summary();
    if (!now.count) return '';
    const name = now.items[now.items.length - 1].label;
    const line = now.total > 0
      ? t('shell.loading.progress', { name, received: fmt(now.received), total: fmt(now.total), speed: fmt(now.speed) })
      : t('shell.loading', { name, size: fmt(now.received) });
    return now.remaining === null ? line : line + ' · ' + t('shell.loading.eta', { time: formatSeconds(now.remaining) });
  }

  D.downloads = { begin, heard, bytesOf, list, summary, estimate, abort, abortAll, onChange, isAbort, formatSeconds, describe, speed: () => lastSpeed };
  D.define('platform/downloads', [], () => D.downloads);
})();
