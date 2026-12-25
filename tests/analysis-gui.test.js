// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Analysmodell, Resurser and Mål och krav by hand (P-764 and P-765): the forms' steps through ai/write-tools, members of marked elements,
 * the inspector's section, Bygg's tool with a view stubbed without WebGL, and, with Python, that the core writes what the forms make and
 * the app reads it back as it showed it. No network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai', 'model-new'], resolve)).catch(reject); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fixture = (schema) => D.require('tests/fixtures/analysis-models')[schema].text;
  const bytesOf = (schema) => new TextEncoder().encode(fixture(schema));
  const reader = () => D.require('data/model-analysis');
  /** A change set of its own; every step's words are read. */
  function set(assert) {
    const w = D.require('ai/write-tools'); const cs = w.create('analysis-gui');
    const add = (tool, args) => { const out = w.call(cs, tool, args); if (!out.ok) return { error: out.error || JSON.stringify(out) }; assert.ok(!/ai\.change\.|\{\w+\}|undefined|\[object/.test(out.description), out.description); return out; };
    const last = () => { const op = Object.assign({}, cs.ops[cs.ops.length - 1]); delete op.ref; return op; };
    return { w, cs, add, last };
  }
  const bare = (el) => Array.from(el.querySelectorAll('dm-button, dm-input, dm-select, dm-switch')).filter((b) => !(b.getAttribute('title') || b.getAttribute('data-tip') || b.querySelector('[data-tip]'))).map((b) => b.outerHTML.slice(0, 200));

  test('analysis forms: a new model with nodes, members, load cases, a combination and loads, each a step the write tools take', async (assert) => {
    await ai(); const forms = D.require('ui/bearbeta/analysis-forms'); const { t } = D.require('ui/i18n'); const x = set(assert);
    const facts = Object.assign(await reader().load(bytesOf('IFC4')), { models: [], nodes: [], members: [], load_groups: [], loads: [] });
    const state = () => reader().stateOf(facts, x.cs.ops);
    /** A form's step, made; or the reason why not. */
    const make = (what, v, more = {}) => {
      const o = Object.assign({ what, state: state(), model: state().models[0] ? state().models[0].id : null }, more); const spec = forms.specOf(o);
      for (const f of spec.fields) assert.ok(f.label && f.tip && !/analysis\./.test(f.label + f.tip), what + ' ' + f.key);
      const step = forms.stepOf(o, spec, Object.assign({}, spec.values, v)); if (step.error) return step.error;
      const out = x.add(step.tool, step.args); assert.ok(!out.error, what + ': ' + out.error); return x.last();
    };
    assert.equal(make('model', {}), t('analysis.err.name'));
    make('model', { name: 'Stomme' });
    assert.deepEqual(make('node', { name: 'A', at: '0 0 0', support: 'fixed' }).support, { x: true, y: true, z: true, rx: true, ry: true, rz: true });
    assert.equal(make('node', { at: '0 0' }), t('analysis.err.point'));
    const own = { name: 'B', at: '6,5 0 0', support: 'own', 'dof.x': t('ai.change.analysis.rigid'), 'dof.z': '2500,5' };
    assert.deepEqual([make('node', own).at, x.last().support], [[6.5, 0, 0], { x: true, y: false, z: 2500.5, rx: false, ry: false, rz: false }]);
    assert.ok(typeof make('node', Object.assign({}, own, { 'dof.x': 'x' })) === 'string', 'a word that says nothing is refused');
    const beam = make('line', { name: 'Balk', start: '0 0 3', end: '6.5 0 3', start_release: 'hinge', end_release: 'own', 'end_release.own': 'RY' });
    assert.deepEqual([beam.start_release, beam.end_release, beam.end], [['ry', 'rz'], ['ry'], [6.5, 0, 3]]);
    assert.equal(make('surface', { outline: '0 0 3; 1 0 3' }), t('analysis.err.outline'));
    assert.deepEqual(make('surface', { name: 'Skiva', outline: '0 0 3; 6 0 3; 6 4 3', thickness: '0,2' }, { element: { guid: 'x', name: 'Bjälklag' } }).thickness, 0.2);
    make('group', { name: 'Egentyngd', action_type: 'PERMANENT_G', action_source: 'DEAD_LOAD_G', weight: true });
    assert.deepEqual(x.last().self_weight, [0, 0, -1]);
    make('group', { name: 'Snö', action_type: 'VARIABLE_Q' });
    const [dead, snow] = state().load_groups;
    assert.equal(make('group', { name: 'Brott', type: 'LOAD_COMBINATION' }), t('analysis.err.groups'));
    assert.deepEqual(make('group', { name: 'Brott', type: 'LOAD_COMBINATION', ['factor:' + dead.id]: '1,2', ['factor:' + snow.id]: '1.5' }).groups, [{ id: dead.id, factor: 1.2 }, { id: snow.id, factor: 1.5 }]);
    const on = state().members[0].id;
    assert.deepEqual(make('load', { on, group: snow.id, force: '0 0 -5', projected: true }).force, [0, 0, -5]); const said = () => D.require('ai/write-tools').describe(x.last());
    assert.deepEqual([x.last().name, / kN\/m\b/.test(said())], [t('analysis.auto.load', { n: 1 }), true], 'named in the app\'s language, and said along a line (G366): ' + said());
    make('load', { on: state().nodes[0].id, group: snow.id, force: '0 0 -5' }); assert.ok(/ kN(,|$)/.test(said()) && x.last().name === t('analysis.auto.load', { n: 2 }), said());
    assert.equal(make('load', { on, group: snow.id, force: '0 0 0' }), t('analysis.err.zero'));
    assert.equal(make('load', { on, group: snow.id, force: '0 0 -1', end_force: '0 0 -2', distance: '1' }), t('analysis.err.oneload'));
    // Changed: only what differs, and an emptied support is said free in every way.
    const now = state(); const change = (what, item, v) => { const n = x.cs.ops.length; const out = make(what, v, { item }); return typeof out === 'string' ? out : Object.fromEntries(Object.entries(x.cs.ops[n]).filter(([k]) => !['tool', 'id', 'ref'].includes(k))); };
    assert.equal(change('node', now.nodes[0], {}), t('analysis.err.same'));
    assert.deepEqual(change('node', now.nodes[0], { support: '' }), { support: { x: false, y: false, z: false, rx: false, ry: false, rz: false } });
    assert.deepEqual(change('line', now.members[0], { end_release: '' }), { end_release: [] });
    assert.equal(change('surface', now.members[1], { thickness: '' }), t('analysis.err.keep', { field: t('analysis.thickness') }), 'what a step cannot take off is said');
    assert.deepEqual(change('group', now.load_groups[0], { weight: false }), { self_weight: [0, 0, 0] });
    assert.deepEqual(change('load', now.loads[0], { force: '0 0 -6' }), { force: [0, 0, -6] });
    // The unit goes with what the load is on, in the form and in the step's words (G421, G422).
    const wordsOf = (/** @type {any} */ op) => D.require('ui/bearbeta/change-steps').namer({ datasetId: 'x', read: async () => new Map() }).text(op, x.cs.ops); const slab = now.members[1].id;
    make('load', { on: slab, group: snow.id, force: '0 0 -2.5', projected: true }); const over = wordsOf(x.cs.ops[x.cs.ops.length - 1]); const along = wordsOf(x.cs.ops.find((op) => op.tool === 'create_structural_load'));
    assert.ok(/\) kN\/m²/.test(over) && over.includes(t('ai.change.analysis.projected.area')), over); assert.ok(/\) kN\/m(,|$)/.test(along) && along.includes(t('ai.change.analysis.projected')), along);
    const sheet = forms.specOf({ what: 'load', state: now, model: now.models[0].id }); const label = (/** @type {string} */ k, /** @type {any} */ v) => sheet.fields.find((/** @type {any} */ f) => f.key === k).named(v);
    assert.deepEqual([slab, on].map((id) => label('force', { on: id })), [t('analysis.force', { unit: 'kN/m²' }), t('analysis.force', { unit: 'kN/m' })]);
    assert.deepEqual([label('force', { on, distance: '1' }), label('moment', { on }), label('local', { on: slab }), label('projected', { on: slab })], [t('analysis.force', { unit: 'kN' }), t('analysis.moment', { unit: 'kNm/m' }), t('analysis.local.surface'), t('analysis.projected.surface')]);
    const old = forms.specOf({ what: 'group', state: Object.assign({}, now, { schema: 'IFC2X3' }), model: now.models[0].id });
    assert.ok(old.old && !old.fields.find((f) => f.key === 'weight').shown({ type: 'LOAD_CASE' }) && !old.fields.find((f) => f.key.startsWith('factor:')).shown({ type: 'LOAD_COMBINATION' }), 'IFC2X3 is told what it cannot say');
  }, 30000);

  test('analysis forms: members of the marked elements meet in one node, and one that has a part or no line is left out', async (assert) => {
    await ai(); const own = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }; const ring = (a, b) => [[-a, -b], [a, -b], [a, b], [-a, b]];
    const body = (guid, type, placement, depth, r) => ({ id: guid, guid, name: guid, type, placement, items: [{ kind: 'extrusion', frame: own, dir: [0, 0, 1], depth, profile: { kind: 'rectangle', ring: r } }] });
    const column = body('P', 'IfcColumn', own, 3, ring(0.1, 0.1)); const beam = body('B', 'IfcBeam', { o: [0.1, 0, 3.1], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, 5, ring(0.1, 0.1));
    const slab = body('S', 'IfcSlab', own, 0.2, [[0, 0], [5, 0], [5, 4], [0, 4]]);
    const got = reader().fromElements([column, beam, slab, Object.assign({}, column, { guid: 'T', name: 'T' }), { guid: 'X', name: 'X', type: 'IfcBeam', items: [{ kind: 'brep' }] }], { frame: { o: [1, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, nodes: [[-1, 0, 0.05]], gather: 0.3, taken: new Set(['T']) });
    assert.deepEqual(got.members.map((m) => [m.element, m.start || m.outline.length, m.end || m.thickness]), [['P', [-1, 0, 0.05], [-1, 0, 3]], ['B', [-1, 0, 3], [4.1, 0, 3.1]], ['S', 4, 0.2]], 'the foot takes the node there is, and the beam the column\'s top');
    assert.deepEqual(got.left, [{ name: 'T', why: 'taken' }, { name: 'X', why: 'shape' }]);
    assert.deepEqual([null, {}, reader().SUPPORTS.pinned, { x: 5 }].map(reader().supportOf), ['', '', 'pinned', 'own']);
  });

  test('analysis section: the models of the file are read, a part is changed, added and removed, and the lines are drawn', async (assert) => {
    await ai(); const { t } = D.require('ui/i18n'); const x = set(assert); let sure = false; let drawn = 0;
    const s = D.require('ui/bearbeta/analysis-section').create({ source: () => ({ key: 'a', read: () => reader().load(bytesOf('IFC4')) }), ops: () => x.cs.ops, add: async (tool, args) => x.add(tool, args), redraw: () => { drawn += 1; }, confirm: async () => sure });
    document.body.appendChild(s.el); const q = (sel) => /** @type {any} */ (s.el.querySelector(sel));
    try {
      await s.sync(); assert.equal(s.state.error, '');
      const st = s.laid(); const mine = reader().under(st, s.now().id);
      assert.deepEqual(['nodes', 'members', 'load_groups', 'loads'].map((k) => s.el.querySelectorAll(`[data-analysis-list="${k}"] [data-analysis-item]`).length), [mine.nodes.length, mine.members.length, mine.load_groups.length, mine.loads.length]);
      assert.ok(!/analysis\.|\{\w+\}|undefined|\[object/.test(s.el.textContent), s.el.textContent);
      assert.equal(s.lines().length, mine.members.length + 3 * mine.nodes.length); assert.ok(drawn > 0);
      assert.deepEqual(s.lines()[0].pts[0].length, 3);
      for (const what of ['model', 'node', 'line', 'surface', 'group', 'load']) { s.openForm(what); assert.ok(q(`[data-analysis-form="${what}"]`), what); assert.deepEqual(bare(s.el), [], what + ': every field and button has a tip'); assert.ok(!/analysis\.|\{\w+\}/.test(s.el.textContent), what + ': every text is there'); }
      s.open({ what: 'model', item: mine.nodes[0].id });
      assert.equal(q('[data-analysis-item][data-analysis-form]').getAttribute('data-analysis-item'), mine.nodes[0].id, 'opened from Struktur');
      s.form().state.values.at = '0 0 0.5'; assert.ok(await s.form().make(), s.form() && s.form().state.error);
      assert.deepEqual([x.last().tool, x.last().at, reader().under(s.laid(), s.now().id).nodes[0].at], ['edit_structural_item', [0, 0, 0.5], [0, 0, 0.5]], 'the step shows at once');
      s.open({ what: 'load', on: mine.nodes[0].id }); assert.equal(s.form().state.values.on, mine.nodes[0].id, 'a load on the part of the row');
      s.openForm('load');
      const n = x.cs.ops.length; assert.equal(await s.remove(mine.loads[0]), false); assert.equal(x.cs.ops.length, n, 'not before it is confirmed');
      sure = true; assert.ok(await s.remove(mine.loads[0]), s.state.error); assert.equal(s.el.querySelectorAll('[data-analysis-list="loads"] [data-analysis-item]').length, mine.loads.length - 1);
      s.openForm('model'); s.form().state.values.name = 'Ny'; assert.ok(await s.form().make()); assert.equal(s.now().name, 'Ny', 'the new model is shown');
      assert.equal(q('[data-analysis-add="load"]').getAttribute('title') || t('analysis.add.load.tip'), t('analysis.add.load.tip'));
      // The inspector drawn anew while the file was read: the view had no lines, and asks for them again (G367).
      s.state.model = st.models[0].id; s.el.remove(); assert.equal(s.lines().length, 0); document.body.appendChild(s.el); const before = drawn; await s.sync(); assert.ok(drawn > before && s.lines().length > 0); const again = drawn; await s.sync(); assert.equal(drawn, again, 'once');
    } finally { s.destroy(); }
  }, 30000);

  test('analysis tool: Bygg draws a member, an upright one, a surface and a node, in a model it makes first', async (assert) => {
    await ai(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('tool'); let marked = /** @type {number[]} */ ([]); let redrawn = 0;
    const facts = Object.assign(await reader().load(bytesOf('IFC4')), { models: [], nodes: [], members: [], load_groups: [], loads: [] }); const mine = facts.buildings[0].id; facts.buildings = [{ id: '0Grannhuset89012345678', name: 'Grannhus', frame: reader().WORLD }, { id: mine, name: 'Hus', frame: reader().WORLD }]; let house = '';
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, typeOf: () => '', select() {}, setSketch() {}, setTool() {} };
    const body = { guid: '0Pelare890123456789aBc', name: 'P1', type: 'IfcColumn', placement: reader().WORLD, items: [{ kind: 'extrusion', frame: reader().WORLD, dir: [0, 0, 1], depth: 3, profile: { kind: 'rectangle', ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]] } }] };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, building: house }], types: () => [], ops: () => cs.ops, schema: () => 'IFC4', marked: () => marked, shapeOf: async () => body, analysis: () => ({ key: 'k', read: async () => facts }), redraft: () => { redrawn += 1; }, add: (name, args) => w.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const field = (key) => { const el = /** @type {any} */ (bar.el.querySelector(`[data-model-tools-build="analysis.${key}"]`)); if (!el) throw new Error('no field ' + key); return el; };
    const put = (key, v) => { const el = field(key); el.value = String(v); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
    const click = async (...pts) => { for (const [x, y] of pts) { bar.tool.click(x, y, {}); await wait(0); await wait(0); } };
    const error = () => { const el = bar.el.querySelector('[data-model-tools-error]'); return el ? el.textContent : ''; };
    try {
      bar.use('analysis'); await wait(20); bar.state.exact = true;
      assert.equal(redrawn, 1, 'the plan is drawn anew once the file is read');
      assert.deepEqual([bare(bar.el), /model\.edit\.|analysis\.|\{\w+\}/.test(bar.el.textContent)], [[], false]);
      await click([0, 0], [60, 0]); assert.equal(error(), t('model.edit.analysis.which'), 'two buildings, and the storey tells of none'); bar.finish(); house = 'Hus';
      await click([0, 0], [60, 0]); assert.equal(error(), ''); assert.equal(cs.ops[0].building, mine, 'the storey\'s building, not the neighbour\'s');
      assert.deepEqual(cs.ops.map((o) => o.tool), ['create_structural_model', 'create_structural_member'], 'the model first');
      assert.equal(cs.ops[1].name, t('analysis.auto.line', { n: 1 }), 'a name in the app\'s language (G420)');
      assert.deepEqual([cs.ops[1].model, cs.ops[1].start, cs.ops[1].end], [cs.ops[0].ref, [0, 0, 0], [6, 0, 0]]);
      assert.deepEqual(cs.ops[1].node_names, [1, 2].map((n) => t('analysis.auto.node', { n })), 'the nodes it makes are named too (P-1989)');
      await click([60, 40]); assert.deepEqual([cs.ops[2].start, cs.ops[1].name, cs.ops[2].name], [[6, 0, 0], t('analysis.auto.line', { n: 1 }), t('analysis.auto.line', { n: 2 })], 'on from there, each with a name of its own'); assert.deepEqual(cs.ops[2].node_names, [null, t('analysis.auto.node', { n: 3 })]); bar.finish();
      await click([0, 100], [0, 100]); assert.equal(error(), t('model.edit.analysis.upright')); bar.finish();
      put('z2', '3'); await click([0, 100], [0, 100]); assert.deepEqual([cs.ops[3].start, cs.ops[3].end], [[0, 10, 0], [0, 10, 3]], 'a column');
      put('what', 'surface'); await click([0, 0], [60, 0], [60, 40]); bar.finish(); assert.equal(error(), '');
      assert.deepEqual(cs.ops[4].outline, [[0, 0, 0], [6, 0, 0], [6, 4, 0]]);
      put('what', 'node'); await click([200, 200]); assert.deepEqual([cs.ops[5].tool, cs.ops[5].at, cs.ops[5].support.x, cs.ops[5].support.rx], ['create_structural_connection', [20, 20, 0], true, false]);
      assert.equal(field('said').textContent, t('model.edit.analysis.node.loose'), 'it holds nothing yet');
      // On a member it is joined to it; where a member's own node will be it waits; and a node with a name is given the support.
      const n = cs.ops.length; await click([30, 0]); assert.deepEqual(cs.ops[n].members, [cs.ops[1].ref]); assert.equal(bar.el.querySelector('[data-model-tools-build="analysis.said"]'), null);
      await click([0, 0]); assert.equal(error(), t('model.edit.analysis.node.made', { name: '' })); assert.equal(cs.ops.length, n + 1);
      put('support', 'fixed'); await click([200, 200]); assert.deepEqual([cs.ops[n + 1].tool, cs.ops[n + 1].id, cs.ops[n + 1].support.rx], ['edit_structural_item', cs.ops[5].ref, true]);
      w.call(cs, 'manage_changeset', { action: 'remove_last' }); w.call(cs, 'manage_changeset', { action: 'remove_last' });
      // While they wait in Ändringar the plan draws them, on the storeys they lie on.
      const seen = bar.analysisDraft((p) => p, 0, 3); assert.ok(seen.every((x) => x.site && (x.line || x.outline)), JSON.stringify(seen[0]));
      assert.deepEqual([['line', 1], ['outline', 4]].map(([k, i]) => seen.find((x) => x[k] && x.ref === cs.ops[i].ref)[k]), [[[0, 0], [6, 0]], [[0, 0], [6, 0], [6, 4]]]);
      assert.deepEqual(bar.analysisDraft((p) => p, 10, 13), [], 'not on another storey');
      const tool = D.require('ui/bearbeta/analysis-tool'); assert.deepEqual(tool.WHAT, ['line', 'surface', 'node']);
      field('marked').click(); await wait(20); assert.equal(error(), t('model.edit.analysis.marked.none'));
      marked = [7]; field('marked').click(); await wait(50);
      assert.deepEqual([cs.ops[6].name, cs.ops[6].element, cs.ops[6].end], ['P1', body.guid, [0, 0, 3]]);
      assert.ok(field('said').textContent.includes('1'));
      field('marked').click(); await wait(50); assert.equal(cs.ops.length, 7, 'it has a part already'); assert.ok(field('said').textContent.includes('P1'));
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('resource forms: a resource with its hours and costs for the task chosen, and an objective with its metrics, made, changed and removed', async (assert) => {
    await ai(); const forms = D.require('ui/bearbeta/resource-forms'); const { t } = D.require('ui/i18n'); const x = set(assert);
    const facts = await D.require('data/model-resources').load(bytesOf('IFC4')); const task = facts.tasks[0]; let picked = /** @type {number[]} */ ([]);
    const o = { bytes: async () => bytesOf('IFC4'), ops: () => x.cs.ops, add: async (tool, args) => x.add(tool, args), task: () => ({ id: 1, guid: task.id, name: task.name }), picked: () => picked, confirm: async () => true };
    const r = forms.resource(o); const g = forms.objective(o); document.body.append(r.el, g.el);
    const args = () => Object.fromEntries(Object.entries(x.last()).filter(([k]) => k !== 'tool'));
    try {
      await r.ready; await g.ready;
      for (const f of [r, g]) { for (const id of ['', String(f.state.read[f === r ? 'resources' : 'objectives'][0].id)]) { f.choose(id); assert.deepEqual(bare(f.el), []); assert.ok(!/(resource|objective)\.|\{\w+\}|undefined/.test(f.el.textContent), f.el.textContent); } f.choose(''); }
      assert.equal(await r.go(), false); assert.equal(r.state.error, t('resource.err.name'));
      Object.assign(r.state.values, { name: 'Montörer', kind: 'labor', work: '40', usage: '3', amount: '520,5', category: 'Arbete', per: 'h', gives: true });
      assert.ok(await r.go(), r.state.error);
      assert.deepEqual(args(), { name: 'Montörer', kind: 'labor', tasks: [task.id], work: 40, usage: 3, costs: [{ amount: 520.5, category: 'Arbete', unit_basis: { value: 1, unit: 'h' } }] });
      const one = facts.resources.find((y) => y.work) || facts.resources[0]; r.choose(one.id);
      assert.equal(await r.go(), false); assert.equal(r.state.error, t('resource.err.same'));
      r.state.values.work = ''; r.state.values.description = 'Två lag'; assert.ok(await r.go(), r.state.error); assert.deepEqual(args(), { resource: one.id, description: 'Två lag', work: 0 });
      const works = one.tasks.includes(task.id); assert.ok(await r.assign(works), r.state.error); assert.deepEqual([x.last().tool, x.last().remove || false], ['assign_resource', works]);
      assert.ok(await r.remove()); assert.deepEqual([x.last().tool, x.last().ids], ['delete_elements', [one.id]]);
      Object.assign(g.state.values, { name: 'Tyst sovrum', grade: 'HARD', qualifier: 'REQUIREMENT', metrics: [{ name: 'Ljudklass', benchmark: 'EQUALTO', value: 'B', unit: '', set: 'Pset_SpaceCommon', property: '', source: '' }] });
      assert.equal(await g.go(), false); assert.equal(g.state.error, t('objective.err.property'));
      Object.assign(g.state.values.metrics[0], { set: '' }); g.state.values.metrics.push({ name: 'Area', benchmark: 'GREATERTHANOREQUALTO', value: '7,5', unit: 'm2', set: '', property: '', source: '' });
      g.state.values.aggregator = 'LOGICALAND'; picked = [30]; g.state.values.gives = true; assert.ok(await g.go(), g.state.error);
      assert.deepEqual([x.last().metrics.map((m) => [m.name, m.benchmark, m.value, m.unit || null]), x.last().aggregator, x.last().ids], [[['Ljudklass', 'EQUALTO', 'B', null], ['Area', 'GREATERTHANOREQUALTO', 7.5, 'm2']], 'LOGICALAND', [30]]);
      // What it is for, who sets it and its document: a known standard gets its address, a person's address is refused, and what is emptied goes.
      const aims = () => { const o1 = x.last(); return [o1.intent, o1.creating_actor, o1.standard]; }; Object.assign(g.state.values, { name: 'Leveransens mått', intent: 'Förvaltning', creating_actor: 'namn@exempel.invalid', standard: 'ISO 7817-1 2024' });
      assert.equal(await g.go(), false); assert.equal(g.state.error, t('objective.err.actor')); g.state.values.creating_actor = 'Beställaren'; assert.ok(await g.go(), g.state.error);
      assert.deepEqual(aims(), ['Förvaltning', 'Beställaren', { identification: 'ISO 7817-1', name: 'ISO 7817-1', edition: '2024', status: 'FINAL', location: 'https://www.iso.org/standard/82914.html' }]);
      const said = Object.assign({}, facts.objectives[0], { intent: 'Drift', creating_actor: 'Beställaren', standard: { identification: 'ISO 7817-1', name: 'ISO 7817-1', edition: '2024', location: null, status: null } }); const values = forms.OBJECTIVE.valuesOf(said);
      assert.equal(forms.OBJECTIVE.stepOf(values, said, { old: false }).why, 'same', 'read back as it is'); assert.deepEqual(forms.OBJECTIVE.stepOf(Object.assign({}, values, { intent: '', creating_actor: 'Förvaltaren', standard: '' }), said, { old: false }).step.args, { objective: said.id, name: null, description: null, source: null, intent: '', creating_actor: 'Förvaltaren', standard: {}, grade: null, qualifier: null, aggregator: null, metrics: null });
      const goal = facts.objectives[0]; g.choose(String(goal.id)); assert.equal(await g.go(), false); assert.equal(g.state.error, t('objective.err.same'), 'read back as it is');
      picked = []; assert.equal(await g.assign(false), false); assert.equal(g.state.error, t('objective.err.marked'));
      picked = [30]; assert.ok(await g.assign(true)); assert.deepEqual([x.last().tool, x.last().objective, x.last().remove], ['assign_objective', goal.id, true]);
      assert.ok(await g.remove()); assert.deepEqual([x.last().tool, x.last().confirm], ['remove_objective', true]);
      const old = forms.resource(Object.assign({}, o, { bytes: async () => bytesOf('IFC2X3') })); await old.ready;
      assert.ok(old.el.querySelector('[data-resource-help="old"]') && !old.el.querySelector('[data-resource-field="work"]'), 'IFC2X3 has no hours'); old.destroy();
      assert.deepEqual([t('ai.change.objective.yes'), '2,5', 'REI 60', ''].map(forms.valueOf), [true, 2.5, 'REI 60', null]);
    } finally { r.destroy(); g.destroy(); }
  }, 30000);

  test('analysis forms: the core writes what the forms make in IFC4 and IFC2X3, and the app reads it back as it showed it', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const forms = D.require('ui/bearbeta/analysis-forms'); const made = [];
    try {
      await bridge.start(); const t0 = performance.now(); while (bridge.state === 'busy' && performance.now() - t0 < 60000) await wait(100);
      for (const schema of ['IFC4', 'IFC2X3']) {
        const ds = await D.require('io/import').run(new File([fixture(schema)], schema + '.ifc'), { format: 'model' }, null, schema + '.ifc'); made.push(ds.id);
        const x = set(assert); const facts = await reader().load(bytesOf(schema)); const state = () => reader().stateOf(facts, x.cs.ops); let model = '';
        const make = (what, v, item) => { const o = { what, state: state(), model, item: item || null }; const spec = forms.specOf(o); const step = forms.stepOf(o, spec, Object.assign({}, spec.values, v)); assert.ok(!step.error, `${schema} ${what}: ${step.error}`); const out = x.add(step.tool, step.args); assert.ok(!out.error, `${schema} ${what}: ${out.error}`); return out.ref; };
        model = make('model', { name: 'Tillbyggnad' });
        make('node', { name: 'N1', at: '0 0 0', support: 'pinned' }); const post = make('line', { name: 'Pelare', start: '0 0 0', end: '0 0 3', end_release: 'hinge' }); make('line', { name: 'Balk', start: '0 0 3', end: '5 0 3' });
        const plate = make('surface', { name: 'Skiva', outline: '0 0 3; 5 0 3; 5 4 3', thickness: '0,2' }); const snow = make('group', { name: 'Snölast', action_type: 'VARIABLE_Q', action_source: 'SNOW_S' });
        make('load', { name: 'L1', on: plate, group: snow, force: '0 0 -2' }); make('load', { name: 'L2', on: post, group: snow, force: '1 0 0', distance: '1,5' });
        const old = facts.nodes.find((n) => n.name); make('node', { description: 'Ändrad' }, old);
        const want = state(); const out = await D.require('data/ifc-ops').previewChangeset(ds.id, x.w.toWheel(x.cs), { changesetId: x.cs.id });
        assert.equal(out.report.errors, 0, schema + ': ' + JSON.stringify(out.report.findings));
        const got = await reader().load(typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes)); const mine = (st) => { const m = st.models.find((y) => y.name === 'Tillbyggnad'); return reader().under(st, m.id); };
        const plain = (u) => ({ nodes: u.nodes.map((n) => [n.name, n.at, n.support]), members: u.members.map((m) => [m.name, m.kind, m.start, m.end, m.outline, m.thickness, m.end_release]), groups: u.load_groups.map((g) => [g.name, g.type, g.action_type, g.action_source]), loads: u.loads.map((l) => [l.name, l.kind, l.force, l.distance, l.coordinates]) });
        const sorted = (p) => Object.fromEntries(Object.entries(p).map(([k, list]) => [k, list.map((y) => JSON.stringify(y)).sort()]));
        assert.deepEqual(sorted(plain(mine(got))), sorted(plain(mine(want))), schema);
        assert.equal(got.nodes.find((n) => n.id === old.id).description, 'Ändrad');
      }
      return 'ok';
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 300000);
})();
