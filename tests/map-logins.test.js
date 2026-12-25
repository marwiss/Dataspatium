// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for logins to map services (api/map-logins, ui/viz/map-login, PLAN 27 b): a login belongs to one host and goes only there,
 * only over https (http only to the computer itself), never across a redirect and never in an address; Basic takes letters
 * outside ASCII; the map's pictures and the capabilities of WMS, WMTS and OGC API – Tiles are fetched with it, other pictures as
 * OpenLayers loads them; a refusal is told once per host and map; and the dialog keeps the login for the session or forgets it.
 * Nothing here touches the net: fetch is stubbed, and the hosts are names of the test domain.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const HOST = 'kartor.example.test';
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const pngBlob = () => new Blob([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], { type: 'image/png' });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const ready = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));
  /** fetch stubbed for the test's hosts: every call is kept; `answer` gives the response. */
  async function withFetch(answer, fn) {
    const real = globalThis.fetch; const calls = [];
    globalThis.fetch = /** @type {any} */ (async (url, init) => { calls.push({ url: String(url), init: init || {} }); return answer(String(url), init || {}); });
    try { return await fn(calls); } finally { globalThis.fetch = real; }
  }
  const authOf = (call) => new Headers(call.init.headers || {}).get('Authorization');

  test('map logins: one host, https only, Basic in UTF-8 or Bearer, checked values and never another host or port (PLAN 27 b)', async (assert) => {
    await ready();
    const logins = D.require('api/map-logins');
    try {
      assert.equal(logins.hostOf('https://Kartor.Example.test/wms?x=1'), HOST, 'the host in lower case');
      assert.equal(logins.hostOf('https://kartor.example.test/{z}/{x}/{y}.png'), HOST, 'a template\'s host');
      assert.equal(logins.hostOf('dataspatium-asset://x/y'), '', 'not http(s): no host');
      logins.set(HOST, { scheme: 'basic', username: 'åsa', password: 'lösen ord' });
      const bytes = new TextEncoder().encode('åsa:lösen ord');
      assert.equal(logins.headerFor('https://kartor.example.test/wms?request=GetMap'), 'Basic ' + btoa(String.fromCharCode(...bytes)), 'Basic of UTF-8');
      assert.equal(logins.headerFor('http://kartor.example.test/wms'), null, 'never over http to another computer');
      assert.equal(logins.headerFor('https://annan.example.test/wms'), null, 'never to another host');
      assert.equal(logins.headerFor('https://kartor.example.test:8443/wms'), null, 'never to another port');
      assert.equal(logins.headerFor('https://sub.kartor.example.test/wms'), null, 'never to a host below it');
      logins.set('localhost:8080', { scheme: 'bearer', token: 'abc.def' });
      assert.equal(logins.headerFor('http://localhost:8080/wmts'), 'Bearer abc.def', 'http to the computer itself');
      const refused = (values) => { try { logins.set(HOST, values); return ''; } catch (err) { return String(err.message); } };
      assert.equal(refused({ scheme: 'basic', username: 'a:b', password: 'x' }), t('map.login.err.colon'), 'a colon in the user name is refused');
      assert.equal(refused({ scheme: 'basic', username: 'a', password: '' }), t('map.login.err.basic'), 'Basic needs a password');
      assert.equal(refused({ scheme: 'bearer', token: 'a b' }), t('map.login.err.token'), 'a token without spaces');
      assert.equal(refused({ scheme: 'digest', token: 'x' }), t('map.login.err.scheme'), 'only Basic and Bearer');
      assert.ok(logins.get(HOST).username === 'åsa', 'a refused change keeps the login');
    } finally { await logins.forget(HOST); await logins.forget('localhost:8080'); }
  });

  test('map logins: fetchWith sends the login without cookies, referrer or redirects, and nothing changes for a host without one (PLAN 27 b)', async (assert) => {
    await ready();
    const logins = D.require('api/map-logins');
    logins.set(HOST, { scheme: 'bearer', token: 'tok-1' });
    try {
      await withFetch(() => new Response('ok'), async (calls) => {
        await logins.fetchWith('https://kartor.example.test/wmts?request=GetCapabilities', { headers: { Accept: 'application/xml' } });
        await logins.fetchWith('https://annan.example.test/wmts', { headers: { Accept: 'application/xml' } });
        assert.deepEqual([authOf(calls[0]), new Headers(calls[0].init.headers).get('Accept'), calls[0].init.redirect, calls[0].init.credentials, calls[0].init.referrerPolicy], ['Bearer tok-1', 'application/xml', 'error', 'omit', 'no-referrer'], 'with the login, no redirect');
        assert.deepEqual([authOf(calls[1]), calls[1].init.redirect], [null, undefined], 'another host as before');
        assert.ok(!calls.some((c) => c.url.includes('tok-1')), 'never in an address');
      });
    } finally { await logins.forget(HOST); }
  });

  test('map logins: the map\'s pictures of a host with a login come from a blob, others load as before, and a refusal is told once (PLAN 27 b)', async (assert) => {
    await ready();
    const logins = D.require('api/map-logins');
    const ol = await D.require('viz/ol').ensure();
    const olv = D.require('viz/ol');
    logins.set(HOST, { scheme: 'basic', username: 'u', password: 'p' });
    const told = [];
    const stop = logins.onRefused((host, status) => told.push(host + ':' + status));
    const item = () => { const img = new Image(); return { img, getImage: () => img }; };
    try {
      // The layers of viz/ol take the loader: a WMS's image and a template's tiles.
      const factory = olv.layerFactory(ol.proj.get('EPSG:3857'), false);
      const wms = factory('https://kartor.example.test/wms', { layers: 'topo' });
      const xyz = factory('https://kartor.example.test/{z}/{x}/{y}.png', {});
      await withFetch((url) => (url.includes('fel') ? new Response('no', { status: 401 }) : new Response(pngBlob())), async (calls) => {
        const a = item();
        wms.getSource().getImageLoadFunction()(a, 'https://kartor.example.test/wms?REQUEST=GetMap');
        await waitFor(() => a.img.src.startsWith('blob:'), 3000, 'the image from a blob');
        const b = item();
        xyz.getSource().getTileLoadFunction()(b, 'https://kartor.example.test/1/0/0.png');
        await waitFor(() => b.img.src.startsWith('blob:'), 3000, 'the tile from a blob');
        assert.ok(calls.length === 2 && calls.every((c) => authOf(c) === 'Basic ' + btoa('u:p')), 'both fetched with the login');
        // A picture of another host is loaded as OpenLayers loads it, without fetch.
        const c = item();
        const plain = 'data:image/png;base64,' + PNG;
        xyz.getSource().getTileLoadFunction()(c, plain);
        assert.equal(c.img.src, plain, 'set as its address');
        assert.equal(calls.length, 2, 'not fetched');
        // Refused twice by the host: told once, and the picture fails.
        const loader = logins.loader();
        const d = item(); const failed = new Promise((resolve) => d.img.addEventListener('error', resolve, { once: true }));
        loader(d, 'https://kartor.example.test/fel/1.png');
        await failed;
        const e = item(); const failed2 = new Promise((resolve) => e.img.addEventListener('error', resolve, { once: true }));
        loader(e, 'https://kartor.example.test/fel/2.png');
        await failed2;
        assert.deepEqual(told, [HOST + ':401'], 'told once per host and map');
      });
    } finally { stop(); await logins.forget(HOST); }
  }, 20000);

  test('map logins: a WMS\'s and an OGC service\'s capabilities are read with the login, and a refusal names the host (PLAN 27 b)', async (assert) => {
    await ready();
    const logins = D.require('api/map-logins');
    const leaflet = D.require('viz/leaflet');
    const tiles = D.require('api/ogc-tiles');
    const consent = D.require('platform/consent');
    const prior = await D.require('tests/harness').consentKept('basemaps');
    consent.setAsker(async () => ({ allow: true, remember: false }));
    const caps = '<?xml version="1.0"?><WMS_Capabilities xmlns="http://www.opengis.net/wms" version="1.3.0"><Capability><Layer><Title>Rot</Title><Layer><Name>topo</Name><Title>Topografisk</Title></Layer></Layer></Capability></WMS_Capabilities>';
    try {
      await consent.set('basemaps', null);
      await withFetch((url) => (url.includes('stangd') ? new Response('no', { status: 401 }) : url.includes('/collections') || url.includes('f=json') ? new Response(JSON.stringify({ links: [] }), { headers: { 'Content-Type': 'application/json' } }) : new Response(caps, { headers: { 'Content-Type': 'application/xml' } })), async (calls) => {
        const needed = await leaflet.wmsLayers('https://kartor.example.test/stangd/wms').then(() => null, (err) => err);
        assert.ok(needed && needed.login && needed.message === t('map.login.needed', { host: HOST }), 'a login is needed: ' + (needed && needed.message));
        logins.set(HOST, { scheme: 'bearer', token: 'tok-2' });
        const layers = await leaflet.wmsLayers('https://kartor.example.test/wms');
        assert.deepEqual(layers.map((l) => l.id), ['topo']);
        assert.equal(authOf(calls[calls.length - 1]), 'Bearer tok-2', 'GetCapabilities with the login');
        const refused = await leaflet.wmsLayers('https://kartor.example.test/stangd/wms').then(() => null, (err) => err);
        assert.equal(refused && refused.message, t('map.login.refused', { host: HOST }), 'a login not accepted');
        const before = calls.length;
        await tiles.client().get('https://kartor.example.test/ogc?f=json').catch(() => null);
        assert.ok(calls.length > before && authOf(calls[before]) === 'Bearer tok-2', 'an OGC service read with the login');
      });
    } finally { consent.setAsker(null); await consent.set('basemaps', prior === 'granted' || prior === 'denied' ? prior : null); await logins.forget(HOST); }
  }, 20000);

  test('map logins: the dialog keeps a login for the session and forgets it, with a warning for an address without https (PLAN 27 b)', async (assert) => {
    await ready();
    const logins = D.require('api/map-logins');
    const dialog = D.require('ui/viz/map-login');
    const dlgOf = () => waitFor(() => document.querySelector('dialog[open] [data-map-login-host]') && document.querySelector('dialog[open]'), 5000, 'the dialog');
    const press = (dlg, label) => /** @type {HTMLElement} */ (Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')).find((b) => b.textContent.trim() === label).querySelector('button')).click();
    try {
      const first = dialog.open('https://kartor.example.test/wms');
      let dlg = await dlgOf();
      assert.equal(dlg.querySelector('[data-map-login-host]').getAttribute('data-map-login-host'), HOST);
      assert.ok(!dlg.querySelector('[data-map-login-unsafe]'), 'https: no warning');
      /** @type {any} */ (dlg.querySelector('[data-map-login="username"]')).value = 'kalle';
      /** @type {any} */ (dlg.querySelector('[data-map-login="password"]')).value = 'hemligt';
      press(dlg, t('api.key.use'));
      assert.equal(await first, 'use');
      assert.deepEqual(logins.get(HOST), { scheme: 'basic', username: 'kalle', password: 'hemligt' }, 'kept for the session');
      const second = dialog.open('https://kartor.example.test/wms');
      dlg = await dlgOf();
      assert.equal(/** @type {any} */ (dlg.querySelector('[data-map-login="username"]')).value, 'kalle', 'shown again');
      press(dlg, t('map.login.forget'));
      assert.equal(await second, 'forget');
      assert.equal(logins.get(HOST), null, 'forgotten');
      const third = dialog.open('http://kartor.example.test/wms');
      dlg = await dlgOf();
      assert.ok(dlg.querySelector('[data-map-login-unsafe]'), 'http: said that it is not sent');
      press(dlg, t('common.cancel'));
      assert.equal(await third, null);
    } finally { await logins.forget(HOST); }
  }, 20000);
})();
