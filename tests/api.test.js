// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the API module: schema, request building, parsers, JSON-stat, pagination against a mocked
 * service (virtual dataspatium-asset:// providers, no network), rate limiting, secrets, auth, the PxWeb
 * and Socialstyrelsen families, dataset creation and appending, the Inhämta UI, and two optional runs against the real
 * services: a smoke test (?live=1) and every preset without a key, one test each (?live=presets), from where the page runs:
 *   powershell -File tools/run-tests.ps1 -Lock -Jobs 2 -TimeoutSec 2700 -Url "tests/index.html?files=api&live=presets"
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fx = D.require('tests/fixtures/api');
  const schema = D.require('api/schema');
  const request = D.require('api/request');
  const parsers = D.require('api/parsers');
  const jsonstat = D.require('api/jsonstat');
  const pagination = D.require('api/pagination');
  const http = D.require('api/http');
  const secrets = D.require('api/secrets');
  const auth = D.require('api/auth');
  const connectors = D.require('api/connectors');
  const runner = D.require('api/runner');
  const pxweb = D.require('api/families/pxweb');
  const sos = D.require('api/families/socialstyrelsen');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const BASE = 'dataspatium-asset://tests/api';
  const created = [];

  /** Serve JSON (or text) for a virtual asset name; the provider sees the full URL. */
  const served = [];
  function serve(name, fn) {
    D.net.virtual(name, (url) => { served.push(url); return Promise.resolve().then(() => fn(new URL(url))).then((out) => ({ kind: 'text', data: typeof out === 'string' ? out : JSON.stringify(out) })); });
  }
  function connector(extra) {
    return Object.assign({ format: schema.FORMAT_ID, id: 'test-api', name: 'Testtjänst', baseUrl: BASE, auth: { type: 'none' }, endpoints: [] }, extra || {});
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  test('api: schema validates every preset and rejects broken configurations', async (assert) => {
    const presets = await connectors.loadPresets();
    assert.ok(presets.length >= 33, 'presets loaded: ' + presets.length);
    for (const p of presets) assert.deepEqual(schema.validate(p), [], p.id);
    for (const p of presets) assert.ok(schema.COUNTRIES.includes(p.country), p.id + ' has a country');
    // English for every preset; the other languages show the English where their own is missing (F49 a, connectors.localize).
    for (const p of presets) if (p.i18n) assert.ok(p.i18n.en && p.i18n.en.name, p.id + ' translated to en');
    // German too (P-2740): the same texts to fill in, and a text it lacks shows in English.
    const holes = (v) => typeof v === 'string' ? (v.match(/\{\w+\}/g) || []).sort().join() : '';
    const same = (en, de, where) => { for (const k of Object.keys(de)) { assert.ok(k in en, where + '.' + k + ' is a text of the source'); if (typeof de[k] === 'object') same(en[k], de[k], where + '.' + k); else assert.equal(holes(de[k]), holes(en[k]), where + '.' + k + ': the same values'); } };
    for (const p of presets) if (p.i18n) { assert.ok(p.i18n.de, p.id + ' translated to de'); same(p.i18n.en, p.i18n.de, p.id); }
    const op = presets.find((p) => p.id === 'boverket-opkatalogen');
    assert.ok(op && op.baseUrl === 'https://api.boverket.se/opmodell' && op.auth.type === 'none' && op.level === 1 && op.endpoints.some((e) => e.path === '/version/aktuell') && op.endpoints.some((e) => e.path === '/forekomst/{version}/{id}'), 'the ÖP catalogue, open and from the portal\'s address');
    const ak = presets.find((p) => p.id === 'boverket-andamalskatalogen');
    assert.ok(ak && ak.baseUrl === 'https://api.boverket.se/andamalskatalogen/v1' && ak.auth.type === 'none' && ak.endpoints.map((e) => e.path).join() === '/Search,/Catalogue,/Concepts/{conceptNumber}/{version}', 'the catalogue of purposes, open, with its three operations');
    const fs = presets.find((p) => p.id === 'boverket-forfattningssamling');
    const fsList = fs && fs.endpoints.find((e) => e.id === 'forfattningar');
    assert.ok(fs && fs.baseUrl === 'https://api.boverket.se/forfattningssamling/v1' && fs.auth.type === 'none' && fsList.params.find((x) => x.name === 'typ').options.length === 4, 'the statute book, open, with its four kinds');
    assert.deepEqual(fs.endpoints.map((e) => e.path), ['/forfattningar/sok', '/forfattningar', '/forfattningar/{id}', '/forfattningar/{id}/innehall'], 'search, list, one statute and its content');
    assert.equal(fs.endpoints[0].params[0].name, 'text', 'the search takes text (the portal leaves the name out)');
    const bb = presets.find((p) => p.id === 'boverket-begreppsbanken');
    assert.ok(bb && bb.baseUrl === 'https://api.boverket.se/begrepp/v1' && bb.auth.type === 'none' && bb.headers.Accept === 'application/json' && bb.endpoints.length === 6, 'the concept bank, open, asked for JSON (else its lists come as plain text)');
    assert.equal(request.build(bb, bb.endpoints.find((e) => e.id === 'sok'), { sokText: 'allmän plats' }).url, 'https://api.boverket.se/begrepp/v1/sok/allm%C3%A4n%20plats', 'the search word in the path');
    // Lantmäteriet's own products ask for a credit, the statistical areas of SCB in the same service do not (P-2453).
    const lm = (id, collection) => { const p = presets.find((x) => x.id === id); const terms = connectors.termsOf(p, p.endpoints[0], p.licenses ? { [p.licenses.param]: collection } : {}); return [terms.license.name, terms.attribution]; };
    assert.deepEqual([lm('lantmateriet-direkt'), lm('lantmateriet-geodata', 'byggnader'), lm('lantmateriet-stac', 'byggnader'), lm('lantmateriet-geodata', 'statistisksmaortscb'), lm('lantmateriet-geodata', 'constructor')],
      [['CC BY 4.0', 'Ortnamn © Lantmäteriet'], ['CC BY 4.0', 'Byggnader © Lantmäteriet'], ['CC BY 4.0', 'Byggnader © Lantmäteriet'], ['CC0 1.0', 'Statistisk småort, Statistiska centralbyrån'], ['CC BY 4.0', '© Lantmäteriet']]);
    const ids = presets.map((p) => p.id);
    for (const id of ['scb-pxweb', 'scb-pxweb-v2', 'kolada', 'eurostat', 'socialstyrelsen', 'smhi-metobs', 'fhm-folkhalsodata', 'naturvardsregistret', 'luftkvalitet', 'lantmateriet-geodata', 'lantmateriet-direkt', 'boverket-energideklarationer', 'dataportal',
      'dst-statistikbanken', 'opendata-dk', 'ssb-statistikkbanken', 'ssb-pxweb-v2', 'fhi-statistikk', 'brreg-enhetsregisteret', 'kartverket-kommuneinfo', 'met-locationforecast', 'statfin', 'kuntien-avainluvut', 'sotkanet', 'prh-ytj', 'digitraffic-tiesaa', 'fmi-observations', 'avoindata-fi', 'hagstofa', 'vedur-observations', 'nordic-statistics', 'stat-greenland', 'hagstova-foroya', 'asub-aland']) assert.ok(ids.includes(id), 'preset ' + id);
    const byCountry = {}; for (const p of presets) byCountry[p.country] = (byCountry[p.country] || 0) + 1;
    for (const c of ['SE', 'DK', 'NO', 'FI', 'IS', 'FO', 'GL', 'AX', 'NORDIC', 'EU', 'INT']) assert.ok(byCountry[c] >= 1, 'presets for ' + c);
    const bad = schema.validate({ format: 'dataspatium-api/1', id: 'Bad Id', name: '', baseUrl: 'ftp://x', endpoints: [] });
    assert.ok(bad.some((e) => e.startsWith('id')) && bad.some((e) => e.startsWith('baseUrl')) && bad.some((e) => e.startsWith('name')), bad.join(' | '));
    const semantic = schema.validate({ format: 'dataspatium-api/1', id: 'ok-id', name: 'X', baseUrl: 'https://x', auth: { type: 'apiKey' }, endpoints: [{ id: 'a', name: 'A', pagination: { type: 'page' } }, { id: 'a', name: 'B' }] });
    assert.ok(semantic.some((e) => e.includes('auth.name')) && semantic.some((e) => e.includes('pagination.param')) && semantic.some((e) => e.includes('flera gånger')), semantic.join(' | '));
    const level2 = presets.filter((p) => p.level === 2).map((p) => p.id).sort();
    assert.deepEqual(level2, ['boverket-energideklarationer', 'lantmateriet-direkt', 'lantmateriet-ngp-detaljplan', 'lantmateriet-stac', 'trafikverket-nvdb']);
    return presets.length + ' presets';
  });

  test('api: the presets are read eight files at a time, once for calls at the same time, in the order one at a time gave', async (assert) => {
    const names = D.assets.names(connectors.PRESET_PREFIX).filter((n) => n.endsWith('.api.json'));
    // One at a time in the order of the names, as the presets were read before.
    const before = [];
    for (const name of names) { try { const obj = JSON.parse(await D.assets.loadText(name)); if (!schema.validate(obj).length) before.push(obj.id); } catch (_e) { /* left out */ } }
    assert.equal(before.length, names.length, 'every preset file is a valid configuration');
    assert.deepEqual((await connectors.loadPresets()).map((p) => p.id), before, 'the same ids in the same order');
    assert.ok((await connectors.loadPresets()) === (await connectors.loadPresets()), 'the app reads them once');
    // A reader of the test's own counts the reads and how many are on their way at once.
    /** @type {Map<string, number>} */ const reads = new Map();
    let now = 0;
    let most = 0;
    const loadText = async (name) => {
      reads.set(name, (reads.get(name) || 0) + 1);
      now += 1; most = Math.max(most, now);
      try { await wait(2); return await D.assets.loadText(name); } finally { now -= 1; }
    };
    const [a, b] = await Promise.all([connectors.loadPresets({ loadText }), connectors.loadPresets({ loadText })]);
    assert.ok(a === b, 'two calls at the same time get one list');
    assert.deepEqual(a.map((p) => p.id), before);
    assert.ok(a.every((p) => p.preset === true), 'each marked as a preset');
    assert.equal(reads.size, names.length, 'every file read');
    assert.deepEqual(Array.from(reads.values()).filter((n) => n !== 1), [], 'each file once');
    assert.equal(most, Math.min(8, names.length), 'never more than eight on their way at once');
    assert.ok((await connectors.loadPresets({ loadText })) === a && reads.size === names.length, 'a later call reads nothing again');
    // A file that cannot be read, and one that is no valid configuration, are left out as before, and the order stays.
    const broken = (name) => (name === names[0] ? Promise.reject(new Error('gone')) : name === names[1] ? Promise.resolve('{"id": "Bad Id"}') : D.assets.loadText(name));
    assert.deepEqual((await connectors.loadPresets({ loadText: broken })).map((p) => p.id), before.slice(2));
    return names.length + ' presets, ' + most + ' at a time';
  });

  test('api: a preset held back is offered nowhere, and the rest of the list stays (P-714, P-716)', async (assert) => {
    const held = (await connectors.loadPresets()).filter((p) => p.held);
    assert.deepEqual(held.map((p) => p.id + ':' + p.held).sort(), ['boverket-klimatlaster:terms', 'boverket-riksintressen:licence']);
    const listed = (await connectors.list()).map((c) => c.id);
    for (const p of held) assert.ok(!listed.includes(p.id) && (await connectors.get(p.id)) === null, p.id + ' is not offered');
    assert.ok(listed.includes('boverket-energideklarationer'), 'the others are');
    assert.ok(schema.validate(Object.assign({}, held[0], { preset: undefined, held: 'soon' })).some((e) => e.startsWith('held')), 'only the known reasons');
    return listed.length + ' offered';
  });

  test('api: a refusal keeps its words when bytes were asked for (P-2305)', async (assert) => {
    const realFetch = globalThis.fetch; const said = { code: 'conflict', reason: 'not_ready', message: 'Reading' };
    globalThis.fetch = (/** @type {any} */ input, /** @type {any} */ init) => (/^https:\/\/ord\.example\//.test(String(input)) ? Promise.resolve(String(input).endsWith('/ok') ? new Response(new Uint8Array([1, 2])) : new Response(JSON.stringify(said), { status: 409, headers: { 'Retry-After': '5' } })) : realFetch(input, init));
    try {
      const http = D.require('api/http'); const no = await http.request({ url: 'https://ord.example/no', responseType: 'arraybuffer' }); assert.ok(!no.ok); assert.deepEqual(JSON.parse(no.text), said);
      const yes = await http.request({ url: 'https://ord.example/ok', responseType: 'arraybuffer' }); assert.deepEqual([yes.buffer && yes.buffer.byteLength, yes.text], [2, '']);
    } finally { globalThis.fetch = realFetch; }
  });

  test('api: an answer that falls silent or breaks off after its headers ends with what to do, and a slow one that lives is read to its end', async (assert) => {
    const realFetch = globalThis.fetch; const http = D.require('api/http'); const t = D.require('ui/i18n').t; const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); let sent = 0;
    const word = new TextEncoder().encode('\uFEFFhej \u00e5');
    globalThis.fetch = /** @type {any} */ ((/** @type {any} */ input, /** @type {any} */ init) => {
      const url = String(input); if (!/^https:\/\/tyst\.example\//.test(url)) return realFetch(input, init); sent++;
      return Promise.resolve(new Response(new ReadableStream({ async start(c) {
        if (/slow/.test(url)) { for (const b of word) { await wait(250); c.enqueue(new Uint8Array([b])); } c.close(); return; }
        c.enqueue(word); await wait(30); if (/broken/.test(url)) c.error(new TypeError('network error'));
      } })));
    });
    const ask = (/** @type {string} */ path, /** @type {any} */ more = {}) => Promise.race([http.request(Object.assign({ url: 'https://tyst.example/' + path, silence: 1200 }, more)).then((/** @type {any} */ r) => r.text, (/** @type {any} */ err) => [err.kind, err.message]), wait(9000).then(() => 'waits for ever')]);
    try {
      const name = t('api.answer', { host: 'tyst.example' });
      assert.deepEqual(await ask('silent'), ['lost', t('downloads.err.silent', { name })]); assert.deepEqual(await ask('silent', { responseType: 'arraybuffer' }), ['lost', t('downloads.err.silent', { name })]);
      assert.deepEqual(await ask('broken', { method: 'POST', body: '{}' }), ['lost', t('downloads.err.broken', { name })]); assert.equal(sent, 3, 'none is sent twice: the service has had it');
      assert.equal(await ask('slow'), 'hej \u00e5', 'the signs are whole, without the mark of the order of bytes');
    } finally { globalThis.fetch = realFetch; }
    return 'ok';
  }, 60000);

  test('api: request builder handles path, query, repeat, querylines, templates and JSON bodies', (assert) => {
    const ep = {
      id: 'x', name: 'X', method: 'GET', path: '/data/{kpi}/year/{year}',
      params: [
        { name: 'kpi', in: 'path', type: 'string', required: true, raw: true },
        { name: 'year', in: 'path', type: 'multi' },
        { name: 'geo', in: 'query', type: 'multi', style: 'repeat' },
        { name: 'extra', in: 'query', type: 'querylines' },
        { name: 'q', in: 'template', type: 'string' },
        { name: 'query', in: 'query', type: 'string', hidden: true, template: 'title:"{q}"' },
        { name: 'size', in: 'query', type: 'number', default: 50, hidden: true },
        { name: 'flag', in: 'option', type: 'boolean', default: true },
      ],
    };
    const c = connector({ headers: { Accept: 'application/json' } });
    const values = request.normalizeParams(ep, { kpi: 'N01951,N01952', year: '2022, 2023', geo: ['SE', 'FI'], extra: 'sex=T\nage = TOTAL\nbroken', q: 'befolkning' });
    assert.deepEqual(values.year, ['2022', '2023']);
    assert.equal(values.size, 50);
    assert.equal(values.query, 'title:"befolkning"');
    const req = request.build(c, ep, values);
    const u = new URL(req.url);
    assert.equal(u.pathname, '/api/data/N01951,N01952/year/2022,2023');
    assert.deepEqual(u.searchParams.getAll('geo'), ['SE', 'FI']);
    assert.equal(u.searchParams.get('sex'), 'T'); assert.equal(u.searchParams.get('age'), 'TOTAL');
    assert.equal(u.searchParams.get('query'), 'title:"befolkning"');
    assert.equal(u.searchParams.get('size'), '50');
    assert.ok(!u.searchParams.has('q') && !u.searchParams.has('flag'), 'template and option params are not sent');
    assert.equal(req.options.flag, true);
    await0(() => request.normalizeParams(ep, {}), assert, 'Fyll i');
    const post = request.build(c, { id: 'p', name: 'P', method: 'POST', path: '/q', body: { query: [{ code: 'Region', selection: { values: '{regions}' } }], format: 'json-stat2' }, params: [{ name: 'regions', in: 'body', type: 'multi' }] }, { regions: ['0180', '1480'] });
    assert.deepEqual(JSON.parse(post.body).query[0].selection.values, ['0180', '1480']);
    assert.equal(post.headers['Content-Type'], 'application/json');
    const optional = request.build(c, { id: 'f', name: 'F', method: 'GET', path: '/{path}/', params: [{ name: 'path', in: 'path', type: 'string', raw: true }] }, {});
    assert.equal(optional.url, BASE + '/');
    assert.equal(request.datasetName(c, { id: 'x', name: 'X', dataset: { name: 'Kolada {kpi} {year}' } }, { kpi: 'N1' }, 'f'), 'Kolada N1');
  });
  function await0(fn, assert, pattern) { let msg = ''; try { fn(); } catch (err) { msg = err.message; } assert.ok(msg.includes(pattern), 'expected error containing ' + pattern + ', got: ' + msg); }

  test('api: JSON parser with path, explode, rename, convert and constants (Kolada, SMHI)', async (assert) => {
    const kolada = await parsers.parse(JSON.stringify(fx.koladaData), { format: 'json', path: 'values', explode: 'values', rename: { municipality: 'kommun_id', period: 'ar', gender: 'kon', value: 'varde' }, drop: ['isdeleted'] });
    assert.equal(kolada.rows.length, 9, 'three municipalities x three genders');
    assert.ok(kolada.columns.includes('kommun_id') && kolada.columns.includes('kon') && !kolada.columns.includes('isdeleted'), kolada.columns.join(','));
    const row = kolada.rows[0];
    assert.equal(row[kolada.columns.indexOf('kommun_id')], '0000');
    assert.equal(row[kolada.columns.indexOf('varde')], 10551707);
    const smhi = await parsers.parse(JSON.stringify(fx.smhiData), { format: 'json', path: 'value', constants: { station: 'station.name', station_id: 'station.key', enhet: 'parameter.unit' }, convert: { date: 'epoch-ms' }, rename: { date: 'tid', value: 'varde', quality: 'kvalitet' } });
    assert.deepEqual(smhi.columns.slice(0, 3), ['station', 'station_id', 'enhet']);
    assert.equal(smhi.rows[0][0], 'Stockholm-Observatoriekullen A');
    assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(smhi.rows[0][smhi.columns.indexOf('tid')])), 'epoch converted: ' + smhi.rows[0][smhi.columns.indexOf('tid')]);
    const auto = await parsers.parse(JSON.stringify(fx.scb1Root), { format: 'json' });
    assert.deepEqual(auto.columns, ['id', 'type', 'text']);
    assert.equal(auto.rows[2][0], 'BE');
  });

  test('api: JSON-stat 2 to table (SCB array values, Eurostat object values, dimensions)', (assert) => {
    const scb = jsonstat.toTable(fx.scb1Data);
    assert.deepEqual(scb.columns, ['region_kod', 'region', 'år', 'Folkmängd']);
    assert.equal(scb.rows.length, 4);
    assert.deepEqual(scb.rows[0], ['0180', 'Stockholm', '2023', 988943]);
    assert.deepEqual(scb.rows[3], ['1480', 'Göteborg', '2024', 608993]);
    assert.equal(scb.types.region_kod, 'text'); assert.equal(scb.types['Folkmängd'], 'number');
    const narrow = jsonstat.toTable(fx.scb1Data, { metricWide: false, codes: 'label' });
    assert.deepEqual(narrow.columns, ['region', 'tabellinnehåll', 'år', 'varde']);
    const es = jsonstat.toTable(fx.eurostat);
    assert.ok(es.columns.includes('Time') && es.columns.includes('varde'), es.columns.join(','));
    assert.equal(es.rows.length, 4);
    assert.equal(es.rows[2][es.columns.indexOf('varde')], 10551707);
    assert.equal(es.rows[0][es.columns.indexOf('Geopolitical entity (reporting)')], 'Sweden');
    const dims = jsonstat.dimensions(fx.scb2Meta);
    assert.equal(dims.length, 6);
    assert.ok(dims[0].code === 'Region' && dims[0].values.length === 3 && dims[0].values[0].text === 'Riket');
    assert.ok(dims.find((d) => d.code === 'Tid').time && dims.find((d) => d.code === 'ContentsCode').metric);
  });

  test('api: geojson, entryscape, xml and csv parsers', async (assert) => {
    const geo = await parsers.parse(JSON.stringify(fx.nvGeojson), { format: 'geojson' }, { options: { geometry: false } });
    assert.equal(geo.rows.length, 2);
    assert.ok(geo.columns.includes('NAMN') && geo.columns.includes('SKYDDSTYP') && !geo.columns.includes('geometri'), geo.columns.join(','));
    const points = await parsers.parse(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'p1', geometry: { type: 'Point', coordinates: [17.38, 58.8] }, properties: { label: 'Aspvreten' } }] }), { format: 'geojson' }, { options: { geometry: false } });
    assert.deepEqual(points.columns, ['id', 'label', 'longitud', 'latitud']);
    assert.deepEqual(points.rows[0], ['p1', 'Aspvreten', 17.38, 58.8]);
    const geo2 = await parsers.parse(JSON.stringify(fx.nvGeojson), { format: 'geojson' }, { options: { geometry: true } });
    assert.ok(geo2.columns.includes('geometri') && String(geo2.rows[0][geo2.columns.indexOf('geometri')]).startsWith('{"type"'));
    const items = await parsers.parse(JSON.stringify(fx.lmItems), { format: 'geojson', options: { geometry: false }, drop: ['links'] });
    assert.ok(items.columns.includes('asset_data') && String(items.rows[0][items.columns.indexOf('asset_data')]).startsWith('https://'), items.columns.join(','));
    const dp = await parsers.parse(JSON.stringify(fx.dataportal), { format: 'entryscape' });
    assert.equal(dp.rows.length, 1);
    const r = Object.fromEntries(dp.columns.map((c, i) => [c, dp.rows[0][i]]));
    assert.ok(typeof r.titel === 'string' && /befolkning/i.test(r.titel), 'title: ' + r.titel);
    assert.ok(String(r.sida).startsWith('https://www.dataportal.se/datasets/'), r.sida);
    assert.ok(r.utgivare && r.distributioner >= 1, JSON.stringify(r));
    const xml = await parsers.parse('<rows><row id="1"><name>Alfa</name><v>2</v></row><row id="2"><name>Beta</name><v>3</v></row></rows>', { format: 'xml', recordTag: 'row' });
    assert.deepEqual(xml.columns, ['@id', 'name', 'v']); assert.equal(xml.rows[1][1], 'Beta');
    const csv = await parsers.parse(fx.smhiArchiveCsv, { format: 'csv', options: { delimiter: ';', skipUntil: 'Datum;', decimal: 'point' } });
    assert.equal(csv.columns[0], 'Datum'); assert.equal(csv.rows.length, 3); assert.equal(csv.rows[0][2], '-3.2');
  });

  test('api: pagination strategies, rate limit and truncation against a mocked service', async (assert) => {
    const pages = { page: 3, offset: 25 };
    serve('tests/api/page', (u) => { const p = Number(u.searchParams.get('page') || 1); return { items: p <= pages.page ? [{ p, i: 1 }, { p, i: 2 }] : [], meta: { totalPages: pages.page } }; });
    serve('tests/api/offset', (u) => { const o = Number(u.searchParams.get('startIndex') || 0); const n = Math.min(10, pages.offset - o); return { type: 'FeatureCollection', numberMatched: pages.offset, features: Array.from({ length: Math.max(0, n) }, (_, i) => ({ type: 'Feature', properties: { n: o + i } })) }; });
    serve('tests/api/next', (u) => { const p = Number(u.searchParams.get('p') || 1); return { values: [{ p }], next_url: p < 3 ? BASE + '/next?p=' + (p + 1) : null }; });
    serve('tests/api/links', (u) => { const p = Number(u.searchParams.get('p') || 1); return { features: [{ type: 'Feature', properties: { p } }], links: p < 2 ? [{ rel: 'next', href: BASE + '/links?p=' + (p + 1) }] : [] }; });
    const c = connector({
      rateLimit: { requests: 2, perSeconds: 0.3 },
      endpoints: [
        { id: 'page', name: 'Page', method: 'GET', path: '/page', pagination: { type: 'page', param: 'page', start: 1, totalPagesPath: 'meta.totalPages' }, response: { format: 'json', path: 'items' } },
        { id: 'offset', name: 'Offset', method: 'GET', path: '/offset', pagination: { type: 'offset', param: 'startIndex', sizeParam: 'count', size: 10, totalPath: 'numberMatched' }, response: { format: 'geojson' } },
        { id: 'next', name: 'Next', method: 'GET', path: '/next', pagination: { type: 'next-url', path: 'next_url' }, response: { format: 'json', path: 'values' } },
        { id: 'links', name: 'Links', method: 'GET', path: '/links', pagination: { type: 'link-rel', path: 'links', rel: 'next' }, response: { format: 'geojson', options: { geometry: false } } },
      ],
    });
    const t0 = performance.now();
    const page = await runner.fetchTable(c, c.endpoints[0], {});
    assert.equal(page.rows.length, 6); assert.equal(page.meta.pages, 3);
    assert.ok(performance.now() - t0 >= 250, 'rate limit of 2 per 300 ms delayed the third page: ' + Math.round(performance.now() - t0) + ' ms');
    const offset = await runner.fetchTable(c, c.endpoints[1], {});
    assert.equal(offset.rows.length, 25); assert.equal(offset.meta.pages, 3);
    assert.equal(offset.rows[24][offset.columns.indexOf('n')], 24);
    const next = await runner.fetchTable(c, c.endpoints[2], {});
    assert.deepEqual(next.rows.map((r) => r[0]), [1, 2, 3]);
    const links = await runner.fetchTable(c, c.endpoints[3], {});
    assert.equal(links.rows.length, 2);
    const truncated = await runner.fetchTable(c, c.endpoints[2], {}, { maxPages: 2 });
    assert.equal(truncated.rows.length, 2); assert.ok(truncated.meta.truncated, 'truncated flag');
    const first = await runner.fetchTable(c, c.endpoints[2], {}, { firstPageOnly: true });
    assert.equal(first.meta.pages, 1);
    assert.equal(http.linkHeader('<https://x/a?page=2>; rel="next", <https://x/a?page=9>; rel="last"', 'next'), 'https://x/a?page=2');
    const progress = [];
    await runner.fetchTable(c, c.endpoints[2], {}, { onProgress: (p) => progress.push(p.pages) });
    assert.deepEqual(progress, [1, 2, 3]);
    // A WFS that reads count as the end of the page (Naturvårdsregistret): features startIndex to count - 1, none when count is
    // not above startIndex. With sizeEnd every page asks for its own end; without it the second page came back empty.
    serve('tests/api/endcount', (u) => { const o = Number(u.searchParams.get('startIndex') || 0); const end = Math.min(25, Number(u.searchParams.get('count'))); return { type: 'FeatureCollection', features: Array.from({ length: Math.max(0, end - o) }, (_, i) => ({ type: 'Feature', properties: { n: o + i } })) }; });
    const endPaging = (sizeEnd) => ({ id: 'end', name: 'End', method: 'GET', path: '/endcount', pagination: Object.assign({ type: 'offset', param: 'startIndex', sizeParam: 'count', size: 10 }, sizeEnd ? { sizeEnd: true } : {}), response: { format: 'geojson' } });
    const ended = await runner.fetchTable(c, endPaging(true), {});
    assert.deepEqual(ended.rows.map((r) => r[ended.columns.indexOf('n')]), Array.from({ length: 25 }, (_, i) => i), 'every feature once, in order');
    assert.deepEqual(ended.meta.requests.map((r) => new URL(r.url).searchParams.get('count')), ['10', '20', '30'], 'the end of each page');
    assert.equal((await runner.fetchTable(c, endPaging(false), {})).rows.length, 10, 'read as a size, only the first page');
    assert.deepEqual(schema.validate(connector({ endpoints: [endPaging(true)] })), [], 'sizeEnd is in the schema');
    // A layer of heavy polygons answers 500 to a page above 30 features (Skogsstyrelsen's ArcGIS): with shrink the page is asked
    // for again a quarter as large, once each size and not repeated at the same size, and the following pages keep it.
    const asked = [];
    D.net.virtual('tests/api/heavy', (url) => {
      const u = new URL(url); const o = Number(u.searchParams.get('resultOffset')); const n = Number(u.searchParams.get('resultRecordCount'));
      asked.push(n);
      if (n > 30) return Promise.resolve({ kind: 'text', status: 500, data: '<html><title>Error: Error performing query operation</title></html>' });
      return Promise.resolve({ kind: 'text', data: JSON.stringify({ type: 'FeatureCollection', features: Array.from({ length: Math.max(0, Math.min(n, 70 - o)) }, (_, i) => ({ type: 'Feature', properties: { n: o + i } })) }) });
    });
    const heavy = (shrink) => ({ id: 'heavy', name: 'Heavy', method: 'GET', path: '/heavy', pagination: Object.assign({ type: 'offset', param: 'resultOffset', sizeParam: 'resultRecordCount', size: 1000 }, shrink ? { shrink: true } : {}), response: { format: 'geojson', errorPath: 'error' } });
    const shrunk = await runner.fetchTable(c, heavy(true), {});
    assert.deepEqual(shrunk.rows.map((r) => r[shrunk.columns.indexOf('n')]), Array.from({ length: 70 }, (_, i) => i), 'every feature once, in order');
    assert.deepEqual(asked, [1000, 250, 63, 16, 16, 16, 16, 16], 'a quarter each time, once each, then pages of the smaller size');
    assert.equal(shrunk.meta.pages, 5, 'the refused pages are not counted');
    asked.length = 0;
    let refused = '';
    try { await runner.fetchTable(c, heavy(false), {}, { maxPages: 1 }); } catch (err) { refused = err.message; }
    assert.ok(/500/.test(refused) && asked.length === 3 && asked.every((n) => n === 1000), 'without shrink the 500 stands, after the two retries of a GET: ' + asked.join(','));
    D.net.unvirtual('tests/api/heavy');
    assert.deepEqual(schema.validate(connector({ endpoints: [heavy(true)] })), [], 'shrink is in the schema');
    return `${served.length} mocked requests`;
  });

  test('api: http errors are explained in Swedish; aborts are reported', async (assert) => {
    serve('tests/api/fail', () => { throw new Error('nope'); });
    const c = connector({ endpoints: [{ id: 'fail', name: 'Fail', method: 'GET', path: '/fail', response: { format: 'json' } }] });
    let message = '';
    try { await runner.fetchTable(c, c.endpoints[0], {}); } catch (err) { message = err.message; }
    assert.ok(message.includes('404') || message.includes('Hittades inte'), message);
    assert.ok(http.describeStatus(429).includes('För många anrop'));
    const ctrl = new AbortController();
    serve('tests/api/slow', () => ({ values: [1] }));
    ctrl.abort();
    let kind = '';
    try { await runner.fetchTable(c, { id: 's', name: 'S', method: 'GET', path: '/slow', response: { format: 'json' } }, {}, { signal: ctrl.signal }); } catch (err) { kind = err.kind; }
    assert.equal(kind, 'aborted');
  });

  test('api: a source marked as out of the browser\'s reach names the bridge and its host when the browser is refused', async (assert) => {
    // The browser's fetch fails as it does for a missing CORS header, without any network.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => (/^https:\/\/nocors\.example\//.test(String(input)) ? Promise.reject(new TypeError('Failed to fetch')) : realFetch(input, init));
    const ep = { id: 'x', name: 'X', method: 'GET', path: '/x', response: { format: 'json' } };
    const fail = async (c, run) => { try { await run(c); } catch (err) { return err; } throw new Error('expected an error'); };
    try {
      const marked = connector({ id: 'nocors-test', baseUrl: 'https://nocors.example/api', cors: { file: false, web: false }, endpoints: [ep] });
      const e1 = await fail(marked, (c) => runner.fetchTable(c, ep, {}));
      assert.equal(e1.message, t('api.err.nocors', { host: 'nocors.example' }), 'the runner: ' + e1.message);
      assert.ok(e1.code === 'cors' && e1.kind === 'network', 'a network error with the code cors');
      assert.ok(/--allow-host nocors\.example/.test(e1.message), 'the bridge is started with the host');
      // A family's own requests (PxWeb, Statbank, FHI, Socialstyrelsen) say the same.
      const e2 = await fail(marked, (c) => D.require('api/families/common').getJson(c, 'https://nocors.example/api/x'));
      assert.equal(e2.message, e1.message, 'a family');
      // Marked for one side only: what works elsewhere comes first, then the bridge.
      const here = D.require('api/reach').mode();
      const one = connector({ id: 'nocors-one', baseUrl: 'https://nocors.example/api', cors: { [here]: false }, endpoints: [ep] });
      const e3 = await fail(one, (c) => runner.fetchTable(c, ep, {}));
      assert.ok(e3.message.startsWith(D.require('api/reach').hint(here === 'file' ? 'web' : 'file')) && e3.message.endsWith(e1.message), e3.message);
      // An unmarked source keeps the general text: no network, or no CORS.
      const plain = connector({ id: 'nocors-plain', baseUrl: 'https://nocors.example/api', endpoints: [ep] });
      const e4 = await fail(plain, (c) => runner.fetchTable(c, ep, {}));
      assert.equal(e4.message, t('api.err.network', { host: 'nocors.example' }));
      assert.ok(e4.code === undefined, 'no code');
      return e1.message;
    } finally { globalThis.fetch = realFetch; }
  });

  test('api: the key goes with the next page only to the server it belongs to', async (assert) => {
    const real = http.request; const sent = [];
    const pages = { 'https://har.example/a': 'https://har.example/b', 'https://har.example/b': 'http://har.example/c', 'https://har.example/c': 'https://annan.example/d', 'https://annan.example/d': 'https://har.example.annan.example/e' };
    const run = async (id, authSpec, values, pagination, answer) => {
      sent.length = 0; secrets.set(id, values);
      http.request = async (req) => { sent.push([req.url, (req.headers && (req.headers['X-Key'] || req.headers.Authorization)) || '']); return answer(req.url); };
      const c = connector({ id, baseUrl: 'https://har.example', auth: authSpec, endpoints: [{ id: 'a', name: 'A', method: 'GET', path: '/a', pagination, response: { format: 'json', path: 'v' } }] });
      try { return (await runner.fetchTable(c, c.endpoints[0], {})).rows.length; } finally { http.request = real; await secrets.forget(id); }
    };
    const reply = (url, body, headers = {}) => ({ ok: true, status: 200, url, ms: 1, text: JSON.stringify(body), headers: new Headers(headers) });
    const bare = (url) => url.split('?')[0];
    const key = { type: 'apiKey', in: 'header', name: 'X-Key' };
    const expected = [['https://har.example/a', 'k1'], ['https://har.example/b', 'k1'], ['https://har.example/c', 'k1'], ['https://annan.example/d', ''], ['https://har.example.annan.example/e', '']];
    assert.equal(await run('next-key', key, { apiKey: 'k1' }, { type: 'next-url', path: 'next' }, (url) => reply(url, { v: [{ n: 1 }], next: pages[url] || null })), 5, 'every page is read');
    assert.deepEqual(sent, expected);
    await run('link-key', key, { apiKey: 'k1' }, { type: 'link-header' }, (url) => reply(url, { v: [{ n: 1 }] }, pages[url] ? { Link: `<${pages[url]}>; rel="next"` } : {}));
    assert.deepEqual(sent, expected, 'by the Link header');
    await run('rel-token', { type: 'bearer' }, { token: 't1' }, { type: 'link-rel', path: 'links' }, (url) => reply(url, { v: [{ n: 1 }], links: pages[url] ? [{ rel: 'next', href: pages[url] }] : [] }));
    assert.deepEqual(sent, expected.map(([u, k]) => [u, k ? 'Bearer t1' : '']), 'by a list of links, with a token');
    await run('query-key', { type: 'apiKey', in: 'query', name: 'nyckel' }, { apiKey: 'k1' }, { type: 'next-url', path: 'next' }, (url) => reply(url, { v: [{ n: 1 }], next: pages[bare(url)] || null }));
    assert.deepEqual(sent.map(([u]) => u.includes('k1')), [true, true, true, false, false], 'in the address');
    return 'ok';
  });

  test('api: secrets in session, encrypted persistence, lock and unlock', async (assert) => {
    const id = 'test-secret-connector';
    await secrets.clearPersisted();
    secrets.set(id, { apiKey: 'abc123456' });
    assert.deepEqual(secrets.get(id), { apiKey: 'abc123456' });
    assert.equal(secrets.mask('https://x/?key=abc123456&a=1', id), 'https://x/?key=•••&a=1');
    await secrets.persist(id, { apiKey: 'abc123456' }, 'hemlig lösenfras');
    assert.ok(await secrets.isPersisted(id));
    const stored = await D.require('platform/storage/idb').getSetting('api:secret:' + id, null);
    assert.ok(stored && stored.data && !JSON.stringify(stored).includes('abc123456'), 'stored encrypted');
    secrets.lock();
    assert.equal(secrets.get(id), null);
    let failed = '';
    try { await secrets.unlock('fel fras'); } catch (err) { failed = err.message; }
    assert.ok(failed.includes('Fel lösenfras'), failed);
    assert.equal(await secrets.unlock('hemlig lösenfras'), 1);
    assert.deepEqual(secrets.get(id), { apiKey: 'abc123456' });
    let other = '';
    try { await secrets.persist('x2', { apiKey: 'zzz' }, 'annan fras'); } catch (err) { other = err.message; }
    assert.ok(other.includes('samma lösenfras'), other);
    await secrets.forget(id);
    assert.ok(!(await secrets.isPersisted(id)));
    await secrets.clearPersisted();
  });

  test('api: a new passphrase is written twice, and Enter goes on and presses OK (G551)', async (assert) => {
    D.require('ui/components');
    const overlays = D.require('ui/overlays');
    const wait = () => new Promise((resolve) => setTimeout(resolve, 30));
    const enter = (/** @type {any} */ el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const fields = () => { const dlg = Array.from(document.querySelectorAll('dialog[open]')).pop(); return [dlg.querySelector('[data-passphrase]'), dlg.querySelector('[data-passphrase-again]')].map((x) => /** @type {any} */ (x)); };
    await secrets.clearPersisted();
    assert.equal(await secrets.isNew(), true, 'no passphrase chosen yet');
    let done = false;
    const asked = overlays.dialog.passphrase('Prov', { fresh: await secrets.isNew() }); asked.then(() => { done = true; });
    await wait();
    const [first, again] = fields();
    assert.ok(first && again && [first, again].every((el) => el.querySelector('input').type === 'password'), 'two fields, both hidden');
    first.value = 'kort'; again.value = 'kort'; enter(again); await wait();
    assert.ok(!done && first.error === t('api.err.passphrase.short'), 'too short is said in the dialog');
    first.value = 'hemlig lösenfras'; again.value = 'hemlig lösenfros'; enter(again); await wait();
    assert.ok(!done && !first.error && again.error === t('api.err.passphrase.differ'), 'a slip is said, not kept');
    again.value = ''; enter(first); await wait();
    assert.ok(!done && again.contains(document.activeElement), 'Enter in the first goes on to the second');
    again.value = 'hemlig lösenfras'; enter(again);
    assert.equal(await asked, 'hemlig lösenfras'); assert.equal(first.value + again.value, '', 'nothing is left in the fields');
    await secrets.persist('test-twice', { apiKey: 'abc123456' }, 'hemlig lösenfras');
    assert.equal(await secrets.isNew(), false);
    const unlocking = overlays.dialog.passphrase('Prov'); await wait();
    const [one, none] = fields(); assert.ok(one && !none, 'a passphrase that exists is asked for once');
    one.value = 'hemlig lösenfras'; enter(one);
    assert.equal(await unlocking, 'hemlig lösenfras');
    await secrets.forget('test-twice'); await secrets.clearPersisted();
    return 'ok';
  });

  test('api: auth applies API keys, basic, bearer and OAuth2 client credentials (cached token)', async (assert) => {
    let tokenCalls = 0;
    serve('tests/api/token', () => { tokenCalls++; return { access_token: 'tok-' + tokenCalls, expires_in: 3600, token_type: 'Bearer' }; });
    const req = { url: BASE + '/x?a=1', method: 'GET', headers: {} };
    const key = connector({ id: 'auth-key', auth: { type: 'apiKey', in: 'header', name: 'X-Key' } });
    let missing = '';
    try { await auth.apply(key, req); } catch (err) { missing = err.message; }
    assert.ok(missing === D.t('api.err.key.first', { name: key.name }), missing);
    secrets.set('auth-key', { apiKey: 'k1' });
    assert.equal((await auth.apply(key, req)).headers['X-Key'], 'k1');
    const keyQ = connector({ id: 'auth-q', auth: { type: 'apiKey', in: 'query', name: 'api_key', prefix: 'p-' } });
    secrets.set('auth-q', { apiKey: 'k2' });
    assert.ok((await auth.apply(keyQ, req)).url.endsWith('&api_key=p-k2'));
    const basic = connector({ id: 'auth-b', auth: { type: 'basic' } });
    secrets.set('auth-b', { username: 'anna', password: 'pw' });
    assert.equal((await auth.apply(basic, req)).headers.Authorization, 'Basic ' + btoa('anna:pw'));
    const bearer = connector({ id: 'auth-t', auth: { type: 'bearer' } });
    secrets.set('auth-t', { token: 'T' });
    assert.equal((await auth.apply(bearer, req)).headers.Authorization, 'Bearer T');
    const oauth = connector({ id: 'auth-o', auth: { type: 'oauth2_client_credentials', tokenUrl: BASE + '/token' } });
    secrets.set('auth-o', { clientId: 'cid', clientSecret: 'sec' });
    assert.equal((await auth.apply(oauth, req)).headers.Authorization, 'Bearer tok-1');
    assert.equal((await auth.apply(oauth, req)).headers.Authorization, 'Bearer tok-1');
    assert.equal(tokenCalls, 1, 'token cached');
    assert.ok(served.some((u) => u.endsWith('/token')), 'token endpoint called');
    assert.deepEqual(auth.requiredFields({ type: 'oauth2_client_credentials' }).map((f) => f.key), ['clientId', 'clientSecret']);
    for (const id of ['auth-key', 'auth-q', 'auth-b', 'auth-t', 'auth-o']) await secrets.forget(id);
  });

  test('api: PxWeb family builds v1 queries and v2 URLs, counts cells and splits large selections', async (assert) => {
    const meta = pxweb.normalizeV1(fx.scb1Table);
    assert.equal(meta.title.slice(0, 10), 'Folkmängde');
    const region = meta.variables.find((v) => v.code === 'Region');
    assert.ok(region && region.values.length === 4 && region.values[0].code === '00', JSON.stringify(region && region.values[0]));
    const tid = meta.variables.find((v) => v.time);
    assert.ok(tid, 'time variable');
    const sel = { Region: { filter: 'item', values: ['0180', '1480'] }, ContentsCode: { filter: 'item', values: ['BE0101N1'] }, [tid.code]: { filter: 'top', n: 2 } };
    const q = pxweb.buildQuery(meta.variables, sel);
    assert.equal(q.response.format, 'json-stat2');
    const byCode = Object.fromEntries(q.query.map((x) => [x.code, x.selection]));
    assert.deepEqual(byCode.Region, { filter: 'item', values: ['0180', '1480'] });
    assert.deepEqual(byCode[tid.code], { filter: 'top', values: ['2'] });
    for (const v of meta.variables) if (!v.elimination && !sel[v.code]) assert.deepEqual(byCode[v.code], { filter: 'all', values: ['*'] }, 'mandatory ' + v.code + ' selects all');
    // J96: a required variable with nothing chosen is told of, and not read as everything.
    await D.ensure(['sources'], () => D.require('ui/api/variable-picker')); const picker = /** @type {any} */ (document.createElement('dm-variable-picker')); document.body.appendChild(picker);
    try {
      picker.variables = [{ code: 'R', text: 'region', values: [{ code: '1', text: 'A' }], elimination: false }, { code: 'K', text: 'kön', values: [{ code: '1', text: 'B' }], elimination: true }];
      assert.equal(picker.missing.length, 0, 'everything chosen from the start');
      picker.setSelection(picker.variables[0], { filter: 'none' });
      assert.deepEqual(picker.missing.map((v) => v.text), ['region'], 'the one that may not be left out');
    } finally { picker.remove(); }
    const metaV2 = pxweb.normalizeV2(fx.scb2Meta);
    assert.equal(metaV2.variables.length, 6);
    const c2 = connector({ id: 'scb2', baseUrl: 'https://api.scb.se/OV0104/v2beta/api/v2', family: { type: 'pxweb', version: 2, lang: 'sv', maxCells: 150000 } });
    const built = pxweb.buildV2(c2, 'TAB638', metaV2.variables, { Region: { filter: 'item', values: ['0180'] }, Tid: { filter: 'top', n: 3 }, ContentsCode: { filter: 'all' }, Civilstand: { filter: 'none' }, Alder: { filter: 'none' }, Kon: { filter: 'none' } });
    const u = new URL(built.url);
    assert.equal(u.searchParams.get('valueCodes[Region]'), '0180');
    assert.equal(u.searchParams.get('valueCodes[Tid]'), 'TOP(3)');
    assert.equal(u.searchParams.get('valueCodes[ContentsCode]'), '*');
    assert.equal(u.searchParams.get('outputFormat'), 'json-stat2');
    assert.ok(built.body.selection.some((s) => s.variableCode === 'Region'));
    const vars = [{ code: 'A', text: 'A', values: Array.from({ length: 300 }, (_, i) => ({ code: String(i), text: String(i) })), elimination: false }, { code: 'B', text: 'B', values: Array.from({ length: 1000 }, (_, i) => ({ code: String(i), text: String(i) })), elimination: false }];
    assert.equal(pxweb.cellCount(vars, { A: { filter: 'all' }, B: { filter: 'all' } }), 300000);
    const chunks = pxweb.chunk(vars, { A: { filter: 'all' }, B: { filter: 'all' } }, 150000);
    assert.equal(chunks.length, 2);
    assert.ok(chunks.every((ch) => pxweb.cellCount(vars, ch) <= 150000), 'each chunk within the limit');
    assert.equal(chunks.reduce((s, ch) => s + ch.B.values.length, 0), 1000, 'chunks cover every value');
    // v1 end to end against the mocked service
    serve('tests/api/px/BE/BE0101/BE0101A/BefolkningNy', () => fx.scb1Data);
    serve('tests/api/px/BE/BE0101/BE0101A', () => fx.scb1Folder);
    const c1 = connector({ id: 'px1', baseUrl: BASE + '/px', family: { type: 'pxweb', version: 1 } });
    const folder = await pxweb.listFolder(c1, ['BE', 'BE0101', 'BE0101A']);
    assert.equal(folder.length, 3); assert.equal(folder[0].type, 'table');
    // A v1 body goes under a form type: no CORS preflight, which v1 servers answer without the headers (ÅSUB refuses it), and
    // no firewall that refuses JSON under text/plain (ÅSUB's Threat Protection).
    const realRequest = http.request; const sent = [];
    http.request = (req) => { sent.push(req); return realRequest(req); };
    let table;
    try { table = await pxweb.fetchData(c1, { path: ['BE', 'BE0101', 'BE0101A', 'BefolkningNy'], title: 'Test' }, meta.variables, sel); } finally { http.request = realRequest; }
    const post = sent.find((r) => r.method === 'POST');
    assert.equal(post && post.headers['Content-Type'], 'application/x-www-form-urlencoded;charset=UTF-8', 'the body type of a v1 query');
    assert.deepEqual(JSON.parse(post.body).query, q.query, 'the body is the query as JSON');
    assert.equal(table.rows.length, 4); assert.equal(table.meta.pages, 1);
    assert.ok(served.some((url) => url.endsWith('/px/BE/BE0101/BE0101A/BefolkningNy')));
  });

  test('api: Socialstyrelsen family builds result paths and joins value texts over pages', async (assert) => {
    const base = 'tests/api/sos';
    serve(base, () => fx.sosRoot);
    serve(base + '/dodsorsaker', () => fx.sosVars);
    serve(base + '/dodsorsaker/region', () => fx.sosRegion);
    serve(base + '/dodsorsaker/alder', () => [{ id: 1, text: '0-4' }, { id: 2, text: '5-9' }]);
    serve(base + '/dodsorsaker/kon', () => [{ id: 1, text: 'Män' }, { id: 2, text: 'Kvinnor' }]);
    serve(base + '/dodsorsaker/matt', () => fx.sosMatt);
    serve(base + '/dodsorsaker/diagnos', () => [{ id: '01', text: 'Vissa infektionssjukdomar' }]);
    serve(base + '/dodsorsaker/ar', () => fx.sosAr);
    serve(base + '/dodsorsaker/resultat/region/0/matt/1/ar/2023', (u) => Object.assign({}, fx.sosRes, { sida: Number(u.searchParams.get('sida') || 1), sidor: 2 }));
    const c = connector({ id: 'sos-test', baseUrl: BASE + '/sos', family: { type: 'socialstyrelsen' } });
    const subjects = await sos.subjects(c);
    assert.ok(subjects.some((s) => s.id === 'dodsorsaker'));
    const vars = await sos.variables(c, 'dodsorsaker');
    assert.ok(vars.length >= 5 && vars.find((v) => v.code === 'ar').time && vars.find((v) => v.code === 'region').values[0].kod === '00', JSON.stringify(vars.map((v) => v.code)));
    const selection = { matt: { filter: 'item', values: ['1'] }, region: { filter: 'item', values: ['0'] }, ar: { filter: 'item', values: ['2023'] } };
    assert.equal(sos.buildPath('dodsorsaker', vars, selection), '/dodsorsaker/resultat/region/0/matt/1/ar/2023', 'variables in the order the service lists them');
    const table = await sos.fetchData(c, 'dodsorsaker', vars, selection);
    assert.equal(table.rows.length, 12, 'two pages of six rows');
    assert.equal(table.meta.pages, 2);
    const r = Object.fromEntries(table.columns.map((col, i) => [col, table.rows[0][i]]));
    assert.equal(r['Region'], 'Riket'); assert.equal(r['Region_kod'], '00'); assert.equal(r['Mått'], 'Antal döda'); assert.equal(r.varde, 6); assert.equal(r.ar, 2023);
  });

  test('api: JSON-stat 1.x from Statistics Denmark converts to a table', (assert) => {
    const t1 = jsonstat.toTable(fx.dstData);
    assert.equal(t1.rows.length, 12, '2 regions x 3 sexes x 2 quarters');
    assert.ok(t1.columns.includes('region_kod') && t1.columns.includes('region') && t1.columns.includes('sex') && t1.columns.includes('time'), t1.columns.join(','));
    assert.ok(t1.columns.includes('Population at the first day of the quarter'), 'the metric becomes a value column');
    const first = t1.rows[0];
    assert.equal(first[t1.columns.indexOf('region')], 'All Denmark');
    assert.equal(typeof first[t1.columns.indexOf('Population at the first day of the quarter')], 'number');
    assert.equal(t1.meta.cells, 12);
    const dims = jsonstat.dimensions(jsonstat.pickDataset(fx.dstData));
    assert.deepEqual(dims.map((d) => d.code), ['OMRÅDE', 'KØN', 'ContentsCode', 'Tid']);
    assert.ok(dims[3].time && dims[2].metric, 'roles lifted from dimension.role');
  });

  test('api: Statistics Denmark family browses subjects and tables, normalises tableinfo and fetches data', async (assert) => {
    const statbank = D.require('api/families/statbank');
    serve('tests/api/dst/subjects', () => fx.dstSubjects);
    serve('tests/api/dst/subjects/3401', () => fx.dstSubject3401);
    serve('tests/api/dst/tableinfo/FOLK1A', () => fx.dstTableinfo);
    serve('tests/api/dst/data/FOLK1A/JSONSTAT', () => fx.dstData);
    const c = connector({ id: 'dst', baseUrl: BASE + '/dst', family: { type: 'statbank', lang: 'da', langs: ['da', 'en'], maxCells: 100000 } });
    assert.equal(statbank.version(c), 1);
    assert.equal(statbank.lang(c), 'sv' === D.require('ui/i18n').language() ? 'da' : statbank.lang(c), 'Swedish UI falls back to the service default');
    const root = await statbank.listFolder(c, []);
    assert.equal(root.length, 3); assert.equal(root[0].type, 'folder'); assert.equal(root[0].text, 'People');
    const sub = await statbank.listFolder(c, ['3401']);
    assert.ok(sub.some((e) => e.type === 'folder') && sub.some((e) => e.type === 'table' && e.id === 'FOLK1A'), 'sub-subjects and tables');
    assert.ok(served.some((u) => u.includes('/dst/subjects/3401?lang=da&includeTables=true')), 'includeTables requested');
    const meta = await statbank.tableMetaV1(c, ['3401', 'FOLK1A']);
    assert.equal(meta.title.slice(0, 7), 'FOLK1A:');
    assert.deepEqual(meta.variables.map((v) => v.code), ['OMRÅDE', 'KØN', 'Tid']);
    assert.ok(meta.variables[0].elimination && !meta.variables[2].elimination && meta.variables[2].time, 'elimination and time flags');
    const sel = { 'OMRÅDE': { filter: 'item', values: ['000', '101'] }, 'KØN': { filter: 'all' }, Tid: { filter: 'top', n: 2 } };
    const built = statbank.buildRequest(c, 'FOLK1A', meta.variables, sel);
    const u = new URL(built.url);
    assert.equal(u.searchParams.get('OMRÅDE'), '000,101');
    assert.equal(u.searchParams.get('KØN'), '*');
    assert.equal(u.searchParams.get('Tid'), meta.variables[2].values.slice(-2).map((x) => x.code).join(','), 'top n picks the last codes');
    assert.equal(u.searchParams.get('lang'), 'da');
    assert.equal(built.body.table, 'FOLK1A'); assert.equal(built.body.format, 'JSONSTAT');
    const omitted = statbank.buildRequest(c, 'FOLK1A', meta.variables, { Tid: { filter: 'all' } });
    assert.ok(!new URL(omitted.url).searchParams.has('OMRÅDE'), 'eliminable variables are left to the service');
    assert.equal(statbank.cellCount(meta.variables, sel), 2 * 3 * 2);
    const table = await statbank.fetchData(c, { path: ['3401', 'FOLK1A'], id: 'FOLK1A', title: meta.title }, meta.variables, sel);
    assert.equal(table.rows.length, 12); assert.equal(table.meta.pages, 1);
    const source = statbank.describeSource(c, { path: ['3401', 'FOLK1A'], id: 'FOLK1A', title: meta.title }, meta.variables, sel, table);
    assert.equal(source.family, 'statbank'); assert.equal(source.table.id, 'FOLK1A');
    const again = await statbank.refetch(c, source);
    assert.equal(again.rows.length, 12);
  });

  test('api: FHI family lists sources and tables, flattens dimensions, builds queries and fetches JSON-stat 2', async (assert) => {
    const fhi = D.require('api/families/fhi');
    serve('tests/api/fhi/Common/source', () => fx.fhiSources);
    serve('tests/api/fhi/nokkel/Table', () => fx.fhiTables);
    serve('tests/api/fhi/nokkel/Table/670/dimension', () => fx.fhiDims);
    serve('tests/api/fhi/nokkel/Table/670/data', () => fx.fhiData);
    const c = connector({ id: 'fhi', baseUrl: BASE + '/fhi', family: { type: 'fhi', maxCells: 100000 } });
    const root = await fhi.listFolder(c, []);
    assert.deepEqual(root.map((e) => e.id), ['abr', 'daar', 'nokkel']); assert.ok(root.every((e) => e.type === 'folder'));
    const tables = await fhi.listFolder(c, ['nokkel']);
    assert.equal(tables.length, 2); assert.equal(tables[0].id, '670'); assert.equal(tables[0].type, 'table');
    const meta = await fhi.tableMetaV1(c, ['nokkel', '670']);
    assert.deepEqual(meta.variables.map((v) => v.code), ['GEO', 'AAR', 'KJONN', 'MEASURE_TYPE'], 'dimensions in the order the service lists them');
    const geo = meta.variables.find((v) => v.code === 'GEO');
    assert.equal(geo.values.length, 5, 'hierarchy flattened: country, county, municipality, two districts');
    assert.equal(geo.values[0].code, '0'); assert.equal(geo.values[1].code, '03'); assert.ok(/^ /.test(geo.values[1].text), 'children indented');
    assert.ok(meta.variables.find((v) => v.code === 'MEASURE_TYPE').metric && meta.variables.find((v) => v.code === 'AAR').time);
    const sel = { KJONN: { filter: 'item', values: ['0'] }, AAR: { filter: 'top', n: 1 }, GEO: { filter: 'item', values: ['0', '03'] }, MEASURE_TYPE: { filter: 'none' } };
    const q = fhi.buildQuery(meta.variables, sel);
    const by = Object.fromEntries(q.dimensions.map((d) => [d.code, d]));
    assert.deepEqual(by.KJONN, { code: 'KJONN', filter: 'item', values: ['0'] });
    assert.deepEqual(by.AAR, { code: 'AAR', filter: 'top', values: ['1'] });
    assert.deepEqual(by.MEASURE_TYPE, { code: 'MEASURE_TYPE', filter: 'all', values: ['*'] });
    assert.equal(q.response.format, 'json-stat2');
    const table = await fhi.fetchData(c, { path: ['nokkel', '670'], id: '670', title: 'Leseferdighet' }, meta.variables, sel);
    assert.equal(table.rows.length, 100, '400 cells over 4 measures give 100 rows');
    assert.ok(table.columns.includes('Geografi') && table.columns.some((col) => /andel \(prosent\)/.test(col)), table.columns.join(','));
    assert.ok(served.some((u) => u.endsWith('/fhi/nokkel/Table/670/data')), 'data requested by POST to the table');
    const source = fhi.describeSource(c, { path: ['nokkel', '670'], id: '670', title: 'Leseferdighet' }, meta.variables, sel, table);
    assert.equal(source.family, 'fhi');
    assert.equal((await fhi.refetch(c, source)).rows.length, 100);
  });

  test('api: connectors carry a country and translations; PxWeb roots and languages follow the UI language', async (assert) => {
    const i18n = D.require('ui/i18n');
    const all = await connectors.list();
    assert.ok(all.every((c) => !c.country || schema.COUNTRIES.includes(c.country)));
    assert.ok(all.findIndex((c) => c.country === 'SE') < all.findIndex((c) => c.country === 'DK'), 'Sweden sorts before Denmark');
    const raw = (await connectors.loadPresets()).find((p) => p.id === 'ssb-statistikkbanken');
    assert.equal(connectors.localize(raw, 'sv').name, 'SSB Statistikkbanken');
    assert.equal(connectors.localize(raw, 'en').name, 'Statistics Norway StatBank');
    assert.equal(connectors.localize(raw, 'xx'), raw, 'unknown language keeps the stored object');
    const onlyEn = { id: 'prov', name: 'Svenskt namn', description: 'Svensk text', i18n: { en: { name: 'English name', description: 'English text' }, da: { name: 'Dansk navn' } } };
    const da = connectors.localize(onlyEn, 'da');
    assert.ok(da.name === 'Dansk navn' && da.description === 'English text', 'a text Danish lacks shows in English (F49 a)');
    assert.equal(connectors.localize(onlyEn, 'nb').name, 'English name', 'no Norwegian texts: English');
    assert.equal(connectors.localize(onlyEn, 'sv').name, 'Svenskt namn');
    const brreg = (await connectors.loadPresets()).find((p) => p.id === 'brreg-enhetsregisteret');
    const fi = connectors.localize(brreg, 'fi');
    assert.equal(fi.endpoints[0].params[0].label, 'Nimi (osa)');
    assert.equal(fi.endpoints[1].dataset.name, 'Norjan kunnat (Enhetsregisteret)', 'dataset name templates are translated');
    assert.equal(brreg.endpoints[0].params[0].label, 'Namn (del av)', 'the stored object is untouched');
    const vedur = (await connectors.loadPresets()).find((p) => p.id === 'vedur-observations');
    assert.equal(connectors.localize(vedur, 'is').endpoints[0].params.find((p) => p.name === 'lang').options[0].label, 'Íslenska', 'option labels are translated');
    const exported = JSON.parse(connectors.exportJson(connectors.localize(raw, 'en')));
    assert.equal(exported.name, 'SSB Statistikkbanken', 'export writes the stored Swedish original');
    assert.ok(exported.i18n && exported.i18n.en, 'translations travel with the export');
    const statfin = (await connectors.loadPresets()).find((p) => p.id === 'statfin');
    const ssb2 = (await connectors.loadPresets()).find((p) => p.id === 'ssb-pxweb-v2');
    const before = i18n.language();
    try {
      i18n.setLanguage('en', { persist: false });
      assert.ok(/\/en\/StatFin$/.test(pxweb.base(statfin)), 'English root for an English UI');
      assert.equal(pxweb.lang(ssb2), 'en');
      i18n.setLanguage('sv', { persist: false });
      assert.equal(pxweb.lang(ssb2), 'no', 'languages the service lacks fall back to its default');
    } finally { i18n.setLanguage(before, { persist: false }); }
    assert.ok(/\/sv\/StatFin$/.test(pxweb.base(statfin)), 'Swedish root again');
    serve('tests/api/hag/', () => fx.hagstofaRoot);
    const hag = connector({ id: 'hag', baseUrl: BASE + '/hag', family: { type: 'pxweb', version: 1 } });
    const dbs = await pxweb.listFolder(hag, []);
    assert.equal(dbs.length, 5); assert.equal(dbs[2].id, 'Ibuar'); assert.ok(dbs.every((e) => e.type === 'folder'), 'database roots behave as folders');
  });

  test('api: a source from a file that names another server never takes the place, or the key, of one here', async (assert) => {
    const c = connector({ id: 'nyckel-prov', name: 'Prov', baseUrl: BASE + '/ett', auth: { type: 'apiKey', in: 'header', name: 'x-key' }, endpoints: [{ id: 'alla', name: 'Alla', path: '/alla', response: { format: 'json' } }] });
    const ids = [];
    try {
      ids.push((await connectors.importJson(JSON.stringify(c))).id);
      ids.push((await connectors.importJson(JSON.stringify(Object.assign({}, c, { name: 'Prov, ny' })))).id);
      ids.push((await connectors.importJson(JSON.stringify(Object.assign({}, c, { baseUrl: 'https://annan.example/ett' })))).id);
      assert.deepEqual(ids, ['nyckel-prov', 'nyckel-prov', 'nyckel-prov-2'], 'the same servers replace, another is beside');
      // An address a browser reads without the two slashes, or one put together of an endpoint's parameters, is another server too.
      const paths = [{ path: 'https:annan.example/x' }, { path: 'https:\\\\annan.example\\x' }, { path: '{a}{b}', params: [{ name: 'a', in: 'path', raw: true, default: 'https:' }, { name: 'b', in: 'path', raw: true, default: '//annan.example/x' }] }];
      for (const more of paths) {
        const file = Object.assign({}, c, { endpoints: [Object.assign({}, c.endpoints[0], more)] });
        const id = (await connectors.importJson(JSON.stringify(file))).id; ids.push(id);
        assert.ok(id !== 'nyckel-prov', JSON.stringify(more));
      }
      const here = await connectors.get('nyckel-prov');
      assert.deepEqual([here.baseUrl, here.name], [c.baseUrl, 'Prov, ny']);
      // The app's own change of address, by the person, is kept under the id.
      await connectors.save(Object.assign({}, here, { baseUrl: BASE + '/tva' }));
      assert.equal((await connectors.get('nyckel-prov')).baseUrl, BASE + '/tva');
    } finally { for (const id of new Set(ids)) await connectors.remove(id); }
    return 'ok';
  });

  test('api: tables become datasets; rows can be appended, replaced and deduplicated; refetch works', async (assert) => {
    serve('tests/api/kolada', () => fx.koladaData);
    const c = connector({ id: 'kolada-test', endpoints: [{ id: 'd', name: 'D', method: 'GET', path: '/kolada', response: { format: 'json', path: 'values', explode: 'values', rename: { municipality: 'kommun_id', period: 'ar', gender: 'kon', value: 'varde' }, drop: ['isdeleted'] }, dataset: { name: 'Kolada test', keys: ['kommun_id', 'ar', 'kon'] } }] });
    await connectors.importJson(JSON.stringify(c));
    try {
      const table = await runner.fetchTable(c, c.endpoints[0], {});
      const source = runner.describeSource(c, c.endpoints[0], {}, table);
      const meta = await runner.toDataset(table, { name: 'API-test', source });
      created.push(meta.id);
      assert.equal(meta.rowCount, 9);
      const cols = await datasets.columns(meta.id);
      assert.equal(cols.find((x) => x.name === 'kommun_id').type, 'text', 'municipality codes keep leading zeros');
      assert.ok(['number', 'integer'].includes(cols.find((x) => x.name === 'varde').type), 'varde is numeric');
      assert.equal(cols.find((x) => x.name === 'ar').type, 'integer');
      const again = await runner.refetch(meta.source);
      assert.equal(again.rows.length, 9, 'refetch from stored source');
      const appended = await runner.intoDataset(meta.id, again, { mode: 'append', dedupeKeys: ['kommun_id', 'ar', 'kon'] });
      assert.equal(appended.rows, 0); assert.equal(appended.skipped, 9);
      const plain = await runner.intoDataset(meta.id, again, { mode: 'append' });
      assert.equal(plain.rows, 9);
      assert.equal(await datasets.count(meta.id), 18);
      const replaced = await runner.intoDataset(meta.id, { columns: ['kommun_id', 'varde', 'okand'], rows: [['0180', '1 234', 'x']] }, { mode: 'replace', decimal: 'comma' });
      assert.equal(replaced.rows, 1); assert.deepEqual(replaced.ignored, ['okand']);
      assert.equal(await datasets.count(meta.id), 1);
      const replacedRow = (await datasets.query(meta.id))[0];
      assert.equal(replacedRow[cols.findIndex((x) => x.name === 'varde')], 1234, 'text parsed to the column type');
      assert.equal(replacedRow[cols.findIndex((x) => x.name === 'kommun_id')], '0180');
      assert.equal(replacedRow[cols.findIndex((x) => x.name === 'ar')], null, 'missing columns become NULL');
      // A 64-bit number among the new rows: the column becomes text, and what it held stays.
      await runner.intoDataset(meta.id, { columns: ['kommun_id', 'ar'], rows: [['0180', 2024]] }, { mode: 'replace' });
      await runner.intoDataset(meta.id, { columns: ['kommun_id', 'ar'], rows: [['0180', '9007199254740993'], ['0181', 7]] }, { mode: 'append' });
      const at = cols.findIndex((x) => x.name === 'ar');
      assert.equal((await datasets.columns(meta.id))[at].type, 'text');
      assert.deepEqual((await datasets.query(meta.id)).map((r) => r[at]), ['2024', '9007199254740993', '7']);
      const log = await datasets.log(meta.id);
      assert.ok(log.some((e) => e.action === 'append') && log.some((e) => e.action === 'replace'));
    } finally { await connectors.remove('kolada-test'); }
  });

  test('api: what the start asks of the sources lives in api/connectors: hiddenBy as the runner had it, onFetched, the database families', async (assert) => {
    const tier = D.require('platform/tier');
    // The runner's own hiddenBy before it moved (PLAN 4 step 5), as the reference.
    const before = (source, connector) => {
      if (!source || source.kind !== 'api') return null;
      const entry = connector ? tier.connectorEntry(connector) : (source.connectorId && !tier.shows('preset:' + source.connectorId) ? 'preset:' + source.connectorId : null);
      if (entry) return { entry, options: {} };
      const spec = source.family === 'opencde' && source.opencde;
      if (!spec) return null;
      const server = { server: source.connectorId };
      const needs = spec.kind === 'admin' ? (spec.admin === 'graph' ? 'cde.ifc-graph' : null) : 'cde.bcf';
      return needs && !tier.shows(needs, server) ? { entry: needs, options: server } : null;
    };
    const sources = [null, { kind: 'file' }, { kind: 'bridge', label: 'x' }, { kind: 'api', connectorId: 'scb-pxweb' }, { kind: 'api', connectorId: 'naturvardsregistret' },
      { kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'topics', projectId: 'p' } }, { kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'admin', admin: 'users' } },
      { kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'admin', admin: 'graph' } }];
    const withConnector = [undefined, { id: 'naturvardsregistret', preset: true }, { id: 'neo4j-localhost', family: { type: 'neo4j' } }, { id: 'opencde-x', family: { type: 'opencde' } }];
    let compared = 0;
    try {
      for (const level of [1, 2, 3]) {
        await tier.set(level);
        for (const s of sources) for (const c of withConnector) { assert.deepEqual(connectors.hiddenBy(s, c), before(s, c), JSON.stringify([level, s, c])); compared++; }
      }
      await tier.set(1);
      assert.ok(connectors.hiddenBy(sources[5]), 'a CDE\'s topics are hidden in Dokument');
      assert.deepEqual(await connectors.hidden(sources[4]), before(sources[4], await connectors.get('naturvardsregistret')), 'hidden looks the connector up');
    } finally { await tier.set(3); }
    assert.ok(runner.hiddenBy === connectors.hiddenBy && runner.hidden === connectors.hidden && runner.onFetched === connectors.onFetched, 'the runner hands on the same functions');
    // onFetched: told after an update, through connectors.fetched (api/runner refreshDataset), and no more once let go.
    const heard = [];
    const stop = connectors.onFetched((id, table) => { heard.push([id, table.rows.length]); });
    await connectors.fetched('ds-x', { columns: ['a'], rows: [[1], [2]] });
    stop();
    await connectors.fetched('ds-y', { columns: ['a'], rows: [] });
    assert.deepEqual(heard, [['ds-x', 2]]);
    // The database families: the same ids as api/families/databases, with the neo4j and opencde their modules add.
    D.require('api/families/neo4j'); D.require('api/families/opencde');
    const ids = D.require('api/families/databases').FAMILIES.map((f) => f.id);
    assert.deepEqual(connectors.DATABASE_FAMILIES.slice().sort(), ids.slice().sort(), 'connectors.DATABASE_FAMILIES = databases.FAMILIES');
    assert.ok(connectors.isDatabase({ id: 'postgrest-xyz-supabase-co' }) && !connectors.isDatabase({ id: 'scb-pxweb' }), 'a database source by its id');
    return compared + ' sources compared';
  });

  test('api: a statistics table is not fetched while a required variable has nothing chosen (J96)', async (assert) => {
    serve('tests/api/px96/A', () => [{ id: 'T', type: 't', text: 'Tabell' }]);
    serve('tests/api/px96/A/T', () => ({ title: 'Prov', variables: [{ code: 'Region', text: 'region', values: ['1', '2'], valueTexts: ['A', 'B'] }, { code: 'Kon', text: 'kön', values: ['1'], valueTexts: ['Alla'], elimination: true }] }));
    const jobs = []; await D.ensure(['sources']);
    const view = D.require('ui/api/pxweb-view').create({ connector: connector({ id: 'px96', baseUrl: BASE + '/px96', family: { type: 'pxweb', version: 1 } }), runFetch: (job) => jobs.push(job) });
    document.body.appendChild(view.el);
    const until = async (fn, what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 5000) throw new Error('timeout: ' + what); await wait(40); } };
    try {
      view.state.path = ['A']; view.start();
      (await until(() => view.el.querySelector('.dm-list-item'), 'the table listed')).click();
      const picker = await until(() => view.el.querySelector('dm-variable-picker'), 'the variables');
      const fetchBtn = () => Array.from(view.el.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('api.fetch')).querySelector('button');
      await until(() => view.el.textContent.includes(t('api.pxweb.cells.ok', { n: '2' })), 'the cells counted'); assert.ok(!fetchBtn().disabled, 'free with everything chosen');
      picker.setSelection(picker.variables[0], { filter: 'none' });
      assert.ok(fetchBtn().disabled && view.el.textContent.includes(t('api.pxweb.missing', { names: 'region' })), 'off, and which variable is missing');
      fetchBtn().click(); assert.equal(jobs.length, 0, 'nothing fetched');
      picker.setSelection(picker.variables[0], { filter: 'item', values: ['2'] }); assert.ok(!fetchBtn().disabled, 'free again');
      fetchBtn().click(); assert.equal(jobs.length, 1, 'fetched');
    } finally { view.el.remove(); }
    return 'ok';
  }, 20000);

  test('api: the preview of the first page does not say that the fetch was stopped, a fetch cut short does (J98)', async (assert) => {
    serve('tests/api/pages98', (u) => ({ items: [{ sida: Number(u.searchParams.get('page') || 1) }], meta: { totalPages: 5 } }));
    const c = connector({ id: 'pages98', name: 'Sidprov', endpoints: [{ id: 'p', name: 'Sidor', method: 'GET', path: '/pages98', pagination: { type: 'page', param: 'page', start: 1, totalPagesPath: 'meta.totalPages', maxPages: 2 }, response: { format: 'json', path: 'items' } }] });
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); await connectors.importJson(JSON.stringify(c));
    const until = async (fn, what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 15000) throw new Error('timeout: ' + what); await wait(50); } };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); shell.activate('inhamta');
      (await until(() => Array.from(root.querySelectorAll('.dm-left .dm-list-item')).find((b) => b.textContent.includes('Sidprov')), 'the source')).click();
      const press = async (key) => (await until(() => Array.from(root.querySelectorAll('.dm-api-view dm-button')).find((b) => b.getAttribute('label') === t(key)), key)).querySelector('button').click();
      const view = () => root.querySelector('.dm-api-view');
      await press('api.preview'); await until(() => view().textContent.includes(t('api.result.preview')), 'the preview');
      assert.ok(!view().textContent.includes(t('api.result.truncated', { n: 1 })), 'one page was asked for');
      await press('api.fetch'); await until(() => view().textContent.includes(t('api.result.truncated', { n: 2 })), 'two of five pages, which is said');
    } finally { await connectors.remove('pages98'); root.remove(); }
    return 'ok';
  }, 45000);

  test('app: Inhämta lists API sources, runs an endpoint form and saves the result as a dataset', async (assert) => {
    serve('tests/api/ui', (u) => ({ values: [{ namn: 'Alfa', tal: 1, sok: u.searchParams.get('q') }, { namn: 'Beta', tal: 2, sok: u.searchParams.get('q') }] }));
    const c = connector({ id: 'ui-test', name: 'UI-testtjänst', publisher: 'Test', endpoints: [{ id: 'list', name: 'Lista', method: 'GET', path: '/ui', params: [{ name: 'q', in: 'query', label: 'Sökord', type: 'string', required: true }], response: { format: 'json', path: 'values' }, dataset: { name: 'UI {q}' } }] });
    await connectors.importJson(JSON.stringify(c));
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const wait2 = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { if (fn()) return; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await wait(50); } };
    try {
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      // The start of the app and Inhämta's groups take longer than 5 s in Firefox when Edge runs beside it (-Jobs 2).
      await wait2(() => Array.from(root.querySelectorAll('.dm-left .dm-list-item')).some((b) => b.textContent.includes('UI-testtjänst')), 15000, 'connector in source list');
      assert.ok(Array.from(root.querySelectorAll('.dm-left .dm-list-item')).some((b) => b.textContent.includes('SCB Statistikdatabasen')), 'presets listed');
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-left .dm-list-item')).find((b) => b.textContent.includes('UI-testtjänst'))).click();
      await wait2(() => root.querySelector('.dm-api-view dm-input'), 3000, 'endpoint form');
      assert.ok(root.querySelector('.dm-right [data-section="info"], .dm-right dm-kv'), 'the service in the inspector at the first opening (J97)');
      const input = /** @type {any} */ (root.querySelector('.dm-api-view .dm-api-fields dm-input'));
      input.value = 'befolkning';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-api-view dm-button')).find((b) => b.getAttribute('label') === t('api.fetch')).querySelector('button')).click();
      await wait2(() => root.querySelector('.dm-api-view dm-table .dm-tr'), 15000, 'result rows');
      assert.equal(root.querySelectorAll('.dm-api-view dm-table .dm-tr').length, 2);
      assert.ok(root.querySelector('.dm-right .dm-api-requests li'), 'request logged in inspector');
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-api-view dm-button')).find((b) => b.getAttribute('label') === t('api.save')).querySelector('button')).click();
      await wait2(() => shell.store.get().datasets.some((d) => d.name === 'UI befolkning'), 5000, 'dataset saved');
      const meta = shell.store.get().datasets.find((d) => d.name === 'UI befolkning');
      created.push(meta.id);
      assert.equal(meta.rowCount, 2);
      assert.equal(meta.source.kind, 'api'); assert.equal(meta.source.connectorId, 'ui-test');
      return 'ok';
    } finally {
      await connectors.remove('ui-test');
      root.remove();
    }
  }, 30000);

  test('api: live smoke against SCB, Kolada, SMHI and Eurostat (only with ?live=1)', async (assert) => {
    if (!/[?&]live=1/.test(location.search)) return 'skipped (add ?live=1 to run)';
    const list = await connectors.list();
    const scb = list.find((c) => c.id === 'scb-pxweb');
    const meta = await pxweb.tableMetaV1(scb, ['BE', 'BE0101', 'BE0101A', 'BefolkningNy']);
    const tid = meta.variables.find((v) => v.time).code;
    const table = await pxweb.fetchData(scb, { path: ['BE', 'BE0101', 'BE0101A', 'BefolkningNy'], title: meta.title }, meta.variables, { Region: { filter: 'item', values: ['0180', '1480'] }, ContentsCode: { filter: 'item', values: ['BE0101N1'] }, [tid]: { filter: 'top', n: 2 } });
    assert.equal(table.rows.length, 4, 'SCB v1 rows');
    const scb2 = list.find((c) => c.id === 'scb-pxweb-v2');
    const found = await pxweb.searchTables(scb2, 'folkmängd', 1, 5);
    assert.ok(found.tables.length === 5 && found.page.totalPages > 1, 'SCB v2 search');
    const kolada = list.find((c) => c.id === 'kolada');
    const kd = await runner.fetchTable(kolada, kolada.endpoints.find((e) => e.id === 'data-year'), { kpi_id: 'N01951', year: '2023' }, { firstPageOnly: true });
    assert.ok(kd.rows.length > 100 && kd.columns.includes('kommun_id'), 'Kolada rows ' + kd.rows.length);
    const smhi = list.find((c) => c.id === 'smhi-metobs');
    const sd = await runner.fetchTable(smhi, smhi.endpoints.find((e) => e.id === 'data'), { parameter: '1', station: '98230', period: 'latest-day' });
    assert.ok(sd.rows.length >= 20 && sd.columns.includes('tid'), 'SMHI rows ' + sd.rows.length);
    const es = list.find((c) => c.id === 'eurostat');
    const ed = await runner.fetchTable(es, es.endpoints[0], { dataset: 'demo_pjan', geo: ['SE'], lastTimePeriod: 2, filters: 'sex=T\nage=TOTAL' });
    assert.equal(ed.rows.length, 2, 'Eurostat rows');
    const dp = list.find((c) => c.id === 'dataportal');
    const dd = await runner.fetchTable(dp, dp.endpoints[0], { q: 'befolkning' }, { firstPageOnly: true });
    assert.ok(dd.rows.length > 5 && dd.columns.includes('titel'), 'dataportal rows ' + dd.rows.length);
    const soc = list.find((c) => c.id === 'socialstyrelsen');
    const subjects = await sos.subjects(soc);
    assert.ok(subjects.length > 5, 'Socialstyrelsen subjects');
    return `SCB ${table.rows.length}, Kolada ${kd.rows.length}, SMHI ${sd.rows.length}, Eurostat ${ed.rows.length}, dataportal ${dd.rows.length}`;
  }, 120000);

  // ---- Every preset against its real service, from where the page runs (only with ?live=presets) ----
  // One test per preset, so that the log has a line each. A preset that needs a key is skipped; every endpoint of the others
  // runs with what a user gives it without typing: the defaults, the example of each required value, the first option of a
  // list. Two pages at most. A family runs its own browser's path: the first table of the first folder with one value each.
  const LIVE_PRESETS = /[?&]live=presets\b/.test(location.search);
  /** @param {any} c @param {any} ep @param {boolean} [all] the examples of the optional values too */
  async function liveValues(c, ep, all = false) {
    const values = {};
    for (const p of ep.params || []) {
      if (p.template || p.default !== undefined || !(p.required || all)) continue;
      if (p.example !== undefined && p.example !== '') values[p.name] = p.example;
      else if (p.optionsFrom) { const opts = await runner.optionsFor(c, p, values); if (opts.length) values[p.name] = opts[0].value; }
    }
    return values;
  }
  /** One value of each variable, the last period of time: a table of one cell or a few. */
  function liveSelection(variables) {
    const sel = {};
    for (const v of variables) if (v.values && v.values.length) sel[v.code] = v.time ? { filter: 'top', n: 1 } : { filter: 'item', values: [v.values[0].code] };
    return sel;
  }
  /** The path of the first table under the first folders of a PxWeb, Statbank or FHI tree. */
  async function liveTablePath(fam, c) {
    let path = [];
    for (let depth = 0; depth < 8; depth++) {
      const list = await fam.listFolder(c, path);
      const table = list.find((e) => e.type === 'table');
      if (table) return path.concat(table.id);
      const folder = list.find((e) => e.type === 'folder');
      if (!folder) throw new Error('no table or folder under /' + path.join('/'));
      path = path.concat(folder.id);
    }
    throw new Error('no table within 8 folders');
  }
  const rowsOf = (t) => (t.rows.length ? t.rows.length + ' rows' : 'empty');
  /** The family's own path, as its browser in Inhämta goes. @returns {Promise<string|null>} */
  async function liveFamily(c) {
    const type = c.family && c.family.type;
    if (type === 'pxweb' && pxweb.version(c) === 2) {
      const found = await pxweb.searchTables(c, '', 1, 1);
      const id = found.tables[0].id;
      const meta = await pxweb.tableMetaV2(c, id);
      return `table ${id} ${rowsOf(await pxweb.fetchData(c, { id, title: meta.title }, meta.variables, liveSelection(meta.variables)))}`;
    }
    if (type === 'pxweb' || type === 'statbank' || type === 'fhi') {
      const fam = runner.families[type];
      const path = await liveTablePath(fam, c);
      const meta = await fam.tableMetaV1(c, path);
      return `table ${path.join('/')} ${rowsOf(await fam.fetchData(c, { path, id: path[path.length - 1], title: meta.title }, meta.variables, liveSelection(meta.variables)))}`;
    }
    if (type === 'socialstyrelsen') {
      const subject = (await sos.subjects(c))[0].id;
      const vars = await sos.variables(c, subject);
      return `subject ${subject} ${rowsOf(await sos.fetchData(c, subject, vars, liveSelection(vars), { maxPages: 1 }))}`;
    }
    if (type === 'geodata') {
      const geodata = D.require('api/families/geodata');
      const databases = D.require('api/families/databases');
      const fam = geodata.byId(c.family.kind);
      const v = fam.normalize ? fam.normalize({ baseUrl: c.baseUrl }) : { baseUrl: c.baseUrl };
      const entities = await fam.discover(v, c, (url, headers) => databases.getJson(c, url, headers));
      const conn = Object.assign({}, c, { endpoints: fam.endpoints(v, entities) });
      const ep = geodata.layerEndpoints(conn)[0];
      const table = await runner.fetchTable(conn, ep, {}, { firstPageOnly: true });
      // Rows with a geometry (in WGS 84: the first position's longitude and latitude within range) show that the answer is read.
      const gi = table.columns.indexOf('geometri');
      const placed = gi < 0 ? 0 : table.rows.filter((r) => { const c = r[gi] ? D.require('data/geo').firstCoordinate(JSON.parse(r[gi]).coordinates || []) : null; return c && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90; }).length;
      return `${entities.length} layers, ${ep.name} (${ep.response.format}) ${rowsOf(table)}${table.rows.length ? `, ${placed} with geometry` : ''}`;
    }
    return null;
  }
  /** @param {any} c the stored preset */
  async function livePreset(c) {
    if (!c) throw new Error('the preset file names no valid preset of that id');
    if (c.auth && c.auth.type && c.auth.type !== 'none') return `needs a key (${c.auth.type}), skipped`;
    const parts = []; const errors = [];
    const fam = c.family ? await liveFamily(c).catch((err) => { errors.push(`${c.family.type}: ${err.message}`); return null; }) : null;
    if (fam) parts.push(fam);
    for (const ep of c.endpoints || []) {
      try {
        const table = await runner.fetchTable(c, ep, await liveValues(c, ep), { maxPages: 2 });
        // A second page that comes back empty after a full first one is paging the service reads otherwise (Naturvårdsregistret).
        const reqs = table.meta.requests || [];
        if (reqs.length > 1 && reqs[reqs.length - 1].rows === 0 && reqs[reqs.length - 2].rows > 0) throw new Error(`page ${reqs.length} came back empty after ${reqs[reqs.length - 2].rows} rows: ${reqs[reqs.length - 1].url}`);
        let text = `${ep.id} ${rowsOf(table)}${table.meta.pages > 1 ? ' in ' + table.meta.pages + ' pages' : ''}`;
        // Empty without input (a place or a station left out): the examples of every value show that the answer is read.
        if (!table.rows.length && (ep.params || []).some((p) => !p.required && p.example !== undefined)) text += `, with every example ${rowsOf(await runner.fetchTable(c, ep, await liveValues(c, ep, true), { maxPages: 1 }))}`;
        parts.push(text);
      } catch (err) { errors.push(`${ep.id}: ${(err && err.message) || err}`); }
    }
    // A service marked as out of the browser's reach must fail with the text that names the bridge, and fail for that reason.
    const why = D.require('api/reach').blocked(c);
    if (why) {
      if (parts.length) throw new Error(`marked "${why}" but answered: ${parts.join('; ')}`);
      const bridge = t('api.err.nocors', { host: http.hostOf(c.baseUrl) });
      if (errors.every((e) => e.includes(bridge))) return `needs the bridge (${why}), as marked: ${errors.length} endpoints say so`;
    }
    if (errors.length) throw new Error(errors.join(' | ') + (parts.length ? ' || ok: ' + parts.join('; ') : ''));
    return parts.join('; ');
  }
  if (!LIVE_PRESETS) test('api: every preset against its real service (only with ?live=presets)', () => 'skipped (add ?live=presets to run)');
  else {
    // &preset=<regular expression> runs the presets and services whose ids it matches (kartverket|geonorge, for example).
    const only = new URLSearchParams(location.search).get('preset');
    const wanted = (id) => !only || new RegExp(only).test(id);
    for (const name of D.assets.names(connectors.PRESET_PREFIX).filter((n) => n.endsWith('.api.json'))) {
      const id = name.slice(connectors.PRESET_PREFIX.length, -'.api.json'.length);
      if (wanted(id)) test('api live: ' + id, async () => livePreset((await connectors.loadPresets()).find((p) => p.id === id)), 300000);
    }
    // The ready geodata services that are no preset (presets/geodata/services.json, as Lägg till geodatakälla lists them), as the
    // source that one click makes of them: layers from the service, the first layer's first page. One line per service.
    test('api live: the ready geodata services without a preset', async () => {
      const list = JSON.parse(await D.assets.loadText('presets/geodata/services.json')).services || [];
      const lines = []; const failed = [];
      for (const svc of list) {
        if (svc.preset || !['wfs', 'ogcapi', 'arcgis'].includes(svc.kind) || !wanted(svc.id)) continue;
        if (svc.key) { lines.push(`${svc.id}: needs a key, skipped`); continue; }
        const conn = { format: 'dataspatium-api/1', id: 'live-' + svc.id, name: svc.name, baseUrl: svc.url, auth: { type: 'none' }, family: { type: 'geodata', kind: svc.kind }, cors: svc.cors, endpoints: [] };
        try { lines.push(`${svc.id}: ${await liveFamily(conn)}`); } catch (err) { failed.push(`${svc.id}: ${(err && err.message) || err}`); }
      }
      D.log('api', 'live services', lines.join(' | '));
      if (failed.length) throw new Error(failed.join(' | ') + (lines.length ? ' || ok: ' + lines.join('; ') : ''));
      return lines.join('; ') || 'none chosen';
    }, 900000);
  }

  test('api: cleanup', async () => {
    for (const id of created) { try { await datasets.remove(id); } catch (_e) { /* ignore */ } }
    return created.length + ' removed';
  });
})();
