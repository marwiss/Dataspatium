// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for walking in the 3D view against what is built (P-439, viz/model-walk): walls stop and are slid along, doors let through,
 * steps are taken and tables not, what is hidden or cut away stands in nobody's way, and in Bearbeta the buttons for the fingers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { meshes, withBoxes } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  /** A floor of 10 × 10 m with a wall across it at x = 5, a door in the wall, a stair of two steps and a table. */
  const ROOM = [
    { id: 1, min: [0, -0.2, 0], max: [10, 0, 10] }, { id: 2, min: [5, 0, 0], max: [5.2, 3, 4] }, { id: 3, min: [5, 0, 4], max: [5.2, 2.1, 5] }, { id: 4, min: [5, 0, 5], max: [5.2, 3, 10] },
    { id: 5, min: [1, 0, 7], max: [3, 0.17, 7.4] }, { id: 6, min: [1, 0, 7.4], max: [3, 0.34, 9] }, { id: 7, min: [7, 0, 1], max: [8, 0.75, 2] },
  ];
  async function walkerIn(options = {}) {
    const m = await D.require('viz/model-draw').indexed(meshes(ROOM)); const solid = D.require('viz/model-rays').create(m);
    return D.require('viz/model-walk').create(Object.assign({ solid: () => solid, visible: () => null, cut: () => [], eye: 1.6 }, options));
  }

  test('walk: a wall stops the body a little before it, and is slid along at an angle (P-439)', async (assert) => {
    const w = await walkerIn();
    w.begin([3, 1.6, 2]);
    const at = w.move([3, 1.6, 2], 4, 0);
    assert.ok(at[0] > 4.4 && at[0] <= 4.71, 'stopped at the wall: ' + at);
    assert.ok(near(at[2], 2, 0.35), 'not sent along it: ' + at);
    const slid = w.move([4.6, 1.6, 1], 0.7, 1.4);
    assert.ok(slid[0] <= 4.75 && slid[2] > 1.9, 'along the wall: ' + slid);
    const away = w.move(slid, -1, 0);
    assert.ok(near(away[0], slid[0] - 1, 1e-6), 'and free to leave it');
  });

  test('walk: a door lets through, and so does everything when the walls are not to stop (P-439)', async (assert) => {
    const w = await walkerIn();
    assert.ok(w.move([3, 1.6, 4.5], 4, 0)[0] < 4.75, 'a door unknown to the walk is an element like the rest');
    w.setPassable([3]);
    const through = w.move([3, 1.6, 4.5], 4, 0);
    assert.ok(near(through[0], 7, 1e-6) && near(through[1], 1.6, 1e-6), 'through the door: ' + through);
    assert.equal(w.solid(false), false);
    assert.ok(near(w.move([3, 1.6, 2], 4, 0)[0], 7, 1e-6), 'through the wall');
  });

  test('walk: steps are taken up and down, a table is not climbed, and hidden or cut elements are not there (P-439)', async (assert) => {
    const w = await walkerIn();
    const up = w.move([2, 1.6, 6], 0, 2.4);
    assert.ok(near(up[1], 1.94, 0.01) && near(up[2], 8.4, 1e-6), 'up two steps: ' + up);
    const down = w.move(up, 0, -2.4);
    assert.ok(near(down[1], 1.6, 0.01), 'and down again: ' + down);
    const table = w.move([6, 1.6, 1.5], 3, 0);
    assert.ok(near(table[1], 1.6, 1e-3), 'never on the table: ' + table);
    assert.ok(!(table[0] > 6.75 && table[0] < 8.25 && table[2] > 0.8 && table[2] < 2.2), 'nor in it: ' + table);
    const without = await walkerIn({ visible: () => [1, 4] });
    assert.ok(near(without.move([3, 1.6, 2], 4, 0)[0], 7, 1e-6), 'a hidden wall is not there');
    const cut = await walkerIn({ cut: () => [[0, -1, 0, 0.3]] });
    assert.ok(near(cut.move([3, 1.6, 2], 4, 0)[0], 7, 1e-6), 'nor one cut away at 0.3 m');
  });

  test('walk: whoever stands in a wall when the walk begins comes out of it (P-439)', async (assert) => {
    const w = await walkerIn(); const from = [5.1, 1.6, 2];
    w.begin(from);
    const out = w.move(from, -1.5, 0);
    assert.ok(out[0] < 3.7, 'out: ' + out);
    assert.ok(w.move(out, 3, 0)[0] < 4.75, 'and the wall stops from then on');
  });

  test('walk: the 3D view stops at the walls, and a held button walks (P-439)', async (assert) => {
    await withBoxes(ROOM.concat([{ id: 8, min: [-0.2, 0, 0], max: [0, 3, 10] }, { id: 9, min: [0, 0, -0.2], max: [10, 3, 0] }, { id: 10, min: [0, 0, 10], max: [10, 3, 10.2] }, { id: 11, min: [10, 0, 0], max: [10.2, 3, 10] }]), async (hd) => {
      hd.setNavigation('walk');
      const cam = hd.camera;
      for (let i = 0; i < 12; i++) { hd.keys.add('w'); for (let k = 0; k < 20; k++) hd.stepBy(0.1); hd.keys.clear(); hd.keys.add('ArrowLeft'); hd.stepBy(0.7); hd.keys.clear(); }
      const p = cam.position;
      assert.ok(p.x > 0 && p.x < 10 && p.z > 0 && p.z < 10 && p.y > 1.5 && p.y < 2.1, 'never out of the closed room: ' + p.toArray());
      const before = p.toArray();
      const away = cam.getWorldDirection(new cam.position.constructor());
      hd.press('s', true); await wait(400); hd.press('s', false); await wait(60);
      const moved = Math.hypot(p.x - before[0], p.z - before[2]);
      assert.ok(moved > 0.05 && (p.x - before[0]) * away.x + (p.z - before[2]) * away.z < 0, 'backwards while held: ' + moved);
      const still = p.toArray(); await wait(150);
      assert.deepEqual(p.toArray(), still, 'and no more when let go');
      // The view bar's buttons walk too: a step ahead on the floor, and the head turned where one stands.
      const eye = p.y; const at = p.toArray(); const way = cam.getWorldDirection(new cam.position.constructor());
      hd.adapter.panDown(); hd.adapter.zoomIn(); hd.adapter.panUp();
      assert.ok(Math.abs(p.y - eye) < 1e-6 && Math.hypot(p.x - at[0], p.z - at[2]) < 2, 'the eye stays over the floor: ' + p.toArray());
      const stands = p.toArray(); hd.adapter.rotate(); const turned = cam.getWorldDirection(new cam.position.constructor());
      assert.deepEqual(p.toArray(), stands); assert.ok(Math.abs(turned.y - way.y) < 1e-6 && Math.abs(turned.angleTo(way) - Math.PI / 12) < 1e-6, 'turned a twelfth of a half turn');
      hd.setNavigation('orbit'); hd.press('w', true);
      assert.equal(hd.keys.size, 0, 'no key is held while the view turns');
    });
  });

  test('walk: Bearbeta has buttons for the fingers while the view is walked in, 44 px, and lets doors through (P-439)', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Gånghus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel;
      let passed = null; const own = hd.setPassable; hd.setPassable = (ids) => { passed = ids; own(ids); };
      const items = () => /** @type {any} */ (root.querySelector('[data-model-nav]')).items();
      assert.equal(root.querySelector('[data-model-pad]'), null);
      items().find((x) => x.id === 'nav-walk').onSelect();
      const pad = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-pad="walk"]'), 3000, 'the buttons'));
      const buttons = Array.from(pad.querySelectorAll('button'));
      assert.equal(buttons.length, 4);
      for (const b of buttons) { const r = b.getBoundingClientRect(); assert.ok(r.width >= 44 && r.height >= 44, `${b.getAttribute('aria-label')}: ${r.width} × ${r.height}`); }
      assert.equal(buttons[0].getAttribute('aria-label'), t('model.pad.ahead'));
      await waitFor(() => passed, 5000, 'the doors read');
      // The row about the plan on the site stands beside the buttons, not under them (P-1560).
      const site = () => /** @type {any} */ (root.querySelector('[data-model-site-toggle] button')).click(); site();
      const said = await waitFor(() => root.querySelector('[data-model-site-note]'), 20000, 'the row about the site');
      const [held, row] = [pad, said].map((x) => x.getBoundingClientRect());
      assert.ok(row.width > 0 && (row.left >= held.right || row.bottom <= held.top || row.top >= held.bottom), `the row from ${Math.round(row.left)} px, the buttons to ${Math.round(held.right)} px`);
      site(); assert.equal(root.querySelector('[data-model-site-note]'), null, 'gone with the site');
      const doors = await (await datasets.ensureOpen(id)).engine.exec("select count(*) from data where typ = 'IfcDoor'");
      assert.ok(passed.length >= Number(doors[0].values[0][0]) && Number(doors[0].values[0][0]) > 0, 'the doors may be passed: ' + passed.length);
      const walls = items().find((x) => x.id === 'nav-walls');
      assert.equal(walls.checked, true); walls.onSelect();
      assert.equal(hd.solidWalls(), false); items().find((x) => x.id === 'nav-walls').onSelect();
      assert.equal(hd.solidWalls(), true);
      items().find((x) => x.id === 'nav-fly').onSelect();
      assert.equal(root.querySelectorAll('[data-model-pad="fly"] button').length, 6, 'up and down too while flying');
      items().find((x) => x.id === 'nav-orbit').onSelect();
      assert.equal(root.querySelector('[data-model-pad]'), null, 'gone when the view turns');
      return 'ok';
    } finally {
      root.remove();
      if (id) await datasets.remove(id);
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();
