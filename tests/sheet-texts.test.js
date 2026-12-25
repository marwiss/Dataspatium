// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the words on a model's drawings: a door that does not say how it opens (P-1023, viz/plan-marks) and the places the words get
 * clear of the lines (P-1141, viz/sheet-room): the ground's levels, the roof's slopes, the storeys' names beside a linked file and the doors' tags.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const facts = { model: 'Prov', file: 'prov.ifc', sha256: 'ab', date: '2026-12-23' };
  const group = () => D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));

  test('sheet texts P-1141: a box is crossed by a line that passes it, also turned, and the first free place is taken', async (assert) => {
    await group(); const r = D.require('viz/sheet-room');
    assert.deepEqual(r.linesOf([[0, 0, 1, 2]], 100).map((v) => v + 0), [0, 0, 10, -20]); assert.deepEqual(r.chain([[0, 0], [1, 0], [1, 1]]), [0, 0, 1, 0, 1, 0, 1, 1]);
    assert.ok(r.crosses([-10, 0, 10, 0], [0, 0], [4, 2])); assert.ok(!r.crosses([-10, 3, 10, 3], [0, 0], [4, 2])); assert.ok(!r.crosses([-10, 1, 10, 1], [0, 0], [4, 2]), 'a line along its edge');
    assert.ok(r.crosses([-10, 1.8, 10, 1.8], [0, 0], [4, 2], Math.PI / 2), 'turned it stands 4 high'); assert.ok(!r.crosses([-10, 1.8, 10, 1.8], [0, 0], [4, 2]));
    assert.deepEqual(r.first([[0, 0], [0, 5], [0, 9]], [4, 2], [-10, 0, 10, 0], [[-1, 4, 1, 6]]), [0, 9]); assert.deepEqual(r.first([[0, 0], [0, 0.5]], [4, 2], [-10, 0, 10, 0]), [0, 0], 'none is free');
    const over = r.along([0, 0], [40, 0], [6, 2.6], 1, []); assert.deepEqual(over.at.map((v) => Math.round(v * 10) / 10), [20, -2.3]); assert.equal(over.angle, 0);
    const beside = r.along([0, 0], [40, 0], [6, 2.6], 1, [20, -10, 20, -1]); assert.ok(Math.abs(beside.at[0] - 20) > 3 && beside.at[1] < 0, 'nearer an end: ' + beside.at);
    const under = r.along([0, 0], [40, 0], [6, 2.6], 1, [-5, -2, 45, -2]); assert.deepEqual(under.at.map((v) => Math.round(v * 10) / 10), [20, 2.3], 'under it');
    assert.deepEqual(r.nearOf([0, 0, 5, 5, 200, 200, 205, 205])([1, 1], 10), [0, 0, 5, 5]);
    return 'ok';
  });

  test('sheet texts P-1141: the ground\'s levels stand outside the building and the roof\'s slope beside its line, no line through them', async (assert) => {
    const sheets = await group(); const r = D.require('viz/sheet-room'); const planSheet = D.require('viz/plan-sheet');
    // A slab from −0.3 to 0 whose edge the ground at −0.2 meets, a wall at each side and a saddle roof.
    const slab = [0, -0.3, 10, -0.3, 10, -0.3, 10, 0, 10, 0, 0, 0, 0, 0, 0, -0.3]; const roof = [0, 3, 5, 5, 5, 5, 10, 3];
    const ground = { lines: [{ kind: '', profile: [[-5, -0.2, 15, -0.2]] }], corners: [0, 10], missed: false, roof: { ridge: 5, eaves: 3, slopes: [21.8], profiles: [{ line: [0, 3, 5, 5], slope: 21.8 }, { line: [5, 5, 10, 3], slope: 21.8 }] } };
    const section = { id: 'A', axis: 'y', at: 4, segments: slab.concat(roof), storeys: [{ name: 'Plan 1', floor: 0 }], ground };
    const o = sheets.sectionSheetOf(section, { facts }); const W = o.facts.words; const lines = r.linesOf([slab, roof], o.facts.scale); const f = 1000 / o.facts.scale;
    assert.equal(W.ground.length, 2); assert.ok(W.ground[0].at[0] < 0 && W.ground[1].at[0] > 10 * f, 'outside: ' + JSON.stringify(W.ground.map((x) => x.at)));
    for (const x of W.ground.concat(W.slopes)) assert.ok(!r.crosses(lines, x.at, x.size, x.angle || 0), x.text + ' is crossed');
    assert.equal(W.slopes.length, 2); const page = planSheet.build(o).pages[0]; assert.ok(page.includes('>' + W.ground[0].text + '<') && page.includes('>' + W.slopes[0].text + '<'), 'both are drawn');
    assert.ok(page.lastIndexOf('>' + W.ground[0].text + '<') > page.indexOf('>' + D.require('ui/i18n').formatNumber(10000) + '<'), 'the measure\'s own lines do not pass over the level');
    assert.deepEqual([90, -90, 90.01, 89.99, -89.99, 0, 180, -45].map((v) => Math.round((r.readable((v * Math.PI) / 180) * 180) / Math.PI)), [-90, -90, -90, -90, -90, 0, 0, -45], 'what stands up is read from the right');
    // With an existing ground close under the new one, one stands over its line and one under.
    const two = sheets.sectionSheetOf(Object.assign({}, section, { ground: Object.assign({}, ground, { lines: [{ kind: 'new', profile: [[-5, -0.2, 15, -0.2]] }, { kind: 'old', profile: [[-5, -0.4, 15, -0.4]] }] }) }), { facts }).facts.words.ground;
    assert.deepEqual(two.map((x) => x.over), [true, false, true, false]);
    // A slope a person points out along a roof stands clear of another line over it.
    const at = (extra) => sheets.sectionSheetOf(Object.assign({}, section, { ground: null, segments: slab.concat(roof, extra) }), { facts, drawing: { kind: 'section', signs: [{ kind: 'slope', points: [[1, 3.4], [4, 4.6]] }] } }).facts.signs[0].at;
    assert.ok(at([])[1] < at([0, 3.1, 5, 5.1])[1], 'under the line when another runs over it');
    return 'ok';
  });

  test('sheet texts P-1966: a sheet made in turns is the same as one made at once, and the plan view keeps its own text and ink meanwhile', async (assert) => {
    const sheets = await group(); const planSheet = D.require('viz/plan-sheet'); const symbols = D.require('viz/plan-symbols'); const turns = D.require('platform/turns');
    const outline = [[0, 0, 6, 0], [6, 0, 6, 5], [6, 5, 0, 5], [0, 5, 0, 0]].flat(); const walls = [[0, 0, 6, 0], [6, 0, 6, 5], [6, 5, 0, 5], [0, 5, 0, 0]].flat(); const facts = { name: 'huset.ifc', project: '', schema: 'IFC4' };
    const below = Array.from({ length: 40 }, (_x, i) => ({ id: i + 1, depth: -0.4, tris: [i * 0.1, 1, i * 0.1 + 1, 1, i * 0.1, 2], edges: [i * 0.1, 1, i * 0.1 + 1, 1] }));
    const o = sheets.planSheetOf({ name: 'Plan 1', floor: 0, box: [0, 0, 6, 5], walls, rooms: [{ id: 99, name: 'Kök', tris: [0, 0, 6, 0, 6, 5, 0, 0, 6, 5, 0, 5], outline, height: 2.5 }] }, { facts, sheet: [1, 1], below, drawing: { kind: 'plan', text: 5 } });
    const had = symbols.getTextScale(); const real = turns.pace; let rests = 0; const seen = new Set(); const inks = new Set(); const ink = symbols.ink();
    try {
      symbols.setTextScale(1.75); const once = planSheet.build(o); assert.equal(symbols.getTextScale(), 1.75); assert.ok(once.pages[0].includes('Kök') && once.pages[0].includes('<path'));
      turns.pace = () => ({ due: () => true, rest: async () => { rests++; seen.add(symbols.getTextScale()); inks.add(symbols.ink()); await Promise.resolve(); } });
      const [a, b] = await Promise.all([planSheet.buildAsync(o), planSheet.buildAsync(Object.assign({}, o, { text: 2 }))]); assert.ok(rests > 80, `${rests} rests`); assert.deepEqual([[...seen], [...inks]], [[1.75], [ink]], 'the plan view\'s own between the turns');
      assert.deepEqual(a, once); assert.deepEqual(b, planSheet.build(Object.assign({}, o, { text: 2 }))); assert.equal(symbols.getTextScale(), 1.75);
      // One that fails leaves the size as it was too.
      let said = ''; await planSheet.buildAsync(Object.assign({}, o, { site: Object.assign({}, o.site, { draw: () => { throw new Error('nej'); } }) })).catch((err) => { said = err.message; }); assert.deepEqual([said, symbols.getTextScale()], ['nej', 1.75]);
    } finally { turns.pace = real; symbols.setTextScale(had); }
    return 'ok';
  });

  test('sheet texts P-1413: a room\'s name moves from a lamp or a measure to the nearest free place in the room, and its measure stands clear of the wall\'s', async (assert) => {
    const sheets = await group(); const parts = D.require('viz/model-sheet-parts'); const outline = [0, 0, 4, 0, 4, 0, 4, 8, 4, 8, 0, 8, 0, 8, 0, 0];
    const at = (signs, measures, more) => { const room = Object.assign({ name: 'Sovrum', at: [2, 4], outline }, more); sheets.clearNames([room], signs, measures, 100, 1); return room.at; };
    assert.deepEqual(at([], []), [2, 4]); assert.deepEqual(at([{ at: [2, 6] }], [{ a: [0, 7], b: [4, 7], length: 4 }]), [2, 4], 'nothing over it');
    const moved = at([{ at: [2.5, 4.1] }], []); assert.ok((Math.abs(moved[0] - 2.5) > 0.7 || Math.abs(moved[1] - 4.1) > 0.5) && Math.hypot(moved[0] - 2, moved[1] - 4) < 1 && moved[0] > 0.6 && moved[0] < 3.4, 'beside the lamp: ' + moved);
    const off = at([], [{ a: [2, 0], b: [2, 8], length: 8 }]); assert.ok(Math.abs(off[0] - 2) > 0.5 && off[0] > 0.5 && off[0] < 3.5, 'beside the measure: ' + off);
    assert.deepEqual(at([{ at: [2.5, 4.1] }], [], { outline: [1.3, 3.6, 2.7, 3.6, 2.7, 3.6, 2.7, 4.4, 2.7, 4.4, 1.3, 4.4, 1.3, 4.4, 1.3, 3.6] }), [2, 4], 'it stays when the room has no other place');
    const rings = () => [[[0, 0], [4, 0], [4, 8], [0, 8]]]; const upright = (busy) => parts.roomMeasures(outline, rings, busy).find((m) => m.length > 7).a[0];
    const first = upright(); const other = upright((m) => m.a[0] === m.b[0] && Math.abs(m.a[0] - first) < 0.5); assert.ok(Math.abs(other - first) >= 0.5, [first, other].join()); assert.equal(upright(() => true), first, 'the longest when none is free');
    return 'ok';
  });

  test('sheet texts P-1141: the storeys\' names stand past a linked building drawn in full, on a sheet with room for them', async (assert) => {
    const sheets = await group(); const segments = [0, 0, 10, 0, 10, 0, 10, 3, 10, 3, 0, 3, 0, 3, 0, 0]; const section = { id: 'A', axis: 'y', at: 4, segments, storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 2.8 }] };
    const V = { n: 1, box: [12, 0, 16, 3], files: [], missing: [], grey: () => false }; const alone = sheets.sectionSheetOf(section, { facts }); const beside = sheets.sectionSheetOf(section, { facts, linked: V });
    assert.equal(alone.facts.words.right, 10); assert.equal(beside.facts.words.right, 16); assert.ok(beside.site.focus[2] > 16 + 1.5, 'room for them: ' + beside.site.focus); assert.equal(beside.facts.width, 10);
    const elevation = sheets.elevationSheetOf({ side: '-y', compass: 's', elements: [], box: [0, 0, 10, 3], truncated: false, storeys: section.storeys }, { facts, linked: V }); assert.equal(elevation.facts.words.right, 16);
    return 'ok';
  });

  test('sheet texts P-1023, P-1141: a door without its way of opening is drawn and told, and its tag is clear of leaf, swing and wall', async (assert) => {
    const sheets = await group(); const r = D.require('viz/sheet-room'); const datasets = D.require('data/datasets'); const text = D.require('tests/fixtures/drawing-house').ifcText({}); assert.ok(text.includes('.SINGLE_SWING_LEFT.')); const made = [];
    try {
      const make = async (name, source) => { const ds = await D.require('io/import').run(new File([source], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return (await sheets.sheetsOf(await datasets.get(ds.id), { drawings: [{ kind: 'plan', storey: 'Plan 1' }, { kind: 'plan', storey: 'Plan 1', scale: 200 }] })).sheets; };
      const said = await make('Dörrhus sagd', text); const unsaid = await make('Dörrhus osagd', text.replace('.SINGLE_SWING_LEFT.', '.NOTDEFINED.')); const page = (o) => D.require('viz/plan-sheet').build(o).pages[0].replace(/<[^>]+>/g, ' ');
      const door = (o) => o.facts.fills.find((x) => x.kind === 'door'); assert.deepEqual([door(said[0]).unsure, door(said[0]).leaves], [false, 1]); assert.deepEqual([door(unsaid[0]).unsure, door(unsaid[0]).leaves, door(unsaid[0]).operation], [true, 1, 'NOTDEFINED']);
      const word = D.require('ui/i18n').t('drawing.doors.unsure', { n: 1, names: 'D1' }).split(/\s/)[0]; assert.ok(page(unsaid[0]).includes(word) && !page(said[0]).includes('OperationType'), 'told in the column');
      // A CAD file has the swing the model says and no guessed one, but still the door's name.
      const cad = async (o) => { const dxf = await D.require('viz/model-dxf').fromSheets([o], { units: 'm' }); const lines = new TextDecoder().decode(dxf.bytes).split(/\r?\n/); return [lines.filter((x) => x === 'ARC').length, lines.includes('D1')]; };
      const [sure, guess] = [await cad(said[0]), await cad(unsaid[0])]; assert.ok(sure[0] >= 1 && guess[0] === sure[0] - 1 && sure[1] && guess[1], 'the swing in CAD: ' + JSON.stringify([sure, guess]));
      // The leaf 0.9 m from the door's hinge at (1, 0.15), the south wall's two faces: no line through the tag, at 1:200 either.
      for (const o of unsaid) {
        const tag = o.facts.tagsAt.find((x) => x.label === 'D1'); const f = 1000 / o.facts.scale; const arc = Array.from({ length: 17 }, (_v, i) => [1 + 0.9 * Math.sin((i / 16) * (Math.PI / 2)), 0.15 + 0.9 * Math.cos((i / 16) * (Math.PI / 2))]);
        const lines = r.linesOf([r.chain([[1, 0.15], [1, 1.05]]), r.chain(arc), [0, 0, 1, 0, 1.9, 0, 10, 0, 0.35, 0.35, 1, 0.35, 1.9, 0.35, 6, 0.35]], o.facts.scale); assert.ok(!r.crosses(lines, [tag.at[0] * f, -tag.at[1] * f], r.sizeOf('D1')), `1:${o.facts.scale} ${tag.at}`);
      }
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
