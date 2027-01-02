// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Jämför versioner: two versions of a model differ by element (GlobalId) and property, answered in the ids of each file;
 * a snapshot of the same dataset is identical; the panel lists the differences, colours the model, draws the other version and
 * marks the elements, saves them as a table and copies them as sentences; a changed shape is told from a mere move (P-1829); for a model fetched from Dataregium the panel shows the server's change set of the fetched version.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const selection = D.require('data/selection');
  const modelDiff = D.require('data/model-diff');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  let a = null; let b = null; let diff = null;
  /** The slab and the rooms of another size far off, so that one with another GlobalId is another part and not the same (P-1938). */
  const another = (text) => text.replace(/,6000\.,3000\.\)/, ',5000.,2000.)').replace(/,4000\.,3000\.\)/g, ',2000.,1500.)').replace('((0.,2000.,-300.))', '((30000.,2000.,-300.))').replace(/\(\(0\.,2000\.,0\.\)\)/g, '((30000.,2000.,0.))');

  test('model compare: two versions differ by element and property, in the ids of each file, and a snapshot is identical to its dataset', async (assert) => {
    a = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Jämför A');
    // The same building with a property changed, a wall renamed and the slab replaced by one with another GlobalId, size and place.
    const text = another(fixtures.ifcText({ walls: 2 })).replace("IFCLABEL('EI60')", "IFCLABEL('EI30')").replace("'Vägg 2.1'", "'Vägg 2.1 ny'").replace(/IFCSLAB\('([^']+)'/, (m, g) => `IFCSLAB('${g.slice(0, -1)}Z'`);
    b = await importer.run(new File([text], 'testhus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Jämför B');
    diff = await modelDiff.diff(a.id, { datasetId: b.id });
    assert.equal(diff.counts.here, 10, 'elements and spatial structure'); assert.equal(diff.counts.there, 10);
    assert.equal(diff.counts.onlyHere, 1, 'the slab only in A'); assert.equal(diff.counts.onlyThere, 1, 'the other slab only in B');
    assert.equal(diff.counts.changed, 2, 'the wall with EI30 and the renamed wall: ' + JSON.stringify(diff.changed));
    const fire = diff.changed.find((e) => e.fields.some((f) => f.name === 'Pset_WallCommon.FireRating'));
    assert.ok(fire && fire.fields[0].here === 'EI60' && fire.fields[0].there === 'EI30', 'the property that differs, here and there');
    const renamed = diff.changed.find((e) => e.fields.some((f) => f.name === 'namn'));
    assert.ok(renamed && renamed.namn === 'Vägg 2.1' && renamed.fields.find((f) => f.name === 'namn').there === 'Vägg 2.1 ny', 'the attribute that differs');
    assert.ok(diff.onlyThere[0].id > 0 && diff.onlyThere[0].typ === 'IfcSlab' && diff.onlyHere[0].typ === 'IfcSlab' && diff.changed.every((e) => e.idThere > 0), 'ids of each file');
    assert.ok(diff.other.bytes && diff.other.bytes.byteLength > 1000 && diff.other.label === 'Jämför B', 'the other file for the 3D view');
    assert.equal(diff.truncated, false);
    const v = await datasets.snapshot(a.id, 'Före');
    const same = await modelDiff.diff(a.id, { datasetId: a.id, snapshot: v.n });
    assert.equal(same.counts.changed + same.counts.onlyHere + same.counts.onlyThere, 0, 'a snapshot of the same dataset');
    assert.ok(same.other.bytes && same.other.label === 'Före', 'with its file and label');
    const choices = await modelDiff.choices(a.id);
    assert.ok(choices[0].snapshot === v.n && choices.some((c) => c.datasetId === b.id && !c.snapshot), 'snapshots first, then the other models');
    const bad = await modelDiff.diff(a.id, { datasetId: a.id, snapshot: 99 }).catch((e) => e);
    assert.ok(bad instanceof Error, 'a version that is gone');
    return 'ok';
  }, 30000);

  test('model compare: a direction that a file has rounded is no turn of itself, and a turn is still told (P-1843)', async (assert) => {
    const of = (place) => ({ guid: 'x', fields: {}, place }); const near = [1, 2, 3, 0.7071, 0.7071, 0, 0, 0, 0.99999]; const names = (a, b) => modelDiff.fieldsOf(of(a), of(b)).map((f) => f.name);
    assert.deepEqual([names(near, near.slice()), names(near, [1, 2, 3, 0.70711, 0.70711, 0, 0, 0, 1])], [[], []]); assert.deepEqual(names(near, [1, 2, 3, 1, 0, 0, 0, 0, 1]), ['riktning']);
    assert.deepEqual(names([0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 0, 0, -1, 0, 0, 0, 0, 1]), ['riktning'], 'half a turn');
    return 'ok';
  });

  test('model compare: the attributes a class has of its own are compared too, in metres whatever the file\'s unit: a door\'s width, a window\'s panes, a storey\'s level (P-3187)', async (assert) => {
    const made = []; const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
    try {
      const text = D.require('tests/fixtures/drawing-house').ifcText({}); const put = (s, from, to) => { assert.ok(s.includes(from), from); return s.replace(from, to); };
      const was = await run(text, 'D\u00f6rrar f\u00f6re');
      const now = await run(put(put(put(put(text, ",'D1',2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.", ",'D1',2.1,1.0,.GATE.,.SINGLE_SWING_RIGHT."), ",'F1',1.2,1.2,.WINDOW.,.SINGLE_PANEL.", ",'F1',1.2,1.2,.WINDOW.,.DOUBLE_PANEL_VERTICAL."), ".ELEMENT.,2.8)", ".ELEMENT.,3.1)"), ".ELEMENT.,0.)", ".ELEMENT.,0.00001)"), 'D\u00f6rrar nu');
      const d = await modelDiff.diff(now.id, { datasetId: was.id }); const of = (typ) => Object.fromEntries((d.changed.find((e) => e.typ === typ) || { fields: [] }).fields.map((f) => [f.name, [f.here, f.there]]));
      const m = (v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 4 }) + ' m';
      assert.deepEqual(of('IfcDoor'), { OverallWidth: [m(1), m(0.9)], OperationType: ['SINGLE_SWING_RIGHT', 'SINGLE_SWING_LEFT'], PredefinedType: ['GATE', 'DOOR'] });
      assert.deepEqual(of('IfcWindow'), { PartitioningType: ['DOUBLE_PANEL_VERTICAL', 'SINGLE_PANEL'] });
      assert.deepEqual([d.counts.changed, of('IfcBuildingStorey')], [3, { Elevation: [m(3.1), m(2.8)] }], 'a hundredth of a millimetre is no change');
      const words = D.require('data/diff-words'); assert.ok(words.nameOf('OverallWidth') === t('compare.name.OverallWidth') && words.nameOf('OverallWidth') !== 'OverallWidth', words.nameOf('OverallWidth'));
      const own = (args, schema, unit) => ({ guid: 'x', fields: {}, own: D.require('analysis/schedule').ownAttributes('IFCDOOR', `'x',$,$,$,$,$,$,$,${args}`, { schema, units: { LENGTHUNIT: unit } }) });
      assert.deepEqual(modelDiff.fieldsOf(own('2100.,900.,.DOOR.,$,$', 'IFC4', 'mm'), own('2.1,0.9', 'IFC2X3', 'm')), [], 'the same door in millimetres, and what only one schema has');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  // Twenty like blocks two metres apart; their Tag and name say nothing.
  const blocks = (o = {}) => { const text = fixtures.ifcText({ walls: 2 }); const world = (/IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,(#\d+),/.exec(text) || [])[1]; const body = (/=IFCSHAPEREPRESENTATION\((#\d+),/.exec(text) || [])[1]; const out = []; let id = 800000; const add = (s) => { out.push(`#${++id}=${s};`); return '#' + id; }; const ids = [];
    for (let i = 0; i < 20; i++) {
      const x = 20000 + i * 2000 + ((o.move || {})[i] || 0); const h = (o.high || {})[i] || 500;
      const solid = add(`IFCEXTRUDEDAREASOLID(${add('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,400.,400.)')},${world},${add('IFCDIRECTION((0.,0.,1.))')},${h}.)`);
      const place = add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((${x}.,9000.,0.))`)},$,$)`)})`);
      ids.push(add(`IFCBUILDINGELEMENTPROXY('${(o.anew || []).includes(i) ? '1Ny' : '1Ga'}blocket000000000${String(i).padStart(3, '0')}',$,'Block',$,$,${place},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solid}))`)}))`)},$,$)`));
    }
    const storey = (/#(\d+)=IFCBUILDINGSTOREY/.exec(text) || [])[1]; add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('1Blockrelationen000001',$,$,$,(${ids.join(',')}),#${storey})`);
    return text.replace(/ENDSEC;\s*END-ISO/, out.join('\n') + '\n$&'); };
  test('model compare: parts with new GlobalIds are paired by place and shape, a moved one as unsure, and two alike that moved are left as they are (P-1938)', async (assert) => {
    const made = []; let panel = null;
    const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
    try {
      const was = await run(blocks(), 'Block f\u00f6re');
      // A fifth has new ids and nothing else is new.
      const now = await run(blocks({ anew: [2, 5, 9, 14] }), 'Block nu'); const d = await modelDiff.diff(now.id, { datasetId: was.id });
      assert.deepEqual([d.remade, d.counts.onlyHere, d.counts.onlyThere, d.counts.changed, d.anew], [null, 0, 0, 0, { sure: 4, unsure: 0, unmeasured: 0 }], JSON.stringify(d.renewed));
      assert.ok(d.renewed.every((e) => e.sure && e.why === 'place' && e.guid.replace('1Ny', '1Ga') === e.guidThere && e.idThere > 0), 'each with its own: ' + JSON.stringify(d.renewed));
      // One moved, one higher where it stood: unsure, and said with what differs.
      const other = await run(blocks({ anew: [2, 5, 9], move: { 5: 700 }, high: { 9: 600 } }), 'Block flyttade'); const e = await modelDiff.diff(other.id, { datasetId: was.id });
      assert.deepEqual([e.counts.onlyHere, e.counts.onlyThere, e.counts.changed, e.anew], [0, 0, 2, { sure: 1, unsure: 2, unmeasured: 0 }], JSON.stringify([e.renewed, e.changed]));
      assert.deepEqual(e.changed.map((x) => [x.guid.slice(-3), x.unsure, x.fields.map((f) => f.name)]).sort(), [['005', true, ['placering']], ['009', true, ['form']]]);
      // Two alike that both moved: nobody can say which is which.
      const mixed = await run(blocks({ anew: [2, 3], move: { 2: 700, 3: 700 } }), 'Block f\u00f6rv\u00e4xlade'); const f = await modelDiff.diff(mixed.id, { datasetId: was.id });
      assert.deepEqual([f.counts.onlyHere, f.counts.onlyThere, f.anew.sure + f.anew.unsure], [2, 2, 0]);
      // The panel, the table and the sentences.
      const words = D.require('data/diff-words'); const table = words.rows(e).rows.map((r) => r[0]);
      assert.deepEqual([table.filter((x) => x === t('compare.anew.sure')).length, table.filter((x) => x === t('compare.anew.unsure')).length], [1, 2]); assert.ok(words.sentences(e, { name: 'nu' }).includes(t('compare.anew.said', { sure: '1', unsure: '2' })));
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, other, { preview: () => {} }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = was.id; await panel.run();
      const part = (k) => /** @type {any} */ (panel.el.querySelector(`[data-compare-anew="1,2"] [data-compare-anew-part="${k}"]`));
      assert.ok(part('unsure').details.open && !part('sure').details.open && part('unsure').textContent.includes(t('compare.anew.why.moved')), panel.el.textContent); assert.equal(panel.el.querySelector('[data-compare-changed]').textContent.split(t('compare.anew.mark')).length, 3, 'marked among the changed');
      panel.destroy(); panel.el.remove(); panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, now, { preview: () => {} }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = was.id; await panel.run();
      // How far the measuring has come is told, and Avbryt ends the comparison with the panel as it was before.
      const told = []; await modelDiff.diff(other.id, { datasetId: was.id }, { onProgress: (p) => { if (p.phase === 'measures') told.push([p.done, p.total]); } });
      assert.ok(told.length && told[told.length - 1][0] === told[told.length - 1][1] && told.every((x) => x[0] <= x[1]), JSON.stringify(told));
      const going = panel.run(); const stop = /** @type {any} */ (panel.el.querySelector('[data-compare-stop] button')); assert.ok(stop, 'a button to stop it'); stop.click(); await going;
      assert.deepEqual([panel.state.busy, panel.state.result, panel.state.error, !!panel.el.querySelector('[data-compare-stop]')], [false, null, '', false]);
      await panel.run();
      assert.ok(panel.el.textContent.includes(t('compare.same.anew')) && panel.el.querySelector('[data-compare-csv]') && !panel.el.querySelector('[data-compare-changes]'), 'nothing to draw, the list can be saved');
      return 'ok';
    } finally { if (panel) { panel.destroy(); panel.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('model compare: the core\'s compare_versions and the app pair the same file alike, with the same words, also when Python is on (P-2921)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai'], () => resolve(null))).catch(reject); });
    const made = []; const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m.id; };
    const ops = D.require('data/ifc-ops'); const seen = [];
    const house = fixtures.ifcText({ walls: 2 }); const again = house.replace(/0Dataspatium/g, '1Remadeguid1').replace('IFCCARTESIANPOINT((5000.,0.,0.))', 'IFCCARTESIANPOINT((5000.,250.,0.))');
    try {
      const was = await run(blocks(), 'Par f\u00f6re'); const old = await run(house, 'Hus f\u00f6re');
      for (const [then, text, why] of [[was, blocks({ anew: [2, 5, 9, 14], move: { 5: 700 }, high: { 9: 600 } }), ['moved', 'place', 'shape']], [was, blocks({ anew: [2, 3], move: { 2: 700, 3: 700 } }), []], [old, again, ['name', 'tag']]]) {
        const now = await run(text, 'Par nu');
        const said = await ops.coreRead('compare_versions', [then, now], {});
        const core = [].concat(said.replaced.map((x) => [x.new, x.old, true, x.why]), (said.replaced_unsure || []).map((x) => [x.new, x.old, false, x.why])).sort();
        const told = (d) => d.renewed.map((e) => [e.guid, e.guidThere, e.sure, e.why]).sort();
        const own = await modelDiff.diff(now, { datasetId: then });
        assert.deepEqual(told(own), core, 'the app\'s own rules');
        assert.deepEqual(Array.from(new Set(core.map((x) => x[3]))).sort(), why); seen.push(core.length);
      }
      return seen.join(', ') + ' pairs';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 300000);

  test('model compare: what the server pairs under another GlobalId is told as the app\'s own pairs, and an unsure one is never said to be no difference (P-2921)', async (assert) => {
    const { engine } = await datasets.ensureOpen(a.id); const [one, two] = diff.changed.concat(diff.onlyHere).slice(0, 2); const of = (guid, e) => ({ guid, type: e.typ, name: e.namn, storey: e.vaning });
    const got = await modelDiff.fromServer(engine, { added: [of('N1', one), of('N2', two)], removed: [of(one.guid, one), of(two.guid, two)], changed: [], same: 3, replaced: [{ old: one.guid, new: 'N1' }], replaced_unsure: [{ old: two.guid, new: 'N2', why: 'shape', shared: 0.8 }], undrawn: 2 }, 'S', { server: true });
    assert.deepEqual(got.renewed.map((e) => [e.guid, e.guidThere, e.sure, e.why, e.id > 0]), [[two.guid, 'N2', false, 'shape', true], [one.guid, 'N1', true, 'place', true]]);
    assert.deepEqual([got.anew, got.counts], [{ sure: 1, unsure: 1, unmeasured: 2 }, { here: 5, there: 5, onlyHere: 0, onlyThere: 0, changed: 0 }]);
    assert.equal(modelDiff.within(got, new Set([two.id])).anew.unsure, 1);
  });

  test('model compare: a server\'s comparison of versions in different units counts only what moved, and a door says which wall it is in (P-1885, P-1908)', async (assert) => {
    const { engine } = await datasets.ensureOpen(a.id); const all = Array.from((await modelDiff.elementsOf(engine)).entries()).map(([guid, e]) => ({ guid, typ: String(e.fields.typ), namn: String(e.fields.namn || '') })); const walls = all.filter((e) => e.typ === 'IfcWall'); const door = all.find((e) => e.typ === 'IfcDoor') || walls[1];
    const at = (x, u) => [[1, 0, 0, x / u], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]; const row = (e, x, y, more) => Object.assign({ guid: e.guid, type: e.typ, name: e.namn, storey: 'Plan 1', attributes: [{ path: 'ObjectPlacement', old: at(x, 1), new: at(y, 0.001) }] }, more);
    const got = await modelDiff.fromServer(engine, { by: 'guid', unit_scale: { a: 1, b: 0.001 }, added: [], removed: [], same: 2, changed: [row(walls[0], 5, 5), row(door, 5, 4, { host: walls[0].guid, moved: { vector: [-1, 0, 0], distance: 1, turned: 0 } })] }, 'S', { server: true }, {}, 'm');
    assert.deepEqual(got.changed.map((e) => [e.guid, e.hostName, e.fields]), [[door.guid, `IfcWall ${walls[0].namn}`.trim(), [{ name: 'placering', here: '5.000, 0.000, 0.000', there: '4.000, 0.000, 0.000', by: '1.000, 0.000, 0.000' }]]]); assert.deepEqual([got.counts.changed, got.counts.here], [1, 4], 'the one that stands where it stood is the same');
  });

  test('model compare: two versions are paired by surface when the files write a shape otherwise, layers by name, and the last choice is left open (P-1938)', async (assert) => {
    const pairs = D.require('data/diff-pairs'); const at = (x) => [x, 0, 0, 1, 0, 0, 0, 0, 1];
    const of = (guid, o = {}) => Object.assign({ guid, id: Number(guid.slice(1)), typ: 'IfcCourse', name: '', tag: '', mark: guid, place: at(0) }, o);
    const box = (l, w, from, to) => ({ lo: [0, 0, from], hi: [l, w, to], area: 2 * (l * w + (l + w) * (to - from)), volume: l * w * (to - from) });
    const sizes = { a1: box(100, 8, 0, 1), a2: box(100, 8, 1, 1.1), b1: box(100, 8, 0, 1), b2: box(100, 8, 1, 1.12), b3: box(100, 8, 1.12, 1.3) };
    const measure = async (A, B) => ({ here: new Map(A.map((x) => [x.id, sizes[x.guid]])), there: new Map(B.map((x) => [x.id, sizes[x.guid]])) });
    const got = await pairs.pair([of('a1'), of('a2', { name: 'Slitlager' })], [of('b1'), of('b2', { name: 'Slitlager' }), of('b3', { name: 'Bindlager' })], measure);
    assert.deepEqual(got.pairs, [{ here: 'a1', there: 'b1', sure: true, why: 'place' }, { here: 'a2', there: 'b2', sure: false, why: 'shape' }]);
    const alike = await pairs.pair([of('a1', { mark: 'm' }), of('a2', { mark: 'm' })], [of('b1', { mark: 'm' }), of('b2', { mark: 'm' })], null); assert.deepEqual(alike.pairs, [], 'two in one place');
    const twins = await pairs.pair([of('a1', { mark: 'm', tag: 'T' }), of('a2', { mark: 'm' })], [of('b1', { mark: 'm' }), of('b2', { mark: 'm', tag: 'T' })], null); assert.deepEqual(twins.pairs.map((x) => [x.here, x.there, x.sure, x.why]), [['a1', 'b2', true, 'place'], ['a2', 'b1', true, 'place']], 'the Tag tells one, and the other is the last one left');
    const named = await pairs.pair([of('a1', { name: 'V', mark: undefined }), of('a2', { name: 'V', typ: 'IfcWall' })], [of('b1', { name: 'V', mark: undefined }), of('b2', { name: 'V', typ: 'IfcWall' })], null, true); assert.deepEqual(named.pairs.map((x) => [x.sure, x.why]), [[true, 'name'], [false, 'name']], 'a name alone says less of what has a shape');
    assert.deepEqual((await pairs.pair([of('a1', { mark: 'm' })], [of('b1', { mark: 'm', place: at(3000) })], null)).pairs, [], 'too far off to be the same');
    const many = (p, n) => Array.from({ length: n }, (_x, i) => of(p + (i + 1), { mark: 'm', place: at(i * 2) })); const t0 = performance.now(); const all = await pairs.pair(many('a', 20000), many('b', 20000), null);
    assert.equal(all.pairs.length, 20000); return Math.round(performance.now() - t0) + ' ms for 20 000';
  }, 30000);

  test('model compare: a new export with new GlobalIds is matched on Tag and name, and a moved wall says where it went (UL-124)', async (assert) => {
    const text = fixtures.ifcText({ walls: 2 }).replace(/0Dataspatium/g, '1Remadeguid1').replace('IFCCARTESIANPOINT((5000.,0.,0.))', 'IFCCARTESIANPOINT((5000.,250.,0.))');
    const c = await importer.run(new File([text], 'testhus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Jämför C');
    try {
      const d = await modelDiff.diff(a.id, { datasetId: c.id });
      assert.ok(d.remade, 'no GlobalId in common: a new export');
      assert.equal(d.remade.matched, 0);
      assert.ok(d.remade.tag >= 5, 'the walls and the slab by their Tag: ' + JSON.stringify(d.remade));
      assert.ok(d.remade.name >= 4, 'the site, building and storeys by name: ' + JSON.stringify(d.remade));
      assert.equal(d.counts.onlyHere + d.counts.onlyThere, 0, 'nothing taken for new or deleted');
      // Each new GlobalId stands in one place, Samma del, nytt id, and only what differs otherwise is among the changed (G663).
      assert.ok(d.renewed.filter((e) => e.why !== 'place').length === d.remade.tag + d.remade.name && d.renewed.every((e) => e.sure && ['tag', 'name', 'place'].includes(e.why) && e.guidThere.startsWith('1Remadeguid1')), JSON.stringify(d.renewed));
      assert.ok(d.counts.changed === 1 && !d.changed.some((e) => e.fields.some((f) => f.name === 'GlobalId')), JSON.stringify(d.changed));
      const moved = d.changed.filter((e) => e.fields.some((f) => f.name === 'placering'));
      assert.deepEqual(moved.map((e) => e.namn), ['Vägg 1.2'], 'the wall moved 250 mm');
      const f = moved[0].fields.find((x) => x.name === 'placering');
      assert.deepEqual([f.here, f.there], ['5.000, 0.000, 0.000', '5.000, 0.250, 0.000'], 'in metres');
      assert.ok(!d.changed.some((e) => e.fields.some((x) => x.name === 'riktning')), 'nothing turned');
      assert.equal(diff.remade, null, 'the versions above share their GlobalIds');
      // Two models with no GlobalId in common are told of in words that hold for another model too (P-1560).
      const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, a, { preview: () => {} }); document.body.appendChild(panel.el);
      try {
        await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = c.id; await panel.run();
        const said = panel.el.querySelector('[data-compare-remade]').textContent;
        assert.ok(/^0 element har samma GlobalId/.test(said) && /eller en annan modell/.test(said), said);
        const anew = /** @type {any} */ (panel.el.querySelector('[data-compare-anew] [data-compare-anew-part="sure"]'));
        assert.ok(anew && anew.querySelectorAll('.dm-collapsible-body > ul > li').length === d.renewed.length && anew.textContent.includes(t('compare.anew.why.tag')), panel.el.textContent);
        assert.ok(!panel.el.querySelector('[data-compare-common]'));
        const own = Array.from(panel.el.querySelectorAll('[data-compare-changed] > ul > li')).map((x) => x.textContent);
        assert.ok(own.length === 1 && own[0].includes('Vägg 1.2') && own[0].includes('0.250') && !own[0].includes('1Remadeguid1'), own.join(' | '));
      } finally { panel.destroy(); panel.el.remove(); }
      const since = D.require('ui/bearbeta/changed-since');
      const own = moved[0].id;
      assert.deepEqual([d.ids.added, d.ids.moved, d.ids.changed], [[], [own], []], 'every element by what happened to it; a new GlobalId alone is no change');
      assert.deepEqual([since.idsOf(d, { moved: true }), since.idsOf(d, { added: true, changed: true })], [[own], []], 'Välj ändrat sedan marks the kinds chosen (P-544)');
      const marked = [];
      const done = since.open({ datasetId: a.id, mark: (ids) => { marked.push(ids); } });
      const dialog = await waitFor(() => document.querySelector('[data-changed-since]'), 5000, 'the dialog');
      const version = /** @type {any} */ (dialog.querySelector('[data-changed-since-version]'));
      version.value = c.id; version.dispatchEvent(new Event('change'));
      const added = /** @type {HTMLInputElement} */ (dialog.querySelector('[data-changed-since-kind="added"]')); added.checked = false; added.dispatchEvent(new Event('change'));
      /** @type {any} */ (dialog.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
      assert.deepEqual([await done, marked], [[own], [[own]]], 'the wall moved since the other model is marked');
      return JSON.stringify(d.remade);
    } finally { await datasets.remove(c.id).catch(() => {}); }
  }, 30000);

  test('model compare: with nothing to compare with, a version is saved from the panel (G298)', async (assert) => {
    const overlays = D.require('ui/overlays'); const modelDiff = D.require('data/model-diff'); const prompt = overlays.dialog.prompt; const choices = modelDiff.choices;
    const c = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Ensam modell');
    modelDiff.choices = async (id) => (await choices(id)).filter((x) => x.snapshot);
    overlays.dialog.prompt = async (_text, o) => o.value;
    const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, c, { preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      const save = await waitFor(() => panel.el.querySelector('[data-compare-save] button'), 5000, 'the button'); assert.ok(panel.el.querySelector('[data-compare-versions]'));
      save.click();
      await waitFor(() => panel.state.choices.length === 1 && panel.el.querySelector('[data-compare-with]'), 10000, 'the saved version to compare with');
      return 'ok';
    } finally { overlays.dialog.prompt = prompt; modelDiff.choices = choices; panel.destroy(); panel.el.remove(); await datasets.remove(c.id); }
  }, 30000);

  test('model compare: the panel lists the differences, colours the model, draws the other version and marks the elements', async (assert) => {
    const previews = [];
    const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, a, { preview: (p) => { previews.push(p); } });
    document.body.appendChild(panel.el);
    try {
      await waitFor(() => panel.state.choices.length, 3000, 'the choices loaded');
      // The section around it has the heading; the choice and its button stand on one line (P-1560).
      assert.ok(!Array.from(panel.el.querySelectorAll('strong, h4, h5')).some((x) => x.textContent === t('compare.title')), 'the heading is not said again');
      await waitFor(() => panel.el.querySelector('[data-compare-run] button') && panel.el.querySelector('[data-compare-with] select'), 3000, 'the choice and its button');
      const [field, go] = ['[data-compare-with] select', '[data-compare-run] button'].map((x) => { const r = panel.el.querySelector(x).getBoundingClientRect(); return (r.top + r.bottom) / 2; });
      assert.ok(Math.abs(field - go) < 4, `on one line: ${field} and ${go}`);
      panel.state.choice = b.id;
      await panel.run();
      assert.ok(panel.el.querySelector('[data-compare-counts]') && panel.el.querySelector('[data-compare-counts]').textContent.includes('Jämför B'), 'the counts name the other version');
      assert.equal(panel.el.querySelectorAll('[data-compare-only-there] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 2);
      assert.equal(panel.el.querySelectorAll('[data-compare-only-here] > ul > li').length, 1, 'the slab only here');
      assert.ok(panel.el.querySelector('[data-compare-changed]').textContent.includes('EI30'), 'the changed property shown');
      assert.ok(previews[0] && !previews[0].bytes && previews[0].colors.length === 2, 'green and yellow on this version');
      assert.deepEqual(previews[0].colors.map((g) => g.ids.length), [1, 2], 'the slab green, the changed walls yellow');
      await panel.toggleOther();
      const other = previews[previews.length - 1];
      assert.ok(other.bytes && other.bytes.byteLength === diff.other.bytes.byteLength && other.colors.length === 2, 'the other version drawn with red and yellow');
      assert.deepEqual(other.colors.map((g) => g.ids.length), [1, 2], 'the other slab red, the changed walls yellow');
      await panel.toggleOther();
      assert.ok(!previews[previews.length - 1].bytes, 'back to this version');
      // Visa ändringarna: B (the other) as the start, what A removed red, changed yellow, and A's slab drawn in green from this model.
      await panel.showChanges();
      const ch = previews[previews.length - 1];
      assert.ok(ch.bytes && ch.bytes.byteLength === diff.other.bytes.byteLength, 'the version the changes start from drawn');
      assert.deepEqual(ch.colors.map((g) => g.ids.length), [1, 2], 'its slab A removed red, the changed walls yellow');
      assert.ok(ch.overlay && ch.overlay.bytes === null && ch.overlay.groups.length === 1 && ch.overlay.groups[0].ids.length === 1, 'A\'s slab drawn in from this model');
      assert.equal(panel.el.querySelector('[data-compare-changes]').getAttribute('data-compare-changes'), 'there');
      assert.equal(panel.el.querySelector('[data-compare-hint]').getAttribute('data-compare-hint'), 'changes');
      // Borttaget, Ändrat and Tillagt each on and off, in any combination (FU-3671).
      assert.deepEqual(Array.from(panel.el.querySelectorAll('[data-compare-kinds] [data-compare-kind]')).map((x) => [x.getAttribute('data-compare-kind'), x.getAttribute('pressed')]),
        [['removed', 'true'], ['changed', 'true'], ['added', 'true']], 'the three kinds, all shown');
      assert.deepEqual(ch.diff && [ch.diff.from, ch.diff.removed.length, ch.diff.changed.length, ch.diff.added.length], ['there', 1, 2, 1], 'the changes for the other views');
      /** @type {HTMLElement} */ (panel.el.querySelector('[data-compare-kind="removed"] button')).click();
      await waitFor(() => previews[previews.length - 1] !== ch, 3000, 'removed off');
      let k = previews[previews.length - 1];
      assert.deepEqual([k.colors.map((g) => g.ids.length), k.overlay.groups.length], [[2], 1], 'only the changed yellow and the added green');
      await panel.showKind('added', false);
      k = previews[previews.length - 1];
      assert.deepEqual([k.colors.map((g) => g.ids.length), k.overlay.groups.length], [[2], 0], 'only the changed');
      assert.equal(panel.el.querySelector('[data-compare-kind="added"]').getAttribute('pressed'), 'false');
      await panel.showKind('removed', true); await panel.showKind('added', true);
      const before = previews[previews.length - 1];
      /** @type {any} */ (panel.el.querySelector('[data-compare-changes-swap] button') || panel.el.querySelector('[data-compare-changes-swap]')).click();
      await waitFor(() => previews[previews.length - 1] !== before, 3000, 'the other way');
      const back = previews[previews.length - 1];
      assert.ok(!back.bytes && back.overlay.bytes && back.overlay.groups[0].ids.length === 1, 'this version, with B\'s slab drawn in from the other');
      await panel.showChanges(false);
      assert.ok(!previews[previews.length - 1].bytes && !previews[previews.length - 1].overlay, 'and this version as before');
      selection.clear();
      await panel.mark();
      await waitFor(() => selection.get(), 3000, 'the selection');
      assert.equal(selection.get().rowids.length, 3, 'the slab and the changed walls marked'); assert.equal(selection.get().label, t('compare.selection.label'));
      panel.destroy();
      assert.equal(previews[previews.length - 1], null, 'the preview ends with the panel');
    } finally { panel.el.remove(); }
    return 'ok';
  }, 20000);

  /** The fixture with one body higher, one written elsewhere in its own numbers, one with a hole, one room higher and one the same body as an outline. */
  function reshaped(text) {
    const solid = /IFCEXTRUDEDAREASOLID\((#\d+),(#\d+),(#\d+),(\d+)\.\)/g; const all = Array.from(text.matchAll(solid)); const more = []; let id = 90000;
    const add = (x) => { more.push(`#${++id}=${x};`); return '#' + id; };
    const walls = Array.from(text.matchAll(/#(\d+)=IFCWALL\('[^']*',(#\d+),'[^']*',[^,]*,[^,]*,(#\d+),(#\d+)/g)); const shape = (/#(\d+)=IFCSHAPEREPRESENTATION\((#\d+),/.exec(text) || [])[2];
    let n = -1;
    const out = text.replace(solid, (m, profile, pos, dir, h) => {
      n++;
      if (n === 0 || n === 3) return m.replace(h + '.', '2600.');
      if (n === 1) return `IFCEXTRUDEDAREASOLID(${profile},${add(`IFCAXIS2PLACEMENT3D(${add('IFCCARTESIANPOINT((0.,250.,0.))')},$,$)`)},${dir},${h}.)`;
      if (n === 5) { const pts = [[-2000, -100], [2000, -100], [2000, 100], [-2000, 100]].map((p) => add(`IFCCARTESIANPOINT((${p[0]}.,${p[1]}.))`)); return `IFCEXTRUDEDAREASOLID(${add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${pts.concat(pts[0]).join(',')}))`)})`)},${pos},${dir},${h}.000)`; }
      return m;
    });
    const [hole, own] = [all[4], walls[2]];
    const body = add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,600.,400.)`)},${hole[2]},${hole[3]},1000.)`);
    const opening = add(`IFCOPENINGELEMENT('1Haletgenomvaggen00001',$,'Hål',$,$,${own[3]},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${shape},'Body','SweptSolid',(${body}))`)}))`)},$,.OPENING.)`);
    add(`IFCRELVOIDSELEMENT('1Haletgenomvaggen00002',$,$,$,#${own[1]},${opening})`);
    return out.replace(/ENDSEC;\s*END-ISO/, more.join('\n') + '\n$&');
  }

  for (const schema of ['IFC4', 'IFC2X3']) test('model compare: a new height and a hole are changed shapes, a body moved in the file\'s own numbers is a move, and the same body written otherwise is no change (' + schema + ', P-1829)', async (assert) => {
    const made = []; const said = (text) => text.replace("FILE_SCHEMA(('IFC4'))", `FILE_SCHEMA(('${schema}'))`);
    try {
      const text = fixtures.ifcText({ walls: 2, spaces: true });
      const now = await importer.run(new File([said(reshaped(text))], 'form.ifc'), { format: 'model' }, null, 'Form nu ' + schema); made.push(now.id);
      const was = await importer.run(new File([said(text)], 'form.ifc'), { format: 'model' }, null, 'Form förut ' + schema); made.push(was.id);
      const d = await modelDiff.diff(now.id, { datasetId: was.id });
      const fieldsOf = (name) => { const e = d.changed.find((x) => x.namn === name || x.typ === name); return e ? e.fields.map((f) => f.name) : null; };
      const told = JSON.stringify(d.changed.map((e) => [e.typ, e.namn, e.fields])) + JSON.stringify(d.shapes);
      assert.deepEqual([fieldsOf('Vägg 1.1'), fieldsOf('Vägg 1.2'), fieldsOf('Vägg 2.1'), fieldsOf('Vägg 2.2'), fieldsOf('IfcSpace')], [['form'], ['placering'], ['form'], null, ['form']], told);
      assert.deepEqual([d.shapes.looked, d.shapes.changed, d.shapes.unsure], [5, 3, 0], told);
      const form = d.changed.find((e) => e.namn === 'Vägg 1.1').fields[0]; const move = d.changed.find((e) => e.namn === 'Vägg 1.2').fields[0]; const hole = d.changed.find((e) => e.namn === 'Vägg 2.1').fields[0];
      assert.ok(form.here.startsWith('4 × 0,2 × 2,6 m') && form.there.startsWith('4 × 0,2 × 2,5 m'), form.there + ' → ' + form.here);
      assert.equal(move.by, '0.000, 0.250, 0.000'); assert.ok(hole.here.includes('1,88') && hole.there.includes('2 m³'), hole.there + ' → ' + hole.here);
      assert.deepEqual([d.ids.shape.length, d.ids.moved.length, d.ids.changed.length], [3, 1, 3], 'Välj ändrat sedan knows them too');
      // Only the elements chosen (P-1832).
      const idOf = (name) => d.changed.find((e) => e.namn === name).id;
      const few = await modelDiff.diff(now.id, { datasetId: was.id }, { only: new Set([idOf('Vägg 1.1')]) });
      assert.deepEqual([few.only, few.counts, few.changed.map((e) => e.namn)], [1, { here: 1, there: 1, onlyHere: 0, onlyThere: 0, changed: 1 }, ['Vägg 1.1']]);
      if (schema !== 'IFC4') return told;
      // In the panel: the switch, the table and the sentences (P-1830).
      selection.clear();
      const files = D.require('platform/files'); const real = files.download; const saved = []; files.download = (blob, name) => { saved.push([blob, name]); };
      const own = Object.getOwnPropertyDescriptor(navigator, 'clipboard'); const copied = []; let marked = /** @type {number[]} */ ([]);
      const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, now, { marked: () => marked, preview: () => {} }); document.body.appendChild(panel.el);
      try {
        await waitFor(() => panel.state.choices.length && panel.el.querySelector('[data-compare-only-chosen]'), 3000, 'the choices');
        const only = () => /** @type {HTMLInputElement} */ (panel.el.querySelector('[data-compare-only-chosen]'));
        assert.ok(only().disabled, 'nothing is chosen in the model');
        // What is marked in the view is chosen too, when no selection is made of the rows (G333).
        marked = [idOf('Vägg 1.1')]; panel.followChosen(); assert.ok(!only().disabled, 'one is marked');
        only().click(); panel.state.choice = was.id; await panel.run();
        assert.equal(panel.el.querySelector('[data-compare-only]').getAttribute('data-compare-only'), '1');
        only().click(); marked = []; panel.followChosen(); assert.ok(only().disabled, 'and none again');
        await selection.setFromWhere(now.id, `id in (${idOf('Vägg 1.1')}, ${idOf('Vägg 1.2')})`, [], 'Två');
        await waitFor(() => !only().disabled, 3000, 'the switch when two are chosen');
        only().click(); panel.state.choice = was.id; await panel.run();
        assert.equal(panel.el.querySelector('[data-compare-only]').getAttribute('data-compare-only'), '2');
        assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 2, 'the two chosen');
        only().click(); await panel.run();
        assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 4); assert.ok(!panel.el.querySelector('[data-compare-only]'));
        /** @type {HTMLElement} */ (panel.el.querySelector('[data-compare-csv] button')).click();
        await waitFor(() => saved.length, 10000, 'the table');
        const csv = (await saved[0][0].text()).split(/\r?\n/).filter(Boolean);
        assert.ok(saved[0][1].endsWith('.csv') && csv.length === 5 && csv[0].split(';').length === 8, csv.join('\n'));
        assert.ok(csv.some((l) => l.includes('Vägg 1.1') && l.includes('Form') && l.includes('2,6 m')), csv.join('\n'));
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: (x) => { copied.push(x); return Promise.resolve(); } }, configurable: true });
        const text2 = await panel.copyText();
        assert.ok(copied[0] === text2 && text2.split('\n').length === 5 && /Vägg 1\.1.*2,6 m/.test(text2), text2);
      } finally { files.download = real; if (own) Object.defineProperty(navigator, 'clipboard', own); else delete /** @type {any} */ (navigator).clipboard; panel.destroy(); panel.el.remove(); selection.clear(); }
      return told;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  /** The first wall made a whole of two parts, with an opening on the whole that lies `x` mm along it. */
  function parted(text, x) {
    const more = []; let id = 95000; const add = (s) => { more.push(`#${++id}=${s};`); return '#' + id; };
    const wall = /#(\d+)=IFCWALL\('[^']*',(#\d+),'[^']*',[^,]*,[^,]*,(#\d+),(#\d+)/.exec(text); const body = (/=IFCSHAPEREPRESENTATION\((#\d+),/.exec(text) || [])[1];
    const place = (at, to) => add(`IFCLOCALPLACEMENT(${to},${add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((${at.map((v) => v.toFixed(1)).join(',')}))`)},$,$)`)})`);
    const box = (l, w, h) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${l}.,${w}.)`)},$,${add('IFCDIRECTION((0.,0.,1.))')},${h}.)`)}))`)}))`);
    const part = (n, y) => add(`IFCBUILDINGELEMENTPART('1Delavvaggen000000000${n}',$,'Skikt ${n}',$,$,${place([0, y, 0], wall[3])},${box(4000, 100, 2700)},$,.USERDEFINED.)`);
    const parts = [part(1, -50), part(2, 50)]; add(`IFCRELAGGREGATES('1Delavvaggen0000000003',$,$,$,#${wall[1]},(${parts.join(',')}))`);
    const hole = add(`IFCOPENINGELEMENT('1Delavvaggen0000000004',$,'Hål',$,$,${place([x, 0, 500], wall[3])},${box(600, 400, 1000)},$,.OPENING.)`); add(`IFCRELVOIDSELEMENT('1Delavvaggen0000000005',$,$,$,#${wall[1]},${hole})`);
    return text.replace(wall[0], wall[0].replace(/#\d+$/, '$')).replace(/ENDSEC;\s*END-ISO/, more.join('\n') + '\n$&');
  }

  test('model compare: an opening moved in a whole is a new shape of the parts it cuts, in both engines (P-1842)', async (assert) => {
    const made = []; const text = fixtures.ifcText({ walls: 2 });
    try {
      const now = await importer.run(new File([parted(text, 300)], 'delar.ifc'), { format: 'model' }, null, 'Delar nu'); made.push(now.id);
      const was = await importer.run(new File([parted(text, 0)], 'delar.ifc'), { format: 'model' }, null, 'Delar förut'); made.push(was.id);
      const ifc = await D.ensure(['draw'], () => D.require('engines/ifc')); const before = await ifc.engine(); const told = [];
      try {
        for (const engine of ['web-ifc', 'ifclite']) {
          await ifc.setEngine(engine); const d = await modelDiff.diff(now.id, { datasetId: was.id });
          const parts = d.changed.filter((e) => /^Skikt/.test(e.namn)); told.push(`${engine}: ${JSON.stringify([d.shapes.looked, parts.map((e) => [e.namn, e.fields.map((f) => f.name)])])}`);
          assert.equal(d.shapes.looked >= 2, true, told.join(' ')); assert.ok(!d.changed.some((e) => e.namn === 'Vägg 1.2'), 'the other wall is as it was');
          if (engine === 'ifclite') assert.deepEqual(parts.map((e) => e.fields.map((f) => f.name)), [['form'], ['form']], told.join(' '));
        }
      } finally { await ifc.setEngine(before); }
      return told.join(' ');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('model compare: what has only the shared change has its own colour and its own button, apart from what changed by itself (P-1842)', async (assert) => {
    const made = []; const text = fixtures.ifcText({ walls: 6 }); let n = 0; const previews = [];
    const moved = text.replace(/IFCCARTESIANPOINT\(\(0\.,0\.,0\.\)\)/g, (m) => (++n === 2 ? 'IFCCARTESIANPOINT((500.,0.,0.))' : m)).replace("'Vägg 1.2'", "'Vägg med eget namn'");
    let panel = null;
    try {
      const now = await importer.run(new File([moved], 'flytt.ifc'), { format: 'model' }, null, 'Flyttad'); made.push(now.id);
      const was = await importer.run(new File([text], 'flytt.ifc'), { format: 'model' }, null, 'Oflyttad'); made.push(was.id);
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, now, { preview: (p) => { previews.push(p); } }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = was.id; await panel.run(); const r = panel.state.result;
      assert.ok(r.common.length === 1 && r.common[0].name === 'placering' && !r.server, JSON.stringify(r.common));
      const last = () => previews[previews.length - 1]; const of = (p, kind) => (p.colors.find((g) => g.kind === kind) || { ids: [], color: '' });
      assert.deepEqual([of(last(), 'changed').ids, of(last(), 'shared').ids.length], [[r.changed.find((e) => e.namn === 'Vägg med eget namn').id], r.changed.length - 1], 'the renamed wall apart');
      assert.ok(of(last(), 'shared').color && of(last(), 'shared').color !== of(last(), 'changed').color, 'a colour of its own');
      assert.ok(panel.el.querySelector('[data-compare-hint-shared]') && !panel.el.querySelector('[data-compare-shapes-server]'), 'said in words, and nothing of a server');
      await panel.showChanges(); assert.deepEqual([last().diff.changed.length, last().diff.shared.length], [1, r.changed.length - 1]);
      const button = () => panel.el.querySelector('[data-compare-kind="shared"]'); assert.ok(button().textContent.includes(String(r.changed.length - 1)));
      await panel.showKind('shared', false); assert.deepEqual([of(last(), 'changed').ids.length, of(last(), 'shared').ids.length, button().getAttribute('pressed')], [1, 0, 'false'], 'put aside, so that what changed by itself stands out');
      return 'ok';
    } finally { if (panel) { panel.destroy(); panel.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('model compare: Visa ändringarna in Bearbeta draws the other version with this one\'s new slab drawn into it in 3D (FU-3670)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === a.id), 5000, 'dataset');
      shell.store.set({ selectedId: a.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      // A toast stands left of the open inspector, so that it never covers its buttons (Ändra, B-168).
      const toast = D.require('ui/overlays').toast.show('Prov', { timeout: 0 });
      const right = root.querySelector('.dm-shell[data-right="open"] > .dm-right');
      if (right) assert.ok(toast.getBoundingClientRect().right <= right.getBoundingClientRect().left, 'the toast is left of the inspector');
      toast.remove();
      /** @type {HTMLElement} */ (root.querySelector('[data-model-compare-toggle] button') || root.querySelector('[data-model-compare-toggle]')).click();
      const panel = await waitFor(() => root.querySelector('[data-compare-panel] [data-compare-with]') && root.querySelector('[data-compare-panel]'), 8000, 'the panel');
      const sel = /** @type {any} */ (panel.querySelector('[data-compare-with]'));
      sel.value = b.id; sel.dispatchEvent(new Event('change', { bubbles: true }));
      /** @type {HTMLElement} */ (panel.querySelector('[data-compare-run] button') || panel.querySelector('[data-compare-run]')).click();
      const changes = await waitFor(() => { const p = root.querySelector('[data-compare-panel]'); const x = p && p.querySelector('[data-compare-changes]'); return x && !x.hasAttribute('disabled') ? x : null; }, 15000, 'Visa ändringarna');
      /** @type {HTMLElement} */ (changes.querySelector('button') || changes).click();
      const canvas = await waitFor(() => { const c = root.querySelector('.dm-model-host canvas[data-model-overlay]'); return c; }, 30000, 'the slab drawn in');
      assert.equal(canvas.getAttribute('data-model-overlay'), '1', 'the slab only in A, drawn into B');
      assert.equal(root.querySelector('[data-compare-changes]').getAttribute('data-compare-changes'), 'there', 'from the other version');
      assert.ok(Number(canvas.getAttribute('data-model-colored')) > 0, 'the changed walls yellow in the other version');
      // The other way: this version, with its slab red (the other version removed it) and the changed walls yellow.
      /** @type {HTMLElement} */ (root.querySelector('[data-compare-changes-swap] button') || root.querySelector('[data-compare-changes-swap]')).click();
      await waitFor(() => root.querySelector('[data-compare-changes="here"]'), 30000, 'this version again');
      // B's slab, which this version does not have, is drawn in green from B's file.
      const own = await waitFor(() => { const c = root.querySelector('.dm-model-host canvas[data-model-overlay="1"]'); return c && Number(c.getAttribute('data-model-colored')) > 0 ? c : null; }, 30000, 'the colours on this version');
      assert.ok(own, 'red and yellow on this version, and the other\'s slab drawn in');
      /** @type {HTMLElement} */ (root.querySelector('[data-compare-changes-swap] button') || root.querySelector('[data-compare-changes-swap]')).click();
      await waitFor(() => root.querySelector('[data-compare-changes="there"]') && root.querySelector('.dm-model-host canvas[data-model-overlay]'), 30000, 'back the first way');
      // The same changes in 2D: the plan of the version they start from coloured, what was added drawn in.
      const t2 = D.require('ui/i18n').t;
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[role="tab"]')).find((x) => x.textContent.trim() === t2('model.tab.2d'))).click();
      const map = await waitFor(() => root.querySelector('.dm-model-plan-map[data-plan-diff]'), 30000, 'the changes in 2D');
      assert.ok(map, 'the plan shows the changes');
      // And in Tabell: a first column Ändring names this version's changed walls and its added slab, each with its colour.
      const ch = shell.store.get().compareChanges;
      assert.deepEqual(ch && [ch.datasetId, ch.from, Object.values(ch.kinds).sort()], [a.id, 'there', ['added', 'changed', 'changed']], 'the changes for the other views');
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[role="tab"]')).find((x) => x.textContent.trim() === t2('bearbeta.tab.table'))).click();
      await waitFor(() => root.querySelector('dm-table .dm-td[data-tone="ok"]'), 15000, 'the added slab in the table');
      assert.equal(root.querySelectorAll('dm-table .dm-td[data-tone="warn"]').length, 2, 'the two changed walls');
      const firstCells = Array.from(root.querySelectorAll('dm-table .dm-tr')).map((r) => r.querySelector('.dm-td[role="gridcell"]')).filter(Boolean);
      assert.ok(firstCells.length && firstCells.every((c) => !c.classList.contains('dm-null')), 'an element with no change has a blank cell, not one that says empty');
      assert.ok(Array.from(root.querySelectorAll('dm-table [role="columnheader"]')).some((x) => x.textContent.includes(t2('compare.column'))), 'the column Ändring');
      /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[role="tab"]')).find((x) => x.textContent.trim() === t2('bearbeta.tab.model'))).click();
      await waitFor(() => root.querySelector('.dm-model-host canvas[data-model-overlay]'), 30000, 'back in 3D with the slab drawn in');
      /** @type {HTMLElement} */ (root.querySelector('[data-compare-changes] button') || root.querySelector('[data-compare-changes]')).click();
      await waitFor(() => !root.querySelector('.dm-model-host canvas[data-model-overlay]'), 30000, 'back to this version, nothing drawn in');
      return 'ok';
    } finally { root.remove(); }
  }, 120000);

  test('model compare: what only the other version has stands last in Tabell and under its storey in Struktur, and an added room is drawn in 3D (P-282)', async (assert) => {
    const others = D.require('ui/bearbeta/compare-others');
    const text = fixtures.ifcText({ walls: 2, spaces: true });
    const anew = another(text).replace(/(IFCSLAB|IFCSPACE)\('([^']+)'/g, (_m, cls, g) => `${cls}('1${g.slice(1)}'`);
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const press = (sel) => { const el = /** @type {any} */ (root.querySelector(sel)); (el.querySelector('button') || el).click(); };
    const tab = (key) => /** @type {any} */ (Array.from(root.querySelectorAll('[role="tab"]')).find((x) => x.textContent.trim() === t(key))).click();
    try {
      const here = await importer.run(new File([text], 'rum.ifc'), { format: 'model' }, null, 'Rum här'); made.push(here.id);
      const there = await importer.run(new File([anew], 'rum.ifc'), { format: 'model' }, null, 'Rum där'); made.push(there.id);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === there.id), 5000, 'datasets');
      shell.store.set({ selectedId: here.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      press('[data-model-compare-toggle]');
      const sel = /** @type {any} */ (await waitFor(() => root.querySelector('[data-compare-panel] [data-compare-with]'), 8000, 'the panel'));
      sel.value = there.id; sel.dispatchEvent(new Event('change', { bubbles: true }));
      press('[data-compare-run]');
      await waitFor(() => { const x = root.querySelector('[data-compare-changes]'); return x && !x.hasAttribute('disabled') ? x : null; }, 15000, 'Visa ändringarna');
      press('[data-compare-changes]');
      // The slab and the two rooms only here, drawn into the other version: the rooms' shapes are read apart.
      await waitFor(() => root.querySelector('.dm-model-host canvas[data-model-overlay="3"]'), 30000, 'the slab and the rooms drawn in');
      const ch = () => shell.store.get().compareChanges;
      assert.deepEqual([ch().from, ch().others.map((e) => e.kind).sort(), ch().drawn.others.map((e) => e.kind).sort()], ['there', ['removed', 'removed', 'removed'], ['added', 'added', 'added']], 'what each version lacks');
      const gone = Object.values(ch().drawn.kinds).filter((k) => k === 'removed').length;
      assert.equal(gone, 3, 'the removed in the ids of the version drawn');
      // Struktur of the version drawn: its own removed elements marked, and what was added under the storey it stood in.
      if (root.querySelector('.dm-shell').getAttribute('data-left') === 'closed') press('[data-panel-toggle="left"]');
      const section = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'Struktur in the object panel'));
      if (!section.details.open) section.querySelector('summary').click();
      const rows = () => Array.from(root.querySelectorAll('[data-model-structure-tree] [data-compare-other]'));
      const search = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-structure-search]'), 30000, 'the structures read'));
      search.value = 'IfcSlab'; (search.control || search).dispatchEvent(new Event('input', { bubbles: true }));
      const row = await waitFor(() => rows().find((r) => r.getAttribute('data-compare-change') === 'added' && /Bjälklag/.test(r.textContent || '')), 30000, 'the added slab in Struktur');
      assert.ok(row.textContent.includes(t('compare.kind.label.added')), 'with its badge');
      const before = shell.store.get().selection;
      /** @type {any} */ (row.querySelector('.dm-tree-main') || row).click();
      assert.equal(shell.store.get().selection, before, 'pressing it aims the view and chooses nothing');
      // Tabell of this version: the removed last, neither counted nor edited, and its search narrows them.
      tab('bearbeta.tab.table');
      const table = /** @type {any} */ (await waitFor(() => { const x = /** @type {any} */ (root.querySelector('dm-table')); return x && x.rowCount === here.rowCount + 3 ? x : null; }, 15000, 'the rows after the model\'s own'));
      const go = await waitFor(() => root.querySelector('dm-table [data-table-stop] button'), 5000, 'Visa dem');
      assert.ok(table.querySelector('.dm-table-foot').textContent.includes(t('compare.others.note', { n: 3 })), 'said in the foot');
      go.click();
      const last = await waitFor(() => table.querySelector('.dm-tr[data-readonly]'), 5000, 'their rows');
      assert.equal(last.querySelector('.dm-td[data-tone]').getAttribute('data-tone'), 'error', 'removed, in its colour');
      table.startEdit(here.rowCount, 1);
      assert.ok(!table.editing, 'not edited');
      assert.equal(await datasets.count(here.id, {}), here.rowCount, 'nothing of them in the dataset');
      const cols = await datasets.columns(here.id);
      assert.equal(others.rowsOf(ch(), here.id, cols, ['ifcslab']).length, 1, 'narrowed by the search');
      assert.equal(others.rowsOf(ch(), there.id, cols).length, 0, 'only for the dataset compared');
      return 'ok';
    } finally { root.remove(); for (const id of made) await datasets.remove(id); }
  }, 120000);

  test('model compare: the server\'s change set of the fetched version and its diff against another version are sources, and a whole-file version has no change set', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const CDE = 'dataspatium-asset://tests/compare-cde';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    let downloads = 0;
    const set = { change_set_id: 't-9', base: { document_id: 'doc-1', version_index: 1 }, proposed_by: 'anna', approved_by: 'bo', changes: [{ step_id: 170, attribute: 'NominalValue', op: 'set', old: { type: 'IfcLabel', value: 'EI60' }, new: { type: 'IfcLabel', value: 'EI90' } }, { guid: '1Xezbq735AdBO_4DerG66G', path: 'ObjectPlacement.RelativePlacement.Location', attribute: 'Coordinates', op: 'set', old: [0, 0, 0], new: [0, 0, 100], copy: true }] };
    D.net.virtual('tests/compare-cde/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: 1, version_number: '1' }, { document_id: 'doc-1', version_index: 2, version_number: '2' }, { document_id: 'doc-1', version_index: 3, version_number: '3' }] }));
      // Version 3's file, fetched when its changes are first drawn (B's file: its slab is the one the server says was added).
      if (path === '/documents/1.0/documents/doc-1/versions/3/download') { downloads++; return Promise.resolve({ kind: 'binary', data: diff.other.bytes.slice().buffer }); }
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/3') return Promise.resolve(json({ a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 3 }, added: [{ guid: diff.onlyThere[0].guid, type: 'IfcSlab', name: 'Platta ny', storey: 'Plan 1' }], removed: [{ guid: diff.onlyHere[0].guid, type: 'IfcSlab', name: 'Platta', storey: 'Plan 1' }], changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, storey: 'Plan 2', attributes: [{ path: 'Pset_WallCommon.FireRating', old: 'EI60', new: 'EI30' }, { path: 'ObjectPlacement', old: [[1, 0, 0, 2500], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], new: [[0, -1, 0, 2500], [1, 0, 0, 0], [0, 0, 1, 500], [0, 0, 0, 1]] }, { path: 'Container', old: { guid: 'StoreyA000000000000000' }, new: { guid: 'StoreyB000000000000000' } }] }], same: 7, truncated: false }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-changes') return Promise.resolve(json(set));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const source = (versionIndex) => ({ kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-1', versionIndex } });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(2) }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-load]'), 3000, 'the server block');
      // The model view draws the panel again when the model becomes another version of the document (adopted, updated).
      const versionOf = D.require('ui/bearbeta/model-compare').versionOf;
      assert.deepEqual([panel.version, versionOf({ source: source(3) }), versionOf(a)], ['doc-1@2', 'doc-1@3', ''], 'the version the panel stands on');
      await panel.loadServer();
      const result = panel.el.querySelector('[data-compare-server-result]');
      assert.ok(result && result.getAttribute('data-compare-server-result') === '2', 'two changes');
      assert.ok(result.textContent.includes('anna') && result.textContent.includes('bo') && result.textContent.includes('t-9'), 'who proposed and approved, and the topic: ' + result.textContent);
      const items = result.querySelectorAll('li');
      assert.ok(items[0].textContent.includes('#170 NominalValue') && items[0].textContent.includes('EI60 (IfcLabel)') && items[0].textContent.includes('EI90'), 'a typed value by step id: ' + items[0].textContent);
      assert.ok(items[1].textContent.includes('1Xezbq735AdBO_4DerG66G/ObjectPlacement.RelativePlacement.Location Coordinates') && items[1].textContent.includes('0, 0, 100') && items[1].textContent.includes('(copy)'), 'a copy by guid and path: ' + items[1].textContent);
      assert.ok(panel.el.querySelector('[data-compare-server-mark]'), 'the mark button');
      // The server's diff of the fetched version against another version of the document, in the panel's own lists and colours.
      const previews = [];
      panel.destroy(); panel.el.remove();
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(2) }), { preview: (p) => { previews.push(p); } });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.serverError, '', 'the versions came');
      assert.deepEqual(panel.state.choices.filter((c) => c.server).map((c) => c.server), [3, 1], 'the other versions, newest first');
      assert.equal(panel.state.choice, 'server:3', 'the newest chosen');
      await panel.run();
      assert.equal(panel.state.error, '');
      const counts = panel.el.querySelector('[data-compare-counts]');
      assert.ok(counts && counts.textContent.includes(t('compare.server.version', { n: '3' })) && counts.textContent.includes('9'), 'the counts from the server (removed + changed + same here, added + changed + same there): ' + counts.textContent);
      assert.equal(panel.el.querySelectorAll('[data-compare-only-there] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-only-here] > ul > li').length, 1); assert.equal(panel.el.querySelectorAll('[data-compare-changed] > ul > li').length, 1);
      const changedText = panel.el.querySelector('[data-compare-changed]').textContent;
      assert.ok(changedText.includes('EI30') && changedText.includes('StoreyB000000000000000') && changedText.includes(t('compare.name.placering')) && changedText.includes(t('compare.name.riktning')) && changedText.includes('2.500, 0.000, 0.500') && changedText.includes('90°') && !changedText.includes('[['), 'the attributes in words: ' + changedText);
      assert.ok(panel.state.result.onlyHere[0].id > 0 && panel.state.result.changed[0].id > 0 && panel.state.result.onlyThere[0].id === 0, 'ids of this file by GlobalId, none for the other');
      assert.ok(!panel.el.querySelector('[data-compare-only-there]').textContent.includes('#0'), 'an element with no id here is listed without one');
      assert.ok(previews[0] && !previews[0].bytes && previews[0].colors.length === 2, 'green and yellow on this version');
      assert.equal(downloads, 0, 'the other version\'s file is not fetched with the diff');
      // Visa ändringarna fetches version 3's file from the server, finds its elements by GlobalId and draws the changes from it.
      const button = /** @type {any} */ (panel.el.querySelector('[data-compare-changes]'));
      assert.ok(button && !button.disabled, 'the changes can be drawn from the server\'s file');
      await panel.showChanges(true);
      assert.equal(panel.state.error, '', 'fetched');
      assert.equal(downloads, 1, 'one download');
      const p = previews[previews.length - 1];
      assert.ok(p && p.bytes && p.bytes.byteLength === diff.other.bytes.byteLength, 'version 3 drawn: the changes start from it');
      assert.equal(panel.state.result.onlyThere[0].id, diff.onlyThere[0].id, 'the added slab\'s id in version 3\'s file');
      const red = p.colors.find((g) => g.ids.includes(diff.onlyThere[0].id));
      assert.ok(red, 'in red: what this version removed of version 3 (its slab)');
      assert.ok(p.overlay && p.overlay.groups[0].ids.includes(panel.state.result.onlyHere[0].id), 'and this version\'s slab drawn into it');
      await panel.showChanges(false); await panel.showChanges(true);
      assert.equal(downloads, 1, 'fetched once');
      panel.destroy(); panel.el.remove();
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source: source(3) }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await panel.loadServer();
      assert.ok(panel.el.querySelector('[data-compare-server-none]') && !panel.el.querySelector('[data-compare-server-result]'), 'a whole-file version has no change set');
      assert.equal(panel.state.serverError, '', 'and that is not an error');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: the server\'s diff by STEP id names the instances under each element, apart from the unplaced and the shared, and by GlobalId none', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const i18n = D.require('ui/i18n');
    const CDE = 'dataspatium-asset://tests/compare-step';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const removedIds = Array.from({ length: 15 }, (_, i) => 1201 + i);
    const byStep = { a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 3 }, by: 'step',
      added: [{ guid: '0NewSlab00000000000000', type: 'IfcSlab', name: 'Platta ny', storey: 'Plan 1', step_ids: [3001, 3002] }],
      removed: [{ guid: diff.onlyHere[0].guid, type: 'IfcSlab', name: 'Platta', storey: 'Plan 1', step_ids_removed: removedIds, step_ids_removed_count: 40 }],
      // A point moved in the wall's profile: its own paths are the same, an instance under it changed.
      changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, storey: 'Plan 2', attributes: [], step_ids: [1105], step_ids_removed: [1104] }],
      unplaced: [{ step_id: 5, type: 'IfcOwnerHistory', side: 'b', change: 'changed' }],
      shared: [{ step_id: 9, type: 'IfcSurfaceStyle', side: 'b', change: 'changed', objects: 340 }, { step_id: 'x', type: 'IfcBad', side: 'a', change: 'added' }], shared_count: 12000,
      dangling: [{ side: 'a', step_id: 1201, entity: 'IfcSlab', guid: diff.onlyHere[0].guid, attribute: 'ObjectPlacement', missing: 77 }, { side: 'b', step_id: 40, entity: 'IfcPropertySet', guid: null, attribute: null, missing: 41 }], dangling_count: 1200,
      same: 7, truncated: false };
    const byGuid = { a: { document_id: 'doc-1', version_index: 2 }, b: { document_id: 'doc-1', version_index: 1 }, by: 'guid', added: [], removed: [], changed: [{ guid: diff.changed[0].guid, type: 'IfcWall', name: diff.changed[0].namn, attributes: [{ path: 'Name', old: 'a', new: 'b' }], step_ids: [1105] }], unplaced: [{ step_id: 5, type: 'IfcOwnerHistory', side: 'b', change: 'changed' }], same: 9 };
    D.net.virtual('tests/compare-step/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [{ document_id: 'doc-1', version_index: 1, version_number: '1' }, { document_id: 'doc-1', version_index: 2, version_number: '2' }, { document_id: 'doc-1', version_index: 3, version_number: '3' }] }));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/3') return Promise.resolve(json(byStep));
      if (path === '/documents/1.0/documents/doc-1/versions/2/ifc-diff/1') return Promise.resolve(json(byGuid));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    const source = { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-1', versionIndex: 2 } };
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.choice, 'server:3');
      await panel.run();
      assert.equal(panel.state.error, '');
      const by = panel.el.querySelector('[data-compare-by]');
      assert.ok(by && by.getAttribute('data-compare-by') === 'step' && by.textContent === t('compare.by.step'), 'compared by STEP id, in words');
      // The server reads how the shapes are written, not the shapes: said in the panel and in the sentences (P-1841).
      assert.equal(panel.el.querySelector('[data-compare-shapes-server]').textContent, t('compare.shapes.server')); assert.ok(!panel.el.querySelector('[data-compare-shapes-none]'));
      assert.ok(D.require('data/diff-words').sentences(panel.state.result, { name: 'Huset' }).includes(t('compare.shapes.server')), 'in what is copied too');
      const here = panel.el.querySelector('[data-compare-only-here] [data-compare-steps="here"]');
      assert.ok(here && here.textContent.includes('#1201, #1202') && here.textContent.includes('#1212') && !here.textContent.includes('#1213'), 'the removed instances in this file, the first twelve: ' + (here && here.textContent));
      assert.ok(here.textContent.includes(t('compare.more', { n: i18n.formatNumber(28) })), 'and how many more the server counted');
      const there = panel.el.querySelector('[data-compare-only-there] [data-compare-steps="there"]');
      assert.ok(there && there.textContent.includes('#3001, #3002') && !there.textContent.includes('…'), 'the added instances in the other file: ' + (there && there.textContent));
      const changed = panel.el.querySelector('[data-compare-changed]');
      assert.ok(here.textContent.startsWith(t('compare.steps.here', { ids: '#' })) && there.textContent.startsWith(t('compare.steps.there', { ids: '#' })), 'an instance in one version only is not told as changed (P-3095)');
      assert.ok(changed.querySelector('[data-compare-steps-only]'), 'an element where only instances under it changed says so');
      assert.ok(changed.querySelector('[data-compare-steps="there"]').textContent.includes('#1105') && changed.querySelector('[data-compare-steps="here"]').textContent.includes('#1104'), 'with the instances on both sides');
      assert.ok(panel.state.result.changed[0].id > 0, 'and it is coloured like any changed element');
      const shared = panel.el.querySelector('[data-compare-shared]');
      assert.ok(shared && shared.getAttribute('data-compare-shared') === '12000', 'the shared instances with the server\'s count');
      assert.equal(shared.querySelectorAll('li').length, 1, 'an instance without a STEP id is left out');
      assert.ok(shared.textContent.includes(t('compare.instance.objects', { id: '#9', type: 'IfcSurfaceStyle', change: t('compare.change.changed'), n: i18n.formatNumber(340) })), 'in words: ' + shared.textContent);
      assert.ok(shared.textContent.includes(t('compare.more', { n: i18n.formatNumber(11999) })), 'and how many more');
      const unplaced = panel.el.querySelector('[data-compare-unplaced]');
      assert.ok(unplaced && unplaced.getAttribute('data-compare-unplaced') === '1' && unplaced.textContent.includes('#5 IfcOwnerHistory'), 'the instances no object reaches');
      // References to instances the files lack are told, each with its file, class, attribute and what is missing (P-530).
      const broken = panel.el.querySelector('[data-compare-dangling]');
      assert.ok(broken && broken.getAttribute('data-compare-dangling') === '1200' && broken.textContent.includes(t('compare.dangling.hint')), 'the count the server gives');
      const refs = Array.from(broken.querySelectorAll('li')).map((x) => x.textContent);
      assert.equal(refs[0], t('compare.dangling.attribute', { type: 'IfcSlab', id: '#1201', guid: ' ' + diff.onlyHere[0].guid, attribute: 'ObjectPlacement', missing: '#77', side: t('compare.side.a') }));
      assert.equal(refs[1], t('compare.dangling.line', { type: 'IfcPropertySet', id: '#40', guid: '', missing: '#41', side: t('compare.side.b') }));
      // Against a re-export: by GlobalId, and no STEP ids even when the answer has some.
      panel.state.choice = 'server:1';
      await panel.run();
      const guid = panel.el.querySelector('[data-compare-by]');
      assert.ok(guid && guid.getAttribute('data-compare-by') === 'guid' && guid.textContent === t('compare.by.guid'), 'compared by GlobalId, in words');
      assert.ok(!panel.el.querySelector('[data-compare-steps]') && !panel.el.querySelector('[data-compare-shared]') && !panel.el.querySelector('[data-compare-unplaced]') && !panel.el.querySelector('[data-compare-dangling]'), 'no STEP ids, no unplaced, no shared and nothing broken');
      assert.ok(panel.el.querySelector('[data-compare-changed]').textContent.includes('Name'), 'the attributes as before');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: Gå tillbaka hit on an older version of the server\'s document asks first, posts it on the version this copy came from, says when someone got there first, and changes nothing here (F199 b)', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const overlays = D.require('ui/overlays');
    const http = D.require('api/http');
    const CDE = 'dataspatium-asset://tests/revert-cde';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const world = { answer: 201, posts: [] };
    D.net.virtual('tests/revert-cde/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '0.4.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 }, revert: { enabled: true } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: (world.answer === 412 ? [4, 3, 2, 1] : [1, 2, 3]).map((n) => ({ document_id: 'doc-r', version_index: n, version_number: String(n) })) }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      if (path === '/documents/1.0/documents/doc-r/revert') {
        if (world.answer === 412) return Promise.resolve(json({ code: 'version_conflict', message: 'version 4 exists' }, 412));
        return Promise.resolve(json({ document_id: 'doc-r', version_index: 4, version_number: '1' }, 201));
      }
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const realRequest = http.request;
    http.request = (req) => { if (/\/revert$/.test(String(req.url))) world.posts.push({ method: req.method, body: JSON.parse(String(req.body)) }); return realRequest(req); };
    const realConfirm = overlays.dialog.confirm;
    const asked = [];
    let yes = false;
    overlays.dialog.confirm = async (text) => { asked.push(text); return yes; };
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const before = await datasets.version(a.id);
      const ds = Object.assign({}, a, { source: { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-r', versionIndex: 3 } } });
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, ds, { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      assert.ok(!panel.el.querySelector('[data-compare-revert]'), 'nothing to go back to before the versions are read');
      await panel.loadServerVersions();
      assert.equal(panel.state.canRevert, true, 'the server announces revert');
      assert.equal(panel.el.querySelector('[data-compare-revert]').getAttribute('data-compare-revert'), '2', 'the newest other version chosen');
      panel.state.choice = 'server:1';
      const sel = /** @type {any} */ (panel.el.querySelector('[data-compare-with]'));
      sel.value = 'server:1'; sel.dispatchEvent(new Event('change'));
      assert.equal(panel.el.querySelector('[data-compare-revert]').getAttribute('data-compare-revert'), '1', 'the button follows the choice');
      // No: nothing is sent.
      assert.equal(await panel.revertTo(), false);
      assert.ok(asked[0] && asked[0].includes('1') && asked[0].includes('3'), 'the question names the version and the base: ' + asked[0]);
      assert.equal(world.posts.length, 0, 'nothing sent without a yes');
      // Yes: the revert on the version this copy came from.
      yes = true;
      assert.equal(await panel.revertTo(), true);
      assert.deepEqual(world.posts[0], { method: 'POST', body: { version_index: 1, base_version_index: 3, message: t('compare.revert.message', { n: '1' }) } }, 'the version, the base and the message');
      const after = panel.el.querySelector('[data-compare-reverted]');
      assert.ok(after && after.getAttribute('data-compare-reverted') === '4' && after.textContent.includes(t('compare.revert.after', { n: '1', to: '4' })), 'the new version told by its index, not the label the server copies from the older one (FU-3687): ' + after.textContent);
      assert.equal(await datasets.version(a.id), before, 'the dataset here is as before');
      // Someone got there first: 412 says so.
      world.answer = 412;
      assert.equal(await panel.revertTo(), false);
      assert.equal(panel.state.serverError, t('compare.revert.conflict', { base: '3' }), '412 in words');
      // ... and the latest version a button away, so that the person can take it here and go back from it (gap 57).
      const take = panel.el.querySelector('[data-compare-adopt]');
      assert.ok(take && take.getAttribute('data-compare-adopt') === '4' && take.textContent.includes(t('cde.adopt.version', { n: '4' })), 'Byt till version 4 offered: ' + (take && take.outerHTML));
      const realAdopt = opencde.adoptStored;
      const adopted = [];
      opencde.adoptStored = async (c, id, v) => { adopted.push([id, v.version_index]); };
      try { assert.equal(await panel.adoptLatest(), true); } finally { opencde.adoptStored = realAdopt; }
      assert.deepEqual(adopted, [[a.id, 4]], 'the dataset takes version 4');
      assert.ok(!panel.el.querySelector('[data-compare-adopt]') && !panel.state.serverError, 'the button and the error gone once taken');
      // Whether a server announces it.
      assert.equal(opencde.canRevert({ extensions: {} }), false);
      assert.equal(opencde.canRevert({ extensions: { revert: { enabled: true } } }), true);
    } finally {
      overlays.dialog.confirm = realConfirm;
      http.request = realRequest;
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 30000);

  test('model compare: on a server with revisions the first choice is the last version of the latest published revision before this one, named by its code and status (changed since the last construction issue)', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const families = D.require('api/families/databases');
    const connectors = D.require('api/connectors');
    const CDE = 'dataspatium-asset://tests/compare-revisions';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const json = (data, status) => ({ kind: 'text', data: JSON.stringify(data), status });
    const asked = [];
    const containers = { enabled: true, parts: ['list', 'revisions', 'journal'], states: ['wip', 'shared', 'published'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}' };
    D.net.virtual('tests/compare-revisions/', (url) => {
      const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
      asked.push(path);
      if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', documents: '1.0' }, extensions: { containers, ifc_diff: { enabled: true, url: '/documents/1.0/documents/{document_id}/versions/{version_index}/ifc-diff/{other_index}', max_entries: 10000 } } }));
      if (path === '/documents/1.0/document-versions') return Promise.resolve(json({ versions: [1, 2, 3, 4].map((n) => ({ document_id: 'doc-r', version_index: n, version_number: String(n) })) }));
      // Revision 1 published (versions 1 and 2), revision 2 shared (version 3), revision 3 in WIP with this version, 4.
      if (path === '/documents/1.0/projects/p-1/containers/doc-r/revisions') return Promise.resolve(json([
        { revision_id: 'r1', number: 1, code: 'C01', status: 'A1', state: 'published', version_indexes: [1, 2] },
        { revision_id: 'r2', number: 2, code: 'P02', status: 'S2', state: 'shared', version_indexes: [3] },
        { revision_id: 'r3', number: 3, code: '', status: '', state: 'wip', version_indexes: [4] }]));
      if (path === '/documents/1.0/documents/doc-r/versions/4/ifc-diff/2') return Promise.resolve(json({ a: { document_id: 'doc-r', version_index: 4 }, b: { document_id: 'doc-r', version_index: 2 }, added: [], removed: [], changed: [], same: 9, truncated: false }));
      if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] }));
      if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
      if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
      return Promise.resolve(json({ message: 'Not Found' }, 404));
    });
    const { connector } = await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' });
    let panel = null;
    try {
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      const source = { kind: 'file', cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', documentId: 'doc-r', versionIndex: 4 } };
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, Object.assign({}, a, { source }), { preview: () => {} });
      document.body.appendChild(panel.el);
      await waitFor(() => panel.el.querySelector('[data-compare-server-versions]'), 3000, 'the versions button');
      await panel.loadServerVersions();
      assert.equal(panel.state.serverError, '', 'the versions came');
      const first = panel.state.choices.find((c) => c.versionIndex);
      assert.ok(first && first.versionIndex === 2 && first.label === t('compare.server.revision', { code: 'C01', state: t('places.server.state.published'), status: ', A1', n: '2' }), 'the published revision\'s last version, before the shared one: ' + JSON.stringify(first));
      assert.equal(panel.state.choice, 'server:revision:r1', 'and chosen');
      assert.deepEqual(panel.state.choices.filter((c) => c.server && !c.versionIndex).map((c) => c.server), [3, 2, 1], 'the other versions too');
      await panel.run();
      assert.equal(panel.state.error, '');
      assert.ok(asked.includes('/documents/1.0/documents/doc-r/versions/4/ifc-diff/2'), 'compared with version 2 by the server');
    } finally {
      if (panel) { panel.destroy(); panel.el.remove(); }
      await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id);
    }
    return 'ok';
  }, 20000);

  test('model compare: a zone that has got a member and a description is told, and nothing is said not to be compared (G533, P-2093)', async (assert) => {
    const made = []; const rel = (ids) => `#990002=IFCRELASSIGNSTOGROUP('1Zonrelationen000000002',$,$,$,(${ids.join(',')}),$,#990001);`;
    const with_ = (zone, ids, extra = '') => { const text = fixtures.ifcText({ walls: 2, spaces: true }); const rooms = Array.from(text.matchAll(/#(\d+)=IFCSPACE\(/g), (m) => '#' + m[1]); return text.replace(/ENDSEC;\s*END-ISO/, `${zone}\n${rel(ids(rooms))}\n${extra}$&`); };
    let panel = null;
    try {
      const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
      const now = await run(with_("#990001=IFCZONE('1Zonen0000000000000001',$,'Zon A','Brandcell',$,$);", (r) => r.slice(0, 2), "#990003=IFCGROUP('1Gruppen00000000000003',$,'Urval',$,$);\n"), 'Zoner nu');
      const was = await run(with_("#990001=IFCZONE('1Zonen0000000000000001',$,'Zon A',$,$,$);", (r) => r.slice(0, 1)), 'Zoner f\u00f6re');
      const d = await modelDiff.diff(now.id, { datasetId: was.id });
      assert.equal(d.counts.onlyHere + d.counts.onlyThere + d.counts.changed, 0, 'the elements are the same: ' + JSON.stringify(d.counts));
      assert.deepEqual([d.groups.onlyHere.map((g) => [g.typ, g.namn]), d.groups.onlyThere, d.groups.changed.map((g) => [g.namn, g.fields.map((f) => f.name)])], [[['IfcGroup', 'Urval']], [], [['Zon A', ['beskrivning', 'members.here']]]]);
      const words = D.require('data/diff-words'); const said = words.sentences(d, { name: 'Zoner nu' }); assert.ok(/Zon A/.test(said) && /Urval/.test(said) && /Brandcell/.test(said), said);
      assert.equal(words.rows(d).rows.length, 3, 'the group and the two changes of the zone');
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, now, { preview: () => {} }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = was.id; await panel.run();
      assert.ok(panel.el.querySelector('[data-compare-groups-changed="1"]') && panel.el.querySelector('[data-compare-groups-here="1"]') && !panel.el.querySelector('[data-compare-scope]'), panel.el.textContent);
      assert.ok(panel.el.textContent.includes(t('compare.same.elements')) && !panel.el.textContent.includes(t('compare.same')), 'not called the same');
      return 'ok';
    } finally { if (panel) { panel.destroy(); panel.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  /** A model's text with a property set template, a schedule of three tasks and a cost schedule of two items. @param {any} [o] what differs */
  function planned(o = {}) {
    const text = fixtures.ifcText({ walls: 3 }); const walls = Array.from(text.matchAll(/#(\d+)=IFCWALL\(/g), (m) => '#' + m[1]); const on = (o.on || [0, 1]).map((i) => walls[i]).join(',');
    const task = (n, name, time) => `#99010${n}=IFCTASK('1Uppgift00000000000${n}00',$,'${name}',$,$,'U${n}',$,$,$,.F.,$,#99020${n},.CONSTRUCTION.);\n#99020${n}=IFCTASKTIME($,$,$,$,'P5D','2026-03-0${n}T00:00:00','${time}',$,$,$,$,$,$,$,$,$,$,$,$,$);\n`;
    const records = `#990001=IFCPROPERTYSETTEMPLATE('1Mallen0000000000000001',$,'Dsp_Brand',$,.PSET_OCCURRENCEDRIVEN.,'${o.applies || 'IfcWall,IfcDoor'}',(${(o.props || ['#990002', '#990003']).join(',')}));
#990002=IFCSIMPLEPROPERTYTEMPLATE('1Egenskapen00000000001',$,'Klass',$,.P_ENUMERATEDVALUE.,'IfcLabel',$,#990004,$,$,$,.READWRITE.);
#990003=IFCSIMPLEPROPERTYTEMPLATE('1Egenskapen00000000002',$,'Tid',$,.P_SINGLEVALUE.,'${o.measure || 'IfcLabel'}',$,$,$,$,$,.READWRITE.);
#990004=IFCPROPERTYENUMERATION('Klasser',(${o.values || "IFCLABEL('EI30'),IFCLABEL('EI60')"}),$);
#990100=IFCWORKSCHEDULE('1Tidplanen00000000000001',$,'${o.schedule || 'Huvudtidplan'}',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-03-01T07:30:00',$,.PLANNED.);
${task(1, 'Stomme', o.finish || '2026-03-06T00:00:00')}${task(2, 'Tak', '2026-03-09T00:00:00')}${o.third === false ? '' : task(3, 'Puts', '2026-03-10T00:00:00')}
#990110=IFCRELASSIGNSTOCONTROL('1Relationen0000000000001',$,$,$,(#990101,${(o.nested || ['#990102']).join(',')}${o.third === false ? '' : ',#990103'}),$,#990100);
#990111=IFCRELASSIGNSTOPROCESS('1Relationen0000000000002',$,$,$,(${on}),$,#990101,$);
#990112=IFCRELSEQUENCE('1Relationen0000000000003',$,$,$,#990101,#990102,#990113,.FINISH_START.,$);
#990113=IFCLAGTIME($,$,$,IFCDURATION('${o.lag || 'P1D'}'),.WORKTIME.);
#990300=IFCCOSTSCHEDULE('1Kalkylen000000000000001',$,'Kalkyl',$,$,$,.BUDGET.,$,$,$);
#990301=IFCCOSTITEM('1Posten00000000000000001',$,'Väggar',$,$,'1',$,$,$);
#990302=IFCCOSTITEM('1Posten00000000000000002',$,'Målning',$,$,'1.1',$,(#990310),(#990311));
#990303=IFCCOSTITEM('1Posten00000000000000003',$,'Spackling',$,$,'1.2',$,(#990312),$);
#990310=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(${o.price || '200.'}),$,$,$,$,$,$,$);
#990311=IFCQUANTITYAREA('NetSideArea',$,$,10.,$);
#990312=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(500.),$,$,$,$,$,$,$);
#990320=IFCRELASSIGNSTOCONTROL('1Relationen0000000000004',$,$,$,(#990301),$,#990300);
#990321=IFCRELNESTS('1Relationen0000000000005',$,$,$,#990301,(${(o.items || ['#990302', '#990303']).join(',')}));
#990322=IFCRELASSIGNSTOCONTROL('1Relationen0000000000006',$,$,$,(${on}),$,#990302);
`;
    return text.replace(/ENDSEC;\s*END-ISO/, records + '$&');
  }
  test('model compare: property set templates, work schedules and cost schedules are compared by GlobalId, and a list in another order is no change (P-2093)', async (assert) => {
    const plan = D.require('data/plan-diff'); const { compare } = D.require('data/group-diff'); const enc = new TextEncoder();
    const was = await plan.plansOf(enc.encode(planned()));
    const against = async (text) => { const now = await plan.plansOf(enc.encode(text)); return Object.fromEntries(plan.KINDS.map((k) => [k, compare(now[k], was[k], { strict: true })])); };
    const said = (g) => [g.onlyHere.map((e) => e.namn), g.onlyThere.map((e) => e.namn), g.changed.map((e) => [e.namn, e.fields.map((f) => [f.name, f.there, f.here])])];
    assert.deepEqual([was.templates.size, was.schedules.size, was.costs.size], [3, 4, 4], 'all are read');
    const same = await against(planned({ on: [1, 0], props: ['#990003', '#990002'], applies: 'IfcDoor,IfcWall' }));
    for (const k of plan.KINDS) assert.deepEqual(said(same[k]), [[], [], []], k + ' in another order');
    const d = await against(planned({ on: [0, 2], measure: 'IfcInteger', values: "IFCLABEL('EI30'),IFCLABEL('EI90')", schedule: 'Tidplan 2', finish: '2026-03-07T00:00:00', third: false, lag: 'P2D', price: '250.', items: ['#990303', '#990302'] }));
    assert.deepEqual(said(d.templates), [[], [], [['Klass', [['Enumerators', 'EI30, EI60', 'EI30, EI90']]], ['Tid', [['PrimaryMeasureType', 'IfcLabel', 'IfcInteger']]]]]);
    const times = said(d.schedules);
    assert.deepEqual([times[0], times[1]], [[], ['Puts']]); assert.equal(d.schedules.onlyThere[0].within, 'Huvudtidplan', 'where the removed task lay');
    const of = (list, name) => (list.find((x) => x[0] === name) || [name, []])[1];
    assert.deepEqual(of(times[2], 'Tidplan 2'), [['namn', 'Huvudtidplan', 'Tidplan 2']], 'a new name of the schedule is told of it, not of its tasks');
    assert.deepEqual(of(times[2], 'Stomme').map((f) => f[0]), ['ScheduleFinish', 'assigned.here', 'assigned.there']); assert.deepEqual(of(times[2], 'Stomme')[0].slice(1), ['2026-03-06', '2026-03-07']);
    assert.deepEqual(of(times[2], 'Tak'), [['after.here', null, 'Stomme (FINISH_START P2D WORKTIME)'], ['after.there', 'Stomme (FINISH_START P1D WORKTIME)', null]]);
    const money = said(d.costs)[2]; const amount = (list, name) => (list.find((f) => f[0] === name) || []).slice(1).map((x) => parseFloat(x));
    assert.deepEqual(amount(of(money, 'Kalkyl'), 'Total'), [2500, 3000]); assert.deepEqual(amount(of(money, 'Målning'), 'Cost'), [2000, 2500]); assert.deepEqual(amount(of(money, 'Målning'), 'CostValues'), [200, 250]);
    assert.deepEqual(of(money, 'Väggar'), [['order', 'Målning, Spackling', 'Spackling, Målning']], 'a nesting has an order in IFC'); assert.deepEqual(of(money, 'Spackling'), []);
    return 'ok';
  }, 30000);

  test('model compare: what a group, a task or a cost item leads to is shown from the panel, from the other version too, and calendars, work plans and resources are said not to be compared (P-2098)', async (assert) => {
    const made = []; let panel = null; const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
    const more = (text, extra) => text.replace(/ENDSEC;\s*END-ISO/, extra + '$&'); const calendar = "#990400=IFCWORKCALENDAR('1Kalendern000000000001',$,'Vardagar',$,$,$,$,$,.FIRSTSHIFT.);\n";
    try {
      const now = await run(more(planned({ on: [0, 2] }), calendar + "#990401=IFCLABORRESOURCE('1Resursen0000000000001',$,'Snickare',$,$,$,$,$,$,$,.CARPENTRY.);\n"), 'Kopplat nu'); const was = await run(more(planned({ on: [0, 1], third: false }), calendar + "#990402=IFCWORKSCHEDULE('1Grundplanen0000000001',$,'Grundplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-03-01T00:00:00',$,.BASELINE.);\n"), 'Kopplat f\u00f6re');
      const walls = Array.from(planned().matchAll(/#(\d+)=IFCWALL\(/g), (m) => Number(m[1])); const shown = []; const previews = [];
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, now, { preview: (p) => { previews.push(p); }, select: (ids) => shown.push(ids) }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = was.id; await panel.run(); const r = panel.state.result;
      const task = r.plans.schedules.changed.find((e) => e.namn === 'Stomme'); const of = (name) => task.fields.find((f) => f.name === name);
      assert.deepEqual([of('assigned.here').ids, of('assigned.there').ids], [[walls[2]], [walls[1]]], 'both walls are in this version, whichever side has them assigned');
      assert.deepEqual(r.apart, [{ kind: 'calendars', here: 1, there: 1 }, { kind: 'resources', here: 1, there: 0 }, { kind: 'baselines', here: 0, there: 1 }]);
      const scope = Array.from(panel.el.querySelectorAll('[data-compare-scope="plans"]'), (x) => x.textContent); const count = (kind, here, there) => t('compare.scope.count', { what: t('compare.scope.' + kind), here: String(here), there: String(there) });
      assert.deepEqual(scope, [t('compare.scope.apart', { what: `${count('calendars', 1, 1)}, ${count('resources', 1, 0)}` }), t('compare.scope.baselines')]);
      const said = D.require('data/diff-words').sentences(r, { name: 'Kopplat nu' }); assert.ok(scope.every((x) => said.includes(x)), said);
      const button = () => panel.el.querySelector(`[data-compare-schedules-changed] [data-compare-lead="${walls[1]}"]`); assert.ok(button(), panel.el.innerHTML.slice(0, 3000));
      button().click(); await waitFor(() => shown.length === 1, 3000, 'the wall'); assert.deepEqual(shown[0], [walls[1]]);
      await panel.toggleOther(); assert.ok(panel.state.showOther, 'the other version is drawn'); button().click(); await waitFor(() => shown.length === 2, 5000, 'the wall again');
      assert.ok(!panel.state.showOther && !previews[previews.length - 1].bytes, 'this version is drawn before its element is chosen');
      return 'ok';
    } finally { if (panel) { panel.destroy(); panel.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('model compare: a file read through once gives the same groups and plans as when each is read by itself, with a task and a cost item that are members of a group (P-2184)', async (assert) => {
    const plan = D.require('data/plan-diff'); const { groupsOf } = D.require('data/group-diff');
    const text = planned().replace(/ENDSEC;\s*END-ISO/, "#990500=IFCGROUP('1Gruppen00000000000005',$,'Etapp',$,$);\n#990501=IFCGROUP('1Gruppen00000000000006',$,'Delen',$,$);\n#990502=IFCRELASSIGNSTOGROUP('1Relationen0000000000051',$,$,$,(#990101,#990302,#990501),$,#990500);\n#990503=IFCRELASSIGNSTOPROCESS('1Relationen0000000000052',$,$,$,(#990501),$,#990102,$);\n$&");
    const bytes = new TextEncoder().encode(text); const all = await plan.allOf(bytes); const groups = await groupsOf(bytes); const plans = await plan.plansOf(bytes);
    const flat = (/** @type {any} */ v) => (v instanceof Map ? Array.from(v).map(([k, x]) => [k, flat(x)]) : v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).map(([k, x]) => [k, flat(x)]) : v);
    assert.deepEqual(flat(all.groups), flat(groups)); assert.deepEqual(flat(all.plans), flat(plans)); assert.equal(all.groups.get('1Gruppen00000000000005').lists.members.size, 3, 'the task, the item and the group');
    return 'ok';
  }, 30000);

  test('model compare: IFC2X3 gives a task its dates and an old cost schedule its status in records of their own (P-2093)', async (assert) => {
    const file = (day) => new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;
#1=IFCWORKSCHEDULE('1Tidplanen00000000000001',$,'Plan',$,$,'P1',#5,$,$,$,$,#5,$,.PLANNED.,$);
#2=IFCTASK('1Uppgift0000000000000001',$,'Stomme',$,$,'U1','Pagar',$,.F.,$);
#3=IFCRELASSIGNSTASKS('1Relationen0000000000001',$,$,$,(#2),$,#1,#4);
#4=IFCSCHEDULETIMECONTROL('1Tiden000000000000000001',$,$,$,$,$,$,$,#5,$,$,$,#6,432000.,$,$,$,$,.T.,$,$,$,$);
#5=IFCCALENDARDATE(2,3,2026);\n#6=IFCCALENDARDATE(${day},3,2026);
#7=IFCCOSTSCHEDULE('1Kalkylen000000000000001',$,'Kalkyl',$,$,$,$,$,'Utkast',$,$,'K1',.BUDGET.);\nENDSEC;\nEND-ISO-10303-21;\n`);
    const plan = D.require('data/plan-diff'); const { compare } = D.require('data/group-diff'); const here = await plan.plansOf(file(9)); const there = await plan.plansOf(file(6));
    const f = Array.from(here.schedules.values()).find((e) => e.typ === 'IfcTask').fields;
    assert.deepEqual([f.Status, f.ScheduleStart, f.ScheduleFinish, f.IsCritical], ['Pagar', '2026-03-02', '2026-03-09', t('common.yes')]);
    const cost = Array.from(here.costs.values())[0].fields; assert.deepEqual([cost.Status, cost.Identification, cost.PredefinedType], ['Utkast', 'K1', 'BUDGET']);
    assert.deepEqual(compare(here.schedules, there.schedules, { strict: true }).changed.map((e) => [e.namn, e.fields]), [['Stomme', [{ name: 'ScheduleFinish', here: '2026-03-09', there: '2026-03-06' }]]]);
    return 'ok';
  }, 30000);

  test('model compare: the panel, the table and the sentences tell templates, schedules and costs, and a model without them shows no such heading (P-2093)', async (assert) => {
    const made = []; let panel = null; const run = async (text, name) => { const m = await importer.run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
    const shown = async (ds, ref) => {
      panel = D.require('ui/bearbeta/model-compare').create({ shell: { log: () => {} } }, ds, { preview: () => {} }); document.body.appendChild(panel.el);
      await waitFor(() => panel.state.choices.length, 3000, 'the choices'); panel.state.choice = ref; await panel.run(); return panel.el;
    };
    try {
      const now = await run(planned({ finish: '2026-03-07T00:00:00', price: '250.', measure: 'IfcInteger', third: false }), 'Planer nu'); const was = await run(planned(), 'Planer f\u00f6re');
      let el = await shown(now, was.id); const r = panel.state.result;
      assert.equal(r.counts.onlyHere + r.counts.onlyThere + r.counts.changed, 0, 'the elements are the same: ' + JSON.stringify(r.counts)); assert.ok(r.plans, 'compared');
      for (const x of ['templates-changed', 'schedules-changed', 'schedules-there', 'costs-changed']) assert.ok(el.querySelector(`[data-compare-${x}]`), x + ': ' + el.textContent);
      assert.ok(!el.querySelector('[data-compare-scope]') && !el.querySelector('[data-compare-groups]') && !el.querySelector('[data-compare-templates-here]'), 'nothing said not to be compared, and no empty headings');
      assert.ok(el.textContent.includes(t('compare.same.elements')) && el.textContent.includes(t('compare.name.ScheduleFinish')) && el.textContent.includes('2026-03-07'), el.textContent);
      const words = D.require('data/diff-words'); const said = words.sentences(r, { name: 'Planer nu' }); assert.ok(/Puts \(Huvudtidplan\)/.test(said) && /2026-03-07/.test(said), said);
      assert.ok(words.rows(r).rows.some((x) => x.includes('IfcTask') && x.includes(t('compare.name.ScheduleFinish')) && x.includes('2026-03-06') && x.includes('2026-03-07')), 'a row of the table');
      panel.destroy(); panel.el.remove();
      const bare = await run(fixtures.ifcText({ walls: 2 }), 'Utan nu'); const bare2 = await run(fixtures.ifcText({ walls: 2 }), 'Utan f\u00f6re');
      el = await shown(bare, bare2.id); assert.ok(el.textContent.includes(t('compare.same')), 'the same');
      for (const k of ['groups', 'templates', 'schedules', 'costs', 'scope']) assert.ok(!el.querySelector(`[data-compare-${k}]`), 'no ' + k);
      return 'ok';
    } finally { if (panel) { panel.destroy(); panel.el.remove(); } for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('model compare: in Kontrollera the buttons open Bearbeta with the comparison drawn, and so does \u00d6ppna i Bearbeta (G532)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === a.id), 5000, 'dataset');
      const compared = async () => {
        shell.store.set({ selectedId: a.id }); shell.activate('kontrollera');
        await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model]'), 20000, 'the checks');
        const card = await D.require('tests/open-check').open(root, 'compare');
        const sel = /** @type {any} */ (await waitFor(() => card.querySelector('[data-compare-with]') || (card.matches('[data-compare-with]') && card), 8000, 'the choices')); sel.value = b.id; sel.dispatchEvent(new Event('change', { bubbles: true }));
        press(root.querySelector('.dm-center [data-compare-run]'));
        await waitFor(() => { const x = root.querySelector('.dm-center [data-compare-changes]'); return x && !x.hasAttribute('disabled'); }, 20000, 'the comparison');
      };
      await compared();
      assert.equal(root.querySelector('.dm-center [data-compare-hint]').textContent, t('compare.hint.open'), 'no colours are promised where there is no drawing');
      press(root.querySelector('.dm-center [data-compare-changes]'));
      await waitFor(() => shell.store.get().mode === 'bearbeta', 20000, 'Bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host canvas[data-model-overlay="1"]'), 60000, 'the changes drawn');
      // The panel is drawn again once the 3D view has answered, a moment after the canvas has the changes.
      await waitFor(() => { const x = root.querySelector('.dm-right [data-compare-changes]'); return x && x.getAttribute('data-compare-changes') === 'there'; }, 20000, 'the button that the changes are shown'); assert.ok(shell.store.get().compareChanges, 'for the other views too');
      await compared();
      press(Array.from(root.querySelectorAll('.dm-center dm-button')).find((x) => x.textContent.trim() === t('import.open.bearbeta')));
      await waitFor(() => { const c = root.querySelector('.dm-model-host canvas'); return shell.store.get().mode === 'bearbeta' && c && Number(c.getAttribute('data-model-colored')) > 0 && root.querySelector('.dm-right [data-compare-counts]'); }, 60000, 'the comparison in colour');
      return 'ok';
    } finally { root.remove(); }
  }, 180000);

  test('model compare: cleanup', async () => {
    selection.clear();
    if (a) await datasets.remove(a.id);
    if (b) await datasets.remove(b.id);
    return 'ok';
  });
})();
