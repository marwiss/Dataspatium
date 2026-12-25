// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for an IFC5 model on a server (P-840): fetched once, then only changes go, each a JSON text; work without a net; others' changes put
 * before one's own; what both have changed is asked of; a proposal; and the answers a server refuses with. The server is made up here: it
 * keeps a model of its own in the app's store and answers as underlag/niva3-form.md says. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const facit = D.require('tests/fixtures/ifcx-change-facit');
  const FIRE = 'bsi::ifc::prop::FireRating';
  const created = [];
  const parts = () => D.ensure(['cde', 'ifcx', 'import'], () => ({ s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit'), importer: D.require('io/importers/ifcx-graph'), join: D.require('io/importers/ifcx-layers').join, opencde: D.require('api/families/opencde'), connectors: D.require('api/connectors'), lib: D.require('api/families/opencde-ifcx') }));
  const rows = async (id, sql, params) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; };
  const prop = async (id, path, name) => { const [x] = await rows(id, 'select egenskaper from data where id = ?', [path]); const v = x ? JSON.parse(String(x[0] || '{}'))[name] : undefined; return v === undefined ? null : v; };
  const all = async (id) => JSON.stringify([(await rows(id, 'select id, etikett, namn, egenskaper from data order by id')).map((r) => r.slice(0, 3).concat(Object.entries(JSON.parse(String(r[3] || '{}'))).map((x) => JSON.stringify(x)).sort())), (await rows(id, 'select kalla, mal, typ from _edges')).map(String).sort()]);
  const refused = async (run) => { try { await run(); } catch (err) { return err; } throw new Error('not refused'); };
  const sumOf = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
  const NAMES = { hus: 'Arkitekt', brand: 'Brand' };

  /**
   * A server with the model of the facit, after two changes of its own. Its answers are given in the place of api/families/opencde's
   * requests, which have tests of their own; every request is written down.
   */
  async function world(name, run) {
    const { s, edit, importer, join, opencde, connectors, lib } = await parts();
    const files = facit.LAYERS.map((l) => new File([JSON.stringify({ header: { id: l.id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'u-1', timestamp: '2026-12-23T10:02:00Z' }, data: l.data })], l.id + '.ifcx'));
    const theirs = (await importer.importFile(join(files), {}, name + ' (server)')).id; created.push(theirs);
    await edit.set(theirs, 'hus', 'vagg-a', FIRE, 'EI45');
    const server = { id: theirs, offline: false, refuse: /** @type {any} */ (null), lose: false, proposals: [], topics: /** @type {Map<string, string>} */ (new Map()), hidden: /** @type {Set<string>} */ (new Set()), page: 2, forbid: false, requests: /** @type {any[]} */ ([]), limits: { change_bytes: 100000 }, before: /** @type {any} */ (null) };
    const connector = { id: 'ifcx-server-test', name: 'Provservern', baseUrl: 'https://cde.example', family: { id: 'opencde' } };
    const root = '/documents/1.0/projects/p1/information-models/m1';
    const fail = (status, body) => Object.assign(new Error(`${connector.name}: ${status} ${(body || {}).message || ''}`), { status, code: (body || {}).code, detail: (body || {}).message });
    const receipt = (r) => (server.hidden.has(r.layer) ? { version: r.version, change: r.change, chain: r.chain, previous_chain: r.previous_chain, hidden: true } : { version: r.version, change: r.change, chain: r.chain, previous_chain: r.previous_chain, layer: r.layer, received_at: r.received_at, state: 'accepted', message: r.message });
    const seen = (layer) => { if (server.hidden.has(layer)) throw fail(404); };
    const answer = async (path, o) => {
      const method = o.method || 'GET'; const body = o.body ? new Uint8Array(await o.body.arrayBuffer()) : null;
      server.requests.push({ method, path, bytes: body, json: o.json, type: (o.headers || {})['Content-Type'] });
      if (server.offline) throw Object.assign(new Error('no net'), { kind: 'network' });
      const at = path.slice(root.length).split('?'); const query = new URLSearchParams(at[1] || ''); const list = await s.receipts(theirs); let m;
      if (at[0] === '/state') {
        const layers = [];
        for (const l of await s.layers(theirs)) {
          if (server.hidden.has(l.id)) continue;
          const its = list.filter((r) => r.layer === l.id).pop(); const file = await layerFile(l.id, list[list.length - 1].version);
          layers.push({ id: l.id, name: NAMES[l.id], version: its.version, chain: its.chain, sha256: await sumOf(file), on: !l.off });
        }
        const last = list[list.length - 1]; return { name, version: last.version, chain: last.chain, layers, layers_etag: await sumOf(new TextEncoder().encode(JSON.stringify(layers.map((l) => [l.id, l.on])))), hidden_layers: server.hidden.size };
      }
      if ((m = /^\/layers\/(.+)$/.exec(at[0]))) { seen(m[1]); return (await layerFile(m[1], Number(query.get('version')))).buffer; }
      if (at[0] === '/changes' && method === 'GET') { const last = list[list.length - 1]; return { receipts: list.filter((r) => r.version > Number(query.get('after'))).slice(0, Math.min(server.page, Number(query.get('limit')) || server.page)).map(receipt), latest: { version: last.version, chain: last.chain } }; }
      if (at[0] === '/changes' && method === 'POST') {
        if (server.before) { const f = server.before; server.before = null; await f(); }
        if (server.refuse) throw fail(server.refuse[0], server.refuse[1]);
        if (query.get('state') === 'proposal') {
          // The same once more has the topic it had; one that has been approved has its receipt.
          const sum = await sumOf(body); const there = list.find((r) => r.change === sum); if (there) return receipt(there);
          if (!server.topics.has(sum)) { server.proposals.push(body); server.topics.set(sum, 't-' + server.proposals.length); }
          if (server.lose) { server.lose = false; throw Object.assign(new Error('no net'), { kind: 'network' }); }
          return { state: 'proposal', change: sum, topic: server.topics.get(sum) };
        }
        let got; try { got = await s.addChange(theirs, body); } catch (err) { throw fail(facit.STATUS[err.code] || 400, { code: err.code, message: err.message }); }
        if (server.lose) { server.lose = false; throw Object.assign(new Error('no net'), { kind: 'network' }); }
        return Object.assign(receipt(got), { merged: got.merged });
      }
      if ((m = /^\/changes\/([0-9a-f]{64})\/message$/.exec(at[0]))) { if (server.forbid) throw fail(403, { code: 'forbidden' }); await s.setMessage(theirs, list.find((r) => r.change === m[1]).version, o.json.message); return null; }
      if ((m = /^\/changes\/([0-9a-f]{64})$/.exec(at[0]))) seen(list.find((r) => r.change === m[1]).layer);
      if (m) return new Uint8Array((await s.changeFile(theirs, m[1])).bytes).slice().buffer;
      throw fail(404);
    };
    /** What a layer says now, as one file: the layer by itself in a copy of the model, made without a word, as the app would choose it (another computer's work is not seen here). */
    const kept = new Map();
    const layerFile = async (layer, n) => {
      const key = `${layer} ${n}`;
      if (!kept.has(key)) { const copy = (await datasets.importBytes(await datasets.bytesOf(theirs), {}, { quiet: true })).id; created.push(copy); for (const l of await s.layers(copy)) if (l.id !== layer) await rows(copy, 'update _layers set off = 1 where id = ?', [l.id]); kept.set(key, new Uint8Array(await (await s.asFile(copy, n)).arrayBuffer())); }
      return kept.get(key).slice();
    };
    const real = { api: opencde.api, capabilities: opencde.capabilities, get: connectors.get };
    opencde.api = (c, path, o = {}) => (c.id === connector.id ? answer(path, o) : real.api(c, path, o));
    opencde.capabilities = async (c, o) => (c.id === connector.id ? { extensions: { ifcx_changes: { enabled: true, forms: [lib.FORM], limits: server.limits, proposals: true } } } : real.capabilities(c, o));
    connectors.get = async (id) => (id === connector.id ? connector : real.get(id));
    try {
      const meta = await lib.fetchModel(connector, { id: 'p1' }, 'm1'); created.push(meta.id);
      return await run({ id: meta.id, meta, server, theirs, s, edit, lib, connector });
    } finally { Object.assign(opencde, { api: real.api, capabilities: real.capabilities }); connectors.get = real.get; }
  }
  const posts = (server) => server.requests.filter((r) => r.method === 'POST');

  test('ifcx server: a model is fetched by its layers, and then a change is sent as JSON and nothing else', async (assert) => world('Hämtad', async ({ id, server, theirs, s, edit, lib }) => {
    assert.equal(await all(id), await all(theirs), 'the same graph');
    const [mine, its] = [await s.receipts(id), await s.receipts(theirs)]; const [a, b] = [mine[mine.length - 1], its[its.length - 1]];
    assert.deepEqual([a.version, a.chain, await s.firstOf(id)], [b.version, b.chain, 3], 'the server\'s number and chain');
    assert.deepEqual((await s.layers(id)).map((l) => [l.id, l.name]), [['hus', 'Arkitekt'], ['brand', 'Brand']]);
    const before = server.requests.length;
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ny klass' }); await edit.move(id, 'brand', 'vagg-b', 'plan2');
    assert.equal(server.requests.length, before, 'work sends nothing');
    assert.deepEqual([(await lib.state(id)).unsent.map((r) => r.version), (await lib.outgoing(id)).map((x) => [x.message, x.texts])], [[4, 5], [['Ny klass', ['EI90']], ['', []]]]);
    assert.deepEqual(await lib.send(id), { sent: 2, proposed: 0, came: 0 });
    const sent = posts(server); assert.deepEqual([sent.length, sent[0].type, sent[0].path], [2, 'application/json', '/documents/1.0/projects/p1/information-models/m1/changes']);
    assert.ok(sent.every((x) => x.bytes.length < 900), sent.map((x) => x.bytes.length).join(' ')); assert.equal(JSON.parse(new TextDecoder().decode(sent[0].bytes)).form, lib.FORM);
    assert.ok(!new TextDecoder().decode(sent[0].bytes).includes('Ny klass'), 'the words about it go by themselves');
    assert.equal((await s.receipts(theirs))[3].message, 'Ny klass');
    assert.deepEqual([await all(id) === await all(theirs), (await lib.state(id)).version, (await lib.state(id)).unsent.length], [true, 5, 0]);
    assert.deepEqual([await lib.send(id), await lib.fetchNew(id)], [{ sent: 0, proposed: 0, came: 0 }, { came: 0 }], 'nothing more');
    return sent.map((x) => x.bytes.length).join(' + ') + ' bytes';
  }), 60000);

  test('ifcx server: without a net the changes wait, and others\' go before them when it is back', async (assert) => world('Utan nät', async ({ id, server, theirs, s, edit, lib }) => {
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Min' }); await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI120');
    assert.equal((await refused(() => s.squash(id, 4))).message, D.t('ifcxgraph.change.err.unsent', { n: 3 }), 'not joined before they are sent');
    server.offline = true; const mine = await all(id);
    assert.equal((await refused(() => lib.send(id))).kind, 'network'); assert.deepEqual([await all(id), (await lib.state(id)).unsent.length], [mine, 2], 'all is here still');
    await edit.set(theirs, 'hus', 'dorr', 'bredd', 1010, { message: 'Deras' }); await edit.set(theirs, 'brand', 'vagg-b', FIRE, 'EI15'); server.offline = false;
    assert.deepEqual(await lib.fetchNew(id), { came: 2 });
    assert.equal(await prop(id, 'dorr', 'bredd'), 1010);
    assert.deepEqual((await s.receipts(id, 3)).map((r) => [r.version, r.message]), [[4, ''], [5, ''], [6, 'Min'], [7, '']], 'what others have written is not kept');
    assert.equal((await lib.messages(id)).get(4), 'Deras');
    assert.deepEqual((await lib.state(id)).unsent.map((r) => r.version), [6, 7]);
    // Another comes between: the first is sent, theirs put before the second.
    server.before = async () => { await edit.set(theirs, 'hus', 'fonster', 'bredd', 900); };
    const got = await lib.send(id); assert.equal(got.sent, 2); assert.equal(got.came, 1);
    assert.equal(await all(id), await all(theirs)); assert.deepEqual((await s.receipts(id)).map((r) => r.chain).slice(-5), (await s.receipts(theirs)).map((r) => r.chain).slice(-5), 'the same chain');
    // The answer is lost on its way back: the next time tells that it is there.
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 44); server.lose = true;
    assert.equal((await refused(() => lib.send(id))).kind, 'network'); const n = (await s.receipts(theirs)).length;
    await lib.send(id); assert.deepEqual([(await s.receipts(theirs)).length, (await lib.state(id)).unsent.length], [n, 0], 'not twice');
    return 'ok';
  }), 90000);

  test('ifcx server: what both have changed is asked of, and nothing is changed until it is answered', async (assert) => {
    for (const pick of ['model', 'change']) await world('Krock ' + pick, async ({ id, server, theirs, s, edit, lib }) => {
      await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90'); await edit.set(id, 'hus', 'dorr', 'bredd', 810); await edit.set(id, 'brand', 'plan1', 'hojd', 3);
      await edit.set(theirs, 'hus', 'vagg-a', FIRE, 'EI15');
      const before = [await all(id), (await s.receipts(id)).length]; const err = await refused(() => lib.send(id));
      assert.deepEqual([err.code, err.meetings.map((m) => [m.layer, m.conflicts.map((c) => [c.path, c.theirs.value, c.ours.value])])], ['version_conflict', [['hus', [['vagg-a', 'EI15', 'EI90']]]]]);
      assert.deepEqual([await all(id), (await s.receipts(id)).length], before, 'as it was');
      // Yet another comes while the person chooses: the choice was not of that, and is asked for again.
      await edit.set(theirs, 'hus', 'vagg-a', FIRE, 'EI20'); const again = await refused(() => lib.send(id, { picks: { at: err.at, layers: { hus: [pick] } } })); assert.deepEqual([again.code, again.at > err.at, await all(id) === before[0]], ['version_conflict', true, true]);
      const got = await lib.send(id, { picks: { at: again.at, layers: { hus: [pick] } } });
      assert.equal(got.sent, 2, 'the layer\'s changes as one, and the other layer\'s'); assert.equal(await all(id), await all(theirs));
      assert.deepEqual([await rows(theirs, "select o.value from _opinions o join _layers a on a.nr = o.layer where a.id = 'hus' and o.path = 'vagg-a' and o.name = ? order by o.change desc limit 1", [FIRE]), await prop(theirs, 'dorr', 'bredd')], [[[JSON.stringify(pick === 'model' ? 'EI20' : 'EI90')]], 810]);
      assert.ok(posts(server).length >= 3);
    });
    return 'ok';
  }, 120000);

  test('ifcx server: one who may not change a layer sends a proposal, and it is known again when it is approved', async (assert) => world('Förslag', async ({ id, server, theirs, s, edit, lib }) => {
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 50); server.refuse = [403, { code: 'forbidden' }];
    const err = await refused(() => lib.send(id)); assert.deepEqual([err.status, err.message], [403, D.t('ifcxserver.err.forbidden', { n: 4, server: 'Provservern', why: '' })]);
    server.refuse = null; server.lose = true; assert.equal((await refused(() => lib.send(id, { proposal: true }))).kind, 'network');
    assert.deepEqual(await lib.send(id, { proposal: true }), { sent: 0, proposed: 1, came: 0 });
    let st = await lib.state(id); assert.deepEqual([st.unsent.length, st.proposed.map((p) => p.topic)], [0, ['t-1']]); assert.equal(server.proposals.length, 1, 'the same once more is the same proposal');
    // Work after it goes before it, and others' before both.
    await edit.set(id, 'brand', 'plan1', 'hojd', 3); await edit.set(theirs, 'hus', 'dorr', 'bredd', 700);
    assert.equal((await lib.send(id)).sent, 1); st = await lib.state(id);
    assert.deepEqual([st.unsent.length, st.proposed.length, await prop(theirs, 'vagg-a', 'ljud'), await prop(id, 'vagg-a', 'ljud')], [0, 1, 40, 50]);
    await s.addChange(theirs, server.proposals[0]); assert.deepEqual(await lib.fetchNew(id), { came: 1 });
    st = await lib.state(id); assert.deepEqual([st.proposed.length, st.unsent.length, await all(id) === await all(theirs)], [0, 0, true]);
    return 'ok';
  }), 90000);

  test('ifcx server: a move in another layer than theirs is asked of, and nothing is left of it when it is undone', async (assert) => world('Flytt', async ({ id, theirs, s, edit, lib }) => {
    // The same wall is moved in two layers: it would hang in two places.
    const mine = await edit.move(id, 'brand', 'vagg-b', 'plan2'); await edit.set(id, 'hus', 'dorr', 'bredd', 700); await edit.move(theirs, 'hus', 'vagg-b', 'vagg-a');
    const before = await all(id); const err = await refused(() => lib.send(id)); assert.deepEqual([err.meetings.map((m) => [m.layer, m.conflicts.map((c) => c.reason)]), await all(id) === before], [[['brand', ['parent']]], true], err.message);
    await edit.undo(id, mine.version); await lib.send(id);
    assert.deepEqual([(await lib.state(id)).unsent.length, await all(id) === await all(theirs), await prop(theirs, 'dorr', 'bredd')], [0, true, 700]);
    return (await s.receipts(theirs)).length + ' versions';
  }), 60000);

  test('ifcx server: the answers it refuses with are told, and what does not hold is not taken in', async (assert) => world('Svar', async ({ id, server, theirs, s, edit, lib }) => {
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 50); const t = D.t; const named = (key, more) => t('ifcxserver.err.' + key, Object.assign({ n: 4, server: 'Provservern', why: '' }, more));
    for (const [status, key, why] of [[400, 'refused', 'fel fält'], [404, 'missing', ''], [413, 'toolarge', ''], [422, 'refused', 'saknas'], [423, 'locked', 'Bo har det.']]) {
      server.refuse = [status, { message: why }]; assert.equal((await refused(() => lib.send(id))).message, named(key, { why }), String(status));
    }
    server.refuse = null; server.limits = { change_bytes: 10 }; const count = posts(server).length;
    assert.ok((await refused(() => lib.send(id))).message.includes('10')); assert.equal(posts(server).length, count, 'too large is not sent'); server.limits = { change_bytes: 100000 };
    assert.equal((await lib.state(id)).unsent.length, 1, 'the change is here still');
    // Two at once: the second waits for no one.
    const first = lib.send(id); assert.equal((await refused(() => lib.send(id))).message, t('ifcxserver.err.busy')); await first;
    // Another history on the server: a chain that does not follow.
    await edit.set(theirs, 'hus', 'dorr', 'bredd', 700); await rows(theirs, "update _changes set chain = ? where nr = (select max(nr) from _changes)", ['a'.repeat(64)]);
    const before = await all(id); assert.equal((await refused(() => lib.fetchNew(id))).message, t('ifcxgraph.change.err.chain', { n: 5 })); assert.equal(await all(id), before);
    // Of a model of one's own there is no server to ask.
    assert.equal(await lib.state(theirs), null); assert.equal((await refused(() => lib.send(theirs))).message, t('ifcxserver.err.local'));
    return 'ok';
  }), 90000);

  /** A layer that is new on the server, or anywhere: a version of its own whose change is the layer's file. */
  async function addLayer(s, id, layer, data) {
    const bytes = new TextEncoder().encode(JSON.stringify({ header: { id: layer, ifcxVersion: 'ifcx_alpha' }, data })); const last = (await s.receipts(id)).pop(); const n = last.version + 1;
    const sum = await sumOf(bytes); const chain = await sumOf(new TextEncoder().encode(`${last.chain}\n${sum}\n`));
    await rows(id, "insert into _changes (nr, id, layer, file, header, imports, schemas, entries, chain) values (?, ?, -1, '', '{}', '[]', '{}', 0, ?)", [n, sum, chain]);
    await s.regroup(id, { version: n, chain }, (await s.layers(id)).map((l) => ({ id: l.id, on: !l.off })).concat([{ id: layer, on: true }]), [{ id: layer, version: n, chain, sha256: sum, name: layer + '.ifcx', bytes }], undefined);
  }
  const line = async (s, id) => (await s.layers(id)).map((l) => [l.id, l.off]);

  test('ifcx server: a new layer, and the layers in another order, come with what is new', async (assert) => world('Ordning', async ({ id, server, theirs, s, edit, lib }) => {
    const other = async () => { const l = (await s.layers(theirs)).map((x) => ({ nr: x.nr, off: x.off })); await s.arrange(theirs, l.reverse()); };
    await other(); const chain = (await s.receipts(id)).pop().chain;
    assert.deepEqual(await lib.fetchNew(id), { came: 0, moved: true }); assert.deepEqual([await line(s, id), await all(id) === await all(theirs), (await s.receipts(id)).pop().chain === chain], [[['brand', false], ['hus', false]], true, true]);
    const calls = server.requests.length; assert.deepEqual(await lib.fetchNew(id), { came: 0 }); assert.equal(server.requests.length, calls + 1, 'one question when nothing is new');
    // One's own order stands until the server's is another.
    await s.arrange(id, (await s.layers(id)).map((x) => ({ nr: x.nr, off: x.id === 'brand' }))); assert.deepEqual(await lib.fetchNew(id), { came: 0 }); assert.deepEqual(await line(s, id), [['brand', true], ['hus', false]]);
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 50);
    await edit.set(theirs, 'hus', 'dorr', 'bredd', 700); await addLayer(s, theirs, 'el', [{ path: 'vagg-a', attributes: { effekt: 5 }, children: { Uttag: 'uttag-1' } }, { path: 'uttag-1', attributes: { 'bsi::ifc::prop::Name': 'Uttag', stor: 'x'.repeat(5000) } }]);
    await edit.set(theirs, 'el', 'vagg-a', 'effekt', 7); await edit.set(theirs, 'hus', 'dorr', 'bredd', 710);
    assert.deepEqual(await lib.fetchNew(id), { came: 4, added: ['el'], moved: true });
    assert.deepEqual([await line(s, id), await prop(id, 'vagg-a', 'effekt'), await prop(id, 'vagg-a', 'ljud'), await prop(id, 'dorr', 'bredd')], [[['brand', false], ['hus', false], ['el', false]], 7, 50, 710]);
    const now = await s.receipts(id); assert.deepEqual([now.map((r) => r.version), now.slice(0, -1).map((r) => r.chain).slice(-4), await s.firstOf(id), (await lib.state(id)).unsent.length], [[2, 3, 4, 5, 6, 7, 8], (await s.receipts(theirs)).map((r) => r.chain).slice(-4), 7, 1]);
    assert.equal((await lib.send(id)).sent, 1); assert.equal(await all(id), await all(theirs));
    await edit.set(theirs, 'el', 'uttag-1', 'fas', 1); await edit.set(id, 'el', 'vagg-a', 'effekt', 9); assert.deepEqual([(await lib.send(id)).sent, await all(id) === await all(theirs)], [1, true], 'a layer as the others from then on');
    datasets.close(id); assert.equal(await all(id), await all(theirs));
    return 'ok';
  }), 90000);

  test('ifcx server: a layer that is not seen has its place in the chain and nothing else, and the model says that it is not whole', async (assert) => world('Dolt', async ({ server, theirs, s, edit, lib, connector }) => {
    await edit.set(theirs, 'brand', 'vagg-b', FIRE, 'EI15'); server.hidden.add('brand');
    const { id } = await lib.fetchModel(connector, { id: 'p1' }, 'm1'); created.push(id); const version = () => s.receipts(id).then((r) => r.pop());
    assert.deepEqual([await line(s, id), (await version()).version, (await version()).hidden, (await lib.state(id)).remote.hidden], [[['hus', false]], 4, true, 1]);
    const section = D.require('ui/bearbeta/ifcx-server').section({ state: await lib.state(id), ctx: { ui: { button: () => null }, shell: {} }, id }); assert.ok(section.content.some((x) => x && x.matches('[data-ifcx-unseen="1"]') && x.textContent === D.t('ifcxserver.unseen', { n: 1, shown: '1' })));
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 50); await edit.set(theirs, 'brand', 'vagg-b', FIRE, 'EI20'); await edit.set(theirs, 'hus', 'dorr', 'bredd', 700);
    assert.deepEqual(await lib.fetchNew(id), { came: 2 });
    assert.deepEqual((await s.receipts(id)).map((r) => [r.version, !!r.hidden]), [[3, false], [4, true], [5, true], [6, false], [7, false]]); assert.equal((await lib.send(id)).sent, 1);
    assert.equal((await version()).chain, (await s.receipts(theirs)).pop().chain);
    const n = (await version()).version; const archive = D.require('data/ifcx-archive'); const tried = await archive.check(await archive.write(id, n)); assert.deepEqual([tried.ok, tried.faults], [true, []], 'an archive has it too');
    assert.ok(!server.requests.some((r) => r.path.includes('/layers/brand') && r === server.requests[server.requests.length - 1]), 'it is never asked for');
    // What it refuses for the sake of such a layer is told without a name; what it names is told as it says.
    await edit.set(id, 'hus', 'vagg-a', 'ljud', 51); server.refuse = [422, { code: 'dangling_reference', message: 'saknas' }]; assert.equal((await refused(() => lib.send(id))).message, D.t('ifcxserver.err.unseen', { n: n + 1, server: 'Provservern' }));
    server.refuse = [400, { code: 'invalid_change', message: 'fel fält' }]; assert.equal((await refused(() => lib.send(id))).message, D.t('ifcxserver.err.refused', { n: n + 1, server: 'Provservern', why: 'fel fält' })); server.refuse = null; await lib.send(id);
    // It may be seen, is hidden again, and is changed meanwhile.
    server.hidden.clear(); assert.deepEqual((await lib.fetchNew(id)).added, ['Brand']); assert.deepEqual([await all(id) === await all(theirs), (await lib.state(id)).remote.hidden], [true, 0]);
    server.hidden.add('brand'); await edit.set(theirs, 'brand', 'vagg-b', FIRE, 'EI25');
    assert.deepEqual(await lib.fetchNew(id), { came: 1, lost: ['Brand'] }); assert.deepEqual([await line(s, id), await prop(id, 'vagg-b', FIRE)], [[['brand', true], ['hus', false]], 'EI30']);
    assert.deepEqual(await lib.fetchNew(id), { came: 0 }); server.hidden.clear();
    assert.deepEqual([(await lib.fetchNew(id)).added, await all(id) === await all(theirs), (await version()).chain === (await s.receipts(theirs)).pop().chain], [['Brand'], true, true]);
    return 'ok';
  }), 90000);

  test('ifcx server: what is written about a version is read from the server and never kept, and only its author takes it away', async (assert) => world('Ord', async ({ id, server, theirs, s, edit, lib }) => {
    await edit.set(theirs, 'hus', 'dorr', 'bredd', 700, { message: 'Enligt Bo' }); await lib.fetchNew(id); await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ny klass' }); await lib.send(id);
    assert.deepEqual([(await s.receipts(id)).map((r) => r.message).filter(Boolean), Array.from(await lib.messages(id))], [[], [[4, 'Enligt Bo'], [5, 'Ny klass']]]);
    assert.ok(!JSON.stringify(await rows(id, 'select message from _changes')).includes('Bo') && !JSON.stringify((await D.require('platform/storage/idb').steps(id)).map((x) => x.data.message)).includes('Bo'), 'nowhere in the dataset');
    const ui = D.require('ui/bearbeta/ifcx-server'); assert.equal(ui.written(id, await s.receipts(id)).find((v) => v.version === 4).message, 'Enligt Bo', 'the history shows it');
    server.forbid = true; assert.equal((await refused(() => lib.setMessage(id, 4, ''))).message, D.t('ifcxserver.err.author', { n: 4 })); assert.equal(lib.wordsOf(id).get(4), 'Enligt Bo');
    server.forbid = false; await s.setMessage(theirs, 4, ''); await lib.messages(id); assert.ok(!lib.wordsOf(id).has(4), 'taken away there, gone here');
    await lib.setMessage(id, 5, ''); assert.equal((await s.receipts(theirs)).find((r) => r.version === 5).message, '');
    // One that the server did not take stays here.
    server.forbid = true; await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI120', { message: 'Högre' }); await lib.send(id); assert.equal((await s.receipts(id)).pop().message, 'Högre');
    return 'ok';
  }), 60000);

  test('ifcx server: the project\'s models in Hantera offer it, where the server takes changes', async (assert) => world('Trädet', async ({ connector }) => {
    const opencde = D.require('api/families/opencde'); const place = D.require('ui/datasets/server-place'); const real = [opencde.informationModels, opencde.containersOf, place.hooks.onSelect, place.hooks.toast, opencde.signedIn];
    const places = D.require('platform/storage/places'); const pin = await places.pinServer(connector);
    try {
      opencde.informationModels = async () => [{ model_id: 'm1', name: 'Huset', member_count: 2 }]; opencde.containersOf = async () => null; opencde.signedIn = () => true;
      let chosen = ''; const said = []; place.hooks.onSelect = (id) => { chosen = id; }; place.hooks.toast = (text) => { said.push(text); };
      const [row] = await place.loadChildren({ id: `${place.PREFIX}${pin.id}|p|p1|m` });
      assert.equal(row.label, 'Huset'); assert.ok(row.trailing && row.trailing.matches('[data-server-ifcx="m1"]'), JSON.stringify([row.sub, said]));
      document.body.appendChild(row.trailing); /** @type {any} */ (row.trailing.querySelector('button') || row.trailing).click();
      for (let i = 0; i < 400 && !chosen && !said.length; i++) await new Promise((r) => setTimeout(r, 50));
      row.trailing.remove(); assert.ok(chosen, said.join()); created.push(chosen); assert.equal((await datasets.get(chosen)).kind, 'ifcx');
      return 'ok';
    } finally { [opencde.informationModels, opencde.containersOf, place.hooks.onSelect, place.hooks.toast, opencde.signedIn] = real; await places.forget(pin.id).catch(() => {}); }
  }), 60000);

  test('ifcx server: the section in the inspector sends and fetches, after the review', async (assert) => world('Panelen', async ({ id, server, theirs, edit, lib }) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const t = D.t;
    const waitFor = async (fn, label) => { for (let i = 0; i < 600; i++) { const v = await fn(); if (v) return v; await wait(50); } throw new Error('timeout waiting for ' + label); };
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ring Bo på bo.prov@example.org' }); await edit.set(theirs, 'hus', 'vagg-a', FIRE, 'EI15');
    const root = document.createElement('div'); root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      const unsent = () => { const p = root.querySelector('[data-ifcx-unsent]'); return p && p.getAttribute('data-ifcx-unsent'); };
      const press = (what) => { const b = root.querySelector(`[data-ifcx-server="${what}"]`); (b.querySelector('button') || b).click(); };
      await waitFor(() => unsent() === '1', 'the section');
      assert.ok(root.querySelector('[data-ifcx-unsent]').textContent === t('ifcxserver.unsent', { n: 1, shown: '1' }));
      press('send');
      const review = await waitFor(() => document.querySelector('dialog[open] [data-review-ifcx]'), 'the review'); assert.ok(review.querySelector('[data-review-ifcx-words]') && !review.querySelector('[data-review-ifcx-values]'));
      const go = (label) => { const b = Array.from(document.querySelectorAll('dialog[open] dm-button')).find((x) => x.textContent.trim() === label); /** @type {any} */ (b.querySelector('button') || b).click(); };
      go(t('review.continue'));
      const conflict = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-ifcx-conflict]'), 'the conflict')); conflict.value = 'change'; go(t('ifcxgraph.receive.apply'));
      await waitFor(async () => !(await lib.state(id)).unsent.length && unsent() === '0', 'sent');
      assert.equal(await all(id), await all(theirs)); const s = D.require('data/ifcx-store');
      assert.ok((await s.receipts(theirs)).every((r) => !r.message), 'the words with an address did not go'); assert.ok(!server.requests.some((r) => r.json));
      return 'ok';
    } finally { for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); }
  }), 120000);

  test('ifcx server: after a fetch the words say that the versions are merged, and how many changes of one\'s own lie after the server\'s (P-939)', (assert) => {
    const { cameWords, sentWords } = D.require('ui/bearbeta/ifcx-server'); const t = D.t;
    assert.equal(cameWords({ came: 2, own: 1 }), [t('ifcxserver.came', { n: 2, shown: '2' }), t('ifcxserver.merged', { n: 1, shown: '1' })].join(' '));
    assert.equal(cameWords({ came: 1, own: 0 }), [t('ifcxserver.came', { n: 1, shown: '1' }), t('ifcxserver.taken')].join(' '));
    assert.equal(cameWords({ came: 0, own: 3 }), t('ifcxserver.came.none'), 'nothing came, nothing merged');
    assert.ok(sentWords({ sent: 2, proposed: 0, came: 1 }).endsWith(t('ifcxserver.merged', { n: 2, shown: '2' }))); assert.ok(!/[{}|]/.test(cameWords({ came: 2, own: 2 })));
  });

  test('ifcx server: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
