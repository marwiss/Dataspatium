// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the walls a roof has cut (P-2169, core 1.118.0): their length and height can be changed, by handle and in a field, as high
 * as the cut leaves room for; a wall cut in another way says so; the step that takes the cut off and what the core answers in words.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const shapes = D.require('data/shape-edit');
  /** The gable wall of the house, 0.2 m thick, 6 m long, under both faces of a roof of 30 degrees. */
  const WALL = 88;
  const house = () => D.require('tests/fixtures/plan-house').house;
  const read = (/** @type {string} */ key, /** @type {string} */ text) => D.require('data/ifc-step').shape('test:cut' + key, async () => new TextEncoder().encode(text), WALL);

  test('cut walls: a wall cut under a roof takes another height, no higher than the cut, and another length (P-2169)', async (assert) => {
    const f = await read('', house()); const s = shapes.stateOf(f); const peak = shapes.room(s);
    assert.deepEqual([s.kind, s.lock.height || '', s.lock.base, s.cuts.length], ['wall', '', 'clipped', 2]);
    assert.ok(Math.abs(peak - s.height) < 1e-3, `${peak} is the height the core fitted it to, ${s.height}`);
    const tall = shapes.measures(s).find((/** @type {any} */ m) => m.key === 'height'); assert.ok(!tall.lock && Math.abs(tall.most - s.height) < 1e-3, JSON.stringify(tall));
    const keys = shapes.handles(s).map((/** @type {any} */ x) => x.key); assert.ok(keys.includes('top') && !keys.includes('bottom'), keys.join());
    const lower = shapes.moved(s, 'top', -1); assert.ok(Math.abs(lower.height - (s.height - 1)) < 1e-3);
    assert.ok(Math.abs(shapes.moved(lower, 'top', 5).height - s.height) < 1e-3, 'the drag stops at the cut');
    assert.deepEqual(shapes.steps(f, s, shapes.given(s, 'height', 3)), [{ tool: 'edit_element', args: { id: WALL, height: 3 } }]);
    const [longer] = shapes.steps(f, s, shapes.given(s, 'length', shapes.measures(s)[0].value + 0.5)); assert.deepEqual([longer.tool, Object.keys(longer.args)], ['edit_element', ['id', 'end']]);
    return `${peak}`;
  }, 30000);

  test('cut walls: ends cut at an angle under the roof are taken too, and a wall cut in another way says so (P-2169, G579)', async (assert) => {
    // The same wall with a mitred end: its profile's four corners.
    const text = house(); const f = await read('', text); const solid = f.items[0].first; const ring = solid.profile.ring; const cutEnd = ring.map((/** @type {number[]} */ q, /** @type {number} */ i) => (i === 1 ? [q[0] - 0.2, q[1]] : q));
    const mitred = Object.assign({}, f, { items: [Object.assign({}, f.items[0], { first: Object.assign({}, solid, { profile: { id: 1, ifc: 'IfcArbitraryClosedProfileDef', kind: 'arbitrary', sizes: {}, ring: cutEnd, holes: 0, users: 1, curve: null } }) })] });
    assert.equal(shapes.stateOf(mitred).kind, 'wall');
    const agree = await read('agree', text.replace('#891=IFCHALFSPACESOLID(#890,.F.)', '#891=IFCHALFSPACESOLID(#890,.T.)')); assert.deepEqual([shapes.stateOf(agree).kind, shapes.stateOf(agree).why], ['', 'cutwall']);
    const bounded = await read('bounded', text.replace('#891=IFCHALFSPACESOLID(#890,.F.)', '#891=IFCPOLYGONALBOUNDEDHALFSPACE(#890,.F.,#889,$)')); assert.equal(shapes.stateOf(bounded).why, 'cutwall');
    return 'ok';
  }, 30000);

  test('cut walls: the height is shown in whole millimetres, and leaving the field never writes the rounded one (P-2298)', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const bytes = new TextEncoder().encode(house()); const steps = /** @type {any[]} */ ([]);
    const form = D.require('ui/bearbeta/shape-section').create({ element: () => WALL, view: () => null, add: (/** @type {any} */ list) => { steps.push(...[list].flat()); }, source: () => ({ key: 'test:cutform', bytes: async () => bytes, ops: [] }) });
    document.body.appendChild(form.el);
    try {
      form.sync(); const t0 = performance.now(); while (!form.el.querySelector('[data-shape-measure="height"]')) { if (performance.now() - t0 > 8000) throw new Error('no field: ' + form.el.textContent); await new Promise((r) => setTimeout(r, 30)); }
      const own = shapes.stateOf(form.facts()).height; const field = form.el.querySelector('[data-shape-measure="height"]'); const shown = D.require('data/measure-text').metres(field.value);
      assert.ok(/^\d+(\D\d{1,3})?$/.test(field.value) && Math.abs(shown - own) <= 5e-4 && shown !== own, `${field.value} for ${own}`);
      const leave = (/** @type {string} */ v) => { field.value = v; field.dispatchEvent(new Event('change', { bubbles: true })); };
      leave(field.value); assert.deepEqual(steps, [], 'as it stood'); leave('3'); assert.ok(JSON.stringify(steps).includes('"height":3'), JSON.stringify(steps));
      return `${field.value} for ${own}`;
    } finally { form.el.remove(); }
  }, 30000);

  test('cut walls: the step takes uncut, and what the core says of the cut is in words (P-2169)', async (assert) => {
    await D.ensure(['ai', 'bearbeta', 'kontrollera'], () => null); const write = D.require('ai/write-tools'); const cs = write.create('cut');
    const out = write.call(cs, 'edit_element', { id: WALL, height: 5, uncut: true }); assert.ok(out.ok, JSON.stringify(out)); assert.deepEqual(cs.ops[0], { tool: 'edit_element', id: WALL, height: 5, uncut: true });
    assert.ok(write.describe(cs.ops[0]).includes(D.require('ui/i18n').t('ai.change.edit.uncut')));
    const words = D.require('ai/core-words'); const { t, formatNumber: said } = D.require('ui/i18n');
    const rows = /** @type {Array<[string, string, any]>} */ ([
      ["the roof cuts wall #88 'Wall' at most 3.713 m above its foot, so it cannot be 4.5 m high under it: raise roof #5 with edit_element (base or pitch) and fit the wall with extend_walls, or give uncut true with the height to take the cut off", 'core.err.cut.height', { wall: "#88 'Wall'", most: said(3.713), height: said(4.5) }],
      ["wall #88 'Wall' would not keep the cut of roof #5 (wall #88 does not stand under roof #5); change it otherwise, or give uncut true to take the cut off", 'core.err.cut.lost', { wall: "#88 'Wall'", roof: '5' }],
      ["the roof's cut was taken off wall #88, so it no longer follows roof #5; extend it to the roof again with extend_walls", 'core.note.cut.off', { wall: '88', roof: '5' }],
    ]);
    for (const [text, key, params] of rows) assert.equal(key.includes('.note.') ? words.noteOf(text) : words.wordsOf(text), t(key, params), key);
    return 'ok';
  }, 30000);
})();
