// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the clash check over a model and its linked models (P-272, P-409, P-576, P-577; analysis/clash, analysis/clash-review and
 * ui/analysis/clash-panel): two models with map conversions of their own are clashed where the map puts them, as the 3D view draws
 * them, and not in their own coordinates; every file against the others, also inside one file; the coordination matrix, the
 * comparison with the previous run, the approval of a group and its one issue with the elements of both files; and the whole tool in
 * Kontrollera. The files are small and written here. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** @type {string[]} */ const created = [];
  const guid = (n) => ('0Fed' + String(n).padStart(18, '0')).slice(0, 22);

  /**
   * A small IFC4 file in metres with boxes on one storey, and with `map` an IfcMapConversion in EPSG:3006.
   * @param {Array<{cls: string, name: string, n: number, at: number[], size: number[]}>} boxes `n` numbers the GlobalId, `at` the
   *   middle of the box's bottom, `size` its length along x, y and z
   * @param {{project?: number, map?: {e: number, n: number, rot: number, crs?: string}|null, file?: string}} [o]
   */
  function ifcOf(boxes, o = {}) {
    const lines = []; let next = 1;
    const add = (s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
    const r = (v) => { const s = String(Number(v.toFixed(12))); return /[.]/.test(s) ? s : s + '.'; };
    const point = (p) => add(`IFCCARTESIANPOINT((${p.map(r).join(',')}))`);
    const origin = point([0, 0, 0]); const z = add('IFCDIRECTION((0.,0.,1.))'); const x = add('IFCDIRECTION((1.,0.,0.))');
    const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${add(`IFCAXIS2PLACEMENT3D(#${origin},#${z},#${x})`)},$)`);
    if (o.map) {
      const a = o.map.rot * Math.PI / 180;
      const crs = add(`IFCPROJECTEDCRS('${o.map.crs || 'EPSG:3006'}',$,$,$,$,$,$)`);
      add(`IFCMAPCONVERSION(#${ctx},#${crs},${r(o.map.e)},${r(o.map.n)},0.,${r(Math.cos(a))},${r(Math.sin(a))},1.)`);
    }
    const base = o.project || 900;
    const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
    const project = add(`IFCPROJECT('${guid(base)}',$,'Prov',$,$,$,$,(#${ctx}),#${units})`);
    const site = add(`IFCSITE('${guid(base + 1)}',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,$,$,$)`);
    const building = add(`IFCBUILDING('${guid(base + 2)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`);
    const storey = add(`IFCBUILDINGSTOREY('${guid(base + 3)}',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${guid(base + 4)}',$,$,$,#${project},(#${site}))`);
    add(`IFCRELAGGREGATES('${guid(base + 5)}',$,$,$,#${site},(#${building}))`);
    add(`IFCRELAGGREGATES('${guid(base + 6)}',$,$,$,#${building},(#${storey}))`);
    const ids = boxes.map((b) => {
      const place = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${point(b.at)},#${z},#${x})`)})`);
      const flat = add(`IFCAXIS2PLACEMENT2D(#${point([0, 0])},$)`);
      const solid = add(`IFCEXTRUDEDAREASOLID(#${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${flat},${r(b.size[0])},${r(b.size[1])})`)},#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},#${z},${r(b.size[2])})`);
      const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`);
      return add(`${b.cls}('${guid(b.n)}',$,'${b.name}',$,$,#${place},#${shape},$,$)`);
    });
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(base + 7)}',$,$,$,(${ids.map((id) => '#' + id).join(',')}),#${storey})`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", `FILE_NAME('${o.file || 'prov.ifc'}','2026-12-22T12:00:00',(''),(''),'Prov','Prov','');`,
      "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'].concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
  }
  async function model(name, boxes, o) {
    const ds = await D.require('io/import').run(new File([ifcOf(boxes, Object.assign({ file: name + '.ifc' }, o))], name + '.ifc'), { format: 'model' }, null, name);
    created.push(ds.id);
    return ds;
  }
  // The host's wall lies along x at its origin. The structure's file is turned 90 degrees and lies 10 m east on the map: its beam
  // Balk K1 at (0, 10) in its own coordinates goes through the wall, and Balk K2, which does so in the files' own coordinates, is
  // 10 m from it.
  const WALL = { cls: 'IFCWALL', name: 'Vagg A', n: 10, at: [0, 0, 0], size: [5, 0.2, 3] };
  const BEAMS = [{ cls: 'IFCBEAM', name: 'Balk K1', n: 20, at: [0, 10, 1], size: [2, 0.3, 0.4] }, { cls: 'IFCBEAM', name: 'Balk K2', n: 21, at: [0, 0, 1], size: [0.3, 2, 0.4] }];
  const MAP_A = { e: 1000, n: 2000, rot: 0 };
  const MAP_K = { e: 1010, n: 2000, rot: 90 };

  test('clash across files: two models with map conversions of their own are clashed where the map puts them (P-272)', async (assert) => {
    const clash = await D.ensure(['draw'], () => D.require('analysis/clash'));
    const a = await model('Krock A', [WALL], { map: MAP_A });
    const k = await model('Krock K', BEAMS, { map: MAP_K, project: 800 });
    const res = await clash.run({ a: { datasetId: a.id }, b: { datasetId: k.id }, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(res.clashes.map((c) => [c.a.namn, c.b.namn].sort().join(' / ')), ['Balk K1 / Vagg A'], 'the beam that the map puts in the wall, not the one the files\' own coordinates do');
    const p = res.clashes[0].point;
    assert.ok(Math.abs(p[0]) <= 0.151 && Math.abs(p[1]) <= 0.101 && p[2] >= 0.99 && p[2] <= 1.41, 'the point in the host\'s coordinates: ' + p);
    return `${res.pairs} pairs`;
  }, 120000);

  /** The three models of the federated tests: the host's wall, the structure's beams, and pipes without a map conversion. */
  let set = null;
  async function federation() {
    if (set) return set;
    const links = await D.ensure(['draw'], () => D.require('data/model-links'));
    const a = await model('Fed A', [WALL], { map: MAP_A });
    const k = await model('Fed K', BEAMS.concat([{ cls: 'IFCBEAM', name: 'Balk K3', n: 22, at: [0, 0.5, 1.1], size: [2, 0.2, 0.2] }]), { map: MAP_K, project: 800 });
    // Origin to origin with the host: the pipe goes through the wall 2 m from the beam, and has the GlobalId of the structure's Balk K2.
    const v = await model('Fed V', [{ cls: 'IFCBUILDINGELEMENTPROXY', name: 'Ventilationskanal', n: 21, at: [2, 0, 2], size: [0.3, 2, 0.3] }], { project: 700 });
    await links.write(a.id, [k.id, v.id]);
    set = { a, k, v };
    return set;
  }

  test('clash across files: a model and all its linked models, each placed as in 3D, with federated ids, keys by file and doubts said (P-272)', async (assert) => {
    const clash = await D.ensure(['draw'], () => D.require('analysis/clash'));
    const links = D.require('data/model-links'); const fed = D.require('data/federation');
    const { a, k, v } = await federation();
    const placed = await links.placedFiles(a.id);
    assert.deepEqual(placed.map((f) => [f.slot, f.id, f.placed.how, f.placed.why]), [[0, a.id, 'map', ''], [1, k.id, 'map', ''], [2, v.id, 'origin', 'mixed']], 'the 3D view\'s placement');
    const names = (r) => r.clashes.map((c) => [c.a.namn, c.b.namn].sort().join(' / ')).sort();
    const res = await clash.run({ host: a.id, files: [a.id, k.id, v.id], mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(names(res), ['Balk K1 / Vagg A', 'Vagg A / Ventilationskanal'], 'between the files only');
    assert.deepEqual(res.files.map((f) => [f.slot, f.doubt]), [[0, ''], [1, ''], [2, 'mixed']], 'the one without a georeference is uncertain');
    const inside = await clash.run({ host: a.id, files: [a.id, k.id, v.id], within: true, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(names(inside), ['Balk K1 / Vagg A', 'Balk K2 / Balk K3', 'Vagg A / Ventilationskanal'], 'and inside a file when asked');
    const only = await clash.run({ host: a.id, files: [k.id, v.id], mode: 'intersection', tolerance: 0.002 });
    assert.equal(only.clashes.length, 0, 'the files chosen, without the host, still in its coordinates');
    const beam = res.clashes.flatMap((c) => [c.a, c.b]).find((x) => x.namn === 'Balk K1');
    assert.deepEqual([beam.datasetId, beam.fid], [k.id, fed.idOf(1, beam.id)], 'its federated id');
    // The keys: both GlobalIds with their files, the same whichever is A; the files' marks are the IfcProjects' GlobalIds.
    const c = res.clashes.find((x) => [x.a, x.b].includes(beam));
    const key = clash.keyOf(c);
    assert.equal(key, clash.keyOf(Object.assign({}, c, { a: c.b, b: c.a, kind: 'contained' })), 'the same key turned about');
    assert.equal(key, ['clash', 'hard', ...[`${guid(10)}@${guid(900)}`, `${guid(20)}@${guid(800)}`].sort()].join('/'));
    const again = await clash.run({ a: { datasetId: a.id }, b: { datasetId: k.id }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(clash.keyOf(again.clashes[0]), key, 'and in a check of the two alone');
    const own = inside.clashes.find((x) => x.a.datasetId === x.b.datasetId);
    assert.equal(clash.keyOf(own), ['clash', 'hard', ...[own.a.guid, own.b.guid].sort()].join('/'), 'inside a file the key is as before (UL-124)');
    // Two sets of classes, each taken from every file (P-577): the beams against the walls, not the pipe; and a set against all.
    const sets = await clash.run({ host: a.id, files: [a.id, k.id, v.id], sets: { a: ['IfcBeam'], b: ['IfcWall'] }, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual([names(sets), sets.setA, sets.setB], [['Balk K1 / Vagg A'], 3, 1]);
    const pipe = await clash.run({ host: a.id, files: [a.id, k.id, v.id], sets: { a: ['IfcBuildingElementProxy'], b: null }, mode: 'intersection', tolerance: 0.002 });
    assert.deepEqual(names(pipe), ['Vagg A / Ventilationskanal']);
    const signature = D.require('analysis/clash-review').signature;
    assert.ok(new Set([res, sets, pipe].map(signature)).size === 3, 'each a kind of check of its own');
    // The checks per discipline across the files too.
    const types = { [a.id]: ['IfcWall'], [k.id]: ['IfcBeam'], [v.id]: ['IfcBuildingElementProxy'] };
    const matrix = await D.require('analysis/clash-matrix').run({ host: a.id, files: [a.id, k.id, v.id] }, { typesOf: (id) => types[id] });
    assert.deepEqual(matrix.clashes.map((x) => x.check), ['str-arc'], 'the beam in the wall; a proxy is in no check');
    return `${res.pairs} pairs`;
  }, 180000);

  test('clash review: the matrix, the previous run, a pair not checked before or left out now, and the approval (P-409)', async (assert) => {
    const review = await D.ensure(['draw'], () => D.require('analysis/clash-review'));
    const clash = D.require('analysis/clash');
    const { k } = await federation();
    const el = (file, typ, n) => ({ file, datasetId: 'ds-' + file, guid: guid(n), id: n, typ, namn: typ + n });
    const hit = (x, y, depth) => ({ a: x, b: y, kind: 'intersection', depth, distance: null, point: [0, 0, 0], extent: 1 });
    const wall = el('A', 'IfcWall', 1); const beam = el('K', 'IfcBeam', 2); const duct = el('V', 'IfcDuctSegment', 3); const duct2 = el('V', 'IfcDuctSegment', 4);
    const result = (files, clashes, spec = {}) => ({ spec: Object.assign({ files: files.map((f) => 'ds-' + f), mode: 'intersection', tolerance: 0.002 }, spec), files: files.map((f, i) => ({ datasetId: 'ds-' + f, key: f, slot: i, name: f })), clashes });
    // Kept beside a real dataset, so that it goes with it; not the host's, whose own runs the tool's test looks at.
    const first = await review.record(k.id, result(['A', 'K'], [hit(wall, beam, 0.1)]));
    assert.deepEqual([first.since, first.states], [null, ['']], 'nothing to compare the first run with');
    const second = await review.record(k.id, result(['A', 'K', 'V'], [hit(beam, wall, 0.2), hit(wall, duct, 0.05)]));
    assert.ok(second.since, 'compared with the first');
    assert.deepEqual(second.states, ['remaining', ''], 'the same clash turned about remains; the ducts\' file was not checked before');
    const third = await review.record(k.id, result(['A', 'V'], [hit(wall, duct2, 0.05)]));
    assert.deepEqual([third.states, third.resolved.map((c) => c.b.id)], [['new'], [3]], 'the first duct resolved, the second new; the beam\'s file was left out, so it is not resolved');
    const fourth = await review.record(k.id, result(['A', 'K', 'V'], [hit(wall, beam, 0.1), hit(wall, duct2, 0.05)]));
    assert.deepEqual([fourth.states, fourth.resolved.length], [['remaining', 'remaining'], 0], 'and the beam is known when its file is back');
    const other = await review.record(k.id, result(['A', 'K'], [], { tolerance: 0.05 }));
    assert.deepEqual([other.since, other.resolved.length], [null, 0], 'another tolerance is another check: nothing is taken for resolved');
    // Approved per clash: a new one in the group is not.
    const keys = [clash.keyOf(hit(wall, beam, 0.1))];
    const store = D.require('data/clash-store');
    const updated = (await datasets.get(k.id)).updatedAt;
    const row = (depth) => [{ key: keys[0], clash: hit(wall, beam, depth) }];
    await review.approve(k.id, row(0.2), true, { who: 'Provaren', why: 'Balken byts' });
    const kept = { approved: await store.approvals(k.id) };
    assert.deepEqual([kept.approved.get(keys[0]).who, kept.approved.get(keys[0]).why, kept.approved.get(keys[0]).value], ['Provaren', 'Balken byts', '@here2 200mm'], 'with the name and the reason given');
    assert.equal(review.standing(new Map([[keys[0], { value: '@here 100mm' }]]), row(0.2), false).approved.size, 1, 'one given when the depth was measured in another way holds (P-1073)');
    // It holds for a millimetre of rounding and for a depth that someone else measured, not for another depth (P-908).
    const holds = (depth, server) => review.standing(kept.approved, row(depth), server).approved.size;
    assert.deepEqual([holds(0.2005), holds(0.25), holds(0.25, true)], [1, 0, 1]);
    assert.equal(review.standing(kept.approved, row(0.25), false).changed.get(keys[0]).why, 'Balken byts', 'and what was said is told');
    assert.equal((await store.checks(k.id)).length, 2, 'both kinds of check kept');
    assert.equal((await datasets.get(k.id)).updatedAt, updated, 'the model itself has not changed');
    const got = await review.analyse([hit(wall, beam, 0.2), hit(wall, duct, 0.05), hit(duct2, wall, 0.01)], { state: 'new' });
    assert.deepEqual(got.groups.map((g) => [g.head.id, g.rows.length, g.severity]), [[1, 3, 'critical']], 'one group under the wall');
    assert.deepEqual(got.rows.map((r) => review.hasStatus(r, 'open', kept.approved)), [false, true, true], 'the two others are open');
    const by = review.matrix(got.rows, 'discipline', ['str', 'arc', 'hvac', 'ele']);
    assert.deepEqual([by.axis, by.counts.get(review.cellOf('hvac', 'arc')), by.counts.get(review.cellOf('arc', 'str'))], [['str', 'arc', 'hvac'], 2, 1]);
    // By who answers for each: the element's own actor, else the file's party, else none said (P-86).
    const parties = await D.ensure(['model'], () => D.require('data/model-parties'));
    const models = [{ id: 'ds-A', rowCount: 10, model: { parties: [{ organization: 'Arkitekten' }], groups: [{ kind: 'party', name: 'Byggaren', ids: [9] }, { kind: 'system', name: 'S', ids: [1] }] } },
      { id: 'ds-K', rowCount: 5, model: { parties: [], groups: [{ kind: 'party', name: 'Byggaren', ids: [2] }] } }, { id: 'ds-V', rowCount: 4, model: {} }];
    const who = parties.namer(models);
    assert.deepEqual([who('ds-A', 1), who('ds-A', 9), who('ds-K', 2), who('ds-K', 3), who('ds-V', 3)], ['Arkitekten', 'Byggaren', 'Byggaren', '', '']);
    assert.deepEqual([parties.listOf(models), parties.any([models[2]]), parties.any(models)], [[{ name: 'Arkitekten', count: 9 }, { name: 'Byggaren', count: 2 }], false, true]);
    const { whereOf } = D.require('data/model'); const groups = parties.groupsOf(models[0]);
    assert.deepEqual([whereOf({ party: 'Arkitekten' }, false, groups), whereOf({ party: 'Byggaren' }, false, groups), whereOf({ party: 'Ingen' }, false, groups)], [' where (id in (null) or id not in (9))', ' where id in (9)', ' where 0']);
    const led = await review.analyse([hit(wall, beam, 0.2), hit(wall, duct, 0.05), hit(duct2, wall, 0.01)], { party: who });
    const cells = review.matrix(led.rows, 'party', []);
    assert.deepEqual([cells.axis, cells.counts.get(review.cellOf('Arkitekten', 'Byggaren')), cells.counts.get(review.cellOf('', 'Arkitekten'))], [['Arkitekten', 'Byggaren', ''], 1, 2]);
    assert.equal(review.pick(led.rows, { by: 'party', cell: review.cellOf('Byggaren', 'Arkitekten') }).length, 1);
    const files = review.matrix(got.rows, 'file', ['A', 'K', 'V']);
    assert.deepEqual([files.counts.get(review.cellOf('A', 'V')), files.counts.get(review.cellOf('K', 'V'))], [2, undefined]);
    assert.equal(review.pick(got.rows, { by: 'file', cell: review.cellOf('V', 'A') }).length, 2, 'a cell\'s clashes');
    await review.approve(k.id, row(0.2), false);
    assert.equal((await store.approvals(k.id)).size, 0, 'taken back');
    // An earlier run of the same kind that looked at none of these pairs is nothing to compare with (L58).
    await review.record(k.id, result(['A', 'V'], [hit(wall, duct, 0.05)], { tolerance: 0.07 }));
    const apart = await review.record(k.id, result(['A', 'K'], [hit(wall, beam, 0.1)], { tolerance: 0.07 }));
    assert.deepEqual([apart.since, apart.states], [null, ['']], 'neither new nor remaining');
    // One issue for the group: every element, the same guid when the group has another clash.
    const o = { t, scope: 'p/x', colors: { a: 'C0392B', b: '8F5A0B' } };
    const issue = await clash.groupIssue(got.groups[0], o);
    assert.deepEqual(issue.viewpoint.components.selection.map((x) => x.ifc_guid).sort(), [1, 2, 3, 4].map(guid).sort(), 'the elements of all the files');
    const fewer = await review.analyse([hit(wall, duct, 0.05)]);
    assert.equal((await clash.groupIssue(fewer.groups[0], o)).guids.topic, issue.guids.topic, 'the same issue');
    // A long result is worked in slices, and the page stays free between them.
    const many = Array.from({ length: 20000 }, (_x, i) => hit(el('A', 'IfcWall', i % 400), el('V', 'IfcDuctSegment', 1000 + i), (i % 200) / 1000));
    let longest = 0; let last = performance.now(); let going = true;
    const beat = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (going) setTimeout(beat, 0); };
    beat();
    const large = await review.analyse(many);
    going = false;
    assert.deepEqual([large.rows.length, large.groups.length], [20000, 400]);
    return `20000 clashes, at most ${Math.round(longest)} ms at a time`;
  }, 60000);

  test('clash store: the runs and approvals travel in the model\'s file, stay through an undo, meet another copy\'s, and the names are the person\'s choice when it is shared (P-576)', async (assert) => {
    const idb = D.require('platform/storage/idb'); const store = D.require('data/clash-store'); const approvals = D.require('data/approvals');
    const scan = await D.ensure(['share'], () => D.require('data/share-scan'));
    const m = await model('Krock delad', [WALL], { project: 600 });
    // What the first version kept in this browser is taken in, once.
    const old = { a: { file: 'A', datasetId: 'x', guid: guid(1), id: 1, typ: 'IfcWall', namn: 'Vagg 1' }, b: { file: 'K', datasetId: 'y', guid: guid(2), id: 2, typ: 'IfcBeam', namn: 'Balk 19850101-1236' }, kind: 'intersection', depth: 0.1, distance: null, point: [1, 2, 3], extent: 1 };
    const lines = [{ check: 'here;intersection;0.002;', at: '2026-12-22T08:00:00.000Z', pairs: ['A | K'] }, { key: 'clash/hard/1/2', clash: old }, { approved: 'clash/hard/1/2', at: '2026-12-22T09:00:00.000Z' }];
    await idb.saveBlob('ds:' + m.id + ':clash', new TextEncoder().encode(lines.map((x) => JSON.stringify(x)).join('\n')).buffer);
    const run = await store.last(m.id, 'here;intersection;0.002;');
    const c = run.clashes.get('clash/hard/1/2');
    assert.deepEqual([run.pairs, c.a.guid, c.b.namn, c.point, c.depth], [['A | K'], guid(1), 'Balk 19850101-1236', [1, 2, 3], 0.1]);
    assert.equal(await idb.loadBlob('ds:' + m.id + ':clash'), null, 'moved into the model');
    assert.deepEqual((await store.approvals(m.id)).get('clash/hard/1/2'), { at: '2026-12-22T09:00:00.000Z', who: '', why: '', value: '' });
    const before = await datasets.exportBytes(m.id);
    await store.approve(m.id, [{ key: 'clash/hard/1/3' }], true, { who: 'Provaren', why: 'Provaren har mätt; se 19850101-1236. Provarens kopia' });
    assert.ok((await datasets.log(m.id)).some((e) => e.action === 'clash' && !JSON.stringify(e.details).includes('Provaren')), 'the history says how many, not who');
    // Another copy, where the first is taken back later: the latest word counts.
    const other = await datasets.importBytes(before, { name: 'Krock kopia' });
    created.push(other.id);
    assert.ok((await store.last(other.id, 'here;intersection;0.002;')).clashes.size === 1, 'the copy has the run');
    await store.approve(other.id, [{ key: 'clash/hard/1/2' }], false, { who: 'Den andra' });
    await approvals.merge(m.id, await approvals.words(await datasets.ensureOpen(other.id)));
    assert.deepEqual(Array.from((await store.approvals(m.id)).keys()), ['clash/hard/1/3']);
    // An undo brings back the model's file, not the words given since.
    await datasets.replaceBytes(m.id, before, { action: 'undo' });
    assert.deepEqual(Array.from((await store.approvals(m.id)).values()).map((x) => x.who), ['Provaren']);
    // The review: the names are pseudonymised by default, or everything stays behind; the model here keeps them.
    const part = (await scan.inspect(m.id)).parts.find((p) => p.kind === 'clashes');
    assert.deepEqual([part.names.slice().sort(), part.start, part.choices], [['Den andra', 'Provaren'], 'hash', ['keep', 'hash', 'remove']]);
    const text = async (tr) => { const copy = await datasets.importBytes(await scan.copy(m.id, tr), { name: 'kopia' }, { quiet: true }); try { const h = await datasets.ensureOpen(copy.id); return JSON.stringify([await approvals.words(h), (await h.engine.exec('select b_namn from _clash_found'))[0] || null]); } finally { await datasets.remove(copy.id, { quiet: true }); } };
    const hashed = await text({ clashes: 'hash' });
    assert.ok(!/Provaren(?!s)/.test(hashed) && !hashed.includes('19850101') && hashed.includes('clash/hard/1/3'), hashed);
    assert.ok(hashed.includes('… har mätt'), 'the name taken out of the reason where it is a word of its own: ' + hashed);
    assert.equal(await text({ clashes: 'remove' }), '[[],null]');
    assert.ok((await text({})).includes('Provaren'), 'kept when the person chooses so');
    // The parts a whole was hit in go with the run, and their names through the same review.
    await store.replace(m.id, 'here;intersection;0.002;', () => ({ run: { pairs: ['A | K'], clashes: new Map([['clash/hard/1/2', Object.assign({}, old, { a: Object.assign({}, old.a, { hitParts: [{ guid: guid(3), typ: 'IfcMember', namn: 'Regel 19850101-1236' }] }) })]]) }, answer: null }));
    const partsIn = async (/** @type {any} */ tr) => { const copy = await datasets.importBytes(await scan.copy(m.id, tr), { name: 'kopia' }, { quiet: true }); try { return ((await (await datasets.ensureOpen(copy.id)).engine.exec('select sida, guid, klass, namn from _clash_parts'))[0] || { values: [] }).values.map((/** @type {any[]} */ r) => r.join(' ')); } finally { await datasets.remove(copy.id, { quiet: true }); } };
    const [masked] = await partsIn({ clashes: 'hash' }); assert.ok(masked.startsWith(`a ${guid(3)} IfcMember Regel`) && !masked.includes('19850101'), masked); assert.deepEqual(await partsIn({ clashes: 'remove' }), []);
    await datasets.replaceBytes(m.id, before, { action: 'undo' });
    assert.equal((await store.last(m.id, 'here;intersection;0.002;')).clashes.get('clash/hard/1/2').a.hitParts[0].typ, 'IfcMember', 'an undo keeps them');
    return 'ok';
  }, 60000);

  test('clash across files: the tool in Kontrollera checks the linked models, and the matrix, a group\'s approval and issue, 3D and the next run follow (P-272, P-409)', async (assert) => {
    const files = D.require('platform/files');
    const saved = []; const original = files.download;
    files.download = (blob, name) => { saved.push({ blob, name }); };
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const $ = (sel) => /** @type {any} */ (root.querySelector(sel));
    const press = (el) => (el.querySelector('button') || el).click();
    const choose = (sel, value) => { const el = $(sel); el.value = value; el.dispatchEvent(new Event('change')); };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const { a, k, v } = await federation();
      await waitFor(() => [a, k, v].every((d) => shell.store.get().datasets.some((x) => x.id === d.id)), 5000, 'the models');
      shell.store.set({ selectedId: a.id, openModelTool: { datasetId: a.id, tool: 'clash' } });
      shell.activate('kontrollera');
      await waitFor(() => $('[data-clash-files]'), 15000, 'the files');
      assert.deepEqual(Array.from(root.querySelectorAll('[data-clash-file]')).map((x) => [x.getAttribute('data-clash-file'), /** @type {any} */ (x).checked]), [[a.id, true], [k.id, true], [v.id, true]], 'the model and all its links, all chosen');
      press($('[data-clash-run]'));
      await waitFor(() => $('[data-clash-result]'), 60000, 'the result');
      assert.equal($('[data-clash-compared]').getAttribute('data-clash-compared'), 'no', 'the first run');
      assert.equal($('[data-clash-doubt]').getAttribute('data-clash-doubt'), 'mixed');
      assert.ok($('[data-clash-doubt]').textContent.includes('Fed V'), $('[data-clash-doubt]').textContent);
      const table = () => $('[data-clash-table]');
      assert.equal(table().rowCount, 2, 'two clashes');
      // The matrix by file: a cell for the host against each link, and nothing inside a file.
      const cells = () => Array.from(root.querySelectorAll('[data-clash-cell]'));
      assert.deepEqual(cells().map((x) => /** @type {any} */ (x).label), ['1', '1'], $('[data-clash-matrix]').textContent);
      press(cells()[0]);
      assert.equal(table().rowCount, 1, 'the cell narrows the list');
      const words = D.require('ui/thing-words'); const listed = await waitFor(() => { const x = table().querySelector('.dm-table-body [role="row"]'); return x && x.textContent.trim() ? x.textContent : ''; }, 5000, 'the row');
      assert.ok(!/Ifc[A-Z]/.test(listed) && listed.toLowerCase().includes(words.classWord('IfcWall').toLowerCase()), 'the classes in the person\'s language (P-2326): ' + listed);
      assert.equal(cells()[0].getAttribute('pressed'), 'true');
      // 3D: the files as one, the cell's two elements shown and the rest faint.
      press($('[data-clash-three]'));
      const canvas = await waitFor(() => { const x = $('[data-clash-3d] canvas'); return x && x.getAttribute('data-model-shown') === '2' ? x : null; }, 60000, 'the cell\'s elements in 3D');
      assert.ok(Number(canvas.getAttribute('data-model-ghosts')) >= 2, 'the others faint');
      press(cells()[0]);
      await waitFor(() => canvas.getAttribute('data-model-shown') === '3', 5000, 'the wall, the beam and the duct');
      choose('[data-clash-by]', 'discipline');
      assert.ok($('[data-clash-matrix]').textContent.includes(t('clash.discipline.str')), 'by discipline');
      // The groups: the wall has both clashes; approved, it leaves the open ones.
      choose('[data-clash-list]', 'groups');
      assert.equal(table().rowCount, 1);
      const row = await waitFor(() => table().querySelector('.dm-table-body [role="row"]'), 5000, 'the group\'s row');
      row.click();
      await waitFor(() => $('[data-clash-group-status="open"]'), 3000, 'the group');
      assert.ok(!/Ifc[A-Z]/.test(row.textContent + $('[data-clash-group]').textContent), 'nor in a group: ' + $('[data-clash-group]').textContent);
      press($('[data-clash-group-bcf]'));
      const file = await waitFor(() => saved[0], 5000, 'the BCF file');
      const read = await D.require('data/bcf-xml').read(await file.blob.arrayBuffer());
      assert.equal(read.topics.length, 1, 'one issue for the group');
      assert.deepEqual(read.viewpoints[0].components.selection.map((x) => x.ifc_guid).sort(), [guid(10), guid(20), guid(21)].sort(), 'with the elements of all three files');
      const invalid = await D.require('tests/bcf-schema-check').checkBlob(file.blob);
      if (invalid) assert.deepEqual(invalid, [], 'valid BCF 3.0');
      press($('[data-clash-group-approve]'));
      const dlg = await waitFor(() => document.querySelector('dialog[open] [data-approve]'), 5000, 'the question').then((x) => x.closest('dialog'));
      /** @type {any} */ (dlg.querySelector('[data-approve-who]')).value = 'Provaren';
      const yes = dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"]');
      press(yes);
      assert.ok(dlg.open && /** @type {any} */ (dlg.querySelector('[data-approve-why]')).error, 'not without a reason');
      /** @type {any} */ (dlg.querySelector('[data-approve-why]')).value = 'Hålet finns i nästa version';
      press(yes);
      await waitFor(() => $('[data-clash-group-status="approved"]'), 5000, 'approved');
      assert.ok($('[data-clash-group-by]').textContent.includes('Provaren') && $('[data-clash-group-by]').textContent.includes('Hålet finns'), 'with the name and the reason');
      assert.equal(table().rowCount, 0, 'nothing open left');
      choose('[data-clash-status]', 'approved');
      assert.equal(table().rowCount, 1, 'but among the approved');
      // The issue tells of it, and the review knows the name.
      (await waitFor(() => table().querySelector('.dm-table-body [role="row"]'), 5000, 'the approved group\'s row')).click();
      await waitFor(() => $('[data-clash-group-bcf]'), 3000, 'the group');
      press($('[data-clash-group-bcf]'));
      const asked = await waitFor(() => document.querySelector('dialog[open] [data-review-issue-names]'), 20000, 'the review');
      assert.ok(!document.querySelector('dialog[open] [data-review-issue-author]'), 'the name of who approved is not the author\'s');
      assert.ok(String(asked.getAttribute('label')).includes('Provaren'), 'by name');
      press(asked.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"]'));
      const told = await D.require('data/bcf-xml').read(await (await waitFor(() => saved[1], 5000, 'the second BCF file')).blob.arrayBuffer());
      assert.ok(told.topics[0].description.includes('Hålet finns i nästa version') && !told.topics[0].description.includes('Provaren'), told.topics[0].description);
      assert.equal(told.topics[0].creation_author, 'Dataspatium', 'nobody\'s name as the author');
      // Taken back: the issue tells nothing of it. A name given for comments leaves as the author only when the review keeps it (P-1879).
      press($('[data-clash-group-approve]'));
      await waitFor(() => root.querySelector('[data-clash-group-status="open"]') || table().rowCount === 0, 5000, 'taken back');
      const comments = D.require('data/comments'); assert.equal(await comments.author(), '', 'approving gives comments no name');
      await comments.setAuthor('Skribenten');
      choose('[data-clash-status]', 'open');
      const again = async (choice, n) => {
        (await waitFor(() => table().querySelector('.dm-table-body [role="row"]'), 5000, 'the group\'s row')).click();
        press(await waitFor(() => $('[data-clash-group-bcf]'), 3000, 'the group'));
        const by = await waitFor(() => document.querySelector('dialog[open] [data-review-issue-author]'), 20000, 'the question about the author');
        assert.ok(String(by.getAttribute('label')).includes('Skribenten') && !document.querySelector('dialog[open] [data-review-issue-names]'), 'only the author is asked about');
        if (choice) { by.value = choice; by.dispatchEvent(new Event('change')); }
        press(by.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"]'));
        const blob = (await waitFor(() => saved[n], 5000, 'the file')).blob;
        return { read: await D.require('data/bcf-xml').read(await blob.arrayBuffer()) };
      };
      const without = (await again('', 2)).read.topics[0]; const withName = (await again('keep', 3)).read.topics[0];
      assert.deepEqual([without.creation_author, withName.creation_author], ['Dataspatium', 'Skribenten'], 'taken out unless kept');
      assert.ok(!JSON.stringify([without, withName]).includes('Provaren') && !JSON.stringify([without, withName]).includes('Hålet finns'), 'nothing of the approval taken back');
      await comments.setAuthor('');
      // The next run knows them.
      press($('[data-clash-run]'));
      await waitFor(() => $('[data-clash-compared="yes"]'), 60000, 'the second run');
      assert.ok(!$('[data-clash-3d]').hidden, '3D stays open');
      choose('[data-clash-status]', 'remaining');
      assert.equal(table().rowCount, 1, 'both remain, in the one group');
      choose('[data-clash-list]', 'clashes');
      assert.equal(table().rowCount, 2);
      // Other choices than the result's are said, until they are run; and what no run had looked at is not passed over among the old (G701, G702).
      assert.ok($('[data-clash-other]').hidden && !$('[data-clash-compared]').textContent.includes(t('clash.compared.missed', { n: '1' })));
      await waitFor(() => $('[data-clash-run]') && !$('[data-clash-run]').hasAttribute('loading'), 10000, 'the fields drawn anew after the run');
      const inside = $('[data-clash-within]'); const within = (on) => { inside.checked = on; inside.dispatchEvent(new Event('change')); };
      within(true); assert.ok(!$('[data-clash-other]').hidden, 'the result was made without it'); within(false); assert.ok($('[data-clash-other]').hidden, 'back to what it was made with');
      const last = $('[data-clash-compared]'); $('[data-clash-within]').checked = true; $('[data-clash-within]').dispatchEvent(new Event('change')); press($('[data-clash-run]'));
      await waitFor(() => $('[data-clash-compared]') && $('[data-clash-compared]') !== last, 60000, 'the run inside the files too');
      assert.ok($('[data-clash-other]').hidden && $('[data-clash-compared]').textContent.endsWith(t('clash.compared.missed', { n: '1' })), $('[data-clash-compared]').textContent);
      choose('[data-clash-status]', 'all'); await waitFor(() => Array.from(table().querySelectorAll('.dm-table-body [role="row"]')).some((x) => x.textContent.includes(t('clash.state.none'))), 5000, 'a clash of the file no run had looked at says so (P-2211)');
      // Marked in Bearbeta by federated id, in the model with its links.
      $('[data-clash-more]').items().find((x) => x.id === 'clash-mark').onSelect();
      await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'Bearbeta');
      await waitFor(() => { const x = $('[data-model-frame] .dm-model-host canvas'); return x && x.getAttribute('data-model-links') === '2'; }, 60000, 'the model with its links');
      shell.activate('hantera');
    } finally {
      files.download = original;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
      D.require('data/selection').clear();
      D.require('viz/model-draw').clearCache();
    }
    return 'ok';
  }, 240000);

  test('clash across files: cleanup', async (assert) => {
    const idb = D.require('platform/storage/idb');
    const validation = D.require('data/ifc-validation');
    for (const id of created) { await idb.deleteSetting(validation.PREFIX + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
    await D.require('data/comments').setAuthor('');
    return 'ok';
  });
})();
