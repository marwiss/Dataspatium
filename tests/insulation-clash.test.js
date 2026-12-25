// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The insulation of pipes and ducts as a tool (P-1603: analysis/network-run, data/insulation, ui/bearbeta/insulate-tool), and what the
 * clash check does with it, with parts that hang together, with service spaces and with the model's own distances (P-1604:
 * engines/ifc/clearances, analysis/clash, analysis/clash-matrix, ui/analysis/clash-distances). Made-up data; no network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {any} */ fn, /** @type {number} */ most, /** @type {string} */ label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > most) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** Two pipes with a bend between, a tee, two more pipes at it, one of them to a transition and a pipe beyond, and a radiator at the other. */
  function network() {
    const parts = [[1, 'IfcPipeSegment', 2], [2, 'IfcPipeFitting', 2], [3, 'IfcPipeSegment', 2], [4, 'IfcPipeFitting', 3], [5, 'IfcPipeSegment', 2], [6, 'IfcPipeFitting', 2], [7, 'IfcPipeSegment', 2], [8, 'IfcPipeSegment', 2], [9, 'IfcSpaceHeater', 1]];
    const entities = /** @type {any[]} */ ([]); let next = 100;
    for (const [id, , n] of parts) for (let i = 0; i < Number(n); i++) entities.push({ id: Number(id) * 10 + i, typ: 'IFCDISTRIBUTIONPORT', args: ['', null, '', null, null, null, null, null, null, null] }, { id: next++, typ: 'IFCRELCONNECTSPORTTOELEMENT', args: ['', null, null, null, { r: Number(id) * 10 + i }, { r: id }] });
    for (const [a, b] of [[11, 20], [21, 30], [31, 40], [41, 50], [51, 60], [61, 70], [42, 80], [81, 90]]) entities.push({ id: next++, typ: 'IFCRELCONNECTSPORTS', args: ['', null, null, null, { r: a }, { r: b }, null] });
    entities.push({ id: 200, typ: 'IFCDISTRIBUTIONSYSTEM', args: ['s', null, 'VS1', null, null, null, { e: 'HEATING' }] }, { id: 201, typ: 'IFCRELASSIGNSTOGROUP', args: ['', null, null, null, [1, 2, 3, 9].map((r) => ({ r })), null, { r: 200 }] });
    return D.require('analysis/network-checks').networkOf(parts.map(([id, typ]) => ({ id, guid: 'g' + id, typ, namn: 'N' + id })), entities);
  }

  test('insulation P-1603: a run goes through bends to the next branch, change of size or appliance', async (assert) => {
    const { runOf, joined, keyOf } = await D.ensure(['analysera', 'kontrollera'], () => D.require('analysis/network-run')); const net = network(); const kinds = new Map([[2, 'BEND'], [4, 'JUNCTION'], [6, 'TRANSITION']]);
    const sorted = (/** @type {number} */ id) => runOf(net, id, kinds).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
    assert.deepEqual([sorted(1), sorted(2), sorted(3)], [[1, 2, 3], [1, 2, 3], [1, 2, 3]], 'the same from every part of it');
    assert.deepEqual([sorted(5), sorted(7), sorted(8)], [[5], [7], [8]], 'not past the transition, nor to the radiator');
    assert.deepEqual([sorted(4), sorted(9), runOf(net, 99, kinds)], [[4], [9], []]);
    assert.deepEqual(runOf(net, 5).sort(), [5, 6, 7], 'a fitting whose kind nothing says is gone through');
    assert.ok(joined(net).has(keyOf(3, 2)) && !joined(net).has(keyOf(1, 3)), 'only what meets hangs together');
  });

  test('insulation P-1603: the parts taken, what is insulated already, and the steps with and without a material', async (assert) => {
    const [ins, tool] = await D.ensure(['bearbeta', 'ai', 'analysera', 'kontrollera'], () => [D.require('data/insulation'), D.require('ui/bearbeta/insulate-tool')]);
    const got = { net: network(), kinds: new Map([[2, 'BEND'], [4, 'JUNCTION'], [6, 'TRANSITION']]) };
    assert.deepEqual([ins.partsOf(got, [3], 'part'), ins.partsOf(got, [3], 'run').sort(), ins.partsOf(got, [3], 'system').sort(), ins.partsOf(got, [9], 'run')], [[3], [1, 2, 3], [1, 2, 3], []], 'the radiator of the system is no pipe');
    const own = new Map([[2, [77]]]);
    assert.deepEqual(tool.stepFor([1, 2, 3], { thickness: 0.05, own }), [
      { tool: 'create_coverings', args: { ids: [1, 3], predefined_type: 'INSULATION', thickness: 0.05, type: null, name: null } }, { tool: 'update_coverings', args: { ids: [77], thickness: 0.05 } }]);
    const [type, cover] = tool.stepFor(['new-1'], { thickness: 0.04, material: ' Mineralull ' });
    assert.deepEqual([type.tool, type.args.kind, type.args.predefined_type, type.args.layers.length, type.args.layers[0].material], ['define_type', 'covering', 'INSULATION', 1, 'Mineralull']);
    assert.ok(/Mineralull/.test(type.args.name) && /40/.test(type.args.name), type.args.name);
    assert.deepEqual(cover.args(['new-2']), { ids: ['new-1'], predefined_type: 'INSULATION', thickness: null, type: 'new-2', name: null }, 'a type has its thickness in its layer');
    const cs = D.require('ai/write-tools').create('t'); const out = D.require('ai/write-tools').call(cs, 'define_type', type.args);
    assert.ok(out.ok, 'the type as the step takes it: ' + JSON.stringify(out));
  });

  test('service space P-1604: the box before the side clicked, in the element\'s own axes', async (assert) => {
    const ins = await D.ensure(['bearbeta', 'ai', 'analysera', 'kontrollera'], () => D.require('data/insulation'));
    // Turned a quarter: its x is the model's y, and its y the other way along the model's x.
    const place = { o: [10, 5, 1], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] };
    const pos = []; for (const x of [9.5, 10.5]) for (const y of [4, 6]) for (const z of [1, 3]) pos.push(x, y, z);
    const box = ins.boxOf(pos, place);
    assert.deepEqual([box.min, box.max], [[-1, -0.5, 0], [1, 0.5, 2]]);
    const side = ins.sideOf(box, ins.inAxes([9.5, 5.2, 2], place)); assert.deepEqual([side.axis, side.way], [1, 1]);
    assert.deepEqual(ins.spaceAt(box, side, { out: 1.2 }), { x: 2, y: 1.2, depth: 2, at: [0, 1.1, 0] });
    assert.deepEqual(ins.spaceAt(box, { axis: 0, way: -1 }, { out: 0.8, more: 0.1, height: 2.1 }), { x: 0.8, y: 1.2, depth: 2.1, at: [-1.4, 0, 0] });
    assert.deepEqual(ins.spaceAt(box, { axis: 2, way: 1 }, { out: 0.5 }), { x: 2, y: 1, depth: 0.5, at: [0, 0, 2] }, 'above');
    assert.equal(ins.sideOf(box, [0, 0, 2.1], true).axis, 1, 'seen from above only the upright sides');
  });

  test('service space P-1604: tools that the core has no operation for are offered nowhere', async (assert) => {
    const [forms, order, catalogue] = await D.ensure(['bearbeta', 'ai'], () => [D.require('ui/bearbeta/form-tools'), D.require('ui/bearbeta/tool-order'), D.require('ai/model-ops')]); D.require('ui/bearbeta/model-tools');
    const has = !!catalogue.OPERATIONS.set_clearance;
    assert.deepEqual([forms.MISSING.includes('insulate'), order.forOne({ type: 'IfcPipeSegment' }, false).rest.includes('insulate'), order.forOne({ type: 'IfcFan' }, false).rest.includes('servicespace')], [!has, has, has]);
    if (has) {
      const w = D.require('ai/write-tools'); const cs = w.create('t'); const call = (/** @type {string} */ tool, /** @type {any} */ args) => w.call(cs, tool, args);
      const box = { x: 1, y: 1.2, depth: 2, at: [0, -1.1, 0] };
      for (const [tool, args] of [['set_clearance', { id: 4, box, name: null }], ['set_clearance', { id: 4, box: null, name: null }], ['update_coverings', { ids: [77], thickness: 0.05 }], ['create_coverings', { ids: [1, 3], predefined_type: 'INSULATION', thickness: 0.05, type: null, name: null }]]) {
        const out = call(tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out));
      }
      for (const op of cs.ops) assert.ok(!/ai\.change|undefined|\{/.test(w.describe(op)), w.describe(op));
      for (const [tool, args] of [['set_clearance', { id: 4, box: Object.assign({}, box, { depth: 0 }) }], ['set_clearance', { id: 4, box: Object.assign({}, box, { at: [0, 0] }) }], ['update_coverings', { ids: [77], thickness: 0.05, height: 2.4 }]]) assert.ok(call(tool, args).error, tool + ' ' + JSON.stringify(args));
    }
    return has ? 'the core has set_clearance' : 'the core has no set_clearance yet';
  });

  /** An air handling unit with a service space in front, a pipe in it and another unit whose space only meets the first's; a pipe in a bend, both insulated, and one through the insulation; and two pipes 80 mm apart. */
  function plant() {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'fri plats.ifc' }); const ids = /** @type {Record<string, number>} */ ({});
    const ctx = Number((/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text()) || [])[1]);
    const part = (/** @type {string} */ key, /** @type {string} */ cls, /** @type {string} */ kind, /** @type {number[]} */ at, /** @type {number[]} */ size) => (ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place(...at)},#${m.box(...size)},$,.${kind}.)`));
    const unit = (/** @type {string} */ key, /** @type {number[]} */ at, /** @type {number} */ front) => {
      const reps = [['Body', [1, 1, 2], [0, 0]], ['Clearance', [1, 1, 2], [0, front]]].map(([name, size, mid]) => {
        const s = /** @type {number[]} */ (size); const p = /** @type {number[]} */ (mid);
        const prof = m.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${m.add(`IFCAXIS2PLACEMENT2D(#${m.add(`IFCCARTESIANPOINT((${p[0].toFixed(1)},${p[1].toFixed(1)}))`)},$)`)},${s[0].toFixed(1)},${s[1].toFixed(1)})`);
        const solid = m.add(`IFCEXTRUDEDAREASOLID(#${prof},#${m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},#${m.add('IFCDIRECTION((0.,0.,1.))')},${s[2].toFixed(1)})`);
        return m.add(`IFCSHAPEREPRESENTATION(#${ctx},'${name}','SweptSolid',(#${solid}))`);
      });
      ids[key] = m.add(`IFCUNITARYEQUIPMENT('${m.G()}',$,'${key}',$,$,#${m.place(...at)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,'med (plats), #1',${m.list(reps)})`)},$,.AIRHANDLER.)`);
    };
    unit('Aggregat', [0, 0, 0], -1); unit('Granne', [0, -2.6, 0], 1); part('Ror i vagen', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [0.2, -0.8, 0], [0.1, 0.1, 2]);
    part('Ror', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [8, 0, 0], [0.1, 0.1, 2]); part('Boj', 'IFCPIPEFITTING', 'BEND', [8, 0, 1.9], [0.1, 0.1, 0.3]);
    part('Isolering ror', 'IFCCOVERING', 'INSULATION', [8, 0, 0], [0.3, 0.3, 2]); part('Isolering boj', 'IFCCOVERING', 'INSULATION', [8, 0, 1.9], [0.3, 0.3, 0.3]); part('Korsande', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [8.12, 0, 0], [0.1, 0.1, 1]);
    part('Par 1', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [14, 0, 0], [0.1, 0.1, 2]); part('Par 2', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [14.18, 0, 0], [0.1, 0.1, 2]);
    m.aggregate(ids.Ror, [ids['Isolering ror']]); m.aggregate(ids.Boj, [ids['Isolering boj']]);
    const port = (/** @type {string} */ key) => { const p = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'p',$,$,$,$,.SOURCEANDSINK.,.PIPE.,.HEATING.)`); m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${ids[key]},(#${p}))`); return p; };
    m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port('Ror')},#${port('Boj')},$)`);
    m.contain(m.storeys[0], Object.values(ids).filter((id) => id !== ids['Isolering ror'] && id !== ids['Isolering boj']));
    return { m, ids };
  }
  const pairsOf = (/** @type {any} */ got) => got.clashes.map((/** @type {any} */ c) => (c.kind === 'space' ? `${c.a.namn} < ${c.b.namn}` : [c.a.namn, c.b.namn].sort().join(' + '))).sort();

  test('service space P-1604: what stands in it is found, not the space that meets it nor its own body, and parts that hang together are left out', async (assert) => {
    const { m } = plant(); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Fri plats'); const datasets = D.require('data/datasets');
    try {
      const [clash, matrix, store, triage] = await D.ensure(['analysera', 'kontrollera'], () => [D.require('analysis/clash'), D.require('analysis/clash-matrix'), D.require('data/clash-store'), D.require('analysis/clash-triage')]);
      const got = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002, touches: true });
      assert.deepEqual([pairsOf(got), got.own, got.joined], [['Aggregat < Ror i vagen', 'Isolering ror + Korsande'], 2, 4], JSON.stringify(pairsOf(got)));
      const found = got.clashes.find((/** @type {any} */ c) => c.kind === 'space'); const row = triage.triage(got)[got.clashes.indexOf(found)];
      assert.ok(row.severity === 'major' && /^clash\/space\//.test(clash.keyOf(found)) && clash.keyOf(found) !== clash.keyOf(Object.assign({}, found, { kind: 'intersection' })), row.severity);
      const text = clash.topicText ? clash.topicText(found, D.t).description : (await clash.issueOf(found, { t: D.t, scope: 'x', colors: {} })).description;
      assert.ok(text.includes(D.t('clash.kind.space')) && !/clash\./.test(text), text);
      assert.deepEqual(pairsOf(await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002, spaces: false })), ['Isolering ror + Korsande']);
      // One class against another: the space of A's, and the space of B's.
      for (const [a, b] of [['IfcUnitaryEquipment', 'IfcPipeSegment'], ['IfcPipeSegment', 'IfcUnitaryEquipment']]) assert.deepEqual(pairsOf(await clash.run({ a: { datasetId: ds.id, types: [a] }, b: { datasetId: ds.id, types: [b] }, mode: 'intersection' })), ['Aggregat < Ror i vagen'], a);

      const types = () => ['IfcUnitaryEquipment', 'IfcPipeSegment', 'IfcPipeFitting', 'IfcCovering']; const over = (/** @type {any} */ distances) => matrix.run({ a: ds.id, b: ds.id }, { typesOf: types, distances });
      const plain = await over(null); assert.deepEqual([pairsOf(plain), plain.checks.find((/** @type {any} */ k) => k.id === 'space').count], [['Aggregat < Ror i vagen', 'Isolering ror + Korsande'], 1]);
      await store.setDistances(ds.id, { 'pipes-pipes': { hard: 5, clearance: 100, source: 'Samordningsanvisning' } }); const kept = await store.distances(ds.id);
      assert.deepEqual(kept, { 'pipes-pipes': { hard: 5, clearance: 100, source: 'Samordningsanvisning' } });
      const mine = await over(kept); assert.ok(pairsOf(mine).includes('Par 1 + Par 2'), JSON.stringify(pairsOf(mine)));
      const review = D.require('analysis/clash-review'); assert.ok(review.signature(plain) !== review.signature(mine), 'a check with other distances is not compared with it');
      await store.setDistances(ds.id, {}); assert.deepEqual(await store.distances(ds.id), {});
    } finally { await datasets.remove(ds.id).catch(() => {}); }
  }, 180000);

  test('clash on the server P-1773: its report loses the pipe with its own insulation and the parts that hang together, not a twin', async (assert) => {
    const { m, ids } = plant(); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Serverkontroll');
    try {
      const clash = await D.ensure(['analysera', 'kontrollera'], () => D.require('analysis/clash'));
      const side = (/** @type {string} */ key) => ({ id: ids[key], guid: '', type: 'IfcPipeSegment', name: key, document_id: 'd', version_index: 1 });
      const pairs = [['Ror', 'Isolering ror'], ['Isolering ror', 'Korsande'], ['Ror', 'Boj'], ['Boj', 'Isolering ror'], ['Isolering ror', 'Isolering boj']];
      const report = { id: 'r', state: 'done', request: { mode: 'intersection' }, clashes: pairs.concat([['Ror', 'Boj']]).map(([a, b], i) => ({ a: side(a), b: side(b), kind: 'intersection', depth: 0.05, point: [8, 0, 1], twin: i === 5 })) };
      const got = await clash.leaveOut(clash.fromServer(report, [{ datasetId: ds.id, documentId: 'd', versionIndex: 1 }]));
      assert.deepEqual([got.clashes.map((/** @type {any} */ c) => [c.a.namn, c.b.namn, c.kind, c.index]), got.own, got.joined], [[['Isolering ror', 'Korsande', 'intersection', 1], ['Ror', 'Boj', 'twin', 5]], 1, 3], JSON.stringify(got.clashes));
      const other = clash.fromServer(Object.assign({}, report, { clashes: [Object.assign({}, report.clashes[2], { b: Object.assign(side('Boj'), { document_id: 'e' }) })] }), [{ datasetId: ds.id, documentId: 'd', versionIndex: 1 }, { datasetId: 'another', documentId: 'e', versionIndex: 1 }]);
      assert.deepEqual([(await clash.leaveOut(other)).clashes.length, other.own, other.joined], [1, 0, 0], 'the same numbers in two files are not the same parts');
    } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('profile insulation P-1772: a body is made wider across and never longer, a hollow one only outside, and a bend not at all', async (assert) => {
    const { widen } = (await D.ensure(['engines'], () => D.require('engines/ifc/profile-reach'))).core(); const turn = (/** @type {number[]} */ p) => { const [c, s] = [Math.cos(0.7), Math.sin(0.7)]; return [100 + p[0] * c - p[2] * s, 50 + p[1], p[0] * s + p[2] * c]; };
    /** A tube along z, askew in the model. */
    const tube = (/** @type {number} */ r, /** @type {number} */ inner, /** @type {number} */ long, /** @type {number} */ n, bend = 0) => {
      const pos = /** @type {number[]} */ ([]); const idx = /** @type {number[]} */ ([]); const ring = (/** @type {number} */ q, /** @type {number} */ z) => { const at = pos.length / 3; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * (i + 0.5)) / n; pos.push(...turn([q * Math.cos(a) + bend * z * z, q * Math.sin(a), z])); } return at; };
      const wall = (/** @type {number} */ a, /** @type {number} */ b) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(a + i, a + j, b + i, a + j, b + j, b + i); } };
      const levels = bend ? [0, long / 3, (2 * long) / 3, long] : [0, long]; const outer = levels.map((z) => ring(r, z)); for (let i = 1; i < outer.length; i++) wall(outer[i - 1], outer[i]);
      if (inner) { const a = ring(inner, 0); const b = ring(inner, long); wall(b, a); wall(outer[outer.length - 1], b); wall(a, outer[0]); }
      return [{ pos, idx }];
    };
    const sizes = (/** @type {any[]} */ parts, /** @type {number} */ n) => { const back = []; for (let i = 0; i < parts[0].pos.length; i += 3) { const [x, y, z] = [parts[0].pos[i] - 100, parts[0].pos[i + 1] - 50, parts[0].pos[i + 2]]; const [c, s] = [Math.cos(0.7), Math.sin(0.7)]; back.push([x * c + z * s, y, z * c - x * s]); } const r = back.map((p) => Math.hypot(p[0], p[1])); return [r[0], r[2 * n] || 0, Math.min(...back.map((p) => p[2])), Math.max(...back.map((p) => p[2]))].map((v) => Math.round(v * 1000) / 1000 + 0); };
    const pipe = tube(0.05, 0.04, 2, 24); assert.ok(widen(pipe, 0.05, 0.2)); const [out, inside, from, to] = sizes(pipe, 24); assert.ok(out >= 0.1 && out < 0.101 && inside === 0.04 && from === 0 && to === 2, JSON.stringify([out, inside, from, to]));
    const duct = tube(Math.hypot(0.1, 0.1), Math.hypot(0.09, 0.09), 1, 4); assert.ok(widen(duct, 0.05, Math.hypot(0.3, 0.3))); assert.deepEqual(sizes(duct, 4), [0.212, 0.127, 0, 1], 'each side goes 50 mm out');
    const wide = tube(0.1, 0.04, 2, 24); const was = wide[0].pos.slice(); assert.equal(widen(wide, 0.05, 0.2), false, 'the body has the insulation already'); assert.deepEqual(wide[0].pos, was);
    assert.equal(widen(tube(0.05, 0, 1, 12, 0.3), 0.05, 0.2), false, 'a bend that is not said to be one'); assert.equal(widen([], 0.05, 0.2), false);
    return 'ok';
  });

  test('profile insulation P-1808: a bend goes out from its sides between its ends, round or square, hollow or not, and nothing else is taken for one', async (assert) => {
    const { widen } = (await D.ensure(['engines'], () => D.require('engines/ifc/profile-reach'))).core(); const R = 0.3;
    /** A quarter turn round the y axis at the radius R, of rings of points [across, up]. */
    const elbow = (/** @type {number[][][]} */ rings, steps = 12) => {
      const pos = /** @type {number[]} */ ([]); const idx = /** @type {number[]} */ ([]); const n = rings[0].length; const at = (/** @type {number} */ r, /** @type {number} */ s, /** @type {number} */ i) => (r * (steps + 1) + s) * n + ((i + n) % n);
      for (const ring of rings) for (let s = 0; s <= steps; s++) { const a = (s * Math.PI) / 2 / steps; for (const [x, y] of ring) pos.push((R + x) * Math.cos(a), y, (R + x) * Math.sin(a)); }
      const four = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) => idx.push(a, b, c, a, c, d);
      rings.forEach((_x, r) => { for (let s = 0; s < steps; s++) for (let i = 0; i < n; i++) { const q = [at(r, s, i), at(r, s + 1, i), at(r, s + 1, i + 1), at(r, s, i + 1)]; if (r) q.reverse(); four(q[0], q[1], q[2], q[3]); } });
      for (let i = rings[1] ? 0 : 1; i < (rings[1] ? n : n - 1); i++) { if (rings[1]) { four(at(0, 0, i), at(0, 0, i + 1), at(1, 0, i + 1), at(1, 0, i)); four(at(0, steps, i + 1), at(0, steps, i), at(1, steps, i), at(1, steps, i + 1)); } else { idx.push(at(0, 0, 0), at(0, 0, i), at(0, 0, i + 1), at(0, steps, 0), at(0, steps, i + 1), at(0, steps, i)); } }
      return [{ pos, idx }];
    };
    const round = (/** @type {number} */ r) => Array.from({ length: 24 }, (_x, i) => [r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12)]); const square = (/** @type {number} */ a, /** @type {number} */ b) => [[-a, -b], [a, -b], [a, b], [-a, b]];
    /** How far from the middle line the points lie, and how far outside the two ends' planes. */
    const spread = (/** @type {any[]} */ parts) => { const { pos } = parts[0]; const far = []; let past = 0; for (let i = 0; i < pos.length; i += 3) { far.push(Math.hypot(Math.hypot(pos[i], pos[i + 2]) - R, pos[i + 1])); past = Math.max(past, -pos[i], -pos[i + 2]); } return [Math.min(...far), Math.max(...far), past]; };
    const near = (/** @type {number} */ v, /** @type {number} */ to, /** @type {string} */ what) => assert.ok(Math.abs(v - to) < 0.002, `${what}: ${v} for ${to}`);
    for (const own of [0.1, 0]) { const got = elbow([round(0.05)]); assert.ok(widen(got, 0.04, own && 0.18, own), 'round, ' + own); const [a, b, past] = spread(got); near(a, 0.09, 'the least'); near(b, 0.09, 'the most'); assert.ok(past < 1e-9, 'no longer: ' + past); }
    const hollow = elbow([round(0.05), round(0.045)]); assert.ok(widen(hollow, 0.04, 0.18, 0.1)); near(spread(hollow)[0], 0.045, 'the inside stays'); near(spread(hollow)[1], 0.09, 'the outside');
    const duct = elbow([square(0.1, 0.05)]); assert.ok(widen(duct, 0.03, Math.hypot(0.26, 0.16), Math.hypot(0.2, 0.1))); near(spread(duct)[1], Math.hypot(0.13, 0.08), 'a corner'); assert.ok(spread(duct)[2] < 1e-9);
    const plain = elbow([square(0.1, 0.05)]); const was = plain[0].pos.slice(); assert.deepEqual([widen(plain, 0.03, 0, 0), widen(plain, 0.03, 0.5, 0.4), widen([], 0.03, 0, 0)], [false, false, false], 'a square one whose size is not told, and one of another size'); assert.deepEqual(plain[0].pos, was);
    return 'ok';
  });

  test('profile insulation P-1772: how far it goes outside the pipe, from the forms the profiles have', async (assert) => {
    const { reachOf, sizeOf } = await D.ensure(['kontrollera', 'analysera'], () => D.require('analysis/profile-insulation')); const near = (/** @type {any} */ r) => r && [r.out, r.full].map((v) => Math.round(v * 1e6) / 1e6); assert.equal(Math.round(1000 * (reachOf([{ name: 'Insulation', size: sizeOf('IFCCIRCLEHOLLOWPROFILEDEF', [null, null, null, 0.09, 0.04]) }]) || { bare: 0 }).bare), 100); const area = { e: 'AREA' };
    const ring = (/** @type {number} */ r, /** @type {number} */ w) => sizeOf('IFCCIRCLEHOLLOWPROFILEDEF', [area, null, null, r, w]); const box = (/** @type {number} */ x, /** @type {number} */ y) => sizeOf('IFCRECTANGLEPROFILEDEF', [area, null, null, x, y]);
    assert.deepEqual(near(reachOf([{ name: 'Casing', size: ring(0.05, 0.004) }, { name: 'Insulation', size: ring(0.09, 0.04) }])), [0.04, 0.18]);
    assert.deepEqual(near(reachOf([{ name: 'Insulation', size: ring(0.09, 0.04) }])), [0.04, 0.18], 'its wall when the pipe has no profile of its own');
    assert.deepEqual(near(reachOf([{ name: '', size: box(0.4, 0.2) }, { name: 'insulation', size: box(0.5, 0.3) }])), [0.05, Math.round(Math.hypot(0.5, 0.3) * 1e6) / 1e6]);
    assert.deepEqual([reachOf([{ name: 'Casing', size: ring(0.05, 0.004) }, { name: 'Lining', size: ring(0.09, 0.04) }]), reachOf([{ name: 'Casing', size: ring(0.05, 0.004) }, { name: 'Insulation', size: ring(0.04, 0.01) }]), reachOf([{ name: 'Casing', size: null }, { name: 'Insulation', size: ring(0.09, 0.04) }])], [null, null, null], 'another layer, one inside the pipe, and a form that is not read');
    return 'ok';
  });

  test('profile insulation P-1772: the clash check finds what goes into it, from the element and from its type, and says how many it took', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'profil.ifc' }); const area = (/** @type {number} */ d) => m.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${d.toFixed(2)},${d.toFixed(2)})`); const steel = m.add("IFCMATERIAL('Stål',$,$)"); const wool = m.add("IFCMATERIAL('Mineralull',$,$)");
    const set = m.add(`IFCMATERIALPROFILESET('Isolerat rör',$,(#${m.add(`IFCMATERIALPROFILE('Casing',$,#${steel},#${area(0.1)},$,$)`)},#${m.add(`IFCMATERIALPROFILE('Insulation',$,#${wool},#${area(0.3)},$,$)`)}),$)`);
    const pipe = (/** @type {string} */ name, /** @type {number} */ x, size = 0.1) => m.add(`IFCPIPESEGMENT('${m.G()}',$,'${name}',$,$,#${m.place(x, 0, 0)},#${m.box(size, size, 2)},$,.RIGIDSEGMENT.)`);
    const own = [pipe('Eget', 0), pipe('Granne 1', 0.18)]; const typed = [pipe('Typens', 5), pipe('Granne 2', 5.18)]; const wide = [pipe('Redan bred', 10, 0.3), pipe('Granne 3', 10.21)]; const plain = [pipe('Eget annat', 15), pipe('Granne 4', 15.18)];
    const type = m.add(`IFCPIPESEGMENTTYPE('${m.G()}',$,'Isolerat',$,$,$,$,$,$,.RIGIDSEGMENT.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${typed[0]},#${plain[0]}),#${type})`);
    const rel = (/** @type {number[]} */ ids, /** @type {number} */ to) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(${ids.map((i) => '#' + i).join(',')}),#${to})`); rel([own[0]], m.add(`IFCMATERIALPROFILESETUSAGE(#${set},5,$)`)); rel([type, wide[0]], set); rel([plain[0]], steel);
    m.contain(m.storeys[0], [...own, ...typed, ...wide, ...plain]); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Isolering i profilen');
    try {
      const [clash, read] = await D.ensure(['analysera', 'kontrollera'], () => [D.require('analysis/clash'), D.require('analysis/profile-insulation').read]); const got = await read(ds.id, new Uint8Array((await D.require('data/model').original(ds.id)).bytes));
      assert.deepEqual(Array.from(got.keys()).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), [own[0], typed[0], wide[0]], 'not the one whose own material has none'); assert.deepEqual(await read(ds.id, new Uint8Array((await D.require('data/model').original(ds.id)).bytes), true), got, 'the same out of the file alone, as a proposal is read'); assert.ok(Math.abs(got.get(own[0]).out - 0.1) < 1e-9);
      const found = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 });
      assert.deepEqual([pairsOf(found), found.widened, found.layered], [['Eget + Granne 1', 'Granne 2 + Typens'], 2, 0], JSON.stringify(pairsOf(found)));
      assert.ok(found.clashes.every((/** @type {any} */ c) => Math.abs(c.depth - 0.02) < 0.003), JSON.stringify(found.clashes.map((/** @type {any} */ c) => c.depth)));
    } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('profile insulation P-1808: a layer of insulation counts too, by its name or its material\'s, and of fittings only the bends', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'lager.ifc' }); const steel = m.add("IFCMATERIAL('Steel',$,$)"); const wool = m.add("IFCMATERIAL('Isolering 50',$,$)"); const other = m.add("IFCMATERIAL('Wool',$,$)");
    const layer = (/** @type {number} */ of, /** @type {number} */ thick, name = '$') => m.add(`IFCMATERIALLAYER(#${of},${thick.toFixed(3)},$,${name},$,$,$)`); const set = (/** @type {number[]} */ list) => m.add(`IFCMATERIALLAYERSET((${list.map((x) => '#' + x).join()}),$,$)`);
    const part = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number} */ x, /** @type {string} */ form) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place(x, 0, 0)},#${m.box(0.1, 0.1, 2)},$,${form})`);
    const pipe = part('IFCPIPESEGMENT', 'Ror', 0, '.RIGIDSEGMENT.'); const beside = part('IFCPIPESEGMENT', 'Granne', 0.13, '.RIGIDSEGMENT.'); const named = part('IFCDUCTSEGMENT', 'Kanal', 5, '.RIGIDSEGMENT.'); const bend = part('IFCPIPEFITTING', 'Boj', 8, '.BEND.'); const tee = part('IFCPIPEFITTING', 'T', 11, '.JUNCTION.'); const typed = part('IFCDUCTFITTING', 'Typens', 14, '$'); const bare = part('IFCPIPESEGMENT', 'Utan', 17, '.RIGIDSEGMENT.');
    const rel = (/** @type {number[]} */ ids, /** @type {number} */ to) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(${ids.map((i) => '#' + i).join(',')}),#${to})`); const type = m.add(`IFCDUCTFITTINGTYPE('${m.G()}',$,'Boj',$,$,$,$,$,$,.BEND.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${typed}),#${type})`);
    rel([pipe, bend, tee], set([layer(steel, 0.004), layer(wool, 0.05)])); rel([named, type], m.add(`IFCMATERIALLAYERSETUSAGE(#${set([layer(other, 0.03, "'Insulation'"), layer(other, 0.02, "'Insulation'"), layer(steel, 0.001)])},.AXIS2.,.POSITIVE.,0.,$)`)); rel([bare], set([layer(steel, 0.004), layer(other, 0.05)]));
    // A drawn quarter turn with its profiles, and a bar just outside the pipe.
    const ring = (/** @type {number} */ r) => m.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${r})`); const at = (/** @type {string} */ xyz) => m.add(`IFCCARTESIANPOINT((${xyz}))`); const bare2 = ring(0.05); const box = m.box(0.04, 0.02, 1); const shape = m.add(`IFCREVOLVEDAREASOLID(#${bare2},#${m.add(`IFCAXIS2PLACEMENT3D(#${at('0.,0.,0.')},$,$)`)},#${m.add(`IFCAXIS1PLACEMENT(#${at('0.3,0.,0.')},#${m.add('IFCDIRECTION((0.,1.,0.))')})`)},1.5707963)`);
    const context = (/IFCSHAPEREPRESENTATION\(#(\d+),'Body'/.exec(m.text()) || [])[1]; const body = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${context},'Body','SweptSolid',(#${shape}))`)}))`);
    const drawn = m.add(`IFCPIPEFITTING('${m.G()}',$,'Ritad',$,$,#${m.place(20, 0, 0)},#${body},$,.BEND.)`); const bar = m.add(`IFCPIPESEGMENT('${m.G()}',$,'Stang',$,$,#${m.place(20.088, 0.08, -0.5)},#${box},$,.RIGIDSEGMENT.)`);
    rel([drawn], m.add(`IFCMATERIALPROFILESET($,$,(#${m.add(`IFCMATERIALPROFILE('Pipe',$,#${steel},#${bare2},$,$)`)},#${m.add(`IFCMATERIALPROFILE('Insulation',$,#${other},#${ring(0.09)},$,$)`)}),$)`));
    m.contain(m.storeys[0], [pipe, beside, named, bend, tee, typed, bare, drawn, bar]); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Isolering i lager');
    try {
      const [clash, read] = await D.ensure(['analysera', 'kontrollera'], () => [D.require('analysis/clash'), D.require('analysis/profile-insulation').read]); const got = await read(ds.id, new Uint8Array((await D.require('data/model').original(ds.id)).bytes));
      assert.deepEqual([pipe, named, bend, typed, tee, bare, beside].map((id) => got.get(id) || null), [{ out: 0.05, full: 0 }, { out: 0.05, full: 0 }, { out: 0.05, full: 0, bend: 0 }, { out: 0.05, full: 0, bend: 0 }, null, null, null]); const { bytes } = await D.require('data/model').original(ds.id); const alone = await read(ds.id, new Uint8Array(bytes), true); assert.deepEqual([...alone].sort((/** @type {any} */ a, /** @type {any} */ b) => a[0] - b[0]), [...got].sort((/** @type {any} */ a, /** @type {any} */ b) => a[0] - b[0]), 'the same out of the file alone');
      const found = await clash.run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 }); assert.deepEqual([pairsOf(found), found.widened, found.layered], [['Granne + Ror', 'Ritad + Stang'], 3, 2], 'the drawn bend, but not those whose body is a box; two told by a layer');
    } finally { await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('profile insulation P-1809: what is only in the material is drawn round the pipe in 3D, as wide as the clash check takes it, and switched off', async (assert) => {
    const { t } = D.require('ui/i18n'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'skal.ifc' }); const layer = (/** @type {string} */ name, /** @type {number} */ thick) => m.add(`IFCMATERIALLAYER(#${m.add(`IFCMATERIAL('${name}',$,$)`)},${thick.toFixed(3)},$,$,$,$,$)`);
    const pipe = (/** @type {string} */ name, /** @type {number} */ y) => m.add(`IFCPIPESEGMENT('${m.G()}',$,'${name}',$,$,#${m.place(0, y, 0)},#${m.box(0.1, 0.1, 2)},$,.RIGIDSEGMENT.)`); const [wool, bare] = [pipe('Med', 0), pipe('Utan', 1)];
    m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${wool}),#${m.add(`IFCMATERIALLAYERSET((#${layer('Steel', 0.004)},#${layer('Insulation', 0.05)}),$,$)`)})`); m.contain(m.storeys[0], [wool, bare]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Isolering i 3D'); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    try {
      const { shells } = await D.ensure(['analysera', 'kontrollera'], () => D.require('analysis/profile-insulation')); const list = await shells(ds.id); assert.deepEqual(list.map((/** @type {any} */ x) => x.id), [wool]);
      const span = [0, 1, 2].map((k) => { const v = Array.from(list[0].pos).filter((/** @type {any} */ _x, i) => i % 3 === k); return Math.round((Math.max(...v) - Math.min(...v)) * 1000); }); assert.deepEqual(span, [200, 200, 2000], 'wider across, no longer');
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-shells="1"]'), 40000, 'the insulation of one pipe'); const own = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-shells-switch]:not([hidden])'), 8000, 'its switch'));
      assert.equal(own.label || own.textContent.trim(), t('model.shells')); own.checked = false; own.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => root.querySelector('[data-model-shells="0"]'), 8000, 'switched off');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('profile insulation P-1840: a proposal shown in 3D has its own insulation', async (assert) => {
    const { bridge } = D.require('data/python-bridge'); const wt = D.require('ai/write-tools'); const file = (/** @type {number} */ n) => {
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'forslag.ifc' }); const pipes = [0, 1].map((y) => m.add(`IFCPIPESEGMENT('${m.G()}',$,'Rör ${y}',$,$,#${m.place(0, y, 0)},#${m.box(0.1, 0.1, 2)},$,.RIGIDSEGMENT.)`)); m.contain(m.storeys[0], pipes);
      const layer = m.add(`IFCMATERIALLAYER(#${m.add("IFCMATERIAL('Insulation',$,$)")},0.050,$,$,$,$,$)`); if (n) m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(${pipes.slice(0, n).map((i) => '#' + i).join()}),#${m.add(`IFCMATERIALLAYERSET((#${layer}),$,$)`)})`); return m; };
    const ds = await D.require('io/import').run(file(1).file(), { format: 'model' }, null, 'Förslag med isolering'); const real = bridge.runIfcChangeset; const state = bridge.state; const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
    const center = document.createElement('div'); center.style.height = '700px'; const right = document.createElement('div'); host.append(center, right); document.body.append(root, host); let view = /** @type {any} */ (null);
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => ({ bytes: new TextEncoder().encode(file(2).text()), info: { elements: 2, entities: 1, file: 'forslag.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0 }, log: [] });
    try {
      const cs = wt.create(ds.id); const [first] = await D.require('data/model').rowsOf(ds.id, "select id from data where namn = 'Rör 1'"); const out = wt.call(cs, 'edit_element', { id: Number(first.id), name: 'Rör B' }); assert.ok(!out.error, String(out.error || '')); const drafts = D.require('data/model-drafts'); drafts.keeper(ds.id).keep(cs, 'change'); await drafts.open(ds.id);
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset');
      view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} }); await view.render(shell.store.get().datasets.find((/** @type {any} */ d) => d.id === ds.id), { center, right }); await waitFor(() => center.querySelector('[data-model-shells="1"]'), 30000, 'the model\'s own');
      /** @type {any} */ (await waitFor(() => right.querySelector('[data-ai-preview] button'), 10000, 'Förhandsvisa')).click(); await waitFor(() => center.querySelector('[data-model-shells="2"]'), 30000, 'both in the proposal');
      return 'ok';
    } finally { bridge.runIfcChangeset = real; bridge.state = state; if (view) view.destroy(); host.remove(); root.remove(); D.require('viz/model-draw').clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }, 120000);

  test('service space P-1604: web-ifc draws the body without the space, as IFClite does', async (assert) => {
    const { m, ids } = plant(); const bytes = new TextEncoder().encode(m.text()); const ifc = await D.ensure(['engines'], () => D.require('engines/ifc')); const before = bytes.slice();
    for (const engine of ['web-ifc', 'ifclite']) {
      const [body] = await ifc.bodies(bytes, ['IFCUNITARYEQUIPMENT'], { engine, ids: [ids.Aggregat] }); const y = []; for (let i = 1; i < body.pos.length; i += 3) y.push(body.pos[i]);
      assert.ok(Math.abs(Math.min(...y) + 0.5) < 1e-4 && Math.abs(Math.max(...y) - 0.5) < 1e-4, `${engine}: ${Math.min(...y)} to ${Math.max(...y)}`);
    }
    assert.ok(bytes.every((v, i) => v === before[i]), 'and the file is as it was');
  }, 120000);

  test('clash distances P-1604: a check\'s own distance and its source are typed in Kollisioner, kept with the model, used and taken back', async (assert) => {
    const { m } = plant(); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Egna avstånd'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const store = await D.ensure(['analysera', 'kontrollera'], () => D.require('data/clash-store'));
    const type = (/** @type {string} */ sel, /** @type {string} */ value) => { const el = q(sel); el.value = value; el.dispatchEvent(new Event('change')); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); await shell.activate('kontrollera');
      await waitFor(() => q('[data-clash-mode]'), 20000, 'the tool'); assert.ok(!q('[data-clash-distances]'), 'only for the checks per discipline');
      type('[data-clash-mode]', 'matrix'); await waitFor(() => q('[data-clash-distances]'), 5000, 'the distances');
      type('[data-clash-distance-check]', 'pipes-pipes'); await waitFor(() => q('[data-clash-distance="hard"]').value === '5', 5000, 'the check chosen');
      type('[data-clash-distance="clearance"]', '100'); await waitFor(() => q('[data-clash-distances-own="1"]'), 5000, 'kept');
      type('[data-clash-distance="source"]', 'Samordningsanvisning'); await waitFor(() => /Samordningsanvisning/.test(q('[data-clash-distances-own]').textContent), 5000, 'the source');
      assert.deepEqual((await store.distances(ds.id))['pipes-pipes'], { hard: 5, clearance: 100, source: 'Samordningsanvisning' });
      q('[data-clash-run]').click(); const result = await waitFor(() => q('[data-clash-result]'), 90000, 'the result');
      assert.ok(result.textContent.includes(D.t('clash.joined', { n: '4' })), result.textContent.slice(0, 600)); assert.equal(q('[data-clash-table]').rowCount, 4, 'the space, the insulation, and the two pairs too near');
      assert.ok(!/clash\.\w+\.|\{\w+\}/.test(result.textContent), 'every text is there');
      q('[data-clash-distances]').scrollIntoView();
      q('[data-clash-distance-reset]').click(); await waitFor(async () => !Object.keys(await store.distances(ds.id)).length && !q('[data-clash-distances-own]'), 5000, 'the app\'s own again');
    } finally { root.remove(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }, 180000);
})();
