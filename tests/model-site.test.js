// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the site's modelling tools (Plats, K5, ui/bearbeta/model-tools): Terräng from a stubbed terrain model (api/heights grid,
 * nothing over the net) carried into the project by the model's map conversion, as a grid without a turn and as points and
 * triangles with one; Skär terrängen, Ny byggnad (and Ny våning in it), Befintlig byggnad and Fastighetsgräns from clicks in a plan
 * stubbed without a map, each step as the write tools accept it; since core 1.35.0 Skär terrängen's slope or band with Inom and
 * Behåll, Befintlig byggnad's roof and Kopiera byggnad; and Terräng from datasets of the workspace (data/terrain-source).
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
      assert.deepEqual(tools.GROUPS.map((g) => g[0]), ['build', 'modify', 'measure'], 'the menus Bygg and Ändra, then Mät (the second round)');
      const of = (key) => tools.MENUS[0][1].find(([k]) => k === key)[1];
      assert.deepEqual([of('whole'), of('site')], [['house', 'building', 'copybuilding', 'existing', 'volumeparts'], ['terrain', 'ground', 'cutterrain', 'propertyline', 'boreholes']], 'whole buildings, and the ground and the plot');
      assert.equal(tools.MENUS[0][1].slice(-1)[0][0], 'any', 'the other classes last');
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
      set(q('[data-model-tools-building-name]'), 'huset', 'input');
      clicks([[200, 20]]);
      assert.deepEqual([error(), cs.ops.length], [t('core.err.building.taken', { name: 'huset' }), 0], 'a name of the model\'s own is taken');
      set(q('[data-model-tools-building-name]'), 'Garage', 'input');
      set(q('[data-model-tools-building-elevation]'), '-0.3');
      set(q('[data-model-tools-building-rotation]'), '90');
      clicks([[200, 20]]);
      assert.deepEqual(last(), ['create_building', { name: 'Garage', long_name: null, description: null, at: [120, 52], elevation: -0.3, rotation: 90 }], 'a building at the click, in the project: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 1, 'the write tools took it: ' + error());
      // Ny våning: the change set's building is offered beside the model's, and the storey goes into it, in its plane.
      /** @type {any} */ (q('[data-model-tools-storey]')).items().find((x) => x.id === 'new').onSelect();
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
      // Eaves over the top are refused at once, and what is drawn waits (G264).
      set(q('[data-model-tools-existing-base]'), '1'); set(q('[data-model-tools-existing-eaves]'), '8'); clicks([outline[0]]);
      const n = D.require('ui/i18n').formatNumber;
      assert.equal(error(), t('core.err.eaves.between', { value: n(8), low: n(1), high: n(7), least: n(0.1) }), 'the eaves over the top');
      assert.equal(cs.ops.length, 2, 'no step'); assert.equal(bar.state.outline.length, 4, 'the outline is kept');
      set(q('[data-model-tools-existing-base]'), '');
      set(q('[data-model-tools-existing-eaves]'), '4');
      set(q('[data-model-tools-existing-ridge]'), 'short');
      clicks([outline[0]]);
      assert.deepEqual(last(), ['create_existing_building', { name: 'Grannens hus', outline: [[103, 53], [106, 53], [106, 56], [103, 56]], base: null, height: null, top: 7, status: 'EXISTING', building: true, roof: { shape: 'gable', eaves: 4, ridge_along: 'short' } }], 'a gable roof: ' + JSON.stringify(last()));
      assert.equal(cs.ops.length, 3, 'the write tools took it: ' + error());
      // The same name again is refused before the outline is let go.
      clicks(outline); assert.equal(error(), t('core.err.twice.name', { name: 'Grannens hus' })); assert.deepEqual([cs.ops.length, bar.state.outline.length], [3, 4], 'refused, and kept');
      set(q('[data-model-tools-existing-roof]'), 'hip');
      assert.ok(q('[data-model-tools-existing-eaves]') && !q('[data-model-tools-existing-ridge]'), 'a hip roof has eaves and no ridge to choose');
      // Skär terrängen: Runt om none asks nothing more; a slope within the plot, keeping the existing buildings' ground.
      bar.use('cutterrain');
      assert.equal(q('[data-model-tools-cut-within]'), null, 'nothing round the level: no Inom');
      set(q('[data-model-tools-cut-shape]'), 'slope');
      assert.equal(/** @type {any} */ (q('[data-model-tools-cut-slope]')).value, D.require('ui/i18n').formatNumber(0.33), 'a slope of 1:3 to start from');
      set(q('[data-model-tools-cut-slope]'), '0.5');
      const within = Array.from(/** @type {any} */ (q('[data-model-tools-cut-within]')).options || []).map((o) => o.value);
      assert.deepEqual(within, ['', 'new-2'], 'the whole terrain or the plot\'s boundary: ' + JSON.stringify(within));
      set(q('[data-model-tools-cut-within]'), 'new-2');
      press('[data-model-tools-cut-keep-existing]');
      press('[data-model-tools-cut-keep-existing]');
      assert.equal(q('[data-model-tools-cut-keep]').getAttribute('data-model-tools-cut-keep'), '2', 'the change set\'s existing building and the model\'s, each once');
      assert.equal(hint(), t('model.edit.cutterrain.needlevel'), 'the level is asked for before anything is drawn (G428)');
      const cut = [[10, 10], [70, 10], [70, 50], [10, 10]];
      clicks(cut);
      assert.equal(error(), t('model.edit.cutterrain.needlevel'), 'a slope needs a level');
      assert.deepEqual([cs.ops.length, bar.state.outline.length], [3, 3], 'no step, and its corners stay (G322)');
      set(q('[data-model-tools-cut-level]'), '0,5');
      clicks([cut[0]]); assert.equal(hint(), t('model.edit.site.first'), 'and no longer');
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
      /** @type {any} */ (q('[data-model-tools-storey]')).items().find((x) => x.id === 'new').onSelect();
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
      const fetchIt = () => /** @type {any} */ (q('[data-model-tools-terrain-fetch]')).querySelector('button').click();
      // P-2101: without the key the dialog asks for it here; let go of, nothing more is said and no step is made.
      const read = heights.grid; heights.grid = async () => { throw Object.assign(new Error('nyckel'), { code: 'key' }); };
      try {
        fetchIt();
        const keyed = () => document.querySelector('dialog [data-basemap-key="ortho-se"]');
        await until(keyed, 10000, 'the dialog for the key');
        /** @type {HTMLElement} */ (Array.from(keyed().closest('dialog').querySelectorAll('button')).find((b) => b.textContent.trim() === t('common.cancel'))).click();
        await until(() => !bar.state.terrain.busy && !keyed(), 5000, 'let go of');
        assert.ok(!cs.ops.length && !(q('[data-model-tools-error]') || {}).textContent, 'nothing said, no step');
      } finally { heights.grid = read; }
      fetchIt();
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
      /** @type {any} */ (q('[data-model-tools-storey]')).items().find((x) => x.id === 'new').onSelect();
      set(q('[data-model-tools-storey-name]'), 'Plan 1');
      set(q('[data-model-tools-storey-building]'), '');
      /** @type {any} */ (q('[data-model-tools-storey-add]')).querySelector('button').click();
      assert.equal(/** @type {any} */ (q('[data-model-tools-storey-name]')).error, t('model.edit.storey.twin', { name: 'Plan 1' }), 'the house has a Plan 1 already');
      assert.equal(String(/** @type {any} */ (q('[data-model-tools-storey-elevation]')).value), '3', 'three metres over its only storey');
      assert.equal(cs.ops.length, 1, 'no step');
      set(q('[data-model-tools-storey-building]'), 'new-1');
      /** @type {any} */ (q('[data-model-tools-storey-add]')).querySelector('button').click();
      assert.deepEqual(last(), ['create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null, building: 'new-1' }], 'the garage may have one');
      assert.equal(cs.ops.length, 2, 'the write tools took it: ' + error());
      const options = /** @type {any} */ (q('[data-model-tools-storey]')).items().filter((o) => !o.separator && o.id !== 'new').map((o) => o.id);
      assert.deepEqual(options, ['Huset/Plan 1', 'Garage/Plan 1'], 'both named building/storey: ' + JSON.stringify(options));
      assert.equal(bar.state.storey, 'Garage/Plan 1', 'the tools model on the new one');
      cs.ops.push({ tool: 'create_storeys_and_grid', building: 'Garage', storeys: [{ name: 'Loft', elevation: 2.4 }] });
      assert.deepEqual(bar.frameFor('Garage/Loft'), bar.frameFor('Loft'), 'a storey whose name is the only one is found by building/storey too (G277)');
      assert.equal(bar.frameFor('Garage/Loft').origin[0], 30, 'in the garage, not in the house'); cs.ops.pop();
      bar.use('wall');
      bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.equal(last()[0] === 'create_wall' && last()[1].storey, 'Garage/Plan 1', 'a wall on the garage\'s storey, by building/storey');
      /** @type {any} */ (q('[data-model-tools-storey]')).items().find((x) => x.id === 'Huset/Plan 1').onSelect();
      bar.use('wall'); bar.use('wall');
      bar.tool.click(0, 50, {}); bar.tool.click(40, 50, {});
      assert.equal(last()[1].storey, 'Huset/Plan 1', 'and on the house\'s');
      // The write tools take a storey's name in another building, and a storey named building/storey.
      assert.ok(!writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 2' }], building: 'Huset' }).error && !writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 2' }], building: 'new-1' }).error, 'Plan 2 in both buildings');
      assert.equal(cs.ops.filter((op) => op.tool === 'create_wall').length, 2, 'both walls taken: ' + error());
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('model site: with neighbours\' buildings (K5) the storey menu lists the model\'s first building first, and its lowest storey is the one modelled on', async (assert) => {
    const tools = D.require('ui/bearbeta/model-tools');
    // As the facts give them: by elevation, so a neighbour's basement comes before the house's own.
    const model = [
      { name: 'Basement', elevation: -3, building: 'House 3' }, { name: 'Basement', elevation: -3, building: 'Byggnaden' },
      { name: '1st Floor', elevation: 0, building: 'House 3' }, { name: '1st Floor', elevation: 0, building: 'Byggnaden' }];
    const view = { tool: null, rayIfc: () => null, pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => model, buildings: () => ['Byggnaden', 'House 3'], add: () => ({}) });
    document.body.appendChild(bar.el);
    try {
      const items = /** @type {any} */ (bar.el.querySelector('[data-model-tools-storey]')).items().filter((o) => !o.separator && o.id !== 'new').map((o) => o.id);
      assert.deepEqual(items, ['Byggnaden/Basement', 'Byggnaden/1st Floor', 'House 3/Basement', 'House 3/1st Floor'], 'by building: ' + JSON.stringify(items));
      assert.equal(bar.state.storey, 'Byggnaden/Basement', 'the house\'s own basement first');
      return items.join(', ');
    } finally { bar.destroy(); bar.el.remove(); }
  });

  // ---- Terräng from a dataset of the workspace (data/terrain-source) ----------------------------------------------------------
  /** A LandXML TIN over 4 × 4 points 10 m apart from (E0, N0) in SWEREF 99 TM, each 10 m above the sea plus i + j. */
  function landXml() {
    const pts = []; const faces = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) pts.push(`<P id="${j * 4 + i + 1}">${N0 + 10 * j} ${E0 + 10 * i} ${10 + i + j}</P>`);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = j * 4 + i + 1; faces.push(`<F>${a} ${a + 1} ${a + 5}</F>`, `<F>${a} ${a + 5} ${a + 4}</F>`); }
    return `<?xml version="1.0" encoding="UTF-8"?>
<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2">
  <Units><Metric linearUnit="meter" areaUnit="squareMeter" volumeUnit="cubicMeter"/></Units>
  <CoordinateSystem epsgCode="3006"/>
  <Surfaces><Surface name="Mark"><Definition surfType="TIN"><Pnts>${pts.join('')}</Pnts><Faces>${faces.join('')}</Faces></Definition></Surface></Surfaces>
</LandXML>`;
  }
  /** A LAS 1.2 file of point format 0 without a system: points {x, y, z, cls}. */
  function lasFile(points) {
    const rec = 20; const head = 227; const n = points.length;
    const b = new Uint8Array(head + n * rec); const dv = new DataView(b.buffer);
    'LASF'.split('').forEach((c, i) => { b[i] = c.charCodeAt(0); });
    b[24] = 1; b[25] = 2;
    dv.setUint16(94, head, true); dv.setUint32(96, head, true); dv.setUint32(100, 0, true); b[104] = 0; dv.setUint16(105, rec, true); dv.setUint32(107, n, true);
    [0, 1, 2].forEach((k) => { dv.setFloat64(131 + k * 8, 0.001, true); dv.setFloat64(155 + k * 8, 0, true); });
    const axis = (k) => points.map((p) => [p.x, p.y, p.z][k]);
    [0, 1, 2].forEach((k) => { dv.setFloat64(179 + k * 16, Math.max(...axis(k)), true); dv.setFloat64(187 + k * 16, Math.min(...axis(k)), true); });
    points.forEach((p, i) => {
      const r = head + i * rec;
      dv.setInt32(r, Math.round(p.x * 1000), true); dv.setInt32(r + 4, Math.round(p.y * 1000), true); dv.setInt32(r + 8, Math.round(p.z * 1000), true);
      b[r + 14] = 0x09; b[r + 15] = p.cls;
    });
    return b;
  }
  /**
   * An IFC4 model in millimetres without a map conversion: its site placed at (1, 2, 0) m, and on it a terrain 0.5 m up whose Body
   * is an IfcPolygonalFaceSet of four squares over 3 × 3 points 10 m apart, each 1000 i + 250 j mm high.
   */
  function courseIfc() {
    const pts = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) pts.push(`(${i * 10000}.,${j * 10000}.,${1000 * i + 250 * j}.)`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('kurs.ifc','2026-12-19T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      "#1=IFCPROJECT('1xS3BCk291UvhgP2a6eflK',$,'Kurs',$,$,$,$,(#20),#10);", '#10=IFCUNITASSIGNMENT((#11));', '#11=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
      "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", '#21=IFCAXIS2PLACEMENT3D(#22,$,$);', '#22=IFCCARTESIANPOINT((0.,0.,0.));',
      "#30=IFCSITE('2xS3BCk291UvhgP2a6eflK',$,'Tomt',$,$,#31,$,$,.ELEMENT.,$,$,$,$,$);", '#31=IFCLOCALPLACEMENT($,#32);', '#32=IFCAXIS2PLACEMENT3D(#33,$,$);', '#33=IFCCARTESIANPOINT((1000.,2000.,0.));',
      "#40=IFCRELAGGREGATES('3xS3BCk291UvhgP2a6eflK',$,$,$,#1,(#30));",
      "#50=IFCGEOGRAPHICELEMENT('0xS3BCk291UvhgP2a6eflK',$,'Mark',$,$,#51,#54,$,.TERRAIN.);", '#51=IFCLOCALPLACEMENT(#31,#52);', '#52=IFCAXIS2PLACEMENT3D(#53,$,$);', '#53=IFCCARTESIANPOINT((0.,0.,500.));',
      '#54=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));', "#55=IFCSHAPEREPRESENTATION(#20,'Body','Tessellation',(#56));", '#56=IFCPOLYGONALFACESET(#57,.F.,(#60,#61,#62,#63),$);',
      `#57=IFCCARTESIANPOINTLIST3D((${pts.join(',')}));`,
      '#60=IFCINDEXEDPOLYGONALFACE((1,2,5,4));', '#61=IFCINDEXEDPOLYGONALFACE((2,3,6,5));', '#62=IFCINDEXEDPOLYGONALFACE((4,5,8,7));', '#63=IFCINDEXEDPOLYGONALFACE((5,6,9,8));',
      "#70=IFCRELCONTAINEDINSPATIALSTRUCTURE('4xS3BCk291UvhgP2a6eflK',$,$,$,(#50),#30);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }
  /** A table of points x, y, z. @param {number[][]} rows @param {string} [crs] */
  const pointTable = (name, rows, crs) => D.require('data/datasets').create({ name, columns: [{ name: 'x', type: 'real' }, { name: 'y', type: 'real' }, { name: 'z', type: 'real' }], rows, importOptions: crs ? { crs } : undefined });

  test('model site: Terräng from a dataset (a LandXML surface, a table of x, y, z, a point cloud and another model\'s terrain) gives create_terrain as the write tools take it, georeferenced or local', async (assert) => {
    await D.ensure(['ai', 'kontrollera', 'import']);
    const tools = D.require('ui/bearbeta/model-tools');
    const writeTools = D.require('ai/write-tools');
    const planCheck = D.require('data/plan-check');
    const datasets = D.require('data/datasets');
    const importer = D.require('io/import');
    const { t, i18n } = D.require('ui/base');
    const created = [];
    let records = [];
    const refresh = async () => { records = await datasets.list(); };
    let text = placed('1.', '0.');
    const cs = writeTools.create('terrain-source');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => writeTools.call(cs, name, args), ops: () => cs.ops, datasets: () => records,
      placement: async () => planCheck.placementOf(text), extent: () => ({ min: [0, 0, 0], max: [10, 8, 6] }) });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel);
    const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent;
    const note = () => (q('[data-model-tools-terrain-note]') || { textContent: '' }).textContent;
    const take = async (id) => {
      bar.render();
      set(q('[data-model-tools-terrain-source]'), id);
      /** @type {any} */ (q('[data-model-tools-terrain-take]')).querySelector('button').click();
      await until(() => !bar.state.terrain.busy, 20000, 'the terrain');
      return cs.ops[cs.ops.length - 1];
    };
    try {
      bar.use('terrain');
      set(q('[data-model-tools-terrain-from]'), 'dataset');
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.terrain.nodata'), 'no dataset to take it from yet');
      assert.equal(q('[data-model-tools-terrain-fetch]'), null, 'the terrain model\'s button gives way to the dataset\'s');

      // A LandXML surface in SWEREF 99 TM, the model placed by a map conversion: its own triangles, carried into the project.
      const surface = await importer.run(new File([landXml()], 'mark.xml'), { model: true }, null, 'Mark');
      created.push(surface.id);
      await refresh();
      bar.render();
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.terrain.hint.dataset'));
      const tin = await take(surface.id);
      assert.equal(error(), '', 'no error');
      assert.ok(tin && tin.tool === 'create_terrain' && tin.grid === null && tin.points.length === 16 && tin.triangles.length === 18, 'the TIN as it is: ' + JSON.stringify(tin && [tin.points.length, tin.triangles.length]));
      assert.equal(tin.name, 'Mark', 'named by the dataset');
      assert.ok(tin.points.every((p) => near(p[2], p[0] / 10 + p[1] / 10, 0.002)), 'heights less the map conversion\'s 10 m: ' + JSON.stringify(tin.points.slice(0, 4)));
      const p12 = tin.points.find((p) => near(p[0], 10, 1e-3) && near(p[1], 20, 1e-3));
      assert.ok(p12 && near(p12[2], 3, 0.002), 'at (10, 20) the height 3: ' + JSON.stringify(p12));
      const turn = (op, tri) => { const [a, b, c] = tri.map((i) => op.points[i]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
      assert.ok(tin.triangles.every((tri) => turn(tin, tri) > 0), 'counter-clockwise seen from above');
      // The same surface for a model off the map: told to place it first.
      text = UNPLACED;
      const before = cs.ops.length;
      await take(surface.id);
      assert.ok(error().startsWith(t('model.edit.terrain.crsnoplace', { crs: 'X' }).split('X')[0]) && cs.ops.length === before, 'a dataset in a system needs the model on the map: ' + error());

      // A table of x, y, z without a system, for a model off the map: its coordinates are the project's, a grid of a metre.
      const local = await pointTable('Inmätning', Array.from({ length: 20 }, (_, k) => [k % 5, Math.floor(k / 5), 5 + 0.1 * (k % 5) + 0.2 * Math.floor(k / 5)]));
      created.push(local.id);
      await refresh();
      bar.render();
      set(q('[data-model-tools-terrain-source]'), local.id);
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.terrain.hint.local'), 'the hint says the coordinates are taken as the project\'s');
      const grid = await take(local.id);
      assert.equal(error(), '', 'no error: ' + error());
      assert.ok(grid && grid.grid && grid.points === null, 'a grid');
      assert.deepEqual([grid.grid.origin, grid.grid.step, grid.grid.rows.length, grid.grid.rows[0].length], [[0, 0], 1, 4, 5], 'from the origin, four rows of five');
      assert.ok(grid.grid.rows.every((row, r) => row.every((z, i) => near(z, 5 + 0.1 * i + 0.2 * r, 1e-6))), 'each height where it was measured: ' + JSON.stringify(grid.grid.rows));
      assert.ok(note().includes(t('model.edit.terrain.local')), 'told that the coordinates were taken as they are: ' + note());
      // Too many points for the cell: refused with a bigger cell, nothing added.
      const far = await pointTable('Långt', Array.from({ length: 56 * 56 }, (_, k) => [(k % 56) * 1000 / 55, Math.floor(k / 56) * 1000 / 55, 1]));
      created.push(far.id);
      await refresh();
      set(q('[data-model-tools-terrain-width]'), '3000');
      const count = cs.ops.length;
      await take(far.id);
      assert.ok(error().startsWith(t('model.edit.terrain.big', { n: 'X', most: i18n.formatNumber(100000), cell: 'Y' }).split('X')[0]) && cs.ops.length === count, 'over the limits: ' + error());
      assert.ok(error().includes(i18n.formatNumber(3.4)), 'a cell that would do: ' + error());
      // A few points as far apart are a surface of their own, whatever the cell.
      const sparse = await pointTable('Glest', [[0, 0, 1], [1000, 0, 1], [0, 1000, 1], [1000, 1000, 2]]);
      created.push(sparse.id);
      await refresh();
      const wide = await take(sparse.id);
      assert.deepEqual([error(), wide.grid, wide.points.length, wide.triangles.length], ['', null, 4, 2], 'four corners, two triangles');
      assert.ok(note().includes(t('model.edit.terrain.cornered', { n: 4 })), 'and it says so: ' + note());
      set(q('[data-model-tools-terrain-width]'), '');

      // The same kind of table in SWEREF 99 TM for a model turned 90°: points and triangles in the project.
      text = placed('0.', '1.');
      const sweref = await pointTable('Mätning TM', Array.from({ length: 20 }, (_, k) => [E0 + (k % 5), N0 + Math.floor(k / 5), 10 + 0.1 * (k % 5) + 0.2 * Math.floor(k / 5)]), 'EPSG:3006');
      created.push(sweref.id);
      await refresh();
      const turned = await take(sweref.id);
      assert.equal(error(), '', 'no error: ' + error());
      assert.ok(turned.grid === null && turned.points.length === 20 && turned.triangles.length === 24, 'points and triangles: ' + JSON.stringify([turned.points && turned.points.length, turned.triangles && turned.triangles.length]));
      // E = E0 − y and N = N0 + x, so the height above the map conversion's is 0.1 (−y) + 0.2 x.
      assert.ok(turned.points.every((p) => near(p[2], -0.1 * p[1] + 0.2 * p[0], 0.002)), 'every height where it was measured');
      assert.ok(turned.triangles.every((tri) => turn(turned, tri) > 0), 'counter-clockwise');

      // A classified point cloud without a system: only its ground, the mean in each cell.
      text = UNPLACED;
      const cloud = [];
      for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) cloud.push({ x: i, y: j, z: 1 + 0.5 * i, cls: 2 }, { x: i + 0.2, y: j, z: 8, cls: 5 });
      const las = await importer.run(new File([lasFile(cloud)], 'moln.las'), {}, null, 'Moln');
      created.push(las.id);
      await refresh();
      const ground = await take(las.id);
      assert.equal(error(), '', 'no error: ' + error());
      assert.ok(ground.grid && ground.grid.rows.length === 6 && ground.grid.rows.every((row) => row.length === 6 && row.every((z, i) => near(z, 1 + 0.5 * i, 0.002))), 'the ground alone: ' + JSON.stringify(ground.grid && ground.grid.rows));
      assert.ok(note().includes(t('model.edit.terrain.ground')), 'told only the ground was used: ' + note());

      // Another IFC model's terrain (a polygonal face set in millimetres on a placed site), for a model off the map: as it is.
      const course = await D.require('data/model').createIfcDataset({ name: 'Kurs', fileName: 'kurs.ifc', bytes: new TextEncoder().encode(courseIfc()) });
      created.push(course.id);
      await refresh();
      set(q('[data-model-tools-terrain-source]'), course.id);
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.terrain.hint.ifc'));
      const ifc = await take(course.id);
      assert.equal(error(), '', 'no error: ' + error());
      assert.ok(ifc.grid === null && ifc.points.length === 9 && ifc.triangles.length === 8, 'four squares fanned to eight triangles: ' + JSON.stringify([ifc.points && ifc.points.length, ifc.triangles && ifc.triangles.length]));
      const mid = ifc.points.find((p) => near(p[0], 11, 1e-6) && near(p[1], 12, 1e-6));
      assert.ok(mid && near(mid[2], 1.75, 1e-6), 'metres along the placements: ' + JSON.stringify(ifc.points));
      assert.ok(ifc.points.every((p) => near(p[2], 0.5 + (p[0] - 1) / 10 + 0.25 * (p[1] - 2) / 10, 1e-6)), 'every height');
      assert.ok(ifc.triangles.every((tri) => turn(ifc, tri) > 0), 'counter-clockwise');
      assert.equal(cs.ops.filter((op) => op.tool === 'create_terrain').length, 6, 'the six that were taken, and not the one refused');
    } finally {
      bar.destroy(); bar.el.remove();
      for (const id of created) await datasets.remove(id).catch(() => {});
    }
  }, 90000);

  test('model site: the points of a dataset thinned to a grid (mean or lowest per cell), a surface read off on a grid and its own triangles kept', async (assert) => {
    await D.ensure(['ai']);
    const ts = D.require('data/terrain-source');
    // Two points in a cell: the mean, or the lowest; a point outside the box left out; too many nodes told with the extent.
    const pts = [0, 0, 1, 0.2, 0.1, 3, 1, 0, 2, 0, 1, 4, 1, 1, 5, 50, 50, 9];
    const mean = ts.gridOf(pts, 1, [-1, -1, 2, 2], 'mean', 1000);
    assert.deepEqual([mean.g.nx, mean.g.ny, mean.used], [2, 2, 5]);
    assert.deepEqual(Array.from(mean.g.z), [4, 5, 2, 2], 'from the north-west: (0, 1), (1, 1), (0, 0) the mean of 1 and 3, (1, 0)');
    const low = ts.gridOf(pts, 1, [-1, -1, 2, 2], 'min', 1000);
    assert.equal(low.g.z[2], 1, 'the lowest');
    assert.deepEqual(ts.gridOf(pts, 0.5, null, 'mean', 1000), { over: 101 * 101, width: 50, depth: 50 }, 'over the limit');
    const ground = ts.gridOf([0, 0, 1, 0, 0, 9, 1, 1, 2], 1, null, 'mean', 100, (i) => i !== 1);
    assert.equal(ground.g.z[2], 1, 'only the points kept');
    // Points sparser than the cell: Delaunay's triangles between them, which cover their hull once.
    const sparse = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) sparse.push(675000 + i * 5 + (i * j) % 2, 6580000 + j * 5, i + 2 * j);
    const cut = ts.delaunay(sparse); let area = 0;
    for (let k = 0; k < cut.length; k += 3) { const [a, b, c] = [cut[k], cut[k + 1], cut[k + 2]].map((i) => [sparse[i * 3], sparse[i * 3 + 1]]); area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
    assert.ok(new Set(cut).size === 30 && Math.abs(area - 515) < 1e-6, `every point a corner, and the hull covered: ${area}`);
    assert.equal(ts.delaunay([0, 0, 1, 1, 1, 1, 2, 2, 1]).length, 0, 'three in a row make none');
    const args = ts.gridArgs(mean.g, null, (x, y) => [x, y]);
    assert.deepEqual(args.grid, { origin: [0, 0], step: 1, rows: [[2, 2], [4, 5]] }, 'rows from the south');
    // A plane z = x + 2y over two triangles, read off every half metre, and kept as its own two triangles.
    const plane = [0, 0, 0, 2, 0, 2, 2, 2, 6, 0, 2, 4];
    const tris = [0, 1, 2, 0, 2, 3];
    const raster = ts.rasterOf(plane, tris, 0.5, null, 1000);
    assert.deepEqual([raster.g.nx, raster.g.ny], [5, 5]);
    const at = (i, k) => raster.g.z[(raster.g.ny - 1 - k) * raster.g.nx + i];
    assert.ok([[0, 0], [1, 3], [4, 4], [2, 1]].every(([i, k]) => Math.abs(at(i, k) - (0.5 * i + k)) < 1e-9), 'the plane\'s heights at the nodes');
    const own = ts.surfaceArgs(plane, [0, 2, 1, 0, 3, 2], null, (x, y) => [x + 100, y], 1);
    assert.equal(own.triangles.length, 2);
    assert.ok(own.triangles.every((tri) => { const [a, b, c] = tri.map((i) => own.points[i]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; }), 'turned counter-clockwise');
    assert.ok(own.points.some((p) => p[0] === 102 && p[1] === 2 && p[2] === 7), 'carried and raised: ' + JSON.stringify(own.points));
    // A box wholly inside one large triangle, one crossed with no corner in it, and a single place: every triangle that meets it (G659).
    const big = [0, 0, 0, 1000, 0, 1000, 0, 1000, 2000]; const height = (box) => { const r = ts.rasterOf(big, [0, 1, 2], 1, box, 1000); return r && [r.g.nx, r.g.ny, Math.round(r.g.z[(r.g.ny - 1) * r.g.nx] * 1000) / 1000]; };
    assert.deepEqual([height([200, 100, 202, 101]), height([200, 100, 200, 100]), height([600, 600, 610, 610])], [[3, 2, 400], [1, 1, 400], null], 'inside, one place, and beside the slanting edge within its bounds');
    assert.deepEqual([height([-10, 300, 5, 301])[2], height([499, 499, 520, 520])[2]], [600, 1497], 'crossed on its edges');
    assert.deepEqual([[200, 100, 202, 101], [600, 600, 610, 610], [-10, 300, 5, 301]].map((box) => [ts.surfaceArgs(big, [0, 1, 2], box, (x, y) => [x, y], 0), ts.surfaceArgs(big, [0, 2, 1], box, (x, y) => [x, y], 0)].map((r) => r.triangles.length)), [[1, 1], [0, 0], [1, 1]], 'its own triangles too, whichever way they turn');
    // A closed box: only the faces turned up.
    const box = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
    const top = ts.surfaceArgs(box, [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7], null, (x, y) => [x, y], 0);
    assert.ok(top.triangles.length === 2 && top.points.every((p) => p[2] === 1), 'the top of a solid: ' + JSON.stringify(top));
    assert.deepEqual(ts.xyzOf([{ name: 'E' }, { name: 'N' }, { name: 'Höjd' }]), { x: 'E', y: 'N', z: 'Höjd' });
    assert.equal(ts.xyzOf([{ name: 'x' }, { name: 'y' }]), null);
    return 'ok';
  });
})();
