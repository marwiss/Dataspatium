// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the Enheter tab in Dela: the QR offer, a phone (second session in the page) connecting with its code,
 * the incoming-transfer dialog, import of a received file, and pairing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const i18n = D.require('ui/i18n');
  const t = i18n.t;
  const p2p = D.require('platform/p2p');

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

  test('dela: the Enheter tab shows a QR offer, a device connects with its code, a file is received and the device is paired', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const datasets = shell.ctx.services.datasets;
    const before = new Set((await datasets.list()).map((d) => d.id));
    let phone = null;
    try {
      shell.activate('dela');
      const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((el) => el.textContent.trim() === t('dela.tabs.devices')), 5000, 'devices tab');
      /** @type {HTMLElement} */ (tab).click();
      const mode = shell.modes.get('dela');
      const panel = await waitFor(() => mode.devicesPanel, 5000, 'devices panel');
      assert.ok(root.querySelector('.dm-center .dm-devices-identity'), 'the device code is shown');
      await panel.startOffer();
      await waitFor(() => panel.session && panel.session.offerPayload, 10000, 'offer payload');
      await waitFor(() => root.querySelector('.dm-center .dm-devices-qr svg'), 5000, 'QR code drawn');
      assert.ok(root.textContent.includes(t('devices.status.waiting')), 'waiting status shown');
      // A new phone: its own certificate; it answers and shows its code, which the user types into the computer.
      const certB = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' });
      phone = p2p.answer(panel.session.offerPayload, { certificate: certB });
      await waitFor(() => phone.answerCode, 10000, 'phone code');
      await panel.connectWithAnswer(phone.answerCode);
      await waitFor(() => panel.session.state === 'connected' && phone.state === 'connected' && panel.session.peerInfo && phone.peerInfo, 15000, 'connected both ways');
      await waitFor(() => root.querySelector('.dm-center .dm-devices-code'), 3000, 'verification code shown');
      assert.equal(root.querySelector('.dm-center .dm-devices-code').textContent, panel.session.code, 'the code on screen is the session code');
      assert.equal(phone.code, panel.session.code, 'the phone shows the same code');
      // The phone sends a CSV; the computer asks, the user accepts, and the file becomes a dataset.
      const sending = phone.send([{ name: 'telefon-data.csv', type: 'text/csv', data: new Blob(['a;b\n1;2\n3;4\n'], { type: 'text/csv' }), kind: 'file' }]);
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 8000, 'incoming dialog');
      assert.ok(dlg.textContent.includes('telefon-data.csv'), 'dialog names the file');
      assert.ok(dlg.textContent.includes(panel.session.code), 'dialog shows the verification code');
      const accept = Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('devices.incoming.accept'));
      /** @type {HTMLElement} */ (accept.querySelector('button')).click();
      const res = await sending;
      assert.equal(res.confirmed.length, 1, 'phone got the confirmation');
      const imported = await waitFor(() => (shell.store.get().datasets || []).find((d) => !before.has(d.id) && /telefon/i.test(d.name)), 10000, 'imported dataset');
      assert.equal(imported.rowCount, 2, 'two rows imported');
      // Three photos sent together become one image collection; the file beside them is its own dataset.
      const photo = async (color) => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 40, 30); return new Promise((r) => c.toBlob(r, 'image/jpeg')); };
      const shots = [['IMG_1.jpg', await photo('red')], ['IMG_2.jpg', await photo('green')], ['IMG_3.jpg', await photo('blue')]];
      const many = phone.send(shots.map(([name, data]) => ({ name, type: 'image/jpeg', data, kind: 'file' })).concat([{ name: 'bredvid.csv', type: 'text/csv', data: new Blob(['x;y\n1;2\n']), kind: 'file' }]));
      const dlg2 = await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((d) => d.textContent.includes('IMG_2.jpg')), 8000, 'the dialog for the photos');
      /** @type {HTMLElement} */ (Array.from(dlg2.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('devices.incoming.accept')).querySelector('button')).click();
      assert.equal((await many).confirmed.length, 4, 'all four confirmed');
      const album = await waitFor(() => (shell.store.get().datasets || []).filter((d) => !before.has(d.id)).length === 3 && shell.store.get().datasets.find((d) => !before.has(d.id) && d.kind === 'images'), 10000, 'the collection and the table');
      assert.equal(album.rowCount, 3, 'the three photos in one collection');
      // Pairing: the computer remembers the phone; the phone stores the secret when told.
      await panel.pairNow();
      await waitFor(async () => (await p2p.peers()).some((p) => p.id === phone.fingerprint), 5000, 'phone paired on the computer');
      await waitFor(() => phone.paired, 5000, 'phone paired too');
      assert.ok(root.textContent.includes(t('devices.peers.title')), 'paired devices listed');
      return 'ok';
    } finally {
      if (phone) phone.close();
      shell.activate('hantera');
      for (const d of await datasets.list()) if (!before.has(d.id)) await datasets.remove(d.id);
      for (const p of await p2p.peers()) await p2p.forget(p.id);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);
  /** Dela in an app on the page: `open(tab)`, and the way back. */
  async function inDela(work) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root); const { store } = shell; const { datasets } = shell.ctx.services;
    try {
      shell.activate('dela');
      const open = async (id) => { const el = /** @type {HTMLElement} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((x) => x.textContent.trim() === t('dela.tabs.' + id)), 5000, 'the tab ' + id)); el.focus(); el.click(); };
      await work({ root, shell, store, datasets, open });
    } finally {
      for (const d of document.querySelectorAll('dialog[open]')) d.remove();
      shell.activate('hantera'); root.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
  }

  test('dela: a package from Mobil on this device that cannot be taken in waits with its reason, and the person can throw it away (P-2596)', async (assert) => {
    const handoff = D.require('platform/storage/handoff'); const overlays = D.require('ui/overlays'); const confirm = overlays.dialog.confirm; const had = await handoff.list('app'); await handoff.drop('app', had.map((/** @type {any} */ x) => x.id));
    await handoff.put('app', new Blob(['inget paket']), 'trasigt-falt.zip', { kind: 'field' });
    try {
      await inDela(async ({ root, open }) => {
        await open('devices'); const take = () => /** @type {any} */ (root.querySelector('.dm-center [data-devices-local="take"] button')); const card = () => root.querySelector('.dm-center [data-devices-left-file]');
        await waitFor(take, 5000, 'the button that takes it'); assert.ok(!card(), 'nothing has failed yet'); take().click();
        await waitFor(card, 10000, 'it lies among what could not be read in'); assert.ok(card().textContent.includes('trasigt-falt.zip') && card().querySelector('.dm-error').textContent.length > 5, card().textContent);
        overlays.dialog.confirm = async () => true; await waitFor(() => { const b = card() && card().querySelector('[data-devices-left-drop] button'); return b && !b.disabled ? b : null; }, 5000, 'the button that throws it away').then((/** @type {any} */ b) => b.click());
        await waitFor(() => !card() && !take(), 5000, 'gone from the panel'); assert.equal(await handoff.count('app'), 0);
      });
    } finally { overlays.dialog.confirm = confirm; await handoff.drop('app', (await handoff.list('app')).map((/** @type {any} */ x) => x.id)); }
  }, 40000);

  test('dela: a file that came from a phone and was not read in before the page was closed is read in when Enheter is opened, once, and one that cannot be stays with its reason until the person decides (P-1928)', async (assert) => {
    const handoff = D.require('platform/storage/handoff'); await handoff.clear('received');
    // One page at a time has a file: held here it is offered to nobody; let go it waits with its tries counted.
    const held = await handoff.put('received', new Blob(['x']), 'x.txt', { key: 'prov', sha256: 'ab', hold: true });
    assert.equal((await handoff.claim('received')).length, 0, 'held'); await handoff.settle('received', [held], false);
    const again = await handoff.claim('received'); assert.deepEqual([again.length, again[0].tries], [1, 1], 'and let go'); assert.ok(await handoff.knows('prov', 'ab') && !(await handoff.knows('prov', 'cd')), 'known by its key and its contents');
    await handoff.settle('received', [held]); assert.ok(await handoff.knows('prov', 'ab'), 'also when it is gone');
    await handoff.put('received', new Blob(['a;b\n1;2\n'], { type: 'text/csv' }), 'kvarlamnad.csv', { key: 'k1', sha256: '01' });
    await handoff.put('received', new Blob(['inget paket']), 'trasig.zip', { kind: 'bundle', key: 'k2', sha256: '02' });
    try {
      await inDela(async ({ root, store, datasets, open }) => {
        const mine = () => (store.get().datasets || []).filter((d) => /kvarlamnad/i.test(d.name));
        await open('devices'); await waitFor(() => mine().length === 1, 15000, 'the file read in');
        const left = await waitFor(async () => { const list = await handoff.list('received'); return list.length === 1 && list[0].tries ? list : null; }, 10000, 'the one that could not be'); assert.equal(left[0].name, 'trasig.zip');
        const tries = async () => (await handoff.list('received')).map((x) => [x.name, x.tries, !!x.why]);
        const card = () => root.querySelector('.dm-center [data-devices-left-file]'); const button = (what) => /** @type {any} */ (card().querySelector(`[data-devices-left-${what}] button`));
        await open('receive'); await open('devices'); await waitFor(async () => (await handoff.list('received'))[0].tries === 2, 10000, 'tried once more');
        await waitFor(card, 5000, 'it is shown'); assert.ok(card().textContent.includes('trasig.zip') && card().querySelector('.dm-error').textContent.length > 5, 'with its name and why: ' + card().textContent);
        await open('receive'); await open('devices'); await waitFor(card, 5000, 'still there'); await wait(600);
        assert.deepEqual(await tries(), [['trasig.zip', 2, true]], 'not tried again of itself, and not taken away');
        const files = D.require('platform/files'); const real = files.download; const saved = [];
        files.download = (blob, name) => { saved.push([name, blob.size]); };
        try { button('save').click(); await waitFor(() => saved.length, 5000, 'saved'); } finally { files.download = real; }
        assert.deepEqual(saved, [['trasig.zip', 11]], 'the file as it came');
        await waitFor(() => card() && !button('again').disabled, 5000, 'free again'); button('again').click(); await waitFor(async () => (await handoff.list('received'))[0].tries === 3, 10000, 'tried when the person says so');
        await waitFor(() => card() && !button('drop').disabled, 5000, 'free'); button('drop').click();
        const sure = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'asked'); /** @type {any} */ (Array.from(sure.querySelectorAll('dm-button')).find((x) => x.textContent.trim() === t('common.delete')).querySelector('button')).click();
        await waitFor(async () => (await handoff.count('received')) === 0 && !card(), 5000, 'taken away by the person'); assert.ok(!(await handoff.knows('k2', '02')), 'and taken again if it is sent again');
        // The page closed after the file was read in and before its box was told: it is not read in twice.
        const one = mine(); assert.equal(one.length, 1, 'the first one once');
        await handoff.put('received', new Blob(['a;b\n1;2\n'], { type: 'text/csv' }), 'kvarlamnad.csv', { key: 'k3', sha256: '03', at: one[0].source.lastModified });
        await open('receive'); await open('devices'); await waitFor(async () => (await handoff.count('received')) === 0, 10000, 'done with'); await wait(300);
        assert.equal(mine().length, 1, 'read in once'); for (const d of mine()) await datasets.remove(d.id);
      });
    } finally { await handoff.clear('received'); }
  }, 60000);

  test('dela: Enheter begins with Anslut and Skicka, says by name what goes, and keeps the device itself folded last (D3)', async (assert) => {
    const mine = []; for (const name of ['Orterna', 'Träden', 'Vägarna', 'Husen']) mine.push(await D.require('io/import').run(new File(['a;b\n1;2'], name + '.csv', { type: 'text/csv' }), {}, null, name));
    const had = await p2p.peers(); assert.equal(had.length, 0, 'no device is paired here');
    try { await inDela(async ({ shell, root, open }) => {
      await waitFor(() => mine.every((m) => shell.store.get().datasets.some((d) => d.id === m.id)), 5000, 'the datasets'); shell.store.set({ selectedId: mine[0].id }); await open('devices'); await waitFor(() => root.querySelector('.dm-center .dm-devices-identity'), 8000, 'the panel');
      const at = (sel) => /** @type {any} */ (root.querySelector('.dm-center ' + sel)); const button = (key) => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.getAttribute('label') === t(key)); const going = () => at('[data-devices-going]');
      const heads = Array.from(at('.dm-devices-identity').closest('.dm-card').parentElement.querySelectorAll('h3, [role="heading"]')).map((x) => x.textContent); assert.deepEqual(heads, ['1. ' + t('devices.connect.title'), '2. ' + t('devices.send.title'), t('devices.this.title'), t('devices.local.title'), t('devices.peers.title')]);
      assert.ok(['this', 'local', 'peers'].every((id) => !at(`[data-devices-fold="${id}"]`).open) && ['this', 'local', 'peers'].every((id) => !at(`[data-devices-fold="${id}"] details`).open), 'folded');
      assert.equal(going().textContent, 'Orterna'); shell.store.set({ selectedIds: mine.slice(0, 2).map((m) => m.id) }); await waitFor(() => going().textContent === 'Orterna, Träden', 3000, 'the two checked');
      shell.store.set({ selectedIds: mine.map((m) => m.id) }); await waitFor(() => going().textContent === t('devices.going.more', { names: 'Orterna, Träden, Vägarna', n: 1 }), 3000, 'three named, the rest counted');
      const what = Array.from(root.querySelectorAll('.dm-center dm-select')).find((x) => x.getAttribute('label') === t('devices.send.what')); /** @type {any} */ (what).value = 'files'; what.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(going().hidden, 'files are chosen when sent');
      button('devices.havecode').querySelector('button').click(); await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-input')).some((x) => x.getAttribute('label') === t('devices.paste.label')), 3000, 'the field of the code');
      button('devices.showQr').querySelector('button').click(); await waitFor(() => root.querySelector('.dm-center .dm-devices-qr svg'), 8000, 'the QR code with one press'); shell.store.set({ selectedIds: [] });
    }); } finally { for (const m of mine) await D.require('data/datasets').remove(m.id).catch(() => {}); }
  }, 60000);

  test('dela: a name, a server and an address typed and not saved are there after another tab', async (assert) => {
    const named = (await p2p.identity()).name;
    try { await inDela(async ({ root, open }) => {
      const field = (key) => waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-input')).find((x) => x.getAttribute('label') === t(key)), 5000, key);
      const type = async (key, value) => { const f = /** @type {any} */ (await field(key)); f.value = value; f.dispatchEvent(new Event('input', { bubbles: true })); };
      await open('devices'); await type('devices.name', 'Kontoret'); await type('devices.stun', 'stun:x.invalid:1');
      await open('receive'); await type('dela.receive.url', 'https://paket.invalid/a.zip');
      await open('devices');
      assert.deepEqual([(await field('devices.name')).value, (await field('devices.stun')).value], ['Kontoret', 'stun:x.invalid:1'], 'the device\'s own');
      await open('receive'); assert.equal((await field('dela.receive.url')).value, 'https://paket.invalid/a.zip', 'the address');
      for (const [tab, key] of [['devices', 'devices.name'], ['receive', 'dela.receive.url']]) { await open(tab); const f = await field(key); const fold = f.closest('details'); if (fold) { fold.open = true; await wait(60); assert.ok(f.getClientRects().length, 'the folded field is seen when opened'); } const at = (el) => el.getBoundingClientRect().bottom; const b = f.parentElement.querySelector('dm-button button'); if (Math.abs(b.getBoundingClientRect().left - f.getBoundingClientRect().right) < 40) assert.ok(Math.abs(at(b) - at(f.querySelector('input'))) <= 2, `${key}: the button stands at the field (${at(b)}, ${at(f.querySelector('input'))})`); }
      // Saved: what is saved is shown from then on.
      await open('devices'); const f = await field('devices.name'); /** @type {HTMLElement} */ (f.parentElement.querySelector('dm-button button')).click();
      await waitFor(async () => (await p2p.identity()).name === 'Kontoret', 5000, 'the name saved'); await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t('devices.name.saved', { name: 'Kontoret' }))), 5000, 'the app says so'); await wait(60);
      await p2p.setDeviceName('Lagret'); await open('receive'); await open('devices'); await waitFor(async () => (await field('devices.name')).value === 'Lagret', 5000, 'the saved name');
      await type('devices.stun', ''); await open('receive'); await type('dela.receive.url', '');
    }); } finally { for (const key of ['devices.name', 'devices.stun', 'dela.receive.url']) D.require('ui/base').forgetText(key); await p2p.setDeviceName(named); }
    return 'ok';
  }, 60000);

  test('dela: Dela in Delningsmeny is free again after Avbryt in the review, and has the focus after a share that drew the tab anew', async (assert) => {
    const own = ['share', 'canShare'].map((k) => [k, Object.getOwnPropertyDescriptor(navigator, k)]);
    const stub = (k, value) => Object.defineProperty(navigator, k, { value, configurable: true, writable: true });
    try { await inDela(async ({ root, store, datasets, open }) => {
      const ds = await datasets.create({ name: 'Delas igen', columns: [{ name: 'epost', type: 'text' }], rows: [['a@example.se'], ['b@example.se']] });
      await waitFor(() => store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset'); store.set({ selectedId: ds.id });
      let shares = 0; stub('canShare', () => true);
      stub('share', async () => { shares++; store.set({ datasets: (await datasets.list()).slice() }); await wait(80); });
      await open('share');
      const button = () => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.getAttribute('label') === t('dela.share.button')));
      const press = async (label) => {
        const b = (await waitFor(button, 5000, 'Dela')).querySelector('button'); b.focus(); b.click();
        const dlg = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the review');
        const el = Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')); const hit = label ? el.find((x) => x.getAttribute('label') === label) : el[el.length - 1];
        /** @type {HTMLElement} */ (hit.querySelector('button')).click();
      };
      await press(t('common.cancel'));
      await waitFor(() => !button().loading && document.activeElement === button().querySelector('button'), 3000, 'Dela free and with the focus after Avbryt');
      const first = button(); await press('');
      await waitFor(() => shares === 1 && button() !== first, 8000, 'the tab drawn anew while it is shared'); assert.ok(button().loading, 'the new button waits too');
      await waitFor(() => !button().loading && document.activeElement === button().querySelector('button'), 3000, 'the new button has the focus');
      await datasets.remove(ds.id);
    }); } finally {
      for (const [k, d] of own) { if (d) Object.defineProperty(navigator, /** @type {string} */ (k), d); else delete /** @type {any} */ (navigator)[/** @type {string} */ (k)]; }
    }
    return 'ok';
  }, 60000);

  test('dela: a QR code is read from a camera picture (jsQR where there is no BarcodeDetector), and a STUN server is used only after consent', async (assert) => {
    const qrScan = D.require('ui/share/qr-scan');
    const qr = D.require('ui/qr');
    // A picture of a code as a camera would give it: the matrix drawn with a quiet zone, four pixels a module.
    const text = 'https://marwiss.github.io/Dataspatium/m/#o=eyJ2IjoxfQ';
    const rows = await qr.matrix(text);
    const n = rows.length + 8; const px = 4;
    const canvas = document.createElement('canvas'); canvas.width = n * px; canvas.height = n * px;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = '#000';
    rows.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect((c + 4) * px, (r + 4) * px, px, px); }));
    assert.equal(await qrScan.decode(g.getImageData(0, 0, canvas.width, canvas.height)), text, 'read without BarcodeDetector');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    assert.equal(await qrScan.decode(g.getImageData(0, 0, canvas.width, canvas.height)), null, 'nothing in a blank picture');
    // The reader Mobil gives its camera to (P-580): jsQR without a BarcodeDetector, the browser's own with one, and jsQR again when
    // that one has nothing behind it.
    rows.forEach((row, r) => row.forEach((dark, c) => { g.fillStyle = dark ? '#000' : '#fff'; g.fillRect((c + 4) * px, (r + 4) * px, px, px); }));
    const video = /** @type {any} */ (canvas);
    const own = Object.getOwnPropertyDescriptor(globalThis, 'BarcodeDetector');
    const detector = (value) => Object.defineProperty(globalThis, 'BarcodeDetector', { value, configurable: true, writable: true });
    try {
      Object.defineProperty(canvas, 'videoWidth', { value: 0, configurable: true });
      detector(undefined);
      const read = await qrScan.reader();
      assert.deepEqual(await read(video), [], 'no picture yet');
      Object.defineProperty(canvas, 'videoWidth', { value: canvas.width }); Object.defineProperty(canvas, 'videoHeight', { value: canvas.height });
      assert.deepEqual(await read(video), [text], 'jsQR reads the camera');
      detector(class { async detect() { return [{ rawValue: 'own' }, { rawValue: '' }]; } });
      assert.deepEqual(await (await qrScan.reader())(video), ['own'], "the browser's own reader goes first");
      detector(class { async detect() { throw new DOMException('no service', 'NotSupportedError'); } });
      assert.deepEqual(await (await qrScan.reader())(video), [text], 'jsQR when it fails');
    } finally { if (own) Object.defineProperty(globalThis, 'BarcodeDetector', own); else delete (/** @type {any} */ (globalThis).BarcodeDetector); }
    // STUN: the setting, the candidates it adds and the offer that names it.
    assert.ok(p2p.validStun('stun:stun.example.org:3478') && p2p.validStun('stuns:x.se') && !p2p.validStun('http://x.se') && !p2p.validStun('stun:x y'), 'what a STUN address is');
    await assert.throws(() => p2p.setStunServer('https://x.se'), new RegExp(t('devices.stun.err').slice(0, 15)));
    const sdp = 'a=candidate:1 1 udp 1 203.0.113.5 50000 typ srflx raddr 0.0.0.0 rport 0\r\na=candidate:2 1 UDP 2 abc.local 50001 typ host\r\n';
    assert.deepEqual(p2p.hostCandidates(sdp), [['abc.local', 50001], ['203.0.113.5', 50000]], 'the local address first, then the public one');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const consent = D.require('platform/consent');
    const key = 'dataspatium.consent';
    const override = localStorage.getItem(key);
    localStorage.removeItem(key);
    const prior = await D.require('tests/harness').consentKept('stun');
    await consent.set('stun', null);
    const asked = [];
    const before = await p2p.stunServer();
    try {
      await p2p.setStunServer('stun:stun.invalid.test:3478');
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // After the start, which sets the app's own asker (a dialog).
      consent.setAsker(async (purpose, info) => { asked.push(purpose + ':' + info.host); return { allow: false, remember: false }; });
      shell.activate('dela');
      const tab = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((el) => el.textContent.trim() === t('dela.tabs.devices')), 5000, 'devices tab');
      /** @type {HTMLElement} */ (tab).click();
      const panel = await waitFor(() => shell.modes.get('dela').devicesPanel, 5000, 'devices panel');
      await waitFor(() => root.querySelector('[data-devices-stun]'), 3000, 'the STUN field');
      assert.equal(/** @type {any} */ (root.querySelector('[data-devices-stun]')).value, 'stun:stun.invalid.test:3478', 'the setting shown');
      await panel.startOffer();
      await waitFor(() => panel.session && panel.session.offerPayload, 10000, 'offer payload');
      assert.deepEqual(asked, ['stun:stun.invalid.test'], 'asked for the purpose stun and the server\'s host');
      assert.ok(!panel.session.config.iceServers && !p2p.decodePayload(panel.session.offerPayload).st, 'refused: only the local network, and the offer names no server');
      panel.closeSession && panel.closeSession();
    } finally {
      consent.setAsker(null);
      await consent.set('stun', prior === 'granted' || prior === 'denied' ? prior : null);
      if (override !== null) localStorage.setItem(key, override);
      await p2p.setStunServer(before);
      root.remove();
    }
    return 'ok';
  }, 60000);

})();
