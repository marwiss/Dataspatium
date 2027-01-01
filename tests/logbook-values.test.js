// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The computed values of the logbook (P-2010): numbers counted by hand, what is not known said and never nothing, the file read as it should be from anyone, two
 * occasions compared only by the same method and unit, the section in Bearbeta that counts, saves and compares, and with Python an occasion written by the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Val' + String(n).padStart(18, '0'); const load = () => D.ensure(['ai', 'analysera', 'import'].filter((x) => !D.groups || D.groups.has(x)));
  const part = () => D.require('analysis/logbook-values'); const errorOf = (fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  const READ = (events = /** @type {any[]} */ ([])) => ({ schema: 'IFC4', old: false, diary: { guid: g(900), name: 'Loggbok' }, plans: {}, names: ['Loggbok'], goal: null, events });
  const short = (v) => [v.id, v.value, v.unit, v.unknown, v.of];
  const of = (id, value, more = {}) => Object.assign({ id, value, unit: '%', method: 'kept/1 mass', basis: 'Så', unknown: 0, of: 1 }, more);

  test('values: U-values, energy, climate and the share kept are counted as by hand, and what one household uses is not entered', async (assert) => {
    await load(); const v = part(); const el = (p, area, u) => ({ part: p, area, u });
    assert.deepEqual(v.uValues({ elements: [el('wall', 30, 0.2), el('wall', 10, 0.4), el('window', 10, 1), el('window', 5, null), el('roof', null, 0.1)], unknown: 2 }).map(short), [['u.mean', 0.4, 'W/m²K', 4, 7], ['u.wall', 0.25, 'W/m²K', 0, 2], ['u.window', 1, 'W/m²K', 1, 2], ['u.roof', null, 'W/m²K', 1, 1]]); assert.deepEqual(v.uValues({ elements: [], unknown: 0 }), []);
    const seen = /** @type {any[]} */ ([]); const number = { CARRIERS: ['el', 'heat'], WEIGHTS: { el: 1.8, heat: 0.7 }, num: (x) => (x === '' || x === undefined ? null : Number(x)), evaluate: (o) => { seen.push(o.parts); const a = o.parts[0].area; return { etal: a ? (1.8 * Number(o.energy.el)) / a : null, blank: ['heat'] }; } };
    assert.deepEqual(v.energyValues({ category: 'house', atemp: '100', energy: { el: '5000' }, typical: true }, number).map(short), [['energy.etal', 90, 'kWh/m²', 1, 2]]); assert.deepEqual(seen, [[{ category: 'house', area: 100 }]]); assert.equal(v.energyValues({ category: 'house', atemp: '', energy: { el: '5000' }, typical: true }, number)[0].value, null, 'without an area it is unknown'); assert.deepEqual(v.energyValues({ energy: {} }, number), []);
    const own = v.energyValues({ category: 'house', atemp: '100', energy: { el: '5000' } }, number)[0]; assert.deepEqual([own.value, own.basis], [null, t('logbook.values.basis.etal')], 'what one household uses is not entered');
    const m = (id, group, status) => ({ id, group, status }); const d = { area: 200, count: 'whole', modules: [m('a1a3', 'A1–A3', 'part'), m('b4', 'B4', 'missing'), m('d1', 'D', 'missing')], groups: [{ group: 'A1–A3', value: 40000, perArea: 200 }, { group: 'B4', value: null, perArea: null }], total: { value: 40000, perArea: 200 } }; const db = { version: '03', value: 'conservative', years: 50 };
    assert.deepEqual(v.climateValues(d, db).map(short), [['climate.total', 200, 'kg CO₂e/m²', 2, 2], ['climate.A1–A3', 200, 'kg CO₂e/m²', 1, 1], ['climate.B4', null, 'kg CO₂e/m²', 1, 1]], 'module D lies outside the sum'); assert.deepEqual(short(v.climateValues(Object.assign({}, d, { area: null }), db)[0]), ['climate.total', 40000, 'kg CO₂e', 2, 2]); assert.deepEqual(['climate.total', 'u.mean'].map((id) => v.lackText(of(id, 1, { unknown: 1, of: 2 }))), [t('logbook.values.lacks.climate', { n: 1, of: 2 }), t('logbook.values.lacks', { n: 1, of: 2 })], 'a module counted in part is not said to be left out');
    // 1 is kept and 2 goes; 4 is a part of 3, that is kept; 5 is new, 6 has no status and 7 no weight.
    const els = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, parent: 3 }, { id: 5 }, { id: 6 }, { id: 7 }]; const groups = [{ status: 'EXISTING', ids: [1, 3, 7] }, { status: 'DEMOLISH', ids: [2] }, { status: 'NEW', ids: [5] }]; const row = (id, mass, volume = /** @type {any} */ (null)) => ({ id, mass, volume });
    assert.deepEqual(v.keptValues(els, groups, [row(1, 100), row(1, 50), row(2, 100), row(4, 150), row(5, 900), row(6, 9)]).map(short), [['kept.share', 75, '%', 2, 5]]);
    const byVolume = v.keptValues(els, groups, [row(1, 100, 1), row(2, null, 3), row(7, null, 4)])[0]; assert.deepEqual([byVolume.value, byVolume.method, byVolume.unknown], [62.5, 'kept/1 volume', 2], 'measures are never mixed'); assert.equal(v.keptValues(els, groups, [])[0].value, null); assert.deepEqual(v.keptValues(els, [{ status: 'NEW', ids: [5] }], []), []);
    return 'ok';
  }, 60000);

  test('values: the file goes out and in, one from anyone is read field by field, and only like is compared with like', async (assert) => {
    await load(); const v = part(); const x = { day: '2026-05-01', model: { file: 'hus.ifc', version: 'v 2', saved: '' }, values: [of('kept.share', 80), of('climate.A1–A3', null, { unit: 'kg CO₂e' })] }; assert.deepEqual(v.parse(v.bytesOf(x)), x);
    const raw = (o) => v.parse(new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o))); assert.deepEqual([raw('nej'), raw({ format: 'x', values: [] }), raw({ format: 'dataspatium-values/1' })], [null, null, null]);
    assert.deepEqual(raw({ format: 'dataspatium-values/1', day: 'i går', model: 7, values: [null, { id: '<b>' }, { id: 'kept.share', value: '80', unit: 5, unknown: -1 }] }), { day: '', model: { file: '', version: '', saved: '' }, values: [of('kept.share', null, { unit: '', method: '', basis: '', of: 0 })] });
    const now = { day: '2027-05-01', model: x.model, values: [of('kept.share', 72.5), of('energy.etal', 90)] }; const rows = (a, b) => v.compare({ values: a }, { values: b }).map((r) => [r.id, r.change, r.why]);
    assert.deepEqual(v.compare(x, now).map((r) => [r.id, r.change, r.why]), [['kept.share', -7.5, ''], ['energy.etal', null, 'one'], ['climate.A1–A3', null, 'one']]);
    assert.deepEqual([rows([of('kept.share', 1)], [of('kept.share', 2, { method: 'kept/1 volume' })]), rows([of('kept.share', 1)], [of('kept.share', 2, { unit: 'kg' })]), rows([of('kept.share', null)], [of('kept.share', 2)])], [[['kept.share', null, 'method']], [['kept.share', null, 'unit']], [['kept.share', null, 'unknown']]]);
    const steps = v.steps(READ(), [], x, g(800), { name: 'v.json', sum: 'ab'.repeat(32) }); const task = steps.find((s) => s.tool === 'create_task'); assert.deepEqual([task.args.identification, task.args.description], ['VALUES', 'Så']); assert.ok(steps.some((s) => s.args.attributes && s.args.attributes.ObjectType === 'CALCULATION'), 'a type of its own, as IFC has none'); assert.ok(steps.some((s) => s.tool === 'set_document'));
    assert.deepEqual([errorOf(() => v.steps(READ(), [], x, '', null)), errorOf(() => v.steps(READ(), [], { day: '2026-05-01', values: [] }, g(800), null))], [t('logbook.form.err.building'), t('logbook.values.err.none')]);
    const [table] = v.tables({ occasions: [now, x] }); assert.equal(table.rows.length, 4); assert.deepEqual(table.rows[0], ['2027-05-01', t('logbook.values.kept'), 72.5, '%', null, 'Så', 'hus.ifc, v 2']); assert.equal(v.text({ occasions: [now, x] })[0].rows.length, 2, 'the latest alone in the document'); assert.deepEqual([v.tables({ occasions: [] }), v.text({ occasions: [] })], [[], []]);
    return 'ok';
  }, 60000);

  /** The house with four outer walls: two new, one that is kept and one that goes. */
  async function house() {
    let n = 0; const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, groups: true }).replace(/IFCPROPERTYSINGLEVALUE\('LoadBearing'/g, "IFCPROPERTYSINGLEVALUE('IsExternal'").replace(/IFCLABEL\('EXISTING'\)/g, (m) => (++n === 2 ? "IFCLABEL('DEMOLISH')" : m));
    const id = (await D.require('io/import').run(new File([text], 'varden.ifc'), { format: 'model' }, null, 'Värden')).id; return { id, n, bytes: new TextEncoder().encode(text) };
  }

  test('values in Rita: they are counted when asked for, saved with their file, a refused one leaves none, and a saved occasion is compared with now', async (assert) => {
    await load(); const files = D.require('data/log-files'); const v = part(); const h = await house(); const store = D.require('platform/storage/idb'); const NUMBER = 'analysis.energyNumber'; const number = await store.getSetting(NUMBER, null); assert.equal(h.n, 2); await D.require('analysis/energy-number').keep(h.id, { category: 'house', atemp: '100', table: 1, energy: { el: '5000' }, typical: true });
    const ops = /** @type {any[]} */ ([]); let refuse = 'Nej'; const view = D.require('ui/bearbeta/log-values').create({ datasetId: () => h.id, ops: () => ops, addAll: async (steps) => { if (refuse) return { refused: { error: refuse } }; for (const s of steps) ops.push(Object.assign({ tool: s.tool }, s.args)); return { refused: null }; } }); document.body.append(view.el); const q = (sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      await view.show(await D.require('data/log-events').load(h.bytes)); assert.ok(q('[data-log-values-none]') && !q('[data-log-values-save]')); await view.count(); assert.equal(view.state.error, ''); const got = new Map(view.state.now.values.map((x) => [x.id, x]));
      assert.deepEqual([got.get('u.wall').value, got.get('energy.etal').value, got.get('kept.share').value], [0.17, 90, 50]); assert.ok(got.get('kept.share').unknown >= 2, 'the slab and the door have no status'); assert.equal(view.el.querySelectorAll('[data-log-values-row]').length, got.size);
      assert.equal(await view.save(), false); assert.ok(q('[data-log-values-error]').textContent.includes('Nej')); assert.equal((await files.list(h.id)).length, 0); refuse = ''; assert.equal(await view.save(), true, view.state.error); const [file] = await files.list(h.id); assert.ok(q('[data-log-values-waiting]') && !q('[data-log-values-save]') && ops.some((op) => op.tool === 'create_task' && op.identification === 'VALUES'));
      // As the diary reads when the change is approved, and a year later with a wall more that goes.
      const event = (n, sum) => ({ id: n, guid: g(n), ident: 'VALUES', name: 'x', about: '', kind: 'CALCULATION', day: '2026-05-01', done: true, plan: '', parent: '', status: 'COMPLETED', elements: [], documents: [{ name: 'v.json', sum }], codes: [], actors: [], amounts: [] });
      const read = READ([event(1, file.sum), event(2, 'cd'.repeat(32))]); assert.deepEqual((await v.saved(read, h.id)).map((x) => !!x.occasion).sort(), [false, true]); assert.equal((await v.gather(h.id, read)).occasions.length, 1, 'only what is saved goes into the export');
      await view.show(read); assert.ok(q('[data-log-values-rows]') && q('[data-log-values-lost="1"]')); await D.require('analysis/energy-number').keep(h.id, { category: 'house', atemp: '100', table: 1, energy: { el: '6000' }, typical: true }); await view.count(); const row = q('[data-log-values-compare] [data-log-values-row="energy.etal"]'); assert.ok(row && row.lastElementChild.textContent.startsWith('+18'), row && row.textContent); assert.equal(q('[data-log-values-row="kept.share"]').getAttribute('data-why'), '');
      assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((x) => !(x.getAttribute('title') || x.querySelector('button[data-tip]'))).length, 0, 'every button has a tip');
    } finally { view.destroy(); view.el.remove(); await D.require('data/datasets').remove(h.id).catch(() => null); if (number === null) await store.deleteSetting(NUMBER); else await store.setSetting(NUMBER, number); }
    return 'ok';
  }, 180000);

  test('values: with a climate database of made-up values a model of thousands of walls is counted without the page standing still, and to the sum that small ones say (P-2177)', async (assert) => {
    await load(); const v = part(); const klimatdb = D.require('api/klimatdatabas'); const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets'); const country = D.require('data/country'); const before = country.choice(); const KEYS = ['klimat:databas', 'klimat:resurser', 'klimat:kategorier', 'klimat:epd', 'klimat:byggplats', 'klimat:livscykel']; const saved = /** @type {any} */ ({}); const made = /** @type {string[]} */ ([]);
    for (const k of KEYS) { saved[k] = await idb.getSetting(k, null); await idb.deleteSetting(k); }
    try {
      await country.set('SE'); const res = (id, name, density, a) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density, areal: null, waste: 1.05, category: 'Prov', group: '1', a1a3: { typical: a, conservative: a }, a4: 0.01, a5: 0.01, transport: [] });
      await klimatdb.store({ version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [res('1', 'Betong, prov', 2400, 0.1), res('2', 'Mineralull, prov', 20, 1.2)], energy: [] });
      const counted = async (/** @type {number} */ walls) => {
        const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls })], `varden-${walls}.ifc`), { format: 'model' }, null, 'Värden ' + walls); made.push(ds.id);
        const t0 = performance.now(); const { value: got, longest, held, took } = await D.require('tests/pause').longestPause(() => v.compute(ds.id)); assert.deepEqual(got.failed, [], walls + ' walls'); return { total: got.values.find((x) => x.id === 'climate.total'), seconds: (performance.now() - t0) / 1000, longest, held, took };
      };
      // What the app does itself holds the page every time, a stop of the browser's own does not come back: over the limit it is counted again,
      // twice at most, of a model read anew, so that nothing is remembered from the time before (as tests/pause ownPause, P-2317).
      const [two, four] = [await counted(2), await counted(4)]; let many = await counted(3000); const turns = [Math.round(many.longest)]; const runs = [many];
      while (many.longest > 50 && turns.length < 3) { const again = await counted(3000); turns.push(Math.round(again.longest)); runs.push(again); if (again.longest < many.longest) many = again; } console.log(`DATASPATIUM-LOG: logbook values of 6000 walls: ${many.seconds.toFixed(1)} s, longest turn ${turns.join(', ')} ms`);
      const want = two.total.value + (four.total.value - two.total.value) / 2 * 2998; assert.ok(four.total.value > two.total.value && Math.abs(many.total.value - want) / want < 0.001, `${many.total.value}, not ${want}`); assert.equal(many.total.unit, two.total.unit); assert.ok(many.seconds < 60, 'a minute at most'); const safari = /Safari\//.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent); assert.ok(many.longest <= 50 || (safari && !D.require('tests/pause').recurs(runs)), `the page stood still for ${turns.join(', ')} ms in as many counts, held at ${JSON.stringify(runs.map((x) => [x.took, x.held]))} (P-2320)`);
      return `6000 walls in ${many.seconds.toFixed(1)} s, longest turn ${Math.round(many.longest)} ms`;
    } finally { await country.set(before); for (const k of KEYS) { if (saved[k] === null) await idb.deleteSetting(k); else await idb.setSetting(k, saved[k]); } for (const id of made) await datasets.remove(id).catch(() => null); }
  }, 240000, { serial: true });

  test('values: the core writes the occasion on the building, and it is read back', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const v = part(); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await house();
    try {
      await D.require('data/python-bridge').bridge.start(); const now = await v.compute(h.id); assert.deepEqual(now.failed, []); const file = await D.require('data/log-files').put(h.id, { name: 'v.json', type: 'application/json', bytes: v.bytesOf(now) }); const cs = w.create(h.id);
      for (const s of v.steps(await events.load(h.bytes), [], now, await v.buildingOf(h.id), { name: 'v.json', sum: file.sum })) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      const res = await D.require('data/ifc-ops').previewChangeset(h.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((x) => x.level === 'error'), []); const back = await events.load(res.bytes); const [e] = events.done(back); assert.deepEqual([e.kind, e.ident, e.day, e.elements.map((x) => x.cls)], ['CALCULATION', 'VALUES', now.day, ['IFCBUILDING']]); assert.ok(e.about.includes(t('logbook.values.basis.u')), e.about);
      const [one] = await v.saved(back, h.id); assert.deepEqual(one.occasion.values, now.values); assert.ok(v.compare(one.occasion, now).filter((r) => !r.why).every((r) => r.change === 0));
    } finally { await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 300000);
})();
