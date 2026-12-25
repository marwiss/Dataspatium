// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.120.0 to 1.122.0 (catalogue 1.106.0): sections with arcs and holes and the culvert made of them (P-2218), sleepers spaced
 * over the outer rail, what a merge replaced in the model itself (P-2230), a layer whose sides slope (P-2221), and the core's words of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step', 'road'], () => null);
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-6) => Math.abs(a - b) <= d;
  const clean = (/** @type {string} */ said) => !/ai\.change|core\.|model\.|undefined|NaN|\{/.test(said);
  const LINE = { name: 'Linje 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 20, start_radius: null, end_radius: null }, { type: 'arc', length: 40, start_radius: 100, end_radius: 100 }], start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };
  /** A profile of one's own with an arc and a hole, and the wider one it goes over to. */
  const OWN = { outline: [[0, 0], [0.4, 0, 0.5, 0.3], [0.4, 0.6], [0, 0.6]], holes: [[[0.1, 0.1], [0.3, 0.1], [0.3, 0.5], [0.1, 0.5]]], last: { outline: [[0, 0], [0.8, 0, 0.9, 0.3], [0.8, 0.6], [0, 0.6]], holes: [[[0.1, 0.1], [0.7, 0.1], [0.7, 0.5], [0.1, 0.5]]] } };
  /** The tools of lines on a change set with the line above. */
  function tools() {
    const w = D.require('ai/write-tools'); const cs = w.create('core1122'); const out = w.call(cs, 'create_alignment', LINE); if (out.error) throw new Error(out.error);
    const s = /** @type {any} */ ({ tool: 'sweep', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const got = w.call(cs, name, args); if (got.error) s.error = got.error; return !got.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref || null); return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    return { w, cs, s, tools: D.require('ui/bearbeta/line-tools').create(kit) };
  }

  test('culvert: a round one, a box and a vault as an outline with a hole, as thick all round and going evenly to another size', async (assert) => {
    await ready(); const C = D.require('data/culvert'); const arcs = D.require('data/arc-outline');
    const o = { form: 'round', width: 1.2, height: 1.2, wall: 0.1, level: -0.2, endwidth: null, endheight: null, from: 5, to: 15 };
    const area = (/** @type {number[][]} */ r) => Math.abs(arcs.chords(r).reduce((/** @type {number} */ n, /** @type {number[]} */ p, /** @type {number} */ i, /** @type {number[][]} */ all) => { const q = all[(i + 1) % all.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const [first, last] = C.sectionsOf(o); assert.deepEqual([first.distance, last.distance, first.holes.length], [5, 15, 1]); assert.ok(near(area(first.outline), Math.PI * 0.49, 0.003) && near(area(first.holes[0]), Math.PI * 0.36, 0.003), `${area(first.outline)} ${area(first.holes[0])}`);
    const low = (/** @type {number[][]} */ r) => Math.min(...arcs.chords(r).map((/** @type {number[]} */ p) => p[1])); assert.ok(near(low(first.holes[0]), -0.2) && near(low(first.outline), -0.3), 'its inside begins at its level');
    const [, wide] = C.sectionsOf(Object.assign({}, o, { form: 'box', endwidth: 2, endheight: 1.5 })); assert.deepEqual([wide.outline, wide.holes[0]], [[[-1.1, -0.3], [1.1, -0.3], [1.1, 1.4], [-1.1, 1.4]], [[-1, -0.2], [1, -0.2], [1, 1.3], [-1, 1.3]]]);
    // A vault's wall is as thick everywhere, a half circle or a flatter one.
    for (const height of [2, 0.8]) {
      const [v] = C.sectionsOf(Object.assign({}, o, { form: 'vault', height })); const inside = arcs.chords(v.holes[0]); const out = arcs.chords(v.outline);
      for (const p of inside) if (p[1] > -0.2 + height * 0.8) { const d = Math.min(...out.map((/** @type {number[]} */ q, /** @type {number} */ i) => { const r = out[(i + 1) % out.length]; const l = Math.hypot(r[0] - q[0], r[1] - q[1]); const k = Math.min(1, Math.max(0, ((p[0] - q[0]) * (r[0] - q[0]) + (p[1] - q[1]) * (r[1] - q[1])) / (l * l))); return Math.hypot(q[0] + (r[0] - q[0]) * k - p[0], q[1] + (r[1] - q[1]) * k - p[1]); })); assert.ok(near(d, 0.1, 0.002), `${height}: ${d}`); }
    }
    for (const wrong of [{ wall: 0 }, { width: 0 }, { form: 'box', height: 0 }, { endwidth: 0 }, { to: 5 }]) assert.deepEqual(C.sectionsOf(Object.assign({}, o, wrong)), [], JSON.stringify(wrong));
    return 'ok';
  }, 60000);

  test('core 1.120.0: a culvert is drawn along a line as sections with a hole, with its material, and what the core would refuse is refused', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const x = tools(); const { sweep, state } = x.tools; const material = t('model.edit.road.material.concrete');
    Object.assign(state.sweep, { kind: 'culvert', form: 'round', width: 1, height: 1, wall: 0.1, top: -1.5, left: 0, both: false, endwidth: '1,4', material });
    assert.ok(sweep.fields().length > 10, 'its fields');
    sweep.place([5, 0]); x.s.hover = [15, 0]; assert.ok(sweep.sketch().some((/** @type {any} */ y) => y.pts.length > 4), 'its width is drawn'); x.s.hover = null; sweep.place([15, 0]); assert.equal(x.s.error, '');
    const pipe = x.cs.ops[1]; assert.deepEqual([pipe.ifc_class, pipe.predefined_type, pipe.shape.alignment.offset_vertical, pipe.shape.alignment.sections.map((/** @type {any} */ y) => [y.distance, y.outline.length, y.holes.length])], ['IfcPipeSegment', 'CULVERT', undefined, [[5, 4, 1], [15, 4, 1]]]);
    assert.ok(x.cs.ops.some((/** @type {any} */ y) => y.tool === 'assign' && y.material === material)); assert.ok(clean(x.w.describe(pipe)), x.w.describe(pipe));
    state.sweep.wall = 0; const n = x.cs.ops.length; sweep.place([20, 0]); sweep.place([30, 0]); assert.deepEqual([x.s.error, x.cs.ops.length], [t('model.edit.sweep.culvert.wrong'), n]);
    const [a, b] = pipe.shape.alignment.sections; const said = (/** @type {any} */ y) => String(x.w.call(x.cs, 'edit_sections', { id: pipe.ref, sections: [a, Object.assign({}, b, y)] }).error);
    for (const [y, words] of /** @type {[any, string][]} */ ([[{ holes: null }, 'has 0 holes and the first one 1'], [{ holes: [b.holes[0].slice(1)] }, 'has 3 corners and the first one 4'], [{ holes: [b.holes[0].map((/** @type {number[]} */ p) => p.slice(0, 2))] }, 'has an arc where'], [{ holes: Array.from({ length: 21 }, () => b.holes[0]) }, 'at most 20'], [{ outline: [[0, 0, 1], [1, 0], [1, 1]] }, 'must be [x, y]']])) assert.ok(said(y).includes(words), `${words}: ${said(y)}`);
    assert.ok(x.w.call(x.cs, 'edit_sections', { id: pipe.ref, sections: [a, b] }).ok); assert.deepEqual(x.cs.ops[x.cs.ops.length - 1].sections, [a, b]); return 'ok';
  }, 60000);

  test('core 1.120.0: sleepers spaced over the outer rail stand closer along the line in a bend, as many as the core reckons', async (assert) => {
    await ready(); const x = tools(); const { placesOf } = D.require('ui/bearbeta/sleeper-tool'); const line = D.require('data/alignment-draft').lineOf(Object.assign({ referents: [], events: [], edges: [] }, LINE));
    const straight = placesOf(line, 0, 18, 0.6, 0.75); assert.deepEqual([straight.length, near(straight[30], 18, 1e-6)], [31, true], 'no other on the straight');
    const bend = placesOf(line, 30, 50, 0.6, 0.75); const gap = 0.6 / 1.0075; assert.ok(near(bend[1] - bend[0], gap, 1e-6) && bend.length === Math.floor(20 / gap) + 1, `${bend[1] - bend[0]} ${bend.length}`); assert.equal(placesOf(line, 30, 50, 0.6, 0).length, 34);
    x.s.tool = 'sleepers'; const { sleepers, state } = x.tools; state.sleepers.over = 'rail'; const p = [30, 50].map((d) => { const q = line.at(d); return [q.x, q.y]; }); sleepers.place(p[0]); sleepers.place(p[1]); assert.equal(x.s.error, '');
    const row = x.cs.ops[x.cs.ops.length - 1]; assert.deepEqual([row.tool, row.outer_offset, row.count, row.spacing], ['array_along', 0.75, bend.length, 0.6]); assert.ok(clean(x.w.describe(row)) && x.w.describe(row).includes('0,75'), x.w.describe(row));
    assert.ok(String(x.w.call(x.cs, 'array_along', { id: row.id, alignment: 'Linje 1', count: 3, spacing: 0.6, distance: 0, outer_offset: 11 }).error).includes('from 0 to 10')); return 'ok';
  }, 60000);

  test('core 1.121.0 and 1.122.0: what a merge leaves out of the linked file and of the model itself, each value of a property by itself', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { lost } = D.require('ui/bearbeta/merge-report'); const wall = { global_id: 'x', ifc_class: 'IfcWall', name: 'V1' };
    const set = Object.assign({ relationship: 'IfcRelDefinesByProperties', to_class: 'IfcPropertySet', to_name: 'Pset_WallCommon', kept_class: 'IfcPropertySet', kept_name: 'Pset_WallCommon', property: 'LoadBearing', value: false, kept_value: true }, wall);
    const type = Object.assign({ relationship: 'IfcRelDefinesByType', to_class: 'IfcWallType', to_name: 'YV1', kept_class: 'IfcWallType', kept_name: 'YV2' }, wall);
    const el = lost({ inputs: [{ lost: [], lost_base: [set, type] }] }, ['Länk'], 'Hus'); assert.deepEqual([el.getAttribute('data-merge-lost'), el.getAttribute('data-merge-lost-base')], ['0', '2']);
    const rows = Array.from(el.querySelectorAll('[data-merge-list="lost-base"] li')).map((/** @type {any} */ y) => y.textContent); assert.equal(rows[0], t('model.federation.merge.lost.value', { file: 'Hus', name: 'V1', cls: 'IfcWall', set: 'Pset_WallCommon', property: 'LoadBearing', value: t('common.no'), kept: t('common.yes') }));
    assert.ok(/YV1/.test(rows[1]) && /YV2/.test(rows[1]) && !/undefined|\{/.test(rows.join())); assert.ok(!el.querySelector('[data-merge-list="lost"]'));
    const both = lost({ inputs: [{ lost: [Object.assign({}, set, { property: 'Status', value: ['NEW', 'EXISTING'], kept_value: null })], lost_base: [type] }] }, ['Länk'], 'Hus'); assert.ok(/NEW, EXISTING/.test(both.textContent) && /–/.test(both.textContent) && /Länk/.test(both.textContent) && /Hus/.test(both.textContent), both.textContent);
    assert.equal(lost({ inputs: [{ lost: [], lost_base: [] }] }, ['Länk'], 'Hus'), null); return 'ok';
  }, 60000);

  test('a merge refused for what the new file would get is said in the app\'s words, and so is what else the core refuses (P-2273)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { refusal } = D.require('ui/bearbeta/merge-report'); const G = '2O2Fr$t4X7Zf8NOew3FLOH';
    const twin = { check: 'rule', level: 'error', ifc_class: 'IfcWall', attribute: 'IsDefinedBy', message: `IfcWall ${G} has 2 sets named Pset_WallCommon`, count: 1 };
    const error = `the merged model has 1 issues that its inputs do not have, the first: ${twin.message}`; const first = `IfcWall ${G}: ${t('finding.sets.twice', { n: '2', set: 'Pset_WallCommon' })}`;
    assert.equal(await refusal({ error, report: { issues: [twin] } }), t('model.federation.merge.issues', { n: 1, first }));
    const many = await refusal({ error, report: { issues: [twin, twin, twin] } }); assert.equal(many, t('model.federation.merge.issues', { n: 3, first })); assert.ok(/\b3\b/.test(many) && !/sets named|issues that|undefined|\{/.test(many), many);
    const other = await refusal({ error: 'model 1 is IFC2X3 and the base IFC4: only models of the same schema are merged; convert it first', report: null });
    assert.equal(other, t('model.federation.merge.failed', { error: t('core.err.merge.schema', { n: '1', from: 'IFC2X3', to: 'IFC4' }) })); return many;
  }, 60000);

  test('core 1.120.0 to 1.122.0: what the core refuses and tells of is said in the app\'s words', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { wordsOf, noteOf } = D.require('ai/core-words');
    for (const [text, key, values] of /** @type {[string, string, any][]} */ ([
      ['outer_offset is the metres from the line out to where spacing is measured in a bend, from 0 to 10', 'core.err.line.outer', {}],
      ['underside must have as many points as the surface: 4, not 3', 'core.err.underside.count', { n: '4', given: '3' }], ['each point of the underside must be [x, y, z] in metres', 'core.err.underside.point', {}],
      ['the surface has one point at (0, 0, 1) and the underside two, (0, 0, 0) and (1, 0, 0)', 'core.err.underside.two', { at: '(0, 0, 1)' }],
      ['the underside must lie below the surface: its point (0, 0, 1) belongs to (0, 0, 1)', 'core.err.underside.above', {}], ['the underside must lie below the surface, and it does not at (0, 0, 1)', 'core.err.underside.above', {}],
      ['the underside is folded: its triangle (0, 0, 0), (1, 0, 0), (1, 1, 0) is turned over or has no area seen from above', 'core.err.underside.folds', {}]])) assert.equal(wordsOf(text), t(key, values), text);
    for (const [what, key] of [['sections', 'core.note.sections.arcs'], ['profile', 'core.note.profile.arcs']]) assert.equal(noteOf(`the arcs of the ${what} are drawn as straight pieces that turn at most 7.5 degrees each, since programs do not draw a profile with arcs along a line`), t(key, { angle: D.require('ui/i18n').formatNumber(7.5) }));
    assert.equal(D.require('ai/finding-words').wrongOf({ message: 'IfcWall 0abc has 2 sets named Pset_WallCommon', attribute: 'IsDefinedBy' }), t('finding.sets.twice', { n: '2', set: 'Pset_WallCommon' })); return 'ok';
  }, 60000);

  test('line forms: a profile of one\'s own with an arc and a hole, and another at the end, is swept along a line as sections, and only there (P-2197)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const x = tools(); const { sweep, state } = x.tools; const { outline, holes, last } = OWN;
    Object.assign(state.sweep, { kind: 'own', as: 'other', way: 'line', outline, holes, last, level: 0.5, left: 1, both: false }); assert.ok(sweep.fields().length > 5);
    sweep.place([5, 0]); sweep.place([15, 0]); assert.equal(x.s.error, ''); const { alignment } = x.cs.ops[1].shape; assert.deepEqual([alignment.offset_lateral, alignment.offset_vertical, alignment.sections], [1, 0.5, [{ distance: 5, outline, holes }, Object.assign({ distance: 15 }, last)]]); assert.ok(clean(x.w.describe(x.cs.ops[1])), x.w.describe(x.cs.ops[1]));
    Object.assign(state.sweep, { holes: [], last: null }); sweep.place([20, 0]); sweep.place([30, 0]); assert.equal(x.s.error, ''); const plain = x.cs.ops[2].shape; assert.deepEqual([plain.outline, plain.alignment.sections], [outline, undefined], 'one alike all along is one profile');
    Object.assign(state.sweep, { way: 'points', holes }); x.s.chain = [[0, 5], [5, 5]]; sweep.end(); assert.deepEqual([x.s.error, x.cs.ops.length], [t('model.edit.sweep.points.holes'), 3]); x.s.error = ''; state.sweep.holes = []; sweep.end(); assert.deepEqual([x.s.error, x.cs.ops.length], ['', 4]);
    return 'ok';
  }, 60000);

  test('core 1.122.0 with Python: a culvert that widens and sleepers over the outer rail in a file, and a merge that says which value it replaced', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await D.ensure(['engines', 'model-new', 'draw', 'import'], () => null); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const { text } = D.require('tests/fixtures/pavement-fixture'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools');
    const ds = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg med trumma'); const rows = async (/** @type {string} */ sql) => { const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    try {
      const cs = w.create('trumma'); const line = String((/IFCALIGNMENT\('[^']*',[^,]*,'([^']*)'/.exec(text) || [])[1]);
      const sections = D.require('data/culvert').sectionsOf({ form: 'box', width: 1, height: 1, wall: 0.1, level: -2, endwidth: 2, endheight: null, from: 10, to: 20 });
      const element = (/** @type {any} */ more) => Object.assign({ storey: null, predefined_type: null, object_type: null, name: null, at: null, z: null, rotation: null, type: null, stair: null, part_of: null, host: null }, more);
      for (const [tool, args] of /** @type {[string, any][]} */ ([['create_element', element({ ifc_class: 'IfcPipeSegment', predefined_type: 'CULVERT', name: 'Trumma 1', shape: { profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: null, alignment: { id: line, from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile', sections } } })],
        ['create_element', element({ ifc_class: 'IfcBuildingElementProxy', name: 'Egen profil', shape: { profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: null, alignment: { id: line, from: null, to: null, offset_lateral: 1, offset_vertical: 0.5, follow: 'profile', sections: [{ distance: 2, outline: OWN.outline, holes: OWN.holes }, Object.assign({ distance: 12 }, OWN.last)] } } })],
        ['create_element', element({ ifc_class: 'IfcBuildingElementProxy', name: 'Profil med båge', shape: { profile: 'polygon', x: null, y: null, radius: null, outline: OWN.outline, depth: null, along: null, alignment: { id: line, from: 2, to: 12, offset_lateral: -1, offset_vertical: null, follow: 'profile' } } })],
        ['create_element', element({ ifc_class: 'IfcTrackElement', predefined_type: 'SLEEPER', name: 'Sliper', at: [0, 0], z: 0, rotation: 0, shape: { profile: 'rectangle', x: 0.3, y: 2.5, radius: null, outline: null, depth: 0.2, along: 'z' } })],
        ['array_along', { id: 'new-4', alignment: line, count: 5, spacing: 0.6, distance: 0, station: null, offset_lateral: null, offset_vertical: null, rotation: null, follow: null, outer_offset: 0.75 }]])) { const out = w.call(cs, tool, args); assert.ok(out.ok, out.error || ''); }
      await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
      assert.equal(Number((await rows("select count(*) from data where typ = 'IfcTrackElement'"))[0][0]), 5); const bytes = (await D.require('data/model').original(ds.id)).bytes; const file = new TextDecoder().decode(bytes); assert.ok(/IFCARBITRARYPROFILEDEFWITHVOIDS/.test(file) && /IFCPIPESEGMENT\([^;]*\.CULVERT\./.test(file));
      const got = await D.require('data/ifc-step').details('followers', 'core1122', async () => bytes, Number((/#(\d+)=IFCALIGNMENT\(/.exec(file) || [])[1])); const pipe = (got.swept || []).find((/** @type {any} */ y) => y.name === 'Trumma 1'); assert.ok(pipe && pipe.sections.every((/** @type {any} */ y) => y.holes.length === 1 && y.holes[0].length === 4), JSON.stringify(got.left || got).slice(0, 300));
      const own = got.swept.find((/** @type {any} */ y) => y.name === 'Egen profil'); assert.ok(own && own.sections.length === 2 && own.sections.every((/** @type {any} */ y) => y.holes.length === 1) && got.swept.some((/** @type {any} */ y) => y.name === 'Profil med båge'), JSON.stringify([got.swept.map((/** @type {any} */ y) => y.name), got.left]).slice(0, 400)); const wide = own.sections.map((/** @type {any} */ y) => { const xs = y.points.map((/** @type {number[]} */ p) => p[0]); return Math.max(...xs) - Math.min(...xs); }); assert.ok(near(wide[0], 0.5, 0.005) && near(wide[1], 0.9, 0.005), JSON.stringify(wide));
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    const enc = new TextEncoder(); const source = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const other = source.replace(/(IFCPROPERTYSINGLEVALUE\('[^']*',\$,IFCBOOLEAN\()\.T\./, '$1.F.'); assert.ok(other !== source, 'a value changed');
    const merged = await bridge.runIfcMerge(enc.encode(source), [enc.encode(other)], 'other', 'origin'); assert.ok(merged.ok, String(merged.error)); const own = merged.report.inputs[0].lost_base;
    assert.ok(own.length > 0 && own.every((/** @type {any} */ y) => y.property && y.value === true && y.kept_value === false), JSON.stringify(own).slice(0, 400)); return 'ok';
  }, 400000);
})();
