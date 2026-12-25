// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.111.0 (catalogue 1.96.0, Väg 14): a road's courses made one pavement (create_pavement) as a step and in words, the
 * road that Svep längs linje makes as one, and a quantity list that counts the courses once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 0, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };

  test('core 1.111.0: a road\'s courses made one pavement as a step, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1111'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'create_pavement', Object.assign({ ids: [12, 13], name: 'Infart', kind: 'flexible', object_type: null, description: null }, args));
    const out = step({}); assert.ok(out.ok, out.error || '');
    assert.deepEqual([cs.ops[0].ids, cs.ops[0].kind, cs.ops[0].name, cs.ops[0].ref], [[12, 13], 'FLEXIBLE', 'Infart', 'new-1']);
    const said = w.describe(cs.ops[0]); for (const part of ['Infart', '12, 13', t('model.edit.sweep.pavement.FLEXIBLE').toLowerCase()]) assert.ok(said.includes(part), `${part}: ${said}`);
    assert.ok(!/ai\.change|undefined|\{/.test(said), said);
    assert.ok(step({ kind: 'USERDEFINED', object_type: 'Grusväg' }).ok); assert.ok(w.describe(cs.ops[1]).includes('Grusväg'), 'a kind of one\'s own by its name');
    assert.ok(w.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3 }).ok);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ name: ' ' }, 'needs a name'], [{ ids: [] }, 'ids'], [{ kind: 'ASPHALT' }, 'kind must be'], [{ kind: 'USERDEFINED' }, 'needs object_type']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
    const { wordsOf } = D.require('ai/core-words');
    assert.equal(wordsOf('a pavement is made of courses (IfcCourse), not of IfcWall #7 \'Vägg\''), t('core.err.pavement.course', { element: 'IfcWall #7 \'Vägg\'' }));
    assert.equal(wordsOf('create_pavement needs IFC 4.3: IFC4 has neither pavements nor their courses'), t('core.err.pavement.schema', { schema: 'IFC4' }));
    return 'ok';
  }, 60000);

  test('core 1.111.0: a road drawn along a line is one pavement of its layers, with the measures of the form', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('pavement'); assert.ok(!w.call(cs, 'create_alignment', LINE).error);
    const s = /** @type {any} */ ({ tool: 'sweep', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref || null); return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { sweep, state } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.sweep;
    Object.assign(o, { kind: 'road', width: 6, top: 0, left: 0, both: false, name: 'Infart' }); sweep.place([5, 0]); sweep.place([55, 0]); assert.equal(s.error, '');
    const courses = cs.ops.filter((/** @type {any} */ x) => x.tool === 'create_element').map((/** @type {any} */ x) => x.ref); const of = (/** @type {string} */ tool) => cs.ops.filter((/** @type {any} */ x) => x.tool === tool);
    const [p] = of('create_pavement'); assert.deepEqual([of('create_pavement').length, p.ids, p.name, p.kind], [1, courses, 'Infart', 'FLEXIBLE']);
    assert.deepEqual(of('set_properties').map((/** @type {any} */ x) => [x.ids, x.pset, Object.entries(x.properties)]), [
      ...[0.05, 0.15, 0.4].map((v, i) => [[courses[i]], 'Pset_CourseCommon', [['NominalThickness', v]]]), [[p.ref], 'Pset_PavementCommon', [['NominalThickness', 0.6], ['NominalWidth', 6], ['StructuralSlope', 0.025]]]]);
    // One on each side of the line is two pavements, and a surface without a fall has none to tell; a concrete one is rigid.
    cs.ops.length = 1; Object.assign(o, { both: true, left: 5, falls: 'none', pavement: 'RIGID', name: '' }); sweep.place([5, 5]); sweep.place([55, 5]); assert.equal(s.error, '');
    const all = of('create_element').map((/** @type {any} */ x) => x.ref); const two = of('create_pavement'); const props = of('set_properties');
    assert.deepEqual(two.map((/** @type {any} */ x) => [x.ids, x.kind, x.name]), [[all.slice(0, 3), 'RIGID', t('model.edit.sweep.pavement.name')], [all.slice(3), 'RIGID', t('model.edit.sweep.pavement.name')]]);
    assert.deepEqual([props[0].ids, props[3].ids, Object.keys(props[3].properties).length], [[all[0], all[3]], two.map((/** @type {any} */ x) => x.ref), 2]);
    return 'ok';
  }, 60000);

  test('core 1.111.0: a quantity list counts a pavement\'s courses once, whatever it groups by', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/pavement-fixture'); const analysis = await D.ensure(['draw', 'model'], () => D.require('analysis/model')); const datasets = D.require('data/datasets');
    const m = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg med beläggning');
    try {
      const { engine } = await datasets.ensureOpen(m.id); const q = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const [[id]] = await q("select id from data where typ = 'IfcPavement'"); assert.deepEqual(Array.from(await D.require('analysis/element-quantities').summedOf(engine)), [Number(id)]);
      const [[whole]] = await q(`select varde from _quantities where id = ${Number(id)} and namn = 'GrossVolume'`); const near = (/** @type {number} */ a) => Math.abs(a - Number(whole)) < 0.01;
      const file = await analysis.fromFile(m.id, { groups: [] }); const at = (/** @type {any} */ out, /** @type {string} */ n) => out.columns.findIndex((/** @type {any} */ c) => c.name === n);
      assert.ok(near(Number(file.rows[0][at(file, 'volym_m3')])), JSON.stringify([file.rows, whole]));
      const mixed = await D.require('analysis/element-quantities').takeoff(m.id, { groups: [], plain: true }); assert.ok(near(Number(mixed.rows[0][at(mixed, 'volym_m3')])), JSON.stringify([mixed.rows, whole]));
      const by = await analysis.fromFile(m.id, { groups: ['typ'] }); const row = by.rows.find((/** @type {any[]} */ r) => r[0] === 'IfcPavement'); assert.deepEqual([row && row[at(by, 'antal')], row && row[at(by, 'volym_m3')]], [1, null], 'counted, and its volume stands with its courses');
    } finally { await datasets.remove(m.id); }
    return 'ok';
  }, 120000);

  /** A model shown in 3D in Rita with some of its elements marked, and a tool pressed in Bygg or Ändra. @param {string} text @param {string} sql the marked ones' ids @param {string} tool @param {(q: (sel: string) => any, until: (fn: () => any, what: string) => Promise<any>) => Promise<void>} then */
  async function inRita(text, sql, tool, then) {
    await ready(); const datasets = D.require('data/datasets'); await D.ensure(['import']); let id = '';
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (/** @type {string} */ x) => /** @type {any} */ (root.querySelector(x));
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 50)); } };
    try {
      id = (await D.require('io/import').run(new File([text], 'rita.ifc'), { format: 'model' }, null, 'I Rita')).id; const ids = (await D.require('data/model').rowsOf(id, sql)).map((/** @type {any} */ x) => Number(x.id)); assertTwo(ids);
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 'the dataset');
      shell.store.set({ selectedId: id, openElement: { datasetId: id, id: ids[0], ids } }); shell.activate('rita');
      const drawn = await until(() => { const box = q('.dm-model-host:not(.dm-model-plan)'); return box && box._dmModel; }, 'the model'); await until(() => drawn.marked().length === 2, 'two marked');
      const item = await until(() => ['build', 'modify'].flatMap((g) => { const m = q(`[data-model-tools-group="${g}"]`); return m ? m.items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])) : []; }).find((/** @type {any} */ x) => x.id === tool && x.onSelect), 'the tool'); item.onSelect(); await then(q, until);
    } finally { root.remove(); if (id) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }
  const assertTwo = (/** @type {number[]} */ ids) => { if (ids.length !== 2) throw new Error('two are to be marked: ' + ids.length); };

  test('core 1.111.0: the courses of a pavement in the file are known as parts of a whole when they are marked in Rita (G749, P-2379)', async (assert) => {
    await inRita(D.require('tests/fixtures/pavement-fixture').text, "select id from data where typ = 'IfcCourse' order by id limit 2", 'assembly', async (q, until) => {
      const held = await until(() => q('[data-model-tools-assembly-held]'), 'that they are in a pavement'); assert.equal(held.textContent, D.t('model.edit.assembly.courses.held')); assert.ok(q('[data-model-tools-assembly-courses]').hasAttribute('disabled'));
    });
    return 'ok';
  }, 150000);

  test('model tools: ducts of the file marked in 3D in Rita are turned with what they are connected to (P-2424)', async (assert) => {
    const net = D.require('tests/fixtures/flow-net').start('kanaler'); const round = net.type('D200', [0.2]); net.run('A', round, [0, 0, 1], 3); net.run('B', round, [3, 0, 1], 3); net.joins('Ab-Ba'); const file = net.file();
    await inRita(typeof file === 'string' ? file : await file.text(), "select id from data where typ = 'IfcDuctSegment' order by id", 'rotate', async (q, until) => { const follow = await until(() => q('[data-model-tools-follow]'), 'the choice of what goes along'); assert.equal(follow.value, 'joined'); });
    return 'ok';
  }, 150000);
})();
