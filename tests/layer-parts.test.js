// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall's layers built up in parts (P-2643): the rule proposed per layer, the number of objects told before, held against frames the core has
 * made, and a wall by parts that keeps its line, outline and box: counted, drawn and tried for clashes through its parts, once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const fixture = D.require('tests/fixtures/object-parts');
  const load = () => D.ensure(['bearbeta'], () => D.require('data/layer-parts'));
  const layer = (name, thickness, more) => Object.assign({ name, thickness }, more);

  test('layer parts: a rule is proposed per layer from its material, thickness and role (P-2643)', async (assert) => {
    const p = await load(); const as = (layers) => p.propose(layers).map((r) => r.as);
    const wall = [layer('Gipsskiva', 0.013), layer('Mineralull', 0.045), layer('Mineralull', 0.195), layer('Vindskiva', 0.009), layer('Luftspalt', 0.028), layer('Träpanel', 0.022, { role: 'Outer finish' })];
    assert.deepEqual(as(wall), ['sheet', 'insulation', 'frame', 'sheet', 'none', 'cladding']);
    assert.deepEqual(p.propose(wall).map((r) => r.layer), [1, 2, 3, 4, 5, 6], 'a layer by its place, since a material may lie in two');
    assert.deepEqual(as([layer('Fasadskiva', 0.012, { category: 'wood' }), layer('Mineralull', 0.145, { category: 'glass' }), layer('Gips', 0.013, { category: 'gypsum' })]), ['sheet', 'frame', 'sheet'], 'mineral wool of the category glass holds the studs');
    assert.deepEqual(p.propose(wall)[2], { layer: 3, as: 'frame', spacing: 0.6, thickness: 0.045, top_plates: 1, fill: true, material: null });
    assert.deepEqual(as([layer('Betong', 0.15, { category: 'concrete' }), layer('Cellplast', 0.2), layer('Puts', 0.02)]), ['solid', 'insulation', 'solid'], 'concrete bears, so the insulation has no studs');
    assert.deepEqual(as([layer('KL-trä', 0.12), layer('Mineralull', 0.17)]), ['solid', 'insulation'], 'and so does solid timber');
    assert.deepEqual(as([layer('Gips', 0.013), layer('Plastfolie', 0.0002), layer('Stål', 0.095, { category: 'steel', role: 'LoadBearing' })]), ['sheet', 'membrane', 'frame']);
    assert.equal(p.propose([layer('Stål', 0.095, { category: 'steel', role: 'LoadBearing' })])[0].fill, false, 'nothing between the studs that the layer does not say');
    assert.deepEqual(as([layer('', 0.02), layer('', 0.02, { air: true })]), ['solid', 'none'], 'a layer without a material is no air gap unless it says it is ventilated');
    return 'ok';
  });

  test('layer parts: the number told is the number the core makes (P-2643)', async (assert) => {
    const p = await load(); const n = (length, openings, more) => { const c = p.frameCount({ length, openings }, Object.assign({ layer: 1, as: 'frame' }, more)); return [c.studs, c.plates, c.lintels]; };
    // What create_wall_framing of ifc-model-ops gave for the same walls on 2026-12-25.
    const window = { from: 1.2, width: 1, sill: 1 }; const door = { from: 1.2, width: 1, sill: 0 };
    assert.deepEqual([n(4), n(2.5), n(6.05), n(3.6)], [[8, 2, 0], [6, 2, 0], [11, 2, 0], [7, 2, 0]]);
    assert.deepEqual(n(4, [], { spacing: 0.45, top_plates: 2 }), [10, 3, 0]);
    assert.deepEqual([n(4, [window]), n(4, [door]), n(8, [window, { from: 4, width: 2, sill: 0 }])], [[12, 3, 1], [11, 3, 1], [22, 4, 2]]);
    const rules = p.propose([layer('Gips', 0.013), layer('Mineralull', 0.195), layer('Vindskiva', 0.009)]);
    assert.deepEqual(p.count({ length: 4 }, rules), { all: 13, by: { sheet: 2, frame: 10, insulation: 1 } });
    rules[0].width = 1.2; assert.equal(p.count({ length: 4 }, rules).by.sheet, 5, 'four boards of 1.2 m and the one outside');
    const many = p.total(Array.from({ length: 400 }, () => ({ length: 4 })), rules); assert.deepEqual([many.all, many.many], [6400, true]); assert.equal(p.total([{ length: 4 }], rules).many, false);
    return 'ok';
  });

  test('layer parts: a slab gets about as many joists as the core lays (P-2643)', async (assert) => {
    const p = await load(); const ring = [[0, 0], [6, 0], [6, 4], [0, 4]]; const hole = [[2, 1], [3.5, 1], [3.5, 2], [2, 2]]; const frame = { layer: 3, as: 'frame', fill: true };
    // What layers_to_parts of ifc-model-ops 1.138.0 made of the same slab on 2026-12-25: 2 edge joists, 2 rim joists, 2 trimmers, 2 headers and 11 joists.
    assert.equal(p.joistCount({ ring, holes: [hole] }, frame), 19); assert.equal(p.joistCount({ ring }, frame), 13);
    const g = p.spanOf({ ring }, 0); assert.deepEqual([Math.round(g.span * 1e6) / 1e6, Math.round(g.across * 1e6) / 1e6], [6, 4], 'the direction turns them');
    const turned = ring.map(([x, y]) => [x * 0.8 - y * 0.6, x * 0.6 + y * 0.8]); assert.equal(Math.round(p.spanOf({ ring: turned }).span * 1e6) / 1e6, 4, 'across the shorter side of a slab that stands askew');
    const rules = [{ layer: 1, as: 'cladding' }, { layer: 2, as: 'sheet', width: 1.2 }, frame, { layer: 4, as: 'cladding' }];
    assert.deepEqual(p.count({ length: 0, ring, holes: [hole] }, rules), { all: 26, by: { cladding: 2, sheet: 4, frame: 19, insulation: 1 } });
    return 'ok';
  });

  test('layer parts: a wall by parts that keeps its line, outline and box is seen once everywhere (P-2643)', async (assert) => {
    const text = fixture.kept(); const bytes = new TextEncoder().encode(text); const open = (t) => D.require('io/import').run(new File([t], 'delar.ifc'), { format: 'model' }, null, 'Delar');
    const before = await open(fixture.text()); const ds = await open(text);
    try {
      await D.ensure(['analysera', 'kontrollera'], () => D.require('analysis/climate')); const climate = D.require('analysis/climate'); const inventory = D.require('analysis/inventory');
      const sums = async (from, id) => { const out = {}; for (const p of (await from.gather(id)).posts) out[p.label] = Math.round(((out[p.label] || 0) + (p.volume || 0)) * 1e5) / 1e5; return out; };
      for (const [what, from] of [['climate', climate], ['inventory', inventory]]) assert.deepEqual(await sums(from, ds.id), await sums(from, before.id), what + ': the same amounts as with no form kept');
      const plan = await D.require('data/ifc-step').plan(bytes); const all = plan.storeys.flatMap((s) => s.outlines); const mine = all.filter((o) => o.id === 94);
      assert.equal(mine.length, 1, 'the plan has the wall'); assert.equal(mine[0].from, 'footprint'); assert.ok(all.some((o) => o.name === 'Gipsskiva'), 'and its boards');
      const drawn = await D.require('data/ifc-step').drawing(bytes); assert.equal(Object.keys(drawn.layers).includes('94'), false, 'a wall by parts is not drawn by its type\'s layers in a section: ' + Object.keys(drawn.layers));
      const got = await D.require('analysis/clash').run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 });
      const met = got.clashes.map((c) => [c.a.id, c.b.id]); assert.equal(met.filter((x) => x.includes(94)).length, 0, 'the box is no body: ' + JSON.stringify(met.slice(0, 6)));
    } finally { await datasets.remove(ds.id, { quiet: true }); await datasets.remove(before.id, { quiet: true }); }
    return 'ok';
  });
})();
