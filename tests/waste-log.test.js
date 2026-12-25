// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The waste in the building's logbook (P-2003): the codes of treatment and what they lead to, the steps of a plan and of a load as the write tools take
 * them, the control plan's points and weighings taken in once, the account with what is unknown kept apart, the part of the logbook, the section in
 * Bearbeta, and with Python the whole chain made by the core and read back, without the same waste twice in the control plan's IFC.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixture = D.require('tests/strip-fixture');
  const datasets = D.require('data/datasets');
  const g = (n) => '0Was' + String(n).padStart(18, '0');
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw']);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, events: [] });
  const event = (n, more) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Trä', about: '', kind: 'DISPOSAL', day: '', from: '', due: '', done: false, plan: 'WASTE', parent: '', status: '', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);
  const kg = (value) => [{ name: 'x', code: '', value, unit: 'kg' }];
  const cls = (kind, code) => ({ code, name: code, system: D.require('data/waste-log').SYSTEMS[kind].system, uri: '' });
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  async function house() {
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
    return { id: (await D.require('io/import').run(new File([text], 'riv.ifc'), { format: 'model' }, null, 'Rivhus')).id, walls: wallsOf(text), bytes: new TextEncoder().encode(text) };
  }
  /** The steps through the write tools, as Ändringar takes them. */
  function through(cs, steps) {
    const w = D.require('ai/write-tools'); const base = D.require('data/log-steps').refsIn(cs.ops);
    for (const s of steps) { const out = w.call(cs, s.tool, JSON.parse(JSON.stringify(s.args).replace(/"new-(\d+)"/g, (_m, n) => `"new-${Number(n) + base}"`))); assertOk(out.ok, s.tool + ': ' + JSON.stringify(out)); }
    return cs;
  }
  function assertOk(ok, text) { if (!ok) throw new Error(text); }

  test('waste codes: the treatments and what each can lead to, a hazardous code never proposed, and the other chapters beside chapter 17', async (assert) => {
    await load(); const c = D.require('data/waste-codes'); assert.equal(c.CODES.length, 38); assert.equal(new Set(c.ALL.map((x) => x.code)).size, c.ALL.length); assert.ok(c.ALL.length > 80 && c.CODES.every((x) => x.code.startsWith('17 ')));
    assert.deepEqual([c.outcomeOf('r1'), c.outcomeOf('R 5'), c.outcomeOf('R 5', 'backfilling'), c.outcomeOf('R 5', 'landfill'), c.outcomeOf('D 1'), c.outcomeOf('R 13'), c.outcomeOf('X 1', 'reuse')], ['energy', '', 'backfilling', '', 'landfill', 'interim', '']);
    assert.deepEqual([c.treatment('D 11').outcomes, c.TREATMENTS.length, c.treatment('R 14')], [[], 28, null]); for (const x of c.TREATMENTS) for (const o of x.outcomes) assert.ok(c.OUTCOMES.includes(o), x.code);
    assert.deepEqual([c.tried('17 06 03'), c.tried('13 02 08'), c.tried('17 01 01')], [true, false, false], 'hazardous when tried, hazardous always, not hazardous');
    for (const fraction of Object.keys(c.WHOLE)) for (const name of ['Asbest', 'Betong med PCB', 'Trä', '', 'Lysrör']) assert.ok(!c.get(c.propose(fraction, name).code).hazardous, fraction + ' ' + name);
    const i18n = D.require('ui/i18n'); for (const x of c.OUTCOMES) assert.ok(i18n.has('logbook.waste.outcome.' + x), x); for (const x of c.TRANSPORTS) assert.ok(i18n.has('logbook.waste.transport.' + x), x);
    return 'ok';
  }, 60000);

  test('waste log: a plan and a load become steps the write tools take, in a plan the model has or one made first, and a goal is set once', async (assert) => {
    await load(); const log = D.require('data/waste-log'); const w = D.require('ai/write-tools');
    const items = [{ code: '17 02 01', name: 'Trä', kg: 1200.4, elements: [5, 5, 6], key: 'point-1', treatment: 'R 1', outcome: 'recycling', transport: 'road', transporter: 'Åkeri AB', receiver: 'Värmeverket AB', from: 'Gården 1', to: 'Verket' }, { code: '17 01 01', name: 'Betong', elements: Array.from({ length: 501 }, (_x, i) => i + 10) }];
    const { steps, refs } = log.planSteps(NONE(), [], items); const cs = through(w.create('x'), steps);
    assert.deepEqual([steps[0].args.identification, steps[0].args.predefined_type, refs], ['WASTE', 'PLANNED', ['new-2', 'new-4']], 'the plan, the wood, its mass, the concrete');
    assert.deepEqual(steps.filter((s) => s.tool === 'create_task').map((s) => [s.args.schedule, s.args.predefined_type, s.args.identification]), [['new-1', 'DISPOSAL', 'point-1'], ['new-1', 'DISPOSAL', null]]);
    assert.deepEqual(steps.filter((s) => s.tool === 'assign_phase').map((s) => [s.args.phase, s.args.ids.length]), [['new-2', 2], ['new-4', 500], ['new-4', 1]]);
    assert.deepEqual(steps.filter((s) => s.tool === 'set_classification').map((s) => s.args.code), ['17 02 01', 'R 1', 'energy', 'road', '17 01 01'], 'fuel is energy, whatever is said');
    assert.deepEqual(steps.filter((s) => s.tool === 'assign_actor').map((s) => [s.args.organization, s.args.user_role]), [['Åkeri AB', 'Avfallstransportör'], ['Värmeverket AB', 'Avfallsmottagare']]);
    assert.deepEqual(steps.filter((s) => s.tool === 'create_resource').map((s) => s.args.quantity), [{ value: 1200.4, unit: 'kg' }], 'an unknown mass is not written');
    assert.equal(log.planSteps(NONE(), cs.ops, [items[1]]).steps[0].args.schedule, steps[0].args.name, 'the plan that waits'); assert.equal(log.planSteps(Object.assign(NONE(), { plans: { WASTE: { id: 1, guid: g(1), name: 'A' } } }), [], [items[1]]).steps[0].args.schedule, g(1));
    let said = ''; try { log.planSteps(Object.assign(NONE(), { old: true }), [], items); } catch (err) { said = /** @type {Error} */ (err).message; } assert.equal(said, t('logbook.event.err.old'));
    const done = log.doneSteps(NONE(), { parent: g(2), code: '17 02 01', name: 'Trä', day: '2026-05-12', kg: '1 100,5', elements: [5], treatment: 'R 3', outcome: 'recycling', receiver: 'Sågen AB', documents: [{ name: 'Vågsedel', sum: 'ab'.repeat(32) }] }); through(w.create('x'), done);
    assert.deepEqual([done[0].args.parent, done[0].args.schedule, done.find((s) => s.tool === 'create_resource').args.quantity.value], [g(2), undefined, 1100.5]); assert.ok(done.some((s) => s.tool === 'set_document'));
    const goal = log.goalStep(NONE(), [], 0.7); assert.equal(goal.tool, 'create_objective'); const waits = through(w.create('x'), [goal]); const again = log.goalStep(NONE(), waits.ops, 0.8); assert.deepEqual([again.tool, again.args.metrics[0].value], ['edit_objective', 0.8]); through(waits, [again]);
    for (const x of [0, 1.2, NaN]) { let error = ''; try { log.goalStep(NONE(), [], x); } catch (err) { error = /** @type {Error} */ (err).message; } assert.equal(error, t('logbook.waste.goal.err'), String(x)); }
    return 'ok';
  }, 60000);

  test('waste of a whole: the parts of what is demolished come along but those with a status of their own, and a part is told of by its whole', async (assert) => {
    await load(); const log = D.require('data/waste-log'); const wholes = new Map([[2, 1], [3, 1], [4, 3], [5, 3]]); const read = (...ids) => Object.assign(NONE(), { wholes, events: [event(1, { elements: ids.map((id) => ({ id, guid: g(id), cls: 'IFCWALL', name: '' })) })] });
    assert.deepEqual([log.withParts(read(), [1], []), log.withParts(read(), [1], [3]), log.withParts(NONE(), [1], [])], [[1, 2, 3, 4, 5], [1, 2], [1]]);
    assert.deepEqual([[1, 2, 5].map(log.toldOf(read(1))), [1, 3, 2].map(log.toldOf(read(4, 5))), [1, 3].map(log.toldOf(read(4))), [1].map(log.toldOf(read(2, 4, 5)))], [[true, true, true], [false, true, false], [false, false], [true]]);
    assert.ok(log.withParts({ wholes: new Map([[1, 2], [2, 1]]) }, [1], []).length === 2 && !log.toldOf(Object.assign(read(), { wholes: new Map([[1, 2], [2, 1]]) }))(1), 'a ring ends');
    return 'ok';
  });

  test('waste account: the shares, what is unknown never zero, hazardous waste and soil outside the share, and what was taken away without a plan', async (assert) => {
    await load(); const log = D.require('data/waste-log'); const own = (kind, code) => [cls('code', code), ...(kind ? [cls('outcome', kind)] : [])];
    const read = Object.assign(NONE(), { goal: { name: 'Mål', share: 0.7 }, events: [event(1, { codes: own('', '17 02 01'), amounts: kg(1000), elements: [{ id: 5, guid: g(5), cls: 'IFCWALL', name: 'V1' }] }), event(2, { parent: g(1), done: true, day: '2026-05-02', amounts: kg(600), codes: [cls('treatment', 'R 3'), cls('outcome', 'recycling')], actors: [{ name: 'Sågen AB', role: 'Avfallsmottagare', person: false }] }),
      event(3, { parent: g(1), done: true, day: '2026-05-01', amounts: kg(200), codes: [cls('treatment', 'R 1')] }), event(4, { parent: g(1), done: true, day: '2026-05-03' }), event(6, { name: 'Jord', codes: own('', '17 05 04'), amounts: [] }), event(7, { parent: g(6), done: true, amounts: kg(5000), codes: own('landfill', '17 05 04') }),
      event(8, { name: 'Asbest', plan: '', done: true, day: '2026-04-01', codes: own('landfill', '17 06 05'), amounts: kg(40) }), event(9, { name: 'Okänt', codes: [], done: true, plan: '', amounts: kg(200) })] });
    const rows = log.rowsOf(read); assert.deepEqual(rows.map((r) => [r.name, r.code, r.planned, r.weighed, r.loads.length, r.hazardous]), [['Trä', '17 02 01', 1000, 800, 3, false], ['Jord', '17 05 04', null, 5000, 1, false], ['Asbest', '17 06 05', null, 40, 1, true], ['Okänt', '', null, 200, 1, false]]);
    assert.deepEqual([rows[0].loads.map((l) => l.day), rows[0].loads[1].receiver, rows[0].elements], [['2026-05-01', '2026-05-02', '2026-05-03'], 'Sågen AB', [5]]);
    const got = log.account(rows); assert.deepEqual([got.planned, got.weighed, got.unknown, got.unweighed, got.unplanned, got.hazardous, got.unsure], [1000, 6040, 200, 1, 1, 40, true]);
    assert.deepEqual(got.outcomes.map((x) => [x.outcome, x.kg]), [['recycling', 600], ['energy', 200], ['landfill', 5040]]); assert.equal(got.share, 0.6, '600 of 1 000 kg, the unknown in it');
    const empty = log.account(log.rowsOf(NONE())); assert.deepEqual([empty.planned, empty.weighed, empty.share, empty.outcomes], [null, null, null, []]);
    // The logbook's part.
    const part = D.require('analysis/logbook-waste'); const x = part.gather('x', read); const tables = part.tables(x); assert.deepEqual(tables.map((y) => [y.id, y.rows.length]), [['waste', 4], ['wasteloads', 6], ['wasteoutcomes', 4]]); for (const y of tables) assert.ok(y.rows.every((r) => r.length === y.columns.length), y.id);
    assert.ok(tables[0].rows.some((r) => r[1] === '17 06 05*'), 'a hazardous code with its asterisk'); assert.ok(part.text(x)[1].lead.includes('60')); assert.deepEqual(part.missing(x).map((m) => [m.code, m.n]), [['wastecode', 1], ['wasteweight', 1], ['wasteoutcome', 2], ['wastereceiver', 5], ['wastenote', 6]]);
    assert.deepEqual([part.tables(part.gather('x', null)), part.text(part.gather('x', null)), part.missing(part.gather('x', null))], [[], [], []], 'without waste nothing is said');
    return 'ok';
  }, 60000);

  test('waste of the control plan: its points and weighings come into the logbook once, an older point as it was, and the review reads who carries and receives', async (assert) => {
    await load(); const plan = D.require('data/control-plan'); const log = D.require('data/waste-log'); const share = D.require('data/share-scan'); const h = await house();
    try {
      const old = await plan.add(h.id, { title: 'Gips', wasteRef: { fraction: 'gips', massKg: 900 } }); assert.deepEqual((await plan.list(h.id))[0].wasteRef, { fraction: 'gips', code: '17 08 02', massKg: 900 }, 'nothing more than before'); const unsaid = await plan.add(h.id, { title: 'Tegel', wasteRef: { fraction: 'mineral', massKg: null } }); assert.equal((await plan.list(h.id)).find((x) => x.guid === unsaid.guid).wasteRef.massKg, null, 'not known is not 0 kg'); await plan.remove(h.id, unsaid.guid);
      const p = await plan.add(h.id, { title: 'Trä', wasteRef: { fraction: 'tra', massKg: 1000, treatment: 'r3', outcome: 'recycling', transport: 'road', transporter: 'Åkeri AB', receiver: 'anna.andersson@example.org', to: 'Sågen', outside: 'x' } });
      const points = await plan.list(h.id); const mine = points.find((x) => x.guid === p.guid); assert.deepEqual(mine.wasteRef, { fraction: 'tra', code: '17 02 01', massKg: 1000, treatment: 'R 3', outcome: 'recycling', transport: 'road', transporter: 'Åkeri AB', receiver: 'anna.andersson@example.org', to: 'Sågen' });
      assert.equal((await share.pointFindings([mine])).texts, 1); const clean = await share.cleanPoints([mine], { texts: 'mask' }); assert.ok(!JSON.stringify(clean).includes('anna.andersson') && mine.wasteRef.receiver.includes('anna'), 'masked in the copy only');
      await plan.addVerification(h.id, p.guid, { result: 'pass', value: '980', unit: 'kg', who: 'Pella', date: '2026-05-12' }); await plan.addVerification(h.id, p.guid, { result: 'pass', value: '12', unit: 'st', date: '2026-05-12' }); await plan.addVerification(h.id, old.guid, { result: 'pass', value: '850', unit: 'kg', date: '' });
      const list = await plan.list(h.id); const from = log.lacking(NONE(), [], list); assert.deepEqual([from.points.length, from.loads.length], [2, 2], 'pieces are no weight');
      const dated = list.flatMap((x) => x.verifications).filter((v) => v.unit === 'kg' && v.date).length; const got = log.fromControl(NONE(), [], from, { idsOf: () => [h.walls[0]] }); assert.equal(got.undated, 2 - dated); assert.ok(!JSON.stringify(got.steps).includes('Pella'), 'no person comes along');
      const cs = through(D.require('ai/write-tools').create(h.id), got.steps); const load1 = got.steps.filter((s) => s.tool === 'create_task' && s.args.parent); assert.equal(load1.length, dated); assert.ok(load1.every((s) => /^new-/.test(s.args.parent)));
      const waiting = log.lacking(NONE(), cs.ops, list); assert.deepEqual([waiting.points.length, waiting.loads.length], [0, 0], 'not while they wait');
      const saved = Object.assign(NONE(), { events: [event(1, { ident: p.guid })] }); const later = log.lacking(saved, [], list); assert.deepEqual([later.points.map((x) => x.title), later.loads.find((x) => x.point.title === 'Trä').parent], [['Gips'], g(1)]);
      assert.deepEqual(log.account(log.rowsOfPoints(list)).outcomes.map((x) => [x.outcome, x.kg]), [['recycling', 980]]); assert.equal(log.account(log.rowsOfPoints(list)).unknown, 850);
      const doc = await D.require('docgen/control-plan-doc').context(h.id); assert.deepEqual([doc.avfallsutfall.finns, doc.avfallsutfall.rader.length], [true, 2], 'recycled and unknown in the documents');
    } finally { await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('waste in Rita: the wall marked as demolished is planned with its codes, a load is entered with its note, and a refused one leaves no file', async (assert) => {
    await load(); const files = D.require('data/log-files'); const h = await house(); const given = []; let refuse = '';
    try {
      const view = D.require('ui/bearbeta/log-waste').create({ datasetId: () => h.id, ops: () => [], picked: () => [h.walls[0]], addAll: async (steps) => { given.push(steps); return refuse ? { refused: { error: refuse } } : { refused: null }; } }); document.body.append(view.el);
      const q = (sel) => /** @type {any} */ (view.el.querySelector(sel)); const idle = () => fixture.waitFor(() => !view.state.busy, 60000, 'the work done');
      try {
        await view.show(NONE()); assert.ok(q('[data-log-waste-none]') && !q('[data-log-waste-control]'), 'no control plan, no button'); q('[data-log-waste-plan] button').click(); await idle(); assert.equal(view.state.error, ''); const steps = given[0];
        assert.ok(steps[0].args.identification === 'WASTE' && steps.filter((s) => s.tool === 'assign_phase').every((s) => s.args.ids.join() === String(h.walls[0])), JSON.stringify(steps).slice(0, 500));
        const el1 = { id: h.walls[0], guid: g(5), cls: 'IFCWALL', name: 'V1' }; await view.show(Object.assign(NONE(), { plans: { WASTE: { id: 1, guid: g(9), name: 'P' } }, events: [event(1, { codes: [cls('code', '17 06 05')], amounts: kg(100), elements: [el1] })] })); assert.ok(q('[data-log-waste-rows="1"]') && q('[data-log-waste-hazard]'));
        q('[data-log-waste-plan] button').click(); await idle(); assert.equal(q('[data-log-waste-error]').textContent, t('logbook.waste.plan.all')); q(`[data-log-waste-done="${g(1)}"] button`).click(); const form = view.form(); assert.ok(form); view.state.files.push({ name: 'sedel.txt', type: 'text/plain', bytes: new Uint8Array([65]) });
        const v = form.state.values; v.kg = '-3'; assert.equal(await form.go(), false); assert.equal(form.state.error, t('logbook.waste.err.kg')); Object.assign(v, { kg: '95', treatment: 'R 5', outcome: 'landfill' }); assert.equal(await form.go(), false); assert.ok(form.state.error.includes('R 5')); Object.assign(v, { treatment: 'D 1', outcome: '', receiver: 'Deponin AB' });
        refuse = 'Nej'; assert.equal(await form.go(), false); assert.equal((await files.list(h.id)).length, 0, 'no file left'); refuse = ''; const before = given.length; form.el.querySelector('[data-op-go] button').click(); await fixture.waitFor(() => given.length > before && !view.form(), 60000, 'Lägg till lasset: ' + form.state.error); const kept = await files.list(h.id); const last = given[given.length - 1]; assert.equal(kept.length, 1);
        assert.deepEqual([last[0].args.parent, last.find((s) => s.tool === 'set_document').args.identification, last.filter((s) => s.tool === 'set_classification').map((s) => s.args.code)], [g(1), 'sha256:' + kept[0].sum, ['17 06 05', 'D 1', 'landfill']]);
        q('[data-log-waste-goal] button').click(); assert.equal(await view.form().go(), true); assert.equal(given[given.length - 1][0].args.metrics[0].value, 0.7); assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length, 0, 'every button has its tip');
      } finally { view.destroy(); view.el.remove(); }
    } finally { await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('waste log: the core makes the plan, the loads and the goal without errors, they are read back, and the control plan\'s IFC does not tell the mass twice', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const plan = D.require('data/control-plan'); const log = D.require('data/waste-log'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const cp = D.require('io/exporters/control-plan-ifc'); const h = await house();
    try {
      await D.require('data/python-bridge').bridge.start(); const p = await plan.add(h.id, { title: 'Trä', wasteRef: { fraction: 'tra', massKg: 1000, treatment: 'R 3', outcome: 'recycling', receiver: 'Sågen AB' } }); await plan.addVerification(h.id, p.guid, { result: 'pass', value: '980', unit: 'kg', date: '2026-05-12' });
      const read = await events.load(h.bytes); const got = log.fromControl(read, [], log.lacking(read, [], await plan.list(h.id)), { idsOf: () => [h.walls[0]] }); const cs = through(w.create(h.id), got.steps); through(cs, [log.goalStep(read, cs.ops, 0.7)]);
      const res = await D.require('data/ifc-ops').previewChangeset(h.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []);
      const back = await events.load(res.bytes); assert.deepEqual([back.goal && back.goal.share, back.plans.WASTE.name, back.diary], [0.7, t('logbook.waste.schedule'), null]);
      const rows = log.rowsOf(back); assert.deepEqual(rows.map((r) => [r.key, r.code, r.planned, r.weighed, r.elements, r.loads[0].outcome, r.loads[0].receiver, r.loads[0].day]), [[p.guid, '17 02 01', 1000, 980, [h.walls[0]], 'recycling', 'Sågen AB', '2026-05-12']]); assert.equal(log.account(rows).share, 1);
      assert.deepEqual(log.lacking(back, [], await plan.list(h.id)), { points: [], loads: [] }, 'not a second time');
      const text = async (bytes) => new TextDecoder('latin1').decode(new Uint8Array(await (await cp.toIfc(h.id, { bytes })).arrayBuffer())); const count = (x) => (x.match(/IFCCONSTRUCTIONMATERIALRESOURCE\(/g) || []).length;
      assert.deepEqual([count(await text(h.bytes)), count(await text(res.bytes))], [1, 2], 'the plan and the load, and nothing from the control plan');
      const facts = cp.fromFacts(await D.require('data/ifc-step').controlPlan(new TextEncoder().encode(await text(res.bytes)))); assert.equal(facts.points[0].wasteRef.massKg, null); await plan.merge(h.id, facts); assert.deepEqual((await plan.list(h.id))[0].wasteRef, { fraction: 'tra', code: '17 02 01', massKg: 1000, treatment: 'R 3', outcome: 'recycling', receiver: 'Sågen AB' }, 'the plan here keeps what IFC has elsewhere');
      const other = await house(); try { await cp.fromIfc(other.id, new TextEncoder().encode(await text(res.bytes))); assert.equal((await plan.list(other.id))[0].wasteRef.massKg, 1000, 'the mass of the model\'s own waste plan (P-2135)'); } finally { await datasets.remove(other.id).catch(() => null); }
    } finally { await datasets.remove(h.id).catch(() => null); }
    return 'ok';
  }, 240000);
})();
