// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Dataspatium Mobil (mobile/app): a phone connects to a computer's offer, shows its code, receives a
 * bundle, lists and views the datasets inside it, keeps it, and can drop it again; and what the phone holds as a tree
 * (ui/tree in the simple mode): folders that fold and are remembered, a tap that opens, the actions behind ⋯ and a long
 * press, rows of 48 px, and the names and states a screen reader needs.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const p2p = D.require('platform/p2p');
  const mobile = D.require('mobile/app');

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label);
      await wait(50);
    }
  }
  const FOLDS = 'mobile.tree.folds';
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; };
  const pointer = (el, type, at, id) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));
  /** A press held past the tree's 500 ms, as a finger does. */
  async function longPress(el, id) { const at = centre(el); pointer(el, 'pointerdown', at, id); await wait(650); pointer(el, 'pointerup', at, id); }
  /** A box as wide as a phone, out of sight. */
  function phoneRoot() {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; top:0; width:360px; height:800px;';
    document.body.appendChild(root);
    return root;
  }
  /** The phone's own styles beside the app's (this page loads only the app's), so that what Mobil draws is measured with them. */
  async function mobileStyles() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../src/mobile/mobile.css', location.href).href;
    const loaded = new Promise((resolve) => { link.addEventListener('load', resolve, { once: true }); link.addEventListener('error', resolve, { once: true }); });
    document.head.appendChild(link);
    await loaded;
    return link;
  }
  /**
   * What a phone holds, as if a computer had sent it: a plain file, and then a bundle of three datasets, two of them in
   * Mätningar (one in its subfolder 2025), made from one real dataset file so that they open.
   */
  async function keepTreeBundle() {
    const datasets = D.require('data/datasets');
    const zip = D.require('platform/storage/zip');
    // Only what this test keeps is on the phone.
    for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
    const ds = await D.require('io/import').run(new File(['kommun;antal\nUmeå;3\nLuleå;4\nKiruna;5\n'], 'trad.csv', { type: 'text/csv' }), {}, null, 'Trädprov');
    const bytes = new Uint8Array(await datasets.exportBytes(ds.id));
    await datasets.remove(ds.id);
    const entry = (id, name, kind, folder) => ({ id, kind, name, rowCount: 3, columnCount: 2, file: `datasets/${id}.sqlite`, folder });
    const list = [entry('m1', 'Mätpunkter', 'table', 'Mätningar/2025'), entry('m2', 'Kommuner', 'table', 'Mätningar'), entry('m3', 'Rapport', 'document', '')];
    const parts = { 'manifest.json': JSON.stringify({ app: 'Dataspatium', kind: 'bundle', format: 2, name: 'Trädpaket', datasets: list }) };
    for (const d of list) parts[d.file] = bytes.slice();
    const file = await mobile.keep(new Blob(['a;b\n1;2\n'], { type: 'text/csv' }), 'lista.csv', '');
    const bundle = await mobile.keep(await zip.createZip(parts), 'trad.dataspatium.zip', 'Provdatorn');
    return { B: bundle.id, F: file.id };
  }
  /** The rows of the tree the app drew last. */
  function rowsOf(app) {
    const el = () => app.treeView.el;
    return {
      ids: () => app.treeView.rows().map((r) => r.id),
      row: (id) => /** @type {HTMLElement} */ (el().querySelector(`[data-key="${CSS.escape(id)}"]`)),
      main: (id) => /** @type {HTMLElement} */ (el().querySelector(`[data-key="${CSS.escape(id)}"] > [data-part="main"]`)),
    };
  }
  async function cleanTree(app, root) {
    if (app) app.destroy();
    const m = D.require('ui/menu').current(); if (m) m.close(false);
    for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
    await D.require('platform/storage/idb').deleteSetting(FOLDS).catch(() => {});
    root.remove();
  }

  test('mobile: the phone page connects, shows its code, receives a bundle and views the datasets inside it', async (assert) => {
    const datasets = D.require('data/datasets');
    const workspace = D.require('data/workspace');
    const ds = await D.require('io/import').run(new File(['kommun;antal\nUmeå;3\nLuleå;4\nKiruna;5\n'], 'mobil.csv', { type: 'text/csv' }), {}, null, 'Mobiltest');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:400px; height:800px;';
    document.body.appendChild(root);
    let app = null; let computer = null;
    try {
      const bundle = await workspace.bundle({ name: 'Mobilpaket', datasetIds: [ds.id], include: { charts: false, dashboards: false, documents: false, notebooks: false, scripts: false }, author: 'Testaren', message: 'Hej från datorn' });
      computer = p2p.offer();
      await waitFor(() => computer.offerPayload, 10000, 'offer');
      // The phone has its own certificate; it opens the page from the QR code, so the offer is in the hash.
      const certB = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' });
      app = await mobile.start(root, { hash: '#o=' + computer.offerPayload, certificate: certB });
      assert.equal(app.state.screen, 'connect');
      await waitFor(() => app.state.session && app.state.session.answerCode, 10000, 'answer code');
      await waitFor(() => root.querySelector('.dm-m-identity') && root.querySelector('.dm-m-identity').textContent === app.state.session.answerCode, 3000, 'code shown on the phone');
      await computer.acceptAnswer(app.state.session.answerCode);
      await waitFor(() => computer.state === 'connected' && app.state.session.state === 'connected' && computer.peerInfo && app.state.session.peerInfo, 15000, 'connected');
      await waitFor(() => root.querySelector('.dm-m-code') && root.querySelector('.dm-m-code').textContent === computer.code, 3000, 'verification code on the phone');
      // The computer sends the bundle; the phone asks and the user accepts.
      const sending = computer.send([{ name: 'Mobilpaket.dataspatium.zip', type: 'application/zip', data: bundle.blob, kind: 'bundle' }]);
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 8000, 'incoming dialog');
      assert.ok(dlg.textContent.includes('Mobilpaket.dataspatium.zip') && dlg.textContent.includes(computer.code), 'dialog names the file and shows the code');
      /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('mobile.incoming.accept')).querySelector('button')).click();
      const res = await sending;
      assert.equal(res.confirmed.length, 1, 'confirmed by the phone');
      await waitFor(() => app.state.bundles.length === 1, 8000, 'bundle kept');
      const b = app.state.bundles[0];
      assert.equal(b.kind, 'bundle');
      assert.equal(b.title, 'Mobilpaket');
      assert.equal(b.message, 'Hej från datorn');
      assert.equal(b.datasets.length, 1);
      assert.equal(b.datasets[0].name, 'Mobiltest');
      assert.ok(b.from, 'remembers who sent it: ' + b.from);
      const again = await mobile.listBundles();
      assert.equal(again[0].id, b.id, 'stored in IndexedDB');
      // Back to the start: the bundle is listed; open it and view the dataset.
      app.back();
      assert.equal(app.state.screen, 'start');
      assert.ok(root.textContent.includes('Mobilpaket'), 'listed on the start screen');
      await app.openBundle(b.id);
      assert.ok(root.textContent.includes('Mobiltest') && root.textContent.includes('Hej från datorn'), 'bundle screen shows the dataset and the message');
      await app.openDatasetView(b, b.datasets[0]);
      await waitFor(() => app.state.view && app.state.view.data && app.state.view.data.length === 3, 8000, 'rows loaded');
      assert.equal(root.querySelectorAll('.dm-m-table tbody tr').length, 3, 'three rows in the table');
      assert.ok(root.textContent.includes('Kiruna'), 'values shown');
      app.state.filter = 'Lule';
      await app.loadRows();
      assert.equal(app.state.view.data.length, 1, 'filter narrows the rows');
      assert.equal(app.state.view.shown, 1);
      app.back();
      assert.equal(app.state.screen, 'bundle');
      assert.ok(!app.state.view, 'engine closed on leaving the table');
      // Drop it again.
      await mobile.removeBundle(b.id);
      assert.equal((await mobile.listBundles()).length, 0, 'removed');
      assert.equal(await mobile.loadBlob(b.id), null, 'blob removed');
      return 'ok';
    } finally {
      if (app) app.destroy();
      if (computer) computer.close();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      for (const b of await mobile.listBundles()) await mobile.removeBundle(b.id);
      for (const p of await p2p.peers()) await p2p.forget(p.id);
      await datasets.remove(ds.id);
      root.remove();
    }
  }, 60000);

  test('mobile: a plain file and a bundle are described from their contents', async (assert) => {
    const plain = await mobile.describe(new Blob(['a;b\n1;2\n'], { type: 'text/csv' }), 'tabell.csv');
    assert.equal(plain.kind, 'file');
    assert.equal(plain.datasets.length, 0);
    const zip = D.require('platform/storage/zip');
    const blob = await zip.createZip({ 'manifest.json': JSON.stringify({ app: 'Dataspatium', kind: 'bundle', name: 'Litet paket', author: 'A', message: 'M', datasets: [{ id: 'x', name: 'X', rowCount: 2, columnCount: 1, file: 'datasets/x.sqlite' }], charts: [{ id: 'c' }] }), 'datasets/x.sqlite': new Uint8Array([1, 2, 3]) });
    const described = await mobile.describe(blob, 'paket.zip');
    assert.equal(described.kind, 'bundle');
    assert.equal(described.title, 'Litet paket');
    assert.equal(described.datasets.length, 1);
    assert.equal(described.counts.charts, 1);
    const missing = await zip.createZip({ 'manifest.json': JSON.stringify({ datasets: [{ id: 'y', name: 'Y', file: 'datasets/y.sqlite' }] }) });
    assert.equal((await mobile.describe(missing, 'trasigt.zip')).datasets.length, 0, 'datasets without a file in the zip are left out');
    // A bundle that lost its name (and its type) is known by its contents.
    const renamed = await mobile.describe(new Blob([await blob.arrayBuffer()]), 'paket');
    assert.deepEqual([renamed.kind, renamed.title], ['bundle', 'Litet paket'], 'a bundle without .zip');
    return 'ok';
  });

  test('mobile: what the phone holds is a tree: a bundle folds out to its folders and datasets, a tap opens, and the folds are kept', async (assert) => {
    const idb = D.require('platform/storage/idb');
    const root = phoneRoot();
    let app = null;
    try {
      const { B, F } = await keepTreeBundle();
      app = await mobile.start(root, { hash: '' });
      await D.require('ui/tree').memory(FOLDS).ready;
      const { ids, row, main } = rowsOf(app);
      const el = app.treeView.el;
      assert.ok(root.contains(el) && el.classList.contains('dm-m-tree') && el.classList.contains('dm-tree-simple'), 'the received list is the tree in the simple mode');
      assert.equal(el.getAttribute('aria-label'), t('mobile.received.title'));
      // The models on the server open in the whole app (PLAN 25 T2, F505 a).
      const models = root.querySelector('[data-mobile-models]');
      assert.ok(models && models.textContent.includes(t('mobile.models.open')), 'the start page leads to the models on the server');
      assert.deepEqual(ids(), ['b:' + B, 'b:' + F], 'newest first, the bundle folded at first');
      assert.ok(!el.querySelector('input[type="checkbox"]') && !el.querySelector('[draggable]'), 'no check boxes and no dragging');
      // A tap on the bundle folds it out: the folders first, then the datasets, each with its kind's symbol and a second line.
      main('b:' + B).click();
      assert.equal(app.state.screen, 'start', 'a bundle folds; it does not open');
      assert.deepEqual(ids(), ['b:' + B, `f:${B}:Mätningar`, `f:${B}:Mätningar/2025`, `d:${B}:m1`, `d:${B}:m2`, `d:${B}:m3`, 'b:' + F]);
      assert.ok(row(`d:${B}:m3`).querySelector('dm-icon[name="file-text"]'), 'a document\'s symbol');
      assert.ok(row(`d:${B}:m1`).querySelector('dm-icon[name="table"]'), 'a table\'s symbol');
      assert.equal(row(`d:${B}:m1`).querySelector('.dm-list-sub').textContent, t('mobile.dataset.sub', { rows: '3', cols: '2' }), 'the second line');
      assert.ok(row('b:' + B).querySelector('.dm-list-sub').textContent.includes(t('mobile.from', { name: 'Provdatorn' })), 'a bundle says where it came from');
      assert.equal(row(`f:${B}:Mätningar`).querySelector('.dm-tree-count').textContent, '2', 'a folder counts what it holds');
      assert.ok(row('b:' + F).querySelector('dm-icon[name="file"]') && !row('b:' + F).querySelector('[data-part="toggle"]'), 'a plain file is a leaf');
      assert.ok(el.classList.contains('dm-tree-guides') && row(`d:${B}:m1`).querySelectorAll('.dm-tree-guide').length === 3, 'guide lines down to the dataset');
      // The toggle folds a folder; the folds are kept in the browser and come back when the page is drawn again.
      /** @type {HTMLElement} */ (row(`f:${B}:Mätningar`).querySelector('[data-part="toggle"]')).click();
      const folded = ['b:' + B, `f:${B}:Mätningar`, `d:${B}:m3`, 'b:' + F];
      assert.deepEqual(ids(), folded, 'the folder folded');
      await waitFor(async () => { const v = (await idb.getSetting(FOLDS, [])) || []; return v.includes('b:' + B) && v.includes(`f:${B}:Mätningar`); }, 3000, 'the folds kept in the browser');
      app.render();
      assert.deepEqual(rowsOf(app).ids(), folded, 'drawn again as it was');
      // A bundle's page lists its datasets in the same tree, with the same folds; a tap on a dataset opens it.
      await app.openBundle(B);
      assert.equal(app.state.screen, 'bundle');
      assert.deepEqual(rowsOf(app).ids(), [`f:${B}:Mätningar`, `d:${B}:m3`], 'the bundle\'s page has the same folds');
      rowsOf(app).main(`d:${B}:m3`).click();
      await waitFor(() => app.state.screen === 'dataset' && app.state.view && app.state.view.data && app.state.view.data.length === 3, 8000, 'the dataset open');
      assert.equal(app.state.view.name, 'Rapport');
      app.back(); app.back();
      assert.equal(app.state.screen, 'start');
      // From the start page: a tap on the folder folds it out again, and a tap on a dataset opens it, with its bundle to go back to.
      rowsOf(app).main(`f:${B}:Mätningar`).click();
      assert.ok(rowsOf(app).ids().includes(`d:${B}:m2`), 'a tap on a folder folds it out');
      rowsOf(app).main(`d:${B}:m2`).click();
      await waitFor(() => app.state.screen === 'dataset' && app.state.view && app.state.view.name === 'Kommuner', 8000, 'the dataset open from the start page');
      app.back();
      assert.ok(app.state.screen === 'bundle' && app.state.bundle.id === B, 'back to its bundle');
      app.back();
      // A plain file opens its own page.
      rowsOf(app).main('b:' + F).click();
      await waitFor(() => app.state.screen === 'bundle' && app.state.bundle && app.state.bundle.id === F, 3000, 'the file\'s page');
      assert.ok(root.textContent.includes(t('mobile.file.plain')));
      app.back();
      return 'ok';
    } finally { await cleanTree(app, root); }
  }, 60000);

  test('mobile: in Safari the page and the app say once that a site\'s data goes after seven days, and nowhere else (P-583)', async (assert) => {
    const advice = D.require('platform/storage/safari-advice'); const idb = D.require('platform/storage/idb');
    const KIT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
    const mac = { userAgent: KIT + 'Version/27.3 Safari/605.1.15', touch: false, protocol: 'https:', installed: false };
    const phone = Object.assign({}, mac, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1', touch: true });
    const but = (env, change) => advice.place(Object.assign({}, env, change));
    assert.equal(advice.place(mac), 'mac'); assert.equal(advice.place(phone), 'touch');
    assert.equal(but(mac, { touch: true }), 'touch', 'an iPad says it is a Mac');
    assert.equal(but(phone, { installed: true }), null, 'on the home screen'); assert.equal(but(mac, { protocol: 'file:' }), null, 'from a folder');
    for (const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0', KIT + 'Chrome/158.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:160.0) Gecko/20100101 Firefox/160.0', phone.userAgent.replace('Version/27.3', 'CriOS/158.0.0.0'),
      'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36']) assert.equal(but(mac, { userAgent: ua }), null, ua);
    const here = /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent) && /^https?:$/.test(location.protocol);
    assert.equal(advice.place(), here ? 'mac' : null, 'in the browser of this run');
    const kept = {}; for (const page of ['app', 'mobile']) { kept[page] = await idb.getSetting(advice.key(page), false); await idb.setSetting(advice.key(page), false); }
    const root = phoneRoot(); let app = null;
    const card = () => root.querySelector('[data-mobile-advice]');
    try {
      app = await mobile.start(root, { hash: '' });
      assert.equal(!!card(), here, 'only in Safari, of the browsers the tests run in');
      app.destroy(); root.textContent = '';
      app = await mobile.start(root, { hash: '', browser: phone });
      assert.ok(card() && card().textContent.includes(t('safari.advice.touch')), 'on the start page');
      card().querySelector('dm-button button').click();
      assert.equal(card(), null, 'gone when it is read');
      await waitFor(() => idb.getSetting(advice.key('mobile'), false), 3000, 'remembered');
      app.destroy(); root.textContent = '';
      app = await mobile.start(root, { hash: '', browser: phone });
      assert.equal(card(), null, 'and not again');
      // The app: a notice and a line in the log, once.
      const { Shell } = D.require('ui/shell'); const said = []; const logged = [];
      const shell = { log: (m) => logged.push(m), toast: (m, o) => said.push([m, o]), store: { get: () => ({ datasets: [{}] }) }, backupNow() {} };
      await Shell.prototype.safariNotice.call(shell, mac); await Shell.prototype.safariNotice.call(shell, mac);
      assert.ok(said.length === 1 && logged.length === 1 && said[0][0] === t('safari.advice.mac') && said[0][1].action.label === t('backup.now'), 'once, with a backup at hand');
      return 'ok';
    } finally {
      if (app) app.destroy(); root.remove();
      for (const page of ['app', 'mobile']) await idb.setSetting(advice.key(page), kept[page]);
    }
  }, 30000);

  test('mobile: a QR code is scanned without the browser\'s own reader, and a scan that is cancelled gives nothing and turns the camera off (P-580)', async (assert) => {
    const root = phoneRoot();
    const media = navigator.mediaDevices;
    if (!media || typeof HTMLCanvasElement.prototype.captureStream !== 'function') { root.remove(); return 'no camera or canvas stream in this browser'; }
    const text = 'https://marwiss.github.io/Dataspatium/m/#o=eyJ2IjoxfQ';
    const rows = await D.require('ui/qr').matrix(text);
    const px = 6; const canvas = document.createElement('canvas'); canvas.width = canvas.height = (rows.length + 8) * px;
    const g = canvas.getContext('2d');
    const draw = (code) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000';
      if (code) rows.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect((c + 4) * px, (r + 4) * px, px, px); }));
    };
    const streams = [];
    const ownMedia = Object.getOwnPropertyDescriptor(media, 'getUserMedia');
    const own = Object.getOwnPropertyDescriptor(globalThis, 'BarcodeDetector');
    Object.defineProperty(media, 'getUserMedia', { configurable: true, value: async () => { const s = canvas.captureStream(10); streams.push(s); return s; } });
    Object.defineProperty(globalThis, 'BarcodeDetector', { value: undefined, configurable: true, writable: true });
    const ticking = setInterval(() => draw(code), 100);
    let code = false; let app = null;
    const off = (s) => s.getTracks().every((tr) => tr.readyState === 'ended');
    draw(false);
    try {
      app = await mobile.start(root, { hash: '' });
      assert.ok(app.canScan(), 'the button is there without a BarcodeDetector');
      const connected = []; app.connectTo = async (payload) => { connected.push(payload); };
      const cancelled = app.scanText(() => true);
      await waitFor(() => root.querySelector('.dm-m-video'), 10000, 'the camera on the page');
      app.stopScan(); app.render();
      assert.equal(await cancelled, null, 'cancelled');
      assert.ok(off(streams[0]), 'the camera is off');
      // A picture that never starts leaves the user with a way out, on any screen; one that is refused is told, camera off.
      const play = HTMLMediaElement.prototype.play;
      try {
        HTMLMediaElement.prototype.play = () => new Promise(() => {});
        app.state.screen = 'settings';
        const stuck = app.scanText(() => true, 'Rikta kameran hit');
        await waitFor(() => root.querySelector('.dm-m-video'), 10000, 'the camera\'s place although the picture never starts');
        assert.ok(root.textContent.includes('Rikta kameran hit') && !root.querySelector('dm-select'), 'instead of the screen it was started from');
        Array.from(root.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('mobile.scan.cancel')).querySelector('button').click();
        assert.equal(await stuck, null, 'cancelled with the button');
        assert.ok(off(streams[1]) && root.querySelector('dm-select'), 'back on the screen, the camera off');
        const back = app.scanText(() => true);
        await waitFor(() => root.querySelector('.dm-m-video'), 10000, 'the camera once more');
        app.back();
        assert.equal(await back, null, 'the back button stops the scan');
        assert.ok(off(streams[2]) && app.state.screen === 'settings', 'and stays on the screen');
        HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
        const err = await app.scanText(() => true).catch((e) => e);
        assert.ok(err && err.name === 'NotAllowedError' && off(streams[3]) && !root.querySelector('.dm-m-video'), 'a refusal is told');
      } finally { HTMLMediaElement.prototype.play = play; }
      app.state.screen = 'start'; app.render();
      const scanning = app.scan();
      await waitFor(() => root.querySelector('.dm-m-video'), 10000, 'the camera again');
      code = true;
      await waitFor(() => connected.length, 15000, 'the code read');
      await scanning;
      assert.deepEqual(connected, ['eyJ2IjoxfQ'], 'what the code carries');
      assert.ok(off(streams[4]) && !root.querySelector('.dm-m-video'), 'the camera is off after the code');
      return 'ok';
    } finally {
      clearInterval(ticking);
      if (ownMedia) Object.defineProperty(media, 'getUserMedia', ownMedia); else delete (/** @type {any} */ (media).getUserMedia);
      if (own) Object.defineProperty(globalThis, 'BarcodeDetector', own); else delete (/** @type {any} */ (globalThis).BarcodeDetector);
      if (app) app.destroy(); root.remove();
    }
  }, 60000);

  test('mobile: the page is not drawn anew under a finger, so that its tap is not lost, and is drawn when the finger is lifted (P-1819)', async (assert) => {
    const root = phoneRoot(); let app = null;
    try {
      app = await mobile.start(root, { hash: '' });
      const gear = () => /** @type {HTMLElement} */ (root.querySelector(`button[aria-label="${t('mobile.settings')}"]`)); const send = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 7, pointerType: 'touch' }));
      const first = gear(); assert.ok(first, 'the settings');
      send(first, 'pointerdown'); app.render(); assert.ok(first.isConnected, 'still under the finger');
      send(first, 'pointerup'); app.render(); assert.ok(first.isConnected, 'until the click has come'); first.click(); assert.equal(app.state.screen, 'settings', 'the tap took'); assert.ok(!first.isConnected, 'and the page is drawn at once');
      app.go('start'); const next = gear(); send(next, 'pointerdown'); app.render(); send(next, 'pointercancel'); await waitFor(() => !next.isConnected, 3000, 'drawn when the press became a scroll');
      const last = gear(); send(root, 'pointerdown'); app.render(); assert.ok(!last.isConnected, 'a finger beside the buttons holds nothing up');
      return 'ok';
    } finally { if (app) app.destroy(); root.remove(); }
  }, 20000);

  test('mobile: what waits for the computer is written on the phone before it is said to wait, and until the computer has it', async (assert) => {
    const root = phoneRoot(); let app = null; const idb = D.require('platform/storage/idb'); const own = idb.setSetting; const was = await idb.getSetting('mobile.queue', []);
    const kept = async () => (await idb.getSetting('mobile.queue', [])).map((x) => x.id);
    try {
      app = await mobile.start(root, { hash: '' }); app.go('settings');
      idb.setSetting = async (key, value) => { if (key === 'mobile.queue') await wait(150); return own(key, value); };
      const saved = app.enqueue({ id: 'prov:1', build: () => sent });
      await wait(30); assert.equal(app.state.screen, 'settings', 'not said before it is written');
      await saved; assert.deepEqual([app.state.screen, (await kept()).includes('prov:1')], ['start', true], 'said and written');
      let answer = /** @type {any} */ (null); const sent = new Promise((r) => { answer = r; });
      idb.setSetting = own;
      const going = app.sendQueued(); const next = app.enqueue({ id: 'prov:2' }); await next;
      assert.deepEqual((await kept()).filter((x) => x.startsWith('prov:')), ['prov:1', 'prov:2'], 'on its way it is still kept, with what came after');
      answer({ items: [], done: () => {} }); await going; await waitFor(async () => (await kept()).join() === 'prov:2', 3000, 'gone when it was sent');
      return 'ok';
    } finally { idb.setSetting = own; if (app) app.destroy(); await own('mobile.queue', was); root.remove(); }
  }, 20000);

  test('mobile: photos, a film and notes whose sending is broken off by a closed page come to the computer once each (P-1928)', async (assert) => {
    const root = phoneRoot(); const idb = D.require('platform/storage/idb'); const handoff = D.require('platform/storage/handoff'); const QUEUE = 'mobile.queue';
    const certificate = await RTCPeerConnection.generateCertificate(/** @type {any} */ ({ name: 'ECDSA', namedCurve: 'P-256' }));
    const noise = (n, seed) => { const a = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; a[i] = x >>> 16; } return a; };
    const files = { 'prov-bild.jpg': noise(90000, 3), 'prov-film.mp4': noise(4 * 1024 * 1024, 5), 'prov-anteckning.txt': new TextEncoder().encode('Fukt vid fönstret') };
    let app = /** @type {any} */ (null); let computer = /** @type {any} */ (null); const got = []; const asked = []; const made = [];
    /** A computer as Enheter is one, and the phone that opens its code; what waits goes by itself. @param {(item: any) => Promise<any>} [keep] */
    const connect = async (keep) => {
      if (computer) computer.close();
      computer = p2p.offer(); computer.knows = handoff.knows; computer.keep = keep || ((x) => handoff.put('received', x.blob, x.name, { kind: x.kind, key: x.key, sha256: x.sha256, hold: true }));
      computer.on('offer', (o) => { asked.push(o.items.map((x) => x.name)); o.accept(); }); computer.on('item', (x) => got.push(x)); computer.on('error', () => {});
      await waitFor(() => computer.offerPayload, 10000, 'offer'); await app.connectTo(computer.offerPayload);
      await waitFor(() => app.state.session.answerCode, 10000, 'answer code'); return computer.acceptAnswer(app.state.session.answerCode);
    };
    const queued = async () => (await idb.getSetting(QUEUE, [])).filter((x) => made.includes(x.id));
    /** The page closed with the queue as it was written then: the page of this test goes on, a closed one writes nothing more. @param {any[]} left */
    const reopened = async (left) => { app.closeSession(); await waitFor(() => !app.sending.length, 10000, 'the old page to give up'); await wait(100); app.destroy(); await idb.setSetting(QUEUE, left); app = await mobile.start(root, { hash: '', certificate }); };
    await handoff.clear('received'); await idb.setSetting(QUEUE, []);
    try {
      for (const [name, bytes] of Object.entries(files)) made.push((await mobile.keep(new Blob([bytes]), name, '')).id);
      app = await mobile.start(root, { hash: '', certificate });
      for (const id of made) await app.enqueue(app.state.bundles.find((b) => b.id === id));
      const first = await queued(); assert.equal(new Set(first.map((x) => x.key)).size, 3, 'each with a key of its own');
      // The computer has no room: the phone is told so, and nothing leaves the queue.
      await connect(async () => { throw new Error('full'); }); await waitFor(() => computer.state === 'connected' && asked.length === 1 && !app.sending.length, 20000, 'the refusal');
      assert.deepEqual([got.length, app.state.queue.length, (await queued()).length], [0, 3, 3], 'not confirmed, and still waiting');
      // Closed in the middle of the film.
      await connect(); await new Promise((resolve) => computer.on('progress', (p) => { if (p.name === 'prov-film.mp4' && p.received > 1e6 && p.received < 3e6) { computer.close(); resolve(null); } }));
      const left = await queued(); assert.deepEqual(left, first, 'all three are kept, with their keys, until the sending is over');
      await reopened(left); assert.equal(app.state.queue.length, 3, 'and wait when the page is opened again');
      const before = got.length; await connect(); await waitFor(async () => !app.sending.length && !(await queued()).length && got.length === 3, 30000, 'the rest');
      assert.ok(before >= 1 && !asked[asked.length - 1].includes('prov-bild.jpg'), 'the photo, which had come, is not asked about again: ' + asked[asked.length - 1]);
      assert.deepEqual(got.map((x) => x.name).sort(), Object.keys(files).sort(), 'each once');
      for (const x of got) { const a = new Uint8Array(await x.blob.arrayBuffer()); const b = files[x.name]; assert.ok(a.length === b.length && a.every((v, i) => v === b[i]), x.name + ' whole'); }
      assert.equal(await handoff.count('received'), 3, 'each lies once with the computer');
      // Closed when all had come but before the queue said so, and the computer has read them in since.
      await handoff.clear('received'); await reopened(left); const times = asked.length;
      await connect(); await waitFor(async () => !app.sending.length && !(await queued()).length, 20000, 'the queue to empty');
      assert.deepEqual([got.length, asked.length, await handoff.count('received')], [3, times, 0], 'nothing comes again, and nobody is asked');
      // A queue from before things had keys is sent as well, and what is sent again on purpose comes again.
      await reopened([{ id: made[2], all: false }]); assert.ok((await queued())[0].key, 'it gets a key at once');
      await connect(); await waitFor(async () => got.length === 4 && !(await queued()).length, 20000, 'the old queue'); assert.equal(got[3].name, 'prov-anteckning.txt');
      return 'ok';
    } finally {
      if (app) { app.closeSession(); await wait(100); app.destroy(); } if (computer) computer.close(); await handoff.clear('received'); await idb.setSetting(QUEUE, []);
      for (const id of made) await mobile.removeBundle(id); root.remove();
    }
  }, 120000);

  test('mobile: what is typed in a field is 16 px on a touch screen, so that Safari does not zoom in, and as before elsewhere (P-581)', async (assert) => {
    const root = phoneRoot();
    try {
      const field = document.createElement('input'); field.className = 'dm-field'; const area = document.createElement('textarea'); area.className = 'dm-field';
      root.append(field, area);
      const want = matchMedia('(pointer: coarse)').matches ? '16px' : '13px';
      assert.deepEqual([getComputedStyle(field).fontSize, getComputedStyle(area).fontSize], [want, want]);
      // The touch rule itself, also in a run with a mouse: the token becomes 16 px.
      const rules = Array.from(document.styleSheets).filter((s) => /tokens\.css/.test(s.href || '')).flatMap((s) => { try { return Array.from(s.cssRules); } catch (_e) { return []; } });
      if (rules.length) {
        const touch = /** @type {any} */ (rules.find((r) => (/** @type {any} */ (r)).conditionText === '(pointer: coarse)'));
        assert.equal(touch && touch.cssRules[0].style.getPropertyValue('--dm-text-field').trim(), '1rem');
      }
      root.style.setProperty('--dm-text-field', '1rem');
      assert.deepEqual([getComputedStyle(field).fontSize, getComputedStyle(area).fontSize], ['16px', '16px'], 'the fields follow the token');
      return 'ok';
    } finally { root.remove(); }
  }, 10000);

  test('mobile: with many rows a search box over the tree shows the names that match with their bundles and folders, and says when none does', async (assert) => {
    const root = phoneRoot();
    let app = null;
    try {
      const { B } = await keepTreeBundle();
      app = await mobile.start(root, { hash: '' });
      await D.require('ui/tree').memory(FOLDS).ready;
      assert.ok(!root.querySelector('[data-tree-search]'), 'seven rows: no search box');
      // Two more files make nine rows (F155 a).
      await mobile.keep(new Blob(['x\n1\n'], { type: 'text/csv' }), 'extra-1.csv', '');
      await mobile.keep(new Blob(['x\n2\n'], { type: 'text/csv' }), 'extra-2.csv', '');
      app.state.bundles = await mobile.listBundles();
      app.render();
      const box = /** @type {any} */ (root.querySelector('[data-tree-search]'));
      assert.ok(box, 'nine rows: a search box');
      const none = /** @type {HTMLElement} */ (root.querySelector('[data-tree-nomatch]'));
      assert.ok(none.hidden, 'nothing to say before a search');
      const type = (text) => { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); };
      type('kommun');
      assert.deepEqual(rowsOf(app).ids(), ['b:' + B, `f:${B}:Mätningar`, `d:${B}:m2`], 'the dataset that matches, inside its bundle and folder, folded out');
      assert.ok(none.hidden && root.contains(box) && app.treeView.el.isConnected, 'filtered in place: the box stays');
      type('extra-2');
      assert.equal(rowsOf(app).ids().length, 1, 'a file by its name');
      type('zzz');
      assert.ok(!none.hidden && rowsOf(app).ids().length === 0, 'no match is said in words');
      app.render();
      assert.equal(/** @type {any} */ (root.querySelector('[data-tree-search]')).value, 'zzz', 'the search is kept when the page is drawn again');
      type('');
      const cleared = rowsOf(app).ids();
      assert.ok(cleared.length === 4 && cleared.includes('b:' + B) && !cleared.some((id) => !id.startsWith('b:')), 'cleared: the tree as it was, the bundle folded');
      return 'ok';
    } finally { await cleanTree(app, root); }
  }, 60000);

  test('mobile: the ⋯ on a row and a long press give the actions, the rows are 48 px high, and the tree has the names and states a screen reader needs', async (assert) => {
    const link = await mobileStyles();
    const root = phoneRoot();
    let app = null;
    try {
      const { B, F } = await keepTreeBundle();
      app = await mobile.start(root, { hash: '' });
      const { ids, row, main } = rowsOf(app);
      main('b:' + B).click();
      // Rows of 48 px, toggles of 44 px and a ⋯ as large as the row is high.
      for (const r of Array.from(app.treeView.el.querySelectorAll('[data-tree-row]'))) assert.ok(r.getBoundingClientRect().height >= 48, `48 px: ${r.getAttribute('data-key')} ${r.getBoundingClientRect().height}`);
      const toggle = /** @type {HTMLElement} */ (row('b:' + B).querySelector('[data-part="toggle"]')).getBoundingClientRect();
      assert.ok(toggle.width >= 44 && toggle.height >= 44, `the toggle 44 px: ${toggle.width}×${toggle.height}`);
      const more = /** @type {HTMLElement} */ (row('b:' + B).querySelector('dm-menu-button > button'));
      const box = more.getBoundingClientRect();
      assert.ok(box.width >= 48 && box.height >= 48, `the ⋯ 48 px: ${box.width}×${box.height}`);
      assert.equal(more.getAttribute('aria-label'), t('tree.menu', { name: 'Trädpaket' }), 'the ⋯ says whose actions it has');
      assert.equal(more.getAttribute('aria-haspopup'), 'menu');
      assert.ok(!row(`d:${B}:m1`).querySelector('dm-menu-button'), 'no ⋯ on a dataset: it only opens');
      assert.ok(row(`d:${B}:m1`).querySelector('.dm-list-sub').getBoundingClientRect().height > 0, 'the second line shows');
      // The ⋯: open, forward, send to the computer, remove.
      const want = ['open', 'forward', p2p.supported() ? 'computer' : null, 'delete'].filter(Boolean);
      const menuIds = () => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).map((b) => b.getAttribute('data-menu-item'));
      more.click();
      await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the menu of the ⋯');
      assert.deepEqual(menuIds(), want);
      /** @type {HTMLElement} */ (document.querySelector('.dm-menu [data-menu-item="open"]')).click();
      assert.ok(app.state.screen === 'bundle' && app.state.bundle.id === B, 'Öppna shows the bundle\'s page');
      app.back();
      // A long press on the file's row gives the same actions where the finger is; Skicka till datorn marks the row.
      await longPress(rowsOf(app).main('b:' + F), 21);
      await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the menu after a long press');
      assert.equal(document.querySelector('.dm-menu').getAttribute('aria-label'), t('tree.menu', { name: 'lista.csv' }));
      assert.deepEqual(menuIds(), want);
      assert.equal(app.state.screen, 'start', 'the press did not open the file');
      if (want.includes('computer')) {
        /** @type {HTMLElement} */ (document.querySelector('.dm-menu [data-menu-item="computer"]')).click();
        assert.equal(app.state.queue[0].id, F, 'queued for the computer');
        // Said once it is written on the phone.
        const badge = () => { const row = rowsOf(app).row('b:' + F); return row && row.querySelector('dm-badge'); };
        await waitFor(() => badge() && badge().textContent === t('mobile.tree.queued'), 3000, 'the row to say that it waits for the computer');
      } else key(document.activeElement, 'Escape');
      // A long press on a dataset: open it, or show its bundle's page.
      await longPress(rowsOf(app).main(`d:${B}:m3`), 22);
      await waitFor(() => document.querySelector('.dm-menu'), 2000, 'the menu of a dataset');
      assert.deepEqual(menuIds(), ['open', 'bundle']);
      /** @type {HTMLElement} */ (document.querySelector('.dm-menu [data-menu-item="bundle"]')).click();
      assert.ok(app.state.screen === 'bundle' && app.state.bundle.id === B, 'Visa paketet');
      app.back();
      // As an ARIA tree (a mouse or a keyboard): levels, sizes, places and the folded state; the keys of the desktop's tree.
      const view = app.treeView;
      view.update({ aria: 'tree' });
      const m = rowsOf(app).main;
      assert.equal(view.el.getAttribute('role'), 'tree');
      assert.equal(m('b:' + B).getAttribute('role'), 'treeitem');
      assert.equal(m('b:' + B).getAttribute('aria-level'), '1');
      assert.equal(m('b:' + B).getAttribute('aria-expanded'), 'true');
      assert.equal(m(`d:${B}:m1`).getAttribute('aria-level'), '4');
      assert.equal(m(`d:${B}:m1`).getAttribute('aria-expanded'), null, 'a dataset has no folded state');
      assert.equal(m(`f:${B}:Mätningar`).getAttribute('aria-setsize'), '2');
      assert.equal(m('b:' + F).getAttribute('aria-posinset'), '2');
      assert.equal(view.el.querySelectorAll('[data-part="main"][tabindex="0"]').length, 1, 'one tab stop in the tree');
      m('b:' + B).focus();
      key(m('b:' + B), 'ArrowDown');
      assert.equal(document.activeElement, m(`f:${B}:Mätningar`), 'Down');
      key(document.activeElement, 'ArrowLeft');
      assert.equal(m(`f:${B}:Mätningar`).getAttribute('aria-expanded'), 'false', 'Left folds');
      key(document.activeElement, 'ArrowRight');
      assert.equal(m(`f:${B}:Mätningar`).getAttribute('aria-expanded'), 'true', 'Right folds out');
      const a = /** @type {HTMLElement} */ (document.activeElement);
      if (a.matches(':focus-visible')) assert.ok(getComputedStyle(a).outlineStyle !== 'none' && parseFloat(getComputedStyle(a).outlineOffset) <= 0, 'a focus ring inside the row');
      assert.deepEqual(D.require('tests/a11y').audit(view.el), [], 'the accessibility check as a tree');
      // As buttons (the phones' screen readers): each row a button with its folded state, and the ⋯ a button of its own.
      view.update({ aria: 'buttons' });
      assert.equal(view.el.getAttribute('role'), 'group');
      assert.equal(m('b:' + B).getAttribute('role'), 'button');
      assert.equal(m('b:' + B).getAttribute('aria-expanded'), 'true');
      assert.equal(m(`d:${B}:m1`).getAttribute('role'), 'button');
      assert.equal(m(`d:${B}:m1`).getAttribute('aria-level'), null);
      assert.deepEqual(D.require('tests/a11y').audit(view.el), [], 'the accessibility check as buttons');
      assert.ok(ids().length === 7, 'all rows still there');
      return 'ok';
    } finally { link.remove(); await cleanTree(app, root); }
  }, 60000);

  test('mobile: on the real phone page at 360 px the tree\'s rows are 48 px high with their second line, and nothing scrolls sideways', async (assert) => {
    if (location.protocol === 'file:') return 'file://: the phone page runs from a web address';
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:absolute; left:-10000px; width:360px; height:800px; border:0;';
    frame.src = new URL('../m/index.html', location.href).href;
    document.body.appendChild(frame);
    let app = null;
    try {
      const win = await waitFor(() => { const w = /** @type {any} */ (frame.contentWindow); return w && w.Dataspatium && w.Dataspatium.mobile ? w : null; }, 30000, 'the phone page');
      const doc = frame.contentDocument;
      app = win.Dataspatium.mobile;
      const phone = win.Dataspatium.require('mobile/app');
      const list = [{ id: 'n1', kind: 'table', name: 'En datamängd med ett namn som är för långt för en telefon', rowCount: 12, columnCount: 4, file: 'datasets/n1.sqlite', folder: 'Mätningar/2025' }];
      const blob = await win.Dataspatium.require('platform/storage/zip').createZip({ 'manifest.json': JSON.stringify({ kind: 'bundle', name: 'Smalt paket', datasets: list }), 'datasets/n1.sqlite': new win.Uint8Array([1, 2, 3]) });
      const kept = await phone.keep(blob, 'smalt.dataspatium.zip', 'Datorn');
      app.state.bundles = await phone.listBundles();
      app.render();
      const el = app.treeView.el;
      /** @type {HTMLElement} */ (el.querySelector(`[data-key="b:${kept.id}"] > [data-part="main"]`)).click();
      const rows = Array.from(el.querySelectorAll('[data-tree-row]')).filter((r) => r.getAttribute('data-key').includes(kept.id));
      assert.equal(rows.length, 4, 'the bundle, two folders and the dataset');
      for (const r of rows) assert.ok(r.getBoundingClientRect().height >= 48, `48 px: ${r.getAttribute('data-key')} ${r.getBoundingClientRect().height}`);
      for (const b of Array.from(el.querySelectorAll('[data-part="toggle"], dm-menu-button > button'))) assert.ok(b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44, 'at least 44 px: ' + b.outerHTML.slice(0, 60));
      const sub = el.querySelector(`[data-key="d:${kept.id}:n1"] .dm-list-sub`);
      assert.ok(sub && win.getComputedStyle(sub).display !== 'none' && sub.getBoundingClientRect().height > 0, 'the second line stays under 760 px');
      assert.ok(doc.documentElement.scrollWidth <= win.innerWidth + 1, `no sideways scrolling: ${doc.documentElement.scrollWidth} > ${win.innerWidth}`);
      return 'ok';
    } finally {
      if (app) { const phone = frame.contentWindow.Dataspatium.require('mobile/app'); app.destroy(); for (const b of await phone.listBundles()) await phone.removeBundle(b.id); }
      frame.remove();
    }
  }, 90000);

  test('mobile: a finger on a field takes away the messages that only tell, and the page does not move for them (J157)', async (assert) => {
    const root = phoneRoot(); const css = await mobileStyles(); let app = null; const { toast } = D.require('ui/overlays'); const said = /** @type {HTMLElement[]} */ ([]);
    try {
      app = await mobile.start(root, { hash: '' }); app.go('settings');
      const field = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-m-main input'), 3000, 'the name of the phone')); const button = /** @type {HTMLElement} */ (root.querySelector('.dm-m-main dm-button button'));
      const top = field.getBoundingClientRect().top; const say = (/** @type {any} */ o) => { const el = toast.show('Raden sparades ' + (said.length + 1), Object.assign({ timeout: 0 }, o)); said.push(el); return el; };
      const passing = [say({ kind: 'ok' }), say({ kind: 'warn' }), say({ kind: 'info' })]; const staying = [say({ kind: 'error' }), say({ kind: 'ok', action: { label: 'Visa', onClick: () => {} } })];
      assert.equal(field.getBoundingClientRect().top, top, 'nothing moves for a message');
      pointer(button, 'pointerdown', centre(button), 71); pointer(button, 'pointercancel', centre(button), 71); assert.ok(passing.every((x) => x.isConnected), 'a button leaves them');
      pointer(field, 'pointerdown', centre(field), 72); pointer(field, 'pointerup', centre(field), 72);
      assert.deepEqual([passing.filter((x) => x.isConnected).length, staying.filter((x) => x.isConnected).length], [0, 2], 'an error, and one with a button, stand'); assert.equal(field.getBoundingClientRect().top, top, 'nor when they go');
      return 'ok';
    } finally { for (const x of said) x.remove(); css.remove(); await cleanTree(app, root); }
  }, 30000);

  test('mobile: a message leaves the field it speaks of in sight, and otherwise stands under the head (J175)', async (assert) => {
    const css = await mobileStyles(); const { toast } = D.require('ui/overlays'); const field = document.createElement('div'); document.body.appendChild(field); const said = /** @type {HTMLElement[]} */ ([]);
    // An error said by an earlier test stands nine seconds, over the ones measured here.
    for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove();
    const boxes = () => { const a = said[said.length - 1].getBoundingClientRect(); const b = field.getBoundingClientRect(); return { over: a.top < b.bottom && b.top < a.bottom, top: Math.round(a.top), foot: Math.round(innerHeight - a.bottom), field: `${Math.round(b.top)}–${Math.round(b.bottom)}` }; };
    try {
      field.style.cssText = 'position:fixed; left:0; top:60px; width:300px; height:80px;'; said.push(toast.show('Rätta', { kind: 'warn', timeout: 0, clearOf: field })); const up = boxes(); toast.clearPassing();
      field.style.top = '400px'; said.push(toast.show('Rätta', { kind: 'warn', timeout: 0, clearOf: field })); const down = boxes();
      assert.ok(!up.over && up.foot < 60, 'at the foot when the field is where messages stand: ' + JSON.stringify(up)); assert.ok(!down.over && down.top < 200, 'else under the head: ' + JSON.stringify(down));
      return 'ok';
    } finally { for (const x of said) x.remove(); field.remove(); css.remove(); }
  });

  test('mobile: on a scrolled page a message goes to the foot when a field lies under the head, and stays up while something else is written (P-2091)', async (assert) => {
    const root = phoneRoot(); const css = await mobileStyles(); let app = null; const { toast } = D.require('ui/overlays'); for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove();
    // From the top: at the far end of a long page a message stays up, for a scroll back brings out what it covers. Where this page stands depends on how many tests ran before.
    const was = window.scrollY; window.scrollTo(0, 0);
    try {
      app = await mobile.start(root, { hash: '' }); const main = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-m-main'), 3000, 'the page'));
      const make = (/** @type {number} */ top) => { const i = document.createElement('input'); i.style.cssText = `position:fixed; left:20px; top:${top}px; width:200px; height:44px;`; main.appendChild(i); return i; };
      const box = () => { const el = toast.show('Raden sparades', { kind: 'ok', timeout: 0 }); const b = el.getBoundingClientRect(); el.remove(); return b; }; const over = (/** @type {DOMRect} */ a, /** @type {HTMLElement} */ el) => { const b = el.getBoundingClientRect(); return a.top < b.bottom && b.top < a.bottom; };
      main.replaceChildren();
      const first = box(); assert.ok(first.top < innerHeight / 2, 'under the head with nothing there: ' + first.top);
      const field = make(Math.round(first.top)); const low = box(); assert.ok(!over(low, field) && low.top > innerHeight / 2, `off the field: ${low.top}, the page at ${window.scrollY} of ${document.documentElement.scrollHeight}`);
      const other = make(Math.round(innerHeight / 2)); other.focus(); assert.ok(box().top < innerHeight / 2, 'up while something else is written, over the keyboard');
      field.focus(); assert.ok(!over(box(), field), 'but never on what is written');
      return 'ok';
    } finally { window.scrollTo(0, was); for (const x of Array.from(document.querySelectorAll('.dm-toast'))) x.remove(); css.remove(); await cleanTree(app, root); }
  }, 30000);

  test('mobile: the code is asked for by its name, and the way to the whole app looks like a link (J158)', async (assert) => {
    const root = phoneRoot(); const css = await mobileStyles(); let app = null;
    try {
      app = await mobile.start(root, { hash: '' });
      const asked = app.pasteCode(); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'where the code is pasted');
      assert.ok(dlg.textContent.includes(t('mobile.paste')) && !dlg.textContent.includes(t('dialog.prompt.title')), dlg.textContent); dlg.querySelector('.dm-dialog-actions dm-button button').click(); await asked;
      app.go('settings'); const link = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('a[href="../"]'), 3000, 'the link')); const style = getComputedStyle(link);
      const plain = root.appendChild(document.createElement('a')); plain.href = '#'; const accent = getComputedStyle(plain).color; plain.remove();
      assert.ok(link.querySelector('svg') && style.textDecorationLine === 'underline' && style.color === accent && style.color !== getComputedStyle(root.querySelector('.dm-m-main .dm-help')).color, `${style.color} ${style.textDecorationLine}`);
      assert.ok(link.getBoundingClientRect().height >= 43.5, 'room for a finger');
      return 'ok';
    } finally { css.remove(); await cleanTree(app, root); }
  }, 30000);
})();
