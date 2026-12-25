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

  test('built-up-checks: a pipe through a wall built up is one clash with the wall, and has the key it had', async (assert) => {
    await both(async (whole, built) => {
      const clash = D.require('analysis/clash'); const { outer } = files(); const spec = { mode: 'intersection', tolerance: 0.002 };
      const run = (/** @type {string} */ id, /** @type {any} */ a, /** @type {any} */ b) => clash.run(Object.assign({ a: { datasetId: id, types: a }, b: { datasetId: id, types: b } }, spec));
      const keys = []; for (const id of [whole, built]) for (const [a, b] of [[['IfcPipeSegment'], null], [null, null], [['IfcPipeSegment'], ['IfcWall']], [['IfcWall'], ['IfcPipeSegment']]]) {
        const r = await run(id, a, b); const what = JSON.stringify([id === built, a, b]); assert.equal(r.clashes.length, 1, what + ' ' + JSON.stringify(r.clashes)); assert.deepEqual([r.missing, r.parted], [0, 0], what); const c = r.clashes[0]; const wall = c.a.typ === 'IfcWall' ? c.a : c.b;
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
