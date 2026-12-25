// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Åtgärdsförslag per clash (P-429; analysis/clash-remedy-core, analysis/clash-remedy and its part of Kollisioner). No network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const created = [];
  const core = D.require('analysis/clash-core').create();
  /** A box turned `a` radians about the origin, as an element. */
  function box(id, x0, y0, z0, x1, y1, z1, a = 0) {
    const pos = [];
    for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z);
    const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    return Object.assign(core.element(id, [core.part(new Float64Array(pos), new Uint32Array(idx))]), { model: 0 });
  }

  test('clash remedy: a duct under a beam goes the short way free, what it then meets is told, and a pipe through a wall gets its hole (P-429)', async (assert) => {
    const remedy = D.require('analysis/clash-remedy-core').create;
    for (const a of [0, 0.5]) {
      const beam = box(1, -2, 0.3, 2.6, 2, 0.5, 2.9, a); const duct = box(2, -0.2, -3, 2.7, 0.2, 3, 3, a); const slab = box(3, -4, -4, 3.1, 4, 4, 3.3, a);
      const got = remedy(core, [beam, duct], duct, beam, { gap: 0.05 });
      assert.deepEqual(got.moves.map((m) => [m.move, m.hits.length]), [[[0, 0, 0.25], 0], [[0, 0, -0.45], 0]], 'up and down, not sideways through the beam');
      const under = remedy(core, [beam, duct, slab], duct, beam, { gap: 0.05 });
      assert.deepEqual(under.moves.map((m) => [m.distance, m.hits.map((x) => x.id)]), [[0.45, []], [0.25, [3]]], 'the slab above turns the order');
      const wall = box(4, -2.5, -0.1, 0, 2.5, 0.1, 3, a); const pipe = box(5, -0.055, -1, 1, 0.055, 1, 1.11, a);
      const hole = remedy(core, [wall, pipe], pipe, wall, { gap: 0.05, host: wall, through: pipe }).opening;
      assert.deepEqual([hole.width, hole.height, hole.flat], [0.21, 0.21, false]);
      assert.ok(Math.abs(hole.across[0] * hole.normal[0] + hole.across[1] * hole.normal[1]) < 1e-9 && Math.abs(Math.hypot(...hole.across) - 1) < 1e-9, 'the way of its width');
      assert.ok(Math.hypot(hole.centre[0], hole.centre[1], hole.centre[2] - 1.055) < 1e-6, JSON.stringify(hole.centre));
      const post = box(6, 1, -0.05, 0, 1.1, 0.05, 1, a);
      const side = remedy(core, [wall, post], post, wall, { gap: 0.05 }).moves;
      assert.ok(side.length === 2 && Math.abs(side[0].distance - 0.2) < 0.006 && Math.abs(side[0].move[0] * Math.cos(a) + side[0].move[1] * Math.sin(a)) < 1e-5, 'across the turned wall: ' + JSON.stringify(side));
      assert.equal(remedy(core, [wall, post], post, wall, { gap: 0.05, host: wall, through: post }).opening, null, 'what ends in the wall goes not through it');
    }
    const r = D.require('analysis/clash-remedy');
    assert.equal(r.yields({ a: { typ: 'IfcWall' }, b: { typ: 'IfcBeam' } }, 'a'), 'b', 'a wall does not give way to a beam');
    assert.deepEqual(r.inStorey([1, 0, 0.2], null, Math.PI / 2), { dx: 0, dy: -1, dz: 0.2 }, 'in a storey turned a quarter');
    // A linked file turned a quarter about the up axis: its own x is the host's y.
    assert.deepEqual(r.inStorey([0, 1, 0], [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 5, 6, 7, 1], 0), { dx: 1, dy: 0, dz: 0 });
    return 'ok';
  });

  test('clash remedy: the hole becomes a step in the file of the wall or the slab, whatever the storey, the turn and the file\'s place (P-429)', async (assert) => {
    const r = D.require('analysis/clash-remedy');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'hal.ifc', storeys: ['Plan 1', 'Plan 2'] });
    // On the second storey, 3 m up: a wall 6 m along x from (1, 2), its foot half a metre under the storey, with its axis, which begins 0.1 m before the wall's origin; and a slab.
    const line = m.add(`IFCPOLYLINE((#${m.add('IFCCARTESIANPOINT((-0.1,0.))')},#${m.add('IFCCARTESIANPOINT((6.,0.))')}))`);
    const guid = m.G(); const shape = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION($,'Axis','Curve2D',(#${line}))`)}))`);
    const wall = m.add(`IFCWALL('${guid}',$,'Vägg',$,$,#${m.place(1, 2, 2.5)},#${shape},$,$)`);
    const slab = m.add(`IFCSLAB('${m.G()}',$,'Bjälklag',$,$,#${m.place(0, 0, 2.8)},#${m.box(8, 5, 0.2)},$,.FLOOR.)`);
    m.contain(m.storeys[1], [wall, slab]);
    const bytes = new TextEncoder().encode(m.text());
    const inWall = { width: 0.3, height: 0.2, centre: [4, 2, 4.1], normal: [0, 1, 0], across: [-1, 0, 0], flat: false };
    const el = { id: wall, guid, typ: 'IfcWall', vaning: 'Plan 2' };
    const want = [{ tool: 'create_opening', args: { wall_id: guid, offset: 2.85, sill: 1.5, width: 0.3, height: 0.2, fill: null, name: null } }];
    assert.deepEqual(await r.holeIn(bytes, null, el, inWall), want, 'from the wall\'s own start and foot');
    // The file laid a quarter about the up axis and moved: its (x, y, z) stands at (5 - y, 6 + x, 7 + z) of the host's.
    const matrix = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 5, 7, -6, 1];
    assert.deepEqual(await r.holeIn(bytes, matrix, el, Object.assign({}, inWall, { centre: [3, 10, 11.1], normal: [1, 0, 0], across: [0, 1, 0] })), want, 'the same hole in a file placed elsewhere');
    const through = { width: 0.4, height: 0.2, centre: [3, 1, 2.9], normal: [0, 0, 1], across: [1, 0, 0], flat: true };
    const cut = await r.holeIn(bytes, null, { id: slab, guid: '', typ: 'IfcSlab', vaning: 'Plan 2' }, through);
    assert.deepEqual([cut[0].tool, cut[0].args.slab_id, cut[0].args.outline], ['create_slab_opening', slab, [[2.8, 0.9], [3.2, 0.9], [3.2, 1.1], [2.8, 1.1]]]);
    assert.deepEqual(await r.holeIn(bytes, null, { id: slab, guid: '', typ: 'IfcRoof', vaning: 'Plan 2' }, through), [], 'a roof is cut by hand');
    const wt = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = wt.create('hal');
    for (const step of want.concat(cut)) { const out = wt.call(cs, step.tool, step.args); assert.ok(out.ok, JSON.stringify(out)); }
    return 'ok';
  }, 30000);

  test('clash remedy: the proposals of a clash in a file, and the move as a step in Ändringar (P-429)', async (assert) => {
    const { house } = D.require('tests/house-fixture');
    const made = house({ furniture: [['Skap', 0, [3.9, 0.5, 0], [4.05, 1.5, 2], 'NOTDEFINED']] });
    const ds = await D.require('io/import').run(new File([made.text], 'forslag.ifc'), { format: 'model' }, null, 'Förslagsprov');
    created.push(ds.id);
    const clash = D.require('analysis/clash');
    const result = await clash.run({ a: { datasetId: ds.id, types: ['IfcFurniture'] }, b: { datasetId: ds.id, types: ['IfcWall'] }, mode: 'intersection', tolerance: 0.002 });
    assert.equal(result.clashes.length, 1, JSON.stringify(result.clashes.map((c) => [c.a.namn, c.b.namn])));
    const view = await D.ensure(['kontrollera'], () => D.require('ui/analysis/clash-remedy'));
    const basic = D.require('ui/basic'); const set = []; let mode = '';
    const el = view.create({ ui: { button: basic.button, toast: { show(x) { throw new Error(x); } } }, store: { set: (x) => set.push(x) }, shell: { activate: (x) => { mode = x; } } }, result, { clash: result.clashes[0], sort: { moves: 'a' } });
    document.body.appendChild(el);
    const until = async (sel) => { const end = Date.now() + 60000; for (;;) { const x = el.querySelector(sel); if (x) return x; if (Date.now() > end || el.querySelector('.dm-error')) throw new Error(el.textContent); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      /** @type {any} */ (el.querySelector('[data-clash-remedy-find]')).click();
      const first = await until('[data-clash-remedy-move]');
      assert.ok(el.textContent.includes('Skap') && first.getAttribute('data-clash-remedy-move') === '0' && first.textContent.includes('100'), el.textContent);
      assert.ok(el.textContent.includes(t('clash.remedy.judge')));
      /** @type {any} */ (el.querySelector('[data-clash-remedy-open="0"]')).click();
      for (let i = 0; i < 300 && !mode; i++) await new Promise((r) => setTimeout(r, 30));
      assert.equal(mode, 'rita');
      const step = set[0].openModelAi.steps[0];
      assert.deepEqual([set[0].openModelAi.datasetId, step.tool, step.args.dy, step.args.dz], [ds.id, 'transform_elements', 0, 0]);
      assert.ok(Math.abs(step.args.dx + 0.1) < 0.006, JSON.stringify(step.args));
      const wt = await D.ensure(['model-new'], () => D.require('ai/write-tools'));
      const out = wt.call(wt.create('forslag'), step.tool, step.args);
      assert.ok(out.ok, JSON.stringify(out));
    } finally { el.remove(); }
    return 'ok';
  }, 120000);

  test('clash remedy: insulation moves with its pipe, which gives way for both, and the hole is made for both and never in it (P-1592)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'isolerat.ifc' }); const ids = {}; const guid = {};
    const part = (key, cls, kind, at, size) => { guid[key] = m.G(); ids[key] = m.add(`${cls}('${guid[key]}',$,'${key}',$,$,#${m.place(...at)},#${m.box(...size)},$,.${kind}.)`); };
    // A pipe with its insulation in two lengths, one of each way of saying it, through a slab and beside a column that only the insulation meets.
    part('Ror', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0, 0, 0], [0.1, 0.1, 3]); part('Isolering', 'IFCCOVERING', 'INSULATION', [0, 0, 0], [0.3, 0.3, 1.5]); part('Lamell', 'IFCCOVERING', 'INSULATION', [0, 0, 1.5], [0.3, 0.3, 1.5]);
    part('Bjalklag', 'IFCSLAB', 'FLOOR', [0, 0, 1], [4, 4, 0.2]); part('Pelare', 'IFCCOLUMN', 'COLUMN', [0.2, 0, 1.3], [0.2, 0.2, 1.7]);
    m.aggregate(ids.Ror, [ids.Isolering]); m.add(`IFCRELCOVERSBLDGELEMENTS('${m.G()}',$,$,$,#${ids.Ror},(#${ids.Lamell}))`); m.contain(m.storeys[0], ['Ror', 'Lamell', 'Bjalklag', 'Pelare'].map((k) => ids[k]));
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Isolerat'); created.push(ds.id);
    const remedy = await D.ensure(['kontrollera'], () => D.require('analysis/clash-remedy'));
    const result = await D.require('analysis/clash').run({ a: { datasetId: ds.id, types: ['IfcCovering', 'IfcPipeSegment'] }, b: { datasetId: ds.id, types: ['IfcSlab', 'IfcColumn'] }, mode: 'intersection', tolerance: 0.002 });
    const of = (x, y) => result.clashes.find((c) => c.a.namn === x && c.b.namn === y);
    assert.deepEqual(result.clashes.map((c) => c.a.namn + '+' + c.b.namn).sort(), ['Isolering+Bjalklag', 'Isolering+Pelare', 'Lamell+Pelare', 'Ror+Bjalklag']);
    assert.equal(remedy.yields(of('Isolering', 'Bjalklag'), 'b'), 'a', 'the insulation of a pipe is no host');
    const clash = of('Lamell', 'Pelare'); const got = await remedy.propose(result, clash, { moves: 'a' });
    assert.deepEqual([got.mover.namn, got.with.map((x) => x.namn).sort(), got.host, got.opening], ['Ror', ['Isolering', 'Lamell'], null, null]);
    const move = got.moves[0]; assert.ok(Math.abs(move.move[0] + 0.1) < 0.006 && Math.abs(move.move[1]) < 1e-6 && !move.move[2], 'reckoned from the insulation: ' + JSON.stringify(got.moves));
    assert.ok(got.moves.every((x) => x.hits.every((h) => !['Ror', 'Isolering', 'Lamell'].includes(h.namn))), 'its own parts are nothing it meets: ' + JSON.stringify(got.moves));
    const [step] = await remedy.stepsOf(result, got.mover, move.move, got.with);
    assert.deepEqual([step.tool, step.args.ids[0], step.args.ids.slice().sort()], ['transform_elements', guid.Ror, [guid.Ror, guid.Isolering, guid.Lamell].sort()], 'one step for them all');
    for (const [name, moves] of [['Isolering', 'a'], ['Isolering', 'b'], ['Ror', 'a']]) {
      const hole = await remedy.propose(result, of(name, 'Bjalklag'), { moves });
      assert.deepEqual([hole.mover.namn, hole.host.namn, hole.opening.width, hole.opening.height], ['Ror', 'Bjalklag', 0.4, 0.4], 'in the slab, for the pipe and its insulation');
    }
    const view = D.require('ui/analysis/clash-remedy'); const basic = D.require('ui/basic'); const box = document.createElement('div'); box.style.cssText = 'position:absolute; left:-10000px; width:420px;';
    box.appendChild(view.create({ ui: { button: basic.button, toast: { show(x) { throw new Error(x); } } }, store: { set() {} }, shell: { activate() {} } }, result, { clash, sort: { moves: 'a' } })); document.body.appendChild(box);
    try {
      /** @type {any} */ (box.querySelector('[data-clash-remedy-find]')).click();
      for (let i = 0; i < 1000 && !box.querySelector('[data-clash-remedy-move]') && !box.querySelector('.dm-error'); i++) await new Promise((r) => setTimeout(r, 30));
      assert.ok(box.querySelector('[data-clash-remedy-with="2"]') && box.textContent.includes(D.require('ui/thing-words').rowWords({ typ: 'IfcPipeSegment', namn: 'Ror' })) && !/IfcPipe/.test(box.textContent), box.textContent);
    } finally { box.remove(); }
    return 'ok';
  }, 120000);

  test('clash remedy: what a pipe is connected to is told, since a move of it alone leaves that behind (P-429)', async (assert) => {
    const remedy = await D.ensure(['kontrollera'], () => D.require('analysis/clash-remedy')); const network = D.require('analysis/network-checks'); const load = network.load;
    const parts = [1, 2, 3, 4].map((id) => ({ id, guid: '', typ: 'IfcPipeSegment', namn: 'R' + id }));
    const port = (id, of) => [{ id, typ: 'IFCDISTRIBUTIONPORT', args: ['', null, '', null, null, null, null, null, null, null] }, { id: id + 50, typ: 'IFCRELCONNECTSPORTTOELEMENT', args: ['', null, null, null, { r: id }, { r: of }] }];
    const join = (id, a, b) => ({ id, typ: 'IFCRELCONNECTSPORTS', args: ['', null, null, null, { r: a }, { r: b }, null] });
    const net = network.networkOf(parts, [...port(11, 1), ...port(12, 2), ...port(13, 2), ...port(14, 3), join(90, 11, 12), join(91, 13, 14)]);
    network.load = async () => ({ elements: parts, net });
    try {
      assert.deepEqual([await remedy.joinedTo({ datasetId: 'x', id: 2 }), await remedy.joinedTo({ datasetId: 'x', id: 4 }), await remedy.joinedTo({ datasetId: 'x', id: 99 })], [['IfcPipeSegment R1', 'IfcPipeSegment R3'], [], []]);
    } finally { network.load = load; }
    return 'ok';
  });

  test('clash remedy: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
