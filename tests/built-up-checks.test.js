// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Walls built up in parts and what the app tries against a model (P-2643): the same two rooms with their walls as one body each and with an outer and an inner wall built up
 * give the same rooms, ways, sound, heat and rules, the drawings cut them in the same places, and a pipe is found in the parts it goes through.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const files = () => D.require('tests/fixtures/built-up-rooms');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  /** Both models in the app, and gone afterwards. @param {(whole: string, built: string) => Promise<any>} fn */
  async function both(fn) {
    await ready(['ai', 'draw', 'bearbeta', 'step', 'kontrollera']); const made = /** @type {string[]} */ ([]);
    try {
      for (const which of ['whole', 'built']) made.push((await D.require('io/import').run(new File([files()[which]], which + '.ifc'), { format: 'model' }, null, 'Rum ' + which)).id);
      return await fn(made[0], made[1]);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }
  const round = (/** @type {any} */ v) => JSON.parse(JSON.stringify(v, (k, x) => (['seconds', 'datasetId'].includes(k) ? undefined : typeof x === 'number' ? Math.round(x * 1000) / 1000 : k === 'name' && /^Rum /.test(x) ? '' : x instanceof Map || x instanceof Set ? Array.from(x) : x)));
  /** The answer for both, held against each other. @returns {Promise<any>} */
  async function same(/** @type {any} */ assert, /** @type {string[]} */ ids, /** @type {string} */ what, /** @type {(id: string) => any} */ fn) { const [a, b] = [round(await fn(ids[0])), round(await fn(ids[1]))]; assert.deepEqual(b, a, what + ': built up as when it was one body'); return a; }

  test('built-up-checks: a wall with a body of its own beside its parts is told once, on the wall, and what only a part meets on the part', async (assert) => {
    await ready(['ai', 'draw', 'bearbeta', 'step', 'kontrollera']); const clash = D.require('analysis/clash'); const datasets = D.require('data/datasets');
    // As another program writes it: the south wall keeps its body, and has a layer in it and a console that sticks out of it. The first pipe goes through the wall and
    // the layer, the second only through the console.
    const box = (/** @type {number} */ n, /** @type {string} */ guid, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number[]} */ size) => `#${n}=IFCBUILDINGELEMENTPART('${guid}',$,'${name}',$,$,#${n + 1},#${n + 4},$,$);
#${n + 1}=IFCLOCALPLACEMENT(#73,#${n + 2});
#${n + 2}=IFCAXIS2PLACEMENT3D(#${n + 3},$,$);
#${n + 3}=IFCCARTESIANPOINT((${at.map((v) => v.toFixed(3)).join(',')}));
#${n + 4}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 5}));
#${n + 5}=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#${n + 6}));
#${n + 6}=IFCEXTRUDEDAREASOLID(#${n + 7},$,#8,${size[2].toFixed(3)});
#${n + 7}=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${size[0].toFixed(3)},${size[1].toFixed(3)});
`;
    const more = box(9001, '3aaaaaaaaaaaaaaaaaaa01', 'Skikt', [3, 0.06, 0], [6, 0.12, 2.7]) + box(9011, '3aaaaaaaaaaaaaaaaaaa02', 'Konsol', [4.1, 0.5, 1], [0.2, 0.8, 0.2])
      + `#9021=IFCRELAGGREGATES('3aaaaaaaaaaaaaaaaaaa03',$,$,$,#47,(#9001,#9011));
#9022=IFCPIPESEGMENT('3aaaaaaaaaaaaaaaaaaa04',$,'Stam',$,$,#9023,#9026,$,.NOTDEFINED.);
#9023=IFCLOCALPLACEMENT(#29,#9024);
#9024=IFCAXIS2PLACEMENT3D(#9025,#9,#8);
#9025=IFCCARTESIANPOINT((4.1,0.6,0.3));
#9026=IFCPRODUCTDEFINITIONSHAPE($,$,(#9027));
#9027=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#729));
`;
    const text = files().whole; const cut = text.lastIndexOf('ENDSEC;'); const made = await D.require('io/import').run(new File([text.slice(0, cut) + more + text.slice(cut)], 'egen-kropp.ifc'), { format: 'model' }, null, 'Egen kropp');
    try {
      const run = (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ also = {}) => clash.run(Object.assign({ a: { datasetId: made.id, types: a }, b: { datasetId: made.id, types: b }, mode: 'intersection', tolerance: 0.002 }, also));
      const wall = 'Ytterv\u00e4gg syd'; const names = (/** @type {any} */ r) => r.clashes.map((/** @type {any} */ c) => [c.a.namn, c.b.namn].sort().join(' + ')).filter((/** @type {string} */ x) => /R\u00f6r|Stam|Skikt|Konsol/.test(x)).sort(); const own = ['Konsol + Stam', ['R\u00f6r', wall].sort().join(' + ')].sort();
      // The whole model, the pipes against all, the pipes against the walls: the same two.
      const all = await run(null, null); assert.deepEqual(names(all).filter((/** @type {string} */ x) => x !== 'Konsol + Skikt'), own, 'the whole model'); assert.ok(all.inWhole >= 3, 'the layer against the pipe, and the wall against its two parts: ' + all.inWhole); assert.equal(all.joined, 0);
      for (const b of [null, ['IfcWall'], ['IfcWall', 'IfcBuildingElementPart']]) { const r = await run(['IfcPipeSegment'], b); assert.deepEqual([names(r), r.inWhole], [own, 1], JSON.stringify(b)); }
      const walls = await run(['IfcWall'], ['IfcWall']); assert.deepEqual(names(walls), [], 'nothing between a wall and its own parts');
      const parts = await run(['IfcPipeSegment'], ['IfcBuildingElementPart']); assert.deepEqual([names(parts), parts.inWhole], [['Konsol + Stam', 'R\u00f6r + Skikt'], 0], 'who asks for the parts alone gets them');
      // Nearer than a distance: the wall stands for its layer there too.
      const near = await run(['IfcPipeSegment'], null, { mode: 'clearance', clearance: 0.05 }); assert.deepEqual(names(near), own, 'within a distance');
      // A server that tells every pair of the file: the same two here.
      const told = /** @type {any} */ ({ clashes: [] }); const ids = new Map((await clash.infoOf(made.id, [47, 715, 9001, 9011, 9022])).entries()); const side = (/** @type {number} */ id) => Object.assign({ id, datasetId: made.id }, ids.get(id));
      told.clashes = [[715, 47], [715, 9001], [47, 9001], [47, 9011], [9011, 9022]].map(([a, b], index) => ({ a: side(a), b: side(b), kind: 'intersection', index })); const kept = await clash.leaveOut(told);
      assert.deepEqual([kept.clashes.map((/** @type {any} */ c) => c.index), kept.inWhole], [[0, 4], 3], 'a server that tells them all');
      return `${all.inWhole} left out in the whole model`;
    } finally { await datasets.remove(made.id).catch(() => {}); }
  }, 120000);

  test('built-up-checks: a pipe through a wall built up is one clash with the wall, and has the key it had', async (assert) => {
    await both(async (whole, built) => {
      const clash = D.require('analysis/clash'); const { outer } = files(); const spec = { mode: 'intersection', tolerance: 0.002 };
      const run = (/** @type {string} */ id, /** @type {any} */ a, /** @type {any} */ b) => clash.run(Object.assign({ a: { datasetId: id, types: a }, b: { datasetId: id, types: b } }, spec));
      const keys = []; for (const id of [whole, built]) for (const [a, b] of [[['IfcPipeSegment'], null], [null, null], [['IfcPipeSegment'], ['IfcWall']], [['IfcWall'], ['IfcPipeSegment']]]) {
        const r = await run(id, a, b); const what = JSON.stringify([id === built, a, b]); assert.equal(r.clashes.length, 1, what + ' ' + JSON.stringify(r.clashes)); assert.deepEqual([r.missing, r.parted, r.joined, r.inWhole], [0, 0, 0, 0], what); const c = r.clashes[0]; const wall = c.a.typ === 'IfcWall' ? c.a : c.b;
        assert.equal(wall.guid, outer); assert.equal(c.kind, 'intersection'); keys.push(clash.keyOf(c)); assert.equal((wall.parts || []).length, id === built ? 4 : 0, 'the parts the pipe goes through are kept, to be shown: ' + JSON.stringify(wall.parts));
      }
      assert.equal(new Set(keys).size, 1, 'an approval of it stands: ' + keys.join(' '));
      const stud = await run(built, ['IfcPipeSegment'], ['IfcBuildingElementPart']); assert.deepEqual(stud.clashes.map((/** @type {any} */ c) => c.b.namn).sort(), ['Mineralull', 'Tegel'], 'who asks for the parts gets them');
      const r = await run(built, ['IfcPipeSegment'], null); const c = Object.assign({}, r.clashes[0]); const [found] = await clash.locate([c], r); assert.equal((found.b.parts || found.a.parts).length, 25, 'marked by all its parts when it is found again');
      const holes = []; for (const id of [whole, built]) { const got = await run(id, ['IfcPipeSegment'], null); const p = await D.require('analysis/clash-remedy').propose(got, got.clashes[0], { moves: 'a' }); holes.push([p.side, p.host && p.host.guid, round(p.opening)]); }
      assert.deepEqual(holes[1], holes[0], 'the hole is through all of the wall'); assert.ok(holes[0][2] && holes[0][1] === outer, JSON.stringify(holes[0]));
      const voids = []; const prov = await D.ensure(['kontrollera'], () => D.require('analysis/void-provisions')); for (const id of [whole, built]) { const got = await run(id, ['IfcPipeSegment'], null); const m = await prov.measure(got, got.clashes[0]); voids.push(round(m && m.opening)); } assert.ok(voids[0]); assert.deepEqual(voids[1], voids[0], 'and so is the provision for void');
    });
  }, 200000);

  test('built-up-checks: the plan, the section and the elevation have the wall where it was, cut in its parts', async (assert) => {
    await both(async (whole, built) => {
      const sheets = D.require('viz/model-sheets'); const datasets = D.require('data/datasets'); const definition = { drawings: [{ kind: 'plan', storey: 'Plan 1', cut: 1.2 }, { kind: 'section', axis: 'x', at: 2 }, { kind: 'elevation', side: 'south' }] };
      const [a, b] = await Promise.all([whole, built].map(async (id) => (await sheets.sheetsOf(await datasets.get(id), definition)).sheets.map((/** @type {any} */ x) => x.facts)));
      // What is cut and seen beyond is counted by part; the wall's layers are drawn by its parts.
      const rest = (/** @type {any[]} */ list) => round(list.map((x) => Object.assign({}, x, { cut: 0, below: 0, beyond: 0, layered: 0 }))); assert.deepEqual(rest(b), rest(a), 'walls, rooms, doors, measures, heights');
      assert.ok(b[0].cut > a[0].cut && b[1].cut > a[1].cut && b[0].layered === a[0].layered - 2, JSON.stringify([a[0].cut, b[0].cut, a[1].cut, b[1].cut]));
    });
  }, 200000);

  test('built-up-checks: fire, sound, accessibility, light and heat answer as they did', async (assert) => {
    await both(async (whole, built) => {
      const ids = [whole, built]; const b = D.require('analysis/building-analysis');
      const rules = await same(assert, ids, 'the rules\' measures', (id) => D.require('analysis/rule-geometry').measure(id)); assert.ok(rules.stays.length === 1 && rules.passages.length === 1 && rules.windows.length === 1);
      const design = await same(assert, ids, 'the design checks', (id) => D.require('analysis/design-checks').run(id)); assert.deepEqual([design.rooms, design.doors, design.entrances], [2, 2, 1]);
      await same(assert, ids, 'the furniture checks', (id) => D.require('analysis/furniture-checks').run(id, { front: 0.8, pass: 0.8 }));
      const way = await same(assert, ids, 'the escape', (id) => D.require('analysis/ways').escape(id)); assert.ok(way.rooms.every((/** @type {any} */ r) => r.distance > 1), 'through the doors: ' + JSON.stringify(way.rooms.map((/** @type {any} */ r) => r.distance)));
      const between = await same(assert, ids, 'the way for a wheelchair', (id) => D.require('analysis/ways').between(id, { at: [0.6, 0.6], z: 0 }, { at: [4.5, 0.6], z: 0 }, 0.8)); assert.ok(!between.why && between.wide !== false && between.length > 4, 'through the inner door: ' + JSON.stringify(between).slice(0, 300));
      for (const kind of ['escape', 'reverberation', 'air', 'daylight', 'heat']) { const got = await same(assert, ids, kind, async (id) => b.run(id, kind, await b.kept(id))); assert.ok(kind === 'heat' || got.rooms.length === 2, kind); if (kind === 'daylight') assert.ok(got.windows === 1, 'light through the window alone'); }
      const env = await same(assert, ids, 'the envelope', (id) => D.require('analysis/energy').envelopeOf(id)); assert.equal(env.elements.filter((/** @type {any} */ e) => e.part === 'wall').length, 4, 'four outer walls, no part besides');
      // The fire and the sound the wall is said to stand are its own properties still.
      const said = await same(assert, ids, 'what the walls are said to stand', async (id) => { const { engine } = await D.require('data/datasets').ensureOpen(id); return (await engine.exec("select d.guid, p.namn, p.varde from _properties p join data d on d.id = p.id where p.namn in ('FireRating', 'AcousticRating') order by 1, 2"))[0].values; }); assert.equal(said.length, 6);
    });
  }, 200000);
})();
