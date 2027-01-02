// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the HTTP database families (api/families/databases): the new parsers (GraphQL, SPARQL, InfluxDB CSV,
 * lifted records, dotted keys), connectors built from an address with discovery and paging against mocked
 * services (virtual dataspatium-asset:// providers, no network), and the dialog in Inhämta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const families = D.require('api/families/databases');
  const parsers = D.require('api/parsers');
  const runner = D.require('api/runner');
  const connectors = D.require('api/connectors');
  const secrets = D.require('api/secrets');
  const t = D.require('ui/i18n').t;
  const BASE = 'dataspatium-asset://tests/db';

  const served = [];
  const names = [];
  function serve(name, fn) {
    names.push(name);
    D.net.virtual(name, (url) => { served.push(url); return Promise.resolve().then(() => fn(new URL(url))).then((out) => ({ kind: 'text', data: typeof out === 'string' ? out : JSON.stringify(out) })); });
  }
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

  test('families: parsers for GraphQL, SPARQL, InfluxDB CSV, lifted records and keys with dots', async (assert) => {
    const gq = await parsers.parse(JSON.stringify({ data: { kommuner: [{ kod: '0180', namn: 'Stockholm' }, { kod: '1280', namn: 'Malmö' }] } }), { format: 'graphql' });
    assert.deepEqual(gq.columns, ['kod', 'namn']);
    assert.equal(gq.rows.length, 2);
    const gq2 = await parsers.parse(JSON.stringify({ data: { search: { edges: [{ node: { id: 1 } }, { node: { id: 2 } }] } } }), { format: 'graphql', lift: 'node' });
    assert.deepEqual(gq2.columns, ['id']);
    assert.deepEqual(gq2.rows, [[1], [2]]);
    let err = null;
    try { await parsers.parse(JSON.stringify({ errors: [{ message: 'Syntax Error' }] }), { format: 'graphql' }); } catch (e) { err = e; }
    assert.ok(err && err.message.includes('Syntax Error'), 'GraphQL errors are reported');
    const sp = await parsers.parse(JSON.stringify({ head: { vars: ['item', 'itemLabel'] }, results: { bindings: [{ item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' }, itemLabel: { type: 'literal', value: 'Universum' } }, { item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q2' } }] } }), { format: 'sparql' });
    assert.deepEqual(sp.columns, ['item', 'itemLabel']);
    assert.deepEqual(sp.rows[1], ['http://www.wikidata.org/entity/Q2', null]);
    const influx = '#group,false,false,true,true,false,false,true,true\n#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,dateTime:RFC3339,double,string,string\n#default,_result,,,,,,,\n,result,table,_start,_stop,_time,_value,_field,_measurement\n,,0,2024-01-01T00:00:00Z,2024-01-02T00:00:00Z,2024-01-01T01:00:00Z,21.5,temp,inne\n,,0,2024-01-01T00:00:00Z,2024-01-02T00:00:00Z,2024-01-01T02:00:00Z,"22,1",temp,inne\n\n#group,false,false,true,true,false,false,true,true\n#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,dateTime:RFC3339,double,string,string\n#default,_result,,,,,,,\n,result,table,_start,_stop,_time,_value,_field,_measurement\n,,1,2024-01-01T00:00:00Z,2024-01-02T00:00:00Z,2024-01-01T01:00:00Z,3.2,temp,ute\n';
    const inf = await parsers.parse(influx, { format: 'influx-csv' });
    assert.deepEqual(inf.columns, ['result', 'table', '_start', '_stop', '_time', '_value', '_field', '_measurement']);
    assert.equal(inf.rows.length, 3);
    assert.equal(inf.rows[1][5], '22,1', 'quoted cells');
    assert.equal(inf.rows[2][7], 'ute', 'second table stacked');
    const lifted = await parsers.parse(JSON.stringify({ rows: [{ id: 'a', key: 'a', value: { rev: '1' }, doc: { _id: 'a', _rev: '1', namn: 'Umeå', antal: 3 } }] }), { format: 'json', path: 'rows', lift: 'doc', drop: ['key', 'value.rev', '_rev'] });
    assert.deepEqual(lifted.columns, ['id', '_id', 'namn', 'antal']);
    assert.equal(parsers.resolvePath({ '@odata.nextLink': 'x', value: [] }, '@odata.nextLink'), 'x', 'a key with dots is found whole');
    assert.equal(parsers.resolvePath({ a: { b: 2 } }, 'a.b'), 2, 'paths still split');
    assert.equal(families.sheetsCsvUrl('https://docs.google.com/spreadsheets/d/ABC123/edit#gid=42'), 'https://docs.google.com/spreadsheets/d/ABC123/gviz/tq?tqx=out:csv&gid=42');
    assert.equal(families.sheetsCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-xyz/pubhtml'), 'https://docs.google.com/spreadsheets/d/e/2PACX-xyz/pub?output=csv');
    return 'ok';
  });

  test('families: connectors from an address with discovery and paging for PostgREST, OData, CouchDB, Elasticsearch, ClickHouse, Airtable, SPARQL, GraphQL and InfluxDB', async (assert) => {
    const ids = [];
    try {
      // PostgREST: the OpenAPI root lists the tables; rows come in pages of limit/offset; the key stays out of the connector.
      const pg = [{ kod: '0180', namn: 'Stockholm' }, { kod: '1280', namn: 'Malmö' }, { kod: '2580', namn: 'Luleå' }];
      serve('tests/db/pg/', () => ({ paths: { '/': {}, '/kommuner': {}, '/rpc/fn': {} } }));
      serve('tests/db/pg/kommuner', (u) => { const o = Number(u.searchParams.get('offset') || 0); const l = Number(u.searchParams.get('limit') || 1000); return pg.slice(o, o + l); });
      const r1 = await families.createConnector('postgrest', { baseUrl: BASE + '/pg', apiKey: 'anon-key' });
      ids.push(r1.connector.id);
      assert.equal(r1.discoveryError, null, 'discovery ok: ' + r1.discoveryError);
      assert.deepEqual(r1.entities.map((e) => e.id), ['kommuner']);
      assert.deepEqual(r1.connector.endpoints.map((e) => e.id), ['table-kommuner', 'table']);
      assert.equal(r1.connector.auth.type, 'apiKey');
      assert.equal(secrets.get(r1.connector.id).apiKey, 'anon-key');
      assert.ok(!JSON.stringify(r1.connector).includes('anon-key'), 'the key is not in the connector');
      assert.ok((await connectors.list()).some((c) => c.id === r1.connector.id), 'saved among the connectors');
      const ep = r1.connector.endpoints[0];
      const t1 = await runner.fetchTable(r1.connector, Object.assign({}, ep, { pagination: Object.assign({}, ep.pagination, { size: 2 }) }), {});
      assert.deepEqual(t1.columns, ['kod', 'namn']);
      assert.equal(t1.rows.length, 3);
      assert.equal(t1.meta.pages, 2, 'two pages of two');
      // OData: the service document lists entity sets; pages follow @odata.nextLink.
      serve('tests/db/odata/', () => ({ value: [{ name: 'Kommuner', kind: 'EntitySet', url: 'Kommuner' }, { name: 'Me', kind: 'Singleton', url: 'Me' }] }));
      const odataAsked = /** @type {URLSearchParams[]} */ ([]);
      serve('tests/db/odata/Kommuner', (u) => (odataAsked.push(u.searchParams), u.searchParams.get('page') === '2' ? { value: [{ Kod: '2580' }] } : { value: [{ Kod: '0180' }, { Kod: '1280' }], '@odata.nextLink': BASE + '/odata/Kommuner?page=2' }));
      const r2 = await families.createConnector('odata', { baseUrl: BASE + '/odata' });
      ids.push(r2.connector.id);
      assert.deepEqual(r2.entities.map((e) => e.id), ['Kommuner']);
      const t2 = await runner.fetchTable(r2.connector, r2.connector.endpoints[0], {});
      assert.equal(t2.rows.length, 3);
      assert.equal(t2.meta.pages, 2);
      assert.ok(!odataAsked.some((q) => q.has('$top')), 'no number of rows asked for by itself: it is the whole answer\'s, and cuts a larger table without a word');
      // CouchDB: databases from _all_dbs (system databases skipped); documents lifted out of the rows.
      serve('tests/db/couch/_all_dbs', () => ['_users', 'kommuner']);
      serve('tests/db/couch/kommuner/_all_docs', (u) => (Number(u.searchParams.get('skip') || 0) > 0 ? { rows: [] } : { total_rows: 2, rows: [{ id: 'a', key: 'a', value: { rev: '1' }, doc: { _id: 'a', _rev: '1', namn: 'Umeå' } }, { id: 'b', key: 'b', value: { rev: '1' }, doc: { _id: 'b', _rev: '1', namn: 'Luleå' } }] }));
      const r3 = await families.createConnector('couchdb', { baseUrl: BASE + '/couch', username: 'admin', password: 'pw' });
      ids.push(r3.connector.id);
      assert.deepEqual(r3.entities.map((e) => e.id), ['kommuner']);
      assert.equal(r3.connector.auth.type, 'basic');
      const t3 = await runner.fetchTable(r3.connector, r3.connector.endpoints[0], {});
      assert.deepEqual(t3.columns, ['id', '_id', 'namn']);
      assert.equal(t3.rows.length, 2);
      // A page of 1000 with a design document among them is a whole page still, and the document is no row.
      const docs = ['_design/vyer'].concat(Array.from({ length: 1200 }, (_x, i) => 'd' + i));
      serve('tests/db/couch/kommuner/_all_docs', (u) => { const o = Number(u.searchParams.get('skip') || 0); return { rows: docs.slice(o, o + 1000).map((id) => ({ id, key: id, value: { rev: '1' }, doc: { _id: id, _rev: '1' } })) }; });
      const all3 = await runner.fetchTable(r3.connector, r3.connector.endpoints[0], {});
      assert.equal(all3.rows.length, 1200); assert.equal(all3.meta.pages, 2); assert.ok(!all3.rows.some((r) => r.includes('_design/vyer')), 'no design document');
      // Elasticsearch: indices from _cat (hidden ones skipped); _source lifted.
      serve('tests/db/es/_cat/indices', () => [{ index: '.kibana' }, { index: 'kommuner' }]);
      serve('tests/db/es/kommuner/_search', () => ({ hits: { total: { value: 1 }, hits: [{ _index: 'kommuner', _id: '1', _score: 1, _source: { namn: 'Umeå', antal: 3 } }] } }));
      const r4 = await families.createConnector('elasticsearch', { baseUrl: BASE + '/es', apiKey: 'k' });
      ids.push(r4.connector.id);
      assert.deepEqual(r4.entities.map((e) => e.id), ['kommuner']);
      assert.equal(r4.connector.auth.prefix, 'ApiKey ');
      // A user name and a password, as OpenSearch has: kept in api/secrets, sent as Basic in UTF-8, never in the connector.
      const login = await families.createConnector('elasticsearch', { baseUrl: BASE + '/es', name: 'OpenSearch', username: 'läsare', password: 'lösen€' });
      ids.push(login.connector.id);
      assert.equal(login.connector.auth.type, 'basic'); assert.ok(!JSON.stringify(login.connector).includes('lösen'), 'no password in the connector');
      assert.equal(secrets.get(login.connector.id).password, 'lösen€');
      const sent = (await D.require('api/auth').apply(login.connector, { url: BASE + '/es/' })).headers.Authorization;
      assert.equal(new TextDecoder().decode(Uint8Array.from(atob(sent.replace('Basic ', '')), (ch) => ch.charCodeAt(0))), 'läsare:lösen€');
      secrets.set(r4.connector.id, { apiKey: 'k' });
      const t4 = await runner.fetchTable(r4.connector, r4.connector.endpoints[0], {});
      assert.deepEqual(t4.columns, ['_index', '_id', 'namn', 'antal']);
      // ClickHouse: SHOW TABLES for discovery, SQL per table, the CORS setting on every call.
      serve('tests/db/ch/', (u) => (/SHOW TABLES/i.test(u.searchParams.get('query') || '') ? { data: [{ name: 'kommuner' }] } : { meta: [], data: [{ kod: '0180', antal: 5 }], rows: 1 }));
      const r5 = await families.createConnector('clickhouse', { baseUrl: BASE + '/ch' });
      ids.push(r5.connector.id);
      assert.deepEqual(r5.entities.map((e) => e.id), ['kommuner']);
      const t5 = await runner.fetchTable(r5.connector, r5.connector.endpoints[0], {});
      assert.deepEqual(t5.columns, ['kod', 'antal']);
      assert.ok(served.filter((u) => u.includes('/tests/db/ch/')).every((u) => /add_http_cors_header=1/.test(u)), 'CORS setting sent');
      // Airtable: a fixed address, bearer token, cursor paging on `offset`, fields lifted.
      const r6 = await families.createConnector('airtable', { baseId: 'app1', table: 'Kommuner', token: 'pat' }, { discover: false });
      ids.push(r6.connector.id);
      assert.equal(r6.connector.baseUrl, 'https://api.airtable.com');
      assert.equal(r6.connector.endpoints[0].path, '/v0/app1/Kommuner');
      assert.equal(r6.connector.endpoints[0].pagination.type, 'cursor');
      serve('tests/db/at/v0/app1/Kommuner', (u) => (u.searchParams.get('offset') ? { records: [{ id: 'rec2', fields: { Namn: 'Luleå' } }] } : { records: [{ id: 'rec1', fields: { Namn: 'Umeå', Antal: 3 } }], offset: 'itrA/rec1' }));
      const t6 = await runner.fetchTable(Object.assign({}, r6.connector, { baseUrl: BASE + '/at' }), r6.connector.endpoints[0], {});
      assert.equal(t6.rows.length, 2);
      assert.equal(t6.meta.pages, 2);
      assert.deepEqual(t6.columns, ['id', 'Namn', 'Antal']);
      // SPARQL: the query goes as a parameter, the variables come back as columns.
      serve('tests/db/sparql', (u) => (u.searchParams.get('query') ? { head: { vars: ['item'] }, results: { bindings: [{ item: { type: 'uri', value: 'Q1' } }] } } : {}));
      const r7 = await families.createConnector('sparql', { baseUrl: BASE + '/sparql' });
      ids.push(r7.connector.id);
      const t7 = await runner.fetchTable(r7.connector, r7.connector.endpoints[0], { query: 'SELECT ?item WHERE {}' });
      assert.deepEqual(t7.rows, [['Q1']]);
      // GraphQL: POST with the query in the body; the first list under data is the table.
      serve('tests/db/gql', () => ({ data: { kommuner: [{ kod: '0180' }] } }));
      const r8 = await families.createConnector('graphql', { baseUrl: BASE + '/gql', token: 'tok' });
      ids.push(r8.connector.id);
      assert.equal(r8.connector.auth.type, 'bearer');
      const t8 = await runner.fetchTable(r8.connector, r8.connector.endpoints[0], { query: '{ kommuner { kod } }' });
      assert.deepEqual(t8.columns, ['kod']);
      // InfluxDB: buckets discovered, Flux posted as text, annotated CSV parsed.
      serve('tests/db/influx/api/v2/buckets', () => ({ buckets: [{ name: 'sensor' }, { name: '_monitoring' }] }));
      serve('tests/db/influx/api/v2/query', () => '#group,false,false,false\n#datatype,string,long,double\n#default,_result,,\n,result,table,_value\n,,0,1.5\n');
      const r9 = await families.createConnector('influxdb', { baseUrl: BASE + '/influx', org: 'org1', token: 'tk' });
      ids.push(r9.connector.id);
      assert.deepEqual(r9.entities.map((e) => e.id), ['sensor']);
      const t9 = await runner.fetchTable(r9.connector, r9.connector.endpoints[0], { flux: 'from(bucket: "sensor")' });
      assert.deepEqual(t9.columns, ['result', 'table', '_value']);
      assert.equal(t9.rows[0][2], '1.5');
      // Google Sheets: the link becomes a CSV address; no discovery.
      const r10 = await families.createConnector('sheets', { sheetUrl: 'https://docs.google.com/spreadsheets/d/ABC/edit#gid=5' });
      ids.push(r10.connector.id);
      assert.equal(r10.connector.endpoints[0].path, 'https://docs.google.com/spreadsheets/d/ABC/gviz/tq?tqx=out:csv&gid=5');
      assert.equal(r10.connector.id, 'sheets-abc');
      // Validation and a failed discovery.
      let e = null;
      try { await families.createConnector('postgrest', { baseUrl: 'ftp://x' }); } catch (x) { e = x; }
      assert.equal(e && e.message, t('families.err.url', { field: t('families.field.baseUrl') }));
      e = null;
      try { await families.createConnector('airtable', { baseId: 'app1' }); } catch (x) { e = x; }
      assert.equal(e && e.message, t('families.err.required', { field: t('families.field.table') }));
      serve('tests/db/bad/', () => { throw new Error('nope'); });
      const r11 = await families.createConnector('postgrest', { baseUrl: BASE + '/bad' });
      ids.push(r11.connector.id);
      assert.ok(r11.discoveryError, 'discovery error reported');
      assert.deepEqual(r11.connector.endpoints.map((x) => x.id), ['table'], 'generic endpoint remains');
      return 'ok';
    } finally {
      for (const id of ids) { await connectors.remove(id).catch(() => {}); await secrets.forget(id).catch(() => {}); }
      for (const n of names) D.net.unvirtual(n);
    }
  }, 30000);

  /**
   * A virtual service that sees what api/http sends: the requests to `prefix` are recorded with method, headers and body (the
   * providers of D.net.virtual get the address only), and `answer(call)` gives {status?, body} for each.
   */
  function recordingService(prefix, answer) {
    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : String((input && input.url) || input);
      if (url.startsWith(BASE + prefix)) calls.push({ url, path: new URL(url).pathname, method: String((init && init.method) || 'GET').toUpperCase(), headers: Object.assign({}, (init && init.headers) || {}), body: init && init.body !== undefined ? init.body : undefined });
      return realFetch.call(this, input, init);
    };
    const name = 'tests/db' + prefix + '/';
    D.net.virtual(name, (url) => Promise.resolve().then(() => {
      const call = calls.slice().reverse().find((c) => c.url === url) || { url, path: new URL(url).pathname, method: 'GET', headers: {}, body: undefined };
      const out = answer(call);
      return { kind: 'text', status: out.status || 200, data: typeof out.body === 'string' ? out.body : JSON.stringify(out.body) };
    }));
    return { calls, stop() { globalThis.fetch = realFetch; D.net.unvirtual(name); } };
  }
  /** A JWT whose payload says when it expires, as ArangoDB's /_open/auth gives one. */
  const jwtOf = (n) => 'eyJhbGciOiJIUzI1NiJ9.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, n })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_') + '.sig' + n;

  test('families: ArangoDB signs in at /_open/auth, lists databases and collections, reads AQL in batches and never sends a query that writes', async (assert) => {
    const PW = 'arango-Hemligt-4711';
    const docs = [{ _key: '0180', _id: 'kommuner/0180', _rev: '_a', namn: 'Stockholm', plats: { lat: 59.33, lon: 18.07 } }, { _key: '1280', _id: 'kommuner/1280', _rev: '_b', namn: 'Malmö', plats: null }, { _key: '2580', _id: 'kommuner/2580', _rev: '_c', namn: 'Luleå', taggar: ['norr'] }];
    const srv = { tokens: 0, current: '', restarted: false };
    const svc = recordingService('/arango', (c) => {
      const p = c.path.replace(/^.*\/arango/, '');
      if (p === '/_open/auth') {
        const body = JSON.parse(c.body || '{}');
        if (c.method !== 'POST' || body.username !== 'läsare' || body.password !== PW) return { status: 401, body: { error: true, code: 401, errorNum: 401, errorMessage: 'Wrong credentials' } };
        srv.tokens++; srv.current = jwtOf(srv.tokens);
        return { body: { jwt: srv.current } };
      }
      // A server that restarted no longer takes the token it gave before.
      if (srv.restarted && c.headers.Authorization !== 'Bearer ' + srv.current) return { status: 401, body: { error: true, code: 401, errorMessage: 'not authorized' } };
      if (c.headers.Authorization !== 'Bearer ' + srv.current) return { status: 401, body: { error: true, code: 401, errorMessage: 'not authorized' } };
      if (p === '/_api/database/user') return { body: { error: false, code: 200, result: ['_system', 'kommun'] } };
      if (p === '/_db/kommun/_api/collection') return { body: { error: false, code: 200, result: [{ name: '_graphs', isSystem: true, type: 2 }, { name: 'kommuner', isSystem: false, type: 2 }, { name: 'grannar', isSystem: false, type: 3 }] } };
      if (p === '/_db/kommun/_api/cursor' && c.method === 'POST') {
        const q = JSON.parse(c.body).query;
        if (/grannar/.test(q)) return { status: 201, body: { error: false, code: 201, hasMore: false, result: [{ _key: 'a', _id: 'grannar/a', _from: 'kommuner/0180', _to: 'kommuner/1280', _rev: '_x', typ: 'granne' }] } };
        return { status: 201, body: { error: false, code: 201, hasMore: true, id: '42', result: docs.slice(0, 2) } };
      }
      if (p === '/_db/kommun/_api/cursor/42' && c.method === 'PUT') return { body: { error: false, code: 200, hasMore: false, id: '42', result: docs.slice(2) } };
      return { status: 404, body: { error: true, code: 404, errorMessage: 'unknown path ' + c.method + ' ' + p } };
    });
    const ids = [];
    try {
      const r = await families.createConnector('arangodb', { baseUrl: BASE + '/arango', database: 'kommun', username: 'läsare', password: PW });
      const c = r.connector;
      ids.push(c.id);
      assert.equal(r.discoveryError, null, 'discovery ok: ' + r.discoveryError);
      assert.deepEqual(r.entities.map((e) => e.id + (e.edge ? ' (kanter)' : '')), ['grannar (kanter)', 'kommuner'], 'the collections, system ones left out, edges marked');
      assert.ok(c.auth.type === 'jwt' && c.auth.tokenUrl === BASE + '/arango/_open/auth', 'a sign-in that gives a JWT by default');
      assert.ok(!JSON.stringify(c).includes(PW) && secrets.get(c.id).password === PW, 'the password in api/secrets, not in the connector');
      assert.deepEqual(c.endpoints.map((e) => e.id), ['collection-grannar', 'collection-kommuner', 'aql']);
      assert.ok(c.endpoints.every((e) => e.readOnly && e.readOnly.language === 'aql'), 'every endpoint checks its AQL');
      const generic = c.endpoints[2];
      assert.deepEqual(generic.params[0].options.map((o) => o.value), ['kommun', '_system'], 'the databases the user may open, the chosen one first');
      assert.equal(c.endpoints[0].description, t('families.arangodb.edges'));
      const signIns = () => svc.calls.filter((x) => x.path.endsWith('/_open/auth'));
      assert.equal(signIns().length, 1, 'signed in once for the whole discovery');
      assert.equal(signIns()[0].method, 'POST');
      // A collection in two batches: POST /_api/cursor, then PUT /_api/cursor/{id} without a body; nested values as JSON, _rev dropped.
      const t1 = await runner.fetchTable(c, c.endpoints[1], {});
      assert.equal(t1.rows.length, 3, 'all three documents');
      assert.equal(t1.meta.pages, 2, 'two batches');
      assert.deepEqual(t1.columns, ['_key', '_id', 'namn', 'plats', 'taggar']);
      assert.equal(t1.rows[0][3], '{"lat":59.33,"lon":18.07}', 'a nested object is JSON text');
      assert.equal(t1.rows[2][4], '["norr"]', 'a list too');
      const cursor = svc.calls.filter((x) => /_api\/cursor/.test(x.path));
      assert.deepEqual(cursor.map((x) => x.method + ' ' + x.path.replace(/^.*\/arango/, '')), ['POST /_db/kommun/_api/cursor', 'PUT /_db/kommun/_api/cursor/42']);
      assert.deepEqual(JSON.parse(cursor[0].body), { query: 'FOR d IN `kommuner` LIMIT 100000 RETURN d', batchSize: 1000 });
      assert.equal(cursor[1].body, undefined, 'the next batch is asked for without a body');
      assert.ok(cursor.every((x) => x.headers.Authorization === 'Bearer ' + srv.current), 'the JWT as Bearer');
      // An edge collection: _from and _to, which Hantera offers as a graph.
      const t2 = await runner.fetchTable(c, c.endpoints[0], {});
      assert.deepEqual(t2.columns, ['_key', '_id', '_from', '_to', 'typ']);
      assert.deepEqual(D.require('data/facets').networkColumns(t2.columns), { from: '_from', to: '_to' }, 'an edge collection reads as a network');
      // The read-only check: a query that writes is refused before anything is sent.
      const before = svc.calls.length;
      for (const [aql, word] of [['FOR d IN kommuner REMOVE d IN kommuner', 'REMOVE'], ['INSERT { namn: "x" } INTO kommuner', 'INSERT'], ['FOR d IN kommuner UPDATE d WITH { namn: "x" } IN kommuner', 'UPDATE']]) {
        let e = null;
        try { await runner.fetchTable(c, generic, { aql, database: 'kommun' }); } catch (x) { e = x; }
        assert.equal(e && e.message, t('families.err.readonly', { word }), aql);
      }
      assert.equal(svc.calls.length, before, 'nothing was sent');
      const t3 = await runner.fetchTable(c, generic, { aql: "FOR d IN kommuner FILTER d.namn != 'UPDATE' RETURN d", database: 'kommun' });
      assert.equal(t3.rows.length, 3, 'a word in a string is no write');
      // A server that restarted: the token is fetched again once, and the batch is asked for again.
      srv.restarted = true; srv.current = 'old-no-more';
      const t4 = await runner.fetchTable(c, c.endpoints[1], {});
      assert.equal(t4.rows.length, 3, 'read after signing in again');
      assert.equal(signIns().length, 2, 'one new sign-in');
      // Basic instead of the token, and a wrong password in the sign-in.
      const r2 = await families.createConnector('arangodb', { baseUrl: BASE + '/arango', database: 'kommun', username: 'läsare', password: PW, login: 'basic', name: 'ArangoDB basic' }, { discover: false });
      ids.push(r2.connector.id);
      assert.equal(r2.connector.auth.type, 'basic');
      assert.deepEqual(r2.connector.endpoints.map((e) => e.id), ['aql'], 'without discovery the generic query remains');
      const r3 = await families.createConnector('arangodb', { baseUrl: BASE + '/arango', database: 'kommun', username: 'läsare', password: 'fel-lösen', name: 'ArangoDB fel' });
      ids.push(r3.connector.id);
      assert.ok(r3.discoveryError && r3.discoveryError.includes(t('api.err.token')) && !r3.discoveryError.includes('fel-lösen'), 'a refused sign-in is reported without the password: ' + r3.discoveryError);
      return 'ok';
    } finally {
      svc.stop();
      for (const id of ids) { await connectors.remove(id).catch(() => {}); await secrets.forget(id).catch(() => {}); D.require('api/auth').clearToken(id); }
    }
  }, 30000);

  test('families: SurrealDB lists its tables with INFO FOR DB, reads the last statement through /sql with the namespace in headers, and never sends a query that writes', async (assert) => {
    const svc = recordingService('/surreal', (c) => {
      const q = String(c.body || '');
      if (c.headers.Authorization !== 'Basic ' + btoa('root:root-pw')) return { status: 401, body: { code: 401, details: 'Authentication failed', description: 'Your authentication details are invalid.' } };
      if (/^INFO FOR DB/i.test(q)) return { body: [{ time: '1ms', status: 'OK', result: { analyzers: {}, functions: {}, params: {}, tables: { person: 'DEFINE TABLE person SCHEMALESS', kommun: 'DEFINE TABLE kommun SCHEMALESS' }, users: {} } }] };
      if (/trasig/.test(q)) return { body: [{ time: '1ms', status: 'ERR', result: 'The table \'trasig\' does not exist' }] };
      return { body: [{ time: '1ms', status: 'OK', result: null }, { time: '2ms', status: 'OK', result: [{ id: 'kommun:umea', namn: 'Umeå', plats: { lat: 63.83, lon: 20.26 } }, { id: 'kommun:lulea', namn: 'Luleå', folkmangd: 79000 }] }] };
    });
    const ids = [];
    try {
      const r = await families.createConnector('surrealdb', { baseUrl: BASE + '/surreal', namespace: 'test', database: 'kommuner', username: 'root', password: 'root-pw' });
      const c = r.connector;
      ids.push(c.id);
      assert.equal(r.discoveryError, null, 'discovery ok: ' + r.discoveryError);
      assert.deepEqual(r.entities.map((e) => e.id), ['kommun', 'person']);
      assert.equal(c.auth.type, 'basic');
      assert.deepEqual(c.endpoints.map((e) => e.id), ['table-kommun', 'table-person', 'surql']);
      const info = svc.calls[0];
      assert.ok(info.method === 'POST' && info.body === 'INFO FOR DB;' && info.headers['Surreal-NS'] === 'test' && info.headers['Surreal-DB'] === 'kommuner', 'INFO FOR DB posted with the namespace and database');
      // A table: the last statement's result, nested values as JSON.
      const t1 = await runner.fetchTable(c, c.endpoints[0], {});
      assert.deepEqual(t1.columns, ['id', 'namn', 'plats', 'folkmangd']);
      assert.deepEqual(t1.rows[0], ['kommun:umea', 'Umeå', '{"lat":63.83,"lon":20.26}', null]);
      const sent = svc.calls[svc.calls.length - 1];
      assert.equal(sent.body, 'SELECT * FROM `kommun` LIMIT 100000;');
      assert.ok(sent.headers['Surreal-NS'] === 'test' && sent.headers.Accept === 'application/json' && /text\/plain/.test(sent.headers['Content-Type']), 'the headers of /sql');
      // A statement that fails is the service's error.
      let e = null;
      try { await runner.fetchTable(c, c.endpoints[2], { surql: 'SELECT * FROM trasig;' }); } catch (x) { e = x; }
      assert.ok(e && e.message.includes('does not exist'), 'the failed statement: ' + (e && e.message));
      // The read-only check: nothing that writes is sent.
      const before = svc.calls.length;
      for (const [surql, word] of [['DELETE person;', 'DELETE'], ['SELECT * FROM (CREATE person SET namn = "x");', 'CREATE'], ['RELATE kommun:umea->granne->kommun:lulea;', 'RELATE'], ['SELECT fn::rensa() FROM person;', 'FN::'], ['DEFINE TABLE ny;', 'DEFINE']]) {
        let x = null;
        try { await runner.fetchTable(c, c.endpoints[2], { surql }); } catch (err) { x = err; }
        assert.equal(x && x.message, t('families.err.readonly', { word }), surql);
      }
      assert.equal(svc.calls.length, before, 'nothing was sent');
      // 1.x names the namespace and the database NS and DB; a token instead of a password.
      const r2 = await families.createConnector('surrealdb', { baseUrl: BASE + '/surreal', namespace: 'test', database: 'gammal', token: 'tok', version: '1' }, { discover: false });
      ids.push(r2.connector.id);
      assert.equal(r2.connector.auth.type, 'bearer');
      assert.deepEqual(r2.connector.endpoints[0].headers, { NS: 'test', DB: 'gammal', Accept: 'application/json' });
      assert.ok(r2.connector.id !== c.id, 'another database is another source');
      return 'ok';
    } finally {
      svc.stop();
      for (const id of ids) { await connectors.remove(id).catch(() => {}); await secrets.forget(id).catch(() => {}); }
    }
  }, 30000);

  test('families: the form in the workspace of Inhämta adds a source and opens it, and the same form as a dialog adds one too', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const dialog = D.require('ui/api/family-dialog');
    let id = null;
    try {
      shell.activate('inhamta');
      const btn = await waitFor(() => root.querySelector('[data-source="database"]'), 5000, 'the item Databas');
      assert.ok(btn, 'the way to add a database source is in the list');
      // In Inhämta the form is drawn in the workspace (F126 a): filled in and added, the new source opens there.
      /** @type {HTMLElement} */ (btn).click();
      await waitFor(() => root.querySelector('.dm-center [data-source-form="database"]'), 8000, 'the form in the workspace');
      const kind = /** @type {any} */ (root.querySelector('.dm-center [data-database-type]'));
      kind.value = 'sparql'; kind.dispatchEvent(new Event('change'));
      const address = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center [data-source-form="database"] [data-family-field="baseUrl"]'), 2000, 'the address'));
      address.value = BASE + '/sparql-form'; address.dispatchEvent(new Event('input'));
      const before = new Set((await connectors.list()).map((c) => c.id));
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-center [data-source-form="database"] dm-button')).find((b) => b.getAttribute('label') === t('families.add')).querySelector('button')).click();
      const made = await waitFor(async () => (await connectors.list()).find((c) => !before.has(c.id)), 8000, 'the source saved');
      await waitFor(() => root.querySelector('.dm-center .dm-api-view') && root.querySelector(`.dm-left [data-added="api:${made.id}"]`), 8000, 'opened, and among the added sources');
      assert.ok(!document.querySelector('dialog[open]'), 'no dialog');
      await connectors.remove(made.id);
      // From elsewhere the same form is a dialog.
      const p = dialog.open(shell.ctx, { family: 'sparql', values: { baseUrl: BASE + '/sparql-ui' } });
      const dlg = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'dialog');
      assert.ok(dlg.textContent.includes(t('families.sparql.cors')), 'CORS note shown');
      const add = Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('families.add'));
      /** @type {HTMLElement} */ (add.querySelector('button')).click();
      const connector = await p;
      assert.ok(connector && connector.id === 'sparql-tests', 'connector created: ' + (connector && connector.id));
      id = connector.id;
      assert.ok((await connectors.list()).some((c) => c.id === id));
      return 'ok';
    } finally {
      if (id) await connectors.remove(id).catch(() => {});
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      shell.activate('hantera');
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  }, 30000);
})();
