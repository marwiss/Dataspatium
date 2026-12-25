// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the storeys told apart by their buildings (P-1412, data/storey-names): the names, what lies on each, and the plans proposed for a
 * model with a Plan 1 in each of two buildings. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  test('storey names P-1412: only storeys of one name get their building\'s, and each knows what lies on it', async (assert) => {
    const names = D.require('data/storey-names'); let asked = 0;
    const engineOf = (lines) => ({ exec: async () => { asked++; return [{ values: lines.map((l) => { const m = /^#(\d+)=(\w+)\((.*)\)$/s.exec(l); return [Number(m[1]), m[2], m[3]]; }) }]; } });
    const lines = ["#1=IFCBUILDING('a',$,'Hus A',$,$,$,$,$,.ELEMENT.,$,$,$)", "#2=IFCBUILDING('b',$,'Hus B',$,$,$,$,$,.ELEMENT.,$,$,$)", "#3=IFCBUILDINGSTOREY('c',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.)", "#4=IFCBUILDINGSTOREY('d',$,'plan 1',$,$,$,$,$,.ELEMENT.,1.5)", "#5=IFCBUILDINGSTOREY('e',$,'Plan 2',$,$,$,$,$,.ELEMENT.,3.)",
      "#6=IFCRELAGGREGATES('f',$,$,$,#1,(#3,#5))", "#7=IFCRELAGGREGATES('g',$,$,$,#2,(#4))", "#8=IFCRELCONTAINEDINSPATIALSTRUCTURE('h',$,$,$,(#20),#3)", "#9=IFCRELCONTAINEDINSPATIALSTRUCTURE('i',$,$,$,(#22),#4)", "#10=IFCRELAGGREGATES('j',$,$,$,#22,(#23))", "#11=IFCRELCONTAINEDINSPATIALSTRUCTURE('k',$,$,$,(#25),#5)"];
    const facts = { storeys: [{ id: 3, name: 'Plan 1', elevation: 0 }, { id: 5, name: 'Plan 2', elevation: 3 }, { id: 4, name: 'plan 1', elevation: 1.5 }] };
    const got = await names.of(engineOf(lines), facts); assert.deepEqual(got.map((s) => [s.name, s.label, s.guid || '', s.building]), [['Plan 1', 'Plan 1, Hus A', 'c', 1], ['Plan 2', 'Plan 2', '', 1], ['plan 1', 'plan 1, Hus B', 'd', 2]]);
    assert.deepEqual([20, 22, 23, 99].map((id) => [got[0].has(id), got[2].has(id), got[0].elsewhere(id), got[2].elsewhere(id)]), [[true, false, false, true], [false, true, true, false], [false, true, true, false], [true, false, false, false]], 'a part of an assembly lies where the assembly does');
    assert.deepEqual((await names.of(engineOf(lines.map((l) => l.replace('Hus B', 'Hus A'))), facts)).map((s) => s.label), ['Plan 1, Hus A', 'Plan 2', 'plan 1, Hus A (2)']);
    asked = 0; assert.deepEqual((await names.of(engineOf([]), { storeys: facts.storeys.slice(0, 2) })).map((s) => s.label), ['Plan 1', 'Plan 2']); assert.equal(asked, 0, 'a model whose names differ is not read'); assert.deepEqual(await names.of(engineOf([]), null), []);
    return 'ok';
  });

  test('storey names P-1412: each building\'s Plan 1 is a plan of its own, a drawing kept by the name alone is the first\'s, and the drawing in IFC has the storey\'s id', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const store = D.require('data/model-drawings'); const datasets = D.require('data/datasets');
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'par.ifc' }); const wall = (x, y, dx, dy, z = 0) => f.add(`IFCWALL('${f.G()}',$,'V',$,$,#${f.place(x, y, z)},#${f.box(dx, dy, 2.6)},$,$)`);
    f.contain(f.storeys[0], [wall(0, 0, 8, 0.3), wall(0, 6, 8, 0.3)]);
    const shed = f.add(`IFCBUILDING('${f.G()}',$,'Boden',$,$,#${f.place()},$,$,.ELEMENT.,$,$,$)`); f.aggregate(f.site, [shed]); const other = f.add(`IFCBUILDINGSTOREY('${f.G()}',$,'Plan 1',$,$,#${f.place(0, 0, 0.4)},$,$,.ELEMENT.,0.4)`); f.aggregate(shed, [other]); f.contain(other, [wall(20, 0, 3, 0.3, 0.4)]);
    const ds = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Två hus');
    try {
      assert.deepEqual(await store.storeysIn(ds.id), ['Plan 1, Hus', 'Plan 1, Boden']); const got = await sheets.sheetsOf(ds); const plans = got.sheets.slice(0, 2);
      assert.deepEqual(got.drawings.slice(0, 2).map(store.titleOf), ['Hus', 'Boden'].map((x) => `${t('drawing.plan')} Plan 1, ${x}`)); assert.equal(got.sheets.length, 8);
      assert.deepEqual(plans.map((o) => Math.round(o.facts.width * 10) / 10), [8, 3], 'each its own building'); assert.ok(plans[1].site.declaration.join(' ').length && plans[0].ifc.storey !== plans[1].ifc.storey && plans.every((o) => /^.{22}$/.test(o.ifc.storey)), 'the ids: ' + plans.map((o) => o.ifc.storey));
      const old = await sheets.sheetsOf(ds, { drawings: [{ kind: 'plan', storey: 'plan 1' }, { kind: 'plan', storey: 'Källare' }] }); assert.deepEqual(old.sheets.map((o) => Math.round(o.facts.width * 10) / 10), [8]);
      assert.deepEqual((await sheets.listOf(ds, undefined, { nameOf: store.titleOf })).rows.slice(0, 2).map((r) => r[1]), got.drawings.slice(0, 2).map(store.titleOf));
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 120000);
})();
