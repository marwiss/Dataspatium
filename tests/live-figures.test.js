// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Key figures while drawing (P-990, analysis/live-figures): areas, volume and cost with the steps of Ändringar done on the model, and
 * the section Nyckeltal of the model view. Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

  test('live figures: what is drawn without being an element of the table, as a line\'s tube, has no part in the volume (G747)', async (assert) => {
    const meter = await D.ensure(['kontrollera', 'import'], () => D.require('data/plan-meter')); const draw = D.require('viz/model-draw'); const datasets = D.require('data/datasets'); const real = draw.meshesOf; let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'vag.ifc'), { format: 'model' }, null, 'Väg')).id; let tube = 0;
      draw.meshesOf = async (/** @type {any[]} */ ...args) => { const m = await real(...args); const [, course] = Array.from(m.byElement).find(([el]) => el !== 30); tube = 999999; return Object.assign({}, m, { byElement: new Map(m.byElement).set(tube, course) }); };
      const { parts } = await meter.partsOf(id, null, { unplaced: true, all: true }); assert.ok(tube && parts.length >= 3, String(parts.length)); assert.ok(parts.every((/** @type {any} */ p) => p.kind && !/Alignment/.test(p.kind) && p.id !== tube), JSON.stringify(parts.map((/** @type {any} */ p) => [p.id, p.kind])));
    } finally { draw.meshesOf = real; if (id) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 60000);

  test('live figures: a box is measured from above, on one side and by volume', async (assert) => {
    const [live, draft] = await D.ensure(['kontrollera'], () => [D.require('analysis/live-figures'), D.require('data/plan-draft')]);
    const tris = draft.prism([[100, 50], [106, 50], [106, 50.2], [100, 50.2]], { origin: [0, 0, 3], angle: 0.3 }, 0, 2.5); const m = live.measure(tris);
    assert.ok(near(m.plan, 1.2) && near(m.side, 15, 1e-3) && near(m.volume, 3), JSON.stringify(m));
    // A quarter of a circle with the radius 1 m, 0.2 m thick and 2 m high: its side is as long as its middle line (G385).
    const bow = (r) => Array.from({ length: 25 }, (_, i) => [r * Math.cos(i * Math.PI / 48), r * Math.sin(i * Math.PI / 48)]); const curved = live.measure(draft.prism(bow(1.1).concat(bow(0.9).reverse()), { origin: [0, 0, 0], angle: 0.2 }, 0, 2));
    assert.ok(near(curved.side, Math.PI, 5e-3), JSON.stringify(curved));
    // 100 for a wall of type 7 and 10 besides: a wall of the same type twice as long costs twice as much; another type is told of.
    const box = (l) => draft.prism([[0, 0], [l, 0], [l, 0.2], [0, 0.2]], { origin: [0, 0, 0], angle: 0 }, 0, 2);
    const wall = (id, l, o) => Object.assign({ id, tris: box(l), kind: 'IfcWall', roof: false }, o); const one = wall(1, 4); const before = new Map([[1, one], [2, wall(2, 4)]]); const types = new Map([[1, 7], [2, 7]]); const typeOf = (p) => p.type;
    const of = (now) => live.follow({ of: new Map([[1, 100]]), unit: 'SEK', rest: 10 }, before, now, typeOf, types);
    const plain = (r) => [Math.round(r.value), r.without];
    assert.deepEqual(plain(of([one, before.get(2)])), [110, 0], 'unchanged; the wall without a price is the estimate\'s to tell of');
    assert.ok(Math.abs(of([one, wall('draft-1', 8, { type: 7 })]).value - 310) < 8, 'twice as long, twice the price (its ends count a little)');
    assert.deepEqual(plain(of([wall('draft-1', 4, { type: 9 })])), [10, 1], 'the wall taken away, one of a type without a price added');
    assert.deepEqual(plain(of([one, wall('draft-1', 4, { from: 1 })])), [210, 0], 'a copy costs what it is a copy of');
    // Openings drawn before a preview (P-1104): off the wall's side and, by its thickness, off its volume; the drawn wall keeps its triangles.
    const base = { parts: [Object.assign(wall(1, 4), { storey: '' })], guids: new Map() }; const hole = (o) => Object.assign({ tool: 'create_opening', wall_id: 1, width: 1, height: 2, fill: 'door' }, o); const plan = live.sized(base.parts[0]);
    const cut = (ops) => { const got = draft.apply(base, ops, []); const m = live.sized(got.parts[0]); return [Math.round((plan.side - m.side) * 1000) / 1000, Math.round((plan.volume - m.volume) * 100) / 100, got.openings.done, got.openings.left.length, got.openings.fills.length]; };
    const each = plan.volume / plan.side; const vol = (a) => Math.round(a * each * 100) / 100;
    assert.deepEqual(cut([hole({ ref: 'new-1' }), hole({ width: 0.5, height: 1, fill: 'window' })]), [2.5, vol(2.5), 2, 0, 2]);
    assert.deepEqual(cut([hole({ ref: 'new-1' }), { tool: 'edit_element', id: 'new-1', width: 1.2 }]), [2.4, vol(2.4), 1, 0, 1], 'made wider');
    assert.deepEqual(cut([hole({ ref: 'new-1' }), { tool: 'delete_elements', ids: ['new-1'] }]), [0, 0, 1, 0, 0], 'and taken away');
    assert.deepEqual(cut([hole({ width: null, height: null, type: 55 }), hole({ fill: null, depth: 0.05 })]), [0, 0.1, 1, 1, 0], 'a size only the core knows waits; a recess takes volume alone');
    // The rooms: one deleted, one drawn by its outline, and those the walls make wait for the preview.
    const rooms = new Map([[5, { value: 12 }], [6, { value: 8 }]]); const after = (ops) => { const r = live.roomsAfter(rooms, ops, new Map([['G5', 5]])); return [r.value, r.left.length, r.done]; };
    assert.deepEqual([after([]), after([{ tool: 'delete_elements', ids: ['G5'] }]), after([{ tool: 'create_spaces', rooms: [{ outline: [[0, 0], [3, 0], [3, 2], [0, 2]] }] }, { tool: 'create_spaces', rooms: null }])], [[20, 0, 0], [8, 0, 1], [26, 1, 1]]);
    return 'ok';
  });

  test('heaviest elements: by type and one by one, the most triangles first, and a row marks its elements', async (assert) => {
    const heavy = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/heavy-section'));
    const meshes = { batches: [{}, { points: true }], byElement: new Map([[1, [0, 0, 30]], [2, [0, 30, 6, 0, 36, 6]], [3, [1, 0, 900]], [4, [0, 42, 30]]]) }; const list = heavy.weights(meshes);
    assert.deepEqual(list, [{ id: 1, n: 10 }, { id: 4, n: 10 }, { id: 2, n: 4 }], 'points are no triangles');
    const about = new Map([[1, { typ: 'IfcDoor', typnamn: 'D' }], [4, { typ: 'IfcWall', typnamn: 'V' }], [2, { typ: 'IfcWall', typnamn: 'V' }]]); assert.deepEqual(heavy.groups(list, about).map((g) => [g.typ, g.n, g.ids]), [['IfcWall', 14, [4, 2]], ['IfcDoor', 10, [1]]]);
    await f.open('costs5d', async ({ root, q, bare }) => {
      const sec = await f.waitFor(() => q('[data-model-inspector-section="heavy"]'), 20000, 'the section'); /** @type {any} */ (sec).reveal();
      // The inspector may be drawn once more after the first reveal, and its new section is then folded.
      await f.waitFor(() => { const now = q('[data-model-inspector-section="heavy"]'); if (now && !q('[data-heavy-row]')) now.reveal(); return q('[data-heavy-row]'); }, 30000, 'the rows');
      const ns = Array.from(root.querySelectorAll('[data-heavy-row]')).map((x) => Number(/** @type {any} */ (x).dataset.heavyRow)); assert.ok(ns.length && ns.every((x, i) => !i || x <= ns[i - 1]), 'the heaviest first: ' + ns); assert.equal(bare('[data-heavy]'), 0, 'tips');
      const row = Array.from(root.querySelectorAll('[data-heavy-row]')).find((x) => /IfcWall/.test(x.textContent || '')); assert.equal(/** @type {any} */ (row).dataset.count, '4', 'the walls of one type, two on each of the two storeys');
      /** @type {any} */ (row).querySelector('button').click(); await f.waitFor(() => q('.dm-right [data-model-marked-sum="4"]'), 20000, 'all four marked');
      // More rows than the first twenty (P-1104).
      const ds = (await D.require('data/datasets').list()).find((d) => d.name === 'Listhus'); const many = { batches: [{}], byElement: new Map(Array.from({ length: 30 }, (_x, i) => /** @type {[number, number[]]} */ ([90000 + i, [0, 0, 300 - i * 3]]))) };
      const own = heavy.create({ dataset: () => ds, meshes: () => many, mark: () => {} }); root.append(own.el); await own.sync(); own.state.by = 'element'; const list2 = own.el.querySelector('[data-heavy-by]'); assert.ok(list2);
      /** @type {any} */ (list2).value = 'element'; list2.dispatchEvent(new Event('change', { bubbles: true })); await f.waitFor(() => own.el.querySelectorAll('[data-heavy-row]').length === 20, 5000, 'twenty rows');
      /** @type {any} */ (own.el.querySelector('[data-heavy-more] button')).click(); assert.deepEqual([own.el.querySelectorAll('[data-heavy-row]').length, own.el.querySelector('[data-heavy-more]')], [30, null]); own.destroy();
    });
    return 'ok';
  });

  test('live figures: Nyckeltal in the model view counts what is chosen, and the steps with it', async (assert) => {
    const idb = D.require('platform/storage/idb'); const was = await idb.getSetting('model.live-figures', null); await idb.deleteSetting('model.live-figures');
    try {
      await f.open('costs5d', async ({ root, q, walls, bare }) => {
        const sec = await f.waitFor(() => q('[data-model-inspector-section="figures"]'), 20000, 'the section'); /** @type {any} */ (sec).reveal();
        const fig = (id) => root.querySelector(`[data-live-figure="${id}"]`);
        // The inspector may be drawn once more after the first reveal, and its new section is then folded: it is opened until it has counted.
        await f.waitFor(() => { const now = q('[data-model-inspector-section="figures"]'); if (now && !fig('wall')) now.reveal(); return fig('wall'); }, 60000, 'the figures');
        assert.ok(Number(fig('wall').dataset.value) > 0 && Number(fig('volume').dataset.value) > 0, 'walls and volume measured');
        q('[data-live-choose] button').click();
        assert.ok(q('[data-live-pick="cost"]').disabled, 'three are chosen, so a fourth waits'); assert.ok(q('[data-live-full]').textContent, 'and the list says why');
        q('[data-live-pick="volume"]').click(); await f.waitFor(() => !fig('volume'), 20000, 'one less');
        q('[data-live-pick="cost"]').click(); await f.waitFor(() => fig('cost'), 60000, 'the cost');
        assert.equal(Math.round(Number(fig('cost').dataset.value)), 11000, 'the estimate\'s own sum');
        assert.deepEqual(await idb.getSetting('model.live-figures', null), ['floor', 'wall', 'cost'], 'the choice is kept'); assert.equal(bare('[data-live-figures]'), 0, 'every button has a tip');
        const live = D.require('analysis/live-figures');
        const id = (await D.require('data/datasets').list()).find((d) => d.name === 'Listhus').id;
        assert.deepEqual((await live.of(id, ['room'])).figures.map((x) => [x.value, x.missing]), [[null, 'rooms']], 'a model without rooms says so');
        const of = async (ops) => (await live.of(id, ['wall', 'cost'], { ops, storeys: [] })).figures.map((x) => x.value); const [w0] = await of([]);
        const [w1, c1] = await of([{ tool: 'copy_elements', ids: [walls[0]], refs: ['new-1'], dx: 0, dy: 3, dz: 0 }]); const [w2, c2] = await of([{ tool: 'delete_elements', ids: [walls[0]] }]);
        assert.ok(w1 > w0 && w2 < w0, `the walls' area follows: ${w2} ${w0} ${w1}`); assert.deepEqual([Math.round(c1), Math.round(c2)], [21000, 1000], 'and the cost: one more of the wall, and none');
      });
    } finally { if (was) await idb.setSetting('model.live-figures', was); else await idb.deleteSetting('model.live-figures'); }
    return 'ok';
  }, 180000);
})();
