// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the model's presentation layers (core 1.61.0): read from the STEP file with the elements on each (data/ifc-details), shown and
 * hidden in the inspector's Visning och filter with the steps that change them (ui/bearbeta/model-layers), and the operations of
 * catalogue 1.52.0 on layers and face colours (ai/write-turns).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));

  /** Two assignments of one name, one layer of a single item and one of nothing: #10 lies on A by its representation, #20 on A by an item and on B. */
  const STEP = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4X3_ADD2'));
ENDSEC;
DATA;
#1=IFCWALL('1hOSvn6df7F8_7GcBWlR72',$,'Ett',$,$,$,#11,$,$);
#2=IFCWALL('1hOSvn6df7F8_7GcBWlR73',$,'Tv\\X2\\00E5\\X0\\',$,$,$,#21,$,$);
#3=IFCWALL('1hOSvn6df7F8_7GcBWlR74',$,'Tre',$,$,$,$,$,$);
#11=IFCPRODUCTDEFINITIONSHAPE($,$,(#12));
#12=IFCSHAPEREPRESENTATION(#90,'Body','SweptSolid',(#13));
#13=IFCEXTRUDEDAREASOLID(#91,$,#92,2.);
#21=IFCPRODUCTDEFINITIONSHAPE($,$,(#22));
#22=IFCSHAPEREPRESENTATION(#90,'Body','SweptSolid',(#23));
#23=IFCEXTRUDEDAREASOLID(#91,$,#92,2.);
#31=IFCPRESENTATIONLAYERASSIGNMENT('A','B\\X2\\00E4\\X0\\rande',(#12),'A1');
#32=IFCPRESENTATIONLAYERASSIGNMENT('A',$,(#23),$);
#33=IFCPRESENTATIONLAYERWITHSTYLE('B',$,(#22),$,.F.,.F.,.F.,());
ENDSEC;
END-ISO-10303-21;
`;

  test('presentation layers: read from the file with the elements on each, assignments of one name together', async (assert) => {
    await ai();
    const panel = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/model-layers'));
    const { layers } = await D.require('data/ifc-step').details('layers', 'prov-lager', async () => new TextEncoder().encode(STEP));
    assert.deepEqual(panel.byName(layers), [{ name: 'A', description: 'Bärande', identifier: 'A1', off: false, ids: [1, 2] }, { name: 'B', description: '', identifier: '', off: true, ids: [2] }]);
  });

  test('presentation layers: the list hides what lies on no shown layer, and makes the steps that rename, merge, remove and assign', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const writeTools = D.require('ai/write-tools');
    const panel = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/model-layers'));
    const layers = [{ name: 'A', description: 'Bärande', identifier: '', ids: [1, 2] }, { name: 'B', description: '', identifier: '', off: true, ids: [2] }];
    const hidden = (...off) => [...panel.hiddenOf(layers, new Set(off))].sort();
    assert.deepEqual([hidden(), hidden('A'), hidden('B'), hidden('A', 'B')], [[], [1], [], [1, 2]], 'an element on a shown layer stays');
    const cs = writeTools.create('layers'); let marked = /** @type {number[]} */ ([]); let applied = 0;
    const p = panel.create({ source: () => ({ key: 'one', bytes: () => Promise.resolve(null) }), datasetId: () => 'one', marked: () => marked, add: (tool, args) => writeTools.call(cs, tool, args), apply: () => { applied += 1; } });
    document.body.appendChild(p.el);
    try {
      const q = (sel) => /** @type {any} */ (p.el.querySelector(sel));
      const set = (key, v) => { const f = q(`[data-model-layer-field="${key}"]`); f.value = v; f.dispatchEvent(new Event('change')); };
      const act = async (key) => { q(`[data-model-layer-act="${key}"]`).click(); await new Promise((r) => { setTimeout(r, 0); }); };
      await p.sync();
      assert.ok(p.el.textContent.includes(t('modellayers.none')) && !q('[data-model-layer]'), 'a model without layers says so');
      p.state.layers = layers; await p.sync();
      assert.equal(p.el.querySelectorAll('[data-model-layer]').length, 2);
      const sw = q('[data-model-layer="A"]'); sw.checked = false; sw.dispatchEvent(new Event('change'));
      assert.deepEqual([[...p.hidden()], applied], [[1], 1]);
      await act('off'); assert.deepEqual([[...p.hidden()].sort(), q('[data-model-layer="B"]').checked], [[1, 2], false], 'all off');
      await act('file'); assert.deepEqual([[...p.state.off], q('[data-model-layer="A"]').checked], [['B'], true], 'as the file has them');
      await act('all'); assert.deepEqual([...p.hidden()], [], 'and all on');
      q('[data-model-layer-edit="A"]').click();
      set('name', 'Stomme'); await act('save');
      assert.deepEqual(cs.ops.pop(), { tool: 'edit_layer', layer: 'A', name: 'Stomme' });
      q('[data-model-layer-edit="A"]').click();
      set('name', 'B'); assert.ok(!q('[data-model-layer-act="save"]') && q('[data-model-layer-act="merge"]'), 'a name another layer has makes one of the two');
      await act('merge');
      assert.deepEqual(cs.ops.pop(), { tool: 'edit_layer', layer: 'A', name: 'B', merge: true });
      q('[data-model-layer-edit="B"]').click(); await act('remove');
      assert.deepEqual(cs.ops.pop(), { tool: 'remove_layer', layer: 'B' });
      await act('assign');
      assert.deepEqual([q('[data-model-layers-error]').textContent, cs.ops.length], [t('modellayers.nomarked'), 0]);
      marked = [1, 3]; set('to', 'A'); await act('assign');
      assert.deepEqual(cs.ops.pop(), { tool: 'assign_layer', ids: [1, 3], name: 'A' });
      set('to', panel.NEW); set('fresh', 'Ytskikt'); await act('assign');
      assert.deepEqual(cs.ops.pop(), { tool: 'assign_layer', ids: [1, 3], name: 'Ytskikt' });
      await act('free');
      assert.deepEqual(cs.ops.pop(), { tool: 'assign_layer', ids: [1, 3] });
    } finally { p.el.remove(); }
  });

  test('presentation layers: the operations on layers and face colours are checked and said in words', async (assert) => {
    await ai();
    const w = D.require('ai/write-tools'); const cs = w.create('ops');
    const refused = (tool, args, word) => { const out = w.call(cs, tool, args); assert.ok(out.error && word.test(out.error), tool + ': ' + JSON.stringify(out)); };
    refused('assign_layer', { ids: [1], name: null, description: 'x', identifier: null }, /give its name/);
    refused('edit_layer', { layer: 'A', name: null, description: null, identifier: null, merge: null }, /nothing to change/);
    refused('edit_layer', { layer: 'A', name: null, description: 'x', identifier: null, merge: true }, /merge/);
    refused('remove_layer', { layer: '' }, /layer is required/);
    refused('set_face_style', { id: 1, faces: [0], colour: '#ff0000', transparency: null, remove: null }, /face numbers/);
    refused('set_face_style', { id: 1, faces: null, colour: 'red', transparency: null, remove: null }, /#rrggbb/);
    refused('set_face_style', { id: 1, faces: null, colour: '#ff0000', transparency: null, remove: true }, /leave colour/);
    for (const [tool, args] of /** @type {Array<[string, any]>} */ ([['assign_layer', { ids: [1, 2], name: 'A', description: 'Bärande', identifier: '' }], ['assign_layer', { ids: [1], name: null, description: null, identifier: null }],
      ['edit_layer', { layer: 'A', name: 'B', description: null, identifier: null, merge: true }], ['edit_layer', { layer: 'A', name: null, description: 'y', identifier: null, merge: null }], ['remove_layer', { layer: 'A' }],
      ['set_face_style', { id: 1, faces: [1, 2], colour: '#c04020', transparency: 0.25, remove: null }], ['set_face_style', { id: 1, faces: null, colour: null, transparency: null, remove: true }]])) {
      const out = w.call(cs, tool, args); assert.ok(!out.error, JSON.stringify(out));
      const said = w.describe(cs.ops[cs.ops.length - 1]);
      assert.ok(said && !/undefined|\{\w+\}|ai\.change/.test(said), said);
    }
    const words = D.require('ai/core-words');
    for (const text of ["the model has a layer named 'A' already; give merge true to make one of the two, or another name", "the model has no layer named 'A'; its layers are none", 'none of the elements has a shape, and a layer holds shapes',
      'a spiral stair of 5 risers cannot turn 270 degrees: it has at least three risers, turns at most 1080 degrees, and each step at most 60', "stair.spiral.column (0.2 m, the column's radius) must be at most the inner radius (0.15 m)",
      'stair.winders must be a whole number from 2 to 15 for a turn of 90 degrees in 16 risers, or null for a landing', 'stair.first must be a whole number from 1 to 13 with 3 winding steps in 16 risers',
      "its type 'T1' is STRAIGHT_RUN_STAIR, so the stair cannot become a SPIRAL_STAIR", 'shape.outer_fillet 0.05 m does not fit; at most 0.03 m in this tube']) {
      const said = words.wordsOf(text); assert.ok(said !== text && !/\{\w+\}|core\.err/.test(said), said);
    }
    for (const text of ['its 3 winding steps are 0.2618 m on an arc in the middle of the width and run out at the inner corner', '2 of the elements have no shape of their own and are on no layer']) {
      const said = words.noteOf(text); assert.ok(said !== text && !/\{\w+\}|core\.note/.test(said), said);
    }
  });

  test('core 1.61.0 with Python: a spiral stair with its railing, winding steps, a tube with round corners and a layer, which the app reads', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const ifcStep = D.require('data/ifc-step');
    const steel = await D.ensure(['bearbeta'], () => D.require('data/steel-sections'));
    const made = [];
    try {
      await bridge.start();
      for (const t0 = performance.now(); bridge.state === 'busy';) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for Python'); await new Promise((r) => { setTimeout(r, 30); }); }
      const source = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'l.ifc' })).bytes;
      const ds = await D.require('io/import').run(new File([source.slice()], 'l.ifc'), { format: 'model' }, null, 'Spiral och lager');
      made.push(ds.id);
      const cs = w.create(ds.id);
      const add = (tool, args) => { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); return out.ref; };
      const spiral = add('create_element', { ifc_class: 'IfcStair', name: 'Spiral', storey: 'Plan 1', at: [5, 5], rotation: 90, stair: { width: 0.9, rise: 2.7, risers: 16, tread_thickness: 0.04, turn: 'left', spiral: { inner_radius: 0.15, angle: 300, column: 0.1 } } });
      add('create_element', { ifc_class: 'IfcRailing', name: 'Räcke', part_of: spiral, railing: { path: null, height: 0.9, sides: 'right' } });
      add('create_element', { ifc_class: 'IfcStair', name: 'Kilsteg', storey: 'Plan 1', at: [0, 0], rotation: 0, stair: { width: 1, rise: 2.7, risers: 16, tread_length: 0.25, thickness: 0.2, turn: 'right', winders: 3, first: 5 } });
      const post = add('create_element', { ifc_class: 'IfcColumn', name: 'Stolpe', storey: 'Plan 1', at: [9, 0], shape: Object.assign({ along: 'z', depth: 3 }, steel.profileOf('VKR 100x100x5')) });
      add('assign_layer', { ids: [post], name: 'Stomme', description: 'Bärande', identifier: null });
      const out = await ifcOps.previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
      assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes);
      const text = new TextDecoder().decode(bytes);
      assert.ok(/IFCSTAIR\([^;]*\.SPIRAL_STAIR\./.test(text) && /IFCSTAIR\([^;]*\.QUARTER_WINDING_STAIR\./.test(text) && /IFCRAILING\(/.test(text), 'each stair of its form, and the railing');
      const [inner, outer] = /** @type {RegExpExecArray} */ (/IFCRECTANGLEHOLLOWPROFILEDEF\(([^;]*)\);/.exec(text))[1].split(',').slice(-2).map(Number);
      assert.ok(inner > 0 && Math.abs(outer / inner - 1.5) < 1e-6, 'the inner and the outer radius: ' + inner + ', ' + outer);
      const { layers } = await ifcStep.details('layers', 'prov-stomme', async () => bytes);
      assert.deepEqual(layers.map((l) => [l.name, l.description, l.elements.length]), [['Stomme', 'Bärande', 1]]);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);

  test('core 1.61.0 with Python: every step of spirals and winding turns is a simple closed profile by the app\'s own rules, whatever the radius, angle, way and column', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    for (const t0 = performance.now(); bridge.state === 'busy';) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for Python'); await new Promise((r) => { setTimeout(r, 30); }); }
    // An arc is read as short lines; its ends are the points of the curve, or the ring does not close on itself (SWE001).
    const res = await bridge.run([
      'import json, ifcopenshell, ifc_model_ops as core, dataspatium as ds',
      'model = core.new_model("IFC4X3_ADD2")',
      'model = model[0] if isinstance(model, tuple) else model',
      'stairs, x = [], 0.0',
      'def stair(**st):',
      '    global x',
      '    x += 20.0',
      '    stairs.append({"tool": "create_element", "storey": "Plan 1", "ifc_class": "IfcStair", "name": "T%d" % len(stairs), "at": [x, 0.0], "rotation": 30.0, "stair": dict({"rise": 2.7}, **st)})',
      'for turn in ("left", "right"):',
      '    for boards in (None, 0.04):',
      '        for inner, angle, n in ((0.01, 45, 3), (0.05, 390, 16), (0.15, 300, 16), (0.15, 1080, 30), (1.0, 90, 16), (5.0, 45, 16)):',
      '            for column in (None, inner):',
      '                stair(width=0.9, risers=n, turn=turn, tread_thickness=boards, spiral={"inner_radius": inner, "angle": angle, "column": column})',
      '        for degrees, k, first in ((90, 2, 1), (90, 3, 5), (90, 7, 3), (180, 4, 1), (180, 9, 3)):',
      '            stair(width=1.0, risers=16, tread_length=0.25, turn=turn, angle=degrees, winders=k, first=first, tread_thickness=boards)',
      'core.ChangeSet(model).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0.0}, {"name": "Plan 2", "elevation": 2.7}], "grid": None}])',
      'core.ChangeSet(model).apply(stairs)',
      'found = [f for f in ds._ifc_rules(model)["findings"] if f["rule"] in ("SWE001", "GEM111")]',
      'print(json.dumps({"stairs": len(stairs), "profiles": len(model.by_type("IfcArbitraryClosedProfileDef")), "found": [f["message"] for f in found][:5]}))',
    ].join('\n'));
    // The first entry is the code itself: only what it printed is read, and what stopped it is said whole.
    const said = res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
    const stopped = res.entries.filter((e) => e.kind === 'error').map((e) => e.text).join('');
    assert.equal(stopped, '', 'Python ran to its end: ' + stopped.slice(-1500));
    const facts = JSON.parse((/^\{"stairs".*\}$/m.exec(said) || ['{}'])[0]);
    assert.deepEqual([facts.stairs, facts.found], [68, []], said.slice(0, 900));
    assert.ok(facts.profiles > 900, 'a profile for each step: ' + facts.profiles);
    return 'ok';
  }, 900000);
})();
