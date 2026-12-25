// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The check of a base map before a detailed plan (P-1052): data/base-map-check on map layers and on a table with geometry, and the card
 * in Kontrollera (ui/kinds/base-map-card): the attributes guessed, a layer chosen as important, and an object opened from its finding.
 * P-1136: a delivery whose layers name the same fact differently, the uncertainty in height, a DXF drawing as it is, and the findings
 * as a report and as issues. The names are those of a real open base map; the objects are made up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { start, waitFor } = D.require('tests/person');
  const made = [];
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const parts = () => D.ensure(['maps', 'kontrollera'], () => D.require('data/base-map-check'));
  const text = (name) => ({ name, type: 'text' });
  const line = (x, y) => JSON.stringify({ type: 'LineString', coordinates: [[x, y], [x + 0.001, y + 0.001]] });
  const area = (x, y) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + 0.0004, y], [x + 0.0004, y + 0.0002], [x, y + 0.0002], [x, y]]] });
  const facts = (plan, metod, aktualitet) => JSON.stringify({ kvalitet: { lagesosakerhetPlan: plan, metod }, aktualitet });
  /** Borders, buildings and a road, the road in the national projection. */
  async function layers() {
    const rows = [
      ['fastighetsgranser', '1', 'LineString', line(15.2, 59.27), facts(0.03, 'Inmätt GNSS-RTK', '2025-05-02')], ['fastighetsgranser', '2', 'LineString', line(15.201, 59.27), facts('0,08', 'Inmätt totalstation', '2025-05-02')],
      ['byggnader', '3', 'Polygon', area(15.2, 59.271), facts(0.1, 'Fotogrammetri', '2024-08-11')], ['byggnader', '4', 'Polygon', area(15.201, 59.271), facts(0.3, 'Digitaliserad', '1998-01-01')], ['byggnader', '5', 'Polygon', area(15.202, 59.271), '{}'],
      ['vagar', '6', 'LineString', line(15.2, 59.272), facts(0.12, 'GNSS-RTK', null)],
    ].map((r, i) => [r[0], 'grundkarta.gpkg', r[1], r[2], r[3], r[4], i]);
    const meta = await D.require('data/dataset-files').createDataset({ name: 'Grundkarta Kvarnen', kind: 'layers', columns: ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper'].map(text).concat([{ name: 'ordning', type: 'integer' }]), rows,
      meta: { layers: { filer: ['grundkarta.gpkg'], lager: [['fastighetsgranser', 'Fastighetsgränser', 'EPSG:3009', 2], ['byggnader', 'Byggnader', 'EPSG:3009', 3], ['vagar', 'Vägar', 'EPSG:3006', 1]].map(([namn, titel, crs, antal]) => ({ namn, titel, fil: 'grundkarta.gpkg', geometrityp: '', antal, crs })), tomma: [] } } });
    made.push(meta.id); return meta;
  }
  const all = (found) => found.flatMap((sec) => sec.findings.map((f) => [f.key, f.status, f.objects.map((o) => o.id).join()].join(' ').trim()));

  test('base map: the systems, the uncertainty, the surveying and the content of map layers, stricter for the important ones (P-1052)', async (assert) => {
    const check = await parts();
    try {
      const meta = await layers(); assert.ok(await check.fits(meta)); const map = await check.read(meta); const s = check.settings(map);
      assert.deepEqual([s.uncertainty, s.unit, s.method, s.date, s.height], ['kvalitet.lagesosakerhetPlan', 'm', 'kvalitet.metod', 'aktualitet', ''], 'the attributes by their names');
      const found = check.check(map, s);
      assert.deepEqual(all(found), ['system.local ok', 'system.tm.near warn', 'system.several warn', 'height.unknown warn', 'uncertainty.unit.read info', 'uncertainty.general.over fail 4', 'uncertainty.general.none warn 5', 'uncertainty.nobody info', 'survey.method.none warn 5', 'survey.moved warn 4', 'survey.date.none warn 5,6',
        'content.lacks info', 'content.lacks info', 'content.lacks info', 'content.lacks info']);
      assert.equal(found[0].findings[1].params.near, 'SWEREF 99 15 00'); assert.deepEqual(found[4].findings.map((f) => f.params.theme), ['heights', 'water', 'railways', 'lines']);
      const strict = all(check.check(map, Object.assign({}, s, { important: ['fastighetsgranser', 'byggnader'], height: 'RH 2000' })));
      for (const x of ['height.said ok', 'uncertainty.important.over fail 2,3,4', 'uncertainty.important.none fail 5', 'uncertainty.general.ok ok', 'survey.important warn 3']) assert.ok(strict.includes(x), x + ': ' + strict.join(' | '));
      assert.ok(all(check.check(map, Object.assign({}, s, { height: 'RH 70' }))).includes('height.other fail'));
      assert.ok(all(check.check(map, Object.assign({}, s, { uncertainty: '', method: '', date: '' }))).filter((x) => / (fail|warn)$/.test(x)).join().includes('uncertainty.nofield fail,survey.nomethod fail,survey.nodate warn'));
      assert.deepEqual([check.zoneAt(12.1), check.zoneAt(18.06), check.zoneAt(23.4)], [3007, 3011, 3018]);
      assert.deepEqual(['Inmätt i fält', 'digitaliserad, sedan inmätt', 'flygbild, stereo', 'enligt uppgift', ''].map(check.methodOf), ['measured', 'moved', 'remote', 'other', '']);
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('base map: a unit the map does not say is told or asked for, and never gives a verdict of its own (J146)', async (assert) => {
    const check = await parts(); const map = (/** @type {number[]} */ values, name = 'lagesosakerhet') => ({ layers: [{ key: 'a', title: 'a', crs: 'EPSG:3009', lon: 15, count: values.length, names: [name] }], objects: values.map((v, i) => ({ layer: 'a', id: String(i + 1), label: String(i + 1), facts: { [name]: v } })), names: [name], layered: false, drawing: false, unit: '' });
    const tried = (/** @type {any} */ m, more = {}) => { const s = Object.assign(check.settings(m), more); return [s.unit, all(check.check(m, s)).filter((x) => /^uncertainty\.(unit|general)/.test(x))]; };
    assert.deepEqual(tried(map([0.05, 1.5])), ['m', ['uncertainty.unit.read info', 'uncertainty.general.over fail 2']], 'metres, told, and 1.5 m is too much');
    for (const values of [[1.5, 2.5], [30, 80], [0.5, 30]]) assert.deepEqual(tried(map(values)), ['', ['uncertainty.unit warn']], values.join() + ' may be either: asked, not passed');
    assert.deepEqual(tried(map([30, 80]), { unit: 'mm', unitBy: 'person' }), ['mm', ['uncertainty.general.ok ok']], 'once it is chosen');
    assert.deepEqual(tried(map([30, 80], 'medelfel_mm')), ['mm', ['uncertainty.general.ok ok']], 'the name says it');
    const asked = check.check(map([1.5, 2.5]), check.settings(map([1.5, 2.5]))).flatMap((x) => x.findings).find((f) => f.key === 'uncertainty.unit'); const said = D.require('docgen/base-map-report').say(asked);
    assert.ok(/1[.,]5/.test(said) && /2[.,]5/.test(said) && !/\{\w+\}/.test(said), said);
    return 'ok';
  });

  test('base map: a table with geometry, its uncertainties in millimetres and the important objects marked by an attribute', async (assert) => {
    const check = await parts();
    try {
      const at = (x) => JSON.stringify({ type: 'Point', coordinates: [x, 6570000] });
      const meta = await D.require('data/datasets').create({ name: 'Mätfil', columns: [text('kod'), { name: 'medelfel_mm', type: 'integer' }, text('viktig'), text('geometri')], rows: [['BY', 30, 'ja', at(150000)], ['BY', 80, 'ja', at(150010)], ['TR', 120, 'nej', at(150020)]], importOptions: { crs: 'EPSG:3009' } });
      made.push(meta.id); assert.ok(await check.fits(meta)); const map = await check.read(meta); const s = check.settings(map);
      assert.deepEqual([map.layered, map.layers.length, s.uncertainty, s.unit, Math.round(Number(map.layers[0].lon))], [false, 1, 'medelfel_mm', 'mm', 15]);
      const got = all(check.check(map, Object.assign({}, s, { flag: 'viktig' })));
      for (const x of ['system.local ok', 'uncertainty.important.over fail 2', 'uncertainty.general.ok ok', 'survey.nomethod fail', 'content.one info']) assert.ok(got.includes(x), x + ': ' + got.join(' | '));
      // GeoJSON is WGS 84 (RFC 7946), so its system is known and is no local one; metres in such a file say nothing (K21).
      const geojson = (/** @type {number[]} */ p) => new File([JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { kod: 'BY' }, geometry: { type: 'Point', coordinates: p } }] })], 'karta.geojson');
      const run = async (/** @type {number[]} */ p) => { const ds = await D.require('io/import').run(geojson(p), {}, null, 'Karta ' + p[0]); made.push(ds.id); const read = await check.read(await D.require('data/datasets').get(ds.id)); return { crs: read.layers[0].crs, got: all(check.check(read, check.settings(read))) }; };
      const degrees = await run([17.6, 59.8]); assert.ok(degrees.crs === 'EPSG:4326' && !degrees.got.some((/** @type {string} */ x) => x.startsWith('system.none')) && degrees.got.some((/** @type {string} */ x) => x.startsWith('system.other')), degrees.got.join(' | '));
      const metres = await run([150000, 6570000]); assert.ok(metres.crs === '' && metres.got.some((/** @type {string} */ x) => x.startsWith('system.none')), metres.got.join(' | '));
      const plain = await D.require('data/datasets').create({ name: 'Vanlig tabell', columns: [text('namn')], rows: [['a']] }); made.push(plain.id); assert.equal(await check.fits(plain), false, 'a table without geometry is no map');
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  /** Layers as a municipality delivers them: the height points name their facts differently from the rest, and the roads tell nothing in height. */
  async function delivery() {
    const of = (/** @type {any} */ x) => JSON.stringify(x);
    const rows = [
      ['ho_hojdpunkt_p', '1', of({ ho_insamlingdatum: '2019-07-17', ho_insamlingmetod: 'geodetisk mätning, totalstation', ho_lagesosakerhetplan: 0.025, ho_lagesosakerhethojd: 0.05, td_skapad_datum: '2018-01-01' })],
      ['ho_hojdpunkt_p', '2', of({ ho_insamlingdatum: '2019-07-17', ho_insamlingmetod: 'flygburen laserskanning', ho_lagesosakerhetplan: 0.25, ho_lagesosakerhethojd: 0.25 })],
      ['vj_ovrigvag_l', '3', of({ ge_matmetodplan: 'geodetisk mätning, GNSS', ge_matmetodhojd: 'annan metod', ge_lagesosakerhetplan: 0.1, ge_aktualitet: '2005-12-07' })], ['bal_byggnad_y', '4', of({ ge_matmetodplan: 'geodetisk mätning, GNSS', ge_lagesosakerhetplan: 0.025, td_skapad_datum: '1990-01-01' })],
    ].map(([lager, id, egenskaper], i) => [lager, 'baskarta.gpkg', id, 'Point', JSON.stringify({ type: 'Point', coordinates: [16.77, 60.62] }), egenskaper, i]);
    const meta = await D.require('data/dataset-files').createDataset({ name: 'Baskarta', kind: 'layers', columns: ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper'].map(text).concat([{ name: 'ordning', type: 'integer' }]), rows,
      meta: { layers: { filer: ['baskarta.gpkg'], lager: [['ho_hojdpunkt_p', 2], ['vj_ovrigvag_l', 1], ['bal_byggnad_y', 1]].map(([namn, antal]) => ({ namn, titel: namn, crs: 'EPSG:3010', fil: 'baskarta.gpkg', geometrityp: '', antal, hoppade: 0, attribut: [] })) } } });
    made.push(meta.id); return meta;
  }
  test('base map: layers that name the same fact differently are each read by their own, and the uncertainty in height has the limit agreed on (P-1136)', async (assert) => {
    const check = await parts();
    try {
      const map = await check.read(await delivery()); const s = check.settings(map);
      assert.deepEqual([s.uncertainty, s.heightUncertainty, s.method, s.date, s.highest], ['ho_lagesosakerhetplan', 'ho_lagesosakerhethojd', 'ho_insamlingmetod', 'ho_insamlingdatum', null]);
      const found = all(check.check(map, s)); const has = (/** @type {string} */ x, /** @type {string[]} */ list) => assert.ok(list.includes(x), x + ': ' + list.join(' | '));
      for (const x of ['uncertainty.general.over fail 2', 'height.uncertainty.told info', 'survey.method.ok ok', 'survey.date.none warn 4']) has(x, found);
      assert.ok(!found.some((x) => x.startsWith('uncertainty.general.none')), 'every layer tells it by its own name');
      has('height.uncertainty.over fail 2', all(check.check(map, Object.assign({}, s, { highest: 0.1 })))); has('height.uncertainty.ok ok', all(check.check(map, Object.assign({}, s, { highest: 0.3 })))); has('height.uncertainty.nofield warn', all(check.check(map, Object.assign({}, s, { highest: 0.3, heightUncertainty: '' }))));
      assert.deepEqual(['flygburen laserskanning', 'skannad karta', 'fotogrammetrisk detaljmätning (ortofoto)', 'annan metod'].map(check.methodOf), ['remote', 'moved', 'remote', 'other']);
    } finally { await clean(); }
    return 'ok';
  }, 60000);

  test('base map: a date that many objects of a layer share is pointed out, and a finding counts its objects per layer (P-1309)', async (assert) => {
    const check = await parts(); const report = await D.ensure(['kontrollera'], () => D.require('docgen/base-map-report'));
    const map = /** @type {any} */ ({ layers: [['vagar', 100], ['hus', 40]].map(([key, count]) => ({ key, title: key, crs: 'EPSG:3010', lon: 16.8, count, names: ['aktualitet', 'lagesosakerhet'] })), names: ['aktualitet', 'lagesosakerhet'], layered: true, objects: [] });
    const day = (/** @type {number} */ i) => new Date(Date.UTC(2001, 1, 2 + i)).toISOString().slice(0, 10);
    for (let i = 0; i < 100; i++) map.objects.push({ layer: 'vagar', id: 'v' + i, label: 'v' + i, facts: { lagesosakerhet: i < 30 ? 0.5 : 0.1, aktualitet: i < 12 ? '1990-01-01T00:00:00.000' : i < 24 ? '2005-06-07' : day(i) } }); // the second is 12 % of the layer: a day of surveying
    for (let i = 0; i < 40; i++) map.objects.push({ layer: 'hus', id: 'h' + i, label: 'h' + i, facts: { lagesosakerhet: i < 5 ? 0.5 : 0.1, aktualitet: i < 20 ? '20120301' : day(i) } });
    const found = check.check(map, check.settings(map)); const of = (/** @type {string} */ key) => found.flatMap((x) => x.findings).find((f) => f.key === key);
    const same = of('survey.date.same'); assert.deepEqual([same.status, same.count, same.params.dates, of('survey.date.ok').status], ['info', 32, [{ day: '2012-03-01', n: 20 }, { day: '1990-01-01', n: 12 }], 'ok'], 'pointed out, not refused');
    const over = of('uncertainty.general.over'); assert.deepEqual(over.layers, [{ title: 'vagar', n: 30, all: 100 }, { title: 'hus', n: 5, all: 40 }]); assert.ok(report.say(same).includes('2012-03-01 (20), 1990-01-01 (12)'), report.say(same));
    const where = report.layersOf(over, map); assert.ok(/vagar.*30.*100.*hus.*5.*40/.test(where), where); assert.equal(report.layersOf(over, Object.assign({}, map, { layers: map.layers.slice(0, 1) })), '', 'one layer says nothing');
    const [issue] = await report.issuesOf({ name: 'Karta' }, [{ section: 'uncertainty', f: over }], map); assert.ok(issue.description.includes(where) && issue.viewpoint === null, issue.description); assert.ok(/\| vagar \| 30 \| 100 \|/.test(report.markdownOf({ name: 'Karta', map, settings: check.settings(map), found })));
    return 'ok';
  });

  test('base map: the findings go as issues to the map\'s project on its server, each once, and none when the person cancels (P-1310)', async (assert) => {
    await parts(); const CDE = 'dataspatium-asset://tests/basemap-cde'; const json = (/** @type {any} */ data, status = 200) => Promise.resolve({ kind: 'text', data: JSON.stringify(data), status });
    const sent = /** @type {Array<{path: string, body: any}>} */ ([]); const known = new Set(); const http = D.require('api/http'); const realRequest = http.request; let connector = /** @type {any} */ (null); let opencde = /** @type {any} */ (null);
    // A virtual server with the project p-1; an issue whose guid it has already is answered 409.
    D.net.virtual('tests/basemap-cde/', (/** @type {string} */ url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' });
      if (path === '/foundation/oauth2/token') return json({ access_token: 'test-token-1', refresh_token: 'test-token-2', expires_in: 3600 });
      if (path === '/foundation/1.0/current-user') return json({ id: 'granskare', name: 'Granskare' });
      if (path === '/bcf/3.0/projects/p-1/extensions') return json({ topic_type: ['Request', 'Error'], topic_status: ['Closed', 'Open'], users: ['kartingenjor', 'granskare'], project_actions: ['createTopic'] });
      if (path === '/bcf/3.0/projects/p-1/topics') { const last = sent[sent.length - 1].body; if (known.has(last.guid)) return json({ message: 'exists' }, 409); known.add(last.guid); return json({ guid: last.guid, title: last.title }, 201); }
      return json({ message: 'Not Found' }, 404);
    });
    const p = await start(); const { shell } = p; const q = (/** @type {string} */ sel) => p.see(sel);
    try {
      http.request = (/** @type {any} */ req) => { if (String(req.url).startsWith(CDE) && /\/topics/.test(String(req.url)) && req.body !== undefined) sent.push({ path: String(req.url).slice(CDE.length).split('?')[0], body: JSON.parse(String(req.body)) }); return realRequest(req); };
      opencde = await D.ensure(['cde'], () => D.require('api/families/opencde')); connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (/** @type {string} */ url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
      const ds = await layers(); await D.require('data/datasets').updateMeta(ds.id, { source: { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Kvarnens plan' } } });
      shell.store.set({ datasets: await D.require('data/datasets').list('all'), selectedId: ds.id }); await shell.activate('kontrollera'); await waitFor(() => q('[data-card="base-map"]:not([hidden]) [data-basemap-run]'), 20000, 'the card'); await p.press('[data-basemap-run]'); await waitFor(() => q('[data-basemap-issues]'), 20000, 'the findings');
      const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click(); const free = () => waitFor(() => { const b = q('[data-basemap-issues]'); return b && !b.hasAttribute('loading') && b; }, 10000, 'the button');
      const ask = async () => { press(await free()); const dlg = await waitFor(() => /** @type {any} */ ([...document.querySelectorAll('dialog[open]')].find((d) => d.querySelector('[data-basemap-send-dialog]'))), 10000, 'the findings to choose among'); return dlg; };
      const send = async () => { const dlg = await ask(); const to = dlg.querySelector('[data-defects-to]'); assert.deepEqual(to.options.map((/** @type {any} */ o) => o.value), ['', 'kartingenjor', 'granskare']); to.value = 'kartingenjor'; for (const x of dlg.querySelectorAll('[data-basemap-pick]')) x.checked = ['uncertainty.general.over', 'survey.moved'].includes(x.getAttribute('data-basemap-pick')); press(dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"]')); };
      const cancelled = await ask(); press(cancelled.querySelector('.dm-dialog-actions dm-button:not([variant="primary"])')); await free(); assert.equal(sent.length, 0, 'cancelled, nothing leaves');
      await send(); await waitFor(() => known.size === 2, 20000, 'two issues'); await free();
      const bodies = sent.map((x) => x.body); assert.ok(sent.every((x) => x.path === '/bcf/3.0/projects/p-1/topics') && bodies.every((x) => x.assigned_to === 'kartingenjor' && x.topic_type === 'Error' && x.topic_status === 'Open' && x.title.includes('Grundkarta Kvarnen')), JSON.stringify(sent)); assert.ok(bodies.some((x) => /Byggnader/.test(x.description) && /HMK Grundkarta 2025/.test(x.description)), JSON.stringify(bodies));
      await send(); await waitFor(() => sent.length === 4, 20000, 'tried again'); await free(); assert.deepEqual([known.size, sent[2].body.guid, sent[3].body.guid], [2, bodies[0].guid, bodies[1].guid], 'the same issues, there already');
    } finally {
      http.request = realRequest; for (const el of document.querySelectorAll('dialog[open]')) /** @type {any} */ (el).close();
      if (connector) { await opencde.logout(connector).catch(() => {}); await D.require('api/connectors').remove(connector.id).catch(() => {}); } D.net.unvirtual('tests/basemap-cde/'); await p.leave(); await clean();
    }
    return 'ok';
  }, 120000);

  test('base map: a DXF drawing is checked as it is, and its findings are saved as a report and as issues (P-1136)', async (assert) => {
    const check = await parts(); const idb = D.require('platform/storage/idb'); const files = D.require('platform/files'); const real = files.download; const saved = /** @type {Array<{blob: Blob, name: string}>} */ ([]); const p = await start(); const { shell } = p; const q = (/** @type {string} */ sel) => p.see(sel);
    try {
      const line = (/** @type {string} */ layer, /** @type {number} */ x) => [0, 'LINE', 8, layer, 10, x, 20, 6572000000, 11, x + 9000, 21, 6572004000]; const dxf = [0, 'SECTION', 2, 'ENTITIES', line('Byggnad', 150000000), line('Fastighetsgräns', 150020000), 0, 'ENDSEC', 0, 'EOF'].flat(Infinity).join('\r\n') + '\r\n';
      const ds = await D.require('data/model').createDxfDataset({ name: 'Grundkarta som ritning', fileName: 'grundkarta.dxf', bytes: new TextEncoder().encode(dxf), place: { units: 'mm', crs: 'EPSG:3009' } }); made.push(ds.id); assert.ok(await check.fits(ds));
      const map = await check.read(ds); const found = all(check.check(map, check.settings(map))); assert.deepEqual([map.drawing, map.unit, map.layers.map((/** @type {any} */ l) => l.key).sort(), map.objects.length], [true, 'mm', ['Byggnad', 'Fastighetsgräns'], 2]);
      for (const x of ['system.local ok', 'system.unit warn', 'uncertainty.drawing fail', 'survey.drawing warn']) assert.ok(found.includes(x), x + ': ' + found.join(' | ')); assert.ok(Math.abs(Number(map.layers[0].lon) - 15) < 0.1, String(map.layers[0].lon));
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the drawing'); shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => q('[data-card="base-map"]:not([hidden]) [data-basemap-run]'), 20000, 'the card'); assert.ok(!q('[data-basemap-report]'), 'nothing to save yet'); await p.press('[data-basemap-run]'); await waitFor(() => q('[data-basemap-finding="uncertainty.drawing"]'), 20000, 'the findings');
      assert.ok(q('[data-basemap-height]') && !q('[data-basemap-attr]') && !q('[data-basemap-limit]'), 'no choices about what a drawing does not hold');
      files.download = (/** @type {Blob} */ blob, /** @type {string} */ name) => { saved.push({ blob, name }); };
      await p.press('[data-basemap-report]'); await waitFor(() => saved.length === 1, 30000, 'the report'); assert.ok(/\.docx$/.test(saved[0].name) && saved[0].blob.size > 2000, saved[0].name);
      const report = D.require('docgen/base-map-report').markdownOf({ name: ds.name, map, settings: check.settings(map), found: check.check(map, check.settings(map)) }); assert.ok(report.includes(check.SOURCE) && !/basemapcheck\.|\{\w+\}/.test(report), report);
      await waitFor(() => q('[data-basemap-issues]') && !q('[data-basemap-report] [loading]'), 5000, 'the button for issues'); await p.press('[data-basemap-issues]');
      const dialogs = () => /** @type {HTMLElement[]} */ ([...document.querySelectorAll('dialog[open]')]); const go = (/** @type {HTMLElement} */ dlg) => { const b = /** @type {any} */ ([...dlg.querySelectorAll('.dm-dialog-actions dm-button')].find((x) => x.getAttribute('variant') === 'primary')); (b.querySelector('button') || b).click(); };
      const pick = await waitFor(() => dialogs().find((d) => d.querySelector('[data-basemap-send-dialog]')), 10000, 'the findings to choose among'); const on = [...pick.querySelectorAll('[data-basemap-pick]')].filter((x) => /** @type {any} */ (x).checked).map((x) => x.getAttribute('data-basemap-pick')); assert.deepEqual(on, ['uncertainty.drawing'], 'the grave ones from the start');
      go(pick); await waitFor(() => saved.length === 2, 20000, 'the issues, which hold no personal data and so need no review'); assert.ok(/\.bcfzip$/.test(saved[1].name));
      const { topics } = await D.require('data/bcf-xml').read(new Uint8Array(await saved[1].blob.arrayBuffer())); assert.equal(topics.length, 1);
    } finally { files.download = real; await idb.deleteSetting('basemapcheck'); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  test('base map: the card in Kontrollera checks the map, a layer is chosen as important, and an object opens in Bearbeta', async (assert) => {
    await parts(); const idb = D.require('platform/storage/idb'); const p = await start(); const { shell } = p; const q = (sel) => p.see(sel);
    try {
      const ds = await layers(); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the map');
      shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      await waitFor(() => q('[data-card="base-map"]:not([hidden]) [data-basemap-run]'), 20000, 'the card'); assert.ok(!q('[data-basemap-section]'), 'nothing is read by itself');
      await p.press('[data-basemap-run]'); await waitFor(() => q('[data-basemap-finding="uncertainty.general.over"]'), 20000, 'the findings');
      assert.equal(q('[data-basemap-attr="uncertainty"]').value, 'kvalitet.lagesosakerhetPlan');
      await p.choose('[data-basemap-height]', 'RH 2000'); await waitFor(() => q('[data-basemap-finding="height.said"]'), 5000, 'the height system told');
      const sw = q('[data-basemap-important="fastighetsgranser"]'); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => q('[data-basemap-finding="uncertainty.important.over"][data-basemap-n="1"]'), 5000, 'the borders against the stricter limit');
      await waitFor(async () => { const x = (await idb.getSetting('basemapcheck', null) || {})[ds.id]; return x && x.height === 'RH 2000' && x.important.length === 1; }, 5000, 'the choices kept');
      await p.press('[data-basemap-objects="uncertainty.important.over"]'); await p.press('[data-basemap-object="2"]');
      await waitFor(() => shell.store.get().mode === 'bearbeta', 20000, 'the object in Bearbeta');
    } finally { await idb.deleteSetting('basemapcheck'); await p.leave(); await clean(); }
    return 'ok';
  }, 120000);

  test('base map: a card drawn anew while the map is read shows the same reading, once in the log', async (assert) => {
    const check = await parts(); const cards = await D.ensure(['kontrollera'], () => D.require('ui/kinds/base-map-card')); const real = check.read; let reads = 0; let release = () => {};
    const said = []; const ctx = { ui: { button: D.require('ui/basic').button }, store: { set() {} }, shell: { log: (x) => said.push(x), activate() {} } };
    try {
      const ds = await layers(); const gate = new Promise((resolve) => { release = () => resolve(undefined); });
      check.read = async (x) => { reads++; await gate; return real(x); };
      const first = cards.create(ctx, ds); const run = first.run(); const second = cards.create(ctx, ds);
      await waitFor(() => second.state.busy, 5000, 'the new card waits for it too'); release(); await run;
      await waitFor(() => second.el.querySelector('[data-basemap-finding="uncertainty.general.over"]'), 10000, 'the findings in the new card');
      assert.deepEqual([reads, said.length], [1, 1]);
    } finally { release(); check.read = real; await clean(); }
    return 'ok';
  }, 60000);

  test('Bearbeta: a map that is ready after another table was chosen does not take the table\'s place', async (assert) => {
    await parts(); const p = await start(); const { shell } = p; const q = (sel) => p.see(sel); let release = () => {}; let choice = /** @type {any} */ (null); let real = /** @type {any} */ (null);
    try {
      const { create } = D.require('data/datasets');
      const map = await create({ name: 'Med karta', columns: [text('namn'), text('geometri')], rows: [['a', line(15.2, 59.27)]] }); made.push(map.id); const plain = await create({ name: 'Utan karta', columns: [text('namn')], rows: [['b']] }); made.push(plain.id);
      await waitFor(() => [map, plain].every((m) => shell.store.get().datasets.some((d) => d.id === m.id)), 5000, 'the tables'); shell.store.set({ selectedId: plain.id }); await shell.activate('bearbeta');
      await waitFor(() => q('[data-table-frame] [data-course="actions"]'), 20000, 'the table');
      choice = D.require('ui/viz/basemap-choice'); real = choice.options; let asked = 0; const gate = new Promise((resolve) => { release = () => resolve(undefined); });
      choice.options = async () => { asked++; await gate; return real(); };
      shell.store.set({ selectedId: map.id }); await waitFor(() => asked, 20000, 'the map on its way'); shell.store.set({ selectedId: plain.id });
      await waitFor(() => { const f = q('[data-table-frame]'); return f && f.textContent.includes('Utan karta'); }, 20000, 'the other table'); release(); await new Promise((r) => setTimeout(r, 1500));
      assert.ok(q('[data-table-frame] [data-course="actions"]') && !q('[data-map-frame]'), 'the table is left');
      choice.options = real; shell.store.set({ selectedId: map.id }); await waitFor(() => q('[data-map-frame]'), 20000, 'and the map comes when it is chosen again');
    } finally { release(); if (choice) choice.options = real; await p.leave(); await clean(); }
    return 'ok';
  }, 120000);
})();
