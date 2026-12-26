// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the ways through a building (P-913, P-914): the core on boxes counted by hand (down a stair to the exit, a way past
 * furniture, the narrowest point, no way), the same out of an IFC file, and the panel Gångvägar with the way drawn on the plan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, label, ms = 20000) { const t0 = performance.now(); for (;;) { let v = null; try { v = await fn(); } catch (_e) { v = null; } if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await pause(40); } }
  const near = (assert, a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
  const box = (id, a, b, ...as) => {
    const pos = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
    return { id, as, pos: Float64Array.from(pos), ix: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) };
  };
  /** Two storeys of two rooms each, a door out below, doors between the rooms and a straight stair in the first room. */
  function house() {
    const items = [];
    for (const s of [0, 1]) items.push(box(100 + s, [0, 0, s * 3], [4, 5, s * 3 + 2.6], [s, 'rooms']), box(110 + s, [4.2, 0, s * 3], [8, 5, s * 3 + 2.6], [s, 'rooms']));
    items.push(box(20, [1, -0.2, 0], [2, -0.1, 2.1], [0, 'doors'], [0, 'exits']), box(21, [4.05, 2.5, 0], [4.15, 3.5, 2.1], [0, 'doors']), box(22, [4.05, 3, 3], [4.15, 4, 5.1], [1, 'doors']));
    for (let i = 0; i < 16; i++) items.push(box(200 + i, [1 + i / 8, 1.05, 0], [1 + (i + 1) / 8, 1.95, 3 * (i + 1) / 16.5], [0, 'stair']));
    return { items, storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }], stairs: [{ id: 5, at: [0, 1] }] };
  }
  const walk = (more, a, b, need = 0.6) => { const x = house(); return Object.assign(x, { task: 'walk', items: x.items.concat(more), a, b, need, frame: 0.05 }); };

  test('ways: from the upper storey down the stair to the exit, the level difference counted by itself', async (assert) => {
    await D.ensure(['draw']);
    const run = D.require('analysis/room-core').run; const ways = D.require('analysis/ways');
    const got = run(Object.assign({ task: 'escape' }, house())); const by = new Map(got.storeys.flatMap((s) => s.rooms.map((r) => [r.id, r])));
    assert.deepEqual([by.get(100).level, by.get(110).level, by.get(101).level, by.get(111).level], [0, 0, 3, 3], 'three metres down from the upper storey');
    assert.deepEqual([by.get(101).exit, by.get(111).exit], [20, 20], 'to the door below');
    // From (8, 0) to the inner door, on to the head of the stair at x 3, and from its foot at x 1 to the door out: 3.8 + 3 + 1 + 0.8, and about 1.2 below.
    near(assert, by.get(111).distance, 9.6, 0.8, 'the farthest room above'); assert.ok(by.get(111).distance > by.get(101).distance, 'farther than the room with the stair');
    const legs = by.get(111).way; assert.deepEqual(legs.map((l) => l.s), [1, 0], 'one part on each storey');
    for (const l of legs) for (let i = 1; i < l.pts.length; i++) { const [p, q] = [l.pts[i - 1], l.pts[i]]; assert.ok(Math.abs(p[0] - q[0]) < 0.01 || Math.abs(p[1] - q[1]) < 0.01, 'turns at right angles'); }
    near(assert, legs[0].pts[0][0], 8, 0.2, 'it begins in the farthest corner'); const last = legs[1].pts[legs[1].pts.length - 1]; assert.ok(last[0] > 1 && last[0] < 2 && last[1] < 0.2, 'and ends in the door');
    near(assert, ways.measured(by.get(111)), by.get(111).distance + 12, 1e-9, 'four times the level difference (22 §)');
    const shut = house(); shut.items = shut.items.filter((b) => b.id !== 20); const none = run(Object.assign({ task: 'escape' }, shut)).storeys[1].rooms[0];
    assert.ok(none.stair && none.exit === null, 'without an exit the way ends at a stair, and says so');
  });

  test('ways: how wide the doors and the halls on the way are, also in a hall askew to the grid (P-2902)', () => {
    const run = D.require('analysis/room-core').run; const ways = D.require('analysis/building-analysis');
    /** A body with a level outline. */
    const prism = (id, pts, h) => { const n = pts.length; const pos = Float64Array.from([0, h].flatMap((z) => pts.flatMap((p) => [p[0], p[1], z]))); const ix = []; for (let i = 1; i + 1 < n; i++) ix.push(0, i + 1, i, n, n + i, n + i + 1); for (let i = 0; i < n; i++) { const j = (i + 1) % n; ix.push(i, j, n + j, i, n + j, n + i); } return { id, pos, ix: Uint32Array.from(ix) }; };
    const flat = (id, x0, y0, x1, y1) => prism(id, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 2.1); const up = Math.tan(Math.PI / 6); const at = (x, y) => [x, y + (x - 4.2) * up]; const wide = 1 / Math.cos(Math.PI / 6);
    // A room of eight by eight metres, and out of it a hall one metre wide at thirty degrees, with a door at each end.
    const room = prism(1, [[-4, -4], [4, -4], [4, 4], [-4, 4]], 2.5); const hall = prism(2, [at(4.2, 1), at(9, 1), at(9, 1 + wide), at(4.2, 1 + wide)], 2.5); const end = at(9, 1)[1];
    const input = (widths) => ({ task: 'escape', widths, storeys: [{ name: 'Plan 1', floor: 0, rooms: [room, hall], doors: [flat(10, 4.05, 1.1, 4.15, 2), flat(11, 9.05, end + 0.1, 9.15, end + 1)], exits: [flat(11, 9.05, end + 0.1, 9.15, end + 1)] }], stairs: [] });
    const got = run(input(true)).storeys[0].rooms; const r = got.find((x) => x.id === 1); const told = JSON.stringify([r.doors, r.halls]);
    if (r.doors.map((d) => d.id).join() !== '10,11' || r.doors.some((d) => Math.abs(d.width - 0.9) > 0.001) || r.halls.length !== 1 || r.halls[0].id !== 2) throw new Error(told);
    if (r.halls[0].high < 0.95 || r.halls[0].high > 1.3 || r.halls[0].low !== 0) throw new Error('no wider than it is across the grid, and no least: ' + told);
    if (got.find((x) => x.id === 2).halls.length) throw new Error('the room one starts in is not measured'); if (run(input(false)).storeys[0].rooms[0].doors.length) throw new Error('only when asked');
    // Thirty people ask for 1.20 in the hall, more than it can be; the doors of 0.90 with their frames are for a person.
    const f = { widths: [[5, 0.8, 0.9], [20, 0.9, 1], [50, 0.9, 1.2]], between: 200 }; const say = (people) => ways.widthsOf(got.map((x) => Object.assign({ name: x.id === 1 ? 'Kontor' : 'Korridor', longName: '', people: x.id === 1 ? people : null, exit: 11 }, x, { halls: x.halls.map((h) => Object.assign({ cell: 0.1 }, h)) })), f);
    if (say(30).get(1).id !== 2 || say(30).get(2).people !== 30 || !['narrow', 'judge'].includes(say(30).get(1).verdict)) throw new Error(JSON.stringify(Array.from(say(30)))); if (say(4).get(1).verdict !== 'judge' || say(null).get(1).verdict !== 'nopeople' || say(60).get(1).verdict !== 'judge' || say(0).size) throw new Error('few, unknown, more than the table, none: ' + JSON.stringify([4, null, 60, 0].map((n) => Array.from(say(n)))));
    return told;
  });

  test('ways: between two places past the furniture, with the narrowest point', async (assert) => {
    await D.ensure(['draw']);
    const run = D.require('analysis/room-core').run; const a = { s: 0, at: [0.5, 4.5] }; const b = { s: 0, at: [7, 4] };
    const free = run(walk([], a, b)); assert.ok(free.wide && !free.why); near(assert, free.length, 6.7, 0.5, 'nearly straight through the door'); near(assert, free.narrow.width, 0.9, 0.1, 'the door is the narrowest');
    near(assert, (free.narrow.a[0] + free.narrow.b[0]) / 2, 4.1, 0.2, 'where the door is');
    const shelf = [box(300, [5.5, 0.7, 0], [6, 5, 1], [0, 'blocks'])]; const past = run(walk(shelf, a, b));
    assert.ok(past.length > free.length + 3, `round the shelf: ${past.length} m`); near(assert, past.narrow.width, 0.7, 0.1, 'the gap beside it'); assert.ok(past.wide, 'wide enough for 0.6 m');
    const wide = run(walk(shelf, a, b, 0.8)); assert.ok(!wide.wide && wide.legs.length === 1, 'not for 0.8 m: the widest way is shown and said not to do'); near(assert, wide.narrow.width, 0.7, 0.1, 'and how wide it is');
    assert.equal(run(walk([box(301, [5.5, 0, 0], [6, 5, 1], [0, 'blocks'])], a, b)).why, 'none', 'no way past what fills the room');
    // Two places a step from each other: the room is 5 m deep, so that no way is 12 m wide, and 2 m is there (G419).
    const step = [{ s: 0, at: [6, 2.2] }, { s: 0, at: [6, 2.9] }]; const [much, some] = [12, 2].map((need) => run(walk([], step[0], step[1], need)));
    assert.deepEqual([much.why, much.wide, much.legs.length, some.wide], ['', false, 1, true], 'not as wide as is asked for');
    assert.equal(run(walk([], { s: 0, at: [30, 30] }, b)).why, 'start');
    const down = run(walk([], { s: 1, at: [7, 2] }, b)); assert.deepEqual([down.level, down.legs.map((l) => l.s)], [3, [1, 0]], 'from one storey to the other');
  });

  test('ways: a file not saved is measured as the saved one, and linked models lend their furniture, doors and stairs but not the same rooms again (P-976)', async (assert) => {
    await D.ensure(['draw']); const datasets = D.require('data/datasets'); const ways = D.require('analysis/ways'); const links = D.require('data/model-links'); const { house: file } = D.require('tests/house-fixture');
    const shelf = { furniture: /** @type {any} */ ([['Hylla', 0, [5.5, 0.8, 0], [6, 5, 1.8], 'SHELF']]) }; const kept = /** @type {any[]} */ ([]); const bytesOf = (/** @type {any} */ o) => new TextEncoder().encode(file(o).text);
    const save = async (/** @type {any} */ o, /** @type {string} */ name) => { const m = await D.require('io/import').run(new File([file(o).text], name + '.ifc'), { format: 'model' }, null, name); kept.push(m.id); return m.id; };
    const short = (/** @type {any} */ got) => got.rooms.map((/** @type {any} */ r) => [r.id, r.name, r.longName || '', r.storey, r.from, Math.round(r.distance * 100)]); const a = { at: [0.6, 4.4], z: 0 }; const b = { at: [7, 4], z: 0 };
    try {
      const own = await save({}, 'Eget'); const plain = await ways.escape(own);
      assert.deepEqual(short(await ways.escape(own, { bytes: bytesOf({}) })), short(plain), 'the same file read without a dataset');
      const free = await ways.between(own, a, b); const past = await ways.between(own, a, b, ways.WIDTH, { bytes: bytesOf(shelf) }); assert.deepEqual([free.obstacles, past.obstacles], [0, 1]); assert.ok(/** @type {number} */ (past.length) > /** @type {number} */ (free.length) + 1, `${free.length} ${past.length}`);
      const other = await save(shelf, 'Inredning'); await links.write(own, [other]); const beside = { links: [{ slot: 1, id: other }] };
      const together = await ways.between(own, a, b, ways.WIDTH, beside); assert.deepEqual([together.obstacles, together.length], [1, past.length], 'the shelf of the linked model'); assert.equal((await ways.escape(own, beside)).rooms.length, plain.rooms.length, 'its rooms are the same rooms');
      const bare = await save({ rooms: false }, 'Stomme'); await links.write(bare, [own]); assert.equal((await ways.escape(bare)).rooms.length, 0); const lent = await ways.escape(bare, { links: [{ slot: 1, id: own }] });
      assert.deepEqual([lent.rooms.length, lent.rooms.every((/** @type {any} */ r) => r.id > 1e8)], [plain.rooms.length, true], 'the rooms of the linked model where the model has none');
    } finally { ways.forget(); for (const id of kept) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);

  test('ways: Gångvägar in the model view draws the way on the plan, says it is no assessment, and measures between two places pointed out', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
    const made = D.require('tests/house-fixture').house({ furniture: [['Hylla', 0, [5.5, 0.8, 0], [6, 5, 1.8], 'SHELF']] });
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    let meta = null; const $ = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await D.require('io/import').run(new File([made.text], 'vagar.ifc'), { format: 'model' }, null, 'Väghuset');
      await until(() => shell.store.get().datasets.some((d) => d.id === meta.id), 'the model listed');
      shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta'); await until(() => $('.dm-model-host:not(.dm-model-plan) canvas.dm-model-canvas'), 'the model drawn', 60000);
      (await until(() => $('[data-model-ways-toggle] button'), 'Gångvägar in Granska')).click();
      // Opened under other panels it is brought into view (G418).
      const flip = async (/** @type {string} */ what, /** @type {string} */ id) => { const was = !!$(`[data-model-inspector-panel="${id}"]`); $(`[data-model-${what}] button`).click(); await until(() => !!$(`[data-model-inspector-panel="${id}"]`) !== was, id); };
      await until(() => $('[data-model-inspector-panel="ways"]'), 'Gångvägar'); await flip('ways-toggle', 'ways'); const others = [['compare-toggle', 'compare'], ['approvals-toggle', 'approvals'], ['finding-marks', 'finding-marks']]; for (const [what, id] of others) await flip(what, id);
      const above = $('[data-model-inspector-panel="compare"]'); let box = above.parentElement; while (box !== root && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      box.scrollTop = 0; await flip('ways-toggle', 'ways');
      await until(() => { const at = $('[data-model-inspector-panel="ways"]').getBoundingClientRect(); const seen = box.getBoundingClientRect(); return !seen.height || (at.top >= seen.top - 1 && at.top < seen.bottom - 1); }, 'Gångvägar in sight');
      for (const [what, id] of others) await flip(what, id);
      // The way from the room farthest away, which is above: the plan of that storey opens by itself.
      const plan = () => $('[data-model-plan]').getAttribute('data-model-plan-way') || '';
      await until(() => $('[data-ways-room]') && plan().includes('line'), 'the way on the plan');
      const ways = $('[data-model-ways]'); const room = $('[data-ways-room]');
      assert.equal(room.options.length, 4, 'the four rooms'); assert.ok(/^Rum 2, Plan 2/.test(room.options[0].label), 'the longest first: ' + room.options[0].label);
      assert.equal(plan(), 'line,start,stair', 'from the room to the stair'); assert.ok($('[data-ways-nojudge]').textContent.includes(t('ways.nojudge')) && !$('[data-ways-verdict]'), 'a measure, no assessment');
      assert.equal(ways.querySelectorAll('[data-ways-storey]').length, 2, 'both storeys of the way');
      $('[data-ways-storey="Plan 1"] button').click(); await until(() => plan() === 'line,stair,end', 'the rest of it below');
      const limit = $('[data-ways-limit]'); limit.value = '15'; limit.dispatchEvent(new Event('change'));
      await until(() => $('[data-ways-verdict="over"]'), 'against the limit written'); assert.ok(/22 §/.test($('[data-ways-verdict]').textContent) || /section 22/.test($('[data-ways-verdict]').textContent), 'how the stair is counted');
      // Between two places, clicked on the plan: the second follows on the first.
      const mode = $('[data-ways-mode]'); mode.value = 'between'; mode.dispatchEvent(new Event('change'));
      (await until(() => $('[data-ways-place="a"] button'), 'the places')).click(); await until(() => $('[data-ways-place="a"][pressed="true"]'), 'pointing');
      const press = async (p) => { const view = await until(() => { const v = ($('.dm-model-plan-map') || {})._dmStorey; return v && v.tool() ? v : null; }, 'the plan with the pointer'); const at = view.pixelOf(p); view.tool().click(at[0], at[1], {}); };
      await press([0.6, 4.4]); await until(() => $('[data-ways-place="b"][pressed="true"]'), 'B follows on A'); await press([7, 4]);
      await until(() => plan().includes('narrow'), 'the way with its narrowest point'); assert.equal(plan(), 'line,start,end,narrow,label,label');
      assert.ok(!$('[data-ways-tight]') && $('[data-model-ways] dm-kv').textContent.includes(t('ways.narrow')), 'the narrowest point is told');
      assert.ok(!$('[data-ways-preview]') && !$('[data-ways-waiting]') && !$('[data-ways-linked]'), 'the saved file alone');
      const width = $('[data-ways-width]'); width.value = '1,2'; width.dispatchEvent(new Event('change')); await until(() => $('[data-ways-tight]'), 'no way 1.2 m wide');
      // Letters are no width: said under the field, and no way stands as if it had it (G419).
      const again = $('[data-ways-width]'); again.value = 'bred'; again.dispatchEvent(new Event('change')); await until(() => $('[data-ways-wrong]'), 'said that it is no length');
      assert.ok(!$('[data-ways-tight]') && !$('[data-model-ways] dm-kv') && $('[data-ways-width]').value === 'bred' && !plan().includes('line'), 'and no way is shown');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache(); if (meta) await datasets.remove(meta.id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();
