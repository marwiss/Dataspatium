// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the site's modelling tools (Plats, K5, ui/bearbeta/model-tools): Terräng from a stubbed terrain model (api/heights grid,
 * nothing over the net) carried into the project by the model's map conversion, as a grid without a turn and as points and
 * triangles with one; Skär terrängen, Ny byggnad (and Ny våning in it), Befintlig byggnad and Fastighetsgräns from clicks in a plan
 * stubbed without a map, each step as the write tools accept it; since core 1.35.0 Skär terrängen's slope or band with Inom and
 * Behåll, Befintlig byggnad's roof and Kopiera byggnad.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  /** Waits until fn gives something, or fails after a time. @param {() => any} fn @param {number} [ms] @param {string} [label] */
  async function until(fn, ms = 5000, label = 'condition') {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('timed out waiting for ' + label);
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  /** A model's start with a map conversion to SWEREF 99 TM at (E0, N0), 10 m above the sea, its x axis turned `a` and `b`. */
  const E0 = 320000; const N0 = 6400000;
  const placed = (a, b) => ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", '#21=IFCAXIS2PLACEMENT3D(#22,$,$);', '#22=IFCCARTESIANPOINT((0.,0.,0.));',
    "#30=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", `#31=IFCMAPCONVERSION(#20,#30,${E0}.,${N0}.,10.,${a},${b},1.);`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  const UNPLACED = ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', "#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'P',$,$,$,$,$,$);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  /**
   * The terrain model stubbed: 5 × 4 cells of a metre from (E0 − 2, N0 + 2) down, each cell's height 12 + 0.01 Δe + 0.02 Δn at its
   * middle (Δ from E0, N0), none in the north-east cell.
   */
  function stubGrid() {
    const nx = 5; const ny = 4; const x0 = E0 - 2; const y1 = N0 + 2; const cell = 1;
    const z = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = 12 + 0.01 * (x0 + (i + 0.5) * cell - E0) + 0.02 * (y1 - (j + 0.5) * cell - N0);
    z[4] = NaN;
    return { z, nx, ny, x0, y1, cell, tiles: 1 };
  }
  const near = (a, b, d = 0.0015) => Math.abs(a - b) <= d;
  /** A field set as a person sets it. @param {Element} el @param {string} value @param {string} [kind] */
  const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };

  test('model site: Terräng reads the terrain model over the buildings and carries it into the project, as a grid without a turn and as triangles with one; a model off the map is told', async (assert) => {
    await D.ensure(['ai', 'kontrollera', 'api']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const planCheck = D.require('data/plan-check');
    const { t, i18n } = D.require('ui/base');
    const heights = D.require('api/heights');
    const realGrid = heights.grid;
    const asked = [];
    heights.grid = async (box, opts) => { asked.push({ box, opts }); return stubGrid(); };
    let text = placed('1.', '0.');
    const cs = writeTools.create('terrain');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), ops: () => cs.ops,
      placement: async () => planCheck.placementOf(text), extent: () => ({ min: [0, 0, 0], max: [10, 8, 6] }) });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value) => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event('change')); };
    const fetch = async () => { /** @type {any} */ (q('[data-model-tools-terrain-fetch]')).querySelector('button').click(); await until(() => !bar.state.terrain.busy, 10000, 'the heights'); };
    try {
      assert.deepEqual(tools.GROUPS.map((g) => g[0]), ['build', 'modify', 'site', 'measure'], 'Plats after Bygg and Ändra');
      assert.deepEqual(tools.GROUPS[2][1], ['terrain', 'cutterrain', 'building', 'copybuilding', 'existing', 'propertyline']);
      bar.use('terrain');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.terrain.hint'));
      assert.equal(asked.length, 0, 'nothing is fetched before the press');
      await fetch();
      assert.equal(asked.length, 1, 'one grid of heights');
      const box = asked[0].box;
      assert.ok(box[0] < box[2] && box[1] < box[3] && box[0] > 10 && box[2] < 25 && box[1] > 55 && box[3] < 70, 'a box in WGS 84 over the place: ' + box.join(', '));
      assert.deepEqual([asked[0].opts.cell, asked[0].opts.ask], [1, true], 'a metre a cell, asking for consent on the press');
      assert.equal(q('[data-model-tools-error]'), null, 'no error: ' + (q('[data-model-tools-error]') || {}).textContent);
      const op = cs.ops[0];
      assert.equal(op.tool, 'create_terrain', 'the write tools took the terrain');
      assert.ok(op.grid && op.points === null && op.triangles === null, 'without a turn: a grid');
      assert.deepEqual(op.grid.origin, [-1.5, -1.5], 'the south-west cell\'s middle in the project');
      assert.equal(op.grid.step, 1);
      assert.deepEqual([op.grid.rows.length, op.grid.rows[0].length], [4, 5], 'four rows of five, from the south');
      assert.ok(near(op.grid.rows[0][0], 1.955) && near(op.grid.rows[3][0], 2.015) && near(op.grid.rows[1][2], 2.0 + 0.005 - 0.01), 'heights above the map conversion\'s: ' + JSON.stringify(op.grid.rows));
      assert.equal(op.grid.rows[3][4], null, 'none where the model has none, in the north-east');
      // Turned 90°: the model's x axis points north, so the grid is no longer the project's and becomes points and triangles.
      text = placed('0.', '1.');
      await fetch();
      const turned = cs.ops[1];
      assert.equal(turned && turned.tool, 'create_terrain', 'the write tools took the turned terrain: ' + (q('[data-model-tools-error]') || {}).textContent);
      assert.ok(turned.grid === null && turned.points.length === 19 && turned.triangles.length === 22, `19 points and 22 triangles: ${turned.points.length}, ${turned.triangles.length}`);
      // At a point (x, y) of the project: E = E0 − y, N = N0 + x, so the height is 2 + 0.02 x − 0.01 y.
      assert.ok(turned.points.every((p) => near(p[2], 2 + 0.02 * p[0] - 0.01 * p[1])), 'every height where the terrain model has it');
      const sw = turned.points.find((p) => near(p[0], -1.5, 1e-6) && near(p[1], 1.5, 1e-6));
      assert.ok(sw && near(sw[2], 1.955), 'the south-west cell lies at (−1.5, 1.5) with its height: ' + JSON.stringify(sw));
      const area = (tri) => { const [a, b, c] = tri.map((i) => turned.points[i]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
      assert.ok(turned.triangles.every((tri) => area(tri) > 0), 'counter-clockwise seen from above');
      // Too big: told before anything is fetched, with a cell that would do.
      set(q('[data-model-tools-terrain-margin]'), '1000');
      await fetch();
      assert.equal(asked.length, 2, 'nothing fetched for an area too big');
      const big = q('[data-model-tools-error]').textContent;
      assert.ok(big.startsWith(t('model.edit.terrain.big', { n: 'X', most: i18n.formatNumber(100000), cell: 'Y' }).split('X')[0]) && cs.ops.length === 2, 'too many points: ' + big);
      // Off the map: Placera på kartan first.
      set(q('[data-model-tools-terrain-margin]'), '30');
      text = UNPLACED;
      await fetch();
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.terrain.noplace'), 'a model without a map conversion is told');
      assert.equal(asked.length, 2, 'and nothing is fetched');
      // The pure part: the area about the buildings, with a margin or a width.
      assert.deepEqual(tools.terrainArea({ min: [0, 0], max: [10, 8] }, 30, null), [-30, -30, 40, 38]);
      assert.deepEqual(tools.terrainArea({ min: [0, 0], max: [10, 8] }, 30, 100), [-45, -46, 55, 54]);
    } finally { heights.grid = realGrid; bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model site: Ny byggnad, Ny våning in it, Befintlig byggnad, Fastighetsgräns and Skär terrängen give their steps in the project\'s coordinates, as the write tools take them', async (assert) => {
    await D.ensure(['ai']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('site');
    // A plan seen from above, a pixel a decimetre, on a storey whose plane lies at (100, 50, 3): the slab 60 over x 0–8, y 0–6 of
    // the storey's plane; the model's terrain 77 is hit far to the east.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [100 + x / 10, 50 + y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (x >= 500 ? 77 : x >= 0 && x <= 80 && y >= 0 && y <= 60 ? 60 : null), outlineOf: (id) => (id === 60 ? [[0, 0], [8, 0], [8, 6], [0, 6]] : null),
      snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 3, frame: { origin: [100, 50, 3], angle: 0 } };
    const steps = [];
    let terrains = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], ops: () => cs.ops, terrains: () => terrains, buildings: () => ['Huset'],
      add: (name, args) => { steps.push([name, JSON.parse(JSON.stringify(args))]); return writeTools.call(cs, name, args); } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const set = (el, value, kind = 'change') => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event(kind)); };
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent;
    const clicks = (pts) => { for (const p of pts) bar.tool.click(p[0], p[1], {}); };
    try {
      // Ny byggnad: a name first, without a slash; a click is its origin in the project's plan.
      bar.use('building');
      assert.equal(hint(), t('model.edit.building.at'));
      clicks([[200, 20]]);
      assert.equal(error(), t('model.edit.building.noname'), 'a name first');
      set(q('[data-model-tools-building-name]'), 'A/B', 'input');
      clicks([[200, 20]]);
      assert.equal(error(), t('model.edit.building.slash'), 'no slash');
      set(q('[data-model-tools-building-name]'), 'Garage', 'input');
      set(q('[data-model-tools-building-elevation]'), '-0.3');
      set(q('[data-model-tools-building-rotation]'), '90');
      clicks([[200, 20]]);
      assert.deepEqual(last(), ['create_building', { name: 'Garage', long_name: null, description: null, at: [120, 52], elevation: -0.3, rotation: 90 }], 'a building at the click, in the project: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 1, 'the write tools took it: ' + error());
      // Ny våning: the change set's building is offered beside the model's, and the storey goes into it, in its plane.
      /** @type {any} */ (q('[data-model-tools-storey-new]')).querySelector('button').click();
      const into = /** @type {any} */ (q('[data-model-tools-storey-building]'));
      assert.ok(into, 'two buildings: Byggnad is asked');
      assert.equal(into.value, 'new-1', 'the new building chosen');
      set(q('[data-model-tools-storey-name]'), 'Garageplan');
      /** @type {any} */ (q('[data-model-tools-storey-add]')).querySelector('button').click();
      assert.deepEqual(last(), ['create_storeys_and_grid', { storeys: [{ name: 'Garageplan', elevation: 0 }], grid: null, building: 'new-1' }], 'the storey in the garage');
      assert.equal(cs.ops.length, 2, 'the write tools took it: ' + error());
      const planned = tools.withPlanned([storey], cs.ops).find((x) => x.name === 'Garageplan');
      assert.deepEqual([planned.frame.origin, Math.round(planned.frame.angle * 1e6) / 1e6, planned.building], [[120, 52, -0.3], Math.round(Math.PI / 2 * 1e6) / 1e6, 'Garage'], 'its plane is the building\'s');
      bar.setStorey('Plan 1');
      // Befintlig byggnad: an outline closed on its first corner; without a name it waits.
      bar.use('existing');
      assert.equal(hint(), t('model.edit.site.first'));
      clicks([[30, 30], [60, 30], [60, 60]]);
      assert.equal(hint(), t('model.edit.existing.close'));
      clicks([[30, 30]]);
      assert.equal(error(), t('model.edit.existing.noname'), 'a name first');
      assert.equal(bar.state.outline.length, 3, 'the outline stays');
      set(q('[data-model-tools-existing-name]'), 'Grannens förråd', 'input');
      set(q('[data-model-tools-existing-top]'), '9,5');
      set(q('[data-model-tools-existing-status]'), 'DEMOLISH');
      const own = /** @type {any} */ (q('[data-model-tools-existing-own]'));
      own.checked = false; own.dispatchEvent(new Event('change'));
      clicks([[30, 30]]);
      assert.deepEqual(last(), ['create_existing_building', { name: 'Grannens förråd', outline: [[103, 53], [106, 53], [106, 56]], base: null, height: null, top: 9.5, status: 'DEMOLISH', building: false }], 'a shed to be demolished: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 3, 'the write tools took it: ' + error());
      own.checked = true; own.dispatchEvent(new Event('change'));
      set(q('[data-model-tools-existing-top]'), '');
      set(q('[data-model-tools-existing-name]'), 'Grannens hus', 'input');
      clicks([[30, -100], [70, -100], [70, -150], [30, -150], [30, -100]]);
      assert.deepEqual(last()[1], { name: 'Grannens hus', outline: [[103, 40], [107, 40], [107, 35], [103, 35]], base: null, height: 6, top: null, status: 'DEMOLISH', building: true }, 'a house of its own, six metres high');
      assert.equal(cs.ops.length, 4, 'the write tools took it: ' + error());
      // Fastighetsgräns: open with a double click or Enter, closed on its first point.
      bar.use('propertyline');
      assert.equal(hint(), t('model.edit.propertyline.first'));
      set(q('[data-model-tools-plot-kind]'), 'setback');
      set(q('[data-model-tools-plot-name]'), 'Byggnadslinje mot gatan', 'input');
      clicks([[0, -300], [100, -300]]);
      assert.equal(hint(), t('model.edit.propertyline.next'));
      clicks([[100, -300]]);
      assert.deepEqual(last(), ['create_property_line', { outline: null, points: [[100, 20], [110, 20]], kind: 'setback', name: 'Byggnadslinje mot gatan', land_id: null }], 'a building line ended by a double click');
      assert.equal(cs.ops.length, 5, 'the write tools took it: ' + error());
      clicks([[0, -350], [100, -350]]);
      bar.tool.key(/** @type {any} */ ({ key: 'Enter', preventDefault() {} }));
      assert.deepEqual(last()[1].points, [[100, 15], [110, 15]], 'and one ended with Enter');
      set(q('[data-model-tools-plot-kind]'), 'boundary');
      set(q('[data-model-tools-plot-name]'), '', 'input');
      set(q('[data-model-tools-plot-land]'), 'Exempelby 1:1', 'input');
      clicks([[-200, -400], [300, -400], [300, 200], [-200, 200]]);
      assert.equal(hint(), t('model.edit.propertyline.close'));
      clicks([[-200, -400]]);
      assert.deepEqual(last(), ['create_property_line', { outline: [[80, 10], [130, 10], [130, 70], [80, 70]], points: null, kind: 'boundary', name: null, land_id: 'Exempelby 1:1' }], 'the plot\'s boundary, closed');
      assert.equal(cs.ops.length, 7, 'the write tools took them: ' + error());
      // Skär terrängen: none to cut; then the change set's, drawn; then from the slab's outline at a level.
      bar.use('cutterrain');
      assert.equal(hint(), t('model.edit.cutterrain.none'));
      assert.ok(writeTools.call(cs, 'create_terrain', { grid: { origin: [90, 40], step: 10, rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] } }).ok !== false && cs.ops[7].ref === 'new-7', 'a terrain in the change set');
      bar.render();
      assert.equal(hint(), t('model.edit.site.first'), 'the only terrain is taken');
      clicks([[10, 10], [70, 10], [70, 50], [10, 10]]);
      assert.deepEqual(last(), ['cut_terrain', { id: 'new-7', outline: [[101, 51], [107, 51], [107, 55]], level: null }], 'the ground taken away under a triangle: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 9, 'the write tools took it: ' + error());
      set(q('[data-model-tools-cut-from]'), 'pick');
      set(q('[data-model-tools-cut-level]'), '0,5');
      assert.equal(hint(), t('model.edit.cutterrain.pick'));
      clicks([[40, 30]]);
      assert.deepEqual(last(), ['cut_terrain', { id: 'new-7', outline: [[100, 50], [108, 50], [108, 56], [100, 56]], level: 0.5 }], 'laid flat under the slab\'s outline');
      assert.equal(cs.ops.length, 10, 'the write tools took it: ' + error());
      // Two terrains: the one clicked (in 3D) is chosen, the model's by its id.
      terrains = [{ id: 77, name: 'Mark' }];
      set(q('[data-model-tools-cut-from]'), 'draw');
      assert.equal(hint(), t('model.edit.cutterrain.choose'));
      clicks([[600, 10]]);
      assert.equal(q('[data-model-tools-cut-terrain]').value, '77', 'the model\'s terrain chosen by a click');
      set(q('[data-model-tools-cut-level]'), '');
      clicks([[10, 10], [70, 10], [70, 50], [10, 10]]);
      assert.deepEqual(last()[1].id, 77, 'cut by its id');
      assert.equal(cs.ops.length, 11, 'the write tools took it: ' + error());
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);
  test('model site: Skär terrängen shapes a slope or a band round its level within the plot or a boundary drawn and keeps the existing buildings\' ground, Befintlig byggnad takes a roof, and Kopiera byggnad copies a building to the click, turned and mirrored (core 1.35.0)', async (assert) => {
    await D.ensure(['ai']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('site-1-35');
    // The plan of the test before: a pixel a decimetre on a storey whose plane lies at (100, 50, 3), the slab 60 over x 0–8, y 0–6.
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [100 + x / 10, 50 + y / 10, 100], direction: [0, 0, -1] }),
      pickAt: (x, y) => (x >= 0 && x <= 80 && y >= 0 && y <= 60 ? 60 : null), outlineOf: (id) => (id === 60 ? [[0, 0], [8, 0], [8, 6], [0, 6]] : null),
      snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 3, frame: { origin: [100, 50, 3], angle: 0 } };
    const steps = [];
    const MODEL_SHED = [[200, 0], [204, 0], [204, 3], [200, 3]];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], ops: () => cs.ops, buildings: () => ['Huset'], footprints: () => [MODEL_SHED],
      add: (name, args) => { steps.push([name, JSON.parse(JSON.stringify(args))]); return writeTools.call(cs, name, args); } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const press = (sel) => /** @type {any} */ (q(sel)).querySelector('button').click();
    const last = () => steps[steps.length - 1];
    const hint = () => q('[data-model-tools-hint]').textContent;
    const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent;
    const clicks = (pts) => { for (const p of pts) bar.tool.click(p[0], p[1], {}); };
    try {
      assert.equal(tools.ICONS.copybuilding, 'clipboard-paste', 'Kopiera byggnad has an icon of its own');
      assert.ok(Object.values(tools.ICONS).filter((x) => x === tools.ICONS.copybuilding).length === 1, 'used by no other tool');
      // A terrain and the plot's boundary in the change set.
      assert.equal(writeTools.call(cs, 'create_terrain', { grid: { origin: [90, 40], step: 10, rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] } }).ref, 'new-1');
      assert.equal(writeTools.call(cs, 'create_property_line', { outline: [[92, 42], [110, 42], [110, 58], [92, 58]], kind: 'boundary', land_id: 'Exempelby 1:1' }).ref, 'new-2');
      // Befintlig byggnad with a gable roof: the eaves first, the ridge along the short side; a hip roof asks no ridge.
      bar.use('existing');
      assert.equal(q('[data-model-tools-existing-eaves]'), null, 'a flat roof has no eaves');
      set(q('[data-model-tools-existing-name]'), 'Grannens hus', 'input');
      set(q('[data-model-tools-existing-top]'), '7');
      set(q('[data-model-tools-existing-roof]'), 'gable');
      const outline = [[30, 30], [60, 30], [60, 60], [30, 60], [30, 30]];
      clicks(outline);
      assert.equal(error(), t('model.edit.existing.noeaves'), 'the eaves first');
      set(q('[data-model-tools-existing-eaves]'), '4');
      set(q('[data-model-tools-existing-ridge]'), 'short');
      clicks(outline);
      assert.deepEqual(last(), ['create_existing_building', { name: 'Grannens hus', outline: [[103, 53], [106, 53], [106, 56], [103, 56]], base: null, height: null, top: 7, status: 'EXISTING', building: true, roof: { shape: 'gable', eaves: 4, ridge_along: 'short' } }], 'a gable roof: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 3, 'the write tools took it: ' + error());
      set(q('[data-model-tools-existing-roof]'), 'hip');
      assert.ok(q('[data-model-tools-existing-eaves]') && !q('[data-model-tools-existing-ridge]'), 'a hip roof has eaves and no ridge to choose');
      // Skär terrängen: Runt om none asks nothing more; a slope within the plot, keeping the existing buildings' ground.
      bar.use('cutterrain');
      assert.equal(q('[data-model-tools-cut-within]'), null, 'nothing round the level: no Inom');
      set(q('[data-model-tools-cut-shape]'), 'slope');
      assert.equal(/** @type {any} */ (q('[data-model-tools-cut-slope]')).value, '0.33', 'a slope of 1:3 to start from');
      set(q('[data-model-tools-cut-slope]'), '0.5');
      const within = Array.from(/** @type {any} */ (q('[data-model-tools-cut-within]')).options || []).map((o) => o.value);
      assert.deepEqual(within, ['', 'new-2'], 'the whole terrain or the plot\'s boundary: ' + JSON.stringify(within));
      set(q('[data-model-tools-cut-within]'), 'new-2');
      press('[data-model-tools-cut-keep-existing]');
      press('[data-model-tools-cut-keep-existing]');
      assert.equal(q('[data-model-tools-cut-keep]').getAttribute('data-model-tools-cut-keep'), '2', 'the change set\'s existing building and the model\'s, each once');
      const cut = [[10, 10], [70, 10], [70, 50], [10, 10]];
      clicks(cut);
      assert.equal(error(), t('model.edit.cutterrain.needlevel'), 'a slope needs a level');
      assert.equal(cs.ops.length, 3, 'no step');
      set(q('[data-model-tools-cut-level]'), '0,5');
      clicks(cut);
      assert.deepEqual(last(), ['cut_terrain', { id: 'new-1', outline: [[101, 51], [107, 51], [107, 55]], level: 0.5, slope: 0.5, within: [[92, 42], [110, 42], [110, 58], [92, 58]],
        keep: [[[103, 53], [106, 53], [106, 56], [103, 56]], MODEL_SHED] }], 'a slope within the plot: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 4, 'the write tools took it: ' + error());
      // A band, within a boundary drawn, keeping an outline drawn: neither is a step.
      set(q('[data-model-tools-cut-shape]'), 'margin');
      set(q('[data-model-tools-cut-margin]'), '1.5');
      press('[data-model-tools-cut-draw-within]');
      assert.equal(hint(), t('model.edit.cutterrain.first.within'));
      clicks([[0, 0], [80, 0], [80, 60], [0, 60]]);
      assert.equal(hint(), t('model.edit.cutterrain.close.within'));
      clicks([[0, 0]]);
      assert.deepEqual([bar.state.cut.drawing, bar.state.cut.within, bar.state.cut.withinRing], ['', 'drawn', [[100, 50], [108, 50], [108, 56], [100, 56]]], 'the boundary drawn and chosen');
      assert.equal(/** @type {any} */ (q('[data-model-tools-cut-within]')).value, 'drawn');
      press('[data-model-tools-cut-keep-clear]');
      assert.equal(q('[data-model-tools-cut-keep-clear]'), null, 'nothing kept');
      press('[data-model-tools-cut-draw-keep]');
      clicks([[150, 150], [170, 150], [170, 170], [150, 150]]);
      assert.equal(cs.ops.length, 4, 'drawing Inom and Behåll makes no step');
      clicks(cut);
      assert.deepEqual(last()[1], { id: 'new-1', outline: [[101, 51], [107, 51], [107, 55]], level: 0.5, margin: 1.5, within: [[100, 50], [108, 50], [108, 56], [100, 56]], keep: [[[115, 65], [117, 65], [117, 67]]] }, 'a band: ' + error() + ' ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 5, 'the write tools took it: ' + error());
      // Ta från element: the slab's outline as Inom.
      set(q('[data-model-tools-cut-from]'), 'pick');
      press('[data-model-tools-cut-draw-within]');
      bar.state.cut.withinRing = null; bar.state.cut.within = '';
      assert.equal(hint(), t('model.edit.cutterrain.pick.within'));
      clicks([[40, 30]]);
      assert.deepEqual([bar.state.cut.drawing, bar.state.cut.within, bar.state.cut.withinRing], ['', 'drawn', [[100, 50], [108, 50], [108, 56], [100, 56]]], 'the slab\'s outline as Inom');
      assert.equal(cs.ops.length, 5, 'and no cut');
      set(q('[data-model-tools-cut-shape]'), 'none');
      set(q('[data-model-tools-cut-from]'), 'draw');
      clicks(cut);
      assert.deepEqual(Object.keys(last()[1]), ['id', 'outline', 'level'], 'without a slope or a band, as before');
      // Kopiera byggnad: the model's building or the change set's, a name, then the click; turned and mirrored.
      assert.equal(writeTools.call(cs, 'create_building', { name: 'Garage', at: [0, 0] }).ref, 'new-4');
      bar.use('copybuilding');
      assert.equal(hint(), t('model.edit.copybuilding.at'));
      assert.deepEqual(Array.from(/** @type {any} */ (q('[data-model-tools-copy-from]')).options || []).map((o) => o.value), ['Huset', 'new-4'], 'the model\'s building and the change set\'s');
      clicks([[200, 20]]);
      assert.equal(error(), t('model.edit.building.noname'), 'a name first');
      set(q('[data-model-tools-copy-name]'), 'Huset 2', 'input');
      set(q('[data-model-tools-copy-elevation]'), '-0.4');
      set(q('[data-model-tools-copy-rotation]'), '90');
      const mirror = /** @type {any} */ (q('[data-model-tools-copy-mirror]'));
      mirror.checked = true; mirror.dispatchEvent(new Event('change'));
      clicks([[200, 20]]);
      assert.deepEqual(last(), ['copy_building', { id: 'Huset', name: 'Huset 2', at: [120, 52], elevation: -0.4, rotation: 90, mirror: true }], 'the house copied: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 8, 'the write tools took it: ' + error());
      assert.equal(/** @type {any} */ (q('[data-model-tools-copy-name]')).value, '', 'the name taken');
      set(q('[data-model-tools-copy-from]'), 'new-4');
      set(q('[data-model-tools-copy-name]'), 'Garage 2', 'input');
      const unmirror = /** @type {any} */ (q('[data-model-tools-copy-mirror]'));
      unmirror.checked = false; unmirror.dispatchEvent(new Event('change'));
      set(q('[data-model-tools-copy-rotation]'), '0');
      clicks([[300, 0]]);
      assert.deepEqual(last()[1], { id: 'new-4', name: 'Garage 2', at: [130, 50], elevation: -0.4, rotation: 0, mirror: false }, 'the garage copied');
      assert.deepEqual(writeTools.toWheel(cs)[cs.ops.length - 1], { tool: 'copy_building', id: 'new-4', name: 'Garage 2', at: [130, 50], elevation: -0.4 }, 'no turn and no mirror on the step');
      // Ny våning goes into a copy too.
      press('[data-model-tools-storey-new]');
      const into = Array.from(/** @type {any} */ (q('[data-model-tools-storey-building]')).options || []).map((o) => o.value);
      assert.ok(into.includes('new-5') && into.includes('new-6'), 'the copies offered for a storey: ' + JSON.stringify(into));
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);
  test('model site: Terräng on a model placed only by IfcSite\'s latitude and longitude takes its reference point as the origin and RefElevation as the zero, and says the place is approximate', async (assert) => {
    await D.ensure(['ai', 'kontrollera', 'api']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const planCheck = D.require('data/plan-check');
    const geo = D.require('data/geo');
    const { t } = D.require('ui/base');
    const heights = D.require('api/heights');
    const realGrid = heights.grid;
    // The terrain model stubbed over the box asked for: 15 m above the sea everywhere.
    heights.grid = async (box) => {
      const c = geo.wgs84ToSweref((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
      const nx = 6; const ny = 6;
      return { z: new Float32Array(nx * ny).fill(15), nx, ny, x0: Math.round(c[0]) - 3, y1: Math.round(c[1]) + 3, cell: 1, tiles: 1 };
    };
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#40=IFCSITE('2YvctVUKr0kugbFTf53O9L',$,'Tomt',$,$,$,$,$,.ELEMENT.,(57,42,0,0),(11,58,0,0),12.,$,$);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    assert.equal((planCheck.placementOf(text) || {}).from, 'site', 'placed by the site alone');
    const cs = writeTools.create('site-terrain');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: (name, args) => writeTools.call(cs, name, args), ops: () => cs.ops,
      placement: async () => planCheck.placementOf(text), extent: () => ({ min: [0, 0, 0], max: [1, 1, 1] }) });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    try {
      bar.use('terrain');
      set(q('[data-model-tools-terrain-margin]'), '1');
      /** @type {any} */ (q('[data-model-tools-terrain-fetch]')).querySelector('button').click();
      await until(() => !bar.state.terrain.busy, 10000, 'the heights');
      const op = cs.ops[0];
      assert.equal(op && op.tool, 'create_terrain', 'the write tools took it: ' + (q('[data-model-tools-error]') || {}).textContent);
      const pts = op.points || [];
      assert.ok(pts.length === 36 && pts.every((p) => Math.abs(p[0]) < 10 && Math.abs(p[1]) < 10 && near(p[2], 3)), 'about the site\'s reference point, 3 m over RefElevation: ' + JSON.stringify(pts.slice(0, 3)));
      assert.equal(q('[data-model-tools-terrain-note]').textContent, t('model.edit.terrain.approx'), 'the place is said to be approximate');
    } finally { heights.grid = realGrid; bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model site: storeys of one name in two buildings — Ny våning refuses a name only within its building, and the steps name the storey building/storey', async (assert) => {
    await D.ensure(['ai']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const { t } = D.require('ui/base');
    const cs = writeTools.create('twins');
    const model = [{ name: 'Plan 1', elevation: 0, building: 'Huset', frame: { origin: [0, 0, 0], angle: 0 } }];
    assert.equal(tools.storeyKey(model[0], model), 'Plan 1', 'a name of its own stays a name');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => tools.withPlanned(model, cs.ops, 'Huset'), buildings: () => ['Huset'], ops: () => cs.ops,
      add: (name, args) => { steps.push([name, JSON.parse(JSON.stringify(args))]); return writeTools.call(cs, name, args); } });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const last = () => steps[steps.length - 1];
    const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent;
    try {
      bar.use('building');
      set(q('[data-model-tools-building-name]'), 'Garage', 'input');
      bar.tool.click(300, 0, {});
      assert.equal(cs.ops.length, 1, 'the garage: ' + error());
      /** @type {any} */ (q('[data-model-tools-storey-new]')).querySelector('button').click();
      set(q('[data-model-tools-storey-name]'), 'Plan 1');
      set(q('[data-model-tools-storey-building]'), '');
      /** @type {any} */ (q('[data-model-tools-storey-add]')).querySelector('button').click();
      assert.equal(error(), t('model.edit.storey.twin', { name: 'Plan 1' }), 'the house has a Plan 1 already');
      assert.equal(cs.ops.length, 1, 'no step');
      set(q('[data-model-tools-storey-building]'), 'new-1');
      /** @type {any} */ (q('[data-model-tools-storey-add]')).querySelector('button').click();
      assert.deepEqual(last(), ['create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null, building: 'new-1' }], 'the garage may have one');
      assert.equal(cs.ops.length, 2, 'the write tools took it: ' + error());
      const options = Array.from(/** @type {any} */ (q('[data-model-tools-storey]')).options || []).map((o) => o.value);
      assert.deepEqual(options, ['Huset/Plan 1', 'Garage/Plan 1'], 'both named building/storey: ' + JSON.stringify(options));
      assert.equal(bar.state.storey, 'Garage/Plan 1', 'the tools model on the new one');
      bar.use('wall');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.equal(last()[0] === 'create_wall' && last()[1].storey, 'Garage/Plan 1', 'a wall on the garage\'s storey, by building/storey');
      set(q('[data-model-tools-storey]'), 'Huset/Plan 1');
      bar.use('wall'); bar.use('wall');
      bar.tool.click(0, 50, {}); bar.tool.click(40, 50, {});
      assert.equal(last()[1].storey, 'Huset/Plan 1', 'and on the house\'s');
      // The write tools take a storey's name in another building, and a storey named building/storey.
      assert.ok(!writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 2' }], building: 'Huset' }).error && !writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 2' }], building: 'new-1' }).error, 'Plan 2 in both buildings');
      assert.equal(cs.ops.filter((op) => op.tool === 'create_wall').length, 2, 'both walls taken: ' + error());
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);
})();
