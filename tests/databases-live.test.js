// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's own readers against real databases (P-328): api/bridge through the two bridges, and api/families/databases with
 * api/runner, and api/families/neo4j straight from the page. Runs only when tools/check_databases.py has started the databases and
 * gives the address of what it made: ?databases=<address of a JSON with the bridges, the sources and their throwaway passwords>;
 * otherwise it is skipped. No password is written in a line or a message.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const where = new URLSearchParams(location.search).get('databases') || '';
  if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(where)) {
    test('databases live: skipped', async () => 'skipped: tools/check_databases.py gives ?databases=<address>');
    return;
  }
  const bridge = D.require('api/bridge');
  const datasets = D.require('data/datasets');
  const families = D.require('api/families/databases');
  const geo = D.require('data/geo');
  const neo4j = D.require('api/families/neo4j');
  const runner = D.require('api/runner');
  const t = D.t;
  let read = null;
  const config = () => { if (!read) read = fetch(where).then((r) => r.json()); return read; };
  const failure = async (promise) => { try { await promise; } catch (err) { return err; } return null; };
  /** A dataset's columns with their types, and its rows as objects; the dataset is removed. */
  async function stored(meta) {
    try {
      const cols = await datasets.columns(meta.id);
      const rows = await datasets.query(meta.id, { limit: 5000 });
      return { types: Object.fromEntries(cols.map((c) => [c.name, c.type])), rows: rows.map((r) => Object.fromEntries(cols.map((c, i) => [c.name, r[i]]))) };
    } finally { await datasets.remove(meta.id); }
  }
  /** What is missing or different of `want` in a row, as text; '' when all is there. */
  const differs = (row, want) => Object.entries(want).filter(([k, v]) => row[k] !== v).map(([k, v]) => `${k}: ${JSON.stringify(row[k])} for ${JSON.stringify(v)}`).join('; ');

  for (const which of ['python', 'powershell']) {
    test(`databases live: tables of MySQL, MariaDB, PostgreSQL and MongoDB become datasets through the ${which} bridge`, async (assert) => {
      const c = await config();
      const b = c.bridges.find((x) => x.name === which);
      if (!b) return 'skipped: no ' + which + ' bridge here';
      const notes = [];
      try {
        await bridge.connect(b.url, b.token);
        for (const [kind, given] of Object.entries(c.sources)) {
          if (kind === 'mongodb' && which === 'powershell') continue;
          const source = Object.assign({}, given, which === 'powershell' && kind === 'mysql' ? { tls: 'required' } : {});
          const names = (await bridge.tables(source)).map((x) => x.name);
          assert.ok(names.includes('mätvärden') && names.includes('serie'), kind + ': ' + names.join(', '));
          const meta = await bridge.importTable(source, { table: 'mätvärden' });
          const kept = JSON.stringify(await datasets.get(meta.id));
          const secret = given.password || decodeURIComponent(/:([^:@/]*)@/.exec(given.uri)[1]);
          assert.ok(!kept.includes(secret), kind + ': the password is in the dataset');
          const again = await runner.refreshDataset(meta.id);
          assert.equal(again.rows, kind === 'mongodb' ? 2 : 3, kind + ': fetched again');
          const got = await stored(meta);
          const row = got.rows[0];
          const want = kind === 'mongodb' ? { namn: c.name, antal: 42, stort: c.big, andel: 0.094, tid: '2024-02-29 12:00:00' } : { namn: c.name, antal: 42, stort: c.big, summa: c.long, andel: 0.094, tid: '2024-02-29 12:00:00', tomt: null };
          assert.equal(differs(row, want), '', kind);
          assert.equal(got.types.stort, 'text', kind + ': a 64-bit number');
          if (kind !== 'mongodb') {
            assert.equal(String(row.dag).slice(0, 10), '2024-02-29', kind + ': a date');
            const g = geo.parseGeometry(row.geom);
            assert.deepEqual(g && g.coordinates, kind === 'postgres' ? [674032, 6580821.25] : [18.07, 59.33], kind + ': ' + row.geom);
          }
          const some = await bridge.rows(source, 'serie', 10);
          assert.ok(some.rows.length === 10 && some.truncated, kind + ': the first ten');
          const wrong = await failure(bridge.tables(given.uri ? { kind, uri: given.uri.replace(secret, 'fel-losen') } : Object.assign({}, source, { password: 'fel-losen' })));
          assert.ok(wrong && !wrong.message.includes('fel-losen') && !wrong.message.includes(secret), kind + ': a wrong password: ' + (wrong && wrong.message));
          if (kind !== 'mongodb') {
            const refused = await failure(bridge.query(source, 'DELETE FROM serie', { approved: true }));
            assert.equal(refused && refused.message, t('bridge.err.readonly'), kind);
          }
          notes.push(`${kind} ${Object.entries(got.types).map(([k, v]) => k + ':' + v).join(' ')}`);
        }
      } finally { await bridge.disconnect(); }
      return notes.join(' | ');
    }, 180000);
  }

  /** What each service over HTTP is asked and must answer: the values of one row, found by its name. */
  const WANT = {
    postgrest: { antal: 42, andel: 0.094, tomt: null, dag: '2024-02-29' },
    clickhouse: { andel: 0.094, tomt: null, dag: '2024-02-29' },
    odata: { andel: 0.094, tomt: null },
  };
  for (const service of ['postgrest', 'clickhouse', 'couchdb', 'opensearch', 'arangodb', 'surrealdb', 'odata']) {
    test(`databases live: ${service} from its address: tables, values, pages, a wrong password and a stop`, async (assert) => {
      const c = await config();
      const s = c.http[service];
      if (!s) return 'skipped: ' + service + ' is not here';
      const made = await families.createConnector(s.family, Object.assign({ name: 'prov ' + service }, s.values));
      assert.equal(made.discoveryError, null, 'the list of tables');
      const names = made.entities.map((e) => e.name);
      assert.ok(names.includes(s.table), names.join(', '));
      const endpoint = (name) => made.connector.endpoints.find((e) => e.name === name);
      const table = await runner.fetchTable(made.connector, endpoint(s.table), {});
      const got = await stored(await runner.toDataset(table, { name: s.table }));
      const row = got.rows.find((r) => r.namn === c.name);
      assert.ok(row, 'the row with åäö among ' + JSON.stringify(got.rows).slice(0, 400));
      assert.equal(differs(row, Object.assign({ stort: c.big }, WANT[service])), '');
      const notes = [Object.entries(got.types).map(([k, v]) => k + ':' + v).join(' '), JSON.stringify(row).slice(0, 500)];
      if (s.serie) {
        const all = await runner.fetchTable(made.connector, endpoint(s.serie), {});
        assert.equal(all.rows.length, 2500, 'every page');
        assert.ok(all.meta.pages > 1, 'in pages');
        const keys = all.columns.indexOf(all.columns.find((x) => /^(id|_id|_key)$/.test(x)));
        assert.equal(new Set(all.rows.map((r) => r[keys])).size, 2500, 'each row once');
        const first = await runner.fetchTable(made.connector, endpoint(s.serie), {}, { maxPages: 1 });
        assert.ok(first.meta.truncated && first.rows.length < 2500, 'one page, told as cut');
      }
      const stop = new AbortController();
      const slow = service === 'clickhouse' ? { query: 'SELECT sleep(3) FORMAT JSON' } : {};
      const pending = failure(runner.fetchTable(made.connector, service === 'clickhouse' ? endpoint(t('families.generic.sql')) : endpoint(s.serie || s.table), slow, { signal: stop.signal }));
      setTimeout(() => stop.abort(), service === 'clickhouse' ? 400 : 0);
      const stopped = await pending;
      assert.equal(stopped && stopped.kind, 'aborted', String(stopped));
      if (s.values.password) {
        const bad = await families.createConnector(s.family, Object.assign({}, s.values, { name: 'fel ' + service, password: 'fel-losen' }));
        assert.ok(bad.discoveryError && !bad.discoveryError.includes('fel-losen'), 'a wrong password: ' + bad.discoveryError);
        notes.push(bad.discoveryError);
      }
      return notes.join(' | ');
    }, 90000);
  }

  test('databases live: InfluxDB and a SPARQL store answer the user\'s own question', async (assert) => {
    const c = await config();
    const notes = [];
    if (c.http.influxdb) {
      const made = await families.createConnector('influxdb', Object.assign({ name: 'prov influx' }, c.http.influxdb.values));
      assert.equal(made.discoveryError, null); assert.ok(made.entities.some((e) => e.name === 'matning'), JSON.stringify(made.entities));
      const table = await runner.fetchTable(made.connector, made.connector.endpoints[0], { flux: 'from(bucket: "matning") |> range(start: 2024-01-01T00:00:00Z)' });
      const got = await stored(await runner.toDataset(table, { name: 'luft' }));
      const text = JSON.stringify(got.rows);
      assert.ok(got.rows.length === 3 && text.includes('Älvdalen') && text.includes('Malmö'), text.slice(0, 600));
      const one = await runner.fetchTable(made.connector, made.connector.endpoints[0], { flux: 'from(bucket: "matning") |> range(start: 2024-01-01T00:00:00Z) |> filter(fn: (r) => r._field == "antal")' });
      const count = await stored(await runner.toDataset(one, { name: 'antal' }));
      assert.ok(count.rows.length === 1 && JSON.stringify(count.rows).includes(`"${c.big}"`), JSON.stringify(count.rows));
      notes.push(Object.entries(got.types).map(([k, v]) => k + ':' + v).join(' '));
      const bad = await families.createConnector('influxdb', Object.assign({}, c.http.influxdb.values, { name: 'fel influx', token: 'fel-losen' }));
      assert.ok(bad.discoveryError && !bad.discoveryError.includes('fel-losen'), bad.discoveryError);
    }
    if (c.http.oxigraph) {
      const made = await families.createConnector('sparql', Object.assign({ name: 'prov sparql' }, c.http.oxigraph.values));
      const table = await runner.fetchTable(made.connector, made.connector.endpoints[0], { query: 'SELECT ?s ?namn ?stort WHERE { ?s <urn:namn> ?namn OPTIONAL { ?s <urn:stort> ?stort } } ORDER BY ?s' });
      const got = await stored(await runner.toDataset(table, { name: 'sparql' }));
      assert.deepEqual(got.rows.map((r) => [r.s, r.namn, r.stort]), [['urn:a', c.name, c.big], ['urn:b', 'Malmö', null]], JSON.stringify(got.rows));
      const bad = await failure(runner.fetchTable(made.connector, made.connector.endpoints[0], { query: 'SELECT fel' }));
      assert.ok(bad, 'a question that does not parse'); notes.push(bad.message.slice(0, 160));
    }
    return notes.join(' | ') || 'skipped: neither is here';
  }, 60000);

  /** What a person writes where the kind asks for a question of one's own: the field's text, the question, and what the answer holds. */
  const ASK = {
    influxdb: () => ['families.param.flux', 'from(bucket: "matning") |> range(start: 2024-01-01T00:00:00Z)', 'Älvdalen'],
    oxigraph: () => ['families.param.sparql', 'SELECT ?s ?namn ?stort WHERE { ?s <urn:namn> ?namn OPTIONAL { ?s <urn:stort> ?stort } } ORDER BY ?s', 'Malmö'],
    postgraphile: () => ['families.param.query', '{ __schema { queryType { fields { name } } } }', 'ommun'],
  };
  test('databases live: every kind of database is added in Inhämta by its form, refused with a wrong password, asked, saved as a dataset and taken away again (P-1788)', async (assert) => {
    const c = await config(); const P = await D.require('tests/person').start(); const notes = []; const failed = []; const made = [];
    const words = (/** @type {string} */ key) => t(key);
    try {
      D.require('platform/consent').setAsker(async () => ({ allow: true, remember: false }));
      for (const service of ['postgrest', 'odata', 'postgraphile', 'couchdb', 'clickhouse', 'opensearch', 'oxigraph', 'influxdb', 'arangodb', 'surrealdb']) {
        const s = c.http[service]; if (!s) { notes.push(service + ' is not here'); continue; }
        let source = '';
        try {
          await P.mode('inhamta'); await P.press('.dm-left [data-source="database"]', 'Extern databas');
          const form = '.dm-center [data-source-form="database"] ';
          await P.choose(form + '[data-family-form] > dm-select', s.family, 'the kind ' + s.family);
          const own1 = async () => (await D.require('api/connectors').list()).filter((/** @type {any} */ x) => !x.preset && x.id.startsWith(s.family + '-')); for (const x of await own1()) await D.require('api/connectors').remove(x.id); // left by the tests before: the same address gives the same id
          const fill = async (/** @type {any} */ values) => { for (const [k, v] of Object.entries(values)) await P.write(`${form}[data-family-field="${k}"]`, v, k); };
          const secret = s.values.password ? 'password' : s.values.token ? 'token' : '';
          if (secret) {
            await fill(Object.assign({}, s.values, { [secret]: 'fel-losen' })); await P.press(P.named(words('families.add')), 'Lägg till källa');
            const no = await P.until(form + '[data-family-unanswered]', 'the refusal of a wrong password', 20000); assert.ok(!no.textContent.includes('fel-losen'), no.textContent); assert.ok(no.textContent.trim().length > 40, 'and says why');
            await fill({ [secret]: s.values[secret] });
          } else await fill(s.values);
          await P.press(P.named(words('families.add')), 'Lägg till källa');
          const added = await P.until('.dm-center .dm-api-fields', 'the source opened: ' + ((P.see(form + '.dm-error') || {}).textContent || ''), 20000); assert.ok(added);
          source = ((await own1())[0] || {}).id || ''; assert.ok(source, 'kept among the sources');
          const own = ASK[service] && ASK[service]();
          if (own) await P.write(`.dm-center .dm-api-fields dm-input[label^="${words(own[0])}"]`, own[1], 'the question');
          else if (P.see(`.dm-center dm-select[label="${words('api.endpoint')}"]`)) await P.choose(`.dm-center dm-select[label="${words('api.endpoint')}"]`, new RegExp('^' + s.table + '$'), 'the table ' + s.table);
          await P.press(P.named(words('api.fetch')), 'Hämta');
          const save = await (async () => { for (const end = performance.now() + 30000; ;) { const b = P.named(words('api.save'))(); if (b) return b; const e = P.see('.dm-center .dm-card .dm-error'); if (e) throw new Error('refused: ' + e.textContent); if (performance.now() > end) throw new Error('timeout waiting for the answer'); await new Promise((r) => setTimeout(r, 60)); } })();
          await P.write(`.dm-center .dm-api-save dm-input[label="${words('api.name')}"]`, 'Prov ' + service, 'the name'); await P.press(save, 'Spara');
          await P.until('.dm-center .dm-success', 'saved', 20000);
          const ds = P.shell.store.get().datasets.find((/** @type {any} */ d) => d.name === 'Prov ' + service); assert.ok(ds, 'in the list'); made.push(ds.id);
          const rows = JSON.stringify(await datasets.query(ds.id, { limit: 5000 })); assert.ok(rows.includes(own ? own[2] : c.name), rows.slice(0, 300));
          assert.ok(!secret || !JSON.stringify(await datasets.get(ds.id)).includes(s.values[secret]), 'the password is in no dataset');
          notes.push(`${service} ${ds.rowCount}`);
        } catch (err) { failed.push(`${service}: ${(err && err.message) || err}`); }
        // Taken away by its cross in the list of sources.
        if (source) try {
          await P.press(`.dm-left [data-remove-source="api:${source}"]`, 'the cross'); const ok = await P.until('.dm-dialog-actions', 'the question before it goes', 5000); const all = ok.querySelectorAll('button'); all[all.length - 1].click();
          for (const end = performance.now() + 8000; await D.require('api/connectors').get(source);) { if (performance.now() > end) throw new Error('still among the sources'); await new Promise((r) => setTimeout(r, 60)); }
        } catch (err) { failed.push(`${service} taken away: ${(err && err.message) || err}`); await D.require('api/connectors').remove(source); }
      }
      assert.deepEqual(failed, [], failed.join(' | '));
    } finally { P.leave(); for (const id of made) await datasets.remove(id); }
    return notes.join(' | ');
  }, 400000);

  test('databases live: a GraphQL service answers the user\'s own question, with variables, and its errors are told', async (assert) => {
    const c = await config();
    const s = c.http.postgraphile;
    if (!s) return 'skipped: postgraphile is not here';
    const made = await families.createConnector('graphql', Object.assign({ name: 'prov graphql' }, s.values));
    const ask = (query, more = {}) => runner.fetchTable(made.connector, made.connector.endpoints[0], Object.assign({ query }, more));
    const schema = await ask('{ __schema { queryType { fields { name } } } }');
    const field = schema.rows.flat().map(String).join(' ').match(/allKommun\w*/);
    assert.ok(field, JSON.stringify(schema.rows).slice(0, 400));
    const got = await stored(await runner.toDataset(await ask(`{ ${field[0]}(orderBy: ID_ASC) { nodes { id namn stort dag andel tomt } } }`), { name: 'graphql' }));
    assert.equal(got.rows.length, 2, JSON.stringify(got.rows));
    assert.equal(differs(got.rows[0], { id: 1, namn: c.name, stort: c.big, dag: '2024-02-29', tomt: null }), '');
    assert.equal(Number(got.rows[0].andel), 0.094);
    const wrong = await failure(ask('{ finnsInte }'));
    assert.ok(wrong && wrong.message.includes('finnsInte'), String(wrong && wrong.message));
    return Object.entries(got.types).map(([k, v]) => k + ':' + v).join(' ') + ' | ' + wrong.message;
  }, 60000);

  test('databases live: Memgraph over Bolt: values, a graph, a limit, a stop, a wrong password and nothing kept of a write', async (assert) => {
    const c = await config();
    const s = c.http.memgraph;
    if (!s) return 'skipped: memgraph is not here';
    const make = (more) => families.createConnector('neo4j', Object.assign({ name: 'prov memgraph' }, s.values, more), { discover: false }).then((r) => r.connector);
    const connector = await make({});
    const got = await neo4j.run(connector, 'MATCH (a:Kommun)-[r]->(b) RETURN a.namn AS namn, a.stort AS stort, a.andel AS andel, a.dag AS dag, a.plats AS plats, a.lista AS lista, a.saknas AS tomt');
    assert.deepEqual(got.rows, [[c.name, c.big, 0.094, '2024-02-29', '18.07 59.33', '[1,2]', null]], JSON.stringify(got.rows));
    const graph = await neo4j.run(connector, 'MATCH (a:Kommun)-[r]->(b) RETURN a, r, b');
    assert.equal(graph.graph.nodes.length, 2); assert.equal(graph.graph.edges.length, 1); assert.equal(graph.graph.edges[0].type, 'GRANSAR_TILL');
    const cut = await neo4j.run(connector, 'UNWIND range(1, 100000) AS n RETURN n', { maxRows: 10 });
    assert.ok(cut.rows.length === 10 && cut.truncated, 'ten rows');
    const t0 = performance.now();
    const slow = await failure(neo4j.run(connector, 'UNWIND range(1, 1000000) AS n UNWIND range(1, 1000) AS m RETURN count(n * m)', { txTimeoutMs: 1000 }));
    assert.ok(slow && performance.now() - t0 < 40000, 'stopped by its time: ' + (slow && slow.message));
    const write = await failure(neo4j.run(connector, 'CREATE (n:Kommun) RETURN n.namn'));
    assert.deepEqual((await neo4j.run(connector, 'MATCH (n:Kommun) RETURN count(n) AS n')).rows, [[2]], 'nothing written is kept: ' + (write && write.message));
    const shown = await neo4j.run(connector, 'SHOW INDEX INFO');
    const wrong = await failure(neo4j.run(await make({ name: 'fel memgraph', password: 'fel-losen' }), 'RETURN 1'));
    assert.equal(wrong && wrong.message, t('neo4j.err.unauthorized', { host: neo4j.hostOf(s.values.baseUrl) }));
    return `${slow.message} | a write: ${write ? write.message : 'taken, and rolled back'} | ${shown.columns.join(', ')}`;
  }, 90000);

  test('databases live: Neo4j over Bolt: values, a graph, a limit, a stop, a wrong password and no writes', async (assert) => {
    const c = await config();
    const s = c.http.neo4j;
    if (!s) return 'skipped: neo4j is not here';
    const make = (more) => families.createConnector('neo4j', Object.assign({ name: 'prov neo4j' }, s.values, more), { discover: false }).then((r) => r.connector);
    const connector = await make({});
    const got = await neo4j.run(connector, 'MATCH (a:Kommun)-[r]->(b) RETURN a.namn AS namn, a.stort AS stort, a.andel AS andel, a.dag AS dag, a.tid AS tid, a.plats AS plats, a.lista AS lista, a.saknas AS tomt');
    assert.deepEqual(got.rows, [[c.name, c.big, 0.094, '2024-02-29', '2024-02-29T13:00:00+01:00', '18.07 59.33', '[1,2]', null]], JSON.stringify(got.rows));
    const graph = await neo4j.run(connector, 'MATCH (a:Kommun)-[r]->(b) RETURN a, r, b');
    assert.equal(graph.graph.nodes.length, 2); assert.equal(graph.graph.edges.length, 1); assert.equal(graph.graph.edges[0].type, 'GRANSAR_TILL');
    const t0 = performance.now();
    const cut = await neo4j.run(connector, 'UNWIND range(1, 100000000) AS n RETURN n', { maxRows: 10 });
    assert.ok(cut.rows.length === 10 && cut.truncated && performance.now() - t0 < 15000, `ten rows after ${Math.round(performance.now() - t0)} ms`);
    const slow = await failure(neo4j.run(connector, 'UNWIND range(1, 100000000) AS n UNWIND range(1, 1000) AS m RETURN count(n * m)', { txTimeoutMs: 1000 }));
    assert.ok(slow && performance.now() - t0 < 40000, 'stopped by its time: ' + (slow && slow.message));
    const write = await failure(neo4j.run(connector, 'CREATE (n:Kommun) RETURN n'));
    assert.ok(write && /read|write/i.test(write.message), 'a write: ' + (write && write.message));
    const wrong = await failure(neo4j.run(await make({ name: 'fel neo4j', password: 'fel-losen' }), 'RETURN 1'));
    assert.equal(wrong && wrong.message, t('neo4j.err.unauthorized', { host: neo4j.hostOf(s.values.baseUrl) }));
    return `${slow.message} | ${write.message}`;
  }, 90000);
})();
