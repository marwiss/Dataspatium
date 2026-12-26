// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the provisions for void (M9; analysis/void-provision-core, analysis/void-provisions, the card Hålförslag and Föreslå hål in Krockar). No network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const created = [];
  const load = async (made, name = 'Hallen') => { const ds = await D.require('io/import').run(new File([made.text], name + '.ifc'), { format: 'model' }, null, name); created.push(ds.id); return ds; };
  const house = (o) => D.require('tests/fixtures/void-house').make(o);
  const ready = () => D.ensure(['kontrollera', 'analysera', 'share'], () => D.require('analysis/void-provisions'));
  /** A box turned `a` radians about the origin, moved by `off`. */
  function box(key, role, x0, y0, z0, x1, y1, z1, a = 0, off = [0, 0, 0]) {
    const pos = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x * Math.cos(a) - y * Math.sin(a) + off[0], x * Math.sin(a) + y * Math.cos(a) + off[1], z + off[2]);
    return { key, role, pos: new Float64Array(pos), ix: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) };
  }

  test('void provisions: the hole a wall needs, and what no longer fits, also turned and far from the origin (M9)', async (assert) => {
    await ready(); const run = D.require('analysis/void-provision-core').create; const near = (a, b) => Math.abs(a - b) < 0.002;
    for (const [a, off] of /** @type {any[]} */ ([[0, [0, 0, 0]], [0.5, [150000, 6580000, 30]]])) {
      const b = (key, role, ...at) => box(key, role, .../** @type {[any, any, any, any, any, any]} */ (at), a, off);
      const wall = b('w', 'host', -2.5, -0.1, 0, 2.5, 0.1, 3); const pipe = b('p', 'other', -0.055, -1, 1, 0.055, 1, 1.11); const around = b('i', 'other', -0.075, -0.9, 0.98, 0.075, 0.9, 1.13); const hole = b('h', 'provision', -0.13, -0.1, 0.93, 0.12, 0.1, 1.18);
      const pipeAs = (key) => Object.assign({}, pipe, { key });
      const ask = run({ items: [wall, pipe, around], ask: { host: 'w', through: 'p', gap: 0.05 } });
      assert.ok(near(ask.opening.width, 0.25) && near(ask.opening.height, 0.25) && near(ask.opening.depth, 0.2), 'round the insulation too: ' + JSON.stringify(ask.opening));
      const found = (...items) => run({ items }).found[0];
      const fits = found(wall, pipe, around, hole); assert.ok(fits.host === 'w' && fits.margin > 0.03 && !fits.short && fits.open === 'closed', JSON.stringify(fits));
      const moved = found(wall, b('p', 'other', 0.02, -1, 1, 0.13, 1, 1.11), hole); assert.ok(moved.margin < 0 && near(moved.needed.width, 0.37) && near(moved.needed.height, 0.21), 'the pipe moved a little, and the size round the same middle: ' + JSON.stringify(moved));
      assert.equal(found(wall, b('p', 'other', 1.02, -1, 1, 1.13, 1, 1.11), hole).margin, null, 'and right away');
      assert.equal(found(b('w', 'host', -2.5, -0.2, 0, 2.5, 0.2, 3), pipe, hole).short, true, 'a thicker wall');
      assert.equal(found(pipe, hole).host, null, 'no wall');
      // Moved away with another pipe nearer: what the file says the hole is for goes before the nearest, also when another has come into the hole.
      const gone = b('p', 'other', 0.945, -1, 1, 1.055, 1, 1.11); const other = b('q', 'other', 0.445, -1, 1, 0.555, 1, 1.11); const meant = Object.assign({}, hole, { wants: ['p'] });
      assert.deepEqual([found(wall, gone, other, hole), found(wall, gone, other, meant)].map((x) => [x.near, x.own]), [['q', false], ['p', true]], 'a guess, and what the file says');
      const taken = found(wall, gone, pipeAs('q'), meant); assert.deepEqual([taken.through, taken.near, taken.own], [['q'], 'p', true]); assert.equal(found(wall, pipe, other, meant).near, null, 'still in its hole');
      assert.ok(found(wall, b('p1', 'other', -0.055, -1, 1, 0.055, 0, 1.11), b('p2', 'other', -0.055, 0, 1, 0.055, 1, 1.11), hole).margin > 0, 'two pipes joined inside the wall');
      // A riser cut level with the floor, or in the middle of it, goes through; one that ends in the slab does not, and what is cast in it is no part (G495).
      const slab = b('w', 'host', -2.5, -2.5, 2.55, 2.5, 2.5, 2.8); const holeOf = (...items) => { const x = run({ items: [slab, ...items], ask: { host: 'w', through: 'p', gap: 0.05 } }); return x.opening && [Math.round(x.opening.width * 100), x.through]; };
      const length = (key, role, z0, z1, r = 0.055) => b(key, role, -r, -r, z0, r, r, z1);
      assert.deepEqual([holeOf(length('p', 'other', 0, 2.8), length('q', 'line', 2.8, 5.6)), holeOf(length('p', 'other', 0, 2.65), length('q', 'line', 2.65, 5.6)), holeOf(length('p', 'other', 0, 2.65)), holeOf(length('p', 'other', 0, 2.65), b('q', 'line', -0.055, -2, 2.6, 0.055, 2, 2.8))], [[21, ['p']], [21, ['p', 'q']], null, null]);
      const wool = (key, z0, z1) => Object.assign(length(key, 'other', z0, z1, 0.075), { whole: true });
      assert.deepEqual(holeOf(length('p', 'other', 0, 2.65), length('q', 'line', 2.65, 5.6), wool('i', 0, 2.65), wool('j', 2.65, 5.6)), [25, ['p', 'q', 'i', 'j']], 'with the insulation of both lengths');
      const floor = b('h', 'provision', -0.105, -0.105, 2.55, 0.105, 0.105, 2.8); assert.ok(run({ items: [slab, floor, length('p', 'other', 0, 2.8), length('q', 'other', 2.8, 5.6)] }).found[0].margin > 0.04, 'and the hole made for it is not empty');
    }
    return 'ok';
  });

  test('void provisions: the proposal is an IfcVirtualElement in IFC 4.3 and a proxy before, with the standard\'s set, and the answer an approval (M9)', async (assert) => {
    const v = await ready(); const bytes = new TextEncoder().encode(house().text); const wt = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    const inWall = { width: 0.3, height: 0.2, depth: 0.16, centre: [4, 2, 4.1], normal: [0, 1, 0], across: [-1, 0, 0], flat: false }; const inSlab = { width: 0.4, height: 0.2, depth: 0.25, centre: [3, 1, 2.875], normal: [0, 0, 1], across: [1, 0, 0], flat: true };
    for (const [schema, cls, kind, set, word] of [['IFC2X3', 'IfcBuildingElementProxy', null, v.SETS[1], 'Shape'], ['IFC4', 'IfcBuildingElementProxy', 'PROVISIONFORVOID', v.SETS[1], 'Shape'], ['IFC4X3_ADD2', 'IfcVirtualElement', 'PROVISIONFORVOID', v.SETS[0], 'VoidShape']]) {
      const [one, two] = await v.proposalIn(bytes, null, schema, inWall, { name: 'H1', system: 'LB01' });
      assert.deepEqual([one.args.ifc_class, one.args.predefined_type, one.args.object_type, one.args.storey, two.args.pset], [cls, kind, kind ? null : 'ProvisionForVoid', 'Plan 2', set]);
      assert.deepEqual([one.args.at, one.args.z, one.args.rotation, one.args.shape.x, one.args.shape.y, one.args.shape.depth, one.args.shape.along], [[4, 1.92], 1.1, 90, 0.3, 0.2, 0.16, 'x'], 'its middle in the wall\'s middle');
      assert.deepEqual(two.args.properties.map((x) => [x.name, x.value]), [[word, 'Rectangle'], ['Width', 0.3], ['Height', 0.2], ['Depth', 0.16], ['System', 'LB01']]);
      const flat = (await v.proposalIn(bytes, null, schema, inSlab, { name: 'H2' }))[0].args; assert.deepEqual([flat.storey, flat.at, flat.z, flat.rotation, flat.shape.along], ['Plan 2', [3, 1], -0.25, 0, 'z']);
      const p = { id: 7, guid: '0Litet0000000000000009', namn: 'H1', typ: cls }; const cs = wt.create('hal'); const changed = v.answer(p, 'changed', { width: 0.35, height: 0.25, note: 'Större', date: '2026-12-23' });
      assert.deepEqual(changed.map((x) => x.tool), ['edit_element', 'set_properties', 'set_approval']); assert.deepEqual([changed[2].args.identifier, changed[2].args.status, changed[2].args.ids], [p.guid, t('voidprov.status.changed'), [p.guid]]);
      for (const step of [one, two].concat(changed, v.answer(p, 'approved'), v.answer(p, 'refused'))) { const out = wt.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ' ' + JSON.stringify(out)); }
    }
    assert.deepEqual(['Godkänt', 'Ej godkänt', 'Avslaget', 'Ändrat', 'Approved', 'Rejected', 'Not approved', 'Closed', ''].map(v.kindOf), ['approved', 'refused', 'refused', 'changed', 'approved', 'refused', 'refused', '', '']);
    return 'ok';
  }, 60000);

  test('void provisions: what stands against each in a model, and a warning when the duct or the wall changed after the approval (M9)', async (assert) => {
    const v = await ready(); const of = async (o) => { const r = await v.run((await load(house(o))).id); return r.provisions; };
    const first = await of({}); assert.deepEqual(first.map((p) => [p.namn, p.typ, p.host && p.host.namn, p.through.map((x) => x.namn), p.troubles, p.answer]), [['Hål D1', 'IfcBuildingElementProxy', 'Vägg', ['D1'], [], null], ['Hål R1', 'IfcBuildingElementProxy', 'Bjälklag', ['R1'], [], null]], JSON.stringify(first));
    assert.equal(first[0].measures.Width, 0.25);
    const pure = await of({ pure: true, answer: 'Godkänt' }); assert.deepEqual([pure[0].typ, pure[0].answer.kind, pure[0].answer.date, pure[0].troubles, pure[0].outdated], ['IfcVirtualElement', 'approved', '2026-12-20', ['uncut'], false], JSON.stringify(pure));
    for (const [o, trouble] of /** @type {any[]} */ ([[{ duct: { x: 4 } }, 'empty'], [{ duct: { wide: 0.4 } }, 'small'], [{ thick: 0.4 }, 'short']])) {
      const p = (await of(Object.assign({ answer: 'Approved' }, o)))[0]; assert.ok(p.outdated && p.troubles.includes(trouble), trouble + ': ' + JSON.stringify([p.troubles, p.found]));
    }
    const cut = (await of({ answer: 'Godkänt', cut: true }))[0]; assert.deepEqual([cut.troubles, cut.found.open], [[], 'open'], JSON.stringify(cut.found));
    assert.deepEqual((await of({ cut: true }))[0].troubles, ['early'], 'cut without an answer');
    return 'ok';
  }, 180000);

  test('void provisions: the proposals are no quantity of the building and no climate, in IFC 4.3 and before, and the list says how many they are (P-2379)', async (assert) => {
    await ready(); const [list, analysis, climate] = await D.ensure(['draw', 'analysera'], () => [D.require('analysis/quantity-list'), D.require('analysis/model'), D.require('analysis/climate')]);
    for (const pure of [true, false]) {
      const ds = await load(house({ pure }), pure ? 'Hål 4.3' : 'Hål 4'); const without = await load(house({ pure, provisions: false }), pure ? 'Utan 4.3' : 'Utan 4');
      assert.deepEqual([ds.model.elements, ds.model.provisions], [without.model.elements, 2], 'nor among the building elements that the list of datasets counts (P-2884)');
      for (const source of ['file', 'geometry', 'mixed']) {
        const settings = { groups: ['typ'], category: 'byggdel', source }; const [got, bare] = [await list.compute(ds.id, settings), await list.compute(without.id, settings)];
        assert.deepEqual(got.rows, bare.rows, `${source} ${pure}`); assert.ok(got.rows.length > 1); assert.equal(got.coverage.provisions, 2); assert.equal(got.coverage.total, bare.coverage.total); assert.ok(D.require('analysis/quantity-coverage').lines(got.coverage).includes(t('coverage.provisions', { n: 2 }))); assert.ok(!bare.coverage.provisions);
      }
      assert.ok(analysis); const [a, b] = [await climate.gather(ds.id), await climate.gather(without.id)]; assert.deepEqual(a.elements.map((/** @type {any} */ x) => x.typ).sort(), b.elements.map((/** @type {any} */ x) => x.typ).sort()); assert.ok(b.elements.length > 1);
    }
    return 'ok';
  }, 120000);

  test('void provisions: the proposals are no building parts in the schedules and among the quantity names, and have a schedule of their own (P-2426)', async (assert) => {
    await ready(); const [analysis, schedule, list] = await D.ensure(['draw', 'analysera', 'model'], () => [D.require('analysis/model'), D.require('analysis/schedule'), D.require('analysis/quantity-list')]); const lines = D.require('analysis/quantity-coverage').lines;
    for (const pure of [true, false]) {
      const ds = await load(house({ pure, measured: true }), pure ? 'Mätt 4.3' : 'Mätt 4'); const cls = pure ? 'IFCVIRTUALELEMENT' : 'IFCBUILDINGELEMENTPROXY'; const names = await analysis.quantityList(ds.id);
      assert.deepEqual([names.rows.map((/** @type {any[]} */ r) => [r[0], r[2], r[5]]), names.provisions], [[['IfcWall', 'NetVolume', 1]], 1], 'the quantity names');
      const kinds = async (/** @type {any[]} */ applicability) => list.compute(ds.id, { applicability, columns: [{ Identifier: 'typ', Name: 'Klass', path: 'class' }], groupBy: ['typ'] }, schedule.TOOL); const all = await kinds([{ entity: { name: { pattern: 'IFC.*' } } }]);
      assert.ok(all.rows.length > 1 && all.rows.every((/** @type {any[]} */ r) => String(r[0]).toUpperCase() !== cls), JSON.stringify(all.rows)); assert.equal(all.coverage.provisions, 2); assert.ok(lines(all.coverage).includes(t('coverage.provisions', { n: 2 })));
      assert.deepEqual([(await kinds([{ entity: { name: cls } }])).elements, (await kinds([{ entity: { name: 'IFCWALL' } }])).coverage.provisions], [0, 0], 'the class alone does not ask for them');
      // Asked for, by their type or by their set, they are listed apart.
      const own = await list.compute(ds.id, schedule.template('provisions'), schedule.TOOL); const at = (/** @type {string} */ name) => own.columns.findIndex((/** @type {any} */ c) => c.name === name); const [d1] = own.rows.filter((/** @type {any[]} */ r) => r[at('namn')] === 'Hål D1');
      assert.deepEqual([own.elements, own.coverage.provisions, d1 && [d1[at('bredd')], d1[at('hojd')], d1[at('djup')]]], [2, 0, [250, 250, 200]], JSON.stringify(own.rows)); assert.deepEqual(own.coverage.classes.map((/** @type {any[]} */ x) => x[1]), [2]);
      assert.equal((await kinds([{ property: { propertySet: pure ? 'Pset_ProvisionForVoid' : 'Pset_BuildingElementProxyProvisionForVoid', baseName: 'Width' } }])).elements, 1);
      // A drawing's rule still takes them, since a working drawing shows them dashed.
      assert.equal((await schedule.run(ds.id, { applicability: [{ entity: { name: cls } }], columns: [{ path: 'GlobalId' }] }, { provisions: true })).byId.size, 2);
    }
    return 'ok';
  }, 120000);

  test('void provisions: linked files, the hole in the wall\'s own, and the answers there and back as BCF (M9)', async (assert) => {
    const v = await ready(); const a = await load(house({ installations: false }), 'Hallen A'); const made = house({ building: false }); const w = await load(made, 'Hallen V'); await D.require('data/model-links').write(w.id, [a.id]);
    const r = await v.run(w.id); const p = r.provisions[0]; assert.deepEqual([p.datasetId, p.host && p.host.datasetId, p.troubles], [w.id, a.id, []], JSON.stringify(p));
    const steps = await v.cut(r, p); assert.deepEqual([steps[0].tool, steps[0].args.name, steps[0].args.width, steps[0].args.height], ['create_opening', 'Hål D1', 0.25, 0.25], JSON.stringify(steps));
    const told = []; for (const [x, answer] of /** @type {any[]} */ ([[p, { kind: 'refused', status: '', date: '2026-12-22', note: 'Bärande' }], [r.provisions[1], null]])) told.push(await v.issueOf(Object.assign({}, x, { answer }), { t }));
    assert.ok(told[0].description.includes(made.guids['Hål D1']) && told[0].description.includes('Vägg') && told[0].viewpoint.components.selection.length === 3, told[0].description);
    const bytes = new Uint8Array(await (await v.bcfFile(told, { t, projectName: 'Hallen' })).arrayBuffer());
    const back = await v.answersIn(bytes, r.provisions); assert.deepEqual(back.map((x) => [x.p.namn, x.kind, x.note]), [['Hål D1', 'refused', 'Bärande']]);
    assert.deepEqual(await v.answersIn(bytes, [Object.assign({}, p, { answer: { kind: 'refused' } })]), [], 'nothing new to one that has the answer');
    // A topic of another program: its own identity, the provision among what it shows, its comment.
    const bcfXml = D.require('data/bcf-xml'); const other = new Uint8Array(await (await bcfXml.write([{ topic: { guid: bcfXml.newGuid(), title: 'Hole', topic_type: 'Request', topic_status: 'Approved', creation_date: '2026-12-21T10:00:00Z' },
      comments: [{ guid: '6b2f1f0e-7f39-4c39-9f0c-0a1b2c3d4e5f', date: '2026-12-22T10:00:00Z', author: 'K', comment: 'Seal it' }], viewpoints: [{ viewpoint: { guid: '7b2f1f0e-7f39-4c39-9f0c-0a1b2c3d4e5f', perspective_camera: told[0].viewpoint.perspective_camera, components: { selection: [{ ifc_guid: p.guid }] } } }] }], {})).arrayBuffer());
    assert.deepEqual((await v.answersIn(other, r.provisions)).map((x) => [x.p.namn, x.kind, x.note, x.date]), [['Hål D1', 'approved', 'Seal it', '2026-12-22']]);
    return 'ok';
  }, 120000);

  test('void provisions: a round hole, one that follows its duct, and the nearest that goes through when the duct went away (P-1662, P-1663)', async (assert) => {
    const v = await ready(); const core = D.require('analysis/void-provision-core').create; const near = (a, b) => Math.abs(a - b) < 0.002; const wt = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    const ring = (key, role, r, y0, y1, cx = 0) => { const pos = []; const ix = []; const n = 24; for (let i = 0; i < n; i++) for (const y of [y0, y1]) pos.push(cx + r * Math.cos(2 * Math.PI * i / n), y, 1 + r * Math.sin(2 * Math.PI * i / n)); for (let i = 0; i < n; i++) { const a = 2 * i; const b = 2 * ((i + 1) % n); ix.push(a, b, a + 1, b, b + 1, a + 1); if (i > 1) ix.push(0, a - 2, a, 1, a + 1, a - 1); } return { key, role, pos: new Float64Array(pos), ix: new Uint32Array(ix) }; };
    const wall = box('w', 'host', -2.5, -0.1, 0, 2.5, 0.1, 3); const pipe = ring('p', 'other', 0.055, -1, 1); const hole = ring('h', 'provision', 0.105, -0.1, 0.1);
    assert.ok(near(core({ items: [wall, pipe], ask: { host: 'w', through: 'p', gap: 0.05 } }).opening.diameter, 0.21));
    const one = (...items) => core({ items }).found[0]; const fits = one(wall, pipe, hole); assert.ok(fits.round && near(fits.margin, 0.05) && fits.open === 'closed', JSON.stringify(fits)); assert.equal(one(wall, pipe, box('h', 'provision', -0.105, -0.1, 0.895, 0.105, 0.1, 1.105)).round, false, 'a square is no circle');
    const moved = one(wall, ring('p', 'other', 0.055, -1, 1, 0.1), hole); assert.ok(moved.margin < 0 && near(moved.fit.centre[0], 0.1) && near(moved.fit.diameter, 0.21) && near(moved.needed.diameter, 0.41), JSON.stringify(moved));
    const gone = one(wall, ring('p', 'other', 0.055, -1, 1, 0.9), hole); assert.deepEqual([gone.through, gone.near], [[], 'p']); assert.equal(one(wall, ring('p', 'other', 0.055, -1, 1, 0.9), hole, ring('h2', 'provision', 0.105, -0.1, 0.1, 0.9)).near, null, 'one with its own provision is not taken');
    // Of the file's own: the duct moved half a metre, the wall thicker, and the answer that then falls.
    const ds = await load(house({ answer: 'Godkänt', duct: { x: 2.5 }, thick: 0.4 })); const r = await v.run(ds.id); const p = r.provisions[0]; assert.ok(p.outdated && p.near && p.near.namn === 'D1' && v.mayFollow(p) && near(v.apart(p), 0.5), JSON.stringify([p.troubles, p.near, v.apart(p)]));
    const steps = await v.follow(r, p); assert.deepEqual(steps.map((x) => x.tool), ['edit_element', 'set_properties', 'set_approval']); const e = steps[0].args; assert.deepEqual([[e.start, e.end].map((x) => x[0]), [e.start[1], e.end[1]].sort(), e.base], [[2.5, 2.5], [-0.2, 0.2], 1.055]); assert.equal(steps[2].args.status, t('voidprov.status.asked'));
    const round = v.answer(p, 'changed', { diameter: 0.3 }); assert.deepEqual([round[0].args.shape, round[1].args.properties, round[2].args.properties], [{ profile: 'circle', radius: 0.15 }, ['Width', 'Height'], [{ name: 'Shape', value: 'Round' }, { name: 'Diameter', value: 0.3 }]]);
    const cs = wt.create('hal'); for (const step of steps.concat(round, (await v.follow(r, Object.assign({}, r.provisions[1], { found: Object.assign({}, r.provisions[1].found, { fit: Object.assign({}, r.provisions[1].found.fit, { centre: [4, 2, 2.9] }) }) }))))) { const out = wt.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ' ' + JSON.stringify(out)); }
    // A round hole: a true circle, in the slab about its centre and in the wall where the square round it starts (core 1.87.0).
    const round2 = (/** @type {any} */ x) => Object.assign({}, x, { found: Object.assign({}, x.found, { round: true }) }); const made = (await v.cut(r, round2(r.provisions[1])))[0];
    assert.ok(made.tool === 'create_slab_opening' && made.args.outline === null && near(made.args.at[0], 5) && near(made.args.at[1], 2) && near(made.args.diameter, 0.25), JSON.stringify(made.args));
    const inWall = (await v.cut(r, round2(p)))[0]; assert.deepEqual([inWall.tool, inWall.args.width, inWall.args.height, inWall.args.diameter], ['create_opening', null, null, p.found.opening.diameter]);
    for (const step of [made, inWall]) { const out = wt.call(cs, step.tool, step.args); assert.ok(out.ok && !/undefined|\{\w+\}|–×/.test(out.description), JSON.stringify(out)); }
    return 'ok';
  }, 120000);

  test('void provisions: a hole that is made goes along with its proposal in the same change, one left behind is found, and the name says the size (G500, G501)', async (assert) => {
    const v = await ready(); const wt = await D.ensure(['ai'], () => D.require('ai/write-tools')); const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.002; const NAME = 'Hål 250 × 250 för LB01'; const app = { called: NAME, holeName: NAME, cut: true, answer: 'Godkänt' };
    const taken = (/** @type {any[]} */ steps) => { const cs = wt.create('hal'); for (const step of steps) { const out = wt.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ' ' + JSON.stringify(out)); } return steps; }; const tools = (/** @type {any[]} */ steps) => steps.map((x) => x.tool);
    const r = await v.run((await load(house(Object.assign({ duct: { x: 2.5 } }, app)))).id); const p = r.provisions[0]; assert.deepEqual([v.holeOf(p), p.hole && p.hole.namn, r.holes.length, p.outdated], ['own', NAME, 0, true], JSON.stringify([p.hole, p.troubles, r.holes]));
    const was = (await v.cut(r, p))[0].args; const steps = taken(await v.follow(r, p)); const hole = steps[3]; assert.deepEqual([tools(steps), hole.args.id], [['edit_element', 'set_properties', 'set_approval', 'edit_element'], p.hole.guid]); assert.ok(near(hole.args.offset, was.offset + 0.5) && near(hole.args.sill, was.sill) && hole.args.width === 0.25 && !hole.args.name, JSON.stringify([hole.args, was]));
    // Another size: the name in the proposal, in its approval and in its hole, but one of the person's own stands.
    const wide = 'Hål 300 × 200 för LB01'; const sized = taken(await v.resize(r, p, { width: 0.3, height: 0.2 })); assert.deepEqual([tools(sized), sized[0].args.name, sized[2].args.name, sized[3].args.id, sized[3].args.name, sized[3].args.width, sized[3].args.height], [['edit_element', 'set_properties', 'set_approval', 'edit_element'], wide, t('voidprov.approval', { name: wide }), p.hole.guid, wide, 0.3, 0.2]);
    const round = taken(await v.resize(r, p, { diameter: 0.3 })); assert.deepEqual([tools(round).slice(-2), round[round.length - 1].args.diameter, round[0].args.name], [['delete_elements', 'create_opening'], 0.3, 'Runt hål Ø 300 för LB01'], 'another form is made anew');
    assert.deepEqual([v.renamed('Hole 140 × 150 for KV1', false, { width: 0.2, height: 0.2 }), v.renamed('Hål D1', false, { width: 0.2, height: 0.2 })], ['Hole 200 × 200 for KV1', 'Hål D1']);
    assert.deepEqual([v.renamed('Durchbruch 140 × 150 für KV1', false, { width: 0.2, height: 0.2 }), v.renamed('Runder Durchbruch Ø 100 für KV1', true, { diameter: 0.12 })], ['Durchbruch 200 × 200 für KV1', 'Runder Durchbruch Ø 120 für KV1'], 'the German names too (P-2732)');
    // An answer that waits is no approval, in any of the app's languages.
    const meant = { Approved: 'approved', 'Approved as noted': 'approved', 'No comments, approved': 'approved', Released: 'approved', Godkänt: 'approved', 'Oförändrat, godkänt': 'approved', Freigegeben: 'approved', 'Unverändert freigegeben': 'approved', 'not approved': 'refused', NotApproved: 'refused', 'ej godkänd': 'refused', Avslaget: 'refused', 'nicht freigegeben': 'refused', Abgelehnt: 'refused', Ändrat: 'changed', Geändert: 'changed',
      'not yet approved': '', 'Not yet been approved': '', 'Awaiting approval': '', 'Approval pending': '', 'Ännu inte godkänd': '', 'inte ännu godkänd': '', 'För godkännande': '', 'Väntar på godkännande': '', 'noch nicht freigegeben': '', 'Wartet auf Freigabe': '', 'Freigabe ausstehend': '', unreleased: '' };
    assert.deepEqual(Object.fromEntries(Object.keys(meant).map((x) => [x, v.kindOf(x)])), meant);
    // Made by somebody else, or in another file: not taken along, and told of.
    const other = await v.run((await load(house(Object.assign({}, app, { duct: { x: 2.5 }, holeName: 'Lucka' })))).id); const q = other.provisions[0]; assert.deepEqual([v.holeOf(q), tools(await v.follow(other, q)).length], ['other', 3]);
    const a = await load(house(Object.assign({}, app, { installations: false })), 'Hallen A'); const w = await load(house({ building: false, called: NAME, answer: 'Godkänt', duct: { x: 2.5 } }), 'Hallen V'); await D.require('data/model-links').write(w.id, [a.id]);
    const both = await v.run(w.id); assert.deepEqual([v.holeOf(both.provisions[0]), tools(await v.follow(both, both.provisions[0])).length], ['file', 3]);
    // Left behind: nothing through it and no proposal. Without the installations nothing is said of it but that it could not be tried.
    const left = await load(house({ cut: true, hole: 4, holeName: 'Hål 250 × 250 för KV1' })); const l = await v.run(left.id); assert.deepEqual([l.holes.map((/** @type {any} */ x) => [x.namn, x.host.namn]), l.unheld], [[['Hål 250 × 250 för KV1', 'Vägg']], 0], JSON.stringify(l.holes)); taken(v.unhole(l.holes[0]));
    const alone = await v.run(a.id); assert.deepEqual([alone.provisions.length, alone.holes.length, alone.unheld], [0, 0, 1]); assert.equal((await v.run((await load(house({ cut: true, hole: 4 }))).id)).holes.length, 0, 'a hole of another kind is not the proposals\' matter');
    const s = stand(); const card = D.require('ui/kinds/void-provision-card'); const made = card.create(s.ctx, left); document.body.appendChild(made.el);
    try {
      assert.equal(card.badOf(l), 1); made.el.querySelector('[data-voidprov-run]').click(); const row = await until(made.el, '[data-voidprov-left]'); assert.ok(row.textContent.includes('KV1'), row.textContent);
      const wait = opened(s); made.el.querySelector('[data-voidprov-unhole]').click(); assert.deepEqual((await wait).steps, v.unhole(l.holes[0])); await made.el.check.keep(); const kept = D.require('data/ifc-validation'); assert.equal(kept.latestOf(await kept.results(left.id), 'void-provisions').state, 'warn', 'and not green in the list');
    } finally { made.el.remove(); }
    return 'ok';
  }, 180000);

  test('void provisions: the issue says the size in its title and which organisation answered, and the answer brings it back in a part of its own (G501, G502, G503)', async (assert) => {
    const v = await ready(); const ds = await load(house({})); const r = await v.run(ds.id); const p = Object.assign({}, r.provisions[0], { namn: 'Hål 140 × 150 för KV1' }); const title = t('voidprov.bcf.title', { name: 'Hål 250 × 250 för KV1' });
    const answered = Object.assign({}, p, { answer: { kind: 'refused', status: '', date: '2026-12-22', note: 'Bärande', giver: 'Exempelkonstruktören AB' } }); const issue = await v.issueOf(answered, { t }); assert.equal(issue.title, title, 'a name of the app\'s own that says an older size');
    const bytes = new Uint8Array(await (await v.bcfFile([issue], { t, projectName: 'Hallen' })).arrayBuffer()); const back = await v.answersIn(bytes, r.provisions); assert.deepEqual(back.map((x) => [x.kind, x.note, x.firm]), [['refused', 'Bärande', 'Exempelkonstruktören AB']]);
    // In the project: the title follows, one that somebody has worded stands.
    const topics = new Map(); const server = { oneTopic: async (/** @type {any} */ _c, /** @type {any} */ _p, /** @type {string} */ guid) => topics.get(guid), comments: async () => [{ comment: issue.description }], updateTopic: async (/** @type {any} */ _c, /** @type {any} */ _p, /** @type {string} */ guid, /** @type {any} */ body) => { topics.set(guid, body); return body; } };
    const send = async (/** @type {string} */ was) => { topics.set(issue.guids.topic, { guid: issue.guids.topic, title: was, topic_status: 'Rejected' }); const n = await v.send(server, {}, 'p', [issue], { ext: { topic_status: ['Open', 'Rejected'] } }); return [n.updated, topics.get(issue.guids.topic).title]; };
    assert.deepEqual([await send(t('voidprov.bcf.title', { name: p.namn })), await send('Schakt vid trapphuset'), await send(title)], [[1, title], [0, 'Schakt vid trapphuset'], [0, title]]);
    const s = stand(); const made = D.require('ui/kinds/void-provision-card').create(s.ctx, ds); document.body.appendChild(made.el);
    try {
      made.el.querySelector('[data-voidprov-run]').click(); const input = await until(made.el, '[data-voidprov-input]'); const files = new DataTransfer(); files.items.add(new File([bytes], 'svar.bcf')); input.files = files.files; input.dispatchEvent(new Event('change'));
      const part = await until(made.el, 'dm-collapsible[data-voidprov-answers]'); const mine = made.el.querySelector('dm-collapsible[data-voidprov-mine]'); assert.deepEqual([part.getAttribute('heading'), mine.getAttribute('heading')], [t('voidprov.answers.heading', { file: 'svar.bcf' }), t('voidprov.mine')]);
      assert.ok(part.querySelector('[data-voidprov-firm-of]').value === 'Exempelkonstruktören AB' && !part.querySelector('[data-voidprov-firm]') && mine.querySelector('[data-voidprov-firm]'), part.textContent);
      const wait = opened(s); part.querySelector('[data-voidprov-answers-open]').click(); assert.equal((await wait).steps[0].args.given_by, 'Exempelkonstruktören AB');
      // Laid in one model, the answers wait still when the person comes back to the list; not when the provision has the answer (G570).
      made.el.remove(); const again = D.require('ui/kinds/void-provision-card').create(s.ctx, ds); document.body.appendChild(again.el);
      try {
        again.el.querySelector('[data-voidprov-run]').click(); const left = await until(again.el, '[data-voidprov-answers]'); assert.deepEqual([left.getAttribute('data-voidprov-answers'), left.getAttribute('heading'), again.state.answers[0].p === again.state.result.provisions.find((/** @type {any} */ x) => x.guid === p.guid)], ['1', t('voidprov.answers.heading', { file: 'svar.bcf' }), true]);
        const voids = D.require('analysis/void-provisions'); const run = voids.run; voids.run = async (/** @type {any[]} */ ...a) => { const got = await run(...a); for (const x of got.provisions) x.answer = { kind: 'refused', status: '', date: '2026-12-22', note: 'Bärande' }; return got; };
        try { again.state.answers = null; await again.run(); assert.deepEqual([again.state.error, again.state.answers, again.el.querySelector('[data-voidprov-answers]')], ['', null, null], 'the answer stands in the model'); } finally { voids.run = run; }
      } finally { again.el.remove(); }
    } finally { made.el.remove(); }
    return 'ok';
  }, 120000);

  test('void provisions: sent to the project as issues, a new word as a comment, and the answers fetched there (P-1661)', async (assert) => {
    const v = await ready(); const ds = await load(house({})); const r = await v.run(ds.id); const [p] = r.provisions; const topics = new Map(); const comments = []; const got = [];
    const server = { oneTopic: async (_c, _p, guid) => topics.get(guid) || null, comments: async (_c, _p, guid) => comments.filter((c) => c.topic_guid === guid), createViewpoint: async () => ({}), linkTopic: async () => null,
      createTopic: async (_c, _p, body) => { got.push('ny'); topics.set(body.guid, Object.assign({ modified_date: '2026-12-22T10:00:00Z' }, body)); return body; }, updateTopic: async (_c, _p, guid, body) => { got.push(body.topic_status); assert.equal(body.guid, undefined); topics.set(guid, Object.assign({}, topics.get(guid), body)); return body; },
      createComment: async (_c, _p, guid, body) => { got.push('ord'); comments.push(Object.assign({ topic_guid: guid, date: '2026-12-22T11:00:00Z' }, body)); return body; } };
    const options = { type: 'Request', status: 'Open', ext: { topic_status: ['Closed', 'Open', 'Approved', 'Rejected'] } }; const send = async (list) => v.send(server, {}, 'p', await Promise.all(list.map((x) => v.issueOf(x, { t }))), options); const took = () => got.splice(0);
    assert.deepEqual([await send(r.provisions), took()], [{ sent: 2, updated: 0, same: 0 }, ['ny', 'ny']]); assert.deepEqual([await send(r.provisions), took()], [{ sent: 0, updated: 0, same: 2 }, []], 'not again');
    assert.deepEqual(['Avvisad', 'Ej godkänd', 'Godkänd', 'Ny granskning', 'Ny kommentar'].map(v.kindOf), ['refused', 'refused', 'approved', '', ''], 'the ready statuses of Dataregium (P-1702)');
    assert.deepEqual(await v.answersAt(server, {}, 'p', r.provisions), []); const guid = Array.from(topics.keys())[0];
    topics.get(guid).topic_status = 'Approved'; comments.push({ topic_guid: guid, date: '2026-12-22T12:00:00Z', comment: 'Täta efteråt', author: 'granskare' });
    assert.deepEqual((await v.answersAt(server, {}, 'p', r.provisions)).map((x) => [x.p.namn, x.kind, x.note, x.date, x.who]), [['Hål D1', 'approved', 'Täta efteråt', '2026-12-22', 'granskare']]);
    // Moved after that: the old answer is not fetched again, and the project is asked anew.
    const moved = Object.assign({}, p, { answer: { kind: '', status: t('voidprov.status.asked'), date: '2026-12-22', note: t('voidprov.moved') }, found: Object.assign({}, p.found, { opening: Object.assign({}, p.found.opening, { centre: [2.5, 0, 1.055] }) }) }); assert.deepEqual(await v.answersAt(server, {}, 'p', [moved]), []);
    assert.deepEqual([await send([moved]), took()], [{ sent: 0, updated: 1, same: 0 }, ['ord', 'Open']]); topics.get(guid).topic_status = 'Rejected'; assert.deepEqual((await v.answersAt(server, {}, 'p', [moved])).map((x) => [x.kind, x.note]), [['refused', 'Täta efteråt']]);
    // An answer given here goes along where the project has none.
    const other = Object.assign({}, r.provisions[1], { answer: { kind: 'approved', status: '', date: '2026-12-23', note: '' } }); assert.deepEqual([await send([other]), took()], [{ sent: 0, updated: 1, same: 0 }, ['Approved']]);
    return 'ok';
  }, 60000);

  test('void provisions with Python: proposed from a clash, answered, moved after its duct and cut by the core, in IFC4 and IFC 4.3 (P-1660)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const v = await ready(); await D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta'], () => null); await D.require('data/python-bridge').bridge.start(); const wt = D.require('ai/write-tools'); const clash = D.require('analysis/clash'); const near = (a, b) => Math.abs(a - b) < 0.002;
    for (const pure of [false, true]) {
      const ds = await load(house({ pure, provisions: false, duct: { wide: 0.3 } }), 'Kedjan ' + (pure ? '4.3' : '4')); const at = pure ? 'IFC 4.3: ' : 'IFC4: ';
      const apply = async (steps) => { const cs = wt.create('kedja'); for (const s of steps) { const out = wt.call(cs, s.tool, s.args); assert.ok(out.ok, at + s.tool + ' ' + JSON.stringify(out)); } await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id }); };
      const all = async () => (await v.run(ds.id)); const result = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 }); const of = (name) => result.clashes.find((x) => [x.a.namn, x.b.namn].includes(name));
      await apply(await v.propose(result, await v.measure(result, of('D1')))); await apply(await v.propose(result, await v.measure(result, of('R1')), true));
      let r = await all(); const duct = () => r.provisions.find((p) => /LB01/.test(p.namn)); const pipe = () => r.provisions.find((p) => /R1/.test(p.namn));
      assert.deepEqual([duct(), pipe()].map((p) => p.meant.length), [1, 1], at + 'related to what they are for');
      assert.deepEqual(r.provisions.map((p) => [p.typ, p.troubles, p.host && p.host.namn]), [[pure ? 'IfcVirtualElement' : 'IfcBuildingElementProxy', [], 'Vägg'], [pure ? 'IfcVirtualElement' : 'IfcBuildingElementProxy', [], 'Bjälklag']], at + JSON.stringify(r.provisions));
      const size = (x) => [x.found.opening.width, x.found.opening.height].map((n) => Math.round(n * 1000) / 1000); assert.deepEqual([size(duct()), duct().measures.Width, duct().measures.System, pipe().found.round], [[0.4, 0.21], 0.4, 'LB01', true], at + 'the bodies and the sets agree'); assert.ok(near(pipe().measures.Diameter, pipe().found.opening.diameter), at + JSON.stringify([pipe().measures, pipe().found.opening]));
      assert.equal((await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 })).clashes.length, 2, at + 'the provisions are no clashes');
      // Answered with another form and size: across and along in the slab as the set says.
      await apply(v.answer(pipe(), 'changed', { width: 0.5, height: 0.3, note: 'Plats för två', date: '2026-12-20' })); r = await all(); let p = pipe(); assert.deepEqual([p.found.round, size(p), p.measures.Width, p.measures.Diameter, p.answer.kind, p.answer.note], [false, [0.5, 0.3], 0.5, undefined, 'changed', 'Plats för två'], at + JSON.stringify([p.found, p.measures]));
      await apply(v.answer(p, 'changed', { diameter: 0.3 })); await apply(v.answer(p, 'approved', { date: '2026-12-21' }).concat(v.answer(duct(), 'approved', { date: '2026-12-21', by: 'Bygg AB' }))); r = await all(); p = pipe(); assert.deepEqual([p.found.round, p.answer.kind, p.troubles, duct().troubles], [true, 'approved', ['uncut'], ['uncut']], at + JSON.stringify(p));
      await apply(await v.cut(r, p)); r = await all(); assert.deepEqual([pipe().troubles, pipe().found.open], [[], 'open'], at + 'the slab is cut: ' + JSON.stringify(pipe().found));
      // The duct moves: the approval no longer holds, the provision follows, is asked for anew, approved and cut.
      const d1 = duct().through[0]; await apply([{ tool: 'transform_elements', args: { ids: [d1.guid], dx: 0.6, dy: 0, dz: 0.2 } }]); r = await all(); p = duct(); assert.ok(p.outdated && p.near && p.near.namn === 'D1' && p.found.own && p.answer.giver === 'Bygg AB', at + JSON.stringify([p.troubles, p.near]));
      await apply(await v.follow(r, p, 'Luft AB')); r = await all(); p = duct(); assert.deepEqual([p.answer.asker, p.answer.giver], ['Luft AB', ''], at + 'asked anew, by whom'); assert.deepEqual([p.troubles, p.through.map((x) => x.namn), p.answer.kind, v.mayFollow(p)], [[], ['D1'], '', false], at + JSON.stringify(p));
      assert.ok(near(p.found.opening.width, 0.4) && near(p.found.opening.height, 0.21), at + JSON.stringify(p.found.opening));
      await apply(v.answer(p, 'approved')); r = await all(); await apply(await v.cut(r, duct())); r = await all(); assert.deepEqual([duct().troubles, duct().found.open], [[], 'open'], at + 'the wall is cut: ' + JSON.stringify(duct().found));
      assert.equal((await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 })).clashes.length, 0, at + 'and nothing clashes');
      // The holes that are made go along, by the core: moved, of another size, of another form; the wall and the slab have one opening each all the way, where the proposal is and as large (P-2067).
      const voided = async (/** @type {any} */ q) => { const { argsOf } = D.require('analysis/schedule'); const res = await (await datasets.ensureOpen(ds.id)).engine.exec("select attribut from _entities where upper(typ) = 'IFCRELVOIDSELEMENT'"); const list = res[0].values.map((/** @type {any[]} */ x) => argsOf(String(x[0]))); return [list.length, list.filter((/** @type {any[]} */ a) => Number(a[4].r) === q.host.id).map((/** @type {any[]} */ a) => Number(a[5].r))]; };
      const sound = async (/** @type {any} */ q, /** @type {string} */ what) => {
        assert.deepEqual(await voided(q), [2, [q.hole && q.hole.id]], `${at}${what}: one opening each, and it is the proposal's (within 5 mm of its place and its size)`); assert.deepEqual([v.holeOf(q), q.found.open, q.hole.namn, r.holes.length], ['own', 'open', q.namn, 0], `${at}${what}: ${JSON.stringify([q.found, q.hole, q.troubles])}`);
        await apply(v.answer(q, 'approved')); r = await all(); assert.deepEqual([duct(), pipe()].find((x) => x.guid === q.guid).troubles, [], at + what + ', and nothing against it');
      };
      const cutFirst = duct().hole.guid; await sound(duct(), 'as made');
      await apply([{ tool: 'transform_elements', args: { ids: [d1.guid], dx: 0.3, dy: 0, dz: -0.1 } }]); r = await all(); const was = duct().found.opening.centre; const moving = await v.follow(r, duct()); assert.equal(moving[moving.length - 1].tool, 'edit_element');
      await apply(moving); r = await all(); assert.ok(near(duct().found.opening.centre[0], was[0] + 0.3) && near(duct().found.opening.centre[2], was[2] - 0.1) && duct().hole.guid === cutFirst, at + 'the same opening in its new place'); await sound(duct(), 'moved');
      await apply(await v.resize(r, duct(), { width: 0.5, height: 0.3 })); r = await all(); assert.ok(duct().hole && duct().hole.guid === cutFirst && /500 × 300/.test(duct().namn), at + 'the same opening, larger: ' + JSON.stringify([duct().namn, duct().hole])); assert.deepEqual(size(duct()), [0.5, 0.3]); await sound(duct(), 'resized');
      await apply(await v.resize(r, duct(), { diameter: 0.6 })); r = await all(); assert.ok(duct().found.round && duct().hole && duct().hole.guid !== cutFirst, at + 'made anew, round: ' + JSON.stringify([duct().found, duct().hole])); await sound(duct(), 'made round');
      await apply(await v.resize(r, duct(), { diameter: 0.64 })); r = await all(); await sound(duct(), 'a larger round one');
      // In the slab: a round one is made anew where the pipe went, a rectangular one keeps its opening.
      const r1 = pipe().through[0]; await apply([{ tool: 'transform_elements', args: { ids: [r1.guid], dx: -0.7, dy: 0.2, dz: 0 } }]); r = await all(); await apply(await v.follow(r, pipe())); r = await all(); assert.deepEqual(pipe().through.map((/** @type {any} */ x) => x.namn), ['R1']); await sound(pipe(), 'the slab\'s moved');
      await apply(await v.resize(r, pipe(), { width: 0.4, height: 0.3 })); r = await all(); await sound(pipe(), 'the slab\'s made rectangular'); const square = pipe().hole.guid;
      await apply(await v.resize(r, pipe(), { width: 0.5, height: 0.3 })); r = await all(); await sound(pipe(), 'the slab\'s wider'); assert.equal(pipe().hole.guid, square, at + 'the same opening in the slab');
    }
    return 'ok';
  }, 600000);

  /** Waits for something in an element. @param {any} el @param {string} sel */
  const until = async (el, sel) => { const end = Date.now() + 60000; for (;;) { const x = /** @type {any} */ (el.querySelector(sel)); if (x) return x; if (Date.now() > end) throw new Error(sel + ' in ' + el.textContent); await new Promise((r) => setTimeout(r, 30)); } };
  /** A shell that keeps what is opened. @returns {any} */
  function stand() {
    const got = { set: /** @type {any[]} */ ([]), mode: '', told: /** @type {string[]} */ ([]) }; const basic = D.require('ui/basic');
    return { got, ctx: { ui: { button: basic.button, toast: { show: (x) => got.told.push(x) } }, store: { get: () => ({ datasets: [] }), set: (x) => got.set.push(x) }, shell: { log() {}, activate: (x) => { got.mode = x; } } } };
  }
  const opened = async (s) => { const n = s.got.set.length; for (let i = 0; i < 600 && s.got.set.length === n; i++) await new Promise((r) => setTimeout(r, 30)); return (s.got.set.filter((x) => x.openModelAi).pop() || { openModelAi: null }).openModelAi; };

  test('void provisions: Föreslå hål for a clash, and a provision is itself no clash (M9)', async (assert) => {
    await ready(); const clash = D.require('analysis/clash'); const view = D.require('ui/analysis/void-proposal'); const s = stand();
    const find = async (o) => { const ds = await load(house(o)); return [ds, await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 })]; };
    const [ds, r] = await find({ provisions: false }); const c = r.clashes.find((x) => [x.a.namn, x.b.namn].includes('D1')); assert.ok(c, JSON.stringify(r.clashes));
    const el = /** @type {any} */ (view.create(s.ctx, r, c)); const wait = opened(s); el.querySelector('[data-voidprov-propose]').click(); const ai = await wait;
    assert.deepEqual([ai && ai.datasetId, ai && ai.steps.map((x) => x.tool), s.got.told], [ds.id, ['create_element', 'set_properties', 'relate_interference'], []]); const args = ai.steps[0].args;
    assert.deepEqual([args.shape.x, args.shape.y, args.storey], [0.21, 0.21, 'Plan 1']); assert.ok(args.name.includes('LB01') && ai.steps[1].args.properties.some((x) => x.name === 'System' && x.value === 'LB01'), args.name);
    const [, again] = await find({}); assert.equal(again.clashes.filter((x) => [x.a.namn, x.b.namn].some((n) => /^Hål/.test(n))).length, 0, 'the proxies are left out');
    const box2 = /** @type {any} */ (view.create(s.ctx, again, again.clashes.find((x) => [x.a.namn, x.b.namn].includes('D1')))); box2.querySelector('[data-voidprov-propose]').click(); for (let i = 0; i < 600 && !s.got.told.length; i++) await new Promise((r2) => setTimeout(r2, 30));
    assert.deepEqual(s.got.told, [t('voidprov.propose.already', { name: 'Hål D1' })]);
    assert.equal(view.create(s.ctx, r, { a: { typ: 'IfcBeam' }, b: { typ: 'IfcPipeSegment' } }), null, 'a beam is not cut');
    return 'ok';
  }, 120000);

  test('void provisions: a model without any leads on to Krockar, where one is made (G497)', async (assert) => {
    await ready(); const ds = await load(house({ provisions: false })); const s = stand();
    const made = D.require('ui/kinds/void-provision-card').create(s.ctx, ds); document.body.appendChild(made.el);
    try {
      made.el.querySelector('[data-voidprov-run]').click(); const way = await until(made.el, '[data-voidprov-clash]'); (way.querySelector('button') || way).click();
      assert.deepEqual([s.got.set[0].openModelTool, s.got.mode], [{ datasetId: ds.id, tool: 'clash' }, 'kontrollera']);
    } finally { made.el.remove(); }
    return 'ok';
  }, 60000);

  test('void provisions: the card tells of the outdated first, and its answers open as steps (M9)', async (assert) => {
    await ready(); const card = D.require('ui/kinds/void-provision-card'); const ds = await load(house({ answer: 'Godkänt', duct: { wide: 0.4 } })); const s = stand();
    const made = card.create(s.ctx, ds); document.body.appendChild(made.el);
    try {
      made.el.querySelector('[data-voidprov-run]').click(); await until(made.el, '[data-voidprov]'); const items = Array.from(made.el.querySelectorAll('[data-voidprov]'));
      assert.deepEqual(items.map((x) => [x.getAttribute('data-voidprov-status'), x.getAttribute('data-voidprov-troubles')]), [['approved', 'small uncut'], ['asked', '']]);
      assert.ok(items[0].querySelector('[data-voidprov-outdated]') && !items[0].querySelector('[data-voidprov-do="approved"]') && !items[0].querySelector('[data-voidprov-do="cut"]'), 'no hole for one that does not fit');
      assert.equal(made.el.querySelector('[data-voidprov-late]').getAttribute('data-voidprov-late'), '1');
      const width = items[0].querySelector('[data-voidprov-field="width"]'); assert.ok(Number(width.value) === 500, 'the size it needs is filled in: ' + width.value);
      const wait = opened(s); items[0].querySelector('[data-voidprov-do="changed"]').click(); const ai = await wait; assert.deepEqual(ai.steps.map((x) => x.tool), ['edit_element', 'set_properties', 'set_approval']);
      const wait2 = opened(s); items[1].querySelector('[data-voidprov-do="approved"]').click(); const plain = (await wait2).steps[0].args; assert.equal(plain.status, t('voidprov.status.approved')); assert.ok(!plain.given_by_person, 'nobody is named unasked');
    } finally { made.el.remove(); }
    return 'ok';
  }, 120000);

  test('void provisions: the card sends to the model\'s project first after the review, and fetches the answers there (P-1661, P-1662, P-1663)', async (assert) => {
    await ready(); const card = D.require('ui/kinds/void-provision-card'); const sending = D.require('ui/share/defect-send'); const signIn = D.require('ui/sign-in'); const overlays = D.require('ui/overlays');
    const ds = Object.assign({}, await load(house({ answer: 'Godkänt', note: 'Fråga kim@example.org', duct: { x: 2.5 } })), { source: { cde: { connectorId: 'c1', projectId: 'p-1', projectName: 'Kvarnen', host: 'tests' } } }); const s = stand(); s.ctx.ui.dialog = overlays.dialog; s.ctx.ui.toast = { show: (x) => s.got.told.push(x) };
    const topics = new Map(); const calls = []; const was = [sending.projectOf, sending.serverOptions, signIn.ensure]; const real = D.require('platform/tier').shows;
    const opencde = { signedIn: () => true, oneTopic: async (_c, _p, guid) => { calls.push('read'); return topics.get(guid) || null; }, comments: async () => [], createTopic: async (_c, _p, body) => { calls.push('sent'); topics.set(body.guid, body); return body; }, createViewpoint: async () => ({}), linkTopic: async () => null };
    const made = card.create(s.ctx, ds); assert.equal(made.el.querySelector('[data-voidprov-send]'), null, 'nothing to send before the check');
    const dialog = async (sel) => (await until(document, `dialog[open] ${sel}`)).closest('dialog'); const press = (dlg, sel) => dlg.querySelector('.dm-dialog-actions ' + sel).click(); const main = 'dm-button[variant="primary"], dm-button[variant="danger"]';
    const settled = async (n) => { for (let i = 0; i < 600 && s.got.told.length < n; i++) await new Promise((r) => setTimeout(r, 30)); };
    document.body.appendChild(made.el);
    try {
      Object.assign(sending, { projectOf: async () => ({ cde: ds.source.cde, opencde, connector: { id: 'c1' }, name: 'Kvarnen' }), serverOptions: async () => ({ type: 'Request', status: 'Open', ext: { topic_status: ['Open', 'Approved', 'Rejected'], topic_type: ['Request'] } }) }); signIn.ensure = async () => ({ id: 'c1' }); D.require('platform/tier').shows = () => true;
      made.el.querySelector('[data-voidprov-run]').click(); await until(made.el, '[data-voidprov]'); const first = made.el.querySelector('[data-voidprov]');
      assert.ok(first.querySelector('[data-voidprov-apart]') && !first.querySelector('[data-voidprov-do="cut"]'), 'the duct lies elsewhere: ' + first.textContent);
      const wait = opened(s); first.querySelector('[data-voidprov-do="follow"]').click(); const ai = await wait; assert.deepEqual(ai && ai.steps.map((x) => x.tool), ['edit_element', 'set_properties', 'set_approval']);
      const form = first.querySelector('[data-voidprov-form]'); form.value = 'round'; form.dispatchEvent(new Event('change')); assert.ok(first.querySelector('[data-voidprov-field="diameter"]') && !first.querySelector('[data-voidprov-field="width"]'), 'a round one has a diameter');
      const wait2 = opened(s); first.querySelector('[data-voidprov-do="changed"]').click(); assert.equal((await wait2).steps[0].args.shape.profile, 'circle');
      // Cancelled in the review: nothing leaves.
      made.el.querySelector('[data-voidprov-send]').click(); const asked = await dialog('.dm-dialog-actions'); assert.ok(asked.textContent.includes('Kvarnen'), asked.textContent); press(asked, main); press(await dialog('[data-review-issue]'), 'dm-button:not([variant="primary"])');
      for (let i = 0; i < 100 && made.state.busy; i++) await new Promise((r) => setTimeout(r, 30)); assert.deepEqual([calls, made.state.busy], [[], '']);
      let n = s.got.told.length; made.el.querySelector('[data-voidprov-send]').click(); press(await dialog('.dm-dialog-actions'), main); press(await dialog('[data-review-issue]'), main); await settled(n + 1); assert.equal(calls.filter((x) => x === 'sent').length, 2, JSON.stringify([calls, s.got.told])); assert.ok(!JSON.stringify(Array.from(topics.values())).includes('kim@example.org'), 'the address is masked');
      Array.from(topics.values()).forEach((x) => { if (x.title.includes('R1')) Object.assign(x, { topic_status: 'Rejected', modified_author: 'granskare' }); }); made.el.querySelector('[data-voidprov-fetch]').click(); const answers = await until(made.el, '[data-voidprov-answers]'); assert.equal(answers.getAttribute('data-voidprov-answers'), '1', answers.textContent);
      // The one who answered is shown, and the organisation typed for that person goes into the approval; the person does not (P-1758).
      const firm = answers.querySelector('[data-voidprov-firm-of="granskare"]'); assert.ok(firm && firm.getAttribute('label') === t('voidprov.firm.of', { who: 'granskare' }), answers.innerHTML); firm.value = 'Exempelkonstruktören AB'; firm.dispatchEvent(new Event('input'));
      assert.ok(!Array.from(made.el.querySelectorAll('[data-approval-person]')).some((x) => x.value), 'the one who answered is not filled in as the person');
      const wait3 = opened(s); made.el.querySelector('[data-voidprov-answers-open]').click(); const step = (await wait3).steps[0]; assert.deepEqual([step.args.status, step.args.given_by, JSON.stringify(step).includes('granskare')], [t('voidprov.status.refused'), 'Exempelkonstruktören AB', false]);
    } finally { [sending.projectOf, sending.serverOptions, signIn.ensure] = was; D.require('platform/tier').shows = real; for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); made.el.remove(); }
    return 'ok';
  }, 180000);

  test('void provisions: a proposal is dashed in a working drawing and not in a permit\'s (G573)', async (assert) => {
    await ready(); const sheets = D.require('viz/model-sheets'); const wrong = /** @type {string[]} */ ([]); const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const definition = { drawings: [{ kind: 'plan', storey: 'Plan 1', cut: 1 }, { kind: 'section', id: 'A', axis: 'x', at: 2.1 }, { kind: 'elevation', side: 'front' }] };
    for (const pure of [false, true]) {
      const what = pure ? 'IFC 4.3' : 'IFC4'; const ds = await load(house({ pure }), 'Hålritning ' + what); const bare = await load(house({ pure, provisions: false }), 'Utan hål ' + what);
      const build = async (/** @type {any} */ d, /** @type {any} */ o) => (await sheets.sheetsOf(d, definition, undefined, o)).sheets; const dashes = (/** @type {any} */ o) => (D.require('viz/plan-sheet').build(o).pages[0].match(/stroke-dasharray="1.5[ ,]1"/g) || []).length;
      const [mine, permit, none] = [await build(ds, {}), await build(ds, { permit: true }), await build(bare, {})];
      check(mine.length === 3 && permit.length === 3, `${what}: ${mine.length} and ${permit.length} sheets`);
      mine.forEach((/** @type {any} */ o, /** @type {number} */ i) => {
        const facts = (/** @type {any} */ x) => [x.facts.cut, x.facts.elements, x.facts.beyond].join(); check(facts(permit[i]) === facts(none[i]), `${what}, ${o.label}, the permit's: ${facts(permit[i])}, without any: ${facts(none[i])}`);
        check(dashes(permit[i]) === dashes(none[i]), `${what}, ${o.label}: ${dashes(permit[i])} dashed in the permit's, ${dashes(none[i])} without any`); if (i < 2) check(dashes(o) > dashes(permit[i]), `${what}, ${o.label}: ${dashes(o)} dashed, ${dashes(permit[i])} in the permit's`);
      });
    }
    assert.deepEqual(wrong, [], wrong.join('\n'));
  }, 120000);

  test('void provisions: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
