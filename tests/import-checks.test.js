// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the checks after the program that wrote a model (P-300; data/import-scan, analysis/import-checks, ui/kinds/import-card), on
 * a file written here with one of each fault and beside each what looks like it and is right. Nothing goes to the network and Python
 * is not started.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const BOX = [[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 3], [2, 0, 3], [2, 1, 3], [0, 1, 3]];
  const SIDES = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];

  /** The file, and the STEP id of each thing by name. @param {{schema?: string, app?: string, boston?: boolean, map?: boolean, walls?: boolean}} [o] */
  function file(o = {}) {
    const lines = []; const id = {}; let next = 1; let g = 1;
    const add = (s, name) => { const n = next++; lines.push(`#${n}=${s};`); if (name) id[name] = n; return '#' + n; };
    const G = () => `'${('2Import' + String(g++).padStart(15, '0')).slice(0, 22)}'`;
    const text = (s) => s.replace(/[^\x20-\x7e]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`);
    const pt = (...p) => add(`IFCCARTESIANPOINT((${p.map((v) => v + '.').join(',')}))`);
    const axes = (...p) => add(`IFCAXIS2PLACEMENT3D(${pt(...p)},$,$)`); const place = (...p) => add(`IFCLOCALPLACEMENT($,${axes(...p)})`);
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${axes(0, 0, 0)},$)`);
    if (o.map) add(`IFCMAPCONVERSION(${ctx},${add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)")},674000.,6580000.,0.,$,$,$)`);
    const project = add(`IFCPROJECT(${G()},$,'P',$,$,$,$,(${ctx}),${add(`IFCUNITASSIGNMENT((${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`)})`);
    const site = add(`IFCSITE(${G()},$,'Tomt',$,$,${place(o.map ? 674000 : 0, o.map ? 6580000 : 0, 0)},$,$,.ELEMENT.,${o.boston ? '(42,21,30),(-71,-3,-35)' : '$,$'},0.,$,$)`, 'site');
    const house = add(`IFCBUILDING(${G()},$,'Hus',$,$,${place(0, 0, 0)},$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY(${G()},$,'Plan 1',$,$,${place(0, 0, 0)},$,$,.ELEMENT.,0.)`, 'storey');
    const room = add(`IFCSPACE(${G()},$,'101',$,$,${place(0, 0, 0)},$,$,.ELEMENT.,.SPACE.,$)`, 'room');
    const join = (a, list) => add(`IFCRELAGGREGATES(${G()},$,$,$,${a},(${list.join(',')}))`);
    join(project, [site]); join(site, [house]); join(house, [storey]); join(storey, [room]);

    const rep = (type, item) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','${type}',(${item}))`)}))`);
    const solid = () => rep('SweptSolid', add(`IFCEXTRUDEDAREASOLID(${add('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,2.,1.)')},${axes(0, 0, 0)},${add('IFCDIRECTION((0.,0.,1.))')},3.)`));
    /** A box of faces; `hole` gives one face a hole, and `outer` whether its outer edge is said to be that. */
    const brep = (hole, outer) => {
      const p = BOX.map((x) => pt(...x)); const loop = (list) => add(`IFCPOLYLOOP((${list.join(',')}))`);
      const faces = SIDES.map((f, i) => add(`IFCFACE((${[add(`${hole && !outer && i === 0 ? 'IFCFACEBOUND' : 'IFCFACEOUTERBOUND'}(${loop(f.map((k) => p[k]))},.T.)`)].concat(hole && i === 0 ? [add(`IFCFACEBOUND(${loop([p[0], p[1], p[2]])},.T.)`)] : []).join(',')}))`));
      return rep('Brep', add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL((${faces.join(',')}))`)})`));
    };
    const thing = (cls, name, shape, tail = ',$', key = name, tag = '$') => add(`IFC${cls}(${G()},$,'${text(name)}',$,$,${place(0, 0, 0)},${shape || '$'},${tag}${tail})`, key);
    const typed = (type, list) => add(`IFCRELDEFINESBYTYPE(${G()},$,$,$,(${list.join(',')}),${type})`);
    const value = (name, v) => add(`IFCPROPERTYSINGLEVALUE('${text(name)}',$,${v},$)`);
    const set = (name, list) => add(`IFCPROPERTYSET(${G()},$,'${text(name)}',$,(${list.join(',')}))`);
    const has = (list, sets) => sets.forEach((s) => add(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${list.join(',')}),${s})`));

    const wall = thing('WALL', 'V1', solid()); const loose = thing('DOOR', 'D1', solid(), ',$,$,$,$,$'); const good = thing('DOOR', 'D2', solid(), ',$,$,$,$,$');
    const hole = add(`IFCOPENINGELEMENT(${G()},$,'H',$,$,${place(0, 0, 0)},${solid()},$,$)`);
    add(`IFCRELVOIDSELEMENT(${G()},$,$,$,${wall},${hole})`); add(`IFCRELFILLSELEMENT(${G()},$,$,$,${hole},${good})`);
    // Proxies: by a word, by a standard set, one that says two things, one that says nothing, and one with a type.
    const kinds = { 'Ytterdörr 900': 1, 'Ytterdörr 1000': 1, 'Hiss:Standard': 1, 'Dörr:Fönster': 1, 'Dörrhandtag': 1, 'Kontaktlandskap': 1, 'Innentür 1,01': 1, 'Vorhangwand': 1, 'Ventilator': 1 }; const proxies = Object.keys(kinds).map((n) => thing('BUILDINGELEMENTPROXY', n, solid()));
    const beam = thing('BUILDINGELEMENTPROXY', 'XX', solid(), ',$', 'beam'); has([beam], [set('Pset_BeamCommon', [value('Reference', "IFCIDENTIFIER('B1')")])]);
    const sort = add(`IFCBUILDINGELEMENTPROXYTYPE(${G()},$,'Pelare 300',$,$,$,$,$,$,.NOTDEFINED.)`); const posts = ['P1', 'P2'].map((n) => thing('BUILDINGELEMENTPROXY', n, solid())); typed(sort, posts);
    const pipe = thing('FLOWSEGMENT', 'R1', solid(), ''); typed(add(`IFCPIPESEGMENTTYPE(${G()},$,'DN50',$,$,$,$,$,$,.RIGIDSEGMENT.)`), [pipe]);
    // Types: two alike, one of the same name with another content, and two alike door types.
    const wallType = (name, sets, tag) => add(`IFCWALLTYPE(${G()},$,'${name}',$,$,${sets ? `(${sets})` : '$'},$,'${tag}',$,.STANDARD.)`);
    const t1 = wallType('YV', set('Pset_WallCommon', [value('IsExternal', 'IFCBOOLEAN(.T.)')]), '11'); const t2 = wallType('YV', set('Pset_WallCommon', [value('IsExternal', 'IFCBOOLEAN(.T.)')]), '12'); const t3 = wallType('YV', null, '13');
    id.t1 = Number(t1.slice(1)); id.t2 = Number(t2.slice(1));
    const w = ['W1', 'W2', 'W3', 'W4'].map((n) => thing('WALL', n, solid())); typed(t1, [w[0], w[1]]); typed(t2, [w[2]]); typed(t3, [w[3]]);
    // Properties of the program's own: one said once, one that has its place already, and one said in two ways.
    has([w[0], w[1]], [set('Egna', [value('Brandklass', "IFCLABEL('EI 60')"), value('Bärande', "IFCLABEL('Ja')")])]);
    has([w[2]], [set('Egna', [value('Brandklass', "IFCLABEL('EI 30')")]), set('Pset_WallCommon', [value('FireRating', "IFCLABEL('EI 30')")])]);
    has([w[3]], [set('Egna', [value('Brandklass', "IFCLABEL('EI 30')"), value('FireRating', "IFCLABEL('EI 60')")])]);
    thing('SLAB', 'Facett', brep(false, true)); thing('SLAB', 'Utan ytterkant', brep(true, false)); thing('SLAB', 'Med ytterkant', brep(true, true)); thing('FURNITURE', 'Möbel', brep(false, true));
    const stair = thing('STAIR', 'Trappa', solid()); join(stair, [thing('STAIRFLIGHT', 'Lopp', solid(), ',$,$,$,$,$')]); const bare = thing('STAIR', 'Hel trappa', null); join(bare, [thing('STAIRFLIGHT', 'Lopp 2', solid(), ',$,$,$,$,$')]);
    thing('COLUMN', 'Betongpelare:300 x 300:312010', solid(), ',$', 'named'); thing('COLUMN', 'Betongpelare:300 x 300:312011', solid(), ',$', 'tagged', "'312011'"); thing('COLUMN', 'A:B', solid());
    const inRoom = thing('COLUMN', 'I rum', solid()); const chair = thing('FURNITURE', 'Stol', solid());
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${[inRoom, chair].join(',')}),${room})`); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${[wall, loose, good, pipe, stair, bare].concat(proxies, posts, w).join(',')}),${storey})`);
    if (o.walls) {
      thing('WALL', 'Av ytor', brep(false, true));
      const box = () => add(`IFCEXTRUDEDAREASOLID(${add('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,2.,1.)')},${axes(0, 0, 0)},${add('IFCDIRECTION((0.,0.,1.))')},3.)`);
      thing('WALL', 'Två kroppar', add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${box()},${box()}))`)}))`));
      const line = add(`IFCPOLYLINE((${add('IFCCARTESIANPOINT((0.,0.))')},${add('IFCCARTESIANPOINT((4.,0.))')}))`); const flat = add(`IFCAXIS2PLACEMENT2D(${add('IFCCARTESIANPOINT((2.,0.))')},$)`);
      const body = add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${flat},4.,0.2)`)},${axes(0, 0, 0)},${add('IFCDIRECTION((0.,0.,1.))')},3.)`);
      const straight = thing('WALL', 'Med axel', add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Axis','Curve2D',(${line}))`)},${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${body}))`)}))`)); w.push(straight);
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${straight}),${storey})`);
    }
    const body = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", `FILE_NAME('x.ifc','2026-12-23T00:00:00',(''),(''),'','${o.app || 'Autodesk Revit 25.2.0.38 (SWE)'}','');`, `FILE_SCHEMA(('${o.schema || 'IFC4'}'));`, 'ENDSEC;', 'DATA;'].concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
    return { text: body, id };
  }
  const scan = async (o) => { const f = file(o); const step = await D.ensure(['model'], () => D.require('data/ifc-step')); return { id: f.id, r: await step.imported(new TextEncoder().encode(f.text)) }; };

  test('import checks P-300: each fault is found once, and what looks like it is left alone', async (assert) => {
    const { id, r } = await scan({}); const c = r.checks; const ids = (k) => c[k].ids.slice().sort((a, b) => a - b); const want = (...names) => names.map((n) => id[n]).sort((a, b) => a - b);
    assert.deepEqual(ids('I01'), want('D1'), 'the door in no opening');
    assert.deepEqual(ids('I02'), want('Ytterdörr 900', 'Ytterdörr 1000', 'Hiss:Standard', 'Dörr:Fönster', 'Dörrhandtag', 'Kontaktlandskap', 'Innentür 1,01', 'Vorhangwand', 'Ventilator', 'beam', 'P1', 'P2', 'R1'), 'the general ones');
    assert.deepEqual(ids('I03'), [id.t2], 'one of the two alike types, not the third of the same name');
    assert.deepEqual(ids('I04'), want('W1', 'W1', 'W2', 'W2', 'W4'), 'fire rating and load bearing of two walls, and the wall that says two things');
    assert.deepEqual(ids('I05'), want('Facett', 'Utan ytterkant', 'Med ytterkant'), 'slabs as facets, not the furniture');
    assert.deepEqual(ids('I06'), want('Trappa')); assert.deepEqual(ids('I07'), want('Utan ytterkant'));
    assert.equal(c.I08.count, 0); assert.deepEqual(ids('I09'), want('named', 'tagged')); assert.deepEqual(ids('I10'), want('I rum'), 'a column, not the chair');
    return 'ok';
  });

  test('import checks P-300: a proposal says one thing with its steps, and nothing is proposed where the file says two', async (assert) => {
    const { id, r } = await scan({}); const p = (k) => r.checks[k].proposals; const args = (k) => p(k).flatMap((x) => x.steps.map((s) => [s.tool, s.args]));
    assert.deepEqual(args('I01'), [['attach_fill', { ids: [id.D1], host: null }]]);
    const classes = Object.fromEntries(p('I02').flatMap((x) => x.steps[0].args.ids.map((i) => [i, `${x.to} ${x.why}${x.steps[0].args.detach ? ' detach' : ''}`])));
    assert.deepEqual(classes, { [id['Ytterdörr 900']]: 'IfcDoor word', [id['Ytterdörr 1000']]: 'IfcDoor word', [id['Hiss:Standard']]: 'IfcTransportElement ELEVATOR word', [id['Innentür 1,01']]: 'IfcDoor word', [id.Vorhangwand]: 'IfcCurtainWall word', [id.beam]: 'IfcBeam pset', [id.P1]: 'IfcColumn word', [id.P2]: 'IfcColumn word', [id.R1]: 'IfcPipeSegment type' }, 'no answer for a door handle, a landscape and a name that says two things');
    assert.equal(p('I02').find((x) => x.to === 'IfcColumn').n, 2, 'those of one type together');
    assert.deepEqual(args('I03'), [['change_type', { ids: [id.W3], type: id.t1 }]], 'to the type that most have');
    assert.deepEqual(args('I04').map(([tool, a]) => [tool, a.ids, a.pset, a.properties[0]]).sort((a, b) => (a[3].name < b[3].name ? -1 : 1)), [['set_properties', [id.W1, id.W2], 'Pset_WallCommon', { name: 'FireRating', value: 'EI 60' }], ['set_properties', [id.W1, id.W2], 'Pset_WallCommon', { name: 'LoadBearing', value: true }]]);
    assert.deepEqual(args('I05').map((x) => x[1].openings), [true]); assert.deepEqual(args('I06')[0][1], { ids: [id.Trappa], identifier: null, empty: null, confirm: true });
    assert.deepEqual(args('I09')[0][1].items, [{ id: id.named, name: '300 x 300', tag: '312010' }, { id: id.tagged, name: '300 x 300' }], 'the id is kept as the Tag');
    assert.deepEqual(args('I10')[0][1], { ids: [id['I rum']], storey: null, material: null, container: id.storey });
    assert.equal(p('I07').length + p('I08').length, 0);
    // Each step is one the change set takes.
    const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create('x');
    for (const c of Object.values(r.checks)) for (const x of c.proposals) for (const s of x.steps) { const out = writeTools.call(cs, s.tool, s.args); assert.ok(out && out.ok, s.tool + ': ' + JSON.stringify(out)); }
    return 'ok';
  });

  test('import checks P-300: the place given twice, a program\'s default place, and the classes that IFC2X3 has', async (assert) => {
    const twice = await scan({ map: true }); assert.deepEqual([twice.r.checks.I08.count, twice.r.checks.I08.examples[0].detail], [1, 'twice']);
    const boston = await scan({ boston: true }); assert.deepEqual([boston.r.checks.I08.count, boston.r.checks.I08.examples[0].detail], [1, 'default']);
    const old = await scan({ schema: 'IFC2X3' }); const to = new Set(old.r.checks.I02.proposals.map((x) => x.to));
    assert.ok(to.has('IfcDoor') && !to.has('IfcPipeSegment'), 'IFC2X3 has no pipe segments of its own: ' + Array.from(to).join(', '));
    const { writerOf, checksFor, CHECKS } = await D.ensure(['draw'], () => D.require('analysis/import-checks'));
    assert.deepEqual(['Autodesk Revit 25', 'SketchUp 2024', 'Autodesk Civil 3D 2025', 'Något annat'].map(writerOf), ['Revit', 'SketchUp', 'Civil 3D', '']);
    assert.ok(checksFor('Tekla Structures 2024')[0].id === 'I08' && checksFor('x') === CHECKS && checksFor('Archicad 27').length === CHECKS.length, 'first what matters most for the program');
    return 'ok';
  });

  test('import checks P-300: the card hands the ticked rows to the change set, and only the findings of a model that someone else answers for', async (assert) => {
    const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 30000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } return v; };
    const f = file({}); const datasets = D.require('data/datasets'); const ds = await D.require('io/import').run(new File([f.text], 'import.ifc'), { format: 'model' }, null, 'Importerad');
    const card = await D.ensure(['kontrollera'], () => D.require('ui/kinds/import-card')); const handed = []; const host = document.createElement('div'); document.body.append(host);
    const ctx = { ui: D.require('ui/basic'), store: { set: (x) => handed.push(x) }, shell: { log() {}, activate: (m) => handed.push(m) } };
    try {
      const c = card.create(ctx, await datasets.get(ds.id)); host.append(c.el); await c.run();
      assert.ok(host.querySelector('[data-import-summary]').textContent.includes('Revit'), host.textContent.slice(0, 200));
      const advice = host.querySelector('[data-import-fix="I01"]').textContent; assert.ok(advice.includes('Revit') && !advice.includes('Archicad'), 'the advice for the program: ' + advice);
      const take = /** @type {any} */ (host.querySelector('[data-import-take]')); assert.ok(take.disabled, 'nothing is chosen from the start');
      for (const k of ['I01', 'I05']) { const box = /** @type {any} */ (host.querySelector(`[data-import-row="${k}"]`)); box.checked = true; box.dispatchEvent(new Event('change')); }
      await waitFor(() => !take.disabled, 'the button'); take.click();
      assert.deepEqual(handed[0].openModelAi.steps.map((s) => s.tool), ['rebuild_as_extrusion', 'attach_fill'], 'walls and slabs whole before the doors'); assert.ok(handed[0].openModelAi.datasetId === ds.id && handed[1] === 'rita');
      for (const x of c.state.result.checks) for (const y of x.proposals) assert.ok(!/importcheck\./.test(D.require('analysis/import-checks').rowText(y)), 'in words: ' + y.key);
      // The walls (P-917): of the four and V1 none has a centre line, so their body alone can change; none is drawn as faces.
      const part = host.querySelector('[data-import-walls-kind="part"]'); assert.ok(part && part.getAttribute('data-import-walls-n') === '5' && !host.querySelector('[data-import-walls-rebuild]'), host.querySelector('[data-import-walls]').textContent);
      await datasets.updateMeta(ds.id, { source: { owner: 'other' } });
      const theirs = card.create(ctx, await datasets.get(ds.id)); host.replaceChildren(theirs.el); await theirs.run();
      assert.ok(host.querySelector('[data-import-other]').textContent === t('importcheck.other') && host.querySelector('[data-import-check="I01"]') && !host.querySelector('[data-import-row]') && !host.querySelector('[data-import-take]'));
    } finally { host.remove(); await datasets.remove(ds.id); }
  }, 120000);

  test('import checks P-917: how many walls can be changed, why the others are locked, and the steps that rebuild those of faces', async (assert) => {
    const datasets = D.require('data/datasets'); const f = file({ walls: true }); const ds = await D.require('io/import').run(new File([f.text], 'vaggar.ifc'), { format: 'model' }, null, 'Väggar');
    try {
      const w = await D.ensure(['kontrollera'], () => D.require('analysis/wall-forms').run(ds.id));
      assert.deepEqual([w.total, w.whole, w.part.length, w.locked.map((x) => [x.why, x.ids])], [8, [f.id['Med axel']], 5, [['faces', [f.id['Av ytor']]], ['several', [f.id['Två kroppar']]]]], JSON.stringify(w));
      assert.deepEqual([w.rebuild, w.steps.map((s) => [s.tool, s.args.ids, s.args.openings])], [[f.id['Av ytor']], [['rebuild_as_extrusion', [f.id['Av ytor']], true]]]);
      const card = await D.ensure(['kontrollera'], () => D.require('ui/kinds/import-card')); const handed = [];
      const c = card.create({ ui: D.require('ui/basic'), store: { set: (x) => handed.push(x) }, shell: { log() {}, activate: (m) => handed.push(m) } }, await datasets.get(ds.id)); await c.run();
      const at = (sel) => /** @type {any} */ (c.el.querySelector(sel)); assert.ok(at('[data-import-walls]').textContent.includes(t('importcheck.walls', { n: '6', total: '8' })), at('[data-import-walls]').textContent);
      assert.ok(at('[data-import-walls-kind="several"]').textContent.includes(t('model.shape.why.several')), 'the reason in words');
      at('[data-import-walls-rebuild]').click(); assert.deepEqual([handed[0].openModelAi.steps, handed[1]], [w.steps, 'rita'], 'handed to the change set, not made');
    } finally { await datasets.remove(ds.id); }
  }, 60000);
})();
