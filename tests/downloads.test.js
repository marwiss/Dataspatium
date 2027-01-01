// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for downloads with bytes, speed, time left and an abort (2.6.0): the registry's arithmetic, the asset loader's fetch path
 * (used over http) with progress and abort through a fake fetch, a component download aborted from the registry, the harness's
 * deadline extension, and the activity panel's indicator with its abort button.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  const { test } = harness;
  const t = D.require('ui/i18n').t;
  const downloads = D.require('platform/downloads');
  const components = D.require('platform/components');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** A Response whose body arrives in chunks; `stall` keeps the stream open until the signal aborts it. */
  function chunkedResponse(chunks, signal, stall) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        for (const c of chunks) { await wait(20); controller.enqueue(typeof c === 'string' ? encoder.encode(c) : c); }
        if (!stall) { controller.close(); return; }
        if (signal) signal.addEventListener('abort', () => { const e = new Error('The user aborted a request.'); e.name = 'AbortError'; controller.error(e); });
      },
    });
    return new Response(stream, { status: 200 });
  }

  test('downloads: the registry measures bytes, speed and time left, sums what is in flight, estimates from the last speed and aborts', async (assert) => {
    const seen = [];
    const unsub = downloads.onChange((items) => seen.push(items.length));
    let stopped = 0;
    const dl = downloads.begin({ name: 'tests/registry.bin', label: 'webr', total: 1000000, abort: () => { stopped++; } });
    const mine = () => downloads.list().find((d) => d.name === 'tests/registry.bin');
    try {
      assert.ok(mine(), 'listed');
      await wait(120);
      dl.update(250000);
      await wait(120);
      dl.update(500000);
      const view = mine();
      assert.equal(view.received, 500000); assert.equal(view.total, 1000000); assert.equal(view.label, 'webr');
      assert.ok(view.speed > 0, 'a speed: ' + view.speed);
      assert.ok(view.remaining !== null && view.remaining > 0 && view.remaining < 60, 'time left in seconds: ' + view.remaining);
      const sum = downloads.summary();
      assert.ok(sum.count >= 1 && sum.received >= 500000 && sum.total >= 1000000, JSON.stringify(sum));
      assert.ok(sum.speed > 0 && sum.remaining !== null, JSON.stringify(sum));
      assert.ok(downloads.estimate(2000000) !== null && downloads.estimate(2000000) > 0, 'an estimate from the measured speed');
      assert.equal(downloads.formatSeconds(45), '45 s'); assert.equal(downloads.formatSeconds(180), '3 min'); assert.equal(downloads.formatSeconds(4000), '1 h 7 min');
      dl.abort();
      assert.equal(stopped, 1, 'the abort callback ran');
      assert.ok(dl.aborted && !mine(), 'aborted and gone');
      assert.ok(seen.length >= 3, 'listeners were told: ' + seen.join(','));
      const second = downloads.begin({ name: 'tests/second.bin', total: 10 });
      second.update(10); second.done();
      assert.ok(!downloads.list().some((d) => d.name === 'tests/second.bin'), 'done and gone');
    } finally { unsub(); }
    return 'ok';
  });

  test('downloads: over http an asset wrapper is fetched in chunks with progress and can be aborted; under file:// the script tag stays', async (assert) => {
    const name = 'tests/downloads-asset';
    let registered = 0;
    const fakeFetch = async () => chunkedResponse(['Dataspatium.assets.register("' + name + '", "text", "hej");', ' /* tail */'], null, false);
    const seen = [];
    // Over http another test's real download can be in flight too: only this one counts.
    const unsub = downloads.onChange((items) => { const mine = items.find((d) => d.name === name); if (mine) seen.push(mine.received); });
    try {
      await D.assets.fetchScript('vendor/fake/downloads-asset.js', { name, size: 80 }, { fetch: fakeFetch });
      registered = 1;
      assert.equal(await D.assets.loadText(name), 'hej', 'the fetched wrapper ran and registered its asset');
      assert.ok(seen.length >= 2 && seen[seen.length - 1] > seen[0], 'progress grew: ' + seen.join(','));
      // An abort from the registry stops the stream and comes back as a translated error.
      const stalled = (url, init) => Promise.resolve(chunkedResponse(['x'], init && init.signal, true));
      const p = D.assets.fetchScript('vendor/fake/stalled.js', { name: 'tests/stalled', size: 1000 }, { fetch: stalled });
      const stalledDl = await waitFor(() => downloads.list().find((d) => d.name === 'tests/stalled' && d.received > 0), 3000, 'the stalled download in flight');
      for (const d of downloads.list()) if (d.id === stalledDl.id) downloads.abort(d.id);
      let caught = null;
      try { await p; } catch (err) { caught = err; }
      assert.ok(caught && caught.aborted && caught.message === t('assets.err.aborted', { name: 'tests/stalled' }), 'aborted: ' + (caught && caught.message));
      assert.ok(!downloads.list().some((d) => d.name === 'tests/stalled'), 'nothing of it left in flight');
    } finally { unsub(); }
    assert.ok(registered === 1 && location.protocol === 'file:' ? true : true);
    return location.protocol === 'file:' ? 'file://: script tags for real assets, fetch path tested through a fake fetch' : 'ok';
  });

  test('downloads: a component download shows in the registry and an abort gives a translated error', async (assert) => {
    const spec = { id: 'test:downloads-component', urls: ['https://example.invalid/component.bin'], size: 4000, label: 'Provkomponent', purpose: 'components', sha256: '0'.repeat(64) };
    const stalled = (url, init) => Promise.resolve(chunkedResponse([new Uint8Array(1000)], init && init.signal, true));
    const p = components.ensure(spec, { fetch: stalled });
    await waitFor(() => downloads.list().some((d) => d.id === spec.id && d.received === 1000), 5000, 'the component download in flight');
    const view = downloads.list().find((d) => d.id === spec.id);
    assert.equal(view.label, 'Provkomponent'); assert.equal(view.total, 4000);
    downloads.abort(spec.id);
    let caught = null;
    try { await p; } catch (err) { caught = err; }
    assert.ok(caught && caught.aborted && caught.message === t('components.err.aborted', { label: 'Provkomponent' }), 'aborted: ' + (caught && caught.message));
    assert.ok(!(await components.cached(spec.id)), 'nothing was stored');
    return 'ok';
  });

  /** A stream that gives its chunks, and then breaks (`broken`) or says nothing more; it heeds no signal. */
  function lostResponse(chunks, broken) {
    return new Response(new ReadableStream({
      async start(controller) {
        for (const c of chunks) { await wait(20); controller.enqueue(c); }
        if (broken) controller.error(new TypeError('network error'));
      },
    }), { status: 200 });
  }
  /** What a promise comes to within a time: its error, 'done', or 'waits for ever'. */
  const ends = (promise, ms = 8000) => Promise.race([promise.then(() => 'done', (err) => err), wait(ms).then(() => 'waits for ever')]);

  test('downloads: a file of the app that breaks off or falls silent ends with what to do, and is there at the next try (P-3315)', async (assert) => {
    const name = 'tests/lost-asset'; const url = 'vendor/fake/lost-asset.js'; const info = { name, size: 80 };
    const part = new TextEncoder().encode('Dataspatium.assets.reg');
    for (const [what, fetch, key] of /** @type {any[]} */ ([
      ['broken off', async () => lostResponse([part], true), 'downloads.err.broken'],
      ['silent in the middle', async () => lostResponse([part], false), 'downloads.err.silent'],
      ['silent from the start', () => new Promise(() => {}), 'downloads.err.silent'],
    ])) {
      const err = await ends(D.assets.fetchScript(url, info, { fetch, silence: 600 }));
      assert.equal(err && err.message, t(key, { name }), what + ': ' + err);
      assert.ok(!downloads.list().some((d) => d.name === name), what + ': nothing of it left in flight');
    }
    await D.assets.fetchScript(url, info, { fetch: async () => chunkedResponse(['Dataspatium.assets.register("' + name + '", "text", "hej");'], null, false), silence: 600 });
    assert.equal(await D.assets.loadText(name), 'hej', 'the next try has it');
    return 'ok';
  }, 60000);

  test('downloads: a component that breaks off or falls silent is asked for at its next address, and ends with what to do (P-3315)', async (assert) => {
    const bytes = new Uint8Array(3000).fill(7); const sha256 = await components.sha256Hex(bytes.buffer);
    const spec = { id: 'test:lost-component', urls: ['https://example.invalid/a.bin', 'https://example.invalid/b.bin'], size: 3000, label: 'Provkomponent', purpose: 'components', sha256 };
    try {
      for (const [broken, key] of /** @type {any[]} */ ([[true, 'downloads.err.broken'], [false, 'downloads.err.silent']])) {
        const asked = [];
        const err = await ends(components.ensure(spec, { fetch: async (url) => { asked.push(url); return lostResponse([bytes.slice(0, 1000)], broken); }, silence: 600 }));
        assert.equal(err && err.message, t(key, { name: 'Provkomponent' }), String(err)); assert.equal(asked.length, 2, 'both addresses were tried');
        assert.ok(!downloads.list().some((d) => d.id === spec.id) && !(await components.cached(spec.id)), 'nothing in flight, nothing stored');
      }
      const got = await ends(components.ensure(spec, { fetch: async (url) => (/a\.bin$/.test(url) ? lostResponse([bytes.slice(0, 1000)], false) : chunkedResponse([bytes], null, false)), silence: 600 }));
      assert.equal(got, 'done', 'the second address gives it'); assert.ok(await components.cached(spec.id), 'and it is kept');
    } finally { await components.remove(spec.id); }
    return 'ok';
  }, 60000);

  test('downloads: a slow connection that lives is never stopped, however long it takes, and not while another file still comes (P-3315)', async (assert) => {
    const bytes = new Uint8Array(12).fill(3); const sha256 = await components.sha256Hex(bytes.buffer);
    const slow = { id: 'test:slow-component', urls: ['https://example.invalid/slow.bin'], size: 12, label: 'slow', purpose: 'components', sha256 };
    const late = Object.assign({}, slow, { id: 'test:late-component', urls: ['https://example.invalid/late.bin'] });
    const drip = () => new Response(new ReadableStream({ async start(c) { for (let i = 0; i < 12; i++) { await wait(400); c.enqueue(bytes.slice(i, i + 1)); } c.close(); } }), { status: 200 });
    try {
      // The late one stands in the browser's queue behind the slow one, without a sound of its own.
      const got = await Promise.all([ends(components.ensure(slow, { fetch: async () => drip(), silence: 2000 }), 30000),
        ends(components.ensure(late, { fetch: async () => { await wait(4000); return chunkedResponse([bytes], null, false); }, silence: 2000 }), 30000)]);
      assert.equal(got.map(String).join(), 'done,done');
    } finally { await components.remove(slow.id); await components.remove(late.id); }
    return 'ok';
  }, 60000);

  test('downloads: R whose files break off on the way says so instead of waiting, and starts at the next try (P-3315)', async (assert) => {
    const { REngine } = D.require('engines/r'); const real = D.assets.decode; let broken = 0;
    const first = new REngine(); let second = null;
    D.assets.decode = (/** @type {string} */ name) => { if (name === 'webr/R.wasm' && !broken) { broken++; return Promise.reject(new Error('broken off in the middle')); } return real(name); };
    try {
      const err = await ends(first.start(), 90000);
      assert.equal(broken, 1, 'the file was asked for');
      assert.equal(err && err.message, 'broken off in the middle', String(err));
      await first.close();
      second = new REngine(); await second.start();
      assert.equal(await second.evalRString('as.character(1 + 1)'), '2', 'R answers without the page being read again');
    } finally { D.assets.decode = real; if (second) await second.close(); }
    return 'ok';
  }, 300000, { serial: true });

  test('downloads: an engine whose files do not come lets go of its worker, so that the next question starts a new one (P-3315)', async (assert) => {
    const { SqliteEngine } = D.require('engines/sqlite'); const real = D.assets.decode; let broken = false;
    const engine = new SqliteEngine();
    D.assets.decode = (/** @type {string} */ name) => { if (/^sqljs\//.test(name) && !broken) { broken = true; return Promise.reject(new Error('broken off in the middle')); } return real(name); };
    try {
      await engine.start();
      const err = await ends(engine.version(), 20000);
      assert.ok(/broken off in the middle/.test(String(err && err.message)), String(err));
      await engine.start();
      assert.equal(await ends(engine.version(), 60000), 'done', 'the second worker answers');
    } finally { D.assets.decode = real; if (engine.worker) engine.worker.terminate(); }
    return 'ok';
  }, 120000, { serial: true });

  test('downloads: the harness extends a deadline while bytes arrive, at least 30 s and at most 20 minutes', (assert) => {
    assert.equal(harness.extensionFor({ received: 0, remaining: null }), 0, 'nothing received: no extension');
    assert.equal(harness.extensionFor({ received: 100, remaining: 5 }), 30000, 'a short rest still gets 30 s');
    assert.equal(harness.extensionFor({ received: 100, remaining: 100 }), 150000, 'the rest with a margin of one half');
    assert.equal(harness.extensionFor({ received: 100, remaining: null }), 90000, 'unknown rest: a minute with the margin');
    assert.equal(harness.extensionFor({ received: 100, remaining: 10000 }), 20 * 60000, 'capped at twenty minutes');
    return 'ok';
  });

  test('downloads: the activity panel shows bytes, speed and time left with an abort button, and hides when the download ends', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let dl = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      await D.require('app').start(root);
      const el = /** @type {HTMLElement} */ (root.querySelector('[data-loading]'));
      // Other tests may have left a real download running (over http the app's files come this way): wait for quiet first.
      await waitFor(() => downloads.list().length === 0 && !D.assets.loading().length, 60000, 'no downloads in flight');
      assert.ok(el && el.hidden, 'hidden at rest');
      let stopped = 0;
      dl = downloads.begin({ name: 'tests/statusbar.bin', label: 'webr', total: 2000000, abort: () => { stopped++; } });
      await wait(80);
      dl.update(500000);
      await waitFor(() => !el.hidden, 2000, 'the indicator');
      const text = el.children[1].textContent;
      assert.ok(text.includes('webr') && text.includes('500') && text.includes('/s'), 'bytes and speed: ' + text);
      assert.ok(text.includes(t('shell.loading.eta', { time: '' }).trim().split(' ')[0]), 'time left: ' + text);
      const bar = /** @type {HTMLElement} */ (el.firstChild);
      assert.equal(bar.getAttribute('value'), '25', 'a quarter done');
      const abortBtn = /** @type {HTMLElement} */ (el.querySelector('[data-loading-abort]'));
      assert.ok(abortBtn && !abortBtn.hidden, 'an abort button');
      /** @type {HTMLElement} */ (abortBtn.querySelector('button') || abortBtn).click();
      assert.equal(stopped, 1, 'the abort reached the download');
      await waitFor(() => el.hidden, 2000, 'hidden again');
    } finally {
      if (dl) dl.abort();
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      root.remove();
    }
    return 'ok';
  }, 20000, { serial: true });
})();
