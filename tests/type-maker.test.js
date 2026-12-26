// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Ny typ and Redigera typ (ui/bearbeta/type-maker) through their own form, without a 3D view: the roles another program
 * wrote kept when a type's layers are changed (P-519).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');

  const GUIDS = { wall: '2O2Fr$t4X7Zf8NOew3FLRA', roof: '2O2Fr$t4X7Zf8NOew3FLRB', thin: '2O2Fr$t4X7Zf8NOew3FLRC' };
  /** Types from another program, in millimetres: its own roles on a wall's and a roof's layers, and a wall with a membrane of no thickness. */
  const FOREIGN = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('typer.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', "#3=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLRD',$,'Typer',$,$,$,$,$,#2);",
    `#10=IFCWALLTYPE('${GUIDS.wall}',$,'V1',$,$,$,$,$,$,.SOLIDWALL.);`, "#11=IFCMATERIAL('Skiva',$,$);", "#12=IFCMATERIAL('Regel',$,'wood');",
    "#13=IFCMATERIALLAYER(#11,13.,$,$,$,'Membrane',$);", "#14=IFCMATERIALLAYER(#12,145.,$,$,$,'Structure [1]',$);", "#15=IFCMATERIALLAYERSET((#13,#14),'V1',$);", "#16=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLRE',$,$,$,(#10),#15);",
    `#20=IFCSLABTYPE('${GUIDS.roof}',$,'T1',$,$,$,$,$,$,.ROOF.);`, "#23=IFCMATERIALLAYER(#12,200.,$,$,$,'Structure [1]',$);", "#24=IFCMATERIALLAYER(#11,50.,$,$,$,'Outer finish',$);", "#25=IFCMATERIALLAYERSET((#23,#24),'T1',$);", "#26=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLRF',$,$,$,(#20),#25);",
    `#30=IFCWALLTYPE('${GUIDS.thin}',$,'V2',$,$,$,$,$,$,.SOLIDWALL.);`, "#33=IFCMATERIALLAYER(#11,0.,$,$,$,'Membrane',$);", "#34=IFCMATERIALLAYER(#12,145.,$,$,$,$,$);", "#35=IFCMATERIALLAYERSET((#33,#34),'V2',$);", "#36=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLRG',$,$,$,(#30),#35);",
    "#41=IFCPROJECTLIBRARY('2O2Fr$t4X7Zf8NOew3FLRH',$,'Typer',$,$,$,$,$,#2);", "#42=IFCRELDECLARES('2O2Fr$t4X7Zf8NOew3FLRI',$,$,$,#41,(#10,#20,#30));", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  /** The form in the page over a change set of its own: q finds in it, set gives a field a value, made holds [name, args, more]. */
  function formOf(kind, datasetId = null, refuse = (/** @type {string} */ _name) => false) {
    const cs = D.require('ai/write-tools').create('types');
    const made = []; const chosen = [];
    const form = D.require('ui/bearbeta/type-maker').create({ kind: () => kind, datasetId: () => datasetId, ops: () => cs.ops, onMade: (k, ref) => chosen.push([k, ref]),
      add: (name, args, more) => { if (refuse(name)) return { error: 'Nej' }; const out = D.require('ai/write-tools').call(cs, name, args); if (!out.error) made.push([name, args, more]); return out; } });
    document.body.appendChild(form.el);
    const q = (sel) => /** @type {any} */ (form.el.querySelector(sel));
    const set = (sel, v) => { const el = q(sel); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const wait = async (sel) => { const t0 = performance.now(); while (!q(sel)) { if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + sel); await new Promise((r) => setTimeout(r, 30)); } return q(sel); };
    return { form, cs, made, chosen, q, set, wait, error: () => (q('[data-type-maker-error]') ? q('[data-type-maker-error]').textContent : '') };
  }
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));

  test('type maker: Redigera typ keeps the roles another program wrote, each on its layer in its new place (P-519)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const lib = await importer.run(new File([FOREIGN], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Typer med egna roller');
    const f = formOf('wall', lib.id);
    try {
      f.q('[data-type-maker-edit]').click();
      await f.wait('[data-type-maker-type]');
      f.set('[data-type-maker-type]', GUIDS.wall);
      const role = f.q('[data-type-maker-layer-role="1"]');
      assert.equal(role.value, 'own', 'a role of its own');
      assert.equal(role.options.find((o) => o.value === 'own').label, t('model.typemaker.role.own', { role: 'Structure [1]' }), 'shown with the file\'s text');
      f.set('[data-type-maker-layer-thickness="1"]', 0.17);
      f.q('[data-type-maker-save]').click();
      assert.equal(f.error(), '');
      assert.deepEqual(f.made.map((x) => [x[0], !!(x[2] && x[2].follows)]), [['edit_type', false], ['set_entity_attributes', true], ['set_entity_attributes', true]], 'the roles follow the step they belong to');
      assert.deepEqual(f.made.slice(1).map((x) => x[1]), [{ id: 13, attributes: { Category: 'Membrane' } }, { id: 14, attributes: { Category: 'Structure [1]' } }]);
      assert.deepEqual(f.made[0][1].layers.map((l) => l.role), [null, null], 'edit_type takes only the four of its own');
      // The first layer removed: the second takes its place in the set, and its role goes with it; the change set's steps are read.
      f.q('[data-type-maker-new]').click(); f.q('[data-type-maker-edit]').click();
      await f.wait('[data-type-maker-type]');
      f.set('[data-type-maker-type]', GUIDS.wall);
      assert.equal(f.q('[data-type-maker-layer-role="0"]').value, 'own', 'kept through the change set');
      f.q('[data-type-maker-layer-remove="0"]').click();
      f.q('[data-type-maker-save]').click();
      assert.deepEqual(f.made.slice(3).map((x) => x[1]).pop(), { id: 13, attributes: { Category: 'Structure [1]' } });
      // A roof's set lies from the bottom up: a layer added at the bottom moves the others past the set's own entities.
      f.set('[data-type-maker-type]', GUIDS.roof);
      f.set('[data-type-maker-layer-thickness="0"]', 0.06);
      f.q('[data-type-maker-save]').click();
      assert.deepEqual(f.made[f.made.length - 1][1], { id: 23, attributes: { Category: 'Structure [1]' } }, 'the bottom layer is the set\'s first');
      // A layer without a thickness would be lost, so its layers are not written; its name still is.
      f.set('[data-type-maker-type]', GUIDS.thin);
      const before = f.made.length;
      f.set('[data-type-maker-layer-thickness="0"]', 0.17);
      f.q('[data-type-maker-save]').click();
      assert.equal(f.error(), t('model.typemaker.edit.thin')); assert.equal(f.made.length, before);
      f.set('[data-type-maker-layer-thickness="0"]', 0.145);
      f.set('[data-type-maker-name]', 'V3');
      f.q('[data-type-maker-save]').click();
      assert.deepEqual(f.made[before][1], { id: GUIDS.thin, name: 'V3', predefined_type: null, layers: null });
    } finally { f.form.el.remove(); await datasets.remove(lib.id, { quiet: true }).catch(() => {}); }
  }, 30000);

  test('type maker: a save whose later step is refused adds the first ones only once when it is pressed again', async (assert) => {
    await ai();
    const lib = await importer.run(new File([FOREIGN], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Typer sparade i två steg');
    let no = true; const f = formOf('wall', lib.id, (name) => no && name === 'set_entity_attributes');
    try {
      f.q('[data-type-maker-edit]').click(); await f.wait('[data-type-maker-type]');
      f.set('[data-type-maker-type]', GUIDS.wall); f.set('[data-type-maker-layer-thickness="1"]', 0.17);
      f.q('[data-type-maker-save]').click(); assert.equal(f.error(), 'Nej'); f.q('[data-type-maker-save]').click(); assert.equal(f.error(), 'Nej');
      assert.deepEqual(f.made.map((x) => x[0]), ['edit_type'], 'not twice');
      no = false; f.q('[data-type-maker-save]').click(); assert.equal(f.error(), '');
      assert.deepEqual(f.made.map((x) => x[0]), ['edit_type', 'set_entity_attributes', 'set_entity_attributes'], 'only what was left');
      // Undone after the refusal: all of it is added again.
      no = true; f.set('[data-type-maker-layer-thickness="1"]', 0.2); f.q('[data-type-maker-save]').click(); assert.equal(f.made.length, 4);
      f.cs.ops.pop(); no = false; f.q('[data-type-maker-save]').click(); assert.deepEqual(f.made.slice(4).map((x) => x[0]), ['edit_type', 'set_entity_attributes', 'set_entity_attributes'], 'after an undo');
    } finally { f.form.el.remove(); await datasets.remove(lib.id, { quiet: true }).catch(() => {}); }
  }, 30000);

  test('type maker: Ny typ makes door, window and curtain wall types with their own fields, chosen for their tools (P-475)', async (assert) => {
    await ai();
    const f = formOf('door');
    try {
      assert.equal(f.q('[data-type-maker-kind]').value, 'door', 'it starts with the kind of the tool in use');
      for (const kind of ['window', 'curtain_wall', 'door']) {
        f.set('[data-type-maker-kind]', kind);
        const own = Array.from(f.form.el.querySelectorAll('[data-type-maker-fill]'));
        assert.ok(own.length >= 4 && own.every((x) => x.getAttribute('title')), kind + ' has its fields, each with a tip');
      }
      f.set('[data-type-maker-name]', 'D1'); f.set('[data-type-maker-fill="operation"]', 'DOUBLE_DOOR_SINGLE_SWING'); f.set('[data-type-maker-fill="width"]', '1.5');
      f.set('[data-type-maker-material]', 'Ek'); f.set('[data-type-maker-category]', 'wood');
      f.q('[data-type-maker-make]').click();
      assert.equal(f.error(), '');
      const door = f.cs.ops[0];
      assert.deepEqual([door.kind, door.name, door.operation, door.width, door.height, door.lining_depth, door.material, door.material_category], ['door', 'D1', 'DOUBLE_DOOR_SINGLE_SWING', 1.5, 2.1, 0.05, 'Ek', 'wood']);
      f.set('[data-type-maker-kind]', 'window');
      f.set('[data-type-maker-name]', 'F1'); f.set('[data-type-maker-fill="partitioning"]', 'DOUBLE_PANEL_VERTICAL'); f.set('[data-type-maker-predefined]', 'SKYLIGHT');
      f.q('[data-type-maker-make]').click();
      assert.deepEqual([f.cs.ops[1].partitioning, f.cs.ops[1].width, f.cs.ops[1].predefined_type], ['DOUBLE_PANEL_VERTICAL', 1.2, 'SKYLIGHT']);
      f.set('[data-type-maker-kind]', 'curtain_wall');
      assert.ok(!f.q('[data-type-maker-predefined]'), 'a curtain wall type has no PredefinedType to choose');
      f.set('[data-type-maker-name]', 'GF1'); f.set('[data-type-maker-fill="member_depth"]', '0.2'); f.set('[data-type-maker-fill="transom_depth"]', '0,1');
      f.q('[data-type-maker-make]').click();
      assert.equal(f.error(), '');
      const wall = f.cs.ops[2];
      assert.deepEqual([wall.member_width, wall.member_depth, wall.transom_width, wall.transom_depth, wall.panel_thickness], [0.05, 0.2, 0.05, 0.1, 0.03]);
      assert.deepEqual(f.chosen, [['door', door.ref], ['window', f.cs.ops[1].ref], ['curtain_wall', wall.ref]]);
    } finally { f.form.el.remove(); }
  }, 30000);

  const PROFILED_GUIDS = { footing: '2O2Fr$t4X7Zf8NOew3FLSA', beam: '2O2Fr$t4X7Zf8NOew3FLSB' };
  /** In millimetres: a strip footing type whose footing lies along x and sweeps the type's profile, and a beam type whose beam has a copy. */
  const PROFILED = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('profiler.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    '#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', '#3=IFCCARTESIANPOINT((0.,0.,0.));', '#4=IFCAXIS2PLACEMENT3D(#3,$,$);', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);",
    "#6=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLSD',$,'Profiler',$,$,$,$,(#5),#2);", '#7=IFCDIRECTION((0.,0.,1.));', '#8=IFCDIRECTION((1.,0.,0.));', '#9=IFCDIRECTION((0.,1.,0.));',
    `#10=IFCFOOTINGTYPE('${PROFILED_GUIDS.footing}',$,'G1',$,$,$,$,$,$,.STRIP_FOOTING.);`, "#11=IFCMATERIAL('Betong',$,'concrete');", "#12=IFCRECTANGLEPROFILEDEF(.AREA.,'G1',$,600.,400.);", "#13=IFCMATERIALPROFILE('G1',$,#11,#12,$,$);", "#14=IFCMATERIALPROFILESET('G1',$,(#13),$);", "#15=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLSE',$,$,$,(#10),#14);",
    '#16=IFCLOCALPLACEMENT($,#4);', '#17=IFCAXIS2PLACEMENT3D(#3,#8,#9);', '#18=IFCEXTRUDEDAREASOLID(#12,#17,#7,5000.);', "#19=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#18));", '#20=IFCPRODUCTDEFINITIONSHAPE($,$,(#19));',
    "#21=IFCFOOTING('2O2Fr$t4X7Zf8NOew3FLSF',$,'Sula',$,$,#16,#20,$,$);", "#22=IFCRELDEFINESBYTYPE('2O2Fr$t4X7Zf8NOew3FLSG',$,$,$,(#21),#10);",
    `#30=IFCBEAMTYPE('${PROFILED_GUIDS.beam}',$,'B1',$,$,$,$,$,$,.BEAM.);`, "#31=IFCMATERIAL('Stål',$,'steel');", "#32=IFCISHAPEPROFILEDEF(.AREA.,'IPE200',$,100.,200.,5.6,8.5,12.,$,$);", "#33=IFCMATERIALPROFILE('B1',$,#31,#32,$,$);", "#34=IFCMATERIALPROFILESET('B1',$,(#33),$);", "#35=IFCRELASSOCIATESMATERIAL('2O2Fr$t4X7Zf8NOew3FLSH',$,$,$,(#30),#34);",
    "#36=IFCISHAPEPROFILEDEF(.AREA.,'IPE200',$,100.,200.,5.6,8.5,12.,$,$);", '#38=IFCEXTRUDEDAREASOLID(#36,#17,#7,4000.);', "#39=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#38));", '#40=IFCPRODUCTDEFINITIONSHAPE($,$,(#39));',
    "#41=IFCBEAM('2O2Fr$t4X7Zf8NOew3FLSI',$,'Balk',$,$,#16,#40,$,$);", "#42=IFCRELDEFINESBYTYPE('2O2Fr$t4X7Zf8NOew3FLSJ',$,$,$,(#41),#30);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  test('type maker: Redigera typ changes a footing type\'s profile with its footings, their top kept, and refuses what the elements would not follow (P-476)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const read = await D.require('data/ifc-step').types(new TextEncoder().encode(PROFILED));
    const of = (n) => read.types.find((x) => x.name === n).profiled;
    assert.deepEqual([of('G1').sizes, of('G1').elements, of('G1').apart, of('G1').shared, of('G1').materialId], [{ x: 0.6, y: 0.4 }, [{ id: 21, name: 'Sula', up: 'y' }], 0, false, 11], 'the footing sweeps the type\'s profile, its depth upright');
    assert.deepEqual([of('B1').sizes, of('B1').elements, of('B1').apart, of('B1').name], [{ x: 0.1, y: 0.2, wall: 0.0056, flange: 0.0085 }, [], 1, 'IPE200'], 'the beam has a profile of its own');
    const lib = await importer.run(new File([PROFILED], 'profiler.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Typer med profil');
    const f = formOf('beam', lib.id);
    const open = async (id) => { f.q('[data-type-maker-edit]').click(); await f.wait('[data-type-maker-type]'); f.set('[data-type-maker-type]', id); };
    try {
      await open(PROFILED_GUIDS.footing);
      assert.ok(!f.q('[data-type-maker-layer-add]') && f.q('[data-type-maker-size="x"]'), 'its profile in place of layers');
      assert.equal(f.q('[data-type-maker-profile-material]').value, 'Betong');
      const offered = Array.from(f.q('[data-type-maker-predefined]').querySelectorAll('option')).map((x) => x.textContent); assert.ok(offered.length > 2 && !offered.some((x) => x.includes('ai.change') || x.includes('undefined')), 'the kinds by their words: ' + offered.join());
      f.set('[data-type-maker-size="y"]', '0.5'); f.set('[data-type-maker-name]', 'G2');
      f.q('[data-type-maker-save]').click();
      assert.equal(f.error(), '');
      const rect = (x, y, section) => ({ profile: 'rectangle', x, y, radius: null, wall: null, flange: null, fillet: null, section });
      assert.deepEqual(f.cs.ops, [{ tool: 'edit_type', id: PROFILED_GUIDS.footing, name: 'G2', profile: rect(0.6, 0.5, 'G2') }], 'one step, the designation after the name');
      // Wider only, of a material the model does not have.
      f.set('[data-type-maker-size="x"]', '0.8'); f.set('[data-type-maker-profile-material]', 'Granit'); f.set('[data-type-maker-profile-category]', 'stone');
      f.q('[data-type-maker-save]').click();
      assert.deepEqual(f.cs.ops[1], { tool: 'edit_type', id: PROFILED_GUIDS.footing, profile: rect(0.8, 0.5, 'G2'), material: 'Granit', material_category: 'stone' });
      f.q('[data-type-maker-new]').click();
      await open(PROFILED_GUIDS.footing);
      assert.deepEqual([f.q('[data-type-maker-name]').value, f.q('[data-type-maker-size="x"]').value, f.q('[data-type-maker-size="y"]').value], ['G2', ...[0.8, 0.5].map((v) => D.require('ui/i18n').formatNumber(v))], 'opened again with the change set\'s steps');
      // The beam's body is its own and is kept, which the tip says; the profile keeps the fillet the form does not show.
      f.set('[data-type-maker-type]', PROFILED_GUIDS.beam);
      const size = f.q('[data-type-maker-size="y"]');
      assert.ok(!size.hasAttribute('disabled') && size.getAttribute('title').includes(t('model.typemaker.profile.apart', { n: 1 })));
      f.set('[data-type-maker-size="y"]', '0.22'); f.set('[data-type-maker-predefined]', 'JOIST');
      f.q('[data-type-maker-save]').click();
      assert.deepEqual(f.cs.ops[2], { tool: 'edit_type', id: PROFILED_GUIDS.beam, predefined_type: 'JOIST', profile: { profile: 'i', x: 0.1, y: 0.22, radius: null, wall: 0.0056, flange: 0.0085, fillet: 0.012, section: 'IPE200' } });
    } finally { f.form.el.remove(); await datasets.remove(lib.id, { quiet: true }).catch(() => {}); }
  }, 30000);

  test('type maker: with a thickness that is no number no type is made of the one before it', async (assert) => {
    await ai(); const f = formOf('wall');
    try {
      // Without a name it is said at the name, where it is missing (G304).
      f.set('[data-type-maker-name]', ''); f.q('[data-type-maker-make]').click(); assert.ok(f.cs.ops.length === 0 && f.q('[data-type-maker-name]').hasAttribute('error'), 'at the name');
      f.set('[data-type-maker-name]', 'YV-2'); f.set('[data-type-maker-layer-material="0"]', 'Betong'); f.set('[data-type-maker-layer-thickness="0"]', 'tjock');
      f.q('[data-type-maker-make]').click(); assert.equal(f.cs.ops.length, 0, 'nothing made'); assert.ok(f.q('[data-type-maker-layer-thickness="0"]').hasAttribute('error'), 'the field still says so');
      f.set('[data-type-maker-layer-thickness="0"]', '0,15'); f.q('[data-type-maker-make]').click(); assert.equal(f.cs.ops[0].layers[0].thickness, 0.15);
    } finally { f.form.el.remove(); }
  }, 30000);

  test('type maker: Ny typ offers only the PredefinedTypes that the file\'s schema has (P-2674)', async (assert) => {
    await ai(); const maker = D.require('ui/bearbeta/type-maker'); const lacking = (/** @type {string} */ kind) => maker.PREDEFINED[kind].filter((/** @type {string} */ v) => !maker.offeredFor(kind, 'IFC2X3').includes(v));
    // Read from the enumerations of IFC2X3 TC1 by hand.
    assert.deepEqual([lacking('covering'), lacking('column'), lacking('beam'), lacking('pipe_segment'), lacking('slab'), lacking('member')], [['MOLDING', 'SKIRTINGBOARD'], ['PILASTER'], ['HOLLOWCORE', 'SPANDREL'], ['CULVERT'], [], []]);
    for (const schema of ['IFC4', 'IFC4X3_ADD2']) for (const kind of Object.keys(maker.PREDEFINED).filter((k) => k !== 'wall')) assert.deepEqual(maker.offeredFor(kind, schema), maker.PREDEFINED[kind], kind);
    // A type that IFC2X3 has no class for (IfcFootingType, IfcCableFittingType) is not offered there, and the tool that makes such a part says why.
    for (const [schema, there] of /** @type {any[]} */ ([['IFC2X3', false], ['IFC4', true]])) {
      const form = maker.create({ kind: () => 'footing', add: () => ({}), schema: () => schema }); document.body.append(form.el); const all = Array.from(form.el.querySelector('[data-type-maker-kind]').options).map((/** @type {any} */ o) => o.value);
      assert.deepEqual([all.includes('footing'), all.includes('cable_fitting'), all.includes('column'), !form.el.querySelector('[data-type-maker-lacking]')], [there, there, true, there], schema); form.el.remove();
    }
    for (const [kind, schema, n] of /** @type {any[]} */ ([['covering', 'IFC2X3', 9], ['covering', 'IFC4', 11], ['door', 'IFC2X3', 0], ['door', 'IFC4', 4]])) {
      const form = maker.create({ kind: () => kind, add: () => ({}), schema: () => schema }); document.body.append(form.el); const field = form.el.querySelector('[data-type-maker-predefined]'); const list = field && (field.matches('select') ? field : field.querySelector('select'));
      assert.equal(list ? list.options.length : 0, n, `${kind} in ${schema}`); form.el.remove();
    }
  }, 30000);

  test('type maker: a list of materials pasted in a layer\'s material becomes the layers (P-48)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const { parse } = D.require('ui/bearbeta/layer-paste');
    const short = (text) => (parse(text) || []).map((l) => [l.material, l.thickness]);
    assert.deepEqual(short('Puts\t20\nBetong\t200'), [['Puts', 0.02], ['Betong', 0.2]], 'a sheet\'s columns, in millimetres');
    assert.deepEqual(short('Puts;0,02\r\nBetong;0,2'), [['Puts', 0.02], ['Betong', 0.2]], 'metres when no number is 5 or more');
    assert.deepEqual(short('Gipsskiva 13 mm\nMineralull 9,5 cm\nVindskydd 1 mm'), [['Gipsskiva', 0.013], ['Mineralull', 0.095], ['Vindskydd', 0.001]], 'with units, after a space');
    assert.deepEqual(short('Material\tTjocklek\nTegel\t120\nLuft\t2'), [['Tegel', 0.12], ['Luft', 0.002]], 'a heading left out, one unit for all');
    assert.equal(parse('Betong C30/37'), null, 'one line is pasted as text'); assert.equal(parse('Puts\t20\n\t30'), null, 'a line without a material is no list');
    const f = formOf('wall');
    // Firefox gives an event made by a script no clipboard of its own.
    const paste = (sel, text) => { const data = new DataTransfer(); data.setData('text/plain', text); const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: data }); (f.q(sel).querySelector('input') || f.q(sel)).dispatchEvent(ev); return ev.defaultPrevented; };
    try {
      f.q('[data-type-maker-layer-add]').click();
      assert.ok(paste('[data-type-maker-layer-material="0"]', `Puts\t20\nBetong\t200\t${t('element.edit.category.concrete')}\t${t('model.typemaker.role.load_bearing')}\nGips\t13\tgypsum\tinner_finish`), 'taken');
      const materials = Array.from(f.form.el.querySelectorAll('[data-type-maker-layer-material]')).map((x) => /** @type {any} */ (x).value);
      assert.deepEqual(materials, ['Puts', 'Betong', 'Gips'], 'in place of the empty rows');
      f.set('[data-type-maker-name]', 'YV-1');
      f.q('[data-type-maker-make]').click();
      assert.deepEqual(f.cs.ops[0].layers, [{ material: 'Puts', thickness: 0.02, category: null, role: null }, { material: 'Betong', thickness: 0.2, category: 'concrete', role: 'load_bearing' }, { material: 'Gips', thickness: 0.013, category: 'gypsum', role: 'inner_finish' }]);
      assert.ok(!paste('[data-type-maker-layer-material="1"]', 'Lättbetong'), 'one line is the field\'s own paste');
    } finally { f.form.el.remove(); }
  }, 30000);
})();
