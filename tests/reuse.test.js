// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What can be reused, in the building's logbook (P-2005): what holds a thing in words, with nothing graded and what the model does not say unknown, the steps that
 * fill a stock and write a condition as the write tools take them, the rows read from a model, the section in Bearbeta with its table, and with Python the chain
 * made by the core and read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Reu' + String(n).padStart(18, '0');
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw']);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, papers: [], groups: /** @type {any[]} */ ([]), joints: new Map(), events: /** @type {any[]} */ ([]) });
  const event = (n, more) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Bedömd', about: '', kind: 'INSPECTION', day: '2026-05-01', from: '', due: '', done: true, plan: '', parent: '', status: 'COMPLETED', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);
  const on = (...ids) => ids.map((id) => ({ id, guid: g(id), cls: 'IFCDOOR', name: '' }));
  const errorOf = (fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  async function house(lines = (/** @type {number[]} */ _w) => /** @type {string[]} */ ([])) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = wallsOf(plain); const text = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines(walls).join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    return { id: (await D.require('io/import').run(new File([text], 'aterbruk.ifc'), { format: 'model' }, null, 'Återbrukshus')).id, walls, bytes: new TextEncoder().encode(text) };
  }
  /** Two walls screwed together, the third glued, the fourth held by what the model does not say; the first in a stock, the second to be taken down with asbestos, the third assessed. @param {number[]} w */
  const STOCKED = (w) => [`#90001=IFCMECHANICALFASTENER('${g(1)}',$,'Skruv',$,$,$,$,$,8.,120.,.SCREW.);`, `#90002=IFCRELCONNECTSWITHREALIZINGELEMENTS('${g(2)}',$,$,$,$,#${w[0]},#${w[1]},(#90001),$);`, `#90003=IFCFASTENER('${g(3)}',$,'Lim',$,$,$,$,$,.GLUE.);`, `#90004=IFCRELCONNECTSWITHREALIZINGELEMENTS('${g(4)}',$,$,$,$,#${w[2]},#${w[2]},(#90003),$);`,
    `#90005=IFCINVENTORY('${g(5)}',$,'Lager A',$,$,.ASSETINVENTORY.,$,$,$,$,$);`, `#90006=IFCRELASSIGNSTOGROUP('${g(6)}',$,$,$,(#${w[0]},#${w[3]}),$,#90005);`,
    "#90007=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);", `#90008=IFCPROPERTYSET('${g(8)}',$,'Pset_ElementCommon',$,(#90007));`, `#90009=IFCRELDEFINESBYPROPERTIES('${g(9)}',$,$,$,(#${w[1]}),#90008);`,
    "#90010=IFCPROPERTYSINGLEVALUE('RiskType',$,IFCLABEL('ASBESTOSEFFECTS'),$);", `#90011=IFCPROPERTYSET('${g(11)}',$,'Pset_Risk',$,(#90010));`, `#90012=IFCRELDEFINESBYPROPERTIES('${g(12)}',$,$,$,(#${w[1]}),#90011);`,
    "#90013=IFCPROPERTYSINGLEVALUE('AssessmentCondition',$,IFCLABEL('Bra'),$);", "#90014=IFCPROPERTYSINGLEVALUE('AssessmentDate',$,IFCDATE('2026-04-01'),$);", `#90015=IFCPROPERTYSET('${g(15)}',$,'Pset_Condition',$,(#90013,#90014));`, `#90016=IFCRELDEFINESBYPROPERTIES('${g(16)}',$,$,$,(#${w[2]}),#90015);`];

  test('reuse: screwed is told from glued, a fastening the model does not say is unknown, and silence about substances is no clean bill', async (assert) => {
    await load(); const r = D.require('analysis/reuse'); const joint = (cls, kind) => [r.jointText({ cls, kind }), r.heldBy({ cls, kind })];
    assert.deepEqual([joint('IFCMECHANICALFASTENER', 'SCREW'), joint('IFCMECHANICALFASTENER', ''), joint('IFCFASTENER', 'GLUE'), joint('IFCFASTENER', 'MORTAR'), joint('IFCFASTENER', ''), joint('', 'Kilad')],
      [[t('logbook.reuse.joint.SCREW'), 'mechanical'], [t('logbook.reuse.joint.mechanical'), 'mechanical'], [t('logbook.reuse.joint.GLUE'), 'bonded'], [t('logbook.reuse.joint.MORTAR'), 'bonded'], [t('logbook.reuse.joint.other'), ''], ['Kilad', '']]);
    const element = (id) => ({ id, guid: g(id), cls: 'IFCDOOR', name: 'Dörr ' + id, type: '', storey: 'Plan 1' }); const document = (name, more) => Object.assign({ name, identification: '', location: '', sum: '', day: '', until: '', purpose: '' }, more);
    const read = Object.assign(NONE(), { groups: [{ id: 90, guid: g(90), cls: 'IFCINVENTORY', name: 'Dörrar', kind: '', members: [1, 2] }, { id: 91, guid: g(91), cls: 'IFCSYSTEM', name: 'El', kind: '', members: [4] }], joints: new Map([[1, [{ cls: 'IFCMECHANICALFASTENER', kind: 'SCREW' }]], [3, [{ cls: 'IFCFASTENER', kind: 'GLUE' }, { cls: 'IFCFASTENER', kind: 'GLUE' }]]]),
      papers: [Object.assign(document('hel.jpg', { location: 'https://example.org/hel.jpg?w=2' }), { on: [1], count: 1 }), Object.assign(document('intyg.pdf'), { on: [1], count: 1 })],
      events: [event(10, { elements: on(1), documents: [document('dorr.JPG', { sum: 'ab' })] }), event(11, { ident: r.HAZARD.suspected, name: 'Misstänkt: PCB', elements: on(2) }), event(12, { ident: r.HAZARD.notfound, name: 'Sökt: asbest', elements: on(2) }), event(13, { ident: r.HAZARD.suspected, name: 'Planerad', done: false, elements: on(1) })] });
    const rows = r.rowsOf(read, { elements: [1, 2, 3, 4].map(element), demolish: [3], conditions: new Map([[1, { condition: 'Bra', day: '2026-05-01T00:00:00', about: '' }]]), sizes: new Map([[1, [{ name: 'Width', value: 0.9, unit: 'm' }]]]), hazards: new Map([[3, ['Bly: ja']]]), products: new Map([[1, { manufacturer: 'Dörr AB', model: 'X', gtin: '1' }]]) });
    assert.deepEqual(rows.map((x) => [x.id, x.stock, x.demolish, x.condition, x.day, x.held]), [[1, 'Dörrar', false, 'Bra', '2026-05-01', ['mechanical']], [2, 'Dörrar', false, '', '', []], [3, '', true, '', '', ['bonded']]], 'the stock first, and what is in neither left out');
    assert.deepEqual([rows[0].photos.map((p) => p.name).sort(), rows[1].suspected, rows[1].notfound, rows[0].suspected], [['dorr.JPG', 'hel.jpg'], ['Misstänkt: PCB'], ['Sökt: asbest'], []], 'pictures alone, and only what has been done');
    assert.deepEqual([r.jointsText(rows[1]), r.jointsText(rows[2]), r.hazardText(rows[0]), r.hazardText(rows[1]), r.hazardText(rows[2])], [t('logbook.reuse.unknown'), t('logbook.reuse.joint.GLUE'), t('logbook.reuse.unsaid'), 'Misstänkt: PCB · Sökt: asbest', 'Bly: ja']);
    const slab = r.sizeText({ cls: 'IFCROOF', sizes: [{ name: 'Length', value: 11, unit: 'm' }, { name: 'Width', value: 0.3, unit: 'm' }, { name: 'Depth', value: 5.2, unit: 'm' }] });
    assert.ok(['Length', 'Thickness', 'Width'].every((x) => slab.includes(t('logbook.reuse.size.' + x))) && !slab.includes(t('logbook.reuse.size.Depth')) && slab.split(', ').some((x) => x.startsWith(t('logbook.reuse.size.Thickness')) && /0[.,]3/.test(x)), 'a roof\'s thickness is called so (G709): ' + slab);
    assert.ok(r.sizeText(rows[0]).startsWith(t('logbook.reuse.size.Width') + ' ') && r.sizeText(rows[0]).endsWith('\u00a0m')); assert.deepEqual(r.missing({ rows }).map((m) => [m.code, m.n, m.of]), [['reusecondition', 1, 2], ['reusejoint', 1, 2]]); for (const m of r.missing({ rows })) assert.ok(D.require('ui/i18n').has('logbook.missing.' + m.code), m.code);
    const table = r.tables({ rows })[0]; assert.ok(D.require('ui/i18n').has('logbook.table.' + table.id)); assert.deepEqual([table.columns[0].name, table.rows.map((x) => x[0]), table.rows.every((x) => x.length === table.columns.length)], ['guid', [g(1), g(2), g(3)], true]); assert.equal(r.text({ rows })[0].rows.length, 3); assert.deepEqual([r.tables({ rows: [] }), r.text({ rows: [] }), r.missing({ rows: [] })], [[], [], []]);
    return 'ok';
  }, 60000);

  test('reuse: the steps fill a stock there is or a new one, a condition stays in the diary too, and what is wrong is said', async (assert) => {
    await load(); const r = D.require('analysis/reuse'); const w = D.require('ai/write-tools'); const take = (steps) => { const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } return cs; };
    const made = r.stockSteps(NONE(), [], { stock: '', name: 'Dörrar', day: '2026-05-02', about: 'Förrådet' }, [5, 6]); const cs = take(made); assert.deepEqual(made.map((s) => s.tool), ['create_work_schedule', 'create_task', 'set_task_time', 'set_entity_attributes', 'assign_phase', 'create_group']); assert.deepEqual([made[1].args.predefined_type, made[5].args], ['MOVE', { ifc_class: 'IfcInventory', name: 'Dörrar', ids: [5, 6] }]);
    const many = Array.from({ length: 501 }, (_x, i) => i + 1); const big = r.stockSteps(NONE(), [], { stock: '', name: 'Tegel', day: '2026-05-02' }, many); take(big); assert.deepEqual(big.slice(-2).map((s) => [s.tool, s.args.ids.length, s.args.id]), [['create_group', 500, undefined], ['set_group', 1, 'new-3']], 'the new stock by its ref');
    const has = Object.assign(NONE(), { groups: [{ id: 90, guid: g(90), cls: 'IFCINVENTORY', name: 'Lager A', kind: '', members: [1] }] }); assert.deepEqual(r.stockSteps(has, [], { stock: g(90), day: '' }, [5]), [{ tool: 'set_group', args: { ids: [5], id: g(90), kind: null, name: null } }], 'no day, no move in the diary');
    assert.deepEqual([errorOf(() => r.stockSteps(NONE(), [], { stock: '', name: ' ' }, [5])), errorOf(() => r.stockSteps(has, [], { stock: '', name: 'lager a' }, [5])), errorOf(() => r.stockSteps(NONE(), cs.ops, { stock: '', name: 'Dörrar' }, [5]))], [t('logbook.reuse.err.name'), t('logbook.reuse.err.taken', { name: 'lager a' }), t('logbook.reuse.err.taken', { name: 'Dörrar' })]);
    const out = r.takeSteps(has, [], { stock: g(90), day: '2026-05-04', about: 'Skolan' }, [1, 5]); take(out); assert.deepEqual([out[1].args.predefined_type, out[1].args.name, out[out.length - 1].args], ['MOVE', t('logbook.reuse.taken.to', { name: 'Lager A', to: 'Skolan' }), { ids: [1], id: g(90), kind: null, name: null, remove: true }], 'only what lies there');
    assert.deepEqual([errorOf(() => r.takeSteps(has, [], { stock: g(90) }, [5])), r.takeSteps(has, [], { stock: g(90), day: '' }, [1]).length], [t('logbook.reuse.err.none', { name: 'Lager A' }), 1]);
    const named = (/** @type {string} */ about) => r.takeSteps(has, [], { stock: g(90), day: '2026-05-04', about }, [1])[1].args.name; assert.deepEqual([named(''), named('x'.repeat(81))], [t('logbook.reuse.taken', { name: 'Lager A' }), t('logbook.reuse.taken', { name: 'Lager A' })], 'nowhere told, or a text too long for a name');
    const both = r.conditionSteps(NONE(), [], { condition: 'Bra', day: '2026-05-03', about: 'Repor', hazard: 'suspected', substance: 'PCB', organisation: 'Inventerarna AB' }, [5], [{ name: 'a.jpg', sum: 'ab'.repeat(32) }]); take(both);
    assert.deepEqual(both.filter((s) => s.tool === 'create_task').map((s) => [s.args.name, s.args.identification || '']), [[t('logbook.reuse.assessed', { condition: 'Bra' }), ''], [t('logbook.reuse.suspected', { name: 'PCB' }), 'SUSPECTED']]); assert.deepEqual([both.filter((s) => s.tool === 'set_document').length, both.filter((s) => s.tool === 'assign_actor').every((s) => s.args.organization === 'Inventerarna AB')], [1, true], 'the photo once');
    assert.deepEqual(both[both.length - 1].args, { ids: [5], pset: 'Pset_Condition', properties: [{ name: 'AssessmentDate', value: '2026-05-03' }, { name: 'AssessmentCondition', value: 'Bra' }, { name: 'AssessmentDescription', value: 'Repor' }] });
    assert.ok(!r.conditionSteps(NONE(), [], { day: '2026-05-03', hazard: 'notfound', substance: 'asbest' }, [5], []).some((s) => s.tool === 'set_properties'), 'a search alone writes no condition');
    const bad = (v) => errorOf(() => r.conditionSteps(NONE(), [], v, [5], [])); assert.deepEqual([bad({ day: '', condition: 'Bra' }), bad({ day: '2026-05-03' }), bad({ day: '2026-05-03', hazard: 'suspected' }), errorOf(() => r.stockSteps(Object.assign(NONE(), { old: true }), [], { stock: '', name: 'x' }, [5]))], ['logbook.event.err.day', 'logbook.reuse.err.condition', 'logbook.reuse.err.substance', 'logbook.event.err.old'].map((k) => t(k)));
    return 'ok';
  });

  test('reuse in Rita: the rows of a model with stock, status, condition and substances, a photo entered with a condition, a refused assessment leaves no file, and the list becomes a dataset', async (assert) => {
    await load(); const files = D.require('data/log-files'); const datasets = D.require('data/datasets'); const h = await house(STOCKED); const given = /** @type {any[][]} */ ([]); let refuse = ''; let picked = /** @type {number[]} */ ([]); let table = '';
    const view = D.require('ui/bearbeta/log-reuse').create({ name: () => 'Huset', datasetId: () => h.id, ops: () => [], picked: () => picked, addAll: async (steps) => { given.push(steps); return refuse ? { refused: { error: refuse } } : { refused: null }; }, leadTo: (made) => { table = made.id; return undefined; } }); document.body.append(view.el); const q = (sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      const read = await D.require('data/log-events').load(h.bytes); await view.show(read); const by = new Map(view.state.rows.map((r) => [r.id, r])); const [a, b, c, d] = h.walls.map((id) => by.get(id));
      assert.deepEqual([a, b, c, d].map((r) => [r.stock, r.demolish, r.condition, r.held]), [['Lager A', false, '', ['mechanical']], ['', true, '', ['mechanical']], ['', false, 'Bra', ['bonded']], ['Lager A', false, '', []]]); assert.deepEqual([c.day, a.hazards.length, b.hazards.length > 0, a.sizes.length > 0], ['2026-04-01', 0, true, true], JSON.stringify(b.hazards));
      assert.ok(q('[data-log-reuse-rows="4"]') && q('[data-log-reuse-held="bonded"]')); q('[data-log-reuse-stock] button').click(); assert.equal(view.form().state.values.stock, g(5), 'the stock there is'); assert.equal(await view.form().go(), false); assert.equal(view.form().state.error, t('logbook.reuse.err.pick'));
      picked = [h.walls[3]]; q('[data-log-reuse-take] button').click(); assert.equal(await view.form().go(), true, view.form() && view.form().state.error); assert.deepEqual(given.pop().pop().args, { ids: [h.walls[3]], id: g(5), kind: null, name: null, remove: true }); q('[data-log-reuse-stock] button').click();
      picked = [h.walls[1]]; assert.equal(await view.form().go(), true, view.form() && view.form().state.error); assert.deepEqual(given[0][given[0].length - 1].args, { ids: [h.walls[1]], id: g(5), kind: null, name: null });
      q('[data-log-reuse-assess] button').click(); view.form().state.values.condition = 'Bra'; view.state.files.push({ name: 'a.txt', type: 'text/plain', bytes: new Uint8Array([1, 2]) }); refuse = 'Nej'; assert.equal(await view.form().go(), false); assert.equal((await files.list(h.id)).length, 0, 'no file left'); refuse = ''; assert.equal(await view.form().go(), true, view.form() && view.form().state.error); const kept = await files.list(h.id);
      assert.deepEqual([kept.length, given[2].find((s) => s.tool === 'set_document').args.identification, view.state.open, view.state.files.length], [1, 'sha256:' + kept[0].sum, '', 0]);
      await view.makeTable(); const own = await datasets.ensureOpen(table); const rows = (await own.engine.exec('select guid from data order by 1'))[0].values.map((r) => r[0]); assert.deepEqual([rows.length, rows.every((x) => /^[0-9A-Za-z_$]{22}$/.test(String(x))), own.meta.source.reuse.datasetId], [4, true, h.id]);
      assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((x) => !(x.getAttribute('title') || x.querySelector('button[data-tip]'))).length, 0, 'every button has a tip'); await view.show(Object.assign(NONE(), { old: true })); assert.ok(!q('[data-log-reuse-stock]') && !q('[data-log-reuse-assess]'), 'IFC2X3 is shown, not changed');
    } finally { view.destroy(); view.el.remove(); for (const id of [table, h.id].filter(Boolean)) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('reuse: the core makes the stock, the move and the condition without errors, and they are read back', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const r = D.require('analysis/reuse'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await house(); let next = '';
    const make = async (id, steps) => { const cs = w.create(id); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } const res = await D.require('data/ifc-ops').previewChangeset(id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []); return res.bytes; };
    try {
      await D.require('data/python-bridge').bridge.start(); const read = await events.load(h.bytes); const one = await make(h.id, r.stockSteps(read, [], { stock: '', name: 'Dörrar', day: '2026-05-02', about: '' }, [h.walls[0]]));
      next = (await D.require('io/import').run(new File([one], 'ett.ifc'), { format: 'model' }, null, 'Ett')).id; const then = await events.load(one); assert.equal(then.groups.filter((x) => x.cls === 'IFCINVENTORY').length, 1);
      const steps = [...r.stockSteps(then, [], { stock: r.stocksOf(then)[0].guid, day: '' }, [h.walls[1]]), ...r.conditionSteps(then, [], { condition: 'Bra', day: '2026-05-03', about: 'Repor', hazard: 'suspected', substance: 'PCB', organisation: 'Inventerarna AB' }, [h.walls[1]], [])];
      const two = await make(next, steps); await D.require('data/datasets').remove(next); next = (await D.require('io/import').run(new File([two], 'tva.ifc'), { format: 'model' }, null, 'Två')).id; const back = await events.load(two); const { rows } = await r.gather(next, back);
      assert.deepEqual(rows.map((x) => [x.id, x.stock, x.condition, x.day, x.about, x.suspected]), [[h.walls[0], 'Dörrar', '', '', '', []], [h.walls[1], 'Dörrar', 'Bra', '2026-05-03', 'Repor', [t('logbook.reuse.suspected', { name: 'PCB' })]]]);
      assert.deepEqual(events.done(back).map((e) => [e.kind, e.day]).sort(), [['INSPECTION', '2026-05-03'], ['INSPECTION', '2026-05-03'], ['MOVE', '2026-05-02']]);
      const three = await events.load(await make(next, r.takeSteps(back, [], { stock: r.stocksOf(back)[0].guid, day: '2026-05-04', about: '' }, h.walls))); assert.deepEqual([r.stocksOf(three).map((x) => [x.name, x.members]), events.done(three)[0].day, events.done(three)[0].elements.length], [[['Dörrar', []]], '2026-05-04', 2], 'taken out again, and the stock stays');
    } finally { for (const id of [h.id, next].filter(Boolean)) await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
