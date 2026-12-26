// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for the sources, new datasets and their care, the package, the lookups and the pictures (P-2784): a source
 * is listed and fetched from without the net, a new dataset of each kind is made, one is renamed, copied and laid in the trash, a
 * package is made only after the review, and the AI's lookups and pictures answer as commands. Own test data; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands');
  const datasets = D.require('data/datasets');
  const connectors = D.require('api/connectors');
  const t = D.require('ui/i18n').t;
  commands.setStrict(true); // every answer is compared with the register
  const yes = { approve: async () => true };
  /** @type {string[]} */ const created = [];
  const run = async (name, args, options = yes) => { const r = await commands.run(name, args, options); if (r.ok && r.result.id && name !== 'delete_dataset') created.push(r.result.id); return r; };
  const table = async (name) => { const d = await datasets.create({ name, columns: [{ name: 'rum', type: 'text' }], rows: [['Hall'], ['Kök']] }); created.push(d.id); return d; };
  /** Replaces functions of a module for the time of the work. */
  async function stubbed(module, fns, work) {
    const kept = {}; for (const k of Object.keys(fns)) { kept[k] = module[k]; module[k] = fns[k]; }
    try { return await work(); } finally { Object.assign(module, kept); }
  }

  test('commands-sources: the sources are listed with their endpoints, and an endpoint is fetched into a dataset with where it came from', async (assert) => {
    const source = { format: D.require('api/schema').FORMAT_ID, id: 'kommandokalla', name: 'Kommandokälla', baseUrl: 'dataspatium-asset://tests/kommandokalla', auth: { type: 'none' }, endpoints: [
      { id: 'rum', name: 'Rum', method: 'GET', path: '/rum', params: [{ name: 'q', label: 'Sök', in: 'query', type: 'string' }], response: { format: 'json', path: 'items' } },
      { id: 'hus', name: 'Hus', method: 'GET', path: '/hus', response: { format: 'json', path: 'items' } },
    ] };
    const asked = [];
    D.net.virtual('tests/kommandokalla/', async (url) => { asked.push(new URL(url).searchParams.get('q')); return { kind: 'text', data: JSON.stringify({ items: [{ namn: 'Hall', area: 4 }, { namn: 'Kök', area: 12 }] }) }; });
    const list = connectors.list;
    try {
      await stubbed(connectors, { list: async (...a) => (await list.apply(connectors, a)).concat([source]) }, async () => {
        const found = await run('list_sources', { kind: 'api', text: 'kommandokälla', source: null });
        assert.ok(found.ok && found.result.sources.length === 1 && found.result.sources[0].id === 'kommandokalla' && found.result.sources[0].ready, JSON.stringify(found));
        const one = await run('list_sources', { source: 'Kommandokälla' });
        assert.ok(one.ok, one.error);
        assert.deepEqual(one.result.endpoints.map((e) => [e.id, e.parameters.map((p) => p.name)]), [['rum', ['q']], ['hus', []]]);
        const all = await run('list_sources', {});
        assert.ok(all.ok, all.error);
        assert.ok(['example', 'boundaries'].every((k) => all.result.sources.some((s) => s.kind === k)), 'the examples and the boundaries');
        const servers = (await list.call(connectors)).filter((c) => ['opencde', 'neo4j'].includes((c.family || {}).type)).map((c) => c.id);
        assert.ok(!all.result.sources.some((s) => servers.includes(s.id)), 'the servers have their own commands');

        const refused = await run('fetch_source', { source: 'kommandokalla', endpoint: 'rum' }, {});
        assert.ok(!refused.ok && refused.refused && !asked.length, 'nothing is fetched before the approval');
        const alone = await run('fetch_source', { source: 'kommandokalla', endpoint: 'rum' }, { trusted: true, unattended: true });
        assert.ok(!alone.ok && !asked.length, 'nor when nobody is there');
        const which = await run('fetch_source', { source: 'kommandokalla' });
        assert.ok(!which.ok && which.error.includes('rum, hus') && !asked.length, which.error);
        const odd = await run('fetch_source', { source: 'kommandokalla', endpoint: 'rum', values: { x: 1 } });
        assert.ok(!odd.ok && odd.error.includes('x') && odd.error.includes('q') && !asked.length, odd.error);
        const got = await run('fetch_source', { source: 'kommandokalla', endpoint: 'Rum', values: { q: 'hall' }, name: 'Hämtade rum' });
        assert.ok(got.ok, got.error);
        assert.deepEqual([got.result.name, got.result.rows, asked], ['Hämtade rum', 2, ['hall']]);
        const meta = (await datasets.list()).find((d) => d.id === got.result.id);
        assert.ok(meta && meta.source && JSON.stringify(meta.source).includes('kommandokalla'), 'where it came from');
      });
    } finally { D.net.unvirtual('tests/kommandokalla/'); }
  });

  test('commands-sources: an example is fetched, and a table of an opened database by its name', async (assert) => {
    const preset = D.require('presets').examples.find((p) => !p.boundary);
    const got = await run('fetch_source', { source: preset.id, name: 'Exempel från kommando' });
    assert.ok(got.ok, got.error);
    assert.ok(got.result.rows > 0 && got.result.name === 'Exempel från kommando', JSON.stringify(got.result));
    const calls = []; const bridge = D.require('api/bridge');
    await stubbed(bridge, { remembered: async () => [{ label: 'Provdatabas', source: 'källan' }], importTable: async (s, o) => { calls.push([s, o.table]); return { id: '', name: o.table, kind: 'table', rowCount: 3 }; } }, async () => {
      const none = await run('fetch_source', { source: 'Provdatabas' });
      assert.ok(!none.ok && none.error === t('commands.err.source.table', { name: 'Provdatabas' }), none.error);
      const row = await run('fetch_source', { source: 'Provdatabas', endpoint: 'rum' });
      assert.ok(row.ok && row.result.rows === 3, row.error);
    });
    assert.deepEqual(calls, [['källan', 'rum']]);
    const missing = await run('fetch_source', { source: 'finns inte' });
    assert.ok(!missing.ok && missing.error.includes('finns inte'), missing.error);
  });

  test('commands-sources: a new dataset of every kind is made, and an unknown field is told', async (assert) => {
    const want = { model: [{ project: 'Provprojekt', storey: 'Plan 1' }, 'model'], plan: [{ municipality_code: '1262' }, 'plan'], detailed_plan: [{ municipality_code: '1262', purpose: 'Bostäder' }, 'plan'], german_plan: [{ plan: 'FP', municipality: 'Musterstadt' }, 'plan'], layer: [{ geometry: 'polygon', crs: 'EPSG:3006', columns: [{ name: 'namn', type: 'text' }] }, null], table: [{ columns: [{ name: 'rum', type: 'text' }, { name: 'antal', type: 'integer' }] }, 'table'] };
    assert.deepEqual(Object.keys(want), D.require('data/commands-sources').NEW_KINDS);
    for (const [kind, [values, made]] of Object.entries(want)) {
      const country = D.require('data/country'); const was = country.choice(); if (kind === 'german_plan') await country.set('DE'); const r = await run('create_dataset', { kind, name: 'Kommandonytt ' + kind, values }).finally(() => country.set(was));
      assert.ok(r.ok, kind + ': ' + r.error);
      assert.equal(r.result.name, 'Kommandonytt ' + kind);
      if (made) assert.equal(r.result.kind, made, kind);
    }
    const tab = (await datasets.list()).find((d) => d.name === 'Kommandonytt table');
    assert.deepEqual(tab.columns.filter((c) => ['rum', 'antal'].includes(c.name)).map((c) => [c.name, c.type]), [['rum', 'text'], ['antal', 'integer']]);
    const odd = await run('create_dataset', { kind: 'table', name: 'x', values: { colums: [] } });
    assert.ok(!odd.ok && odd.error.includes('colums') && odd.error.includes('columns'), odd.error);
    const line = await run('create_dataset', { kind: 'layer', name: 'x', values: { geometry: 'circle' } });
    assert.ok(!line.ok && line.error.includes('polygon'), line.error);
  });

  test('commands-sources: the result of an SQL statement or an analysis is made a dataset, with its shapes and all its rows (P-2847)', async (assert) => {
    const point = (/** @type {number} */ x) => JSON.stringify({ type: 'Point', coordinates: [18 + x, 59.3] }); const rows = [];
    for (let i = 0; i < 260; i++) rows.push([i % 2 ? 'Norr' : 'Söder', i, point(i / 1000)]);
    const d = await datasets.create({ name: 'Kommandoresultat', columns: [{ name: 'del', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'geometri', type: 'text' }], rows }); created.push(d.id); const leaflet = await D.ensure(['analysera'], () => D.require('viz/leaflet'));
    const all = await run('create_dataset', { kind: 'sql', name: 'Kommandourval', values: { dataset: d.id, sql: 'select del, antal, geometri from data where antal >= 10;' } }); assert.ok(all.ok, all.error); assert.deepEqual([all.result.name, all.result.rows], ['Kommandourval', 250], 'more rows than run_sql answers');
    assert.ok(leaflet.mappable(await datasets.columns(all.result.id)), 'the shapes come along'); const from = (await datasets.get(all.result.id)).source; assert.deepEqual([from.kind, from.from], ['derived', d.id]);
    const near = await run('create_dataset', { kind: 'analysis', name: null, values: { dataset: 'Kommandoresultat', analysis: 'analysis.buffer', arguments: { radius: 50 } } }); assert.ok(near.ok, near.error); assert.equal(near.result.rows, 260); assert.ok(near.result.name.includes('Kommandoresultat'), near.result.name);
    const columns = await datasets.columns(near.result.id); assert.ok(leaflet.mappable(columns), JSON.stringify(columns)); const g = (await datasets.query(near.result.id, { limit: 1 }))[0][columns.findIndex((c) => c.name === 'geometry')]; assert.ok(/Polygon/.test(String(g)), String(g).slice(0, 100));
    // What would change data is refused, and what lacks is told.
    const n = (await datasets.list()).length; const evil = await run('create_dataset', { kind: 'sql', name: 'x', values: { dataset: d.id, sql: 'delete from data' } }); assert.ok(!evil.ok, 'a deleting statement'); assert.equal(await datasets.count(d.id), 260);
    const two = await run('create_dataset', { kind: 'sql', name: 'x', values: { dataset: d.id, sql: 'select 1; delete from data' } }); assert.ok(!two.ok, 'one after a question'); assert.equal(await datasets.count(d.id), 260);
    const lacks = await run('create_dataset', { kind: 'analysis', name: 'x', values: { dataset: d.id } }); assert.equal(lacks.error, t('commands.err.new.from', { kind: 'analysis', list: 'dataset, analysis' }));
    const wrong = await run('create_dataset', { kind: 'analysis', name: 'x', values: { dataset: d.id, analysis: 'buffer', arguments: { radius: 'x' } } }); assert.ok(!wrong.ok && /radius/.test(wrong.error), wrong.error);
    const none = await run('create_dataset', { kind: 'analysis', name: 'x', values: { dataset: (await table('Utan läge')).id, analysis: 'analysis.measure' } }); assert.ok(!none.ok && none.error.includes(t('geo.err.nogeometry', { name: 'Utan läge' })), none.error);
    assert.equal((await datasets.list()).length, n + 1, 'nothing else was made');
  }, 60000);

  test('commands-sources: a dataset is renamed, sorted, copied and laid in the trash', async (assert) => {
    const d = await table('Skötselprov');
    const now = await run('update_dataset', { dataset: d.id, name: 'Skötselprov 2', folder: 'Prov/Sköta', tags: ['a'] });
    assert.ok(now.ok, now.error);
    assert.deepEqual([now.result.name, now.result.folder, now.result.tags], ['Skötselprov 2', 'Prov/Sköta', ['a']]);
    const cleared = await commands.run('update_dataset', { dataset: d.id, folder: '', tags: [] }, yes);
    assert.ok(cleared.ok && cleared.result.name === 'Skötselprov 2' && cleared.result.folder === '' && !cleared.result.tags.length, JSON.stringify(cleared));
    const empty = await commands.run('update_dataset', { dataset: d.id }, yes);
    assert.ok(!empty.ok && empty.error === t('commands.err.update'), empty.error);
    const copy = await run('copy_dataset', { dataset: d.id });
    assert.ok(copy.ok && copy.result.id !== d.id && copy.result.rows === 2 && copy.result.name === t('commands.copy.name', { name: 'Skötselprov 2' }), JSON.stringify(copy));
    const asked = await run('delete_dataset', { dataset: copy.result.id }, {});
    assert.ok(!asked.ok && asked.refused, 'asked first');
    const gone = await run('delete_dataset', { dataset: copy.result.id });
    assert.ok(gone.ok && gone.result.in_trash, JSON.stringify(gone));
    assert.ok(!(await datasets.list()).some((x) => x.id === copy.result.id) && (await datasets.list('trash')).some((x) => x.id === copy.result.id), 'in the trash, not gone');
  });

  test('commands-sources: a package is made only after the review before sharing, and is kept in the app', async (assert) => {
    const d = await table('Paketprov'); const review = await D.ensure(['share'], () => D.require('ui/share/review'));
    const files = async () => (await commands.run('list_files', {}, yes)).result;
    const before = JSON.stringify(await files()); const seen = [];
    await stubbed(review, { review: async (_c, ids, o) => { seen.push([ids, o.to.kind]); return null; } }, async () => {
      const no = await run('export_package', { datasets: [d.id], name: 'Prov' });
      assert.ok(!no.ok && no.error === t('commands.err.review'), JSON.stringify(no));
    });
    assert.deepEqual(seen, [[[d.id], 'bundle']]);
    assert.equal(JSON.stringify(await files()), before, 'nothing is kept');
    await stubbed(review, { review: async () => ({ transform: {}, extras: {} }) }, async () => {
      const ok = await run('export_package', { datasets: ['Paketprov'], name: 'Provpaket' });
      assert.ok(ok.ok, ok.error);
      assert.ok(ok.result.datasets === 1 && ok.result.files.length === 1 && ok.result.files[0].endsWith('.zip'), JSON.stringify(ok.result));
      assert.ok(JSON.stringify(await files()).includes(ok.result.files[0]), 'among the files');
    });
  });

  test('commands-sources: the lookups and the pictures of a model answer as commands', async (assert) => {
    const model = await datasets.create({ name: 'Bildprov', columns: [{ name: 'id', type: 'integer' }, { name: 'typ', type: 'text' }], rows: [[1, 'IfcWall']], kind: 'model' });
    created.push(model.id);
    const personal = await run('search_bsdd', { text: 'dörr hos anna.exempel@example.test' });
    assert.ok(!personal.ok && /personal data/.test(personal.error), 'personal data is not sent: ' + JSON.stringify(personal)); assert.ok(!/guess/.test(personal.error), personal.error);
    const maybe = await run('search_bsdd', { text: 'Tür 198/815/08152' }); assert.ok(!maybe.ok && /personal data.*a guess: it looks like a German tax number/.test(maybe.error), 'a number that may be something else is not sent either, and is told as a guess: ' + JSON.stringify(maybe));
    const tier = D.require('platform/tier'); const level = tier.current();
    const tools = await D.ensure(['ai-tools'], () => D.require('ai/model-tools')); const calls = [];
    try {
      await tier.set('experimental');
      const graph = await run('cde_query_graph', { dataset: model.id, query: 'storeys' });
      assert.ok(!graph.ok && graph.error, 'a model from no server: ' + JSON.stringify(graph));
      await stubbed(tools, { call: async (id, name, args, options) => {
        calls.push([id, name, args]);
        if (name === 'list_type_libraries') return { libraries: [{ name: 'Dörrar' }] };
        if (name === 'read_section') return { text: 'Ordalydelsen' };
        if (name === 'server_query') return { name: args.name };
        return options && options.images ? { picture: { mediaType: 'image/png', data: btoa('bild') }, shows: 'the model', count: 1 } : { error: 'no picture' };
      } }, async () => {
        const libs = await run('list_type_libraries', { dataset: 'Bildprov' }); assert.ok(libs.ok && libs.result.libraries.length === 1, libs.error);
        const text = await run('read_section', { regulation: 'BFS 2024:12', paragraph: '2-4' }); assert.ok(text.ok, text.error);
        const asked = await run('cde_query_graph', { dataset: 'Bildprov', query: 'elements', class: 'IfcWall' }); assert.ok(asked.ok, asked.error);
        const view = await run('render_view', { dataset: 'Bildprov', view: 'front' });
        assert.ok(view.ok && view.result.files.length === 1 && view.result.files[0].endsWith('.png') && !JSON.stringify(view.result).includes(btoa('bild')), JSON.stringify(view));
        const cut = await run('render_section', { dataset: 'Bildprov', kind: 'plan', storey: 'Plan 1' });
        assert.ok(cut.ok && cut.result.files[0] !== view.result.files[0], JSON.stringify(cut));
      });
    } finally { await tier.set(tier.keyOf(level)); }
    assert.deepEqual(calls, [[model.id, 'list_type_libraries', {}], ['', 'read_section', { regulation: 'BFS 2024:12', paragraph: '2-4' }], [model.id, 'server_query', { class: 'IfcWall', name: 'elements' }],
      [model.id, 'render_view', { view: 'front' }], [model.id, 'plan_or_section', { kind: 'plan', storey: 'Plan 1' }]]);
  });

  test('commands-sources: cleanup', async (assert) => {
    for (const id of new Set(created)) if (id) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();
