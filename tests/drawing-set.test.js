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
  const count = (text, c) => (text.match(new RegExp(`=\\s*${c}\\(`, 'gi')) || []).length;
  const near = (a, b, tol = 0.02) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);

  test('drawing set: the commands say the heights with their source, give the storeys the model lacks, and tell what no drawing shows', async (assert) => {
    const doc = await pdf('Ritningar'); const m = await D.require('io/import').run(new File([EMPTY], 'Hus.ifc'), { format: 'ifc' }, null, 'Hus'); made.push(m.id);
    const got = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); assert.deepEqual(got.pages.map((x) => [x.page, x.kind, x.scale, x.scale_stated]), [[3, 'section', 100, true], [4, 'elevation', 100, true]]);
    assert.deepEqual(got.storeys.map((x) => [x.name, x.level, x.in_model, x.sure, x.from.length]), [['Plan 1', 0, 0, true, 2], ['Plan 2', 2.8, null, true, 2]]); assert.ok(/SEKTION A-A/.test(got.storeys[1].from[0]) && /3/.test(got.storeys[1].from[0]), got.storeys[1].from[0]);
    assert.deepEqual(got.floors.map((x) => [x.storey, x.thickness, x.in_model]), [['Plan 1', 0.3, false], ['Plan 2', 0.3, false]]); assert.deepEqual([got.roof.shape, got.roof.pitch, got.roof.eaves, got.roof.ridge], ['gable', 30, 5.2, 7.509]);
    assert.deepEqual(got.steps.map((x) => [x.tool, (x.arguments.storeys || []).map((y) => [y.name, y.elevation])]), [['create_storeys_and_grid', [['Plan 2', 2.8]]]], 'no floor or roof before there are walls'); assert.equal((await run(assert, 'check_model_changes', { dataset: m.id, steps: got.steps })).wrong, 0);
    await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page: 1, origin: [-11, -9.5] }); const was = await datasets.version(m.id); const parts = await run(assert, 'read_drawing_parts', { dataset: m.id, heights_from: doc.id }); const told = JSON.stringify([parts.finds, parts.notes]);
    const of = (kind) => parts.finds.filter((x) => x.kind === kind).map((x) => [x.points[0][1] < 1 ? 'south' : x.points[0][1] > 7 ? 'north' : 'inside', x.height, x.sill, x.sure, !!x.height_from]).sort();
    assert.deepEqual(of('window'), [['north', null, null, false, false], ['north', null, null, false, false], ['south', 1.5, 0.6, true, true], ['south', 1.5, 0.6, true, true]], told); assert.deepEqual(of('door'), [['inside', null, null, true, false], ['south', 2.1, 0, true, true]], told);
    assert.deepEqual([parts.measures.wall_height, parts.measures.slab_thickness], [2.8, 0.3], told); assert.equal((await run(assert, 'check_model_changes', { dataset: m.id, steps: parts.steps })).wrong, 0);
    const plain = await run(assert, 'read_drawing_parts', { dataset: m.id }); assert.ok(plain.finds.every((x) => !('height' in x)), 'as before without heights_from'); assert.equal(plain.measures.wall_height, 3); assert.equal(await datasets.version(m.id), was, 'reading changes nothing');
    const none = await commands.run('read_drawing_heights', { dataset: m.id, drawing: m.id }); assert.ok(!none.ok && /PDF/.test(none.error), JSON.stringify(none));
    return told.slice(0, 300);
  }, 120000);

  test('drawing set: a grid on another storey is the building\'s own, drafted or not, and a new one never takes a name that is used', (assert) => {
    const { gridsBeside } = D.require('data/drawing-finds'); const frame = { origin: [0, 0], angle: 0 }; const plan = (name, grids = []) => ({ key: name, plan: { name, elevation: 0, frame, own: frame, grids } });
    const one = plan('Plan 1', [{ name: 'Rutnät', tag: 'a', pts: [[0, 1], [9, 1]] }]); const two = plan('Plan 2'); const ops = [{ tool: 'create_grid', container: 'Plan 1', name: 'Rutnät 2', u_axes: [{ tag: 'B', start: [0, 7], end: [9, 7] }], v_axes: [] }];
    const got = gridsBeside([one, two], ops, 'Plan 2', two.plan, 'Rutnät'); assert.deepEqual([got.name, got.lines.map((x) => [x.tag, x.c])], ['Rutnät 3', [['A', [0, 1]], ['B', [0, 7]]]]);
    const own = gridsBeside([one, two], [], 'Plan 1', one.plan, 'Rutnät'); assert.deepEqual([own.name, own.lines.length], ['Rutnät 2', 0]); assert.equal(gridsBeside([two], [], 'Plan 2', two.plan, 'Rutnät').name, 'Rutnät'); return 'ok';
  });

  test('drawing set: the whole house by the commands, from an empty model to walls, openings, floors and a roof of the heights drawn (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'model-new'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const doc = await pdf('Husritning'); const m = await run(assert, 'create_dataset', { kind: 'model', name: 'Huset på fyra blad', values: { storey: 'Plan 1', elevation: 0 } }); made.push(m.id);
    const change = async (steps, what) => { const tried = await run(assert, 'check_model_changes', { dataset: m.id, steps }); assert.equal(tried.wrong, 0, what + ': ' + JSON.stringify(tried.steps)); const got = await run(assert, 'change_model', { dataset: m.id, steps, note: what }); assert.ok(got.done, what + ' was not made: ' + JSON.stringify([got.wrong, got.preview && got.preview.findings])); return got; };
    await change((await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id })).steps, 'the storeys');
    for (const [n, storey] of [[1, 'Plan 1'], [2, 'Plan 2']]) {
      const laid = await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page: n, storey, ...(n === 1 ? { drawing_points: [[111.5, 96.5], [228.5, 96.5]], model_points: [[0.15, 0.15], [11.85, 0.15]] } : {}) }); assert.deepEqual([laid.placed_by, laid.place_sure], [n === 1 ? 'points' : 'grid', true], JSON.stringify(laid));
      const parts = await run(assert, 'read_drawing_parts', { dataset: m.id, underlay: n, heights_from: doc.id }); await change(parts.steps, storey);
    }
    const last = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); assert.deepEqual(last.steps.map((x) => x.tool), ['create_slab', 'create_slab', 'create_roof'], JSON.stringify([last.floors, last.roof]));
    const [ground, floor, roof] = last.steps.map((x) => x.arguments); assert.deepEqual([ground.thickness, floor.thickness, roof.pitch, roof.ridge, roof.base, roof.overhang], [0.3, 0.3, 30, 'x', 2.4, 0.5], JSON.stringify(last.steps));
    const box = (ring) => [0, 1].flatMap((i) => [Math.min(...ring.map((p) => p[i])), Math.max(...ring.map((p) => p[i]))]); assert.ok(near(box(ground.outline), [0, 12, 0, 8]) && near(box(floor.outline), [0.3, 11.7, 0.3, 7.7]), 'the floor on the ground out under the walls, the one above between them: ' + JSON.stringify([ground.outline, floor.outline]));
    await change(last.steps, 'the floors and the roof'); const after = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: doc.id }); assert.deepEqual([after.steps, after.floors.map((x) => x.in_model), after.roof.in_model], [[], [true, true], true], 'nothing twice');
    const text = new TextDecoder().decode((await D.require('data/model').original(m.id)).bytes); assert.deepEqual(['IfcWall', 'IfcDoor', 'IfcWindow', 'IfcSpace', 'IfcRoof', 'IfcBuildingStorey', 'IfcGridAxis'].map((c) => count(text, c)), [11, 4, 9, 5, 1, 2, 5]);
    return JSON.stringify(last.roof);
  }, 900000);

  /** Pages of the house's PDF as one DXF in millimetres, 40 m from each other. */
  const dxfOf = async (doc, pages, name) => {
    const ents = []; let x0 = 0;
    for (const n of pages) {
      const { items } = (await page(doc, n)).source; const mm = (p) => [p[0] * FACTOR * 1000 + x0, p[1] * FACTOR * 1000]; const all = items.flatMap((x) => (x.c ? [x.c] : x.pts)); const left = Math.min(...all.map((p) => p[0])) * FACTOR * 1000; const right = Math.max(...all.map((p) => p[0])) * FACTOR * 1000; x0 -= left;
      for (const x of items) {
        if (x.kind === 'text') { const [a, b] = mm(x.c); const h = x.h * FACTOR * 1000; ents.push([0, 'TEXT', 8, 'TEXT', 10, a - h * 0.4 * x.text.length, 20, b - h / 2, 40, h, 1, x.text]); continue; }
        const pts = x.pts.map(mm); ents.push([0, 'LWPOLYLINE', 8, String(x.layer || 'LINES'), 90, pts.length, 70, x.closed ? 1 : 0, ...pts.flatMap((p) => [10, p[0], 20, p[1]])]);
      }
      x0 += right + 40000;
    }
    const text = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
    const d = await D.require('io/import').run(new File([text], name + '.dxf'), { format: 'model' }, null, name); made.push(d.id); return d;
  };

  test('drawing set P-2993: the heights out of a DXF with the section and the elevation beside the plan, by the command and for a plan in another file', async (assert) => {
    await D.ensure(['bearbeta', 'ai']); const doc = await pdf('Källa'); const d = await dxfOf(doc, [1, 3, 4], 'Hus i DXF'); const m = await D.require('io/import').run(new File([EMPTY], 'Hus.ifc'), { format: 'ifc' }, null, 'Hus DXF'); made.push(m.id);
    const got = await run(assert, 'read_drawing_heights', { dataset: m.id, drawing: d.id }); const told = JSON.stringify([got.pages, got.notes]);
    assert.deepEqual(got.pages.map((x) => [x.page, x.kind]), [[2, 'section'], [3, 'elevation']], told); assert.deepEqual(got.storeys.map((x) => [x.name, x.level, x.sure, x.from.length]), [['Plan 1', 0, true, 2], ['Plan 2', 2.8, true, 2]], told);
    assert.deepEqual([got.floors.map((x) => [x.storey, x.thickness]), got.roof.shape, got.roof.pitch, got.roof.eaves, got.roof.ridge], [[['Plan 1', 0.3], ['Plan 2', 0.3]], 'gable', 30, 5.2, 7.509]); assert.ok(got.storeys[1].from[0].includes('Hus i DXF'), 'said with the file: ' + got.storeys[1].from[0]);
    await run(assert, 'add_underlay', { dataset: m.id, drawing: doc.id, page: 1, origin: [-11, -9.5] }); const parts = await run(assert, 'read_drawing_parts', { dataset: m.id, heights_from: d.id }); assert.deepEqual([parts.measures.wall_height, parts.measures.slab_thickness], [2.8, 0.3]);
    // Bygg delar on a plan alone in its file: the file with the sections is chosen in the dialog.
    const alone = await dxfOf(doc, [1], 'Bara planen'); const ui = D.require('ui/bearbeta/drawing-parts'); const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.appendChild(el);
    const plan = (name, z) => ({ name, elevation: z, frame: { origin: [0, 0, z], angle: 0 }, outlines: [], axes: [], grids: [], fills: [] }); const PLANS = { 'Plan 1': plan('Plan 1', 0) }; const view = await D.require('viz/ol-storey').create(el, PLANS['Plan 1']); let panel = /** @type {any} */ (null); ui.forget();
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 700; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what + (panel ? ' ' + panel.state.step + ' ' + panel.state.error : '')); };
    try {
      panel = ui.create({ ui: { toast: { show: () => {} } } }, { view, item: { dataset: alone.id, kind: 'dxf', storey: 'Plan 1', origin: [0, 0], rotation: 0, scale: 1, units: 'mm', opacity: 1, visible: true }, name: 'Bara planen', storey: 'Plan 1', done: () => {},
        host: { storeys: () => ['Plan 1'], planOf: (k) => PLANS[k], load: async () => {}, types: () => [], ops: () => [], roofed: async () => false, add: (steps) => ({ added: steps.length, refused: null }) } });
      el.appendChild(panel.el); const dialog = await until(() => document.querySelector('[data-plan-parts-dialog]'), 'dialog'); const pick = () => dialog.querySelector('[data-plan-parts-heights-of]'); const select = await until(() => pick() && (pick().matches('select') ? pick() : pick().querySelector('select')), 'the files');
      assert.equal(panel.state.seen.length, 0, 'the plan alone says no heights'); assert.ok(Array.from(select.options).some((/** @type {any} */ o) => o.value === d.id) && !dialog.querySelector('[data-plan-parts-heights]'));
      select.value = d.id; select.dispatchEvent(new Event('change', { bubbles: true })); await until(() => panel.state.seen.length === 2 && dialog.querySelector('[data-plan-parts-heights]'), 'the heights of the other file');
      const go = Array.from(dialog.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop(); (go.querySelector('button') || go).click(); await until(() => panel.state.step === 'finds', 'finds');
      assert.deepEqual([panel.state.choice.heights, panel.state.choice.measures.wallHeight, panel.state.finds.walls.length > 3], [true, 2.8, true]);
    } finally { document.querySelectorAll('dialog[open]').forEach((x) => x.remove()); if (panel) panel.destroy(); view.destroy(); el.remove(); }
    return told.slice(0, 200);
  }, 120000);

  test('drawing set: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
