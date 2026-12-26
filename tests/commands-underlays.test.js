// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for a drawing under a model (P-2818, P-2819, B-412): add_underlay lays a page by its own scale, by two points,
 * by the model's grid or only as a start, and says which and how sure it is; read_drawing_parts answers the finds with their
 * uncertainty and the steps for change_model, and changes nothing. The drawing is made up (tests/fixtures/plan-pdf). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true };
  const pages = async (name, o) => { const d = await D.require('io/import').runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf(o)], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name); made.push(d.id); return d; };
  const model = async (name, o) => { const d = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText(o)], name + '.ifc'), { format: 'ifc' }, null, name); made.push(d.id); return d; };
  /** A model with a storey and nothing on it. */
  const G = (n) => `'${String(n).padStart(22, '0')}'`;
  const EMPTY = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('tomt.ifc','2026-12-25T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT(${G(1)},$,'Prov',$,$,$,$,(#4),#2);\n#2=IFCUNITASSIGNMENT((#3));\n#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);\n#5=IFCAXIS2PLACEMENT3D(#6,$,$);\n#6=IFCCARTESIANPOINT((0.,0.,0.));\n#10=IFCLOCALPLACEMENT($,#5);\n#11=IFCBUILDING(${G(2)},$,'Hus',$,$,#10,$,$,.ELEMENT.,$,$,$);\n#12=IFCBUILDINGSTOREY(${G(3)},$,'Plan 1',$,$,#10,$,$,.ELEMENT.,0.);\n#13=IFCRELAGGREGATES(${G(4)},$,$,$,#1,(#11));\n#14=IFCRELAGGREGATES(${G(5)},$,$,$,#11,(#12));\nENDSEC;\nEND-ISO-10303-21;\n`;
  const empty = async (name) => { const d = await D.require('io/import').run(new File([EMPTY], name + '.ifc'), { format: 'ifc' }, null, name); made.push(d.id); return d; };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const near = (a, b, tol = 0.01) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
  const versionOf = async (id) => { await datasets.flushSaves(); return datasets.version(id); };

  test('commands-underlays: a page lies in the scale it states, and what decided its place is said, with what is not sure', async (assert) => {
    const m = await empty('Underlagshuset'); const doc = await pages('Planritning'); const was = await versionOf(m.id);
    const no = await commands.run('add_underlay', { dataset: m.id, drawing: doc.id }); assert.ok(!no.ok && no.refused, 'never without the person');
    const got = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.name, storey: 'plan 1' });
    assert.deepEqual([got.underlay, got.kind, got.page, got.storey, got.scale, got.scale_stated, got.scale_from, got.scale_sure, got.placed_by, got.place_sure, got.replaced], [1, 'pdf', 1, 'Plan 1', 100, 100, 'drawing', true, 'corner', false, false]);
    assert.deepEqual([got.paper.name, Math.round(got.paper.width), Math.round(got.paper.height)], ['A3', 420, 297]); assert.ok(near(got.extent, [0, 0, 42, 29.7], 0.02), JSON.stringify(got.extent));
    assert.deepEqual(got.uncertain, [t('commands.underlay.place.corner')]);
    // Two points of the paper on two of the model: the house's corners.
    const by = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, drawing_points: [[100, 90], [200, 90]], model_points: [[0, 0], [10, 0]] });
    assert.deepEqual([by.underlay, by.replaced, by.scale_from, by.placed_by, by.place_sure, by.uncertain], [1, true, 'points', 'points', true, []]); assert.ok(near([by.scale].concat(by.origin), [100, -10, -9], 0.02), JSON.stringify(by));
    const off = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, drawing_points: [[100, 90], [200, 90]], model_points: [[0, 0], [5, 0]] });
    assert.deepEqual(off.uncertain, [t('commands.underlay.scale.other', { used: '1:50', said: '1:100' })], 'another scale than the drawing says');
    assert.equal((await run(assert, 'list_underlays', { dataset: m.id })).underlays.length, 1);
    assert.equal(await versionOf(m.id), was, 'the model itself is not changed');
    for (const [args, key, p] of /** @type {any[]} */ ([[{ storey: 'Plan 9' }, 'err.storey', { name: 'Plan 9', list: 'Plan 1' }], [{ page: 2 }, 'err.page', { n: 2, of: 1 }], [{ model_points: [[0, 0], [1, 0]] }, 'err.pair'], [{ drawing_points: [[0, 0], [1, 0]], model_points: [[0, 0], [1, 0]], scale: 50 }, 'err.both']])) {
      const bad = await commands.run('add_underlay', Object.assign({ dataset: m.id, drawing: doc.id }, args), yes); assert.ok(!bad.ok && bad.error === t('commands.underlay.' + key, p), JSON.stringify(bad));
    }
    const silent = await pages('Utan skala', { scale: '' }); const assumed = await run(assert, 'add_underlay', { dataset: m.id, drawing: silent.id });
    assert.deepEqual([assumed.underlay, assumed.scale, assumed.scale_stated, assumed.scale_from, assumed.scale_sure], [2, 100, null, 'assumed', false]); assert.equal(assumed.uncertain[0], t('commands.underlay.scale.unsaid', { n: '1:100' }));
    const which = await commands.run('read_drawing_parts', { dataset: m.id }); assert.equal(which.error, t('commands.underlay.err.which', { of: 2 }));
    assert.deepEqual(await run(assert, 'delete_underlay', { dataset: m.id, underlay: 2 }), { deleted: 2, left: 1 });
    return 'ok';
  }, 120000);

  test('commands-underlays: the parts are read with how sure they are, and their steps make a model nothing is wrong with', async (assert) => {
    const m = await empty('Avläsningshuset'); const doc = await pages('Planritning 2'); const was = await versionOf(m.id);
    await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [-10, -9] });
    const got = await run(assert, 'read_drawing_parts', { dataset: m.id, wall_height: 2.7 }); const of = (kind) => got.finds.filter((x) => x.kind === kind); const told = JSON.stringify([got.layers, got.parts, got.notes, got.not_read]) + JSON.stringify(got.counts) + JSON.stringify(got.finds.map((x) => [x.kind, x.what, x.reasons, x.points]));
    assert.deepEqual([got.read_from, got.scale, got.scale_stated, got.measures.wall_height, got.storey], ['pdf', 100, 100, 2.7, 'Plan 1']);
    assert.deepEqual(['wall', 'door', 'window', 'column', 'space', 'axis'].map((kind) => of(kind).length), [5, 2, 2, 1, 2, 5], told);
    assert.ok(of('space').every((x) => x.sure) && /Kontor/.test(JSON.stringify(got.steps)) && /"101"/.test(JSON.stringify(got.steps)), 'the rooms by the texts the walls stand round: ' + told); assert.ok(of('axis').every((x) => x.sure), 'the axes by the page\'s texts: ' + told);
    const inner = of('wall').find((x) => Math.abs(x.points[0][0] - 6.05) < 0.02 && Math.abs(x.points[1][0] - 6.05) < 0.02); assert.ok(inner, told);
    assert.ok(got.finds.every((x) => x.sure === !x.reasons.length), 'an uncertain find says why: ' + told); const unsure = got.finds.filter((x) => !x.sure); assert.equal(got.uncertain, unsure.length); assert.deepEqual(got.finds.slice(0, unsure.length), unsure, 'and comes first');
    assert.ok(got.notes.includes(t('commands.underlay.unverified'))); assert.ok(!got.steps.some((x) => x.tool === 'set_approval'), 'approving is the person\'s');
    const tried = await run(assert, 'check_model_changes', { dataset: m.id, steps: got.steps }); assert.equal(tried.wrong, 0, JSON.stringify(tried.steps));
    // Left out by its number, by its uncertainty and by its layer.
    const door = of('door')[0]; const less = await run(assert, 'read_drawing_parts', { dataset: m.id, underlay: 1, leave_out: [door.id] }); assert.equal(less.finds.find((x) => x.id === door.id).in_steps, false); assert.equal(less.counts.find((x) => x.kind === 'door').in_steps, 1);
    const sure = await run(assert, 'read_drawing_parts', { dataset: m.id, uncertain: false }); assert.ok(sure.finds.every((x) => x.sure || !x.in_steps)); assert.equal(sure.uncertain, got.uncertain, 'what is not taken is still told');
    const bare = await run(assert, 'read_drawing_parts', { dataset: m.id, roles: { 'A-COLUMN': null } }); assert.equal(bare.counts.find((x) => x.kind === 'column'), undefined); assert.equal(bare.layers.find((x) => x.name === 'A-COLUMN').role, null);
    for (const [args, text] of [[{ roles: { Tak: 'wall' } }, 'Tak'], [{ roles: { 'A-WALL': 'tak' } }, 'tak'], [{ leave_out: ['x9'] }, 'x9']]) { const bad = await commands.run('read_drawing_parts', Object.assign({ dataset: m.id }, args)); assert.ok(!bad.ok && bad.error.includes(String(text)), JSON.stringify(bad)); }
    // The page's stair has 11 of the storey's risers and no arrow: told of, and built as a person says it is.
    const stair = of('stair')[0]; assert.ok(stair && !stair.sure && !stair.in_steps && stair.what.includes('11'), JSON.stringify(stair)); assert.equal(stair.reasons.length, 2);
    const asked = await run(assert, 'read_drawing_parts', { dataset: m.id, wall_height: 2.7, stair_rise: 2.7, stairs: { [stair.id]: { risers: 15, reverse: true } } }); const st = asked.finds.find((x) => x.kind === 'stair'); assert.ok(st.in_steps && st.sure, JSON.stringify(st));
    const made = asked.steps.filter((x) => x.arguments.ifc_class === 'IfcStair'); assert.equal(made.length, 1); assert.deepEqual([made[0].arguments.stair.risers, made[0].arguments.stair.rise, asked.measures.stair_rise], [15, 2.7, 2.7]); assert.deepEqual(st.points[0], stair.points[1], 'turned round');
    assert.equal((await run(assert, 'check_model_changes', { dataset: m.id, steps: asked.steps })).wrong, 0);
    for (const stairs of [{ t9: { risers: 12 } }, { [stair.id]: { risers: 1 } }]) assert.ok(!(await commands.run('read_drawing_parts', { dataset: m.id, stairs })).ok);
    assert.equal(await versionOf(m.id), was, 'reading changes nothing');
    return told.slice(0, 400);
  }, 120000);

  test('commands-underlays: columns outside the outer walls say so with the words that stand there, and a deck and a canopy are proposed only where those words tell of them (P-2972)', async (assert) => {
    const read = async (porch) => { const m = await empty('Altanhus ' + made.length); const doc = await pages('Altanplan ' + made.length, { porch }); await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [-10, -9] }); const got = await run(assert, 'read_drawing_parts', { dataset: m.id }); const of = (kind) => got.finds.filter((x) => x.kind === kind); return { m, got, of, told: JSON.stringify([got.finds.filter((x) => /column|deck|canopy/.test(x.kind)), got.notes]) }; };
    const words = 'ALTAN UNDER TAK, TRALL 28x120'; const full = await read(words); const { of, told } = full;
    assert.deepEqual(of('column').map((x) => [x.sure, x.about.length]).sort(), [[true, 0], [true, 1], [true, 1], [true, 1]], told); assert.ok(of('column').filter((x) => x.about.length).every((x) => x.about[0].includes(words)), told);
    const box = (x) => [0, 1].flatMap((k) => [Math.min(...x.points.map((p) => p[k])), Math.max(...x.points.map((p) => p[k]))]); const is = (x) => box(x).every((v, k) => Math.abs(v - [5.23, 8.77, -2.07, 0][k]) < 0.02);
    assert.ok(of('deck').length === 1 && of('canopy').length === 1 && is(of('deck')[0]) && is(of('canopy')[0]), told); assert.ok([...of('deck'), ...of('canopy')].every((x) => !x.sure && x.reasons.length && x.in_steps), told); assert.equal(of('deck')[0].reasons.length, 1, 'the thickness is what the words say');
    const step = (tool) => full.got.steps.map((x) => x.arguments).concat(full.got.steps.flatMap((x) => (Array.isArray(x.arguments.elements) ? x.arguments.elements : []))).find((x, k) => (full.got.steps[k] ? full.got.steps[k].tool === tool : x.tool === tool)); assert.equal(step('create_slab').thickness, 0.028); const roof = step('create_roof'); assert.deepEqual([roof.shape, roof.base, roof.overhang], ['flat', full.got.measures.wall_height, 0]);
    assert.equal((await run(assert, 'check_model_changes', { dataset: full.m.id, steps: full.got.steps })).wrong, 0); const sure = await run(assert, 'read_drawing_parts', { dataset: full.m.id, uncertain: false }); assert.ok(sure.steps.every((x) => !/create_slab|create_roof/.test(x.tool)), 'neither among the sure ones');
    const deck = await read('TRALL'); assert.deepEqual([deck.of('deck').length, deck.of('canopy').length, deck.of('deck')[0].reasons.length], [1, 0, 2], deck.told);
    for (const porch of ['', 'PLANTERING']) { const bare = await read(porch); assert.deepEqual([bare.of('deck').length, bare.of('canopy').length, bare.of('column').filter((x) => x.about.length).length], [0, 0, 3], bare.told); assert.ok(!/PLANTERING/.test(bare.told)); }
    return told.slice(0, 400);
  }, 120000);
  test('commands-underlays: a terrace\'s deck and canopy are built, and are in the model when the drawing is read again (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const m = await run(assert, 'create_dataset', { kind: 'model', name: 'Altanhuset byggt', values: { storey: 'Plan 1', elevation: 0 } }); made.push(m.id); const doc = await pages('Altanplan byggd', { porch: 'ALTAN UNDER TAK, TRALL 28x120' });
    await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [-10, -9] }); await run(assert, 'change_model', { dataset: m.id, steps: (await run(assert, 'read_drawing_parts', { dataset: m.id })).steps, note: 'the house' });
    const text = new TextDecoder().decode((await D.require('data/model').original(m.id)).bytes); assert.deepEqual(['IfcColumn', 'IfcRoof'].map((c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length), [4, 1]); assert.ok(/IFCSLAB\([^;]*'(Trall|Deck|Holzdeck)'/i.test(text), 'the deck by its name');
    const again = await run(assert, 'read_drawing_parts', { dataset: m.id }); assert.deepEqual(['deck', 'canopy', 'column'].map((kind) => { const x = again.counts.find((y) => y.kind === kind); return [kind, x.found, x.in_model]; }), [['deck', 1, 1], ['canopy', 1, 1], ['column', 4, 4]], JSON.stringify(again.finds.filter((x) => /deck|canopy/.test(x.kind)))); return 'ok';
  }, 600000);
  test('commands-underlays: a wall goes on past a door close to the corner, and a room is named by its own text', async (assert) => {
    for (const corners of ['layer', 'number']) {
      const m = await empty('Hörnhuset ' + corners); const doc = await pages('Hörnplan ' + corners, { corners }); await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [-10, -9] });
      const got = await run(assert, 'read_drawing_parts', { dataset: m.id, wall_height: 2.7 }); const of = (kind) => got.finds.filter((x) => x.kind === kind); const told = JSON.stringify([got.layers, got.not_read]) + JSON.stringify(got.finds.map((x) => [x.kind, x.what, x.reasons, x.points]));
      assert.deepEqual(['wall', 'door', 'window', 'space'].map((kind) => of(kind).length), [7, 5, 1, 3], told);
      const wall = (x0, y0, x1, y1) => of('wall').some((w) => [w.points, w.points.slice().reverse()].some((p) => near(p.flat(), [x0, y0, x1, y1], 0.02)));
      assert.ok(wall(6.1, 0.15, 6.1, 4.06), 'past the door 150 mm from the inner wall: ' + told); assert.ok(wall(0.15, 4.06, 9.85, 4.06), 'past the doors 50 and 100 mm from the outer walls: ' + told);
      assert.ok(wall(0.15, 0.15, 9.85, 0.15) && wall(0.15, 0.15, 0.15, 6.85), 'the corners past the window and the door: ' + told); assert.ok(wall(3.06, 0.15, 3.06, 2.7), 'a bit that reaches no wall is none of it: ' + told);
      assert.ok(of('space').every((x) => x.sure), told); assert.deepEqual(of('space').map((x) => x.what.split(', ')[0]).sort(), ['201 HALL', '202 VARDAGSRUM / KÖK', '203 KONTOR']);
      assert.equal((await run(assert, 'check_model_changes', { dataset: m.id, steps: got.steps })).wrong, 0);
    }
    return 'ok';
  }, 120000);

  test('commands-underlays: an opening without a door drawn, close to the wall beyond, is an opening in a wall that goes on (P-2994)', async (assert) => {
    const m = await empty('Hörnhuset utan dörrblad'); const doc = await pages('Hörnplan utan dörrblad', { corners: 'layer', bare: true }); await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [-10, -9] });
    const got = await run(assert, 'read_drawing_parts', { dataset: m.id }); const of = (kind) => got.finds.filter((x) => x.kind === kind); const told = JSON.stringify(got.finds.map((x) => [x.kind, x.what, x.reasons, x.points]));
    assert.deepEqual(['wall', 'door', 'window', 'opening', 'space'].map((kind) => of(kind).length), [7, 4, 1, 1, 3], told); const [hole] = of('opening'); const xs = hole.points.map((p) => p[0]).sort((a, b) => a - b); assert.ok(near(xs, [8.7, 9.6], 0.02) && !hole.sure && hole.reasons.includes(t('model.plan.parts.why.gap')), told);
    assert.ok(of('wall').some((w) => [w.points, w.points.slice().reverse()].some((p) => near(p.flat(), [0.15, 4.06, 9.85, 4.06], 0.02))), 'the wall reaches the outer one: ' + told); assert.equal((await run(assert, 'check_model_changes', { dataset: m.id, steps: got.steps })).wrong, 0); return 'ok';
  }, 120000);

  test('commands-underlays: a page goes by the model\'s own grid, and an open plan shows what a command laid', async (assert) => {
    const m = await model('Hus med bredd'); const doc = await pages('Planritning 3');
    const mid = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id }); assert.deepEqual([mid.placed_by, mid.place_sure], ['middle', false]); assert.ok(mid.uncertain.includes(t('commands.underlay.place.middle')));
    // The model's grid is read from a plan with lines of the same names.
    const step = D.require('data/ifc-step'); const own = step.plan;
    step.plan = async (...a) => { const got = await own(...a); got.storeys[0].grids = [['1', 1.15], ['2', 7.05], ['3', 10.85]].map(([tag, x]) => ({ tag, pts: [[x, -5], [x, 20]] })).concat([['A', 2.15], ['B', 8.85]].map(([tag, y]) => ({ tag, pts: [[-5, y], [20, y]] }))); return got; };
    try { const by = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, storey: 'Plan 1' }); assert.deepEqual([by.placed_by, by.place_sure, by.replaced], ['grid', true, true]); assert.ok(near(by.origin, [-9, -7], 0.03), JSON.stringify(by.origin)); } finally { step.plan = own; }
    const underlays = D.require('data/underlays'); let taken = null; const items = await underlays.read(m.id); const letGo = underlays.hold(m.id, { ready: Promise.resolve(), flush: async () => {}, items: () => items, take: (x) => { taken = x; } });
    try { await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, origin: [1, 2], opacity: 0.3 }); assert.deepEqual([taken.length, taken[0].origin, taken[0].opacity], [1, [1, 2], 0.3]); } finally { letGo(); }
    return 'ok';
  }, 120000);

  test('commands-underlays P-2999, P-3002: two points and how far apart they are give the scale, in the building or on the paper', async (assert) => {
    const m = await empty('Måtthuset'); const doc = await pages('Måttplan'); const lay = (args) => run(assert, 'add_underlay', Object.assign({ dataset: m.id, drawing: doc.id, drawing_points: [[100, 50], [200, 50]] }, args));
    const own = await lay({ length: 10 }); assert.deepEqual([own.scale, own.scale_from, own.scale_sure], [100, 'length', true]);
    const paper = await lay({ paper_length: 5, scale: 100, origin: [1, 2] }); assert.deepEqual([paper.scale, paper.scale_from, paper.origin, paper.placed_by], [50, 'length', [1, 2], 'given']); assert.ok(paper.uncertain.includes(t('commands.underlay.paper')));
    for (const args of [{}, { length: 10, model_points: [[0, 0], [1, 0]] }, { length: 10, paper_length: 5 }, { length: 10, scale: 50 }, { length: 10, drawing_points: [[1, 1], [1, 1]] }]) assert.ok(!(await commands.run('add_underlay', Object.assign({ dataset: m.id, drawing: doc.id, drawing_points: [[100, 50], [200, 50]] }, args))).ok, JSON.stringify(args));
    return 'ok';
  }, 60000);

  test('commands-underlays: cleanup', async () => { D.require('data/underlays').forget(); for (const id of made) await datasets.remove(id).catch(() => {}); });
})();
