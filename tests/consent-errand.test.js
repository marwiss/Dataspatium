// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of one yes for one errand (J171, J172, J174): fetching a plan and adding a source ask once per host and purpose, a no ends
 * the errand and has a button that asks anew, the calls stand under Senaste anrop (J173), and the steering through the bridge asks
 * once while it is on, for its own calls alone. The services are made up and `fetch` is a stand-in: nothing reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url');
  const { test } = D.require('tests/harness');
  const consent = D.require('platform/consent');
  const connectors = D.require('api/connectors');
  const bridge = D.require('api/bridge');
  const remote = D.require('api/remote');
  const t = D.require('ui/i18n').t;
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function until(/** @type {() => any} */ fn, /** @type {string} */ label, ms = 10000) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  /**
   * With the test page's override lifted and the purposes unanswered: every question is written down and answered as `world.allow` says,
   * never remembered, and every call to another host than the page's own is answered by `world.answer`.
   * @param {(world: any) => Promise<any>} fn
   */
  async function asking(fn) {
    const key = 'dataspatium.consent'; const override = localStorage.getItem(key); const purposes = ['api', 'opencde', 'databases', 'components'];
    const prior = {}; localStorage.removeItem(key);
    for (const p of purposes) { prior[p] = await D.require('tests/harness').consentKept(p); await consent.set(p, null); }
    const realFetch = globalThis.fetch;
    const world = { allow: true, asked: /** @type {string[]} */ ([]), fetched: /** @type {string[]} */ ([]), answer: async (/** @type {URL} */ _u) => /** @type {any} */ ({}) };
    globalThis.fetch = /** @type {any} */ (async function (/** @type {any} */ input, /** @type {any} */ init) {
      const url = String(input && input.url ? input.url : input);
      if (!/^https:\/\/[^/]*\.invalid\//.test(url)) return realFetch.call(globalThis, input, init);
      world.fetched.push(url);
      return new Response(JSON.stringify(await world.answer(new URL(url))), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    consent.setAsker(async (purpose, info) => { world.asked.push(`${purpose} ${info.host}`); return { allow: world.allow, remember: false }; });
    try { return await fn(world); } finally {
      consent.setAsker(null); globalThis.fetch = realFetch;
      for (const p of purposes) await consent.set(p, prior[p] === 'granted' || prior[p] === 'denied' ? prior[p] : null);
      if (override !== null) localStorage.setItem(key, override);
    }
  }

  const sq = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w) => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]] });
  const F = (/** @type {string[]} */ names) => ['OBJTYPE', 'GLOBALID', 'PLANID'].concat(names).map((name) => ({ name, domain: null }));
  const PLAN_LAYERS = [
    { id: 1, name: 'Planområde', type: 'Feature Layer', fields: F(['PLANNAVN', 'KOMM']), extent: { spatialReference: { wkid: 25832, latestWkid: 25832 } } },
    { id: 2, name: 'Formål', type: 'Feature Layer', fields: F(['RPAREALFORMAL', 'FELTNAVN']), extent: { spatialReference: { wkid: 25832, latestWkid: 25832 } } },
  ];
  const PLAN = { 1: [{ OBJTYPE: 'RpOmråde', GLOBALID: '{A}', PLANID: '101', PLANNAVN: 'Bruket', KOMM: '9999' }], 2: [{ OBJTYPE: 'RpArealformålOmråde', GLOBALID: '{D}', PLANID: '101', RPAREALFORMAL: 1110, FELTNAVN: 'B1' }] };
  /** A municipality's plans in ArcGIS. @param {URL} u */
  const planService = async (u) => {
    if (!/\/(\d+)\/query$/.test(u.pathname)) return { layers: PLAN_LAYERS };
    const id = Number(/** @type {any} */ (/\/(\d+)\/query$/.exec(u.pathname))[1]);
    return { type: 'FeatureCollection', features: (PLAN[id] || []).map((/** @type {any} */ properties) => ({ type: 'Feature', properties, geometry: sq(10.9, 59.2, 0.01) })) };
  };

  test('consent errand: Hämta plan asks once for all its calls, a no has the button that asks anew, and the calls stand under Senaste anrop (J171, J172, J173)', async (assert) => {
    await D.ensure(['sources', 'plan']); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const wrong = /** @type {string[]} */ ([]);
    const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const preset = await connectors.get('arendal-reguleringsplaner');
    const connector = Object.assign({}, preset, { id: 'test-arende', name: 'Ärendeprov', baseUrl: 'https://plan.invalid/arcgis/rest/services/Plan/MapServer', endpoints: [] }); delete connector.rateLimit;
    let view = /** @type {any} */ (null);
    try {
      await asking(async (w) => {
        w.answer = planService; let list = /** @type {any[]} */ ([]);
        view = D.require('ui/api/geodata-view').create({ connector, runFetch() {}, log() {}, onDataset(/** @type {any} */ m) { made.push(m.id); }, onRequests(/** @type {any[]} */ l) { list = l; } });
        view.start(); await until(() => !view.state.loading, 'the layers read');
        check(w.asked.join() === 'api plan.invalid', 'the layers: asked ' + w.asked.join());
        check(list.length === w.fetched.length && list.length > 0 && list.every((r) => r.status === 200), `the reading of the layers told: ${JSON.stringify(list)} of ${w.fetched.length}, ${view.state.error}`);
        // No: nothing is fetched, one question, and the way to have it anew.
        w.asked.length = 0; w.fetched.length = 0; list = []; w.allow = false; await view.fetchPlan('101');
        check(w.asked.length === 1 && w.fetched.length === 0 && !made.length, `refused: asked ${w.asked.length}, fetched ${w.fetched.length}, saved ${made.length}`);
        const way = view.el.querySelector('.dm-geo-plan [data-consent-way="api"]'); check(way, 'no button beside: ' + view.state.planMsg);
        check(!list.length, 'a refused call is no call: ' + JSON.stringify(list));
        // Yes, by that button: one question for the layers, the area and the purposes.
        w.asked.length = 0; w.allow = true; if (way) { (way.querySelector('button') || way).click(); await until(() => made.length || view.state.planErr, 'the plan saved'); await until(() => !view.state.fetching, 'the card at rest'); }
        check(made.length === 1, 'saved: ' + view.state.planMsg); check(w.fetched.length >= 3, 'the calls: ' + w.fetched.length); check(w.asked.length === 1, `one press, asked ${w.asked.length} times`);
        check(list.length === w.fetched.length, `told ${list.length} of ${w.fetched.length}`); check(!view.el.querySelector('.dm-geo-plan [data-consent-way]'), 'the button stands though it went well');
        // The errand is over: the next press asks.
        w.asked.length = 0; await view.fetchPlan('101'); check(w.asked.length === 1, `the next press: asked ${w.asked.length} times`);
        // A reading that fails is told of as well.
        list = []; w.answer = async () => { throw new TypeError('Failed to fetch'); }; await view.discover();
        check(list.length > 0 && list.every((r) => r.status === 0) && view.state.error, `the failed reading: ${JSON.stringify(list)} ${view.state.error}`);
      });
    } finally { if (view) view.destroy(); for (const id of made) await datasets.remove(id).catch(() => {}); await connectors.remove('test-arende').catch(() => {}); }
    assert.equal(wrong.join('\n'), '');
    return 'ok';
  }, 60000);

  test('consent errand: Lägg till källa asks once, through the opening of the source; a server that does not answer gives one question, and a no none after it (J171)', async (assert) => {
    await D.ensure(['sources']); const dialog = D.require('ui/api/family-dialog'); const ids = /** @type {string[]} */ ([]); const wrong = /** @type {string[]} */ ([]);
    const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; width:360px;'; document.body.appendChild(host);
    const press = (/** @type {any} */ form) => /** @type {any} */ (form.el.querySelector('[data-cde-connect]') || Array.from(form.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('families.add'))).click();
    let view = /** @type {any} */ (null);
    try {
      await asking(async (w) => {
        // The first answer has a layer; the source opened then reads them once more, still within the press.
        w.answer = async () => ({ collections: [{ id: 'brunnar', title: 'Brunnar' }] }); let over = false;
        const form = dialog.form({ shell: { log() {} } }, { group: 'geodata', family: 'ogcapi', values: { baseUrl: 'https://egen.invalid/v1', name: 'Egen' },
          opened: async (/** @type {any} */ c) => { ids.push(c.id); await wait(30); view = D.require('ui/api/geodata-view').create({ connector: c, runFetch() {}, log() {} }); await view.discover(); over = true; } });
        host.appendChild(form.el); press(form); await until(() => over, 'the source opened'); await wait(30);
        check(w.fetched.length >= 2, 'read twice: ' + w.fetched.length); check(w.asked.join() === 'api egen.invalid', 'asked ' + w.asked.join());
        await view.discover(); check(w.asked.length === 2, 'over: the next reading asks: ' + w.asked.length);
        // An OpenCDE server that does not answer is tried at several addresses.
        for (const allow of [true, false]) {
          w.asked.length = 0; w.fetched.length = 0; w.allow = allow; w.answer = async () => { throw new TypeError('Failed to fetch'); };
          const cde = dialog.form({ shell: { log() {} } }, { family: 'opencde', values: { baseUrl: `https://tyst-${allow ? 'ja' : 'nej'}.invalid`, clientId: 'app' } }); host.appendChild(cde.el); press(cde);
          const c = await Promise.race([cde.done, until(() => cde.el.querySelector('.dm-error'), 'the form said something').then(() => null)]); if (c) ids.push(c.id); await wait(100);
          check(w.asked.length === 1, `OpenCDE, ${allow ? 'yes' : 'no'}: asked ${w.asked.join()}`); check(allow ? w.fetched.length > 1 : !w.fetched.length, `OpenCDE, ${allow ? 'yes' : 'no'}: fetched ${w.fetched.length}`);
        }
      });
    } finally { if (view) view.destroy(); host.remove(); for (const el of Array.from(document.querySelectorAll('.dm-toast'))) el.remove(); for (const id of ids) await connectors.remove(id).catch(() => {}); }
    assert.equal(wrong.join('\n'), '');
    return 'ok';
  }, 60000);

  test('consent errand: a source from a catalogue asks once per press for its host, in its own name, and its first calls stand under Senaste anrop (P-2170)', async (assert) => {
    await D.ensure(['sources']); const dialog = D.require('ui/api/family-dialog'); const geodata = D.require('api/families/geodata'); const http = D.require('api/http'); const ids = /** @type {string[]} */ ([]); const wrong = /** @type {string[]} */ ([]);
    const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); }; const refused = async (/** @type {() => Promise<any>} */ work) => { try { await work(); return ''; } catch (err) { return /** @type {any} */ (err).name; } };
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; width:900px;'; document.body.appendChild(host); let view = /** @type {any} */ (null);
    try {
      await asking(async (w) => {
        w.answer = async () => ({ collections: [{ id: 'brunnar', title: 'Brunnar' }] }); let made = /** @type {any} */ (null);
        const form = dialog.form({ shell: { log() {} } }, { group: 'geodata', family: 'ogcapi', values: { baseUrl: 'https://katalog.invalid/v1', name: 'Ur katalog' }, perHost: true,
          opened: async (/** @type {any} */ c) => { ids.push(c.id); await geodata.refresh(c); made = c; } });
        host.appendChild(form.el); /** @type {any} */ (Array.from(form.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('families.add'))).click(); await until(() => made, 'the source opened'); await wait(30);
        check(made.perHost === true && w.fetched.length >= 2, `asked per host and read twice: ${w.fetched.length}`); check(w.asked.join() === 'api katalog.invalid', 'one press: asked ' + w.asked.join());
        // The page of the source tells of the reading made while it was added.
        view = D.require('ui/api/api-view').create({ shell: { log() {}, store: null }, store: { get: () => ({ datasets: [] }) } }, made, {}); const right = document.createElement('div'); host.appendChild(right); view.renderRight(right);
        check(right.textContent.includes('katalog.invalid/v1/collections'), 'Senaste anrop: ' + right.textContent.slice(0, 600)); check(!D.require('api/families/databases').takeAdded(made.id).length, 'told once');
        // A CDE server's are those of its log, kept up to date by themselves (G733).
        const cdeLog = D.require('api/cde-log'); const server = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: 'https://cde.invalid', clientId: 'app', clientSecret: '' })).connector; ids.push(server.id); view.destroy();
        view = D.require('ui/api/api-view').create({ shell: { log() {}, store: null }, store: { get: () => ({ datasets: [] }) } }, server, {}); view.renderRight(right); const calls = () => right.querySelector('[data-server-calls]'); const n = cdeLog.list(server.id).length;
        check(!!calls() && calls().getAttribute('data-server-calls') === String(n), 'the log\'s calls'); cdeLog.begin(server, { url: 'https://cde.invalid/foundation/versions' })({ status: 200, ok: true, text: '{}' }); await until(() => calls().getAttribute('data-server-calls') === String(n + 1), 'one more call'); cdeLog.clear(server.id);
        // The yes is the source's own: the same host asked for by other content, or by another source, asks for itself.
        const call = (/** @type {any} */ more) => http.request(Object.assign({ url: 'https://katalog.invalid/v1/x', perHost: true, retries: 0 }, more));
        w.asked.length = 0; await consent.during(async () => { await call({ rateKey: made.id }); await call({ rateKey: made.id }); check(w.asked.length === 1, 'its own: ' + w.asked.length); await call({ rateKey: 'en-annan' }); check(w.asked.length === 2, 'another source: ' + w.asked.length); await call({}); await call({}); check(w.asked.length === 4, 'content without a source: ' + w.asked.length); });
        await call({ rateKey: made.id }); check(w.asked.length === 5, 'the errand is over: ' + w.asked.length); check(await consent.hostState('api', 'katalog.invalid') === null, 'nothing is kept');
        // A no ends it with one question.
        w.asked.length = 0; w.fetched.length = 0; w.allow = false; await consent.during(async () => { for (let i = 0; i < 3; i++) check(await refused(() => call({ rateKey: made.id })) === 'ConsentError', 'refused'); }); check(w.asked.length === 1 && !w.fetched.length, `a no: asked ${w.asked.length}, fetched ${w.fetched.length}`);
      });
    } finally { if (view) view.destroy(); host.remove(); for (const el of Array.from(document.querySelectorAll('.dm-toast'))) el.remove(); for (const id of ids) await connectors.remove(id).catch(() => {}); }
    assert.equal(wrong.join('\n'), '');
    return 'ok';
  }, 60000);

  test('consent errand: a dataset from somebody else that names a database not opened here asks for that database before anything is sent; one opened here does not', async (assert) => {
    const calls = /** @type {any[]} */ ([]); const before = await bridge.remembered();
    bridge.setTransport(async (/** @type {string} */ url) => { calls.push(new URL(url).pathname); return /** @type {any} */ ({ ok: true, status: 200, json: async () => ({ version: '2.6.0', columns: [{ name: 'a', type: 'String' }], rows: [['1']] }) }); });
    const desc = { kind: 'bridge', source: { kind: 'sqlserver', server: 'frammande.invalid', database: 'd' }, sql: 'SELECT 1' };
    try {
      await asking(async (w) => {
        await bridge.connect('http://127.0.0.1:8793', 'hemlig-token'); await consent.set('databases', 'granted'); calls.length = 0; w.asked.length = 0;
        w.allow = false; const no = await bridge.refetch(desc).then(() => null, (e) => e); assert.equal(no && no.name, 'ConsentError'); assert.deepEqual([w.asked, calls], [['databases frammande.invalid/d'], []]);
        const alone = await bridge.refetch(desc, { ask: false }).then(() => null, (e) => e); assert.equal(alone && alone.reason, 'unattended'); assert.deepEqual([w.asked.length, calls], [1, []]);
        w.allow = true; assert.equal((await bridge.refetch(desc)).rows.length, 1); assert.deepEqual([w.asked.length, calls], [2, ['/query']]);
        await bridge.remember(desc.source); await bridge.refetch(desc); assert.equal(w.asked.length, 2, 'known now');
      });
    } finally { await bridge.disconnect().catch(() => {}); bridge.setTransport(null); if (!before.some((b) => b.label === bridge.sourceLabel(desc.source))) await bridge.forget(bridge.sourceLabel(desc.source)); }
    return 'ok';
  }, 60000);

  test('consent errand: the steering through the bridge asks once while it is on and for its own calls alone; a no turns the switch off and is said (J174)', async (assert) => {
    const wrong = /** @type {string[]} */ ([]); const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const calls = /** @type {string[]} */ ([]); const logged = /** @type {string[]} */ ([]); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:600px;'; document.body.appendChild(root);
    bridge.setTransport(async (/** @type {string} */ url) => {
      const path = new URL(url).pathname; calls.push(path);
      const data = path === '/' ? { name: 'prov', version: '2.6.0', commands: true, fetch: true } : path === '/sources' ? { sources: [] } : {};
      return /** @type {any} */ ({ ok: true, status: 200, json: async () => data });
    });
    remote.setAsker({ confirm: async () => true, approve: async () => false, log: (/** @type {string} */ text) => logged.push(text) });
    const polls = () => calls.filter((p) => p === '/commands/next').length;
    try {
      await asking(async (w) => {
        await bridge.connect('http://127.0.0.1:8792', 'hemlig-token'); check(w.asked.length === 1, 'the connection asks for itself: ' + w.asked.length);
        w.asked.length = 0; await remote.setOn(true); await until(() => remote.status().connected && polls() >= 3, 'three polls');
        check(w.asked.join() === 'databases 127.0.0.1:8792', `the steering: asked ${w.asked.join()} in ${calls.length} calls`);
        // Its yes is its own: another call to the same bridge asks, and so does another purpose.
        await bridge.sources(); check(w.asked.length === 2, 'the databases through the bridge ask for themselves: ' + w.asked.length);
        await consent.require('api', { host: '127.0.0.1:8792' }); check(w.asked.length === 3, 'another purpose asks: ' + w.asked.length);
        // Off: it ends, and the next time asks anew.
        await remote.setOn(false); await wait(700); const at = polls(); await wait(700); check(polls() === at, 'polls after the switch went off'); check(w.asked.length === 3, 'asked after the switch went off: ' + w.asked.join());
        w.asked.length = 0; await remote.setOn(true); await until(() => remote.status().connected, 'connected again'); check(w.asked.length === 1, 'on again: asked ' + w.asked.length); await remote.setOn(false); await wait(700);
        // No: the switch goes off, the card says it, and nothing more is asked or called.
        root.appendChild(await D.require('ui/settings/network').networkCard({ ui: { icon: () => document.createElement('span'), toast: { show() {} }, button: D.require('ui/basic').button }, shell: { log() {} } }, () => {}));
        w.asked.length = 0; w.allow = false; calls.length = 0; logged.length = 0; await remote.setOn(true); await until(() => !remote.status().on, 'the switch off after the no'); await wait(700);
        const line = /** @type {any} */ (root.querySelector('[data-remote-state]'));
        check(w.asked.length === 1 && !calls.length, `a no: asked ${w.asked.length}, called ${calls.join()}`); check(remote.status().reason === 'denied' && !remote.status().connected, JSON.stringify(remote.status()));
        check(line.getAttribute('data-remote-state') === 'denied' && line.textContent === t('remote.state.denied'), `the card: ${line.getAttribute('data-remote-state')} ${line.textContent}`);
        check(!/** @type {any} */ (root.querySelector('[data-remote]')).checked, 'the switch still stands as on'); check(logged.includes(t('remote.state.denied')), 'the log: ' + logged.join(' | '));
      });
    } finally { await remote.setOn(false); remote.setAsker(null); await bridge.disconnect().catch(() => {}); bridge.setTransport(null); root.remove(); }
    assert.equal(wrong.join('\n'), '');
    return 'ok';
  }, 40000);

  test('errand: files that belong together are asked about once, with their names and their whole size, also when the yes is not remembered', async (assert) => asking(async (w) => {
    const components = D.require('platform/components'); const enc = new TextEncoder(); const told = /** @type {any[]} */ ([]);
    consent.setAsker(async (purpose, info) => { told.push([purpose, info.label, info.size]); return { allow: w.allow, remember: false }; });
    const specs = []; for (const n of ['ett', 'två', 'tre']) { const bytes = enc.encode(n); specs.push({ id: 'prov:' + n, label: n, urls: ['https://filer.invalid/' + encodeURIComponent(n)], size: bytes.length, sha256: await components.sha256Hex(bytes.buffer) }); }
    const fetch = async (/** @type {string} */ url) => new Response(enc.encode(decodeURIComponent(url.split('/').pop() || '')));
    const all = () => components.together(specs, { fetch }, async (options) => { for (const s of specs) await components.ensure(s, options); });
    try {
      w.allow = false; await assert.throws(all, /./); assert.deepEqual(told, [['components', 'ett, två, tre', specs.reduce((n, s) => n + s.size, 0)]], 'a no ends it');
      told.length = 0; w.allow = true; await all(); assert.equal(told.length, 1, 'one question for three files');
      await all(); assert.equal(told.length, 1, 'what is kept is not asked about');
      await components.remove(specs[2].id); await all(); assert.deepEqual(told[1].slice(0, 2), ['components', 'tre'], 'only what is missing is named, and the earlier yes is over');
      return told.length;
    } finally { for (const s of specs) await components.remove(s.id); }
  }));
})();
