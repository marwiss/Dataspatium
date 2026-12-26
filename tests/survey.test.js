// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Inmätta punkter och ytor (P-2528): the names, the faces and the steps, the tool with its sketch in plan and in 3D, a table's points, an area that a vehicle takes, and how what is saved is read and drawn again. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai', 'bearbeta', 'draw', 'road'], () => resolve(null))).catch(reject); });
  const round = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x));
  /** The tool over a storey 5 m over the project's zero, whose steps go into a change set. */
  function made(schema = 'IFC4') {
    const w = D.require('ai/write-tools'); const cs = w.create('survey'); const say = { marked: /** @type {any[]} */ ([]) };
    const s = /** @type {any} */ ({ tool: 'survey', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const el = () => document.createElement('span');
    const options = /** @type {any} */ ({ schema: () => schema, ops: () => cs.ops, marked: () => say.marked });
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); s.error = out.error || ''; return out.error ? null : out; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]); for (const x of list) { const out = add(x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); if (!out) return false; refs.push(out.ref || null); last = out.refs || []; } return true; };
    const kit = { s, options, add: (/** @type {string} */ n, /** @type {any} */ a) => !!add(n, a), addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => [p[0], p[1], p[2] + 5], fromModel: (/** @type {number[]} */ p) => [p[0], p[1], p[2] - 5], num: el, optionalNumber: el, textField: el };
    const lines = D.require('ui/bearbeta/line-tools').create(kit); return { cs, s, say, lines, tool: lines.survey, o: lines.state.survey, steps: () => D.require('ai/many-steps').each(cs.ops) };
  }

  test('surveyed points (P-2528): names count up, a ring becomes flat faces, and points with names are gathered in one group', async (assert) => {
    await ready(); const v = D.require('data/survey');
    assert.deepEqual([['7', 2], ['P09', 1], ['P', 0], ['P', 2], ['', 4], [' A1 ', 0]].map(([x, i]) => v.named(/** @type {any} */ (x), i)), ['9', 'P10', 'P1', 'P3', '', 'A1']);
    const level = [[0, 0, 1], [4, 0, 1], [4, 3, 1], [0, 3, 1]]; const leaning = level.map((p) => [p[0], p[1], p[0] * 0.1]); const bent = level.map((p, i) => [p[0], p[1], i === 2 ? 1.5 : 1]);
    assert.deepEqual([level, leaning, bent].map((r) => v.facesOf(r).length), [1, 1, 2]); assert.ok(v.facesOf(bent).every((/** @type {any} */ f) => f.length === 3));
    const many = Array.from({ length: 700 }, (_x, i) => { const a = i / 700 * 2 * Math.PI; return [10 * Math.cos(a), 10 * Math.sin(a), 0]; }); assert.equal(v.facesOf(many).length, 698, 'more corners than one face takes');
    assert.deepEqual([v.crossed(level), v.crossed([[0, 0], [4, 3], [4, 0], [0, 3]])], [false, true]);
    assert.deepEqual(v.stepsOf({ name: 'Gräns', what: null, points: [{ name: '', at: [1, 2, 3] }, { name: '', at: [4, 5, 6] }] }), [{ tool: 'create_annotation', args: { name: 'Gräns', points: [[1, 2, 3], [4, 5, 6]], kind: 'survey', faces: null, element: null, description: null, object_type: null } }]);
    assert.deepEqual([v.guess(['Punkt', 'East', 'North', 'Höjd (m)']), v.guess(['x', 'y', 'z'])], [{ name: 'Punkt', x: 'East', y: 'North', z: 'Höjd (m)' }, { name: '', x: 'x', y: 'y', z: 'z' }]);
    assert.deepEqual(v.read([{ row: 1, name: 'A', x: '1,5', y: 2, z: '3' }, { row: 2, x: '', y: null, z: '' }, { row: 3, x: 1, y: 2, z: '' }]), { points: [{ row: 1, name: 'A', at: [1.5, 2, 3] }], faults: [{ row: 3, role: 'z' }] });
    // More points than a group takes at once go into it in turns, and each step names what the steps before it made.
    const w = D.require('ai/write-tools'); const cs = w.create('many'); const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]); const REPEATED = D.require('ai/model-ops').ENUMS.repeated_operations.includes('create_annotation'); const n = REPEATED ? 700 : 150;
    for (const x of v.stepsOf({ name: 'Mätning', what: 'Kantsten', points: Array.from({ length: n }, (_x, i) => ({ name: 'P' + i, at: [i, 0, 0] })) })) { const out = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); assert.ok(out.ok, String(out.error)); refs.push(out.ref || null); last = out.refs || []; }
    const all = D.require('ai/many-steps').each(cs.ops); const groups = all.filter((/** @type {any} */ x) => /group$/.test(x.tool)); const annotated = all.filter((/** @type {any} */ x) => x.tool === 'create_annotation');
    assert.deepEqual([annotated.length, groups[0].tool, groups[0].name, groups.flatMap((/** @type {any} */ g) => g.ids)], [n, 'create_group', 'Mätning', annotated.map((/** @type {any} */ x) => x.ref)]); if (groups[1]) assert.equal(groups[1].id, groups[0].ref);
    return 'ok';
  });

  test('surveyed points (P-2528): the tool places points with heights and names and draws an area, each seen in plan and in 3D before the preview', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { cs, s, say, lines, tool, o, steps } = made(); const near = (/** @type {any} */ a, /** @type {any} */ b, /** @type {string} */ why) => assert.deepEqual(round(a), round(b), why); const marks = () => D.require('viz/model-draft').marksOf(cs.ops, () => ({ origin: [0, 0, 5], angle: 0 }));
    o.level = 0.12; tool.place([0, 3]); o.level = 0.05; tool.place([6, 0]); near(tool.dots(), [[0, 3, 0.12], [6, 0, 0.05]], 'each at its own height'); assert.deepEqual(tool.sketch().map((/** @type {any} */ x) => x.label), ['1', '2'], 'named while they are placed');
    tool.place([6, 0]); assert.deepEqual([s.error, cs.ops.length, s.chain.length], [t('model.edit.survey.noname'), 0, 2], 'the points stay');
    s.error = ''; Object.assign(o, { name: 'Mätning 1', what: 'Kantsten' }); tool.end(); assert.deepEqual([s.error, s.chain.length, o.first], ['', 0, '3'], 'the next one goes on counting');
    near(steps().map((/** @type {any} */ x) => [x.tool, x.name, x.points || x.ids.length, x.kind || null, x.object_type]), [['create_annotation', '1', [[0, 3, 5.12]], 'survey', 'Kantsten'], ['create_annotation', '2', [[6, 0, 5.05]], 'survey', 'Kantsten'], ['create_group', 'Mätning 1', 2, null, 'Kantsten']], 'a point each and their group');
    const flat = (/** @type {number[]} */ p) => p; assert.deepEqual(steps().slice(0, 2).map((/** @type {any} */ x) => lines.draftOf(x, flat)[0]).map((/** @type {any} */ x) => [x.point, x.label]), [[[0, 3], '1'], [[6, 0], '2']], 'in the plan'); near(marks().points, [[0, 3, 5.12], [6, 0, 5.05]], 'in 3D');
    // Points more under the same name join the group there is; without a first name they are one annotation.
    tool.place([7, 0]); tool.end(); const more = steps().pop(); assert.deepEqual([more.tool, more.id, more.ids.length], ['set_group', steps()[2].ref, 1]);
    o.first = ''; tool.place([1, 1]); tool.place([2, 1]); tool.end(); const both = steps().pop(); assert.deepEqual([both.tool, both.name, both.points.length], ['create_annotation', 'Mätning 1', 2]); assert.equal(lines.draftOf(both, flat)[1].label, '', 'no name of their own to show');
    // An area closes on its first corner; one that crosses itself is not saved.
    Object.assign(o, { way: 'area', name: 'Vändplats', what: '', level: 0, at: 'marked' }); for (const q of [[0, 0], [4, 0], [4, 3], [0, 3]]) tool.place(q);
    assert.ok(tool.sketch()[0].label.startsWith('12 '), tool.sketch()[0].label); tool.place([0, 0]); assert.equal(s.error, t('model.edit.survey.nomarked')); say.marked = [12]; s.error = ''; tool.place([0, 0]);
    const area = steps().pop(); near([area.name, area.kind, area.faces, area.element], ['Vändplats', null, [[[0, 0, 5], [4, 0, 5], [4, 3, 5], [0, 3, 5]]], 12], 'its corners'); assert.equal(lines.draftOf(area, flat)[0].outline.length, 4); near(marks().lines.pop().length, 5, 'its rim in 3D');
    const n = cs.ops.length; for (const q of [[0, 0], [4, 3], [4, 0], [0, 3]]) tool.place(q); tool.end(); assert.deepEqual([s.error, cs.ops.length], [t('model.edit.survey.crossed'), n]);
    return 'ok';
  });

  test('surveyed points (P-2528): a table\'s points come with their heights and names, and what is lacking is said', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const holes = D.require('ui/bearbeta/borehole-form'); const form = D.require('ui/bearbeta/survey-form'); const was = holes.rowsOf; let rows = [['K1', '10,5', '20', '3,25'], ['K2', '11', '21', '3,5'], ['', '12', '22', '3,75']];
    assert.deepEqual(D.require('data/survey').guess(['Punkt-Nr.', 'Rechtswert', 'Hochwert', 'Höhe (m)']), { name: 'Punkt-Nr.', x: 'Rechtswert', y: 'Hochwert', z: 'Höhe (m)' }, 'a German list');
    const wait = async (/** @type {() => any} */ fn) => { for (let i = 0; i < 200; i++) { const x = fn(); if (x) return x; await new Promise((r) => setTimeout(r, 10)); } throw new Error('waited in vain'); };
    const columns = ['Punkt', 'E', 'N', 'Höjd'].map((name) => ({ name })); const tables = form.tables([{ id: 'a', name: 'Annat', columns: [{ name: 'q' }] }, { id: 'b', name: 'Mätning', columns }, { id: 'c', name: 'Modell', kind: 'model', columns }]); assert.deepEqual(tables.map((/** @type {any} */ x) => x.id), ['b', 'a'], 'the one that fits first');
    holes.rowsOf = async () => ({ names: columns.map((c) => c.name), rows });
    let f = /** @type {any} */ (null);
    try {
      const open = () => { f = form.create({ tables, place: null, underlay: D.has('data/plan-underlay') ? D.require('data/plan-underlay') : { fromTMOf: () => null }, extent: null }); document.body.append(f.node); return wait(() => f.node.querySelector('[data-survey-answer]').firstChild); };
      await open(); assert.equal(f.node.querySelector('[data-survey-found]').getAttribute('data-survey-found'), '3'); assert.equal(f.node.querySelector('[data-survey-unnamed]').getAttribute('data-survey-unnamed'), '1');
      await assert.throws(() => f.result()); f.state.name = 'Mätning 7'; assert.deepEqual(f.result(), { name: 'Mätning 7', points: [{ name: 'K1', at: [10.5, 20, 3.25] }, { name: 'K2', at: [11, 21, 3.5] }, { name: '', at: [12, 22, 3.75] }] });
      assert.ok(!/survey\.|\{\w+\}/.test(f.node.textContent), f.node.textContent); for (const el of f.node.querySelectorAll('dm-input, dm-select')) assert.ok(el.getAttribute('title') || el.getAttribute('data-tip') || el.querySelector('[data-tip]'), 'a tip'); f.node.remove();
      rows = [['K1', '1', '2', 'x']]; await open(); assert.ok(f.node.querySelector('[data-survey-faults]') && f.node.textContent.includes(t('survey.role.z'))); f.state.name = 'A'; await assert.throws(() => f.result());
    } finally { holes.rowsOf = was; if (f) f.node.remove(); }
    return 'ok';
  });

  test('surveyed points (P-2528): the ground a vehicle takes is saved as an area along the way\'s height, in every version of IFC', async (assert) => {
    await ready(); const KEY = 'dataspatium.swept-vehicle'; const was = localStorage.getItem(KEY); localStorage.removeItem(KEY); let f = /** @type {any} */ (null);
    try {
      f = D.require('ui/bearbeta/swept-path-form').create({ way: [[0, 0, 2], [20, 0, 2], [40, 0, 3]], schema: 'IFC4' }); document.body.append(f.node); await f.first; const set = (/** @type {string} */ key, /** @type {string} */ v) => { const el = f.node.querySelector(`[data-swept-field="${key}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('standard', 'Lbn'); for (let i = 0; i < 400 && !f.state.answer; i++) await new Promise((r) => setTimeout(r, 20)); await assert.throws(() => f.result()); set('as', 'area'); const got = f.result(); const z = got.rings.flat().map((/** @type {number[]} */ p) => p[2]);
      assert.deepEqual([got.as, Math.min(...z)], ['area', 2]); assert.ok(Math.max(...z) > 2.8, 'it rises with the way'); const faces = got.rings.flatMap(D.require('data/survey').facesOf); assert.ok(faces.length > 1 && faces.every((/** @type {any} */ x) => x.length === 3));
    } finally { if (f) f.node.remove(); if (was === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, was); }
    return 'ok';
  }, 60000);

  test('surveyed points (P-2528): saved points and areas are read with their heights and drawn in plan, each with its name', async (assert) => {
    await ready(); const m = D.require('tests/fixtures/small-ifc').start(); const ctx = Number(/** @type {any} */ (/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text()))[1]); const point = (/** @type {number[]} */ p) => m.add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(3)).join(',')}))`);
    const note = (/** @type {string} */ name, /** @type {string} */ kind, /** @type {number} */ item) => m.add(`IFCANNOTATION('${m.G()}',$,'${name}',$,$,#${m.place(2, 1, 0)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Annotation','${kind}',(#${item}))`)}))`)})`);
    const dots = note('Höjder', 'GeometricSet', m.add(`IFCGEOMETRICSET(${m.list([[0, 0, 0.5], [3, 0, 0.4]].map(point))})`));
    const at = [[0, 0, 0], [4, 0, 0], [4, 3, 1], [0, 3, 0]].map(point); const face = (/** @type {number[]} */ ids) => m.add(`IFCFACE((#${m.add(`IFCFACEOUTERBOUND(#${m.add(`IFCPOLYLOOP(${m.list(ids)})`)},.T.)`)}))`);
    const area = note('Yta', 'SurfaceModel', m.add(`IFCSHELLBASEDSURFACEMODEL((#${m.add(`IFCOPENSHELL(${m.list([face([at[0], at[1], at[2]]), face([at[0], at[2], at[3]])])})`)}))`)); m.contain(m.site, [dots, area]);
    const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text())); assert.deepEqual(read.plot, [{ id: dots, name: 'Höjder', kind: 'points', world: [[2, 1, 0.5], [5, 1, 0.4]] }, { id: area, name: 'Yta', kind: 'area', world: [[2, 1, 0], [6, 1, 0], [6, 4, 1], [2, 4, 0], [2, 1, 0]] }]);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const v = await D.require('viz/ol-storey').create(el, Object.assign({}, read.storeys[0], { plot: read.plot.map((/** @type {any} */ x) => ({ id: x.id, name: x.name, kind: x.kind, pts: x.world.map((/** @type {number[]} */ p) => p.slice(0, 2)) })) }), {});
    try {
      v.map.renderSync(); assert.deepEqual([[5, 1], [6, 2.5]].map((p) => v.pickAt(...v.pixelOf(p))), [dots, area]); assert.equal(v.typeOf(dots), 'IfcAnnotation');
      const lay = v.map.getLayers().getArray().find((/** @type {any} */ l) => l.getSource && l.getSource().getFeatures && l.getSource().getFeatures().some((/** @type {any} */ x) => x.get('dmDots'))); const said = lay.getSource().getFeatures().flatMap((/** @type {any} */ x) => [lay.getStyleFunction()(x, 0.01)].flat().map((/** @type {any} */ y) => y.getText() && y.getText().getText())).filter(Boolean); assert.deepEqual(said.sort(), ['Höjder', 'Yta']);
    } finally { v.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  test('surveyed points (P-2528): points saved are dots in the 3D view with their names, chosen by a click', async (assert) => {
    await ready(); const m = D.require('tests/fixtures/small-ifc').start(); m.contain(m.storeys[0], [m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(2, 2)},#${m.box(6, 6, 0.2)},$,$)`)]);
    const ds = await D.require('io/import').run(m.file('punkter.ifc'), { format: 'model' }, null, 'Punkter'); const host = document.createElement('div'); host.className = 'dm-model-host'; host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px;'; document.body.append(host); let hd = /** @type {any} */ (null);
    try {
      hd = await D.require('viz/model-draw').render(host, { datasetId: ds.id }, { navigation: true, label: 'test' }); hd.setProjection('orthographic'); hd.standardView('top');
      assert.equal(hd.setDimensions([{ id: 901, dots: true, pts: [[0, 0, 1]], labels: [{ at: [0, 0, 1], text: 'K1', over: true }] }, { id: 902, dots: true, pts: [[0, 0.01, 1]], labels: [{ at: [0, 0.01, 1], text: 'K2', over: true }] }, { id: 903, dots: true, pts: [[4, 4, 1]], labels: [{ at: [4, 4, 1], text: 'K3', over: true }] }]), 3); hd.redraw();
      const tags = Array.from(host.querySelectorAll('.dm-model-dim')); assert.deepEqual(tags.map((/** @type {any} */ x) => [x.textContent, x.hidden]), [['K1', false], ['K2', true], ['K3', false]], 'a name that would cover another gives way');
      const px = hd.screenOf([4, 4, 1]); assert.equal(hd.dimensionAt(px[0] + 3, px[1]), 903); assert.equal(hd.dimensionAt(px[0] + 40, px[1]), null);
    } finally { if (hd) hd.destroy(); host.remove(); await D.require('data/datasets').remove(ds.id).catch(() => null); }
    return 'ok';
  }, 60000);
})();
