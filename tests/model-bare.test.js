// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of IFC files without building elements (P-734): a schedule, costs or a site alone is a model dataset where Tidplan and
 * Kostnader work and 3D says that there is nothing to draw; a file with only a project is still refused. A model whose only body the
 * IFC engine cannot draw says that instead, with the way to IfcOpenShell (P-186).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const guid = (n) => ('0Bare' + String(n).padStart(17, '0')).slice(0, 22);
  const PROJECT = ['#1=IFCCARTESIANPOINT((0.,0.,0.));', '#2=IFCAXIS2PLACEMENT3D(#1,$,$);', "#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#2,$);", '#4=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    '#5=IFCUNITASSIGNMENT((#4));', `#6=IFCPROJECT('${guid(6)}',$,'Bara tid',$,$,$,$,(#3),#5);`];
  const file = (lines, name) => new File([['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", `FILE_NAME('${name}','2026-12-23T12:00:00',(''),(''),'','','');`,
    "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...PROJECT, ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n')], name);
  const TIME = [`#20=IFCWORKSCHEDULE('${guid(20)}',$,'Tidplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
    `#21=IFCTASK('${guid(21)}',$,'Formning',$,$,'A1',$,$,$,.F.,$,#31,.CONSTRUCTION.);`, `#22=IFCTASK('${guid(22)}',$,'Gjutning',$,$,'A2',$,$,$,.F.,$,#32,.CONSTRUCTION.);`,
    "#31=IFCTASKTIME($,$,$,$,$,'2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#32=IFCTASKTIME($,$,$,$,$,'2026-01-12T07:00:00','2026-01-16T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
    `#40=IFCRELASSIGNSTOCONTROL('${guid(40)}',$,$,$,(#21,#22),$,#20);`];
  const COST = [`#50=IFCCOSTSCHEDULE('${guid(50)}',$,'Kalkyl',$,$,$,$,$,$,.BUDGET.);`, "#51=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(1500.),$,$,$,$,$,$,$);", `#52=IFCCOSTITEM('${guid(52)}',$,'Grund',$,$,'1',$,(#51),$);`,
    `#53=IFCRELASSIGNSTOCONTROL('${guid(53)}',$,$,$,(#52),$,#50);`];
  const take = (lines, name) => D.require('io/import').run(file(lines, name), { format: 'model' }, null, name.replace('.ifc', ''));

  test('IFC without elements: what else the file holds decides, and only a file with nothing is refused (P-734)', async (assert) => {
    const { hasOther } = D.require('data/model');
    const of = (...names) => hasOther({ types: names.map((name) => ({ name, count: 1 })) });
    for (const name of ['IfcTask', 'IfcCostItem', 'IfcSite', 'IfcBuildingStorey', 'IfcWallType', 'IfcCrewResource', 'IfcDistributionSystem', 'IfcProjectLibrary', 'IfcClassificationReference']) assert.ok(of('IfcProject', name), name);
    assert.ok(!of('IfcProject', 'IfcPropertySet', 'IfcSurfaceStyle', 'IfcCoordinateReferenceSystem', 'IfcUnitAssignment', 'IfcMaterial', 'IfcRelAggregates', 'IfcRelDefinesByType', 'IfcRelAssignsToResource'), 'a project with its units is nothing');
    const datasets = D.require('data/datasets'); const made = [];
    try {
      const site = await take([`#7=IFCSITE('${guid(7)}',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);`, `#8=IFCRELAGGREGATES('${guid(8)}',$,$,$,#6,(#7));`], 'tomt.ifc'); made.push(site.id);
      assert.deepEqual([site.kind, site.rowCount, site.model.site], ['model', 0, 'Tomt'], 'only a site, without a placement');
      let refused = ''; try { made.push((await take([], 'tom.ifc')).id); } catch (err) { refused = String((err && err.message) || err); }
      assert.equal(refused, D.t('model.err.noelements'));
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('IFC with a body the engine cannot draw: 3D names it and offers IfcOpenShell (P-186)', async (assert) => {
    const datasets = D.require('data/datasets'); let ds = null;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // The body's profile (#99999) is not in the file.
      ds = await take(['#60=IFCLOCALPLACEMENT($,#2);', '#61=IFCDIRECTION((0.,0.,1.));', '#62=IFCEXTRUDEDAREASOLID(#99999,#2,#61,3.);', "#63=IFCSHAPEREPRESENTATION(#3,'Body','SweptSolid',(#62));", '#64=IFCPRODUCTDEFINITIONSHAPE($,$,(#63));',
        `#65=IFCCOLUMN('${guid(65)}',$,'Pelare',$,$,#60,#64,$,$);`], 'pelare.ifc');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      await waitFor(() => q('[data-model-nothing]'), 60000, 'the line over the empty view');
      assert.ok(q('[data-model-nothing]').textContent.includes(D.t('model.geometry.missed', { n: 1 }) + ' Pelare'), q('[data-model-nothing]').textContent);
      assert.ok(q('[data-model-nothing-open="ifcopenshell"]'), 'with the way to IfcOpenShell');
      assert.equal(D.require('viz/model-draw').geometryOf(ds.id), 'engine', 'which starts only when it is chosen');
      const note = await waitFor(() => q('[data-model-geometry-failed]'), 5000, 'the note under Geometri');
      assert.ok(note.textContent.includes('Pelare'), 'by its name (G542): ' + note.textContent);
      shell.activate('hantera');
    } finally { root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('IFC with one body the engine cannot draw among others: the view says which, marks it and has the way to IfcOpenShell (G542)', async (assert) => {
    const datasets = D.require('data/datasets'); let ds = null; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const column = (n, profile, name) => [`#${n}=IFCEXTRUDEDAREASOLID(#${profile},#2,#61,3.);`, `#${n + 1}=IFCSHAPEREPRESENTATION(#3,'Body','SweptSolid',(#${n}));`, `#${n + 2}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 1}));`, `#${n + 3}=IFCCOLUMN('${guid(n + 3)}',$,'${name}',$,$,#60,#${n + 2},$,$);`];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      ds = await take(['#60=IFCLOCALPLACEMENT($,#2);', '#61=IFCDIRECTION((0.,0.,1.));', '#66=IFCCARTESIANPOINT((0.,0.));', '#67=IFCAXIS2PLACEMENT2D(#66,$);', '#68=IFCRECTANGLEPROFILEDEF(.AREA.,$,#67,0.3,0.3);', ...column(70, 68, 'Hel pelare'), ...column(80, 99999, 'Trasig pelare')], 'pelare2.ifc');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('bearbeta');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const line = await waitFor(() => q('[data-model-missed]'), 60000, 'the line in the view');
      assert.ok(line.textContent.includes('Trasig pelare') && !line.textContent.includes('Hel pelare') && !line.textContent.includes('#83'), line.textContent); assert.ok(!q('[data-model-nothing]'), 'the rest is drawn');
      assert.ok(line.querySelector('[data-model-missed-thorough]'), 'the way to IfcOpenShell'); assert.equal(D.require('viz/model-draw').geometryOf(ds.id), 'engine');
      assert.ok(!shell.store.get().markedRow); line.querySelector('[data-model-missed-mark] button').click(); await waitFor(() => shell.store.get().markedRow, 8000, 'the broken one marked');
      line.querySelector('[data-model-missed-hide] button').click(); assert.ok(!q('[data-model-missed]') && !q('[data-model-missed-note]'), 'put away');
      shell.activate('hantera');
    } finally { root.remove(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('IFC without elements: Tidplan and Kostnader work, and 3D says that there is nothing to draw (P-734)', async (assert) => {
    const datasets = D.require('data/datasets'); let ds = null;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      ds = await take(TIME.concat(COST), 'tidplan.ifc');
      assert.deepEqual([ds.kind, ds.rowCount], ['model', 0]);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      await waitFor(() => q('[data-model-nothing]'), 60000, 'the line that says why the view is empty');
      assert.ok(q('[data-model-nothing]').textContent.includes(D.t('model.nothing')));
      q('[data-model-nothing-open="schedule4d"]').click();
      await waitFor(() => { const x = q('[data-schedule4d]'); return x && x.textContent.includes('Gjutning'); }, 60000, 'the tasks');
      q('[data-model-nothing-open="costs5d"]').click();
      await waitFor(() => { const x = q('[data-costs5d]'); return x && x.textContent.includes('Grund'); }, 60000, 'the cost items');
      assert.equal(q('[data-costs5d-total]').getAttribute('data-costs5d-total'), '1500');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
