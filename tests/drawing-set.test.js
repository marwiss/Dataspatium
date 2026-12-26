// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a building read out of a set of drawings (P-2969): two plans, a section and an elevation of a made-up house
 * (tests/fixtures/house-set) become a model of two storeys, by commands and through the interface, and the heights come from the section
 * and the elevation with their source (data/drawing-heights). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true };
  const set = () => D.require('tests/fixtures/house-set');
  const pdf = async (name) => { const d = await D.require('io/import').runFiles([new File([set().pdf()], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name); made.push(d.id); return d; };
  const page = (doc, n) => D.require('data/underlay-drawing').read({ dataset: doc.id, kind: 'pdf', file: doc.name + '.pdf', page: n, storey: '', origin: [0, 0], scale: 100, rotation: 0, units: 'pt', opacity: 1, visible: true });
  const FACTOR = 0.0254 / 72 * 100;

  test('drawing set: the levels, the floors, the openings and the roof of a section and an elevation', async (assert) => {
    await D.ensure(['bearbeta', 'ai']); const heights = D.require('data/drawing-heights'); const doc = await pdf('Husritningar'); const [plan, section, south] = await Promise.all([1, 3, 4].map((n) => page(doc, n)));
    const texts = (x) => x.source.items.filter((y) => y.kind === 'text'); assert.deepEqual([plan, section, south].map((x) => heights.kindOf(texts(x))), ['', 'section', 'elevation']);
    const a = heights.read(section.source, { factor: FACTOR, kind: 'section' }); const b = heights.read(south.source, { factor: FACTOR, kind: 'elevation' }); const { HOUSE } = set();
    for (const x of [a, b]) { assert.deepEqual(x.levels.map((y) => [y.z, y.role, y.storey, y.agrees]), [[0, 'storey', 'Plan 1', true], [2.8, 'storey', 'Plan 2', true], [5.2, 'eaves', '', true], [7.509, 'ridge', '', true]]); assert.ok(x.sure); }
    assert.deepEqual(a.floors.map((x) => [x.storey, x.thickness, x.why]), [['Plan 1', HOUSE.slab, []], ['Plan 2', HOUSE.slab, []]]); assert.deepEqual([a.roof.shape, a.roof.pitch, a.roof.ridge, a.roof.ridgeDrawn, a.roof.eaves, a.roof.why], ['gable', 30, 7.509, 7.509, 5.2, []]); assert.ok(Math.abs(a.roof.thickness - 0.305) < 0.01, a.roof.thickness);
    assert.deepEqual(a.openings.map((x) => [x.storey, x.sill, x.height, x.width]), [['Plan 1', 0.6, 1.5, null], ['Plan 2', 0.8, 1.3, null]], 'a section says how high, not how wide');
    assert.deepEqual(b.openings.map((x) => [x.kind, x.storey, x.sill, x.height, x.width]).sort(), [['door', 'Plan 1', 0, 2.1, 1], ['window', 'Plan 1', 0.6, 1.5, 1.5], ['window', 'Plan 1', 0.6, 1.5, 1.8], ['window', 'Plan 2', 0.8, 1.3, 1.5], ['window', 'Plan 2', 0.8, 1.3, 1.5], ['window', 'Plan 2', 0.8, 1.3, 1.8]]);
    // What the drawings do not agree on is kept and said: a level drawn elsewhere than it says, and one page alone that says another.
    const wrong = Object.assign({}, section.source, { items: section.source.items.map((x) => (x.kind === 'text' && /PLAN 2/.test(x.text) ? Object.assign({}, x, { text: 'PLAN 2 +3,100' }) : x)) }); const c = heights.read(wrong, { factor: FACTOR, kind: 'section' });
    assert.deepEqual(c.levels.map((x) => [x.z, x.agrees, x.off]), [[0, true, 0], [3.1, false, -0.3], [5.2, true, 0], [7.509, true, 0]]); const both = heights.together([{ read: c, from: 3 }, { read: b, from: 4 }]); assert.deepEqual([both.storeys[1].level, both.storeys[1].differs, both.storeys[1].why.includes('differs')], [3.1, [2.8], true]);
    const bare = heights.read(Object.assign({}, section.source, { items: section.source.items.filter((x) => x.kind !== 'text') }), { factor: FACTOR, kind: 'section' }); assert.deepEqual([bare.levels, bare.floors, bare.openings, bare.roof.pitch, bare.roof.why.includes('measured'), bare.roof.ridge], [[], [], [], 30, true, null], 'without its levels a page says no heights');
    return 'ok';
  }, 60000);

  /** A model with a building and the storeys given. */
  const G = (n) => `'${String(n).padStart(22, '0')}'`;
  const EMPTY = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('tomt.ifc','2026-12-25T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT(${G(1)},$,'Prov',$,$,$,$,(#4),#2);\n#2=IFCUNITASSIGNMENT((#3));\n#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);\n#5=IFCAXIS2PLACEMENT3D(#6,$,$);\n#6=IFCCARTESIANPOINT((0.,0.,0.));\n#10=IFCLOCALPLACEMENT($,#5);\n#11=IFCBUILDING(${G(2)},$,'Hus',$,$,#10,$,$,.ELEMENT.,$,$,$);\n#12=IFCBUILDINGSTOREY(${G(3)},$,'Plan 1',$,$,#10,$,$,.ELEMENT.,0.);\n#13=IFCRELAGGREGATES(${G(4)},$,$,$,#1,(#11));\n#14=IFCRELAGGREGATES(${G(5)},$,$,$,#11,(#12));\nENDSEC;\nEND-ISO-10303-21;\n`;

  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  test('drawing set: the commands: X', async (assert) => {
    const doc = await pdf('Ritningar'); const m = await D.require('io/import').run(new File([EMPTY], 'Hus.ifc'), { format: 'ifc' }, null, 'Hus'); made.push(m.id);
    const first = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page: 1, origin: [-11, -9.5] });
    const parts = await run(assert, 'read_drawing_parts', { dataset: m.id, heights_from: doc.id });
    throw new Error(JSON.stringify(first) + '\n' + JSON.stringify([parts.counts, parts.notes, parts.measures, parts.not_read, parts.finds.filter((x) => /door|window/.test(x.kind) || !x.sure), parts.steps]));
  }, 90000);

  test('drawing set: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
