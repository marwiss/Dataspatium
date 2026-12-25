// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the loading progress (2.33): the asset loader reports which file is in flight, the R bridge turns that into a progress
 * state, and the activity panel names big loads and hides again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }

  test('loading: the asset loader reports load and done for an asset not yet in memory', async (assert) => {
    const names = D.assets.names('').filter((n) => !D.assets.peek(n));
    // The smallest asset still on disk whose wrapper is a file of its own (a bundle would load megabytes for a tiny asset; an asset
    // another test provided in memory has no file and cannot be loaded again once taken): cheap
    // to load, and it proves the events.
    // The help pages of a language share one file, so that reading one leaves the others registered: such an asset proves nothing.
    const inFile = new Map(); for (const n of D.assets.names('')) { const f = (D.assets.info(n) || {}).file; if (f) inFile.set(f, (inFile.get(f) || 0) + 1); }
    const sizes = names.map((n) => ({ n, size: (D.assets.info(n) || {}).size || 0, file: (D.assets.info(n) || {}).file || '' })).filter((x) => x.size > 0 && x.file && inFile.get(x.file) === 1 && !(D.assets.info(x.n) || {}).provided && !/\.bundle\.js$/.test(x.file)).sort((a, b) => a.size - b.size);
    assert.ok(sizes.length >= 1, 'an asset not yet decoded');
    const pick = sizes[0].n;
    const events = [];
    const off = D.assets.onProgress((ev, active) => events.push({ ev, active: active.length }));
    try {
      await D.assets.decode(pick);
    } finally { off(); }
    const mine = events.filter((e) => e.ev.name === pick);
    // Over http the loader also reports progress ticks while the file arrives; the phases are what matters.
    const phases = mine.map((e) => e.ev.phase).filter((p, i, a) => i === 0 || p !== a[i - 1]);
    assert.deepEqual(phases, ['load', 'done'], JSON.stringify(mine));
    assert.equal(mine[0].ev.size, sizes[0].size, 'the size comes from the manifest');
    assert.ok(mine[0].active >= 1, 'in flight while loading'); assert.ok(mine[mine.length - 1].active < mine[0].active, 'and gone when done');
    return pick;
  });

  test('loading: the received bytes never exceed the total: both count the wrapper file, fetched once for a bundle', async (assert) => {
    // The manifests give every wrapper file's size as served, the same for every asset in one bundle.
    const byFile = new Map();
    for (const n of D.assets.names('')) {
      const e = D.assets.info(n);
      if (!e || !e.file || e.provided) continue;
      assert.ok(e.fileSize > 0, 'a file size for ' + n);
      if (byFile.has(e.file)) assert.equal(e.fileSize, byFile.get(e.file), 'one size per file: ' + e.file); else byFile.set(e.file, e.fileSize);
    }
    const icon = D.assets.names('lucide/').map((n) => D.assets.info(n)).find((e) => e && /\.bundle\.js$/.test(e.file));
    assert.ok(icon && icon.fileSize > icon.size, 'an icon counts its bundle, not itself');
    // A wrapper of a bundle with two assets, in chunks; the asset's own size is far smaller than the file.
    const name = 'tests/loading-bundle-a';
    const body = 'Dataspatium.assets.register("' + name + '","text","' + 'a'.repeat(3000) + '");Dataspatium.assets.register("tests/loading-bundle-b","text","b");';
    const bytes = new TextEncoder().encode(body);
    let calls = 0;
    const fake = async () => {
      calls++;
      const stream = new ReadableStream({ async start(c) { for (let i = 0; i < bytes.length; i += 500) { await wait(15); c.enqueue(bytes.subarray(i, i + 500)); } c.close(); } });
      return new Response(stream, { status: 200 });
    };
    const seen = [];
    const off = D.downloads.onChange(() => { const s = D.downloads.summary(); const mine = s.items.filter((x) => x.name.startsWith('tests/loading-bundle')); if (mine.length) seen.push([mine.reduce((a, x) => a + x.received, 0), mine.reduce((a, x) => a + (x.total || 0), 0)]); });
    try {
      const info = { name, size: 10, fileSize: bytes.length };
      await Promise.all([D.assets.fetchScript('vendor/fake/loading-bundle.js', info, { fetch: fake }), D.assets.fetchScript('vendor/fake/loading-bundle.js', { name: 'tests/loading-bundle-b', size: 1, fileSize: bytes.length }, { fetch: fake })]);
    } finally { off(); }
    assert.equal(calls, 1, 'two assets of one file, one download');
    assert.ok(seen.length >= 3, 'progress seen: ' + seen.length);
    assert.ok(seen.every(([r, total]) => total === bytes.length && r <= total), 'received within the total: ' + JSON.stringify(seen.slice(-3)));
    assert.equal(seen[seen.length - 1][0], bytes.length, 'and all of it at the end');
    assert.equal(await D.assets.loadText('tests/loading-bundle-b'), 'b', 'the second asset came with the first');
    // A total that proves too small becomes unknown, and a summary with an unknown total says no total.
    const dl = D.downloads.begin({ name: 'tests/loading-small-total', total: 100 });
    const other = D.downloads.begin({ name: 'tests/loading-no-total' });
    try {
      dl.update(250);
      assert.equal(D.downloads.list().find((x) => x.name === 'tests/loading-small-total').total, null, 'more than the total: unknown');
      const s = D.downloads.summary();
      assert.ok(s.total === 0 || s.received <= s.total, JSON.stringify({ received: s.received, total: s.total }));
    } finally { dl.done(); other.done(); }
    return byFile.size + ' wrapper files';
  });

  test('loading: the activity panel names a big load and hides again; the R bridge keeps a progress state', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const el = await waitFor(() => root.querySelector('[data-loading]'), 3000, 'the loading element');
      // Over a network (Pages) the start's own icons and presets are still loading for a second or so; at rest it is hidden.
      // The fonts may start loading after that on a first visit, and their progress takes the bar: wait until nothing loads.
      await waitFor(() => el.hidden && !D.downloads.list().length, 15000, 'hidden at rest');
      shell.showLoading([{ name: 'webr/R.wasm', size: 16 * 1024 * 1024 }, { name: 'lucide/icons/x.svg', size: 500 }]);
      assert.ok(!el.hidden, 'shown for a big load');
      assert.equal(el.children[1].textContent, t('shell.loading', { name: 'webr', size: D.require('ui/i18n').formatBytes(16 * 1024 * 1024) }), 'the text span (the abort button comes after it)');
      shell.showLoading([{ name: 'lucide/icons/x.svg', size: 500 }]);
      assert.ok(el.hidden, 'small loads do not show');
      const bridge = D.require('data/r-bridge').bridge;
      assert.equal(bridge.progress, null, 'no progress before a start');
      assert.ok('unsubProgress' in bridge, 'the bridge subscribes when it starts');
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      root.remove();
    }
    return 'ok';
  }, 30000);

  test('loading: a large library file is read in turns, comes whole and can be asked for again (P-2070)', async (assert) => {
    // Bytes that do not repeat with the slices, of a length that ends in padding, in a wrapper whose pieces are all there at once.
    const bytes = new Uint8Array(12 * 1024 * 1024 + 1);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >> 11)) & 255;
    let b64 = '';
    for (let i = 0; i < bytes.length; i += 24573) b64 += btoa(String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + 24573))));
    assert.ok(b64.endsWith('='), 'the last group is padded');
    const name = 'tests/loading-large';
    const file = new TextEncoder().encode('Dataspatium.assets.register("' + name + '","base64","' + b64 + '");');
    const fake = async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < file.length; i += 16384) c.enqueue(file.slice(i, i + 16384)); c.close(); } }), { status: 200 });
    const turns = D.require('platform/turns'); const pace = turns.pace; let rests = 0;
    // Every step is due here, so that what is counted does not hang on how fast the machine is.
    turns.pace = () => ({ due: () => true, rest: () => { rests++; return turns.next(); } });
    let read = 0; let got;
    try {
      await D.assets.fetchScript('vendor/fake/loading-large.js', { name, size: bytes.length, fileSize: file.length }, { fetch: fake });
      read = rests;
      got = new Uint8Array(await D.assets.load(name));
    } finally { turns.pace = pace; }
    assert.ok(read >= 100, 'the page got its turn while the file was read: ' + read);
    assert.ok(rests - read >= 10, 'and while its text became bytes: ' + (rests - read));
    assert.equal(got.length, bytes.length, 'the whole file');
    let wrong = -1;
    for (let i = 0; i < bytes.length; i++) if (got[i] !== bytes[i]) { wrong = i; break; }
    assert.equal(wrong, -1, 'the same bytes');
    assert.equal(/** @type {ArrayBuffer} */ (await D.assets.load(name)).byteLength, bytes.length, 'and whole the second time it is asked for');
    return read + ' + ' + (rests - read) + ' turns';
  }, 30000);
})();
