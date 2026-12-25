// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a DWG drawing in Inhämta (P-493, ui/import/dwg-convert) against a fake bridge (api/bridge's transport; no program, no
 * network): nothing is sent before the button is pressed, only the drawing's bytes go to the bridge, what is no DWG never does, the
 * DXF that comes back is read as a file chosen, and a bridge without a converter is told in the app's words. The bridges themselves
 * are tried by tools/check_bridge.py convert.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const bridge = D.require('api/bridge');
  const TOKEN = 'ritnings-token';
  const enc = new TextEncoder();
  const DXF = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'Väggar', '10', '0', '20', '0', '11', '5', '21', '0', '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');
  const dwgFile = (name = 'Plan 1.DWG', head = 'AC1032') => new File([enc.encode(head + ' ritningens innehåll')], name);
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }

  /** @param {{convert?: boolean, code?: number}} [options] */
  function fakeBridge(options = {}) {
    const srv = { sent: [], convert: options.convert !== false };
    const json = (status, obj) => ({ ok: status < 300, status, json: async () => obj });
    srv.transport = async (url, init) => {
      const path = new URL(url).pathname;
      if ((init.headers || {}).Authorization !== 'Bearer ' + TOKEN) return json(401, { error: 'Fel eller saknad token' });
      if (path === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.12.0', kinds: ['sqlite'], maxRows: 1000, convert: srv.convert });
      if (path !== '/convert') return json(404, { error: 'Okänd sökväg ' + path });
      srv.sent.push(JSON.parse(init.body));
      if (!srv.convert) return json(403, { error: 'Bryggan startades utan --dwg-converter: den har inget program som läser DWG' });
      return json(200, { bytes: b64(enc.encode(DXF)), size: DXF.length, code: options.code || 0 });
    };
    return srv;
  }
  async function connect(srv) {
    bridge.setTransport(srv.transport);
    await bridge.disconnect();
    await bridge.connect('127.0.0.1:8731', TOKEN);
  }
  const thrown = async (fn) => { try { await fn(); return ''; } catch (err) { return String(err.message); } };

  test('dwg convert: a drawing goes to the bridge as bytes alone and comes back as DXF, other files stay, and what is no DWG is never sent', async (assert) => {
    const dwg = await D.ensure(['import'], () => D.require('ui/import/dwg-convert'));
    try {
      const srv = fakeBridge({ code: 1 });
      await connect(srv);
      assert.equal(bridge.canConvert(), true);
      const other = new File(['a;b'], 'lista.csv');
      const out = await dwg.convert([other, dwgFile()]);
      assert.deepEqual(out.files.map((f) => f.name), ['lista.csv', 'Plan 1.dxf']);
      assert.equal(await out.files[1].text(), DXF);
      assert.equal(D.require('io/import-pipeline').importerFor(out.files[1]).id, 'model', 'a drawing, though its type begins with image/');
      assert.deepEqual(out.notes, [t('import.dwg.code', { name: 'Plan 1.DWG', code: 1 })], 'the converter\'s own error code is told');
      assert.deepEqual(srv.sent.map((b) => Object.keys(b)), [['bytes']], 'no name, no path, no command');
      assert.equal(await thrown(() => dwg.convert([dwgFile('fel.dwg', '0\nSECT')])), t('import.dwg.not', { name: 'fel.dwg' }));
      assert.equal(srv.sent.length, 1, 'the file that is no DWG stayed');
      const without = fakeBridge({ convert: false });
      await connect(without);
      assert.equal(bridge.canConvert(), false);
      assert.equal(await thrown(() => dwg.convert([dwgFile()])), t('bridge.err.noconvert'));
      await bridge.disconnect();
      assert.equal(bridge.canConvert(), null, 'no bridge, nothing known');
      return 'ok';
    } finally { await bridge.disconnect(); bridge.setTransport(null); }
  });

  test('dwg convert: Inhämta shows what a DWG needs, sends nothing before the button is pressed, and goes on with the DXF', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const card = () => root.querySelector('.dm-center [data-dwg-card]');
    const stepOf = () => { const p = root.querySelector('.dm-center [data-dwg-step]'); return p && p.getAttribute('data-dwg-step'); };
    const choose = async () => {
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [dwgFile()] }, bubbles: true }));
      await waitFor(card, 20000, 'the card');
    };
    try {
      await bridge.disconnect();
      shell.activate('inhamta');
      await choose();
      assert.equal(stepOf(), 'connect', 'without a bridge the card says how to get one');
      assert.ok(!card().querySelector('[data-dwg-convert]') && card().querySelector('[data-dwg-bridge]'), 'and leads to it');
      const [back] = Array.from(card().querySelectorAll('dm-button'));
      back.click();
      await waitFor(() => !card(), 3000, 'the drop zone again');
      // Filer pressed once more starts over as well (J79).
      await choose();
      root.querySelector('.dm-left [data-source="file"]').click();
      await waitFor(() => !card() && root.querySelector('.dm-center dm-dropzone'), 3000, 'the drop zone from the tree');
      const srv = fakeBridge();
      await connect(srv);
      await choose();
      assert.equal(stepOf(), 'ready');
      assert.equal(srv.sent.length, 0, 'choosing the file sends nothing');
      card().querySelector('[data-dwg-convert]').click();
      await waitFor(() => !card() && root.querySelector('.dm-center [data-dxf-place]'), 20000, 'the drawing\'s own questions in the wizard');
      assert.equal(srv.sent.length, 1);
      return 'ok';
    } finally {
      bridge.setTransport(null);
      await bridge.disconnect();
      shell.activate('hantera');
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 60000);
})();
