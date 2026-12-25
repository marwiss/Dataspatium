// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests that two changes of the same kept record at the same time both stand (P-2077): what the browser keeps for many things under one
 * key is changed in one go (platform/storage/idb changeSetting), not read, waited with and written whole. What the browser had kept of
 * the person's is put back afterwards; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const idb = D.require('platform/storage/idb');

  /** Runs `fn`, and leaves the browser's settings as they were. @param {() => Promise<any>} fn */
  async function kept(fn) {
    const before = new Map((await idb.listSettings('')).map((/** @type {any} */ r) => [r.key, r.value]));
    try { return await fn(); } finally {
      for (const r of await idb.listSettings('')) if (!before.has(r.key)) await idb.deleteSetting(r.key); else if (JSON.stringify(r.value) !== JSON.stringify(before.get(r.key))) await idb.setSetting(r.key, before.get(r.key));
    }
  }

  test('kept together: a setting is changed in one go, taken away with null and left with undefined', async (assert) => kept(async () => {
    const key = 'prov.tillsammans';
    const gave = await Promise.all(Array.from({ length: 20 }, (_x, i) => idb.changeSetting(key, [], (/** @type {number[]} */ was) => was.concat([i]))));
    assert.deepEqual((await idb.getSetting(key, null)).slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), Array.from({ length: 20 }, (_x, i) => i), 'all twenty stand');
    assert.equal(Math.max(...gave.map((x) => x.length)), 20, 'and each is told what it made');
    assert.equal(await idb.changeSetting(key, [], () => undefined), undefined); assert.equal((await idb.getSetting(key, null)).length, 20, 'left as it was');
    let said = ''; try { await idb.changeSetting(key, [], () => { throw new Error('nej'); }); } catch (err) { said = /** @type {any} */ (err).message; }
    assert.equal(said, 'nej'); assert.equal((await idb.getSetting(key, null)).length, 20, 'a change that failed changes nothing');
    assert.equal(await idb.changeSetting(key, [], () => null), null); assert.equal(await idb.getSetting(key, 'borta'), 'borta', 'taken away');
  }));

  /** What is kept for many under one key: two changes at once, and what is read after them. @type {Array<[string, (m: any, x: string, i: number) => Promise<any>, (m: any, x: string, i: number) => Promise<any>]>} */
  const CASES = [
    ['ai/providers', (m, x) => m.save({ id: x, kind: 'openai', name: x, baseUrl: 'http://localhost:1/v1', model: 'prov' }), (m, x) => m.get(x)],
    ['analysis/building-analysis', (m, x) => m.keep(x, { target: '7.5' }), async (m, x) => (await m.kept(x)).target === '7.5'],
    ['analysis/climate-declaration', (m, x) => m.setEpd('', 'e:' + x, { gwp: 1 }), async (m, x) => (await m.epds())['e:' + x]],
    ['analysis/climate-declaration', (m, _x, i) => m.setSite('prov-hus', i ? { area: 120 } : { state: 'built' }), async (m, _x, i) => { const s = await m.site('prov-hus'); return i ? s.area === 120 : s.state === 'built'; }],
    ['analysis/climate-life', (m, x) => m.setEntry('', 'e:' + x, {}), async (m, x) => (await m.entries())['e:' + x]],
    ['analysis/climate-life', (m, x) => m.keep(x, { count: 'decimal' }), async (m, x) => (await m.choice(x)).count === 'decimal'],
    ['analysis/energy-number', (m, x) => m.keep(x, { atemp: '99' }), async (m, x) => (await m.kept(x)).atemp === '99'],
    ['analysis/ids-issues', (m, x) => m.keep('prov-hus', x, { krav: { made: 1 } }), async (m, x) => (await m.sent('prov-hus'))[x]],
    ['api/bridge', (m, x) => m.remember({ kind: 'sqlite', path: 'C:/prov/' + x + '.db' }), async (m, x) => (await m.remembered()).some((/** @type {any} */ y) => y.label === x + '.db')],
    ['data/drawing-templates', (m, x) => m.save({ name: x, groups: [], values: {} }), async (m, x) => (await m.list()).some((/** @type {any} */ y) => y.name === x)],
    ['data/issue-templates', (m, x) => m.save({ name: x }), async (m, x) => (await m.list()).some((/** @type {any} */ y) => y.name === x)],
    ['data/local-grids', (m, x) => m.keep({ name: x, lon0: 15, k0: 1, falseN: 0, falseE: 150000 }), async (m, x) => (await m.list()).some((/** @type {any} */ y) => y.name === x)],
    ['data/plan-guides', (m, x) => m.keep(x, { Plan: [{ at: [0, 0], dir: [1, 0] }] }), async (m, x) => (await m.load(x)).Plan],
    ['data/process-guide', (m, x) => m.mark('prov-hus', x, { ok: true, by: 'person' }), async (m, x) => (await m.marks('prov-hus'))[x]],
    ['data/rule-dates', (m, x) => m.setDay(x, '2025-01-0' + (x.endsWith('a') ? 1 : 2)), async (_m, x) => ((await idb.getSetting('rule-dates', null)) || {})[x]],
    ['data/site-checklists', (m, _x, i) => m.setList(['IfcWall', 'IfcDoor'][i], 'Provfråga ' + i), async (m, _x, i) => ((await m.lists())[['IfcWall', 'IfcDoor'][i]] || []).includes('Provfråga ' + i)],
    ['data/site-checklists', (m, x) => m.markIssued([{ tableId: 'prov', falt_id: x }]), async (m, x) => !(await m.deviations([{ tableId: 'prov', falt_id: x, resultat: 'avvikelse' }])).length],
    ['data/workspace', (m, _x, i) => m.setGithubConfig(i ? { branch: 'prov' } : { repo: 'prov/prov' }), async (m, _x, i) => { const c = await m.githubConfig(); return i ? c.branch === 'prov' : c.repo === 'prov/prov'; }],
    ['platform/p2p', (m, x) => m.pair({ id: x, name: x, secret: 's' }), async (m, x) => (await m.peers()).some((/** @type {any} */ y) => y.id === x)],
    ['ui/bearbeta/property-pick', (m, x) => m.toggle({ id: 'prov-hus' }, { set: 'Pset', name: x }), async (m, x) => (await m.read({ id: 'prov-hus' })).some((/** @type {any} */ y) => y.name === x)],
    ['data/version-watch', (m, x) => m.update({ id: x, name: x }, (/** @type {any} */ l) => Object.assign({}, l, { checks: ['health'] })), async (m, x) => m.lineOf(await m.lines(), { id: x })],
  ];

  test('kept together: two changes at the same time both stand, wherever many things are kept under one key (P-2077)', async (assert) => kept(async () => {
    const lost = [];
    for (const [name, change, find] of CASES) {
      const m = D.require(name); const both = ['prov-a', 'prov-b'];
      await Promise.all(both.map((x, i) => change(m, x, i)));
      for (let i = 0; i < 2; i++) if (!(await find(m, both[i], i))) lost.push(`${name}: ${both[i]}`);
    }
    assert.deepEqual(lost, [], 'none is written over');
    return CASES.length + ' kinds';
  }));

  test('kept together: a choice made while a run is saved stands, and so does the run (P-2077)', async (assert) => kept(async () => {
    const watch = D.require('data/version-watch'); const meta = { id: 'prov-hus', name: 'Hus' }; const run = { at: '2026-12-24T08:00:00Z', why: 'version', results: { health: { n: 3 } } };
    await watch.update(meta, (/** @type {any} */ l) => Object.assign({}, l, { checks: ['health'] }));
    for (const first of [0, 1]) {
      const both = [() => watch.update(meta, (/** @type {any} */ l) => Object.assign({}, l, { runs: [run].concat(l.runs) })), () => watch.update(meta, (/** @type {any} */ l) => Object.assign({}, l, { checks: l.checks.concat(['c' + first]) }))];
      await Promise.all((first ? both.reverse() : both).map((fn) => fn()));
    }
    const line = watch.lineOf(await watch.lines(), meta); assert.deepEqual(line.checks, ['health', 'c0', 'c1']); assert.equal(line.runs.length, 2);
  }));

  /**
   * Another tab changes the setting: as the page has read it, before it writes (when it reads it by itself), or before `act` else.
   * @param {string} key @param {() => Promise<any>} other what the other tab does @param {() => Promise<any>} act what this page does
   */
  async function beside(key, other, act) {
    const real = idb.getSetting; let done = false;
    idb.getSetting = async (/** @type {string} */ k, /** @type {any} */ fallback) => { const v = await real(k, fallback); if (k === key && !done) { done = true; await other(); } return v; };
    try { const acting = act(); await acting; } finally { idb.getSetting = real; }
    if (!done) { await other(); await act(); }
  }
  const has = async (/** @type {string} */ key, /** @type {(v: any) => any} */ find) => !!find(await idb.getSetting(key, null));

  test('kept together: the results of the checks, the background maps and the maps\' overlays hold between two tabs', async (assert) => kept(async () => {
    const lost = []; const datasets = D.require('data/datasets'); const made = [];
    try {
      const validation = D.require('data/ifc-validation'); const key = 'validation:prov-hus';
      await beside(key, () => idb.changeSetting(key, {}, (was) => Object.assign({}, was, { ids: { at: '1' } })), () => validation.record('prov-hus', 'schema', { errors: 0 }));
      if (!(await has(key, (v) => v.ids && v.schema))) lost.push('the results of the checks');
      for (const name of ['Prov A', 'Prov B']) made.push((await datasets.create({ name, columns: [{ name: 'a', type: 'text' }], rows: [['1']] })).id);
      const [a, b] = made;
      const maps = D.require('ui/viz/basemap-memory'); await maps.remember('map', a, { basemap: 'osm' });
      await idb.changeSetting(maps.SETTING, {}, (was) => Object.assign({}, was, { [b]: { map: { basemap: 'osm' }, at: Date.now() } })); await maps.remember('plan', a, { basemap: 'osm' });
      if (!(await has(maps.SETTING, (v) => v[b] && v[a] && v[a].map && v[a].plan))) lost.push('the background maps');
      const over = D.require('ui/viz/map-overlays'); await over.remember(a, [b]);
      await idb.changeSetting(over.SETTING, {}, (was) => Object.assign({}, was, { [b]: { ids: [a], at: Date.now() } })); await over.remember(a, []); await over.remember(a, [b]);
      if (!(await has(over.SETTING, (v) => v[b] && v[a]))) lost.push('the overlays');
      maps.reset(); over.reset();
    } finally { for (const id of made) await datasets.remove(id); }
    assert.deepEqual(lost, []);
  }), 60000);

  test('kept together: a list changed before it has been read keeps the change, and lets go of it again', async (assert) => kept(async () => {
    const keeper = idb.listKeeper('prov.lista'); const at = async () => (await idb.getSetting('prov.lista', [])).slice().sort().join();
    await idb.setSetting('prov.lista', ['x']); const read = await idb.getSetting('prov.lista', []);
    await keeper.save(['a']); assert.equal(await at(), 'a,x', 'what was there stands'); keeper.seen(read);
    await keeper.save(['x']); assert.equal(await at(), 'x', 'and a goes'); await keeper.save([]); assert.equal(await at(), '', 'as does what was read');
    // Items with an id: the one changed here holds, the one changed there stands.
    const byId = idb.listKeeper('prov.poster', (x) => x.id); const own = [{ id: 1, n: 1 }, { id: 2, n: 1 }]; await byId.save(own);
    await idb.changeSetting('prov.poster', [], (was) => was.map((/** @type {any} */ x) => Object.assign({}, x, { n: 5 }))); own[0].n = 2; await byId.save(own);
    assert.deepEqual((await idb.getSetting('prov.poster', [])).map((/** @type {any} */ x) => x.n), [2, 5]);
  }));

  test('kept together: the lists a page holds in memory write only what it changed: sources, places, servers and folds', async (assert) => kept(async () => {
    const lost = [];
    const connectors = D.require('api/connectors'); const conn = (/** @type {string} */ id) => ({ format: 'dataspatium-api/1', id, name: id, baseUrl: 'https://example.org/api', auth: { type: 'none' }, endpoints: [{ id: 'e', name: 'E', method: 'GET', path: '/' }] });
    await connectors.save(conn('prov-ett')); await idb.changeSetting('api:connectors', [], (was) => was.concat([conn('prov-andra')])); await connectors.save(conn('prov-tva'));
    if (!(await has('api:connectors', (v) => ['prov-ett', 'prov-andra', 'prov-tva'].every((id) => v.some((/** @type {any} */ c) => c.id === id))))) lost.push('the person\'s own sources');
    for (const id of ['prov-ett', 'prov-tva']) await connectors.remove(id);
    if (await has('api:connectors', (v) => v.some((/** @type {any} */ c) => c.id === 'prov-ett'))) lost.push('a source removed'); await connectors.remove('prov-andra');
    const added = await connectors.added(); await connectors.setAdded('prov-x', true); await idb.changeSetting('api:added', [], (was) => was.concat(['prov-y'])); await connectors.setAdded('prov-x', false);
    if (!(await has('api:added', (v) => v.includes('prov-y') && !v.includes('prov-x')))) lost.push('the added sources');
    if (!added.has('prov-y')) await connectors.setAdded('prov-y', false);
    const places = D.require('platform/storage/places'); const one = await places.addWithHandle({ name: 'Ett' }, 'Ett');
    await idb.changeSetting('places', [], (was) => was.concat([{ id: 'pl_prov', kind: 'fsa', name: 'Andra' }])); const two = await places.addWithHandle({ name: 'Två' }, 'Två');
    if (!(await has('places', (v) => [one.id, 'pl_prov', two.id].every((id) => v.some((/** @type {any} */ p) => p.id === id))))) lost.push('the places');
    await places.forget(one.id); await places.forget(two.id); if (await has('places', (v) => v.some((/** @type {any} */ p) => p.id === one.id))) lost.push('a place forgotten');
    const tier = D.require('platform/tier'); const server = { id: 'prov-server', baseUrl: 'https://prov.example.org' };
    await idb.changeSetting('tier.servers', {}, (was) => Object.assign({}, was, { 'andra-server': 2 })); tier.noteServer(server, 2);
    for (let i = 0; i < 40 && !(await has('tier.servers', (v) => v && v['prov-server'])); i++) await new Promise((r) => setTimeout(r, 25));
    if (!(await has('tier.servers', (v) => v['prov-server'] && v['andra-server']))) lost.push('what the servers announced'); tier.noteServer(server, null);
    const memory = D.require('ui/tree').memory('prov.trad.' + Date.now()); await memory.ready; memory.setOpen('a', false);
    await idb.changeSetting(memory.key, [], (was) => was.concat(['andra'])); memory.setOpen('b', false); memory.setOpen('a', true); await new Promise((r) => setTimeout(r, 200));
    if (JSON.stringify((await idb.getSetting(memory.key, [])).slice().sort()) !== '["andra","b"]') lost.push('the folds of a tree');
    const folders = D.require('ui/dataset-list').folders; const empty = 'ui.folders.empty';
    folders.add('Prov/Ett'); await new Promise((r) => setTimeout(r, 100)); await idb.changeSetting(empty, [], (was) => was.concat(['Prov andra'])); folders.add('Prov/Tva'); await new Promise((r) => setTimeout(r, 200));
    if (!(await has(empty, (v) => ['Prov/Ett', 'Prov andra', 'Prov/Tva'].every((x) => v.includes(x))))) lost.push('the empty folders');
    folders.trash('Prov', 'prov-1', '2026-12-24'); await new Promise((r) => setTimeout(r, 200)); if (await has(empty, (v) => v.includes('Prov/Ett') || !v.includes('Prov andra'))) lost.push('a folder removed');
    await idb.changeSetting('ui.folders.trash', [], (was) => was.concat([{ batch: 'andra', root: 'X', at: '', paths: ['X'] }])); folders.untrash('prov-1', null, false); await new Promise((r) => setTimeout(r, 200));
    if (JSON.stringify((await idb.getSetting('ui.folders.trash', [])).filter((/** @type {any} */ r) => /^(andra|prov-1)$/.test(r.batch)).map((/** @type {any} */ r) => r.batch)) !== '["andra"]') lost.push('the folders in the trash');
    assert.deepEqual(lost, []);
  }), 60000);

  const clone = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x));
  test('kept together: a chart and a dashboard changed in two tabs keep what each changed (P-2090)', async (assert) => {
    await D.ensure(['visualisera']); const charts = D.require('viz/charts'); const dashboards = D.require('viz/dashboards'); const made = []; let dashId = '';
    try {
      const first = await charts.save(Object.assign(charts.create('vega', null, 'Prov'), { vega: { type: 'bar', state: { a: 1 }, customSpec: null }, thumbnail: 'gammal' })); made.push(first.id);
      const here = clone(first); const there = clone(first); there.vega.state.a = 2; there.thumbnail = 'deras'; await charts.save(there, first);
      here.name = 'Nytt namn'; here.thumbnail = 'min'; const both = await charts.save(here, first);
      assert.deepEqual([both.name, both.vega.state.a, both.thumbnail], ['Nytt namn', 2, 'deras'], 'the name of one, the drawing of the other, with its picture'); assert.deepEqual(await charts.get(first.id), both, 'as it is kept');
      const last = clone(both); last.vega.state.a = 3; assert.equal((await charts.save(last, first)).vega.state.a, 3, 'where both changed, the one who saves');
      for (const name of ['Två', 'Tre']) made.push((await charts.save(charts.create('vega', null, name))).id);
      const [a, b, c] = made; const dash = await dashboards.save(Object.assign(dashboards.create('Tavla'), { items: [{ chartId: a, span: 1 }] })); dashId = dash.id;
      const mine = clone(dash); const other = clone(dash); other.items.push({ chartId: b, span: 2 }); other.description = 'Deras ord'; await dashboards.save(other, dash);
      mine.items.push({ chartId: c, span: 1 }); mine.name = 'Min tavla'; const got = await dashboards.save(mine, dash);
      assert.deepEqual([got.name, got.description, got.items.map((/** @type {any} */ x) => x.chartId).sort()], ['Min tavla', 'Deras ord', [a, b, c].sort()], 'both charts stand');
      const less = clone(got); less.items = less.items.filter((/** @type {any} */ x) => x.chartId !== a); await dashboards.save(less, got); const wide = clone(got); wide.columns = 3; const now = await dashboards.save(wide, got);
      assert.deepEqual([now.columns, now.items.some((/** @type {any} */ x) => x.chartId === a)], [3, false], 'what the other took away stays away');
      // The dashboard as a page has it open, while another tab puts a chart in it.
      const view = D.require('ui/viz/dashboard-view').create({ dashboard: now, onOpenChart() {}, onDeleted() {}, log() {} }); document.body.appendChild(view.el);
      try {
        await view.start(); const more = clone(now); more.items.push({ chartId: a, span: 1 }); await dashboards.save(more, now);
        const name = /** @type {any} */ (view.inspector()[0].content[0]); name.value = 'Omdöpt'; name.dispatchEvent(new Event('change'));
        for (let i = 0; i < 100 && !(view.dashboard.items.length === 3 && view.el.querySelectorAll('.dm-dashboard-grid article').length === 3); i++) await new Promise((r) => setTimeout(r, 50));
        assert.equal(view.el.querySelectorAll('.dm-dashboard-grid article').length, 3, 'the chart another tab put in is shown'); const kept2 = await dashboards.get(dashId); assert.deepEqual([kept2.name, kept2.items.length], ['Omdöpt', 3]);
        view.dashboard.items.splice(view.dashboard.items.findIndex((/** @type {any} */ x) => x.chartId === a), 1); name.value = 'Igen'; name.dispatchEvent(new Event('change'));
        for (let i = 0; i < 100 && (await dashboards.get(dashId)).name !== 'Igen'; i++) await new Promise((r) => setTimeout(r, 50));
        assert.equal((await dashboards.get(dashId)).items.length, 2, 'and can be taken away here');
      } finally { view.destroy(); view.el.remove(); }
    } finally { if (dashId) await dashboards.remove(dashId); for (const id of made) await charts.remove(id); }
  }, 60000);

  test('kept together: a server, the bridge and a folder that two tabs add are one place (P-2090)', async (assert) => kept(async () => {
    const places = D.require('platform/storage/places'); await places.load(); const mine = [];
    try {
      const source = { id: 'prov-cde', name: 'Provservern' }; const pin = await places.pinServer(source); mine.push(pin.id); await places.forget(pin.id);
      await idb.changeSetting('places', [], (was) => was.concat([{ id: pin.id, kind: 'cde', name: 'Provservern', connectorId: 'prov-cde' }])); await places.pinServer(source);
      assert.equal((await idb.getSetting('places', [])).filter((/** @type {any} */ p) => p.connectorId === 'prov-cde').length, 1, 'the server once');
      const dir = { name: 'Mapp', isSameEntry: async (/** @type {any} */ o) => o === dir }; places.setStubs({ handles: { pl_annan: dir } });
      await idb.changeSetting('places', [], (was) => was.concat([{ id: 'pl_annan', kind: 'fsa', name: 'Mapp' }])); const got = await places.addWithHandle(dir, 'Mapp'); mine.push(got.id);
      assert.equal(got.id, 'pl_annan', 'the folder that the other tab added'); assert.equal((await places.addWithHandle(dir, 'Mapp')).id, 'pl_annan', 'and again');
      assert.equal((await idb.getSetting('places', [])).filter((/** @type {any} */ p) => p.name === 'Mapp').length, 1);
    } finally { places.setStubs(null); for (const id of mine) await places.forget(id); }
  }));
})();
