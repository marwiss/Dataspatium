// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Brandtätning (P-3093; analysis/fire-penetrations, the `cross` of analysis/void-provision-core, the card and check.fire_penetrations). No network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const created = /** @type {string[]} */ ([]);
  const load = async (/** @type {any} */ made, name = 'Brandhuset') => { const ds = await D.require('io/import').run(new File([made.text], name + '.ifc'), { format: 'model' }, null, name); created.push(ds.id); return ds; };
  const house = (/** @type {any} */ o = {}) => D.require('tests/fixtures/fire-house').make(o);
  const ready = () => D.ensure(['kontrollera', 'analysera', 'share'], () => D.require('analysis/fire-penetrations'));
  /** @param {string} key @param {string} role @param {number[]} at x0, y0, z0, x1, y1, z1 @param {any} [more] @param {number} [a] the turn @param {number[]} [off] */
  function box(key, role, [x0, y0, z0, x1, y1, z1], more = {}, a = 0, off = [0, 0, 0]) {
    const pos = []; for (const z of [z0, z1]) for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) pos.push(x * Math.cos(a) - y * Math.sin(a) + off[0], x * Math.sin(a) + y * Math.cos(a) + off[1], z + off[2]);
    return Object.assign({ key, role, pos: new Float64Array(pos), ix: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) }, more);
  }

  test('fire penetrations: the pipes through a wall, in a hole, straight through, in the shape and past it, also turned and far from the origin (P-3093)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera'], () => null); const run = D.require('analysis/void-provision-core').create;
    for (const [a, off] of /** @type {any[]} */ ([[0, [0, 0, 0]], [0.5, [150000, 6580000, 30]]])) {
      const b = (/** @type {string} */ key, /** @type {string} */ role, /** @type {number[]} */ at, /** @type {any} */ more) => box(key, role, at, more, a, off); const cross = (/** @type {any[]} */ ...items) => run({ items, cross: true });
      const wall = b('w', 'host', [-2.5, -0.1, 0, 2.5, 0.1, 3]); const pipe = b('p', 'other', [-0.05, -1, 1, 0.05, 1, 1.1]); const hole = b('h', 'hole', [-0.15, -0.3, 0.9, 0.15, 0.3, 1.2], { of: 'w' });
      const got = cross(wall, pipe, hole, b('s', 'seal', [-0.15, -0.1, 0.9, 0.15, 0.1, 1.2])); assert.deepEqual([got.empty, got.passes.map((/** @type {any} */ x) => [x.keys, x.hole, x.shape, x.seals, x.width, x.height])], [[], [[['p'], 'h', false, ['s'], 0.1, 0.1]]], JSON.stringify(got));
      assert.deepEqual(cross(wall, pipe).passes.map((/** @type {any} */ x) => [x.hole, x.seals]), [[null, []]], 'straight through');
      assert.deepEqual([cross(wall, b('p', 'other', [-0.05, -1, 1, 0.05, 0, 1.1])).passes, cross(wall, b('p', 'other', [2.6, -1, 1, 2.7, 1, 1.1])).passes, cross(wall, b('p', 'other', [-2, -0.05, 1, 2, 0.05, 1.1])).passes], [[], [], []], 'one that ends in it, past its end, and along inside it');
      const pieces = [[-2.5, 0, -0.3, 3], [0.3, 0, 2.5, 3], [-0.3, 0, 0.3, 0.8], [-0.3, 1.4, 0.3, 3]].map(([x0, z0, x1, z1]) => b('', '', [x0, -0.1, z0, x1, 0.1, z1])); const open = { key: 'w', role: 'host', pos: new Float64Array(pieces.flatMap((x) => Array.from(x.pos))), ix: new Uint32Array(pieces.flatMap((x, i) => Array.from(x.ix, (v) => v + i * 8))) };
      assert.deepEqual(cross(open, pipe).passes.map((/** @type {any} */ x) => [x.hole, x.shape]), [[null, true]], 'a hole in the shape alone');
      const empty = (/** @type {any[]} */ ...more) => cross(wall, hole, b('q', 'other', [1, -1, 1, 1.1, 1, 1.1]), ...more).empty.map((/** @type {any} */ x) => [x.hole, x.seals]);
      assert.deepEqual([empty(), empty(b('s', 'seal', [-0.15, -0.1, 0.9, 0.15, 0.1, 1.2])), empty(b('t', 'thing', [-0.05, -1, 1, 0.05, 1, 1.1])), empty(b('t', 'thing', [-0.05, 1, 1, 0.05, 2, 1.1]))], [[['h', []]], [['h', ['s']]], [], [['h', []]]]);
      assert.deepEqual(cross(wall, pipe, Object.assign({}, hole, { door: true })), { passes: [], empty: [] }, 'through a doorway');
      assert.deepEqual(cross(wall, b('p1', 'other', [-0.05, -1, 1, 0.05, 0, 1.1]), b('p2', 'other', [-0.05, 0, 1, 0.05, 1, 1.1]), hole).passes.map((/** @type {any} */ x) => x.keys), [['p1', 'p2']], 'two lengths that meet in it are one');
    }
    return 'ok';
  });

  test('fire penetrations: classes are compared by their minutes, and one that says nothing is none (P-3093)', async (assert) => {
    const m = await ready(); assert.deepEqual(['EI 60', 'REI120-M', 'F90', 'A60', '2 h', '1,5 tim', 'EI', 'EW30'].map(m.minutesOf), [60, 120, 90, 60, 120, 90, null, 30]);
    assert.deepEqual(['EI 60', ' - ', 'Ingen', 'N/A', '', null, 'NOTDEFINED', 'keine'].map(m.ratingOf), ['EI 60', '', '', '', '', '', '', '']);
    const state = (/** @type {string} */ demand, /** @type {string[]} */ ...own) => m.stateOf({ demand, seals: own.map((rating) => ({ rating })) });
    assert.deepEqual([state('EI 60'), state('EI 60', ''), state('EI 60', 'EI 30'), state('EI 60', 'EI 30', 'EI 90'), state('Klass A', 'EI 60')], ['open', 'unknown', 'weaker', 'sealed', 'unknown']);
    return 'ok';
  });

  test('fire penetrations: a made-up house, its command and its card (P-3093)', async (assert) => {
    const m = await ready(); const made = house(); const ds = await load(made); const r = await m.run(ds.id);
    const names = (/** @type {string} */ id) => r.checks.find((/** @type {any} */ c) => c.id === id).examples.map((/** @type {any} */ x) => x.namn).sort();
    assert.deepEqual(r.passes.map((/** @type {any} */ p) => [p.through[0].namn, p.demand, p.state]).sort(), [['Kanal 8', 'EI 60', 'open'], ['Rör 1', 'EI 60', 'sealed'], ['Rör 2', 'EI 60', 'open'], ['Rör 3', 'EI 60', 'open'], ['Rör 4', 'EI 60', 'weaker'], ['Rör 5', 'EI 60', 'unknown'], ['Stege', 'REI 90', 'open']]);
    assert.deepEqual(['B01', 'B02', 'B03', 'B04', 'B05'].map(names), [['Kanal 8', 'Rör 2', 'Rör 3', 'Stege'], ['Rör 4'], ['Rör 3'], ['Hål 6'], ['Rör 5']]);
    assert.deepEqual([r.hosts, r.rated, r.through, r.plain, r.unread], [3, 1, 7, 1, [{ why: 'plain', n: 1, checks: [] }]]);
    const duct = r.passes.find((/** @type {any} */ p) => p.through[0].namn === 'Kanal 8'); assert.deepEqual([duct.through.map((/** @type {any} */ x) => x.namn).sort(), duct.dampers.map((/** @type {any} */ x) => x.namn)], [['Kanal 8', 'Kanal 8b', 'Spjäll 8'], ['Spjäll 8']]);
    await D.ensure(['flows'], () => null); const out = await D.require('data/commands').run('check.fire_penetrations', { dataset: ds.id }); assert.ok(out.ok, String(out.error)); const text = JSON.stringify(out.result);
    assert.ok(!/firepen\.|\{\w+\}/.test(text) && text.includes(made.guids['Rör 2']) && text.includes(made.guids['Hål 6']) && text.includes(t('firepen.unread.plain', { n: 1 })), text.slice(0, 1500));
    const card = D.require('ui/kinds/fire-penetration-card').create({ ui: { button: D.require('ui/basic').button, toast: { show() {} } }, store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {} } }, ds); document.body.append(card.el);
    try {
      await card.run(); const shown = card.el.textContent; assert.ok(!card.state.error && !/firepen\.|undefined|\{\w+\}/.test(shown), card.state.error + shown.slice(0, 800));
      assert.equal(card.el.querySelector('[data-fire-penetrations-check="B01"]').getAttribute('data-fire-penetrations-count'), '4'); assert.ok(card.el.querySelector('[data-firepen-unread="plain"]') && card.el.querySelector('[data-fire-penetrations-mark="B04"]'), 'the wall of an empty hole can be marked');
    } finally { card.el.remove(); }
    assert.ok(m.summaryOf(Object.assign({}, r, { seconds: 0.2 })).includes(D.require('ui/i18n').formatNumber(0.2)), 'the time as the language writes it');
    return m.summaryOf(r);
  }, 120000);

  test('fire penetrations: the installations in a linked model, and what cannot be tried is told and never passed (P-3093)', async (assert) => {
    const m = await ready(); const walls = await load(house({ installations: false }), 'Hus'); const why = (/** @type {any} */ r) => [r.unread.map((/** @type {any} */ u) => u.why), new Set(r.checks.map((/** @type {any} */ c) => c.status)).size, r.checks[0].status];
    assert.deepEqual(why(await m.run(walls.id)), [['lines'], 1, 'unread']);
    const pipes = await load(house({ building: false }), 'Installationer'); await D.require('data/model-links').write(walls.id, [pipes.id]); const r = await m.run(walls.id);
    assert.deepEqual([r.through, r.checks.find((/** @type {any} */ c) => c.id === 'B01').count, r.checks.find((/** @type {any} */ c) => c.id === 'B01').examples[0].file], [7, 4, 'Installationer']);
    assert.deepEqual(why(await m.run((await load(house({ ratings: false }), 'Utan klasser')).id)), [['rating'], 1, 'unread']);
    return 'ok';
  }, 120000);

  test('fire penetrations: clean up', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); });
})();
