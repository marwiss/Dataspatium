// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for model health (UL-124; data/ifc-step `health`, analysis/model-health and the card Modellhälsa in Kontrollera): a small
 * IFC4 file written here with one fault per check, and a clean one, read in the worker without Python; then the card through the
 * app, with the mark in Bearbeta's model view. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcStep = D.require('data/ifc-step');
  const health = D.require('analysis/model-health');
  const datasets = D.require('data/datasets');
  const selection = D.require('data/selection');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const guid = (n) => ('0Health' + String(n).padStart(15, '0')).slice(0, 22);

  /**
   * A model in metres. `bad` puts one fault per check in it: a pset with a wall's GlobalId (H03), the site at 0, 0 and no map
   * conversion (H02), a wall outside the structure (H04), a copy of a wall in its place (H05), a wall without form and name (H06,
   * H09), one 20 km away (H12), one whose form has no items (H13), a proxy (H08), storeys of one name and height and one without a
   * height (H14), two of them empty (H10), parts without a type (H07) and no true north (H15). A door fills an opening in the
   * first wall and is in the structure through it. Without `bad` it is clean: a map conversion, true north and one typed wall.
   */
  function healthFile(bad) {
    const lines = []; let next = 1; const ids = {};
    const add = (s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
    const origin = add('IFCCARTESIANPOINT((0.,0.,0.))'); const zDir = add('IFCDIRECTION((0.,0.,1.))'); const xDir = add('IFCDIRECTION((1.,0.,0.))');
    const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${zDir},#${xDir})`);
    const north = bad ? '$' : '#' + add('IFCDIRECTION((0.,1.))');
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},${north})`);
    const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
    if (!bad) add(`IFCMAPCONVERSION(#${ctx},#${add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)")},674000.,6580000.,0.,1.,0.,1.)`);
    const at = (x, y, z) => add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}))`)},#${zDir},#${xDir})`)})`);
    const shape = (empty) => {
      if (empty) return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',())`)}))`);
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},$)`)},5.,0.2)`);
      const ext = add(`IFCEXTRUDEDAREASOLID(#${prof},#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},#${zDir},3.)`);
      return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${ext}))`)}))`);
    };
    const project = add(`IFCPROJECT('${guid(1)}',$,'Halsa',$,$,$,$,(#${ctx}),#${units})`);
    const latLon = bad ? '(0,0,0),(0,0,0)' : '(59,20,0),(18,4,0)';
    const site = add(`IFCSITE('${guid(2)}',$,'Tomt',$,$,#${at(0, 0, 0)},$,$,.ELEMENT.,${latLon},$,$,$)`);
    const building = add(`IFCBUILDING('${guid(3)}',$,'Hus',$,$,#${at(0, 0, 0)},$,$,.ELEMENT.,$,$,$)`);
    add(`IFCRELAGGREGATES('${guid(4)}',$,$,$,#${project},(#${site}))`);
    add(`IFCRELAGGREGATES('${guid(5)}',$,$,$,#${site},(#${building}))`);
    const storey = (g, name, z, elevation) => add(`IFCBUILDINGSTOREY('${guid(g)}',$,'${name}',$,$,#${at(0, 0, z)},$,$,.ELEMENT.,${elevation === null ? '$' : num(elevation)})`);
    const storeys = bad ? [storey(10, 'Plan 1', 0, 0), storey(11, 'Plan 2', 3, 3), storey(12, 'plan 2', 3.005, 3.005), storey(13, 'Vind', 6, null)] : [storey(10, 'Plan 1', 0, 0)];
    add(`IFCRELAGGREGATES('${guid(6)}',$,$,$,#${building},(${storeys.map((s) => '#' + s).join(',')}))`);
    const wall = (g, name, x, form) => { const id = add(`IFCWALL('${guid(g)}',$,${name === null ? '$' : `'${name}'`},$,$,#${at(x, 0, 0)},${form === null ? '$' : '#' + form},$,.STANDARD.)`); ids[g] = id; return id; };
    const type = add(`IFCWALLTYPE('${guid(7)}',$,'Typ',$,$,$,$,$,$,.STANDARD.)`);
    if (!bad) {
      const w = wall(20, 'Vagg', 0, shape(false));
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(8)}',$,$,$,(#${w}),#${storeys[0]})`);
      add(`IFCRELDEFINESBYTYPE('${guid(9)}',$,$,$,(#${w}),#${type})`);
    } else {
      const w1 = wall(20, 'Vagg 1', 0, shape(false));
      const w2 = wall(21, 'Vagg 1 kopia', 0, shape(false));
      wall(22, 'Vagg ute', 10, shape(false));
      const w4 = wall(23, null, 20, null);
      const w5 = wall(24, 'Vagg langt bort', 20000, shape(false));
      const w6 = wall(25, 'Vagg tom', 30, shape(true));
      const proxy = add(`IFCBUILDINGELEMENTPROXY('${guid(26)}',$,'Lada',$,$,#${at(0, 5, 3)},#${shape(false)},$,$)`); ids[26] = proxy;
      const opening = add(`IFCOPENINGELEMENT('${guid(27)}',$,'Hal',$,$,#${at(1, 0, 0)},$,$,.OPENING.)`);
      const door = add(`IFCDOOR('${guid(28)}',$,'Dorr',$,$,#${at(1, 0, 0)},#${shape(false)},$,2.1,0.9,.DOOR.,$,$)`); ids[28] = door;
      add(`IFCRELVOIDSELEMENT('${guid(29)}',$,$,$,#${w1},#${opening})`);
      add(`IFCRELFILLSELEMENT('${guid(30)}',$,$,$,#${opening},#${door})`);
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(31)}',$,$,$,(#${w1},#${w2},#${w4},#${w5},#${w6}),#${storeys[0]})`);
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(32)}',$,$,$,(#${proxy}),#${storeys[1]})`);
      add(`IFCRELDEFINESBYTYPE('${guid(33)}',$,$,$,(#${w1},#${w2}),#${type})`);
      add(`IFCPROPERTYSET('${guid(20)}',$,'Pset_Copy',$,(#${add("IFCPROPERTYSINGLEVALUE('Note',$,IFCLABEL('x'),$)")}))`);
    }
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('halsa.ifc','2026-12-20T12:00:00',(''),(''),'Prov','Prov','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    return { text: head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'), ids };
  }
  const bytesOf = (text) => new TextEncoder().encode(text);

  test('model health: one fault per check in the worker, the failing first by severity, and a clean model passes (UL-124)', async (assert) => {
    const bad = healthFile(true);
    const raw = await ifcStep.health(bytesOf(bad.text));
    assert.equal(raw.parts, 8, 'six walls, the proxy and the door; not the opening');
    assert.equal(raw.unit, 'm');
    const count = (id) => raw.checks[id].count;
    assert.deepEqual(['H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'H07', 'H08', 'H09', 'H10', 'H12', 'H13', 'H14', 'H15', 'H16'].map(count), [0, 1, 1, 1, 1, 1, 6, 1, 1, 2, 1, 1, 3, 1, 0], JSON.stringify(raw.checks));
    assert.equal(raw.checks.H02.examples[0].detail, '0, 0');
    assert.equal(raw.checks.H03.examples[0].typ, 'IfcPropertySet');
    // A name of 22 letters first in an instance without a GlobalId, as Archicad writes several of, is not one that is shared.
    const named = await ifcStep.health(bytesOf(bad.text.replace(/ENDSEC;\s*END-ISO/, "#90001=IFCPROPERTYSINGLEVALUE('SpaceTemperatureSummer',$,IFCREAL(20.),$);\n#90002=IFCPROPERTYSINGLEVALUE('SpaceTemperatureSummer',$,IFCREAL(21.),$);\n$&")));
    assert.deepEqual([named.checks.H03.count, named.checks.H03.examples[0].typ], [1, 'IfcPropertySet']);
    assert.deepEqual(raw.checks.H04.ids, [bad.ids[22]], 'the wall outside; the door is in through its opening');
    assert.deepEqual([raw.checks.H05.ids[0], raw.checks.H05.examples[0].detail], [bad.ids[21], guid(20)], 'the copy, named by the first');
    assert.deepEqual([raw.checks.H06.ids[0], raw.checks.H09.ids[0], raw.checks.H13.ids[0], raw.checks.H08.ids[0]], [bad.ids[23], bad.ids[23], bad.ids[25], bad.ids[26]]);
    assert.equal(raw.checks.H12.examples[0].detail, '20 km');
    assert.deepEqual(raw.checks.H14.examples.map((x) => [x.namn, x.detail]), [['plan 2', 'name'], ['Vind', 'height'], ['plan 2', 'level']]);
    assert.deepEqual([raw.checks.H10.level, raw.checks.H15.level, raw.checks.H15.examples[0].detail], ['info', 'info', 'TrueNorth']);
    // What each found is said in the interface's language (P-666).
    const said = (id, i = 0) => health.detailOf({ id }, raw.checks[id].examples[i]); const t = D.t; const fmt = D.require('ui/i18n').formatNumber;
    assert.deepEqual([said('H02'), said('H04'), said('H05'), said('H12'), said('H14'), said('H15')],
      [t('modelhealth.H02.zero'), '', t('modelhealth.H05.of', { id: guid(20) }), t('modelhealth.H12.away', { n: fmt(20) }), t('modelhealth.H14.name'), t('modelhealth.H15.TrueNorth')]);
    assert.equal(health.detailOf({ id: 'H02' }, { detail: '59.333333, 18.066667' }), t('modelhealth.H02.site', { lat: fmt(59.333333, { maximumFractionDigits: 6 }), lon: fmt(18.066667, { maximumFractionDigits: 6 }) }));
    // IFC2X3 has no IfcMapConversion: its words name the property set, and with it the check passes (P-658).
    const old = bad.text.replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))");
    const oldRaw = await ifcStep.health(bytesOf(old));
    const h02 = health.resultOf(oldRaw).checks.find((c) => c.id === 'H02');
    assert.deepEqual([h02.status, h02.form, health.wordKey('modelhealth', h02, 'fix'), raw.checks.H02.form], ['fail', 'ifc2x3', 'modelhealth.H02.fix.ifc2x3', undefined]);
    assert.ok(/ePSet_MapConversion/.test(D.t('modelhealth.H02.fix.ifc2x3')) && /ePSet_MapConversion/.test(D.t('modelhealth.H02.why.ifc2x3')));
    const placed = old.replace('ENDSEC;\nEND-ISO', "#9001=IFCPROPERTYSINGLEVALUE('Eastings',$,IFCLENGTHMEASURE(674000.),$);\n#9002=IFCPROPERTYSET('0HealthMapConversion0a',$,'ePSet_MapConversion',$,(#9001));\nENDSEC;\nEND-ISO");
    assert.equal((await ifcStep.health(bytesOf(placed))).checks.H02.count, 0, 'the property set is the map conversion');
    const r = health.resultOf(raw, { name: 'Halsa' });
    assert.deepEqual(r.checks.map((c) => c.id), ['H03', 'H02', 'H04', 'H05', 'H06', 'H12', 'H13', 'H14', 'H07', 'H08', 'H09', 'H10', 'H15', 'H01', 'H16', 'H11']);
    assert.deepEqual(r.counts, { critical: 1, major: 7, minor: 3, info: 2 });
    assert.deepEqual([r.checks[0].status, r.checks[11].status, r.checks[13].status, r.checks[15].status], ['fail', 'info', 'pass', 'elsewhere']);
    assert.equal(health.whereOf(r.checks.find((c) => c.id === 'H04')), `id in (${bad.ids[22]})`);
    assert.equal(health.whereOf(r.checks.find((c) => c.id === 'H15')), null, 'nothing to mark for the file as a whole');
    // A model with nothing in it is told that it has no place yet, not graded for it (B-168).
    const empty = bytesOf(["ISO-10303-21;", 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', "#1=IFCPROJECT('0HealthEmptyProject000',$,'P',$,$,$,$,$,$);", "#2=IFCSITE('0HealthEmptySite000000',$,'S',$,$,$,$,$,$,$,$,$,$,$);", 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
    const place = health.resultOf(await ifcStep.health(empty)).checks.find((x) => x.id === 'H02');
    assert.deepEqual([place.status, place.severity, place.count], ['info', 'info', 1]);
    const clean = await ifcStep.health(bytesOf(healthFile(false).text));
    const c = health.resultOf(clean);
    assert.deepEqual(c.counts, { critical: 0, major: 0, minor: 0, info: 0 }, JSON.stringify(clean.checks));
    assert.ok(c.checks.slice(0, 15).every((x) => x.status === 'pass'));
    return JSON.stringify(r.counts);
  });

  test('model health: the card in Kontrollera runs on the button, folds each failing check with its fix and marks its elements', async (assert) => {
    const importer = D.require('io/import');
    const bad = healthFile(true);
    const ds = await importer.run(new File([bad.text], 'halsa.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Halsa');
    created.push(ds.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'health');
      assert.ok(!card.querySelector('[data-health-summary]'), 'nothing runs before the button');
      const press = (sel) => { const b = card.querySelector(sel); /** @type {any} */ (b.querySelector('button') || b).click(); };
      press('[data-health-run]');
      const counts = await waitFor(() => card.querySelector('[data-health-counts]'), 30000, 'the result');
      assert.equal(counts.getAttribute('data-health-counts'), '1,7,3,2');
      assert.deepEqual(Array.from(card.querySelectorAll('[data-health-check]')).map((x) => x.getAttribute('data-health-check')).slice(0, 3), ['H03', 'H02', 'H04']);
      assert.equal(card.querySelector('[data-health-passed]').getAttribute('data-health-passed'), 'H01,H16');
      assert.ok(card.querySelector('[data-health-elsewhere="H11"]'));
      assert.ok(card.querySelector('[data-health-check="H02"] [data-health-place]') && card.querySelectorAll('[data-health-place]').length === 1, 'Placera på kartan with the georeference');
      const h04 = card.querySelector('[data-health-check="H04"]');
      assert.equal(h04.getAttribute('data-health-severity'), 'major');
      assert.ok(h04.querySelector('[data-health-fix="H04"]').textContent.includes('Revit'));
      assert.ok(h04.querySelector(`[data-health-example="${bad.ids[22]}"]`).textContent.includes('Vagg ute'));
      press('[data-health-mark="H04"]');
      await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'Bearbeta');
      const chosen = selection.get();
      assert.ok(chosen && chosen.datasetId === ds.id && chosen.rowids.length === 1, JSON.stringify(chosen));
      selection.clear();
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('model health: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
