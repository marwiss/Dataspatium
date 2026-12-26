// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a house of five storeys read out of its drawings (P-2997): a made-up set of ten pages without layers
 * (tests/fixtures/high-house-set) with an atrium and a shaft through the floors, rooms at a height of their own, a ramp, railings and a
 * house on a flat roof. What is read is measured against what the drawings were made from: counts, areas and levels. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true };
  const set = () => D.require('tests/fixtures/high-house-set');
  const pdf = async (name) => { const d = await D.require('io/import').runFiles([new File([set().pdf()], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name); made.push(d.id); return d; };
  const page = (doc, n, scale) => D.require('data/underlay-drawing').read({ dataset: doc.id, kind: 'pdf', file: doc.name + '.pdf', page: n, storey: '', origin: [0, 0], scale, rotation: 0, units: 'pt', opacity: 1, visible: true });
  const FRAME = { origin: [0, 0], angle: 0 }; const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol; const sum = (list) => list.reduce((n, v) => n + v, 0);
  const box = (ring) => [0, 1].map((i) => Math.min(...ring.map((p) => p[i]))).concat([0, 1].map((i) => Math.max(...ring.map((p) => p[i])))); const like = (a, b, tol = 0.02) => a.length === b.length && a.every((v, i) => near(v, b[i], tol));
  /** The set's pages read: the plans' finds in the house's own coordinates, and the sections and elevations. */
  let read = /** @type {Promise<{seen: any[], plans: any[]}>|null} */ (null);
  const pages = () => (read = read || (async () => {
    await D.ensure(['bearbeta', 'ai']); const heights = D.require('data/drawing-heights'); const parts = D.require('data/drawing-parts'); const drawingSet = D.require('data/drawing-set'); const doc = await pdf('Femvåningshuset'); const { HOUSE, PAGES } = set();
    const { seen } = await drawingSet.gather(await datasets.get(doc.id), {}); const plans = [];
    for (let n = 1; n <= 6; n++) {
      const sheet = PAGES[n - 1]; const factor = 0.0254 / 72 * sheet.scale; const got = await page(doc, n, sheet.scale); const session = await parts.open(got.source, factor); const place = { origin: sheet.at.map((v) => -v * sheet.scale / 1000), factor, angle: 0, swapped: false };
      const plan = { name: n < 6 ? 'Plan ' + n : 'Takplan', elevation: n < 6 ? HOUSE.levels[n - 1] : HOUSE.roof, frame: FRAME, own: FRAME }; const names = (list) => Object.fromEntries(list.map((x) => [x.name, x.guess || '']));
      const finds = await session.recognise({ place, layers: names(session.summary.layers), blocks: names(session.summary.blocks), area: null, picked: null, tolerances: {}, rise: n < 5 ? HOUSE.levels[n] - HOUSE.levels[n - 1] : 3.4, existing: {} }); session.close();
      const lifted = drawingSet.lift(finds, seen, plan.name, []); const notes = drawingSet.tell(finds, got.source, { place, plan, seen, axes: [] }); plans.push({ plan, finds, notes, lifted });
    }
    void heights; return { seen, plans };
  })());

  test('high house: the plans without layers give every wall, door, window, room, stair and grid line', async (assert) => {
    const { plans } = await pages(); const { HOUSE } = set(); const told = JSON.stringify(plans.map((x) => [x.plan.name, x.finds.walls.length, x.finds.openings.map((y) => y.kind), x.finds.spaces.map((y) => y.name)]));
    assert.deepEqual(plans.map((x) => [x.finds.walls.length, x.finds.spaces.length, x.finds.grid ? x.finds.grid.axes.length : 0]), [[9, 4, 8], [9, 4, 8], [9, 4, 8], [9, 4, 8], [9, 4, 8], [9, 3, 8]], told);
    for (const x of plans.slice(0, 5)) { const w = x.finds.openings.filter((y) => y.kind === 'window'); assert.equal(w.length, HOUSE.south.length, told); for (const y of w) assert.ok(near(y.sill, HOUSE.sill) && near(y.height, HOUSE.head - HOUSE.sill), JSON.stringify([x.plan.name, y.sill, y.height, y.level])); }
    assert.deepEqual(plans.map((x) => x.finds.stairs.map((y) => y.n).sort((a, b) => a - b)), [[20], [20], [3, 20], [20], [20], []]); return told.slice(0, 300);
  }, 180000);

  test('high house: the openings in the floors by their words and crosses, checked against the sections', async (assert) => {
    const { plans } = await pages(); const { HOUSE } = set(); const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
    plans.forEach(({ plan, finds, notes }, i) => {
      const holes = finds.holes.filter((x) => !x.signs.includes('ramp')); const want = (i >= 2 ? [HOUSE.atrium] : []).concat(i >= 1 && i < 5 ? [HOUSE.shaft] : []); const told = plan.name + ': ' + JSON.stringify([holes.map((x) => [box(x.ring), x.signs, x.why]), notes]);
      assert.equal(holes.length, want.length, told); want.forEach((r, k) => { assert.ok(like(box(holes[k].ring), r) && near(holes[k].area, area(r), 0.05) && holes[k].sure, told); assert.equal(holes[k].signs.includes('section'), r === HOUSE.atrium, told); }); assert.deepEqual(notes, [], told);
    });
    // The fourth storey's atrium has a cross and no words: the section is what makes it sure. Without one it is uncertain and says why.
    const storey = D.require('data/drawing-storey'); const lone = { ring: [[0, 0], [2, 0], [2, 2], [0, 2]], signs: ['cross'], why: ['crossonly'], sure: false }; const drawn = { read: { kind: 'section', grid: [{ tag: '1', x: 0 }, { tag: '2', x: 5 }], floors: [{ storey: 'Plan 2', gaps: [[3, 4]] }] }, from: { page: 7 } };
    const axes = [{ tag: '1', u: [0, 1], c: [0, 0] }, { tag: '2', u: [0, 1], c: [5, 0] }]; const lost = storey.confirm([lone], [drawn], 'Plan 2', axes); assert.deepEqual([lost.length, lone.sure, lone.why], [1, false, ['crossonly', 'unsectioned']], JSON.stringify([lost, lone]));
    drawn.read.floors[0].gaps = [[0, 2]]; assert.deepEqual([storey.confirm([lone], [drawn], 'Plan 2', axes).length, lone.signs, lone.why.includes('crossonly')], [0, ['cross', 'section'], false]); return 'ok';
  }, 180000);

  test('high house: rooms at a height of their own take their walls, doors, stair and ramp with them, and the floor is cut along the walls', async (assert) => {
    const { plans } = await pages(); const { HOUSE } = set(); const [one, , three] = plans.map((x) => x.finds); const storey = D.require('data/drawing-storey'); const area = D.require('data/house-steps').areaOf;
    const low = one.spaces.filter((x) => x.level); const high = three.spaces.filter((x) => x.level); assert.deepEqual([low.map((x) => [x.name, x.level, x.sure]), high.map((x) => [x.name, x.level, x.why])], [[['CYKELRUM', HOUSE.low.dz, true]], [['HÖRSAL', HOUSE.high.dz, ['levelunseen']]]], 'the section shows the low floor and not the high one');
    assert.deepEqual(one.ramps.map((x) => [x.length, x.width, x.rise, x.z, x.why]), [[5.4, 1.2, 0.45, -0.45, []]]); assert.ok(one.holes.some((x) => x.signs.includes('ramp') && near(x.area, 5.4 * 1.2)), 'the ramp goes down through the floor'); assert.deepEqual(three.stairs.filter((x) => x.n === 3).map((x) => [x.rise, x.z || 0]), [[0.45, 0]]);
    assert.ok(one.walls.filter((x) => x.base).length >= 3 && one.walls.every((x) => !x.base || x.base === HOUSE.low.dz) && three.walls.every((x) => !x.base), JSON.stringify(one.walls.map((x) => x.base))); assert.ok(one.openings.some((x) => x.kind === 'window' && x.level === HOUSE.low.dz));
    const ring = [[0, 0], [24, 0], [24, 15], [0, 15]]; const bits = [one, three].map((x) => storey.floors(ring, x.spaces.filter((y) => y.level), x.walls)); const told = JSON.stringify(bits);
    for (const [i, room] of [[0, HOUSE.low], [1, HOUSE.high]]) { const list = bits[i] || []; assert.deepEqual(list.map((x) => x.level).sort(), [0, room.dz].sort(), told); assert.ok(near(sum(list.map((x) => area(x.ring))), 360, 0.1) && like(box(list.find((x) => x.level).ring), room.area, 0.11), told); }
    assert.equal(storey.floors(ring, one.spaces.filter((y) => y.level), []), null, 'without walls between nothing is cut'); return told.slice(0, 300);
  }, 180000);

  test('high house: the roof is a storey with a terrace, a parapet, railings and a house of its own', async (assert) => {
    const { seen, plans } = await pages(); const { HOUSE } = set(); const roof = plans[5].finds; assert.deepEqual(roof.spaces.map((x) => [x.name, !!x.outdoor]).sort(), [['GEMENSAMHETSLOKAL', false], ['TAKTERRASS', true], ['WC', false]]);
    const [edge, inner] = [true, false].map((v) => roof.walls.filter((x) => !!x.parapet === v)); assert.deepEqual([edge.length, inner.length, edge.every((x) => near(x.height, HOUSE.parapet - HOUSE.roof))], [4, 5, true], JSON.stringify(edge.map((x) => x.height)));
    for (const x of plans.slice(2)) assert.deepEqual(x.finds.rails.map((y) => [y.height, near(y.length, 22.8, 0.05), y.sure]), [[1.1, true, true]], x.plan.name);
    // An empty model gets its six storeys; one with the parapet at an unknown height says so.
    const drawingSet = D.require('data/drawing-set'); const got = drawingSet.against(seen, { storeys: [], hasRoof: false }); assert.deepEqual(got.steps.map((x) => [x.tool, x.args.storeys.map((y) => [y.name, y.elevation])]), [['create_storeys_and_grid', HOUSE.levels.map((z, i) => ['Plan ' + (i + 1), z]).concat([['Takplan', HOUSE.roof]])]]);
    assert.deepEqual([got.roof.shape, got.roof.level, got.roof.parapet, got.floors.map((x) => x.thickness)], ['flat', HOUSE.roof, 1.1, [0.35, 0.35, 0.35, 0.35, 0.35, 0.35]]);
    const storey = D.require('data/drawing-storey'); const w = (start, end) => ({ kind: 'wall', start, end, t: 0.2, why: [] }); const square = (x0, x1) => [[x0, 0], [x1, 0], [x1, 6], [x0, 6]];
    const loose = { walls: [w([0, 0], [10, 0]), w([0, 6], [4, 6])], openings: [], columns: [], stairs: [], holes: [], spaces: [{ id: 'r1', name: 'Terrass', ring: square(0.1, 5), area: 29, why: [] }, { id: 'r2', name: 'Förråd', ring: square(5, 9.9), area: 29, why: [] }] };
    storey.apply(loose, { marks: [], voids: [], above: [], ramps: [], rails: [], crown: null, loose: [], zero: 0, zeroSure: true }, { roof: true }); assert.deepEqual(loose.walls.map((x) => [!!x.parapet, x.why]), [[false, ['partparapet']], [true, ['parapet']]], JSON.stringify(loose.walls)); return 'ok';
  }, 180000);

  test('high house: a stair between two floors of a storey keeps its height when a person says which way it goes', (assert) => {
    const { carry } = D.require('data/drawing-storey'); const line = [[0, 0], [1, 0]]; const back = line.slice().reverse(); const wrong = { line, n: 3, why: ['stairway'], turned: { rise: 0.45, z: 0 } };
    const right = carry(wrong, { line: back, n: 3, why: ['stairway'], unmade: false }); assert.deepEqual([right.rise, right.z, right.why, right.sure], [0.45, 0, [], true]); const again = carry(right, { line, n: 3, why: [] }); assert.deepEqual([again.rise, again.turned], [undefined, { rise: 0.45, z: 0 }]); return 'ok';
  });

  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); if (/^read_/.test(name)) assert.ok(JSON.stringify(got.result).length < 150000, name + ' answers ' + JSON.stringify(got.result).length + ' characters'); return got.result; };
  const count = (text, c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length;

  test('high house: the whole house by the commands, measured against what the drawings were made from (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { HOUSE } = set(); const doc = await pdf('Höghusritning'); const m = await run(assert, 'create_dataset', { kind: 'model', name: 'Fem våningar', values: { storey: 'Plan 1', elevation: 0 } }); made.push(m.id);
    const change = async (steps, what) => { const tried = await run(assert, 'check_model_changes', { dataset: m.id, steps }); assert.equal(tried.wrong, 0, what + ': ' + JSON.stringify(tried.steps)); const got = await run(assert, 'change_model', { dataset: m.id, steps, note: what }); assert.ok(got.done, what + ' was not made: ' + JSON.stringify([got.wrong, got.preview && got.preview.findings])); return got; };
    await change((await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id })).steps, 'the storeys'); const said = [];
    for (let n = 1; n <= 6; n++) {
      const storey = n < 6 ? 'Plan ' + n : 'Takplan'; const laid = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page: n, storey, ...(n === 1 ? { drawing_points: [[90, 90], [330, 90]], model_points: [[0, 0], [24, 0]] } : {}) }); assert.deepEqual([laid.placed_by, laid.place_sure], [n === 1 ? 'points' : 'grid', true], JSON.stringify(laid));
      const parts = await run(assert, 'read_drawing_parts', { dataset: m.id, underlay: n, heights_from: doc.id }); said.push([storey, JSON.stringify(parts).length, parts.uncertain, parts.finds.filter((x) => !x.sure).map((x) => [x.what, x.reasons.length])]); await change(parts.steps, storey);
    }
    const last = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); const told = JSON.stringify([last.floors, last.roof, last.notes]); const slabs = last.steps.filter((x) => x.tool === 'create_slab').map((x) => x.arguments); const area = D.require('data/house-steps').areaOf;
    assert.deepEqual(slabs.map((x) => [x.storey, x.top || 0]).sort(), [['Plan 1', -0.45], ['Plan 1', 0], ['Plan 2', 0], ['Plan 3', 0], ['Plan 3', 0.45], ['Plan 4', 0], ['Plan 5', 0], ['Takplan', 0]].sort(), told); assert.ok(near(sum(slabs.map((x) => area(x.outline))), 6 * 360, 0.5) && slabs.every((x) => x.thickness === HOUSE.slab), told);
    const holes = last.steps.filter((x) => x.tool === 'create_slab_opening').map((x) => area(x.arguments.outline)); assert.ok(holes.length === 14 && near(sum(holes), 4 * 30 + 4 * 1.2 + 5.4 * 1.2 + 5 * 9.3, 0.2), JSON.stringify(holes)); const over = last.steps.filter((x) => x.tool === 'create_roof').map((x) => x.arguments); assert.deepEqual(over.map((x) => [x.storey, x.shape, x.base]), [['Takplan', 'flat', 2.75]], told); assert.ok(near(area(over[0].outline), 48, 0.1));
    await change(last.steps, 'the floors and the roof'); const after = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); assert.deepEqual([after.steps, after.floors.map((x) => x.in_model), after.roof.over_rooms.in_model], [[], Array(6).fill(true), true], 'nothing twice');
    const again = await run(assert, 'read_drawing_parts', { dataset: m.id, underlay: 3, heights_from: doc.id }); assert.deepEqual(again.steps, [], 'nothing twice in a plan: ' + JSON.stringify(again.finds.filter((x) => x.in_steps)));
    const bytes = (await D.require('data/model').original(m.id)).bytes; const text = new TextDecoder().decode(bytes); const plans = (await D.require('data/ifc-step').plan(bytes)).storeys; assert.deepEqual(plans.map((x) => [x.name, x.elevation]), HOUSE.levels.map((z, i) => ['Plan ' + (i + 1), z]).concat([['Takplan', HOUSE.roof]]));
    assert.deepEqual(plans.map((x) => (x.floorVoids || []).length), [1, 2, 3, 3, 3, 2]); assert.deepEqual(['IfcWall', 'IfcDoor', 'IfcWindow', 'IfcSpace', 'IfcStair', 'IfcRamp', 'IfcRailing', 'IfcRoof', 'IfcBuildingStorey'].map((c) => count(text, c)), [54, 11, 20, 23, 6, 1, 4, 1, 6]);
    return JSON.stringify(said).slice(0, 900);
  }, 1500000);

  test('high house: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
