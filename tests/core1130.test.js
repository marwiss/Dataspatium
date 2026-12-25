// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.130.0 (catalogue 1.111.0): its refusals of a door or a window moved in a curved wall in the app's words, and with Python a door that is
 * moved along such a wall, by the core's own step and as Rita makes it, read back out of the file (P-2580, P-2581). The markings that go with the road they
 * lie on are tried in junction.test.js. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });

  test('core 1.130.0: a door moved out of a curved wall is refused in the app\'s words', async (assert) => {
    await ready(['ai']); const { t, formatNumber } = D.require('ui/i18n'); const { wordsOf } = D.require('ai/core-words'); const wall = "#30 'Bagvagg'"; const start = "opening #60 'Dorr' would stand ";
    assert.equal(wordsOf(start + `0.3 m off the line of the curved wall ${wall}; move_opening with offset 4.786 lays it in the wall at the nearest place`), t('core.err.bent.near', { opening: 'Dorr', over: formatNumber(0.3), wall, at: formatNumber(4.786, { maximumFractionDigits: 4 }) }));
    assert.equal(wordsOf(start + `1.25 m off the line of the curved wall ${wall}; move it along the wall with move_opening, or move the wall with it`), t('core.err.bent.off', { opening: 'Dorr', over: formatNumber(1.25), wall }));
    assert.equal(wordsOf(start + `across the curved wall ${wall}, turned 90 degrees; turn the wall with it`), t('core.err.bent.across', { opening: 'Dorr', wall, angle: '90' }));
    for (const key of ['near', 'off', 'across']) assert.ok(!/move_opening|\{\w+\}|offset/.test(t('core.err.bent.' + key, { opening: 'a', over: 'b', wall: 'c', at: 'd', angle: 'e' })), key);
  });

  test('core 1.130.0 with Python: a door moved goes along the curved wall and turns with it, as the core lays it and as Rita does, and one moved out of the wall is refused in words (P-2580, P-2581)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta', 'step']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const words = D.require('ai/core-words'); const arcs = D.require('data/arc-slide'); const { t } = D.require('ui/i18n'); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'bage.ifc'), { format: 'model' }, null, 'Bage')).id; made.push(id); return id; };
    const run = (/** @type {string} */ ds, /** @type {any[]} */ list) => { const cs = w.create('bage' + made.length + '-' + list.length); for (const [name, args] of list) { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + (out.error || '')); } return io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); };
    // A quarter of a circle about (60, 0), 5 m in radius, with the middle of a door at 30 degrees.
    const on = (/** @type {number} */ deg, r = 5) => [60 + r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)]; const by = (/** @type {number} */ deg, r = 5) => { const [a, b] = [on(30), on(deg, r)]; return { dx: b[0] - a[0], dy: b[1] - a[1], dz: 0 }; };
    const read = async (/** @type {any} */ bytes) => { const { storeys } = await D.require('data/ifc-step').plan(bytes); const plan = storeys.find((/** @type {any} */ x) => x.fills.some((/** @type {any} */ f) => f.name === 'Dorr')); const door = plan.fills.find((/** @type {any} */ f) => f.name === 'Dorr'); const hole = plan.voids.find((/** @type {any} */ v) => v.id === door.void); return { plan, door, hole }; };
    const stands = (/** @type {any} */ got, /** @type {number} */ deg, /** @type {string} */ what) => {
      const p = [0, 1].map((k) => { const v = got.hole.ring.map((/** @type {number[]} */ x) => x[k]); return (Math.min(...v) + Math.max(...v)) / 2; }); const far = Math.hypot(p[0] - 60, p[1]); const way = (Math.atan2(p[1], p[0] - 60) * 180) / Math.PI;
      // The hole's sides are straight, so its middle lies half the arc's rise, a centimetre, inside the wall's line.
      assert.ok(Math.abs(way - deg) < 0.05 && far > 4.98 && far < 5.005, `${what}: at ${way} degrees, ${far} m from the centre`);
      const turn = ((got.door.angle * 180) / Math.PI - (deg + 90)) % 180; assert.ok(Math.min(Math.abs(turn), 180 - Math.abs(turn)) < 0.1, `${what}: turned ${turn} from the wall`);
    };
    try {
      const house = await load(D.require('tests/fixtures/core182').house); const first = await run(house, [['create_wall', { name: 'Bagvagg', start: on(0), through: on(45), end: on(90), height: 2.7, thickness: 0.2 }],
        ['create_opening', { wall_id: 'new-1', offset: (5 * Math.PI) / 6 - 0.45, width: 0.9, height: 2.1, sill: 0, fill: 'door', name: 'Dorr' }]]);
      const ds = await load(first.bytes); const was = await read(first.bytes); stands(was, 30, 'before');
      // The core's own step, a little beside the wall's line, as the AI gives it.
      const moved = await run(ds, [['transform_elements', Object.assign({ ids: [was.door.id] }, by(60, 5.05))]]); assert.equal(moved.report.errors || 0, 0, JSON.stringify(moved.report.findings)); const now = await read(moved.bytes); stands(now, 60, 'the core\'s step'); assert.equal(now.door.guid, was.door.guid);
      // As Rita makes it of a hand that points 0.3 m beside the wall.
      const slid = arcs.stepsFor('transform_elements', Object.assign({ ids: [was.door.id] }, by(60, 5.3)), { plans: () => [{ names: [was.plan.name], plan: was.plan }], ops: () => [] }); assert.ok(slid && slid.steps, JSON.stringify(slid));
      const drawn = await run(ds, slid.steps.map((/** @type {any} */ x) => [x.tool, x.args])); assert.equal(drawn.report.errors || 0, 0); stands(await read(drawn.bytes), 60, 'Rita\'s step');
      // Out of the wall by the core's step: refused, and said in the app's words.
      for (const args of [by(60, 5.3), by(89)]) {
        let said = ''; try { await run(ds, [['transform_elements', Object.assign({ ids: [was.door.id] }, args)]]); } catch (err) { said = words.refusalOf(err); } assert.ok(said, 'refused');
        const near = t('core.err.bent.near', { opening: 'Dorr', over: '§', wall: '§', at: '§' }).split('§')[0]; const past = t('core.err.opening.move', { opening: 'Dorr', id: '§' }).split('§')[0];
        assert.ok(said.startsWith(args.dy === by(89).dy ? past : near) && !/move_opening|curved wall|edit_element/.test(said), said);
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 400000);
})();
