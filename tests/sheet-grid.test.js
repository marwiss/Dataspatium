// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the grid (IfcGrid) on a model's drawings (P-870; viz/sheet-grid, viz/model-sheets), of what stands far from the building (P-887; viz/sheet-far) and of the ways to the drawings (P-868):
 * where the axes run and their tags stand, no tag over another however close the axes are, the sheet's room for them, the plan, the
 * section and the elevation in SVG, PDF and CAD, the setting that leaves the grid out, and the button Ritningar in Visualisera for the
 * chosen model and in Bearbeta's 2D, and the axes in the drawings written into the model (P-887: create_drawing's `axes`). Own test data (tests/fixtures/drawing-house), whose grid lies 47 m under the house.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const upright = (tag, x, a = -2, b = 10) => ({ tag, pts: [[x, a], [x, b]] }); const level = (tag, y) => ({ tag, pts: [[-2, y], [12, y]] });
  const storey = (grids) => ({ frame: { origin: [0, 0, 0], angle: 0 }, grids });
  /** The pairs of tags that lie over one another on the paper. @param {any[]} tags @param {number} scale */
  function over(tags, scale) {
    const f = 1000 / scale; const out = [];
    tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => { if (Math.abs(a.at[0] - b.at[0]) * f < a.half + b.half - 0.01 && Math.abs(a.at[1] - b.at[1]) * f < a.r + b.r - 0.01) out.push(a.tag + b.tag); }));
    return out;
  }
  const off = { left: 12, bottom: 16, right: 8, top: 8 };

  test('sheet grid: the tags stand above and to the right, apart, in two rows when one is too short, and each in the order of its axis', async (assert) => {
    const grid = await D.ensure(['kontrollera'], () => D.require('viz/sheet-grid')); const ext = [0, 0, 10, 8];
    const axes = grid.axesOf(storey([upright('A', 0), upright('B', 5), upright('Bdu', 5.2), upright('Bprsh1', 5.4), upright('C', 10), upright('C', 10), level('1', 0), level('2', 8), upright('Z', 40)]));
    assert.equal(axes.length, 8, 'an axis written twice is one');
    const got = grid.planGrid(axes, { ext, scale: 100, off });
    assert.deepEqual([got.lines.length, got.tags.map((x) => x.tag).sort().join()], [7, '1,2,A,B,Bdu,Bprsh1,C'], 'none for an axis far from the building');
    assert.deepEqual(over(got.tags, 100), []);
    const tag = (name) => got.tags.find((x) => x.tag === name);
    assert.ok(tag('A').at[0] === 0 && tag('A').at[1] > 8.8 && tag('1').at[0] > 10.8 && tag('1').at[1] === 0, 'straight on along its axis: ' + JSON.stringify(got.tags));
    assert.ok(tag('B').at[0] < 5 && tag('Bprsh1').at[0] > 5.4 && tag('Bdu').at[0] > tag('B').at[0] && tag('Bprsh1').half > tag('B').half, 'moved to each side in their order, a long tag in a longer frame');
    assert.ok(got.need[3] > 15 && got.need[3] < 25 && got.need[2] > 12, 'what they take outside the building: ' + got.need);
    // A section's mark at the same place keeps its letter and arrow.
    const marked = grid.planGrid(axes, { ext, scale: 100, off, marks: { top: [5] } });
    assert.ok(marked.tags.filter((x) => x.at[1] > 8).every((x) => Math.abs(x.at[0] - 5) * 10 >= x.half + 5.9), JSON.stringify(marked.tags)); assert.deepEqual(over(marked.tags, 100), []);
    // Twenty-five pairs 20 cm apart: one row at 1:100, two at 1:200, smaller where even two are too long.
    const many = grid.axesOf(storey(Array.from({ length: 50 }, (_v, i) => upright('A' + (i + 1), Math.floor(i / 2) * 2 + (i % 2) * 0.2, -5, 30))));
    for (const scale of [100, 200, 500]) {
      const x = grid.planGrid(many, { ext: [0, 0, 48.2, 25], scale, off }); assert.equal(x.tags.length, 50); assert.deepEqual(over(x.tags, scale), [], '1:' + scale);
      assert.equal(new Set(x.tags.map((y) => Math.round(y.at[1] * 100))).size, scale === 100 ? 1 : 2, 'rows at 1:' + scale); assert.equal(x.tags[0].q < 1, scale === 500);
      assert.ok(x.tags.every((y, i) => !i || y.at[0] > x.tags[i - 1].at[0]), 'in their order, so that no line to a tag crosses another');
    }
    // An axis that only reaches the lower side has its tag there; an arc has it at its end and a circle on its line.
    const round = (r, to) => ({ tag: 'R' + r, arc: {}, pts: Array.from({ length: 41 }, (_v, i) => [5 + r * Math.cos((i * to) / 40), 4 + r * Math.sin((i * to) / 40)]) });
    const odd = grid.planGrid(grid.axesOf(storey([upright('H', 3, -3, 2), round(3, Math.PI), round(2, Math.PI * 2), { tag: 'S', pts: [[5, 4], [16, 12]] }])), { ext, scale: 100, off });
    const at = (name) => odd.tags.find((x) => x.tag === name).at;
    assert.ok(at('H')[1] < -1.6 && at('S')[0] > 10.8 && Math.abs(Math.hypot(at('R3')[0] - 5, at('R3')[1] - 4) - 3) < 0.2 && Math.abs(Math.hypot(at('R2')[0] - 5, at('R2')[1] - 4) - 2) < 1e-6, JSON.stringify(odd.tags)); assert.deepEqual(over(odd.tags, 100), []);
    // Seen from the sides: only what runs straight into the picture, mirrored from the north.
    const plan = { storeys: [storey([upright('A', 0), upright('B', 5), level('1', 0), { tag: 'S', pts: [[0, 0], [5, 5]] }]), storey([upright('A', 0)])] };
    assert.deepEqual(['-y', '+y', '+x', '-x'].map((s) => grid.uprightOf(plan, s).map((a) => a.tag + (a.u || 0)).join()), ['A0,B5', 'B-5,A0', '10', '10']);
    const cut = (o) => grid.uprightGrid(grid.uprightOf(plan, '-y'), { ext: [0, 0, 10, 6], scale: 100, off: 3, ...o }).tags.length;
    assert.deepEqual([cut({}), cut({ near: 4 }), cut({ near: 14 }), cut({ far: -5 })], [2, 2, 0, 0], 'a section has those that it reaches');
    return 'ok';
  });

  test('sheet far: only a storey of proxies clear of the building is far, a roof of proxies is not, and a drawing of nothing else keeps it', (assert) => {
    const far = D.require('viz/sheet-far'); const box = (a, b) => ({ min: [0, 0, a], max: [10, 8, b] }); const boxes = { 1: box(0, 3), 2: box(3, 6), 3: box(-47, -46), 4: box(6, 9), 5: box(-1, 0) };
    const join = (ids) => ({ min: [0, 0, Math.min(...ids.map((id) => boxes[id].min[2]))], max: [10, 8, Math.max(...ids.map((id) => boxes[id].max[2]))] });
    const storey = (name, ...ids) => ({ name, floor: join(ids).min[2], ids, box: join(ids) }); const P = 'IfcBuildingElementProxy';
    const of = (cls, ...storeys) => far.of(storeys, storeys.flatMap((s) => s.ids), (id) => cls[id] || P, join);
    const got = of({ 1: 'IfcWall', 2: 'IfcSlab' }, storey('Hav', 3), storey('Plan 1', 1), storey('Plan 2', 2), storey('Tak', 4));
    assert.deepEqual([got.storeys.map((s) => s.name), Array.from(got.ids), got.rest.min[2], got.rest.max[2]], [['Hav'], [3], 0, 9], 'the roof stands on the building');
    assert.deepEqual([of({ 1: 'IfcWall', 3: 'IfcWall' }, storey('Hav', 3), storey('Plan 1', 1)).ids.size, of({ 1: 'IfcWall' }, storey('Grund', 5), storey('Plan 1', 1)).ids.size, of({}, storey('Hav', 3), storey('Plan 1', 1)).ids.size], [0, 0, 0], 'a wall far down is a part, a proxy close to the house stays, and a model of proxies alone is whole');
    assert.deepEqual([far.without([1, 3], got.ids), far.without([3], got.ids), far.without([1], got.ids)], [{ ids: [1], left: [3] }, { ids: [3], left: [] }, { ids: [1], left: [] }]);
    const said = (names) => far.linesOf(got.storeys, [3], new Map(names), String)[0];
    assert.equal(said([[3, 'Riktkub']]), t('drawing.view.far', { what: 'Riktkub', storey: 'Hav', floor: '-47' })); assert.ok(said([]).includes(t('drawing.view.far.count', { n: 1 })), 'counted without a name');
    return 'ok';
  });

  /** @param {(o: {house: any, of: (...list: any[]) => Promise<any[]>}) => Promise<any>} fn */
  async function withHouse(name, fn) {
    const datasets = D.require('data/datasets'); const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({ gridAt: -47 }), { format: 'model' }, null, name);
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      return await fn({ house, of: async (...list) => (await sheets.sheetsOf(await datasets.get(house.id), { drawings: list })).sheets });
    } finally { await datasets.remove(house.id).catch(() => {}); }
  }

  test('sheet grid: a plan, a section and an elevation have the model\'s axes with their tags, on paper and in CAD, and none when the setting is off', async (assert) => {
    await withHouse('Rutnätsritningar', async ({ of }) => {
      const build = D.require('viz/plan-sheet').build; const A = { kind: 'section', id: 'A', axis: 'y', at: 4 }; const B = { kind: 'section', id: 'B', axis: 'x', at: 5 }; const S = { kind: 'elevation', side: '-y' };
      const all = await of({ ...PLAN, legend: true }, A, B, S, { ...PLAN, grid: false }, { ...PLAN, crop: [4, 5, 11, 9] }, { ...PLAN, also: [A] });
      const [plan, section, across, elevation, without, part, both] = all; const tags = (o) => o.facts.grid.tags.map((x) => x.tag).sort().join();
      assert.equal(tags(plan), '1,2,A,B,BEu,Bdu,Bprsh1,C', 'the grid that the file has 47 m under the house'); assert.equal(tags(section), 'A,B,BEu,Bdu,Bprsh1,C'); assert.equal(tags(across), '1,2'); assert.equal(tags(elevation), 'A,B,BEu,Bdu,Bprsh1,C');
      assert.ok(!without.facts.grid && tags(part) === '2,B,BEu,Bdu,Bprsh1,C', 'none when it is off, and a part has the axes that cross it: ' + tags(part));
      assert.ok(section.facts.height < 10 && section.facts.levels === 2, 'the storey at sea level is no level of a section: ' + section.facts.height);
      // P-887: the cube that stands with the grid is named on the sheet and has no part in the extent, nor in the drawing as IFC holds it.
      const { signed } = { signed: '−47' };
      for (const o of [section, across, elevation]) {
        assert.ok(o.facts.height < 10 && o.facts.levels === 2 && o.ifc.volume.height < 20, o.label + ': ' + [o.facts.height, o.facts.levels, o.ifc.volume.height].join());
        assert.ok(o.facts.reserve.includes('Riktkub') && o.facts.reserve.includes('Havsnivå') && o.facts.reserve.includes('−47') && JSON.stringify(o.site.sections).includes('Riktkub'), o.label + ': ' + o.facts.reserve);
      }
      assert.ok(elevation.facts.width < 11.5, 'the roof\'s width: ' + elevation.facts.width);
      for (const o of [plan, section, across, elevation, part]) {
        assert.deepEqual(over(o.facts.grid.tags, o.scale), [], o.label);
        // Every tag whole within the frame, whose middle is the focus's: a drawing that stands higher for the declaration has its focus lower.
        const mm = o.scale / 1000; const p = o.site.focus; const paper = D.require('viz/model-sheet-parts').frameOf(o.paper, o.orientation); const w = (paper.w * mm) / 2; const hh = (paper.h * mm) / 2; const f = [(p[0] + p[2]) / 2 - w, (p[1] + p[3]) / 2 - hh, (p[0] + p[2]) / 2 + w, (p[1] + p[3]) / 2 + hh];
        assert.ok(o.facts.grid.tags.every((x) => x.at[0] - x.half * mm >= f[0] && x.at[0] + x.half * mm <= f[2] && x.at[1] - x.r * mm >= f[1] && x.at[1] + x.r * mm <= f[3]), o.label + ': ' + JSON.stringify([f, o.facts.grid.tags.map((x) => x.at)]));
      }
      const svg = build(plan).pages[0]; const axisLines = (s) => (s.match(/stroke-dasharray="8[ ,]1\.5[ ,]0\.5[ ,]1\.5"/g) || []).length;
      assert.ok(axisLines(svg) >= 8 && !axisLines(build(without).pages[0]) && svg.includes('>Bprsh1<'), 'thin and chain-dotted: ' + axisLines(svg));
      assert.ok(plan.facts.legend.includes(t('drawing.legend.grid')) && build(both).pages[0].includes('>Bprsh1<'), 'in the legend, and with others on a sheet');
      assert.ok((await D.require('viz/plan-sheet').toPdf(build(plan))), 'as a PDF');
      const dxf = await D.require('viz/model-dxf').fromSheets([plan, section], { units: 'm' }); assert.ok(dxf.layers.includes('GRID'), dxf.layers.join());
      assert.ok(!(await D.require('viz/model-dxf').fromSheets([without])).layers.includes('GRID'));
      // The setting is the drawing's, kept when it is off, and goes along with a template.
      const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
      assert.deepEqual([read({ ...PLAN, grid: false }).grid, 'grid' in read({ ...PLAN, grid: true })], [false, false]);
      const templates = D.require('data/drawing-templates'); const other = { ...S }; templates.apply(templates.from({ ...PLAN, grid: false }, ['content']), other); assert.equal(other.grid, false);
    });
    return 'ok';
  }, 240000);

  test('sheet grid: an axis goes along to IFC once, an arc in one line of at most a hundred points, and the ones a drawing cannot hold are told', async (assert) => {
    const grid = await D.ensure(['kontrollera'], () => D.require('viz/sheet-grid')); const sheets = D.require('viz/model-sheets'); const G = '0Dataspatium0000000023';
    const own = (a) => ({ guid: G, ...a }); const ext = [0, 0, 10, 8]; const frame = { origin: [2, 1, 3], angle: 0 };
    const arc = own({ tag: 'R', arc: {}, pts: Array.from({ length: 301 }, (_v, i) => [5 + 4.8 * Math.cos((i * Math.PI) / 300), 4 + 4.8 * Math.sin((i * Math.PI) / 300)]) });
    const got = grid.planGrid(grid.axesOf(storey([own(upright('A', 0)), own(level('1', 0)), own(upright('', 4)), arc])), { ext, scale: 100, off });
    const plan = sheets.planIfcOf({ name: 'Plan 1', floor: 3 }, ext, 100, { cut: 1.2, depth: 1.2, frame, grid: got }); const of = (tag) => plan.axes.find((a) => a.tag === tag).points;
    assert.deepEqual([plan.axes.map((a) => a.grid + a.tag).sort(), plan.nameless], [[G + '1', G + 'A', G + 'R'], 1], 'one without a tag stays behind');
    assert.ok(of('A').length === 2 && of('A').every((p) => p[0] === -2 && Math.abs(p[2] - 1.2) < 1e-9), 'in the storey\'s coordinates on the cut: ' + JSON.stringify(of('A')));
    assert.ok(of('R').length > 20 && of('R').length <= 100 && of('R').every((p) => Math.abs(Math.hypot(p[0] + 2 - 5, p[1] + 1 - 4) - 4.8) < 0.01), 'the arc on its circle, in one line: ' + of('R').length);
    const twice = grid.uprightGrid([{ tag: 'A', guid: G, u: 2.004999, from: 0, to: 5 }, { tag: 'A', guid: G, u: 2.005001, from: 0, to: 5 }], { ext, scale: 100, off: 3 });
    assert.deepEqual(['-y', '+y'].map((side) => sheets.elevationIfcOf(side, ext, 100, { min: [0, 0, 0], max: [10, 8, 6] }, { grid: twice }).axes.map((a) => a.points[0][0])), [[2.005], [-2.005]], 'the same axis on two storeys is one, mirrored from the north');
    assert.ok(!('axes' in sheets.sectionIfcOf('y', 4, ext, 100, 4)), 'none when none is drawn');
    await withHouse('Rutnät i IFC', async ({ house }) => {
      const datasets = D.require('data/datasets'); const drawings = D.require('data/model-drawings'); const ds = await datasets.get(house.id); const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools'));
      const list = [PLAN, { kind: 'section', id: 'A', axis: 'y', at: 4 }, { ...PLAN, grid: false }]; const real = drawings.inModel;
      try {
        const { steps, axesLeft } = await sheets.ifcStepsOf(ds, { drawings: list }); const made = steps.filter((s) => s.tool === 'create_drawing').map((s) => s.args);
        assert.deepEqual(made.map((a) => (a.axes || []).map((x) => x.tag).sort().join()), ['1,2,A,B,BEu,Bdu,Bprsh1,C', 'A,B,BEu,Bdu,Bprsh1,C', '']); assert.deepEqual(axesLeft, []);
        assert.ok(made[1].axes.every((a) => a.grid.length === 22 && a.points.length === 2 && a.points.every((p) => p[1] === 4)), 'on the section\'s plane: ' + JSON.stringify(made[1].axes));
        const cs = writeTools.create(house.id); for (const args of made) { const out = writeTools.call(cs, 'create_drawing', args); assert.ok(out.ok, JSON.stringify(out)); }
        assert.deepEqual(writeTools.toWheel(cs)[1].axes, made[1].axes, 'as they are to the core');
        for (const [axes, words] of [[[{ ...made[1].axes[0], points: [[0, 0, 0]] }], '2 to 100'], [[{ grid: 'G', points: [] }], 'must be {grid'], [Array(501).fill(made[1].axes[0]), 'at most 500']]) assert.ok(String(writeTools.call(cs, 'update_drawing', { id: 'new-1', axes }).error).includes(words), words);
        assert.equal(writeTools.rebase({ axes: [{ grid: 'new-1', tag: 'A', points: [] }] }, 2).axes[0].grid, 'new-3');
        // One that the model has: its axes replaced, and gone when the grid is off.
        drawings.inModel = async () => [{ id: 9, guid: '3DrawingPlan0000000001', name: 'x' }];
        const again = async (d) => (await sheets.ifcStepsOf(ds, { drawings: [{ ...d, ifc: '3DrawingPlan0000000001' }] })).steps[0]; const [on, gone] = [await again(PLAN), await again({ ...PLAN, grid: false })];
        assert.deepEqual([on.tool, on.args.axes.length, gone.tool, gone.args.axes], ['update_drawing', 8, 'update_drawing', []]);
      } finally { drawings.inModel = real; }
      // The form says that IFC2X3 holds none, and hands no steps over.
      await D.require('data/model-drawings').write(house.id, { drawings: [PLAN] }); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      const get = datasets.get; const handed = []; const host = document.createElement('div'); let form = null;
      datasets.get = async (id) => { const m = await get(id); return id === house.id ? Object.assign({}, m, { model: Object.assign({}, m.model, { schema: 'IFC2X3' }) }) : m; };
      try {
        form = formMod.create(house.id, { index: 0 }, { ctx: { store: { set: (x) => handed.push(x) }, shell: { activate() {} } } }); host.append(form.side, form.preview); document.body.append(host);
        await waitFor(() => host.querySelector('[data-drawing-preview]') && host.querySelector('[data-drawing-preview]').getAttribute('src'), 60000, 'the preview');
        const button = await waitFor(() => host.querySelector('[data-drawing-write]'), 5000, 'the button'); (button.querySelector('button') || button).click();
        await waitFor(() => host.textContent.includes(t('drawing.form.write.schema')), 5000, 'why not'); assert.equal(handed.length, 0);
      } finally { datasets.get = get; if (form) form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);

  test('sheet grid: the core writes the axes on the drawings as IfcAnnotation GRID assigned to the IfcGrid', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await withHouse('Rutnät i IFC Python', async ({ house }) => {
      const sheets = D.require('viz/model-sheets'); const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const { bridge } = D.require('data/python-bridge');
      const { steps } = await sheets.ifcStepsOf(await D.require('data/datasets').get(house.id), { drawings: [PLAN, { kind: 'section', id: 'A', axis: 'y', at: 4 }, { kind: 'elevation', side: '+x' }] }); const want = steps.flatMap((s) => s.args.axes || []);
      await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python');
      const cs = writeTools.create(house.id); for (const s of steps) { const out = writeTools.call(cs, s.tool, writeTools.rebase(s.args, cs.refs)); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      const { report, bytes } = await D.require('data/ifc-ops').previewChangeset(house.id, writeTools.toWheel(cs), { changesetId: cs.id }); assert.equal(report.errors, 0, JSON.stringify(report.findings));
      const text = new TextDecoder().decode(bytes); const tags = (re) => Array.from(text.matchAll(re), (m) => m[1]).sort().join();
      assert.equal(tags(/=IFCANNOTATION\('[^']{22}',[^,]*,'([^']*)',[^,]*,'GRID'/g), want.map((a) => a.tag).sort().join(), 'each axis on each drawing'); assert.ok(want.length >= 14, String(want.length));
      assert.ok((text.match(/=IFCRELASSIGNSTOPRODUCT\(/g) || []).length >= want.length);
    });
    return 'ok';
  }, 600000);

  test('sheet grid: Ritningar is one press away in Visualisera for the chosen model and in Bearbeta\'s 2D, and the form turns the grid off and on', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (el) => (el.querySelector('button') || el).click();
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await withHouse('Vägen till ritningarna', async ({ house }) => {
        const drawings = D.require('data/model-drawings'); await waitFor(() => shell.store.get().datasets.some((d) => d.id === house.id), 10000, 'the model in the store');
        shell.store.set({ selectedId: house.id }); shell.activate('visualisera');
        const first = await waitFor(() => q('[data-viz-drawings]'), 30000, 'Ritningar in the gallery\'s head');
        assert.ok(first.closest('.dm-view-head') && first.textContent.includes(t('model.drawings')) && root.querySelectorAll('.dm-center .dm-view-head dm-button').length === 1, 'the head\'s one action');
        shell.store.set({ selectedId: null }); await waitFor(() => !q('[data-viz-drawings]'), 5000, 'none without a model chosen'); shell.store.set({ selectedId: house.id });
        press(await waitFor(() => q('[data-viz-drawings]'), 5000, 'and back'));
        const about = await waitFor(() => { const e = q('[data-drawing-about]'); return e && /1:\d/.test(e.textContent) && e; }, 90000, 'the first drawing');
        const sw = await waitFor(() => q('[data-drawing-grid]'), 10000, 'Rutnät among the drawing\'s settings'); assert.ok(sw.checked, 'on from the start');
        const kept = async () => (await drawings.read(house.id)).drawings.map((d) => d.grid);
        const turn = (on) => { const e = q('[data-drawing-grid]'); e.checked = on; e.dispatchEvent(new Event('change', { bubbles: true })); };
        turn(false); await waitFor(async () => (await kept()).includes(false), 30000, 'off, kept'); turn(true); await waitFor(async () => !(await kept()).includes(false), 30000, 'on again');
        assert.ok(about.isConnected);
        // Skriv ut (X2): the sheet alone on paper of its own size, and taken away when the printing is over.
        const printBtn = await waitFor(() => { const e = q('[data-drawing-print]'); return e && !e.hidden && e; }, 10000, 'Skriv ut with a drawing shown'); const real = window.print; let seen = /** @type {any} */ (null);
        window.print = () => { const sheets = Array.from(document.querySelectorAll('.dm-print-sheet > svg')); seen = { n: sheets.length, wide: sheets.map((x) => parseFloat(x.getAttribute('width') || '')), page: Array.from(document.head.querySelectorAll('style'), (x) => x.textContent || '').find((x) => /@page/.test(x)), alone: document.documentElement.classList.contains('dm-printing'), ids: sheets.every((x) => Array.from(x.querySelectorAll('[id]')).every((e) => document.querySelectorAll('#' + CSS.escape(e.id)).length === 1)) }; };
        try { press(printBtn); await waitFor(() => seen, 60000, 'the print box'); } finally { window.print = real; }
        assert.ok(seen.n >= 1 && seen.alone && seen.ids && seen.page.includes(`@page { size: ${seen.wide[0]}mm `), 'the sheet on its own paper: ' + JSON.stringify(seen));
        window.dispatchEvent(new Event('afterprint')); assert.ok(!document.querySelector('.dm-print-sheets') && !document.documentElement.classList.contains('dm-printing'), 'the app as it was');
        // And in the 3D view there is nothing to print; all the drawings in one file are one press from the export.
        press(q('[data-chart-tool="export"]')); press(await waitFor(() => q('dialog[open] [data-export-all-drawings]') || document.querySelector('dialog[open] [data-export-all-drawings]'), 5000, 'all the drawings')); await waitFor(() => shell.store.get().mode === 'exportera' && Array.from(root.querySelectorAll('.dm-center dm-select')).some((x) => /** @type {any} */ (x).value === 'model-drawings'), 20000, 'Exportera with the drawings chosen');
        // From the model: Ritningar beside the tabs, in Bearbeta and in Rita, in 3D and in 2D (X2); from a storey in plan to its own drawing.
        shell.activate('bearbeta'); assert.ok(await waitFor(() => q('.dm-view-tabs-wrap [data-model-drawings-head]'), 60000, 'beside the tabs in Bearbeta')); await waitFor(() => q('[data-model-draw]'), 30000, 'Rita is still the main action there');
        shell.activate('rita'); await waitFor(() => q('[data-model-head]'), 60000, 'the model\'s head');
        const menu = await waitFor(() => q('[data-model-tools-storey]'), 60000, 'the storey menu'); (await waitFor(() => menu.items().find((x) => x.id === 'Plan 1'), 30000, 'Plan 1')).onSelect();
        assert.ok(q('.dm-view-tabs-wrap [data-model-drawings-head]'), 'beside the tabs in 3D too'); assert.ok(q('[data-model-group-items="view"] [data-model-drawings]'));
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        await waitFor(() => q('[data-model-plan] .dm-model-plan-map'), 60000, 'the storey in plan'); const button = await waitFor(() => q('.dm-view-tabs-wrap [data-model-drawings-head]'), 30000, 'Ritningar in the head'); assert.ok(button.getBoundingClientRect().width > 40 && !button.closest('[hidden]'));
        { const b = button.getBoundingClientRect(); const tabs = q('[data-view-tabs]').getBoundingClientRect(); const head = q('[data-model-head]').getBoundingClientRect(); assert.ok(b.left >= tabs.right - 1 && b.right <= head.right + 1 && b.top < tabs.bottom, `beside the tabs, inside the head: ${JSON.stringify([b, tabs, head])}`); }
        press(button); const pick = await waitFor(() => q('[data-drawing-pick]'), 60000, 'the drawings');
        const i = (await drawings.read(house.id)).drawings.findIndex((d) => d.kind === 'plan' && d.storey === 'Plan 1'); assert.equal(pick.value, String(i), 'the storey\'s own drawing');
        // Opened with 2D asked for: the action stands in the head from the start, while the 3D view is drawn and the storey is not shown
        // yet. When it came later it moved the tabs in a narrow head, and a finger on its way to 2D opened the drawings.
        shell.store.set({ openModelPlan: { datasetId: house.id } }); shell.activate('rita'); const early = [];
        for (const until = performance.now() + 90000; !q('[data-model-plan] .dm-model-plan-map') && performance.now() < until;) { if (q('.dm-model-loading') && q('[data-view-tabs]')) early.push(!!q('.dm-view-tabs-wrap [data-model-drawings-head]')); await new Promise((r) => setTimeout(r, 15)); }
        assert.ok(q('[data-model-plan] .dm-model-plan-map'), 'the storey in plan'); assert.ok(early.length && early.every(Boolean), `Ritningar in the head while the view is drawn: ${JSON.stringify(early)}`);
      });
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 300000);
})();
