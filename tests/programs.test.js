// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One IFC file per program, in the way the program writes its own (P-407; tests/fixtures/programs-fixture): each is read whole, with
 * its program, units, names and elements, stands where it should in both IFC engines, and has the health its writer gave it. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { PROGRAMS, file } = D.require('tests/programs-fixture');
  const created = [];
  /** Per program: the elements with a form by name (a part's box in metres), the health's findings, and the program whose advice is given. */
  const WANT = {
    revit: { program: 'Revit', unit: 'mm', health: { H02: 1, H03: 1, H08: 1 }, parts: {
      'Basic Wall:Yttervägg 200:312001': ['IfcWall', [0, 0, 0], [6, 0.2, 2.7]], 'Basic Wall:Yttervägg 200:312002': ['IfcWall', [0, 0, 3], [6, 0.2, 5.7]],
      'Betongpelare:300 x 300:312010': ['IfcColumn', [2, 2, 0], [2.3, 2.3, 2.7]], 'Betongpelare:300 x 300:312011': ['IfcColumn', [4, 2, 0], [4.3, 2.3, 2.7]],
      'Hiss:Standard:312020': ['IfcBuildingElementProxy', [5, 3, 0], [6.5, 4.5, 2.2]] } },
    archicad: { program: 'Archicad', unit: 'm', health: { H02: 1, H10: 1 }, parts: { 'YV-001': ['IfcWall', [0, 0, 0], [5, 0.3, 2.7]], 'YV-002': ['IfcWall', [0, 0, 3], [5, 0.3, 5.7]], '01': ['IfcSpace', [0, 0.3, 0], [5, 4.3, 2.5]] } },
    tekla: { program: 'Tekla', unit: 'mm', health: { H02: 1, H07: 5 }, parts: { PELARE1: ['IfcColumn', [-0.1, -0.095, 0], [0.1, 0.095, 3]], PELARE2: ['IfcColumn', [5.9, -0.095, 0], [6.1, 0.095, 3]],
      BALK1: ['IfcBeam', [0, -0.075, 3], [6, 0.075, 3.3]], PLAT1: ['IfcPlate', [-0.1, -0.1, -0.01], [0.1, 0.1, 0]] } },
    bonsai: { program: '', unit: 'm', health: {}, parts: { 'Vägg': ['IfcWall', [0, 0, 0], [4, 0.2, 2.5]], 'Bjälklag': ['IfcSlab', [0, 0, 2.8], [4, 4, 3]] } },
  };

  for (const program of PROGRAMS) {
    test(`programs: a file as ${program} writes it is read whole, with its program, units, names and forms, in both engines (P-407)`, async (assert) => {
      const want = WANT[program]; const f = file(program); const bytes = new TextEncoder().encode(f.text);
      const ds = await D.require('io/import').run(new File([bytes], program + '.ifc'), { format: 'model' }, null, 'Prov ' + program);
      created.push(ds.id);
      const { model } = await datasets.get(ds.id);
      assert.deepEqual([model.schema, model.application, model.site, model.project, model.units.LENGTHUNIT, model.cut], [f.schema, f.application, 'Tomt på ön', 'Prov ' + program, want.unit, undefined]);
      const { engine } = await datasets.ensureOpen(ds.id);
      const rows = (await engine.exec('select id, typ, namn from data'))[0].values.map((r) => [Number(r[0]), String(r[1]), String(r[2])]);
      const byId = new Map(rows.map((r) => [r[0], r]));
      const names = Object.keys(want.parts);
      assert.deepEqual(names.filter((n) => !rows.some((r) => r[2] === n && r[1] === want.parts[n][0])), [], 'every element by its class and name: ' + JSON.stringify(rows));
      if (program === 'archicad') assert.ok(['Entréplan', 'Övre plan', 'Hjälpplan'].every((n) => f.guids[n]));

      const ifc = D.require('engines/ifc');
      const types = Array.from(new Set(names.map((n) => want.parts[n][0].toUpperCase())));
      for (const which of ['web-ifc', 'ifclite']) {
        const got = {};
        for (const b of await ifc.bodies(bytes.slice(), types, { engine: which })) {
          const at = [0, 1, 2].map((k) => { let low = Infinity; let high = -Infinity; for (let i = k; i < b.pos.length; i += 3) { low = Math.min(low, b.pos[i]); high = Math.max(high, b.pos[i]); } return [low, high]; });
          got[byId.get(b.id)[2]] = at;
        }
        assert.deepEqual(Object.keys(got).sort(), names.slice().sort(), which);
        for (const n of names) for (const k of [0, 1, 2]) assert.ok(Math.abs(got[n][k][0] - want.parts[n][1][k]) < 0.002 && Math.abs(got[n][k][1] - want.parts[n][2][k]) < 0.002, `${which} ${n}: ${JSON.stringify(got[n])}`);
      }

      const health = await D.require('data/ifc-step').health(bytes.slice());
      assert.deepEqual(Object.fromEntries(Object.entries(health.checks).filter(([, c]) => c.count).map(([id, c]) => [id, c.count])), want.health, JSON.stringify(health.checks));
      const { programOf } = await D.ensure(['draw'], () => D.require('analysis/defects'));
      assert.equal(programOf(model.application), want.program);
      return `${rows.length} rows`;
    }, 120000);
  }

  test('programs: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
