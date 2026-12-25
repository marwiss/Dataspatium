// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tool Energi (G8, analysis/energy): the envelope's elements by IsExternal (the occurrence's before its type's) or by
 * being a base slab; U from Pset_*Common.ThermalTransmittance, the occurrence's before its type's; the area from the base
 * quantities, else the plan of the body; Um against BFS 2026:9 and BBR 29 per kind of building, the values for an alteration per
 * part, and an element that does not say whether it is external left out and counted; and the tab in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const energyMod = () => D.ensure(['draw'], () => D.require('analysis/energy'));
  const guid = (n) => ('0Enrg' + String(n).padStart(17, '0'));
  /**
   * An outer wall (U 0.18 on the occurrence over its type's 0.25, NetSideArea 10), an inner wall (IsExternal false), a window
   * (external, U 1.0, Area 2), a door that does not say whether it is external, and a base slab of 4 by 3 m with U 0.15 and no
   * quantities.
   */
  const MODEL = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('energi.ifc','2026-12-20T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + guid(1) + "',$,'Energi',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3,#4));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));',
    "#12=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#9,$,.MODEL_VIEW.,$);", '#14=IFCDIRECTION((0.,0.,1.));',
    "#5=IFCBUILDING('" + guid(5) + "',$,'Hus',$,$,#6,$,$,.ELEMENT.,$,$,$);", '#6=IFCLOCALPLACEMENT($,#10);',
    "#20=IFCBUILDINGSTOREY('" + guid(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT(#6,#10);',
    "#7=IFCRELAGGREGATES('" + guid(7) + "',$,$,$,#1,(#5));", "#8=IFCRELAGGREGATES('" + guid(8) + "',$,$,$,#5,(#20));",
    "#30=IFCWALL('" + guid(30) + "',$,'Yttervägg',$,$,#31,$,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#10);',
    "#32=IFCWALL('" + guid(32) + "',$,'Innervägg',$,$,#31,$,$,.SOLIDWALL.);",
    "#40=IFCWINDOW('" + guid(40) + "',$,'F1',$,$,#31,$,$,1.,2.,.WINDOW.,$,$);",
    "#42=IFCDOOR('" + guid(42) + "',$,'D1',$,$,#31,$,$,2.1,1.,.DOOR.,$,$);",
    "#50=IFCSLAB('" + guid(50) + "',$,'Grund',$,$,#31,#51,$,.BASESLAB.);", '#51=IFCPRODUCTDEFINITIONSHAPE($,$,(#52));',
    "#52=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#53));", '#53=IFCEXTRUDEDAREASOLID(#54,#10,#14,0.3);',
    '#54=IFCRECTANGLEPROFILEDEF(.AREA.,$,#55,4.,3.);', '#55=IFCAXIS2PLACEMENT2D(#56,$);', '#56=IFCCARTESIANPOINT((2.,1.5));',
    "#60=IFCWALLTYPE('" + guid(60) + "',$,'VT',$,$,(#61),$,$,$,.STANDARD.);", "#61=IFCPROPERTYSET('" + guid(61) + "',$,'Pset_WallCommon',$,(#62));",
    "#62=IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.25),$);", "#63=IFCRELDEFINESBYTYPE('" + guid(63) + "',$,$,$,(#30,#32),#60);",
    "#70=IFCPROPERTYSET('" + guid(70) + "',$,'Pset_WallCommon',$,(#71,#72));", "#71=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);",
    "#72=IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.18),$);", "#73=IFCRELDEFINESBYPROPERTIES('" + guid(73) + "',$,$,$,(#30),#70);",
    "#74=IFCELEMENTQUANTITY('" + guid(74) + "',$,'Qto_WallBaseQuantities',$,$,(#75));", "#75=IFCQUANTITYAREA('NetSideArea',$,$,10.,$);", "#76=IFCRELDEFINESBYPROPERTIES('" + guid(76) + "',$,$,$,(#30),#74);",
    "#77=IFCPROPERTYSET('" + guid(77) + "',$,'Pset_WallCommon',$,(#78));", "#78=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.F.),$);", "#79=IFCRELDEFINESBYPROPERTIES('" + guid(79) + "',$,$,$,(#32),#77);",
    "#80=IFCPROPERTYSET('" + guid(80) + "',$,'Pset_WindowCommon',$,(#81,#82));", "#81=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);",
    "#82=IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(1.),$);", "#83=IFCRELDEFINESBYPROPERTIES('" + guid(83) + "',$,$,$,(#40),#80);",
    "#84=IFCELEMENTQUANTITY('" + guid(84) + "',$,'Qto_WindowBaseQuantities',$,$,(#85));", "#85=IFCQUANTITYAREA('Area',$,$,2.,$);", "#86=IFCRELDEFINESBYPROPERTIES('" + guid(86) + "',$,$,$,(#40),#84);",
    "#87=IFCPROPERTYSET('" + guid(87) + "',$,'Pset_SlabCommon',$,(#88));", "#88=IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.15),$);", "#89=IFCRELDEFINESBYPROPERTIES('" + guid(89) + "',$,$,$,(#50),#87);",
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + guid(90) + "',$,$,$,(#30,#32,#40,#42,#50),#20);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  async function imported(made) {
    const meta = await D.require('io/import').run(new File([MODEL], 'energi.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Energihus');
    made.push(meta.id);
    return meta;
  }

  test('energy: a curtain wall that is only the sum of its parts is measured on its panes (P-1905)', async (assert) => {
    const energy = await energyMod(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'rutor.ifc' });
    const wall = (name) => m.add(`IFCCURTAINWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.NOTDEFINED.)`);
    const pane = (place, shape) => m.add(`IFCPLATE('${m.G()}',$,'Ruta',$,$,#${place},${shape},$,.CURTAIN_PANEL.)`);
    const front = wall('Fasad'); const top = wall('Tak'); const lean = wall('Lutande'); const half = wall('Halv'); const told = wall('Angiven'); const all = [front, top, lean, half, told];
    // 2.5 m of glass along a slope of 53 degrees.
    const tilted = m.add(`IFCLOCALPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((9.,0.,0.))')},#${m.add('IFCDIRECTION((0.,-0.8,0.6))')},#${m.add('IFCDIRECTION((1.,0.,0.))')})`)})`);
    m.aggregate(front, [pane(m.place(1, 0, 0), '#' + m.box(1.9, 0.03, 2.6)), pane(m.place(3, 0, 0), '#' + m.box(1.9, 0.03, 2.6))]);
    m.aggregate(top, [pane(m.place(2, 2, 2.6), '#' + m.box(3.9, 3.9, 0.03))]); m.aggregate(lean, [pane(tilted, '#' + m.box(2, 2.5, 0.01))]);
    m.aggregate(half, [pane(m.place(14, 0, 0), '#' + m.box(1, 0.03, 1)), pane(m.place(15, 0, 0), '$')]); m.aggregate(told, [pane(m.place(18, 0, 0), '#' + m.box(1, 0.03, 1))]);
    m.contain(m.storeys[0], all); m.properties(all, 'Pset_CurtainWallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ThermalTransmittance: 'IFCTHERMALTRANSMITTANCEMEASURE(0.9)' });
    m.quantities([told], 'Qto_CurtainWallQuantities', { GrossSideArea: ['AREA', 1.2] });
    const meta = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Rutor');
    try {
      const env = await energy.envelopeOf(meta.id);
      assert.deepEqual(Object.fromEntries(env.elements.map((e) => [e.name, [e.area === null ? null : Math.round(e.area * 10) / 10, e.areaFrom]])), { Fasad: [9.9, 'panes'], Tak: [15.2, 'panes'], Lutande: [5, 'panes'], Halv: [null, ''], Angiven: [1.2, 'GrossSideArea'] },
        'one side of the panes at any slope; nothing where a pane has no body; the model\'s own quantity first');
      const sum = energy.summary(env, 'bfs2026', 'multi'); const row = energy.tableOf(env, sum, 'elements', t).rows.find((r) => r[1] === 'Fasad');
      assert.deepEqual([row[5], row[7], sum.withoutArea, sum.verdict], [t('energy.from.panes'), 8.89, 1, 'incomplete'], 'the table says where the area comes from, and the wall that is not measured keeps the whole open');
    } finally { await D.require('data/datasets').remove(meta.id, { permanent: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('energy: the envelope by IsExternal and kind, U and area from the model, Um against BFS 2026:9 and BBR 29 (G8)', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const energy = await energyMod();
      assert.deepEqual([energy.partOf('IfcWall', ''), energy.partOf('IfcSlab', 'ROOF'), energy.partOf('IfcSlab', 'BASESLAB'), energy.partOf('IfcBeam', '')], ['wall', 'roof', 'floor', ''], 'the parts by class');
      const meta = await imported(made);
      const env = await energy.envelopeOf(meta.id);
      const by = (name) => env.elements.find((e) => e.name === name);
      assert.deepEqual(env.elements.map((e) => e.name).sort(), ['F1', 'Grund', 'Yttervägg'], 'the outer wall, the window and the base slab; not the inner wall');
      assert.equal(env.unknown, 1, 'the door that does not say');
      assert.deepEqual([by('Yttervägg').u, by('Yttervägg').area, by('Yttervägg').areaFrom, by('Yttervägg').external], [0.18, 10, 'NetSideArea', 'property'], 'the occurrence\'s U over its type\'s');
      assert.deepEqual([by('Grund').u, Math.round(by('Grund').area * 100) / 100, by('Grund').areaFrom, by('Grund').external], [0.15, 12, 'geometry', 'kind'], 'the base slab measured on its body');
      const open = energy.summary(env, 'bfs2026', 'multi');
      assert.deepEqual([open.verdict, open.missing], ['open', ['bridges', 'unknown']], 'below the limit, but not tried without the thermal bridges and the door that does not say');
      const told = { elements: env.elements, unknown: 0 };
      const cold = energy.summary(told, 'bfs2026', 'multi', 2.4);
      assert.deepEqual([Math.round(cold.um * 1000) / 1000, cold.verdict], [0.333, 'pass'], 'the thermal bridges count: (5.6 + 2.4) / 24');
      assert.equal(energy.summary(told, 'bfs2026', 'multi', 24).verdict, 'fail', 'and can take it over the limit');
      assert.equal(energy.tableOf(told, cold, 'parts', t).rows.length, 5, 'a row of their own');
      const sum = energy.summary(told, 'bfs2026', 'multi', 0);
      assert.deepEqual([Math.round(sum.area * 100) / 100, Math.round(sum.ua * 100) / 100, Math.round(sum.um * 1000) / 1000, sum.limit, sum.verdict], [24, 5.6, 0.233, 0.4, 'pass'], 'Um 5.6 / 24 against 0.40');
      assert.deepEqual(sum.parts.map((p) => [p.part, p.alter, p.alterOk]), [['wall', 0.18, true], ['window', 1.1, true], ['floor', 0.15, true]], 'tabell 6 per part');
      assert.equal(energy.summary(env, 'bbr29', 'multi').parts.find((p) => p.part === 'window').alter, 1.2, 'BBR 9:92 for a window');
      assert.deepEqual([energy.summary(env, 'bfs2026', 'small').verdict, energy.summary(env, 'bbr29', 'small').limit], ['none', 0.33], 'no Um for at most 50 m² in BFS 2026:9, 0.33 in BBR 29');
      const strict = energy.summary({ elements: env.elements.map((e) => Object.assign({}, e, { u: e.part === 'window' ? 4 : e.u })), unknown: 0 }, 'bfs2026', 'house1');
      assert.deepEqual([strict.verdict, strict.parts.find((p) => p.part === 'window').alterOk], ['fail', false], 'a poor window fails both');
      const missing = energy.summary({ elements: env.elements.map((e) => Object.assign({}, e, { u: e.part === 'floor' ? null : e.u })), unknown: 0 }, 'bfs2026', 'multi');
      assert.deepEqual([missing.verdict, missing.withoutU], ['incomplete', 1], 'a part without U leaves it untried');
      const bare = energy.summary({ elements: env.elements.map((e) => Object.assign({}, e, { u: null })), unknown: 0 }, 'bfs2026', 'multi');
      assert.ok(energy.tableOf(env, bare, 'parts', t).rows.every((r) => r[4] === null), 'without a U-value the loss is unknown, not nought');
      const tb = energy.tableOf(env, sum, 'parts', t);
      assert.deepEqual(tb.rows[tb.rows.length - 1].slice(0, 7), [t('energy.total'), 3, 24, 0.233, 5.6, 0, 0.4], 'the envelope\'s row');
      assert.equal(energy.tableOf(env, sum, 'elements', t).rows.length, 3, 'one row per element');
    } finally {
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('energy: no country says that a part passes while an element of it has no U-value, and it is named (J166)', async (assert) => {
    const energy = await energyMod(); const checks = D.require('analysis/part-checks'); const cases = D.require('data/part-cases'); const country = D.require('data/country'); const before = country.choice();
    const e = (id, name, part, area, u) => ({ id, name, part, area, u, areaFrom: 'NetSideArea', cls: 'IFCWALL', storey: '' });
    const walls = [1, 2, 3, 4].map((i) => e(i, 'Yttervägg', 'wall', 8, 0.05)).concat(e(5, 'Yttervägg', 'wall', 8, null));
    const n = (v) => String(v); const wall = t('energy.part.wall'); const window = t('energy.part.window');
    try {
      for (const code of ['SE', 'NO', 'FI', 'AX', 'DK', 'FO', 'IS', 'GL', 'DE']) {
        await country.set(code);
        const of = (elements) => { const env = { elements, unknown: 0 }; const pick = cases.pick(''); const sum = energy.summary(env, 'bfs2026', 'multi', 0, ''); return { sum, rows: energy.tableOf(env, sum, 'parts', t).rows, note: checks.extra(env, sum, energy.ruled() ? null : pick || {}, code, 100, t, n).note }; };
        const x = of(walls.concat(e(9, 'F1', 'window', 2, 0.5)));
        if (x.sum.parts[0].alter === null) { assert.equal(x.rows[0][7], '', code + ': nothing to hold it to'); continue; }
        assert.deepEqual([x.rows[0][7], x.sum.parts[0].alterOk, x.rows[0][5]], [t('energy.open'), null, 1], code + ': the walls are not said to pass');
        assert.ok(!x.note.includes(t('energy.x.fine', { what: `${wall}, ${window}` })), code + ': ' + x.note);
        assert.ok(x.note.includes(t('energy.x.lacks.u', { what: wall, n: '1', count: '5', names: 'Yttervägg #5' })), code + ' names the wall: ' + x.note);
        assert.ok(x.note.includes(t('energy.x.lacks.rest', { known: '32', area: '40' })), code + ' says what U and U·A rest on: ' + x.note);
        // One that is over the limit is not met, whatever the others lack; a U-value counts also where the area is missing.
        assert.equal(of([e(1, 'A', 'wall', 8, 3), e(2, 'B', 'wall', 8, null)]).rows[0][7], t('energy.notok'), code + ': over is over');
        const bare = of([e(1, 'A', 'wall', 8, 0.05), e(2, 'B', 'wall', null, 3)]); assert.deepEqual([bare.rows[0][7], bare.note.includes(t('energy.x.lacks.area', { what: wall, n: '1', count: '2', names: 'B' }))], [t('energy.notok'), true], code + ': a poor wall without an area');
        assert.equal(of(walls.slice(0, 4)).rows[0][7], t('energy.ok'), code + ': with all told it passes');
      }
    } finally { await country.set(before); }
    return 'ok';
  });

  test('energy: the tab Energi in Analysera with its rules, building and view (G8)', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imported(made);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'in the store');
      shell.store.set({ selectedId: meta.id, openModelTool: { datasetId: meta.id, tool: 'energy' } });
      shell.activate('analysera');
      await waitFor(() => root.querySelector('[data-model-result="energy"] dm-table'), 30000, 'the table per part');
      assert.ok(root.textContent.includes(t('energy.caveat')), 'the estimate said');
      assert.ok(root.querySelector('[data-energy-bridges]'), 'the thermal bridges to write');
      assert.ok(root.textContent.includes(t('energy.unknown', { n: 1 })), 'the door that does not say');
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-energy-by]'), 5000, 'Visa'));
      pick.value = 'elements'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => { const tb = /** @type {any} */ (root.querySelector('[data-model-result="energy"] dm-table')); return tb && tb.columns.some((x) => x.key === 'yttre_ur'); }, 30000, 'per element');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();
