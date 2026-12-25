// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the copy whose drawings open in Bonsai (P-864; io/exporters/bonsai-drawings, ui/share/bonsai-note): what is written into it and
 * what stands as it was, what is said not to come along, the choice in Exportera, and with `?python=1` the whole way through the core.
 * That Bonsai opens the copy and makes its drawings is tried by tools/check_programs.py.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  const loaded = () => D.ensure(['kontrollera'], () => D.require('io/exporters/bonsai-drawings'));
  const count = (text, what) => text.split(what).length - 1;

  /** A file with a plan (with a wall its rule chose, a label with its leader and a height), a reflected ceiling and a drawing of another program. */
  const FILE = [
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');", "FILE_NAME('hus.ifc','2026-12-23T10:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCCARTESIANPOINT((0.,0.,0.));", "#2=IFCAXIS2PLACEMENT3D(#1,$,$);", "#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#2,$);",
    "#4=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#3,$,.MODEL_VIEW.,$);", "#5=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,#3,0.02,.PLAN_VIEW.,$);", "#6=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,#3,0.01,.REFLECTED_PLAN_VIEW.,$);",
    "#7=IFCLOCALPLACEMENT($,#2);", "#8=IFCWALL('0TvaVagg00000000000001',$,'V\\X2\\00E4\\X0\\gg; 1',$,$,#7,$,$,$);",
    // The plan: from half a metre before the camera to three metres beyond it.
    "#10=IFCCARTESIANPOINT((-5.,-4.,-3.));", "#11=IFCBOUNDINGBOX(#10,10.,8.,3.5);", "#12=IFCSHAPEREPRESENTATION(#5,'Box','BoundingBox',(#11));", "#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#12));", "#14=IFCANNOTATION('0TvaPlan00000000000001',$,'Plan 1/A',$,'DRAWING',#7,#13);",
    "#15=IFCTEXTLITERALWITHEXTENT('V1',#2,.RIGHT.,#16,'center');", "#16=IFCPLANAREXTENT(1.,1.);", "#17=IFCSHAPEREPRESENTATION(#5,'Annotation','Text',(#15));", "#18=IFCCARTESIANPOINT((1.,2.));", "#19=IFCCARTESIANPOINT((3.,2.));", "#20=IFCPOLYLINE((#18,#19));", "#21=IFCSHAPEREPRESENTATION(#5,'Annotation','Curve2D',(#20));", "#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#17,#21));", "#23=IFCANNOTATION('0TvaText00000000000001',$,'V1',$,'TEXT',#7,#22);",
    "#24=IFCGROUP('0TvaGrup00000000000001',$,'Plan 1/A',$,'DRAWING');", "#25=IFCRELASSIGNSTOGROUP('0TvaRelG00000000000001',$,$,$,(#14,#23,#8),$,#24);",
    "#26=IFCDOCUMENTINFORMATION('A-01','Plan',$,$,$,$,'DRAWING',$,$,$,$,$,$,$,$,$,$);", "#27=IFCDOCUMENTREFERENCE($,$,$,$,#26);", "#28=IFCRELASSOCIATESDOCUMENT('0TvaRelD00000000000001',$,$,$,(#14),#27);",
    "#29=IFCDOCUMENTINFORMATION('A-40','Planer',$,$,$,$,'SHEET',$,$,$,$,$,$,$,$,$,$);", "#30=IFCDOCUMENTINFORMATIONRELATIONSHIP($,$,#29,(#26),$);",
    // The ceiling.
    "#40=IFCDIRECTION((0.,0.,-1.));", "#41=IFCDIRECTION((-1.,0.,0.));", "#42=IFCAXIS2PLACEMENT3D(#1,#40,#41);", "#43=IFCLOCALPLACEMENT($,#42);", "#44=IFCSHAPEREPRESENTATION(#6,'Box','BoundingBox',(#11));", "#45=IFCPRODUCTDEFINITIONSHAPE($,$,(#44));", "#46=IFCANNOTATION('0TvaTak000000000000001',$,'Undertak',$,'DRAWING',#43,#45);",
    "#47=IFCGROUP('0TvaGrup00000000000002',$,'Undertak',$,'DRAWING');", "#48=IFCRELASSIGNSTOGROUP('0TvaRelG00000000000002',$,$,$,(#46),$,#47);", "#49=IFCDOCUMENTREFERENCE($,$,$,$,$);", "#50=IFCRELASSOCIATESDOCUMENT('0TvaRelD00000000000002',$,$,$,(#46),#49);",
    // Another program's own, and one without a group.
    "#60=IFCBLOCK(#2,1.,1.,1.);", "#61=IFCCSGSOLID(#60);", "#62=IFCSHAPEREPRESENTATION(#4,'Body','CSG',(#61));", "#63=IFCPRODUCTDEFINITIONSHAPE($,$,(#62));", "#64=IFCANNOTATION('0TvaBons00000000000001',$,'PLAN BONSAI',$,'DRAWING',#7,#63);",
    "#65=IFCANNOTATION('0TvaEnsa00000000000001',$,'Ensam',$,'DRAWING',#7,#66);", "#66=IFCPRODUCTDEFINITIONSHAPE($,$,(#12));",
    'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');

  test('bonsai drawings P-864: the copy has the body, the set, the file and the sheet Bonsai asks for, and all else stands as it was', async (assert) => {
    const mod = await loaded(); const before = new TextEncoder().encode(FILE); const got = await mod.dress(before, { papers: { 'A-40': 'A1' } }); const text = new TextDecoder().decode(got.bytes);
    assert.deepEqual([got.made, got.kept, got.left, got.sheets], [['Plan 1/A', 'Undertak'], ['PLAN BONSAI'], ['Ensam'], ['A-40']]);
    assert.equal(new TextDecoder().decode(before), FILE, 'the file given is untouched');
    assert.ok(/=IFCBLOCK\(#\d+,10\.,8\.,3\.\);/.test(text), 'from the camera to the far end'); assert.equal(count(text, "'Body','CSG'"), 3);
    assert.equal(count(text, "'EPset_Drawing'"), 2); assert.ok(text.includes("'Scale',$,IFCLABEL('1/50')") && text.includes("'HumanScale',$,IFCLABEL('1:100')") && text.includes("IFCLABEL('REFLECTED_PLAN_VIEW')"), 'views and scales');
    assert.ok(text.includes("#27=IFCDOCUMENTREFERENCE('drawings/Plan 1-A.svg'") && text.includes("#49=IFCDOCUMENTREFERENCE('drawings/Undertak.svg'"), 'a file for each');
    assert.ok(text.includes("$,(#14,#23),$,#24)") && text.includes("'Include',$,IFCTEXT('0TvaVagg00000000000001')"), 'the wall is named in the set, not held by the group');
    assert.ok(text.includes("'layouts/titleblocks/A1.svg',$,$,'TITLEBLOCK',#29)") && text.includes("'layouts/A-40 - Planer.svg',$,$,'LAYOUT',#29)") && text.includes("'drawings/Plan 1-A.svg','1',$,'DRAWING',#29)"), 'the sheet');
    assert.ok(/#23=IFCANNOTATION\([^;]*'TEXT_LEADER'/.test(text) && !/#21=/.test(text) && /#22=IFCPRODUCTDEFINITIONSHAPE\(\$,\$,\(#17\)\)/.test(text), 'the label and its leader are one shape');
    assert.ok(!/#46=IFCANNOTATION\([^;]*,#43,/.test(text) && /IFCDIRECTION\(\(1\.,0\.,0\.\)\)/.test(text), 'the ceiling\'s camera is turned'); assert.ok(text.includes('ViewDefinition [notYetAssigned]'), 'the header claims no view');
    // Every record that is not one of those is there as it was, character for character, and no id is used twice.
    const touched = new Set([13, 17, 21, 22, 23, 25, 27, 45, 46, 49]); for (const line of FILE.split('\n')) { const m = /^#(\d+)=/.exec(line); if (m && !touched.has(Number(m[1]))) assert.ok(text.includes('\n' + line + '\n'), line); }
    const ids = [...text.matchAll(/^#(\d+)=/gm)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length);
    for (const m of text.replace(/'(?:[^']|'')*'/g, "''").matchAll(/#(\d+)/g)) assert.ok(ids.includes(m[1]), 'no loose reference #' + m[1]);
    const again = await mod.dress(got.bytes); assert.deepEqual([again.made, again.kept.length], [[], 3], 'a copy of the copy adds nothing'); assert.equal(new TextDecoder().decode(again.bytes), text);
    return 'ok';
  });

  test('bonsai drawings P-864: a drawing\'s name never leads out of the folder', async (assert) => {
    const mod = await loaded(); const text = new TextDecoder().decode((await mod.dress(new TextEncoder().encode(FILE.replace("'Plan 1/A',$,'DRAWING',#7", "'../../x:<y>',$,'DRAWING',#7").replace("'Undertak',$,'DRAWING',#43", "'..',$,'DRAWING',#43")))).bytes);
    const paths = [...text.matchAll(/IFCDOCUMENTREFERENCE\('(drawings\/[^']*)',\$/g)].map((m) => m[1]); assert.equal(paths.length, 2); for (const p of paths) assert.ok(!/^drawings\/.*[/\\:<>]/.test(p) && p !== 'drawings/...svg', p);
    return 'ok';
  });

  test('bonsai drawings P-864: what does not come along is said from the model\'s own drawings', async (assert) => {
    const mod = await loaded(); assert.deepEqual(mod.lostOf(null), []); assert.deepEqual(mod.lostOf({ drawings: [{ kind: 'plan', storey: 'Plan 1' }] }), []);
    assert.deepEqual(mod.lostOf({ drawings: [{ kind: 'plan', storey: 'Plan 1', also: [{ kind: 'map' }] }, { kind: 'schedule' }] }), ['tables', 'pictures']);
    return 'ok';
  });

  test('bonsai drawings P-864: Exportera offers it beside PDF, SVG and DXF for an IFC4 model, says what stays behind and names the copy', async (assert) => {
    const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({}), { format: 'model' }, null, 'Bonsaihuset');
    const root = document.createElement('div'); root.style.cssText = 'position:fixed;inset:0;z-index:99;background:var(--dm-bg)'; document.body.append(root);
    try {
      const exporter = D.require('io/export'); const ids = exporter.formatsFor(house).map((f) => f.id); assert.equal(ids.indexOf('model-drawings-bonsai'), ids.indexOf('model-drawings-dxf') + 1);
      assert.equal(/** @type {any} */ (exporter.formatsFor({ ...house, model: { ...house.model, schema: 'IFC2X3' } }).find((f) => f.id === 'model-drawings-bonsai')).unavailable, 'export.needs.ifc4', 'IFC2X3 cannot hold the drawings');
      await D.require('data/model-drawings').write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }, { kind: 'schedule' }] });
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === house.id), 'the model in the store'); shell.store.set({ selectedId: house.id }); shell.activate('exportera');
      const format = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === 'model-drawings-bonsai')), 'the formats'));
      format.value = 'model-drawings-bonsai'; format.dispatchEvent(new Event('change', { bubbles: true }));
      const note = await waitFor(() => root.querySelector('[data-bonsai-lost]'), 'the note'); await waitFor(() => note.textContent.includes(D.t('export.bonsai.lost.tables')), 'the schedule'); assert.ok(note.textContent.includes(D.t('export.bonsai.lost.always')));
      assert.ok(Array.from(root.querySelectorAll('dm-input')).some((x) => /** @type {any} */ (x).value === 'Bonsaihuset Bonsai.ifc'), 'never the model\'s own name');
    } finally { root.remove(); await datasets.remove(house.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('bonsai drawings P-864: the whole way: the core writes the drawings into the copy and the model stays as it was', async (assert) => {
    if (!wantReal()) return 'only with ?python=1';
    const house = await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({}), { format: 'model' }, null, 'Bonsaihuset hela'); const model = D.require('data/model');
    try {
      await D.require('data/model-drawings').write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', tags: [{ cls: 'IFCWALL', paths: ['Name'] }] }, { kind: 'section', id: 'A', axis: 'y', at: 3.1 }, { kind: 'ceiling', storey: 'Plan 1' }] });
      const text = async () => new TextDecoder().decode((await model.original(house.id)).bytes); const before = await text(); const version = (await datasets.get(house.id)).version;
      const got = await D.require('io/export').exportDataset(house.id, 'model-drawings-bonsai'); const copy = await got.blob.text();
      assert.equal(got.filename, 'Bonsaihuset hela Bonsai.ifc'); assert.equal(count(copy, "'EPset_Drawing'"), 3); assert.equal(count(copy, "'Body','CSG'"), 3); assert.ok(copy.includes("'TEXT_LEADER'") || copy.includes("'TEXT'"), 'the labels');
      assert.equal(await text(), before, 'the model\'s file'); assert.equal((await datasets.get(house.id)).version, version);
      assert.equal((await D.require('data/model-drawings').read(house.id)).drawings.some((d) => d.ifc), false, 'the drawings do not think they are in the model');
    } finally { await datasets.remove(house.id).catch(() => {}); }
    return 'ok';
  }, 600000);
})();
