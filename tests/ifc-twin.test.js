// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's IFC graph (data/ifc-step `graph`) against IFC-DB's JavaScript twin of its importer (P-302, F614 a): the same nodes with the
 * same labels and values, and the same relationships, with all the geometry and with the geometry IFC-DB leaves out, on small models
 * in IFC2X3, IFC4 and IFC 4.3. The twin is a copy of IFC-DB's js/ (tests/fixtures/ifc-db, not in the release ZIP) and is loaded
 * only here. Three things are the twin's alone: a list of points as rows (the app writes them as JSON text), and which
 * properties hold REALs; and raw bytes above 0x7F in a text, which the app reads as UTF-8.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcStep = D.require('data/ifc-step');
  const sa = D.require('data/step-attr');
  const fixtures = D.require('tests/fixtures/ifc');
  /** The twin, or null when the folder is not in this copy. @returns {Promise<any>} */
  async function twin() {
    const root = /** @type {any} */ (globalThis);
    try {
      if (!root.IfcDbTables) await D.assets.loadScript('fixtures/ifc-db/ifc-db-tables.js');
      if (!root.IfcDb) await D.assets.loadScript('fixtures/ifc-db/ifc-db.js');
    } catch (_e) { return null; }
    return root.IfcDb || null;
  }
  /** Values of every kind the graph writes: a typed value, lists of them, an unknown LOGICAL, references among values and left out, a storey with and without its Elevation. @param {string} rel */
  function records(rel) {
    const layer = rel === 'IFC2X3' ? '#50=IFCMATERIALLAYER(#51,0.2,.U.);' : "#50=IFCMATERIALLAYER(#51,0.2,.U.,'Puts',$,$,$);";
    const material = rel === 'IFC2X3' ? "#51=IFCMATERIAL('Betong');" : "#51=IFCMATERIAL('Betong',$,$);";
    return ['#1=IFCCARTESIANPOINT((0.,0.,3000.));', '#2=IFCAXIS2PLACEMENT3D(#1,$,$);', '#3=IFCLOCALPLACEMENT($,#2);', '#4=IFCLOCALPLACEMENT(#3,#2);',
      '#5=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#6=IFCUNITASSIGNMENT((#5));',
      "#7=IFCPROJECT('2O2Fr$t4X7Zf8NOew3FLOH',$,'Projekt',$,$,$,$,(#30),#6);",
      "#8=IFCBUILDINGSTOREY('1kTvXnbbzCWw8lcMd1dR4o',$,'Plan 1',$,$,#3,$,$,.ELEMENT.,2700.);",
      "#9=IFCBUILDINGSTOREY('0kTvXnbbzCWw8lcMd1dR4o',$,'Plan 2',$,$,#4,$,$,.ELEMENT.,$);",
      "#10=IFCRELAGGREGATES('3kTvXnbbzCWw8lcMd1dR4o',$,$,$,#7,(#8,#9,#8));",
      '#11=IFCCARTESIANPOINT((1.,0.));', '#12=IFCCARTESIANPOINT((0.,1.));', '#13=IFCPOLYLINE((#11,#12));',
      '#14=IFCTRIMMEDCURVE(#13,(#11,IFCPARAMETERVALUE(0.)),(#12),.T.,.CARTESIAN.);', '#15=IFCBOUNDINGBOX(#1,1.,2.,3.);',
      "#16=IFCSHAPEREPRESENTATION(#30,'Body','Mixed',(#13,#15));",
      "#20=IFCPROPERTYSINGLEVALUE('Brand',$,IFCLABEL('EI 60 \\X2\\00E5\\X0\\'),$);",
      "#21=IFCPROPERTYLISTVALUE('Lista',$,(IFCLENGTHMEASURE(0.1),IFCLENGTHMEASURE(0.25)),#5);",
      "#22=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('NEW'),IFCLABEL('OLD')),$);",
      "#30=IFCGEOMETRICREPRESENTATIONCONTEXT('Body','Model',3,1.E-05,#2,$);",
      layer, material];
  }
  /** A text with its letters outside ASCII as ISO 10303-21 writes them: IFC-DB keeps a file's raw bytes above 0x7F apart, the app reads them as UTF-8. @param {string} text */
  const encoded = (text) => text.replace(/[^\x00-\x7f]+/g, (x) => '\\X2\\' + Array.from({ length: x.length }, (_, i) => x.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join('') + '\\X0\\');
  /** What differs between the app's graph and the twin's, in words. @param {any} ours @param {any} theirs */
  function differences(ours, theirs) {
    const out = [];
    const parsed = (v) => { if (typeof v !== 'string' || v[0] !== '[') return v; try { return JSON.parse(v); } catch (_e) { return v; } };
    const same = (a, b) => JSON.stringify(parsed(a)) === JSON.stringify(parsed(b));
    const by = new Map(theirs.nodes.map((n) => [n.id, n]));
    for (const n of ours.nodes) {
      const m = by.get(n.id);
      if (!m) { out.push(`${n.id} ${n.labels[1]} is only the app's`); continue; }
      by.delete(n.id);
      if (n.labels.slice().sort().join() !== m.labels.slice().sort().join()) out.push(`${n.id}: labels ${n.labels} and ${m.labels}`);
      for (const k of new Set(Object.keys(n.props).concat(Object.keys(m.props)))) if (!same(n.props[k], m.props[k])) out.push(`${n.id} ${n.labels[1]}.${k}: ${JSON.stringify(n.props[k])} and ${JSON.stringify(m.props[k])}`);
    }
    for (const m of by.values()) out.push(`${m.id} ${m.labels[1]} is only the twin's`);
    const keys = (g) => g.edges.map((e) => [e.source, e.type, e.target, JSON.stringify(e.props)].join(' ')).sort();
    const a = keys(ours); const b = keys(theirs);
    if (a.join('\n') !== b.join('\n')) { const inA = new Set(a); const inB = new Set(b); out.push(`relationships ${a.length} and ${b.length}: only the app's ${a.filter((x) => !inB.has(x)).slice(0, 5)}; only the twin's ${b.filter((x) => !inA.has(x)).slice(0, 5)}`); }
    return out;
  }

  test('ifc twin: the app\'s graph of a model is the one IFC-DB makes, in IFC2X3, IFC4 and IFC 4.3, with and without the geometry', async (assert) => {
    const db = await twin();
    if (!db) { assert.ok(true, 'the twin is not in this copy (tests/fixtures/ifc-db)'); return; }
    const files = [['IFC2X3', sa.miniFile('IFC2X3', records('IFC2X3')) + '\n'], ['IFC4', sa.miniFile('IFC4', records('IFC4')) + '\n'], ['IFC4X3', sa.miniFile('IFC4X3_ADD2', records('IFC4X3')) + '\n'],
      ['the fixture', encoded(fixtures.ifcText({ walls: 4, classes: true, spaces: true, groups: true, doors: 2 }))]];
    for (const [name, text] of files) {
      const bytes = new TextEncoder().encode(text);
      for (const form of ['nodes', 'skeleton']) {
        const theirs = db.graph(bytes.slice(), { form });
        const ours = await ifcStep.graph(bytes.slice(), { modelId: 'model', geometry: form === 'nodes' ? [] : db.BULK_GEOMETRY });
        assert.ok(ours.nodes.length > 10, `${name}: a graph`);
        assert.deepEqual(differences(ours, theirs).slice(0, 8), [], `${name}, ${form}`);
      }
    }
    const made = await ifcStep.graph(new TextEncoder().encode(files[1][1]), { modelId: 'm' });
    const storeys = made.nodes.filter((n) => n.labels[1] === 'IfcBuildingStorey').map((n) => [n.props.elevation_source, Math.round(n.props.elevation_m * 1000)]);
    assert.deepEqual(storeys, [['attribute', 2700], ['placement', 6000]], 'a storey\'s height in metres, from its Elevation or its placement');
    assert.equal(made.edges.filter((e) => e.type === 'DECOMPOSES' && e.source === 'm:8').length, 1, 'an inverse once, however often it is named');
  }, 60000);
})();
