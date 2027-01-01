// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A file named by a link to the app (P-2735; io/link-import, ui/import/link-card): which addresses are taken, that nothing is asked of the net
 * before a press and a consent for the host, what is told when the host refuses, redirects or sends too much, and the way into the import.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const t = D.require('ui/i18n').t; const consent = D.require('platform/consent'); const datasets = D.require('data/datasets');
  const fixtures = D.require('tests/fixtures/ifc'); const HOST = 'modeller.example.org'; const FILE = `https://${HOST}/filer/Hus%20A.ifc`;
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, ms = 20000, label = 'condition') { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  /** @returns {Promise<any>} */ const links = () => D.ensure(['import'], () => D.require('io/link-import'));
  const failure = async (/** @type {() => any} */ fn) => { try { await fn(); return ''; } catch (err) { return /** @type {any} */ (err).message; } };
  /** Run with the real consent: `answer` is the asker's, and the questions are kept in `asked`. */
  async function asking(/** @type {any} */ answer, /** @type {(asked: any[], listen: () => void) => Promise<any>} */ fn) {
    const had = localStorage.getItem('dataspatium.consent'); const state = had === 'granted' ? null : await consent.state('url'); const asked = /** @type {any[]} */ ([]);
    localStorage.removeItem('dataspatium.consent');
    const listen = () => consent.setAsker(async (/** @type {string} */ purpose, /** @type {any} */ info) => { asked.push([purpose, info.host, !!info.perHost]); return answer; });
    try { await consent.set('url', null); listen(); return await fn(asked, listen); } finally {
      consent.setAsker(null); await consent.setHost('url', HOST, null); await consent.set('url', state); if (had !== null) localStorage.setItem('dataspatium.consent', had);
    }
  }
  /** A stand-in for the net: the calls kept, the answer by method and address. */
  function net(/** @type {(url: string, method: string) => any} */ answer) { const calls = /** @type {any[]} */ ([]); return { calls, fetch: async (/** @type {string} */ url, /** @type {any} */ init) => { calls.push([init.method, url, init]); return answer(url, init.method); } }; }

  test('link import: only https without a login is taken, and the address says the host and the name without the net', async (assert) => {
    const L = await links();
    assert.equal(L.addressIn('hamta=' + encodeURIComponent('https://a.example/x.ifc?a=1&b=%25')), 'https://a.example/x.ifc?a=1&b=%25', 'encoded');
    assert.equal(L.addressIn('hamta=https://a.example/x.ifc?a=1&b=2'), 'https://a.example/x.ifc?a=1&b=2', 'as written');
    const got = L.target(FILE + '#del'); assert.deepEqual([got.url, got.host, got.name, got.size, got.license], [FILE, HOST, 'Hus A.ifc', null, null]);
    for (const [address, key] of [['http://a.example/x.ifc', 'https'], ['javascript:alert(1)', 'https'], ['data:text/plain,x', 'https'], ['file:///C:/x.ifc', 'https'], ['blob:https://a.example/1', 'https'], ['https://namn:hemligt@a.example/x.ifc', 'login'], ['https://namn@a.example/x.ifc', 'login'], ['x.ifc', 'address'], ['', 'address'], ['https://a.example/' + 'x'.repeat(4000), 'long']]) {
      assert.equal(await failure(() => L.target(address)), t('link.err.' + key), String(address).slice(0, 40));
    }
    assert.equal(L.target('https://a.example/x%E2%80%AEcfi.exe').name, 'xcfi.exe', 'no sign that turns the name around');
    const github = L.target('https://github.com/agare/modeller/blob/main/hus.ifc'); assert.deepEqual([github.host, github.repo], ['raw.githubusercontent.com', 'agare/modeller'], 'the host that is asked is the one shown');
    const sample = D.require('presets').sampleModels.find((/** @type {any} */ p) => p.remote); const known = L.target(sample.remote.url); assert.deepEqual([known.size, known.license.name], [sample.size, sample.source.license], 'a sample model\'s are known');
    return 'ok';
  });

  test('link import: the host is asked for by itself, once for the card, and a no sends nothing', async (assert) => {
    const L = await links(); const link = L.target(FILE); const ok = net((_url, method) => new Response(method === 'HEAD' ? null : 'ISO-10303-21;', { headers: { 'content-length': '13', 'content-type': 'application/octet-stream' } }));
    await asking({ allow: false, remember: false }, async (asked) => {
      assert.ok(await failure(() => L.get(link, { fetch: ok.fetch, view: {} }))); assert.ok(await failure(() => L.ask(link, { fetch: ok.fetch, view: {} }))); assert.equal(ok.calls.length, 0, 'nothing went out'); assert.deepEqual(asked[0], ['url', HOST, true]);
    });
    await asking({ allow: true, remember: false }, async (asked) => {
      const view = {}; assert.deepEqual(await L.ask(link, { fetch: ok.fetch, view }), { size: 13, license: null }); const file = await L.get(link, { fetch: ok.fetch, view });
      assert.deepEqual([file.name, await file.text(), asked.length], ['Hus A.ifc', 'ISO-10303-21;', 1], 'one question for both'); assert.deepEqual(ok.calls.map((c) => c[0]), ['HEAD', 'GET']);
      assert.ok(ok.calls.every((c) => c[2].credentials === 'omit' && c[2].referrerPolicy === 'no-referrer' && c[2].redirect === 'manual'), 'no cookies, no referrer, no redirect');
      await L.get(link, { fetch: ok.fetch, view: {} }); assert.equal(asked.length, 2, 'another card asks again');
    });
    return 'ok';
  });

  test('link import: a refusal by the browser, a redirect, a page and a file too large are told, and a repository\'s licence is read', async (assert) => {
    const L = await links(); const link = L.target(FILE); const get = (/** @type {any} */ answer) => failure(() => L.get(link, { fetch: net(answer).fetch, view: {} }));
    assert.equal(await get(() => { throw new TypeError('Failed to fetch'); }), t('link.err.cors', { host: HOST }));
    assert.equal(await get(() => ({ type: 'opaqueredirect', status: 0, ok: false, headers: new Headers() })), t('link.err.redirect', { host: HOST }));
    assert.equal(await get(() => new Response('', { status: 404 })), t('url.err.status', { status: '404' }));
    assert.equal(await get(() => new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })), t('link.err.page', { host: HOST }));
    const large = t('link.err.size', { max: D.require('ui/i18n').formatBytes(L.MAX_BYTES) });
    assert.equal(await get(() => new Response('x', { headers: { 'content-length': String(L.MAX_BYTES + 1) } })), large, 'said beforehand');
    let sent = 0; const chunk = new Uint8Array(64 * 1024 * 1024); let broken = false;
    assert.equal(await get(() => ({ type: 'cors', status: 200, ok: true, headers: new Headers(), body: { getReader: () => ({ read: async () => { sent++; return { done: false, value: chunk }; }, cancel: async () => { broken = true; } }) } })), large, 'found on the way');
    assert.ok(broken && sent === 8, 'broken off at the limit: ' + sent);
    const repo = L.target('https://github.com/agare/modeller/blob/main/mapp/hus.ifc');
    const host = net((url, method) => (method === 'HEAD' ? new Response(null, { headers: { 'content-length': '2048' } }) : /\/main\/LICENSE\.md$/.test(url) ? new Response('\n# MIT License\n\nCopyright') : new Response('', { status: 404 })));
    assert.deepEqual(await L.ask(repo, { fetch: host.fetch, view: {} }), { size: 2048, license: { name: 'MIT License', url: 'https://raw.githubusercontent.com/agare/modeller/main/LICENSE.md' } });
    return 'ok';
  });

  test('link import: a file that falls silent or breaks off on the way ends with what to do, before its answer and in the middle', async (assert) => {
    const L = await links(); const link = L.target(FILE); const never = new Promise(() => {}); let given = 0;
    const body = (/** @type {() => Promise<any>} */ next) => ({ type: 'cors', status: 200, ok: true, headers: new Headers(), body: { getReader: () => { let n = 0; return { read: async () => (n++ ? next() : { done: false, value: new Uint8Array(3) }), cancel: async () => { given++; } }; } } });
    const get = (/** @type {any} */ answer) => Promise.race([failure(() => L.get(link, { fetch: net(answer).fetch, view: {}, silence: 600 })), new Promise((r) => setTimeout(() => r('waits for ever'), 8000))]);
    const got = []; for (const answer of [() => never, () => body(() => never), () => body(async () => { throw new TypeError('network error'); })]) got.push(await get(answer));
    assert.deepEqual(got, [t('downloads.err.silent', { name: 'Hus A.ifc' }), t('downloads.err.silent', { name: 'Hus A.ifc' }), t('downloads.err.broken', { name: 'Hus A.ifc' })]);
    assert.equal(given, 1, 'the silent one is given up'); return 'ok';
  }, 60000);

  test('link import: the link shows a card, asks nothing at start, and a press takes the file to the import\'s preview', async (assert) => {
    await links(); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const real = globalThis.fetch; const calls = /** @type {string[]} */ ([]); const text = await fixtures.ifcFile().text();
    globalThis.fetch = /** @type {any} */ (function (/** @type {any} */ input, /** @type {any} */ init) { const url = String((input && input.url) || input); if (!url.startsWith('https://' + HOST)) return real.call(globalThis, input, init); calls.push(init.method); return Promise.resolve(new Response(text, { headers: { 'content-type': 'application/octet-stream' } })); });
    try {
      await asking({ allow: true, remember: false }, async (asked, listen) => {
        history.replaceState(null, '', location.pathname + location.search + '#/inhamta?hamta=' + encodeURIComponent(FILE)); const shell = await D.require('app').start(root); const card = await waitFor(() => root.querySelector('[data-link-card]'), 20000, 'the card'); listen(); // the shell has set its own dialog as the asker
        const fact = (/** @type {string} */ id) => card.querySelector(`[data-link-fact="${id}"]`).textContent;
        assert.deepEqual([fact('host'), fact('name'), fact('address'), fact('size'), fact('license')], [HOST, 'Hus A.ifc', FILE, t('link.size.unasked'), t('link.license.unasked')]);
        await wait(300); assert.deepEqual([calls.length, asked.filter((a) => a[1] === HOST).length], [0, 0], 'nothing fetched and nothing asked by itself'); assert.equal(location.hash, '#/inhamta', 'the address is out of the bar');
        /** @type {any} */ (card.querySelector('[data-link-fetch]')).click(); await waitFor(() => !root.querySelector('[data-link-card]') && /Hus A/.test(/** @type {any} */ (root.querySelector('.dm-center')).textContent), 60000, 'the preview');
        assert.deepEqual([calls, asked.filter((a) => a[1] === HOST)], [['GET'], [['url', HOST, true]]]); assert.ok(!(await datasets.list()).some((d) => d.source && d.source.url === FILE), 'nothing is imported before the person says so');
        // One that cannot be used says why and has no way to fetch.
        await shell.openRoute({ mode: 'inhamta', object: '?hamta=http://' + HOST + '/x.ifc' }); const refused = await waitFor(() => root.querySelector('[data-link-card]'), 20000, 'the refusal');
        assert.ok(refused.textContent.includes(t('link.err.https'))); assert.equal(refused.querySelector('[data-link-fetch]'), null); /** @type {any} */ (refused.querySelector('[data-link-close]')).click();
        await waitFor(() => !root.querySelector('[data-link-card]'), 5000, 'closed'); assert.equal(calls.length, 1);
      });
    } finally { globalThis.fetch = real; for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close(); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
    return 'ok';
  }, 180000);
})();
