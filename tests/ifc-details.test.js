// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's tables do not hold (P-82, P-83): the line of an IfcAlignment computed from its design parameters (data/alignment,
 * the transition curves held against their own properties and a value of buildingSMART's railway room test set), and alignments,
 * presentation layers and space boundaries read (data/ifc-details) and shown in the model view (ui/bearbeta/detail-sections, the layers
 * in ui/bearbeta/model-layers).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const section = async () => (await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/detail-sections')), D.require('data/alignment'));

  test('alignment: straight, arc and transition curves in plan, gradients and arcs in profile', async (assert) => {
    const al = await section();
    const g = (type, k0, k1, length = 100) => ({ x: 0, y: 0, direction: 0, k0, k1, length, type });
    const arc = al.inPlan(g('CIRCULARARC', 0.01, 0.01, 50 * Math.PI), 50 * Math.PI);
    assert.ok(near(arc.x, 100) && near(arc.y, 100) && near(arc.heading, Math.PI / 2), 'a quarter to the left with the radius 100');
    for (const type of ['CLOTHOID', 'BLOSSCURVE', 'COSINECURVE', 'SINECURVE', 'HELMERTCURVE', 'VIENNESEBEND', 'CUBIC']) {
      const end = al.inPlan(g(type, 0, 1 / 300), 100);
      assert.ok(near(end.heading, 100 / 600, 1e-9), `${type} turns half of what its arc would: ${end.heading}`);
    }
    // The Bloss curve from radius -1000 to -300 over 100 m of buildingSMART's railway room alignment test set, 20 m in.
    const bloss = al.inPlan(g('BLOSSCURVE', -1 / 1000, -1 / 300), 20);
    assert.ok(near(bloss.x, 19.9985256662, 1e-6) && near(bloss.y, -0.2085787884, 1e-6), JSON.stringify(bloss));
    const v = (type, g0, g1) => ({ height: 10, length: 100, g0, g1, type });
    assert.ok(near(al.inProfile(v('CONSTANTGRADIENT', 0.02, 0.02), 50).height, 11));
    assert.ok(near(al.inProfile(v('PARABOLICARC', -0.5, -1), 100).height, -65) && near(al.inProfile(v('PARABOLICARC', -0.5, -1), 100).gradient, -1));
    const round = al.inProfile(v('CIRCULARARC', -0.5, -1), 100);
    assert.ok(near(round.height, -62.0759220056, 1e-6) && near(round.gradient, -1, 1e-9), 'the arc of the same test set: ' + round.height);
    assert.deepEqual([0, 7, 1250.5, 12000, -20].map((x) => al.stationText(x, (y) => String(y).replace('.', ','))), ['0/000', '0/007', '1/250,5', '12/000', '−0/020']);
    assert.deepEqual([24.997, 999.999, -24.997, 24.99].map((x) => al.stationText(x, (y) => y.toFixed(2).replace('.', ','))), ['0/025', '1/000', '−0/025', '0/024,99'], 'a part that rounds up is the next metre');
    assert.deepEqual([al.markStep(100), al.markStep(2900), al.markStep(1e6)], [10, 100, 10000]);
  });

  /** A road's line: 100 m straight east, a quarter to the left with the radius 100, stations from 1/000, a profile over it all. */
  function road() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    const at = (x, y) => m.add(`IFCCARTESIANPOINT((${x.toFixed(3)},${y.toFixed(3)}))`); const L = 50 * Math.PI;
    const segment = (params) => m.add(`IFCALIGNMENTSEGMENT('${m.G()}',$,$,$,$,$,$,#${params})`);
    const nest = (whole, parts) => m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${whole},(${parts.map((p) => '#' + p).join(',')}))`);
    const line = m.add(`IFCALIGNMENT('${m.G()}',$,'Storgatan',$,$,#${m.place(10, 20, 5)},$,$)`);
    const plan = m.add(`IFCALIGNMENTHORIZONTAL('${m.G()}',$,$,$,$,$,$)`); const profile = m.add(`IFCALIGNMENTVERTICAL('${m.G()}',$,$,$,$,$,$)`);
    nest(plan, [segment(m.add(`IFCALIGNMENTHORIZONTALSEGMENT($,$,#${at(0, 0)},0.,0.,0.,100.,$,.LINE.)`)), segment(m.add(`IFCALIGNMENTHORIZONTALSEGMENT($,$,#${at(100, 0)},0.,100.,100.,${L},$,.CIRCULARARC.)`))]);
    nest(profile, [segment(m.add('IFCALIGNMENTVERTICALSEGMENT($,$,0.,100.,1.,0.02,0.02,$,.CONSTANTGRADIENT.)')), segment(m.add(`IFCALIGNMENTVERTICALSEGMENT($,$,100.,${L},3.,0.02,0.,$,.PARABOLICARC.)`))]);
    const start = m.add(`IFCREFERENT('${m.G()}',$,'Start',$,$,#${m.add(`IFCLINEARPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENTLINEAR(#${m.add('IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(0.),$,$,$,$)')},$,$)`)},$)`)},$,.STATION.)`);
    m.properties([start], 'Pset_Stationing', { Station: 'IFCLENGTHMEASURE(1000.)' });
    nest(line, [plan, profile, start]);
    const wall = m.add(`IFCWALL('${m.G()}',$,'Mur',$,$,#${m.place(10, 30, 0)},#${m.box(4, 0.2, 3)},$,$)`);
    m.contain(m.storeys[0], [wall]);
    return { m, line, wall, L, text: m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))") };
  }

  test('alignment: read from the file with its placement and stations, as points and as a table (P-82)', async (assert) => {
    const al = await section(); const x = road(); const bytes = new TextEncoder().encode(x.text);
    const got = await D.require('data/ifc-step').details('alignments', 'prov-vag', async () => bytes);
    assert.equal(got.alignments.length, 1);
    const line = al.lineOf(got.alignments[0]);
    assert.ok(near(line.length, 100 + x.L) && line.gap < 1e-9, 'two segments that meet: ' + line.length);
    const end = line.at(line.length); const mid = line.at(50);
    assert.ok(near(mid.x, 60) && near(mid.y, 20) && near(mid.z, 7) && mid.station === 1050 && mid.radius === null, 'placed, on the straight: ' + JSON.stringify(mid));
    assert.ok(near(end.x, 210, 1e-4) && near(end.y, 120, 1e-4) && near(end.radius, 100) && near(end.gradient, 0), 'the arc\'s end: ' + JSON.stringify(end));
    const rows = al.rowsOf('Storgatan', line, 50, (y) => y, String);
    assert.deepEqual(rows[1].slice(0, 7), ['Storgatan', '1/050', 1050, 50, 60, 20, 7]);
    assert.ok(rows.some((r) => r[3] === 100) && rows[rows.length - 1][8] === 100, 'a row where the elements meet');
    assert.deepEqual(al.marksOf(line).slice(0, 2).map((p) => p.station), [1000, 1010]);
  }, 30000);

  test('alignment: what stands along a line is drawn in the storey where the file says, not at the origin (G254)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'langs.ifc' });
    const along = m.add(`IFCLINEARPLACEMENT($,#${m.add(`IFCAXIS2PLACEMENTLINEAR(#${m.add('IFCPOINTBYDISTANCEEXPRESSION(IFCLENGTHMEASURE(3.),$,$,$,$)')},$,$)`)},#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((11.,4.5,0.))')},$,$)`)})`);
    const post = m.add(`IFCMEMBER('${m.G()}',$,'Stolpe',$,$,#${along},#${m.box(0.4, 0.4, 2)},$,$)`);
    m.contain(m.storeys[0], [post]);
    const { storeys } = await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")));
    const drawn = storeys.flatMap((/** @type {any} */ st) => st.outlines).find((/** @type {any} */ o) => o.id === post);
    assert.ok(drawn, 'drawn');
    const xs = drawn.rings[0].map((/** @type {number[]} */ p) => p[0]); const ys = drawn.rings[0].map((/** @type {number[]} */ p) => p[1]);
    assert.ok(Math.min(...xs) > 10.5 && Math.max(...xs) < 11.5 && Math.min(...ys) > 4 && Math.max(...ys) < 5, 'by the point on the line: ' + JSON.stringify(drawn.rings[0]));
  }, 30000);

  /** A room of 4 by 3 m with a wall and a door-less opening to the outside, and two layers: the wall on one, the slab on both. */
  function house() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'granser.ifc' });
    const shape = (dx, dy, dz) => m.box(dx, dy, dz);
    const forms = [shape(4, 0.2, 3), shape(4, 3, 0.2)];
    const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(0, 0, 0)},#${forms[0]},$,$)`); const slab = m.add(`IFCSLAB('${m.G()}',$,'Golv',$,$,#${m.place(0, 1.5, 0)},#${forms[1]},$,.FLOOR.)`);
    m.contain(m.storeys[0], [wall, slab]);
    const room = m.add(`IFCSPACE('${m.G()}',$,'101',$,$,#${m.place(10, 0, 0)},$,'Kök',.ELEMENT.,.INTERNAL.,$)`);
    m.aggregate(m.storeys[0], [room]);
    // The wall's face: a plane upright along x, four by three metres with a hole of one square metre.
    const p2 = (x, y) => m.add(`IFCCARTESIANPOINT((${x.toFixed(2)},${y.toFixed(2)}))`); const ring = (pts) => m.add(`IFCPOLYLINE((${pts.concat([pts[0]]).map((p) => '#' + p2(p[0], p[1])).join(',')}))`);
    const frame = m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},#${m.add('IFCDIRECTION((0.,-1.,0.))')},#${m.add('IFCDIRECTION((1.,0.,0.))')})`);
    const face = m.add(`IFCCURVEBOUNDEDPLANE(#${m.add(`IFCPLANE(#${frame})`)},#${ring([[0, 0], [4, 0], [4, 3], [0, 3]])},(#${ring([[1, 1], [2, 1], [2, 2], [1, 2]])}))`);
    const bound = (element, geometry, side, more) => m.add(`IFCRELSPACEBOUNDARY2NDLEVEL('${m.G()}',$,'2ndLevel','${more}',#${room},#${element},${geometry ? '#' + m.add(`IFCCONNECTIONSURFACEGEOMETRY(#${geometry},$)`) : '$'},.PHYSICAL.,.${side}.,$,$)`);
    const bounds = [bound(wall, face, 'EXTERNAL', '2a'), bound(slab, null, 'INTERNAL', '2b')];
    /** The shape representation of a product's form. */
    const rep = (form) => { const text = m.text().split('\n').find((l) => l.startsWith(`#${form}=`)); return /\(#(\d+)\)\)/.exec(text || '')[1]; };
    const layers = [m.add(`IFCPRESENTATIONLAYERASSIGNMENT('A-VÄGG','Väggar',(#${rep(forms[0])},#${rep(forms[1])}),$)`), m.add(`IFCPRESENTATIONLAYERWITHSTYLE('A-GOLV',$,(#${rep(forms[1])}),$,.F.,.F.,.F.,())`)];
    return { m, wall, slab, room, bounds, layers };
  }

  test('space boundaries of the second level and presentation layers are read with their areas, places and elements (P-83)', async (assert) => {
    const x = house(); const bytes = new TextEncoder().encode(x.m.text()); const step = D.require('data/ifc-step'); const from = async () => bytes;
    const { bounds } = await step.details('bounds', 'prov-hus', from, x.room);
    assert.deepEqual(bounds.map((b) => [b.id, b.level, b.type, b.side, b.element.id, b.area]), [[x.bounds[0], 2, '2a', 'EXTERNAL', x.wall, 11], [x.bounds[1], 2, '2b', 'INTERNAL', x.slab, null]]);
    assert.deepEqual([bounds[0].rings.length, bounds[0].rings[0]], [2, [[10, 0, 0], [14, 0, 0], [14, 0, 3], [10, 0, 3]]], 'placed with the room');
    assert.deepEqual((await step.details('bounds', 'prov-hus', from, x.wall)).bounds.map((b) => b.space.name), ['101'], 'from the wall\'s side the room');
    const { layers } = await step.details('layers', 'prov-hus', from);
    assert.deepEqual(layers.map((l) => [l.name, l.on, l.elements.slice().sort((a, b) => a - b)]), [['A-VÄGG', null, [x.wall, x.slab]], ['A-GOLV', false, [x.slab]]]);
  }, 30000);

  test('Linjeföring and Rumsgränser: Ändra linjen gives the line chosen, Skriv nivå 2 the step for every room, and a view that only shows has neither (P-82, P-83)', async (assert) => {
    const { t } = D.require('ui/i18n'); await section(); const x = road(); const y = house(); const calls = /** @type {any[]} */ ([]);
    const of = (text, key, element, more) => D.require('ui/bearbeta/detail-sections').create(Object.assign({ source: () => ({ key, bytes: async () => new TextEncoder().encode(text) }), element: () => element, handle: () => null, redraw() {}, select() {}, dataset: () => null, saved() {}, failed() {} }, more));
    const own = { edit: (a) => calls.push(['edit', a.name, a.id]), write: (tool, args) => calls.push([tool, args]) };
    const press = (el, sel) => { const b = el.querySelector(sel); assert.ok(b && (b.getAttribute('title') || b.querySelector('[data-tip]')), sel + ' has a tip'); (b.querySelector('button') || b).click(); };
    const host = document.createElement('div'); document.body.appendChild(host);
    try {
      const lines = of(x.text, 'prov-knapp-vag', null, own); host.appendChild(lines.parts.alignments.el); await lines.sync('alignments');
      press(lines.parts.alignments.el, '[data-align-edit]');
      const rooms = of(y.m.text(), 'prov-knapp-hus', y.room, own); host.appendChild(rooms.parts.bounds.el); await rooms.sync('bounds');
      press(rooms.parts.bounds.el, '[data-bounds-write="2"]');
      assert.deepEqual(calls, [['edit', 'Storgatan', x.line], ['compute_space_boundaries', { spaces: null, level: 2 }]]);
      assert.ok(rooms.parts.bounds.el.textContent.includes(t('bounds.write')) || rooms.parts.bounds.el.querySelector(`[label="${t('bounds.write')}"]`), 'named');
      // A room without boundaries can have them written too.
      const bare = of(y.m.text(), 'prov-knapp-hus', 1, own); host.appendChild(bare.parts.bounds.el); await bare.sync('bounds');
      assert.ok(bare.parts.bounds.el.querySelector('[data-bounds-none]') && bare.parts.bounds.el.querySelector('[data-bounds-write="2"]'));
      const shown = of(x.text, 'prov-knapp-vag', null); host.appendChild(shown.parts.alignments.el); await shown.sync('alignments');
      assert.ok(shown.parts.alignments.el.querySelector('[data-align-save]') && !shown.parts.alignments.el.querySelector('[data-align-edit]'));
    } finally { host.remove(); }
  }, 30000);

  test('ui: the model view shows an alignment with its stations and saves its table, and layers and boundaries of a building (P-82, P-83)', async (assert) => {
    const datasets = D.require('data/datasets'); const imports = D.require('io/import'); const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const show = async (file, name) => {
        const meta = await imports.run(file, { format: 'model' }, null, name); made.push(meta.id);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
        const old = root.querySelector('.dm-model-canvas');
        shell.store.set({ selectedId: meta.id }); shell.activate('rita');
        return waitFor(() => { const c = root.querySelector('.dm-model-canvas'); return c && c !== old && c; }, 30000, 'the drawing');
      };
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const press = (sel) => { const b = q(sel); (b.querySelector('button') || b).click(); };
      const toggle = (el, on) => { el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
      let canvas = await show(new File([road().text], 'vag.ifc', { type: 'application/octet-stream' }), 'Väg');
      await waitFor(() => q('[data-align-facts]'), 15000, 'Linjeföring read by itself');
      assert.ok(/1\/000 – 1\/257/.test(q('[data-align-facts]').textContent), q('[data-align-facts]').textContent);
      await waitFor(() => canvas.getAttribute('data-model-grids') === '1', 8000, 'the line in the view');
      assert.ok(Array.from(root.querySelectorAll('.dm-model-grid-tag')).some((e) => e.textContent === '1/100'), 'with its stations');
      // Ändra linjen opens the dialog with the file's line, and Cancel leaves it as it is.
      press('[data-align-edit]');
      const dlg = /** @type {any} */ (await waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((d) => d.querySelector('[data-line-field="name"]')), 20000, 'the line in its dialog'));
      assert.deepEqual([dlg.querySelector('[data-line-field="name"]').value, dlg.querySelectorAll('[data-line-cell^="plan.length."]').length], ['Storgatan', 2]);
      dlg.querySelector('.dm-dialog-actions dm-button button').click();
      await waitFor(() => !dlg.isConnected || !dlg.open, 5000, 'the dialog closed');
      press('[data-align-top]');
      toggle(q('[data-align-show]'), false);
      assert.equal(canvas.getAttribute('data-model-grids'), '0', 'and out of it');
      toggle(q('[data-align-show]'), true);
      // The line in 2D too, round, and Visa linjen moves the plan there (G254).
      const tabTo = (/** @type {string} */ id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
      tabTo('model:2d');
      const plan = await waitFor(() => { const el = q('[data-model-plan] .dm-model-plan-map'); return el && el._dmStorey && el._dmStorey.routesDrawn() === 1 && el._dmStorey; }, 30000, 'the line in the plan');
      const far = plan.map.getView(); far.setCenter([5000, 5000]); press('[data-align-fit]');
      const at = far.getCenter(); assert.ok(Math.abs(at[0] - 110) < 60 && Math.abs(at[1] - 70) < 60, 'the plan on the line: ' + JSON.stringify(at));
      // Among an analysis model's supports, which are as chosen, the view goes to the line all the same (G423).
      plan.setRoutes([[5000, 5000], [5010, 5000], [5000, 5010]].map((p) => ({ chosen: true, pts: [p, [p[0] + 0.3, p[1]]] })).concat([{ chosen: true, pts: [[0, 0], [200, 100]] }]));
      press('[data-align-fit]'); const mid = far.getCenter(); assert.ok(Math.abs(mid[0] - 110) < 60 && Math.abs(mid[1] - 70) < 60, 'the line, not the supports: ' + JSON.stringify(mid));
      toggle(q('[data-align-show]'), false); assert.equal(plan.routesDrawn(), 0, 'and out of the plan'); toggle(q('[data-align-show]'), true);
      tabTo('model:3d');
      const before = shell.store.get().datasets.length; const stood = shell.store.get().selectedId;
      press('[data-align-save]');
      const table = await waitFor(() => shell.store.get().datasets.length > before && shell.store.get().datasets.find((d) => /Storgatan/.test(d.name)), 10000, 'the table');
      made.push(table.id);
      assert.equal(shell.store.get().selectedId, stood, 'and the model stays in view (G424)');
      assert.ok((await datasets.query(table.id)).length > 10);
      assert.equal((await D.require('viz/charts').list()).filter((c) => c.datasetId === table.id).length, 1, 'with a chart of the profile');
      // In Rita, which cannot draw in a table, whatever is made out of the model leaves it in view (G427); a table read in is shown.
      const was = shell.store.get().mode; await shell.activate('rita');
      const table1 = async (/** @type {any} */ source) => { const d = await datasets.create({ name: 'Ur modellen', columns: [{ name: 'a', type: 'number' }], rows: [[1]], source }); made.push(d.id); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ y) => y.id === d.id), 5000, 'listed'); await new Promise((r) => setTimeout(r, 200)); return d.id; };
      await table1({ kind: 'derived' }); assert.equal(shell.store.get().selectedId, stood, 'the model stays');
      const read = await table1({ kind: 'file' }); assert.equal(shell.store.get().selectedId, read, 'and what is read in is chosen');
      shell.store.set({ selectedId: stood }); await shell.activate(was);

      // A line in space of its own (P-2172), which the view draws once the plans are read.
      const x = house(); const spot = (/** @type {string} */ p) => '#' + x.m.add(`IFCCARTESIANPOINT((${p}))`); const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(x.m.text())[1];
      x.m.contain(x.m.site, [x.m.add(`IFCANNOTATION('${x.m.G()}',$,'Dragning',$,$,#${x.m.place(0, 0, 0)},#${x.m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${x.m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Annotation','GeometricSet',(#${x.m.add(`IFCGEOMETRICCURVESET((#${x.m.add(`IFCPOLYLINE((${[spot('0.,0.,1.'), spot('3.,0.,1.5')].join(',')}))`)}))`)}))`)}))`)})`)]);
      canvas = await show(x.m.file(), 'Gränser'); const home = made[made.length - 1];
      const open = (id) => { const s = q(`[data-model-inspector-section="${id}"]`); assert.ok(s, 'the section ' + id); s.open = true; };
      // The inspector may be drawn anew while the file is read: the section is opened until its layers are there.
      await waitFor(() => { open('view'); return root.querySelectorAll('[data-model-layer]').length === 2; }, 10000, 'the layers in Visning och filter');
      const shown = () => canvas.getAttribute('data-model-shown') || 'all';
      const all = shown();
      toggle(q('[data-model-layer="A-GOLV"]'), false);
      toggle(q('[data-model-layer="A-VÄGG"]'), false);
      await waitFor(() => shown() !== all, 5000, 'both layers off: neither the wall nor the slab');
      press('[data-model-layer-act="all"]');
      await waitFor(() => shown() === all, 5000, 'and all of it again');
      shell.activate('hantera');
      shell.store.set({ selectedId: home, openElement: { datasetId: home, id: x.room } });
      shell.activate('rita');
      await waitFor(() => q('[data-model-inspector-section="details-bounds"]'), 30000, 'Rumsgränser i filen for the room');
      // Drawn anew while the file is read, as above: opened until its levels are there.
      await waitFor(() => { if (q('[data-model-inspector-section="details-bounds"]')) open('details-bounds'); return q('[data-bounds-level="2"]'); }, 10000, 'the second level');
      assert.ok(/11/.test(q('[data-bounds-area="2"]').textContent) && /ute|external/.test(q('[data-bounds-level="2"]').textContent), q('[data-bounds-level="2"]').textContent);
      assert.ok(!/(align|player|bounds)\.\w/.test(q('[data-model-inspector-section="details-bounds"]').textContent));
      // The faces in the plan too, as lines, and out of it with the switch (G316).
      // Unfolded by its heading, as a person does it, the section stays so in the other view.
      const fold = () => q('[data-model-inspector-section="details-bounds"]'); fold().open = false; fold().querySelector('summary').click();
      await waitFor(() => fold() && fold().open && q('[data-bounds-level="2"]'), 10000, 'unfolded');
      tabTo('model:2d');
      const flat = await waitFor(() => { const el = q('[data-model-plan] .dm-model-plan-map'); return el && el._dmStorey && el._dmStorey.routesDrawn() > 0 && el._dmStorey; }, 30000, 'the faces in the plan').catch((err) => { const el = q('[data-model-plan] .dm-model-plan-map'); const x = q('[data-model-inspector-section="details-bounds"]'); throw new Error(`${err.message}: plan ${!!(el && el._dmStorey)}, section ${x && x.open} ${x && x.textContent.slice(0, 200)}`); });
      toggle(q('[data-bounds-outline]'), false); assert.equal(flat.routesDrawn(), 0, 'and out of the plan'); toggle(q('[data-bounds-outline]'), true); assert.ok(flat.routesDrawn() > 0, 'and back');
      tabTo('model:3d'); await waitFor(() => q('[data-bounds-write="2"]'), 20000, 'the section again');
      // Skriv nivå 2 answers where the person is: the step waits, or why it does not.
      press('[data-bounds-write="2"]');
      const answered = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).find((e) => e.textContent.includes(D.t('georef.waiting'))), 20000, 'the answer');
      assert.ok(answered); await waitFor(() => q('[data-ai-changes] li'), 5000, 'the step is in Ändringar');
      await waitFor(() => q('canvas[data-model-dimensions="1"]') && Array.from(root.querySelectorAll('.dm-model-dim')).some((e) => e.textContent === 'Dragning'), 30000, 'the line in space is drawn in 3D with its name');
      // Pressed again (P-1786): said, and no second step.
      const steps = q('[data-ai-changes]').children.length; await waitFor(() => q('[data-bounds-write="2"]'), 5000, 'the button'); press('[data-bounds-write="2"]');
      await waitFor(() => Array.from(document.querySelectorAll('.dm-toast')).some((e) => e.textContent.includes(D.t('georef.waiting.already'))), 5000, 'said that it waits already');
      assert.equal(q('[data-ai-changes]').children.length, steps, 'one step');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      // The chart of the line's profile stays when its table goes.
      const charts = D.require('viz/charts'); for (const c of await charts.list()) if (made.includes(c.datasetId)) await charts.remove(c.id);
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 120000);
})();
