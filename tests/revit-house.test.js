// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a house read out of sheets as an office prints them from Revit in English (P-3018): the made-up house of
 * tests/fixtures/high-house-set with several drawings on a sheet, title blocks, hatches, dimension chains, tags and one storey divided on
 * two sheets (tests/fixtures/revit-house-set), and its sections as a DXF file with blocks and curves. What is read is measured against what
 * the drawings were made from. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true }; const PT = 0.0254 / 72;
  const set = () => D.require('tests/fixtures/revit-house-set'); const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol; const sum = (list) => list.reduce((n, v) => n + v, 0);
  const put = async (name, bytes, ext, format) => { const d = await D.require('io/import').runFiles([new File([bytes], `${name}.${ext}`)], { format }, name); made.push(d.id); return d; };
  const item = (doc, page, storey, origin, scale) => D.require('data/underlays').normalize({ dataset: doc.id, kind: 'pdf', file: doc.name + '.pdf', page, storey, origin, scale, rotation: 0, units: 'pt', opacity: 1, visible: true });
  const readOf = (x) => D.require('data/underlay-drawing').read(x); const FRAME = { origin: [0, 0], angle: 0 }; const names = (list) => Object.fromEntries(list.map((x) => [x.name, x.guess || '']));
  const elevation = (n) => (n < 6 ? set().HOUSE.levels[n - 1] : set().HOUSE.roof);
  /** What is found in one drawing of a page, in the house's own coordinates. */
  async function findsOf(source, area, at, scale, n, seen) {
    const parts = D.require('data/drawing-parts'); const factor = PT * scale; const session = await parts.open(source, factor);
    try {
      const place = { origin: at.map((v) => -v * scale / 1000), factor, angle: 0, swapped: false }; const plan = { name: n < 6 ? 'Level ' + n : 'Roof', elevation: elevation(n), frame: FRAME, own: FRAME };
      const finds = await session.recognise({ place, layers: names(session.summary.layers), blocks: names(session.summary.blocks), area, picked: null, tolerances: {}, rise: n < 5 ? elevation(n + 1) - elevation(n) : 3.4, existing: {} });
      D.require('data/drawing-set').tell(finds, source, { place, area, plan, seen, axes: [] }); return finds;
    } finally { session.close(); }
  }
  let read = /** @type {Promise<any>|null} */ (null);
  /** The set's sheets read once: the drawings of each, the sections and elevations, and what the plans hold, the divided one as its halves put together. */
  const pages = () => (read = read || (async () => {
    await D.ensure(['bearbeta', 'ai']); const { SHEETS } = set(); const apart = D.require('data/drawings-apart'); const halves = D.require('data/drawing-halves'); const doc = await put('Sheets', set().sheets(), 'pdf', 'documents');
    const { seen } = await D.require('data/drawing-set').gather(await datasets.get(doc.id), {}); const views = []; const plans = [];
    for (const [i, sheet] of SHEETS.entries()) {
      const got = await readOf(item(doc, i + 1, '', [0, 0], 100)); const list = apart.find(got.source, PT * 100); views.push(list);
      for (const v of sheet.views) {
        if (!['plan', 'roof'].includes(v.kind) || v.part) continue; const d = list.find((x) => x.name.toUpperCase() === v.title); if (!d) throw new Error('not found: ' + v.title);
        plans.push({ n: v.n, finds: await findsOf(got.source, apart.areaOf(d, PT * v.scale), v.at, v.scale, v.n, seen) });
      }
    }
    const [a, b] = [SHEETS[2].views[0], SHEETS[3].views[0]]; const laid = [item(doc, 3, 'Level 4', a.at.map((v) => -v * 0.05), 50), item(doc, 4, 'Level 4', b.at.map((v) => -v * 0.05), 50)];
    const whole = await halves.read(laid[0], await readOf(laid[0]), laid, { storey: 'Level 4' }); plans.push({ n: 4, finds: await findsOf(whole.source, null, a.at, 50, 4, seen) }); plans.sort((x, y) => x.n - y.n);
    return { doc, seen, views, plans, laid, whole };
  })());

  test('revit house: every sheet is taken apart into its drawings, with the name and the scale of each', async (assert) => {
    const { views } = await pages(); const { SHEETS } = set(); assert.deepEqual(views.map((l) => l.map((x) => [x.name.toUpperCase(), x.scale]).sort()), SHEETS.map((s) => s.views.map((v) => [v.title, v.scale]).sort()));
    const apart = D.require('data/drawings-apart'); assert.deepEqual([apart.which(views[0], {}, 'Level 1'), apart.which(views[0], {}, 'Level 2'), apart.which(views[4], {}, 'Roof'), apart.which(views[4], { kind: 'pdf', drawing: 0 }, 'Roof')].map((i, k) => views[k < 2 ? 0 : 4][i].name.toUpperCase()), ['LEVEL 1 - FLOOR PLAN', 'LEVEL 2 - FLOOR PLAN', 'ROOF PLAN', 'LEVEL 5 - FLOOR PLAN']);
    // A page that is one drawing without a frame is left whole.
    const plain = await put('Plain', D.require('tests/fixtures/high-house-set').pdf(), 'pdf', 'documents'); const got = await readOf(item(plain, 2, '', [0, 0], 100)); assert.equal(apart.find(got.source, PT * 100).length, 0); return views.map((l) => l.length).join(' ');
  }, 240000);

  test('revit house: the plans among hatches, dimension chains, furniture and tags give the same walls, rooms, doors, windows and stairs', async (assert) => {
    const { plans } = await pages(); const { HOUSE } = set(); const told = JSON.stringify(plans.map((x) => [x.n, x.finds.walls.length, x.finds.openings.map((y) => y.kind), x.finds.spaces.map((y) => [y.number, y.name, y.area]), x.finds.stairs.map((y) => y.n)]));
    assert.deepEqual(plans.map((x) => [x.finds.walls.filter((y) => !y.off).length, x.finds.grid ? x.finds.grid.axes.length : 0]), Array(6).fill([9, 8]), told); assert.deepEqual(plans.map((x) => x.finds.spaces.length), [4, 4, 4, 4, 4, 3], told);
    for (const x of plans.slice(0, 5)) assert.equal(x.finds.openings.filter((y) => y.kind === 'window').length, HOUSE.south.length, told); assert.deepEqual(plans.map((x) => x.finds.stairs.map((y) => y.n).sort((a, b) => a - b)), [[20], [20], [3, 20], [20], [20], []], told);
    // A room is its name and its number: neither the area written under them nor a measure of a dimension line beside them.
    for (const x of plans) for (const y of x.finds.spaces) assert.ok(/^\d{3}$/.test(y.number || '') && /^[A-Z ]+$/.test(y.name), told); assert.deepEqual(plans[0].finds.spaces.map((x) => x.name).sort(), ['BIKE STORE', 'LOBBY', 'PLANT ROOM', 'STAIR'], told);
    // Two names in one room without a wall between: one room, and it says so.
    assert.deepEqual(plans[1].finds.spaces.filter((x) => x.why.includes('texts')).map((x) => x.name), ['ATRIUM LOUNGE'], told); return told.slice(0, 400);
  }, 240000);

  test('revit house: the openings and the rooms at another height are read in every drawing of a sheet, not only where the sheet is one drawing', async (assert) => {
    const { plans } = await pages(); const { HOUSE } = set(); const areaOf = D.require('data/house-steps').areaOf; const size = (r) => (r[2] - r[0]) * (r[3] - r[1]);
    // The area read is given in the drawing's own units and what is found lies in metres: the second drawing of a sheet lost its openings by that.
    for (const { n, finds } of plans) { const want = (n >= 3 ? [HOUSE.atrium] : []).concat(n >= 2 && n < 6 ? [HOUSE.shaft] : []).map(size).sort((a, b) => a - b); const holes = finds.holes.filter((x) => !x.signs.includes('ramp')); const told = n + ': ' + JSON.stringify(holes); assert.equal(holes.length, want.length, told); holes.map((x) => areaOf(x.ring)).sort((a, b) => a - b).forEach((v, i) => assert.ok(near(v, want[i], 0.05), told)); }
    assert.deepEqual([plans[0].finds.spaces.filter((x) => x.level).map((x) => x.level), plans[2].finds.spaces.filter((x) => x.level).map((x) => x.level), plans[0].finds.ramps.length], [[HOUSE.low.dz], [HOUSE.high.dz], 1]);
    for (const x of plans.slice(2)) assert.equal(x.finds.rails.length, 1, x.n + ': ' + JSON.stringify(x.finds.rails)); return 'ok';
  }, 240000);

  test('revit house: a storey on two sheets is put together by its grid lines, by the match line alone, and not when they do not agree', async (assert) => {
    const { laid, whole } = await pages(); const halves = D.require('data/drawing-halves'); const got = await Promise.all(laid.map(readOf));
    assert.deepEqual(whole.joined.map((x) => [x.underlay, x.by]), [[2, ['grid', 'line']]], JSON.stringify([whole.joined, whole.apart])); assert.ok(whole.source.joined && whole.joined[0].off < 0.02); const back = await halves.read(laid[1], got[1], laid, { storey: 'Level 4' }); assert.deepEqual(back.joined.map((x) => x.underlay), [1]);
    // Moved 0.4 m: nothing is joined, and it says how far apart they are. Asked for alone, the other is not looked at.
    const moved = [laid[0], Object.assign({}, laid[1], { origin: [laid[1].origin[0] + 0.4, laid[1].origin[1]] })]; const lost = await halves.read(moved[0], got[0], moved, { storey: 'Level 4' }); assert.deepEqual([lost.joined.length, lost.apart.map((x) => x.underlay)], [0, [2]]); assert.ok(near(lost.apart[0].off, 0.4, 0.03) && !lost.source.joined, JSON.stringify(lost.apart));
    const alone = await halves.read(moved[0], got[0], moved, { storey: 'Level 4', alone: true }); assert.deepEqual([alone.joined, alone.apart], [[], []]); const other = await halves.read(laid[0], got[0], [laid[0], Object.assign({}, laid[1], { storey: 'Level 5' })], { storey: 'Level 4' }); assert.deepEqual([other.joined, other.apart], [[], []], 'another storey\'s sheet is not its half');
    // Without the names of the grid lines the second is laid by the match line, where the first one's is.
    const view = (i) => { const v = halves.viewOf(got[i], laid[i], 'Level 4'); return Object.assign({}, v, { items: v.items.filter((x) => x.kind !== 'text' || halves.MATCH.test(x.text)) }); };
    const line = halves.byLine({ item: laid[0], view: view(0) }, { item: Object.assign({}, laid[1], { origin: [0, 0] }), view: view(1) }) || halves.byLine({ item: laid[1], view: view(1) }, { item: Object.assign({}, laid[0], { origin: [0, 0] }), view: view(0) }); assert.ok(line && Array.isArray(line.origin), JSON.stringify(line)); return JSON.stringify([whole.joined, lost.apart, line]);
  }, 240000);

  test('revit house: levels, floors and the roof over the rooms on the roof out of the sections of a sheet, each in its own scale', async (assert) => {
    const { seen, doc } = await pages(); const { HOUSE } = set(); assert.deepEqual(seen.map((x) => [x.from.page, x.from.part, x.from.kind, x.scale]).sort(), [[6, 1, 'section', 100], [6, 2, 'section', 100], [7, 1, 'section', 100], [8, 1, 'elevation', 100], [8, 2, 'elevation', 100]].sort(), JSON.stringify(seen.map((x) => x.from)));
    const heights = D.require('data/drawing-heights'); const all = heights.together(seen); const told = JSON.stringify([all.storeys.map((x) => [x.name, x.level]), all.deck, all.covers, all.floors.map((x) => [x.storey, x.thickness, x.differs])]); assert.deepEqual(all.storeys.map((x) => x.level), HOUSE.levels, told); assert.ok(near(all.deck.level, HOUSE.roof) && all.floors.every((x) => near(x.thickness, HOUSE.slab)), told);
    assert.ok(all.covers.length && all.covers.every((x) => near(x.thickness, HOUSE.cover)), told); void doc; return told.slice(0, 500);
  }, 240000);

  test('revit house: heights out of a DXF file with levels and windows as blocks, floors with curved edges and an arched window', async (assert) => {
    await D.ensure(['bearbeta', 'ai']); const { HOUSE } = set(); const doc = await D.require('io/import').run(new File([set().dxf()], 'Sections.dxf'), { format: 'model' }, null, 'Sections'); made.push(doc.id); const { seen } = await D.require('data/drawing-set').gather(await datasets.get(doc.id), {});
    assert.deepEqual(seen.map((x) => [x.from.title, x.from.kind]), [['SECTION A-A', 'section'], ['SECTION C-C', 'section'], ['SOUTH ELEVATION', 'elevation']]); const told = JSON.stringify(seen.map((x) => [x.read.levels.map((y) => [y.name, y.z]), x.read.floors.map((y) => [y.storey, y.thickness, y.gaps]), x.read.covers, x.read.openings.length, x.read.openings[0]]));
    for (const x of seen) for (const z of HOUSE.levels.concat([HOUSE.roof, HOUSE.parapet, HOUSE.top])) assert.ok(x.read.levels.some((y) => near(y.z, z)), z + ': ' + told); for (const x of seen.slice(0, 2)) assert.ok(x.read.floors.length === 6 && x.read.floors.every((y) => near(y.thickness, HOUSE.slab)), told);
    assert.ok(seen[0].read.floors.filter((y) => (y.gaps || []).length).length >= 3 && (seen[1].read.covers || []).some((y) => near(y.thickness, HOUSE.cover)), told); assert.ok(!seen[0].read.roof || !(seen[0].read.roof.pitch > 0), 'a rounded edge is no pitched roof: ' + told);
    const win = seen[2].read.openings; assert.equal(win.length, HOUSE.levels.length * HOUSE.south.length, told); assert.ok(win.every((y) => y.kind === 'window' && near(y.sill, HOUSE.sill) && near(y.height, 1.4) && near(y.width, 1.8)), told); return told.slice(0, 600);
  }, 240000);

  test('stair openings: a stair that climbs a storey needs its whole outline open above, with what it rests on, and a few steps in a room do not', (assert) => {
    const { needed } = D.require('data/stair-openings'); const flight = (id, x0, n) => ({ stair: { id, type: 'IfcStair', walk: [[x0, 1], [x0 + 4, 1]], fronts: Array(n - 1).fill(0) }, outline: { id, type: 'IfcStair', rings: [[[x0, 0], [x0 + 4, 0], [x0 + 4, 2], [x0, 2], [x0, 0]]] } }); const [a, b] = [flight(1, 2, 19), flight(2, 10, 3)];
    const below = { elevation: 0, frame: FRAME, stairs: [a.stair, b.stair], outlines: [a.outline, b.outline] }; const above = { elevation: 3.4, frame: FRAME }; const one = needed(below, above); assert.deepEqual(one.map((x) => [x.signs, x.why, x.sure]), [[['stairbelow'], ['stairwhole', 'stairunseen'], false]], JSON.stringify(one)); assert.ok(near(D.require('data/house-steps').areaOf(one[0].ring), 8), JSON.stringify(one));
    assert.deepEqual(needed(below, above, [{ ring: [[2, 0], [6, 0], [6, 2], [2, 2]] }]).map((x) => [x.signs, x.why, x.sure]), [[['stairbelow', 'stairabove'], ['stairwhole'], false]]); assert.deepEqual(needed(below, { elevation: 0.5, frame: FRAME }), []); return 'ok';
  });

  test('page storeys: the two sheets of a storey are one storey, and the drawings of a sheet lie where the sheet has them', (assert) => {
    const pagesOf = D.require('data/page-storeys'); const p = (name, rank, more) => Object.assign({ name, rank, other: false, scale: 100 }, more);
    const rows = pagesOf.propose([p('Level 1', 1, { at: { page: 1, part: 1 }, box: [100, 100, 700, 600] }), p('Level 2', 2, { at: { page: 1, part: 2 }, box: [900, 100, 1500, 600] }), p('Level 3', 3, { at: { page: 2, part: 1 }, half: true, box: [0, 0, 9, 9] }), p('Level 3', 3, { at: { page: 3, part: 1 }, half: true, box: [0, 0, 9, 9] })], [], (n) => 'Level ' + n);
    assert.deepEqual(rows.map((r) => [r.name, r.on, r.elevation]), [['Level 1', true, 0], ['Level 2', true, 3], ['Level 3', true, 6], ['Level 3', true, 6]]); assert.equal(pagesOf.wrong(rows, 100), null, 'halves may share a name');
    const got = pagesOf.planOf(rows, { dataset: 'd', file: 'r.pdf', scale: 100, typed: false, origin: [0, 0], storeys: [], building: '', keyOf: (n) => n }); assert.deepEqual(got.step.args.storeys.map((x) => x.name), ['Level 1', 'Level 2', 'Level 3']); assert.deepEqual(got.items.map((x) => [x.page, x.drawing, x.storey]), [[1, 0, 'Level 1'], [1, 1, 'Level 2'], [2, 0, 'Level 3'], [3, 0, 'Level 3']]); return 'ok';
  });

  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); if (/^read_/.test(name)) assert.ok(JSON.stringify(got.result).length < 150000, name + ' answers with ' + JSON.stringify(got.result).length); return got.result; };
  const count = (text, c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length;

  test('revit house: the whole house by the commands from its sheets, measured against what the drawings were made from (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { HOUSE } = set(); const doc = await put('House sheets', set().sheets(), 'pdf', 'documents'); const m = await run(assert, 'create_dataset', { kind: 'model', name: 'Five storeys', values: { storey: 'Level 1', elevation: 0 } }); made.push(m.id); const area = D.require('data/house-steps').areaOf;
    const change = async (steps, what) => { const tried = await run(assert, 'check_model_changes', { dataset: m.id, steps }); assert.equal(tried.wrong, 0, what + ': ' + JSON.stringify(tried.steps)); const got = await run(assert, 'change_model', { dataset: m.id, steps, note: what }); assert.ok(got.done, what + ' was not made: ' + JSON.stringify([got.wrong, got.preview && got.preview.findings])); return got; };
    const heights = () => run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); const parts = (n, more = {}) => run(assert, 'read_drawing_parts', { dataset: m.id, underlay: n, heights_from: doc.id, ...more });
    await change((await heights()).steps, 'the storeys'); const said = [];
    for (const [i, [page, storey]] of /** @type {Array<[number, string]>} */ ([[1, 'Level 1'], [1, 'Level 2'], [2, 'Level 3'], [3, 'Level 4'], [4, 'Level 4'], [5, 'Level 5'], [5, 'Roof']]).entries()) {
      const laid = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page, storey, ...(i ? {} : { drawing_points: [[70, 330], [310, 330]], model_points: [[0, 0], [24, 0]] }) });
      assert.deepEqual([laid.underlay, laid.placed_by, laid.place_sure, laid.scale, laid.parts.filter((x) => x.read).length], [i + 1, i ? 'grid' : 'points', true, i === 3 || i === 4 ? 50 : 100, 1], JSON.stringify(laid)); if (i === 3) continue;
      const got = await parts(i + 1); said.push([storey, JSON.stringify(got).length, got.uncertain]); assert.deepEqual([got.joined.map((x) => x.underlay), got.not_joined], [i === 4 ? [4] : [], []], storey);
      if (i === 4) { const alone = await parts(5, { join: false }); assert.deepEqual([alone.joined, alone.not_joined], [[], []]); assert.ok(alone.finds.length < got.finds.length, 'half of the storey'); }
      await change(got.steps, storey);
    }
    const last = await heights(); const told = JSON.stringify([last.floors, last.roof, last.notes]); const slabs = last.steps.filter((x) => x.tool === 'create_slab').map((x) => x.arguments); assert.ok(slabs.length === 8 && near(sum(slabs.map((x) => area(x.outline))), 6 * 360, 0.5) && slabs.every((x) => x.thickness === HOUSE.slab), told);
    const wells = last.floors.flatMap((x) => x.openings.filter((y) => y.signs.includes('stairbelow')).map((y) => [x.storey, y.sure, y.reasons.length > 0, y.in_steps])); assert.deepEqual(wells, ['Level 2', 'Level 3', 'Level 4', 'Level 5', 'Roof'].map((x) => [x, false, true, true]), told);
    assert.ok(near(last.roof.over_rooms.thickness, HOUSE.cover) && near(last.roof.over_rooms.area, 48, 0.1) && !last.roof.over_rooms.differs.length, told); await change(last.steps, 'the floors and the roof'); const after = await heights(); assert.deepEqual([after.steps, after.floors.map((x) => x.in_model), after.roof.over_rooms.in_model], [[], Array(6).fill(true), true], 'nothing twice');
    for (const n of [2, 4, 5]) assert.deepEqual((await parts(n)).steps, [], 'nothing twice in underlay ' + n);
    const bytes = (await D.require('data/model').original(m.id)).bytes; const text = new TextDecoder().decode(bytes); const plans = (await D.require('data/ifc-step').plan(bytes)).storeys; assert.deepEqual(plans.map((x) => x.elevation), HOUSE.levels.concat([HOUSE.roof])); assert.deepEqual(plans.map((x) => (x.floorVoids || []).length), [1, 2, 3, 3, 3, 2]);
    assert.deepEqual(['IfcWall', 'IfcWindow', 'IfcSpace', 'IfcStair', 'IfcRamp', 'IfcRailing', 'IfcRoof', 'IfcBuildingStorey'].map((c) => count(text, c)), [54, 20, 23, 6, 1, 4, 1, 6]); return JSON.stringify(said).slice(0, 900);
  }, 1800000);

  test('revit house: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
