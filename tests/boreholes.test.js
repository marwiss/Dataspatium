// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Borrhål ur tabell (Väg 23; data/boreholes, analysis/strata, ui/bearbeta/borehole-form): three holes with four layers get their
 * levels right, by depth and by level; each fault is told with its row and nothing is made; gaps are told of, never filled; the tops
 * of the layers are drawn only where the holes speak for them; the dialog; and with Python the file written, valid against the schema.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d;
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = () => D.ensure(['ai', 'draw', 'bearbeta'], () => ({ holes: D.require('data/boreholes'), strata: D.require('analysis/strata'), w: D.require('ai/write-tools') }));
  const HEAD = ['Hål', 'X', 'Y', 'Marknivå', 'Från', 'Till', 'Jordart', 'Grundvatten', 'Friktionsvinkel'];
  /** Three holes with four layers each: fill, clay, sand and gravel, ten metres apart. */
  const HOLES = [['BH1', 0, 0, 12, [0.5, 3, 5, 6]], ['BH2', 10, 0, 11, [0.4, 2, 5.5, 7]], ['BH3', 0, 10, 13, [1, 4, 6, 8]]];
  const SOILS = ['Fyllning', 'Lera', 'Sand', 'Grus'];
  const table = () => HOLES.flatMap(([name, x, y, z, ends]) => SOILS.map((soil, i) => [name, x, y, i ? null : z, i ? ends[i - 1] : 0, ends[i], soil, i ? null : '1,5', soil === 'Sand' ? 32 : null]));
  /** Rows as `read` takes them, by the columns' own names. */
  const cells = (m, rows, head = HEAD) => { const g = m.guess(head); return rows.map((r, i) => Object.assign({ row: i + 1 }, Object.fromEntries(Object.entries(g).filter(([, v]) => v).map(([k, v]) => [k, r[head.indexOf(v)]])))); };
  const withAt = (got, off = [0, 0, 0]) => { for (const x of got.holes) x.at = [x.x + off[0], x.y + off[1], x.z + off[2]]; return got.holes; };
  const words = { model: 'Tolkade jordlager', surface: (soil) => soil + ', tolkad överyta', basis: 'Tolkad', method: 'Raka trianglar' };
  /** The steps made in a change set, as model-tools' addAll makes them. */
  function made(w, steps, id = 'x') {
    const cs = w.create(id); const refs = []; let last = [];
    for (const step of steps) { const out = w.call(cs, step.tool, typeof step.args === 'function' ? step.args(refs, last) : step.args); if (out.error) throw new Error(`${step.tool}: ${out.error}`); refs.push(out.ref || null); last = out.refs || []; }
    return cs;
  }

  test('boreholes: three holes with four layers, by depth and by level (Väg 23)', async (assert) => {
    const { holes: m, w } = await load(); const got = m.read(cells(m, table()));
    assert.deepEqual([got.faults, got.gaps, got.unnamed, got.left, got.holes.length], [[], [], [], 0, 3]);
    assert.deepEqual(got.holes[1].layers.map((l) => [l.top, l.bottom, l.soil, l.kind, l.fraction]), [[0, 0.4, 'Fyllning', 'SOLID', 'FILL'], [0.4, 2, 'Lera', 'SOLID', 'CLAY'], [2, 5.5, 'Sand', 'SOLID', 'SAND'], [5.5, 7, 'Grus', 'SOLID', 'GRAVEL']]);
    const german = ['Bohrung', 'Rechtswert', 'Hochwert', 'Ansatzhöhe', 'von', 'bis', 'Bodenart', 'Grundwasser', 'Reibungswinkel'];
    assert.deepEqual(Object.values(m.guess(german)).filter(Boolean), german, 'a German table (P-2732)'); const inGerman = m.read(cells(m, table().map((r) => r.map((v, i) => (i === 6 ? { Fyllning: 'Auffüllung', Lera: 'Ton, schluffig', Sand: 'Sand', Grus: 'Kies' }[v] : v))), german));
    assert.deepEqual(inGerman.holes[0].layers.map((l) => l.fraction), ['FILL', 'SILTY_CLAY', 'SAND', 'GRAVEL']);
    const levels = table().map((r) => { const z = HOLES.find((x) => x[0] === r[0])[3]; return r.map((v, i) => (i === 4 || i === 5 ? z - v : i === 7 && v ? String(z - 1.5).replace('.', ',') : v)); });
    assert.deepEqual(m.read(cells(m, levels), { levels: true }).holes, got.holes, 'the same holes out of levels');
    // A storey whose plane lies 2 m up and begins at (100, 0): the holes stand where the project says.
    const steps = m.steps(withAt(got), { storey: 'Plan 1', site: 'Tomten', plane: (p) => [p[0] - 100, p[1], p[2] - 2], radius: 0.1 }); const cs = made(w, steps);
    const all = D.require('ai/many-steps').each(cs.ops); const strata = all.filter((x) => x.ifc_class === 'IfcGeotechnicalStratum'); const bores = all.filter((x) => x.ifc_class === 'IfcBorehole');
    assert.deepEqual([bores.length, strata.length], [3, 12]); assert.deepEqual([bores[1].name, bores[1].at, bores[1].z, bores[1].storey], ['BH2', [-90, 0], 9, 'Plan 1']);
    const second = strata.filter((x) => x.part_of === bores[1].ref); assert.deepEqual(second.map((x) => [x.name, x.z, x.shape.depth]), [['Fyllning', 8.6, 0.4], ['Lera', 7, 1.6], ['Sand', 3.5, 3.5], ['Grus', 2, 1.5]], 'each from its bottom, in the hole it belongs to');
    const sets = cs.ops.filter((x) => x.tool === 'set_properties').map((x) => [x.pset, x.ids.length, ...Object.entries(x.properties)[0]]);
    assert.deepEqual(sets, [['Pset_BoreholeCommon', 3, 'GroundwaterDepth', 1.5], ['Pset_SolidStratumComposition', 3, 'CompositeFractions', 'FILL'], ['Pset_SolidStratumComposition', 3, 'CompositeFractions', 'CLAY'], ['Pset_SolidStratumComposition', 3, 'CompositeFractions', 'SAND'], ['Pset_SolidStratumComposition', 3, 'CompositeFractions', 'GRAVEL'], ['Pset_SolidStratumCapacity', 3, 'FrictionAngle', 32]], 'one step for all that share a value');
    assert.deepEqual(cs.ops.filter((x) => x.container).map((x) => [x.container, x.ids]), [['Tomten', bores.map((x) => x.ref)]], 'the holes belong to the site');
    assert.equal(made(w, m.steps(withAt(got), { storey: 'Plan 1', site: null, plane: (p) => p, radius: 0.1, has: (x) => x === 'Lera' })).ops.filter((x) => x.tool === 'set_material_style').length, 3, 'a material the model has keeps its look');
    // Straight on the site where it is known to lie (core 1.118.0): made there, and moved nowhere.
    const on = made(w, m.steps(withAt(got), { storey: '0SiteGuidSiteGuidSite0', site: 'Tomten', onSite: true, plane: (p) => p, radius: 0.1 })); assert.equal(on.ops.filter((x) => x.container).length, 0, 'no step to the site'); assert.ok(D.require('ai/many-steps').each(on.ops).filter((x) => x.ifc_class === 'IfcBorehole').every((x) => x.storey === '0SiteGuidSiteGuidSite0'), 'each on it');
    // More than a step takes: the layers still go to their own holes.
    const many = Array.from({ length: 700 }, (_x, i) => [`H${i}`, i, 0, 0, 0, 1, 'Lera', null, null]); const big = made(w, m.steps(withAt(m.read(cells(m, many))), { storey: 'Plan 1', site: 'Tomten', plane: (p) => p, radius: 0.1 }));
    const apart = D.require('ai/many-steps').each(big.ops); const at = new Map(apart.filter((x) => x.ifc_class === 'IfcBorehole').map((x) => [x.ref, x.at[0]])); const parts = apart.filter((x) => x.part_of); assert.ok(parts.length === 700 && parts.every((x) => at.get(x.part_of) === x.at[0]), '700 holes');
    return 'ok';
  });

  test('boreholes: the shear strength is read in the unit its column says and written in the project\'s (P-2127)', async (assert) => {
    const { holes: m, w } = await load(); const head = HEAD.concat(['Skjuvhållfasthet (kPa)']); const rows = table().map((r) => r.concat([r[6] === 'Lera' ? '25,5' : null]));
    assert.deepEqual(['Odränerad skjuvhållfasthet (kPa)', 'cu', 'c_u [MPa]', 'Undrained shear strength', 'Kohesion'].map((x) => m.guess([x]).cohesion !== ''), [true, true, true, true, true]);
    assert.deepEqual(['cu', 'cu (kPa)', 'c_u [MPa]', 'su kN/m²', 'cu Pa', 'Kopa'].map(m.pressureOf), ['kPa', 'kPa', 'MPa', 'kN/m2', 'Pa', 'kPa']);
    const got = m.read(cells(m, rows, head)); assert.deepEqual([got.faults, got.holes[0].layers.map((l) => l.cohesion)], [[], [null, 25.5, null, null]]);
    const steps = (/** @type {any} */ pressure) => made(w, m.steps(withAt(got), { storey: 'Plan 1', site: null, plane: (p) => p, radius: 0.1, pressure })).ops; const value = (/** @type {any[]} */ ops) => ops.filter((x) => x.tool === 'set_properties' && x.properties.CohesionBehaviour !== undefined).map((x) => [x.pset, x.ids.length, x.properties.CohesionBehaviour]);
    const none = steps({ of: 1000, is: null }); assert.deepEqual([none[0].tool, none[0].pressure, value(none)], ['set_units', 'kPa', [['Pset_SolidStratumCapacity', 3, 25.5]]], 'a project without a unit of pressure gets one, first');
    const pascal = steps({ of: 1000, is: 1 }); assert.deepEqual([pascal.some((x) => x.tool === 'set_units'), value(pascal)[0][2]], [false, 25500]); assert.equal(value(steps({ of: 1e6, is: 1000 }))[0][2], 25500);
    assert.ok(!made(w, m.steps(withAt(m.read(cells(m, table()))), { storey: 'Plan 1', site: null, plane: (p) => p, radius: 0.1 })).ops.some((x) => x.tool === 'set_units'), 'and no unit without a strength');
    const row = (/** @type {any[]} */ ...v) => m.read(cells(m, [v], head)); assert.deepEqual([row('A', 0, 0, 5, 0, 1, 'Lera', null, null, -3).faults.map((f) => [f.key, f.params.role]), row('A', 0, 0, 5, 0, 1, 'Vatten', null, null, 3).left], [[['range', 'cohesion']], 1]);
    return 'ok';
  });

  test('boreholes: each fault has its row, gaps are told of, and what the schema has no word for is kept by name (Väg 23)', async (assert) => {
    const { holes: m } = await load(); const faults = (rows, o) => m.read(cells(m, rows), o).faults.map((f) => [f.key, f.params.row, f.params.role || f.params.other || f.params.first || '']);
    const over = table(); over[5][4] = 0.2; assert.deepEqual(faults(over), [['overlap', 6, 5]], 'the clay of BH2 begins in the fill');
    const within = table(); within[2][4] = 0.1; within[2][5] = 0.3; assert.deepEqual(faults(within), [['overlap', 3, 1]], 'a layer inside another');
    const row = (...v) => [v]; assert.deepEqual(faults(row('A', 0, 0, 5, 2, 1, 'Lera')), [['turned', 1, '']]); assert.deepEqual(faults(row('A', 0, 0, 5, -1, 1, 'Lera')), [['above', 1, '']]);
    assert.deepEqual(faults(row('A', 0, 0, 5, 6, 1, 'Lera'), { levels: true }), [['above', 1, '']], 'a level over the ground'); assert.deepEqual(faults(row('', 0, 0, 5, 0, 1, 'Lera')), [['noname', 1, '']]);
    assert.deepEqual(faults(row('A', 0, 'norr', 5, 0, 1, 'Lera')), [['number', 1, 'y'], ['place', 1, 'y']]); assert.deepEqual(faults(row('A', 0, 0, null, 0, 1, '')), [['place', 1, 'z'], ['missing', 1, 'soil']].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    assert.deepEqual(faults([['A', 0, 0, 5, 0, 1, 'Lera'], ['A', 0, 2, 5, 1, 2, 'Sand']]), [['moved', 2, 'y']]); assert.deepEqual(faults(row('A', 0, 0, 5, 0, 1, 'Sand', null, 95)), [['range', 1, 'friction']]);
    const odd = m.read(cells(m, [['A', 0, 0, 5, 0.5, 1, 'Gyttja'], ['A', null, null, null, 2, 3, 'silty clay'], ['a', null, null, null, 3, 4, 'Vatten', null, 30], ['B', 1, 1, 5, null, null, null, -1], [null, null, null, null, null, null, null]]));
    assert.deepEqual([odd.faults, odd.gaps, odd.unnamed, odd.left], [[], [{ hole: 'A', from: 0, to: 0.5 }, { hole: 'A', from: 1, to: 2 }], ['Gyttja'], 2], 'the gaps, the soil without a word, and the friction of water and the water above the ground');
    assert.deepEqual(odd.holes.map((x) => [x.name, x.layers.map((l) => l.kind + ' ' + l.fraction)]), [['A', ['SOLID null', 'SOLID SILTY_CLAY', 'WATER null']], ['B', []]], 'a row with a place alone is a hole');
    return 'ok';
  });

  test('boreholes: the tops between the holes lie only where the holes speak for them (Väg 23)', async (assert) => {
    const { holes: m, strata, w } = await load(); const got = m.read(cells(m, table())); const r = strata.surfaces(withAt(got));
    assert.deepEqual([r.left, r.surfaces.map((x) => [x.soil, x.triangles.length, x.holes, x.open])], [[], SOILS.map((x) => [x, 1, 3, 0])]);
    assert.deepEqual(r.surfaces[1].points.map((p) => p.join(' ')).sort(), ['0 0 11.5', '0 10 12', '10 0 10.6'], 'the top of the clay');
    for (const x of r.surfaces) for (const [a, b, c] of x.triangles) { const [p, q, s] = [a, b, c].map((i) => x.points[i]); assert.ok((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]) > 0, 'turned up'); }
    const of = (rows) => strata.surfaces(withAt(m.read(cells(m, rows)))); const hole = (n, x, y, soil, from = 0) => [n, x, y, 5, from, from + 1, soil];
    const square = [hole('A', 0, 0, 'Lera'), hole('B', 10, 0, 'Lera'), hole('C', 10, 10, 'Lera'), hole('D', 0, 10, 'Lera')];
    const lone = of(square.concat([hole('E', 5, 1, 'Berg')])); assert.deepEqual([lone.surfaces.length, lone.surfaces[0].triangles.length, lone.surfaces[0].open, lone.left], [1, 1, 1, [{ soil: 'Berg', why: 'few' }]], 'open over the hole without clay');
    assert.deepEqual(of(square.concat([hole('E', 5, 5, 'Berg')])).left[0], { soil: 'Lera', why: 'parted' }, 'on the line between two triangles');
    assert.equal(of(square.concat([hole('E', 5, 1, 'Lera', 0.5)])).surfaces[0].open, 1, 'the top under a gap is not known'); assert.equal(of(square.concat([hole('A', 0, 0, 'Lera', 1)])).left[0].why, 'twice');
    assert.equal(of([0, 1, 2].map((i) => hole('L' + i, i, i, 'Lera'))).left[0].why, 'line');
    const cs = made(w, m.steps(withAt(got), { storey: 'Plan 1', site: 'Tomten', plane: (p) => p, radius: 0.1, surfaces: r.surfaces, words })); const last = (tool) => cs.ops.filter((x) => x.tool === tool);
    assert.deepEqual([last('create_geographic_element').length, last('change_class').map((x) => [x.ifc_class, x.predefined_type, x.ids.length]), last('add_to_assembly')[0].ids.length], [4, [['IfcGeotechnicalStratum', 'SOLID', 4]], 4]);
    assert.deepEqual(last('set_properties').filter((x) => x.pset === 'Pset_Uncertainty').map((x) => [x.ids.length, x.properties.UncertaintyBasis]), [[5, 'INTERPRETATION']], 'the model and its surfaces are marked as interpretation');
    // Refused on the way and tried again, as when a step is not taken: the same steps, with the ids of the second time.
    const steps = m.steps(withAt(got), { storey: 'Plan 1', site: 'Tomten', plane: (p) => p, radius: 0.1, surfaces: r.surfaces, words }); await assert.throws(() => made(w, steps.slice(0, 9).concat([{ tool: 'assign', args: {} }])), /assign/); assert.deepEqual(made(w, steps).ops.map((x) => x.ids || null), cs.ops.map((x) => x.ids || null));
    return 'ok';
  });

  test('boreholes: the dialog finds the columns, tells the faults, and makes the steps (Väg 23)', async (assert) => {
    const { w } = await load(); const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); await D.ensure(['kontrollera', 'model']); const tools = D.require('ui/bearbeta/model-tools'); const ids = []; let schema = 'IFC4X3_ADD2';
    const types = ['text', 'number', 'number', 'number', 'number', 'number', 'text', 'text', 'number']; const create = async (name, rows) => { const ds = await datasets.create({ name, columns: HEAD.map((n, i) => ({ name: n, type: types[i] })), rows }); ids.push(ds.id); return ds.id; };
    const bad = table(); bad[5][4] = 0.2; const badId = await create('Trasig', bad); const goodId = await create('Borrning', table()); const records = await Promise.all(ids.map((id) => datasets.get(id)));
    const cs = w.create('x'); const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }; const view = { pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => w.call(cs, name, args), ops: () => cs.ops, schema: () => schema, datasets: () => records, site: () => 'Tomten', placement: async () => null, extent: () => null });
    document.body.append(bar.el); const q = (x) => /** @type {any} */ (document.querySelector(x)); const press = (x) => { const b = q(x); (b.querySelector('button') || b).click(); }; const change = (x, v) => { const el = q(x); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      schema = 'IFC4'; bar.use('boreholes'); assert.equal(q('[data-model-tools-build="boreholes.schema"]').textContent, t('borehole.schema', { schema: 'IFC4' })); assert.ok(q('[data-model-tools-build="boreholes.open"]').hasAttribute('disabled'), 'not in IFC4'); bar.use('boreholes');
      schema = 'IFC4X3_ADD2'; bar.use('boreholes'); press('[data-model-tools-build="boreholes.open"]'); await waitFor(() => q('[data-borehole-column="hole"]'), 20000, 'the dialog');
      assert.deepEqual(['hole', 'z', 'from', 'soil', 'water', 'friction', 'grain'].map((k) => q(`[data-borehole-column="${k}"]`).value), ['Hål', 'Marknivå', 'Från', 'Jordart', 'Grundvatten', 'Friktionsvinkel', '']);
      change('[data-borehole-table]', badId); await waitFor(() => q('[data-borehole-faults="1"]'), 10000, 'the fault'); assert.ok(q('[data-borehole-answer]').textContent.includes(t('borehole.fault.overlap', { row: 6, hole: 'BH2', other: 5 }))); press('[data-borehole-make]');
      await waitFor(() => !q('[data-borehole-error]').hidden, 5000, 'why nothing is made'); assert.equal(cs.ops.length, 0, 'nothing is made of a table with a fault');
      const gap = table(); gap[1][4] = 1; const gapId = await create('Med lucka', gap); records.push(await datasets.get(gapId)); q('[data-borehole-form]').closest('dialog').querySelector('.dm-dialog-actions dm-button button').click(); await waitFor(() => !q('[data-borehole-form]'), 5000, 'put away'); press('[data-model-tools-build="boreholes.open"]'); await waitFor(() => q('[data-borehole-table]'), 20000, 'the dialog again');
      change('[data-borehole-table]', gapId); const gaps = await waitFor(() => q('[data-borehole-gaps="1"]'), 10000, 'Sträckor utan lager'); assert.ok(gaps.getAttribute('heading') === t('borehole.gaps') && !gaps.details.open); gaps.summaryEl.click(); assert.ok(gaps.details.open && gaps.innerText.includes(t('borehole.gap', { hole: 'BH1', from: '0,5', to: '1' }).split('0,5')[0]) && gaps.innerText.includes('BH1'), gaps.innerText);
      change('[data-borehole-table]', goodId); await waitFor(() => q('[data-borehole-found="3 12"]') && !q('[data-borehole-gaps]'), 10000, 'the holes'); change('[data-borehole-column="soil"]', ''); assert.equal(q('[data-borehole-lacking]').getAttribute('data-borehole-lacking'), 'soil'); change('[data-borehole-column="soil"]', 'Jordart');
      const sheets = q('[data-borehole-surfaces]'); sheets.checked = true; sheets.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(q('[data-borehole-sheets]').getAttribute('data-borehole-sheets'), '4');
      const body = q('[data-borehole-form]').textContent; assert.ok(!/borehole\.|undefined|NaN|\{/.test(body), body); press('[data-borehole-make]'); await waitFor(() => !q('[data-borehole-form]'), 5000, 'the dialog closes');
      assert.deepEqual([D.require('ai/many-steps').each(cs.ops).filter((x) => x.ifc_class === 'IfcGeotechnicalStratum' && x.part_of).length, cs.ops.filter((x) => x.tool === 'create_geographic_element').length], [12, 4]); assert.ok(q('[data-model-tools-build="boreholes.said"]').textContent, 'said beside the tool');
      return 'ok';
    } finally { const open = q('dialog[open]'); if (open) open.close(); bar.destroy(); bar.el.remove(); for (const id of ids) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('boreholes with Python: the file written is valid and says what is interpreted (Väg 23)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { holes: m, strata, w } = await load(); await D.ensure(['engines', 'ai', 'model-new', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); const ids = []; const got = m.read(cells(m, table().map((r) => r.concat([r[6] === 'Lera' ? 25.5 : null])).concat([['BH4', 20, 20, 12, 0, 2, 'Vatten', null, null, null]]), HEAD.concat(['cu (kPa)']))); const list = withAt(got);
    try {
      await bridge.start(); const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 3 }, { fileName: 'b.ifc' })).bytes;
      const read = await D.require('data/ifc-step').plan(empty.slice(0)); assert.deepEqual(read.sites.map((x) => [x.name, x.frame]), [['Tomten', { origin: [0, 0, 0], angle: 0 }]], 'where the site lies');
      const ds = await D.require('io/import').run(new File([empty], 'borr.ifc'), { format: 'model' }, null, 'Borrhål'); ids.push(ds.id);
      const cs = made(w, m.steps(list, { storey: read.sites[0].guid, site: 'Tomten', onSite: true, plane: (p) => p, radius: 0.1, surfaces: strata.surfaces(list).surfaces, words }), ds.id);
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const text = typeof out.bytes === 'string' ? out.bytes : new TextDecoder().decode(out.bytes); const n = (re) => (text.match(re) || []).length;
      assert.deepEqual([n(/=\s*IFCBOREHOLE\(/g), n(/=\s*IFCGEOTECHNICALSTRATUM\(/g), n(/=\s*IFCGEOMODEL\(/g), n(/=\s*IFCGEOGRAPHICELEMENT\(/g)], [4, 17, 1, 0]); assert.ok(/\.WATER\./.test(text) && /INTERPRETATION/.test(text));
      assert.ok(/'CohesionBehaviour',\$,IFCPRESSUREMEASURE\(25\.5\)/.test(text) && /IFCSIUNIT\(\*,\.PRESSUREUNIT\.,\.KILO\.,\.PASCAL\.\)/.test(text), 'the shear strength in kilopascals');
      return 'ok';
    } finally { for (const id of ids) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 240000);
})();
