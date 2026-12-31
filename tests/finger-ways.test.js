// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a finger can do that took a mouse or a key before (F879 a), at the page's own width: 390, 768 and 1 200 px with a touch screen on GitHub ([touch]).
 * Every finger here is a made one: no real touch screen has been tried.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fingers = D.require('tests/fingers'); const { wait, waitFor, tap } = fingers;

  test('Markera flera on the plan: every tap adds a wall or takes it away, the button says it is on, and a wall\'s end is no handle meanwhile (F879 a, G3)', async (assert) => {
    const a = await fingers.rita('Flera i planen');
    try {
      await a.plan(); const many = () => a.q('.dm-toolrow [data-view-tool="selectMany"]'); assert.ok(many(), 'the plan has Markera flera'); assert.equal(many().getAttribute('pressed'), 'false');
      const said = () => Array.from(a.view().marked()).map(Number).sort((x, y) => x - y); await tap(a.at([4, 0.1])); await waitFor(() => said().length === 1, 5000, 'a wall chosen'); const first = said()[0];
      many().querySelector('button').click(); await waitFor(() => many().getAttribute('pressed') === 'true', 3000, 'Markera flera on'); await wait(300);
      // Another wall, at a part of it where it is what lies on top.
      const v = a.view(); let other = 0; let there = [0, 0];
      for (const id of v.drawnIds().map(Number)) if (!other && id !== first && /^IfcWall/i.test(v.typeOf(id) || '') && v.axisOf(id)) for (const k of [0.5, 0.3, 0.7]) { const [p, q] = v.axisOf(id); const at = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; const px = v.pixelOf(at); if (!other && Number(v.pickAt(px[0], px[1])) === id && a.planEl().contains(fingers.under(a.at(at)))) { other = id; there = at; } }
      assert.ok(other, 'another wall to tap');
      await tap(a.at(there)); await waitFor(() => said().length === 2, 5000, 'two walls'); assert.deepEqual(said(), [first, other].sort((x, y) => x - y));
      await tap(a.at(there)); await waitFor(() => said().length === 1, 5000, 'the second taken away'); assert.deepEqual(said(), [first]);
      await tap(a.at(v.axisOf(first)[0])); await wait(300); assert.equal(a.q('[data-near-row="tool"]'), null, 'its end is not taken in the hand'); assert.equal(a.steps(), 0);
    } finally { await a.close(); }
  }, 180000);

  // Whether a real finger drawn down loads the page anew cannot be tried here: a made press never reaches the browser's own gesture. What is tried is what tells it not to.
  test('a finger drawn down never loads the page anew: the page says so, and its panels scroll and are pinched as before (F879 a, G4)', (assert) => {
    for (const el of [document.documentElement, document.body]) assert.equal(getComputedStyle(el).overscrollBehaviorY, 'contain', el.tagName);
    assert.equal(getComputedStyle(document.documentElement).overscrollBehaviorX, 'auto', 'the way back with a swipe from the side is the browser\'s');
    assert.equal(getComputedStyle(document.documentElement).touchAction, 'manipulation', 'two fingers still zoom the panels');
    const box = document.createElement('div'); box.style.cssText = 'position:fixed; inset:0 auto auto 0; width:200px; height:100px; overflow:auto;'; box.innerHTML = '<div style="height:400px"></div>'; document.body.appendChild(box);
    try { box.scrollTop = 120; assert.equal(box.scrollTop, 120); assert.equal(getComputedStyle(box).overscrollBehaviorY, 'auto', 'a panel is as it was'); } finally { box.remove(); }
  });

  test('where the sight stands: straight above the finger, beside it near the top, as far away everywhere and never outside (F879 a, G1)', (assert) => {
    const { aimAt, AWAY } = D.require('viz/sight'); const width = 390;
    assert.deepEqual(aimAt(200, 300, width), [200, 300 - AWAY]);
    for (const x of [2, 40, 200, 388]) for (const y of [6, 14, 40, 77, 78, 200]) {
      const [sx, sy] = aimAt(x, y, width); assert.ok(sx >= 0 && sx <= width && sy >= Math.min(y, 14) - 1e-9, `${x}, ${y} → ${sx}, ${sy} inside`);
      assert.ok(Math.abs(Math.hypot(sx - x, sy - y) - AWAY) < 1e-6, `${x}, ${y}: the hand is clear of it`);
    }
  });

  test('a finger held still with a tool in hand: a sight above it with the snap\'s mark, the point where the sight is, a tap as before, and given up by a second finger, the browser, the edge and Avbryt (F879 a, G1)', async (assert) => {
    const a = await fingers.rita('Siktet'); const { AWAY } = D.require('viz/sight');
    try {
      const sight = () => a.q('[data-sight]'); const begun = () => a.q('[data-near-row] [data-model-tools-finish] button') && fingers.seen(a.q('[data-near-row] [data-model-tools-finish] button'));
      const middle = () => { const r = sight().getBoundingClientRect(); return [r.left, r.top]; }; const near = (/** @type {number[]} */ p, /** @type {number[]} */ q, m = 2) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= m;
      // In 3D: the point on what the sight is over.
      // The tool's card lies over the foot of the view: the middle of what is left in sight.
      await a.tool('wall'); const c = a.cube.getBoundingClientRect(); const card = a.q('.dm-model-hint'); const foot = card && fingers.seen(card) ? Math.min(c.bottom, card.getBoundingClientRect().top) : c.bottom; const mid = [c.left + c.width / 2, (c.top + foot) / 2 + 20]; const eye = () => JSON.stringify(a.cube._dmModel.view().position || a.cube._dmModel.view());
      const was = eye(); let f = await fingers.hold(mid); assert.ok(sight(), 'a sight in 3D'); assert.ok(near(middle(), [mid[0], mid[1] - AWAY]), `above the finger: ${middle()}`); await f.to([mid[0] + 40, mid[1] + 10]); assert.ok(near(middle(), [mid[0] + 40, mid[1] + 10 - AWAY]), 'it follows'); assert.equal(eye(), was, 'the view stands');
      assert.ok(!begun()); await f.up(); assert.equal(sight(), null); await waitFor(begun, 5000, 'the first point in 3D'); await fingers.press(a.q('[data-near-out] button')); await waitFor(() => !a.q('[data-near-row="tool"]'), 5000, 'the tool put down'); assert.equal(a.steps(), 0);

      await a.plan(); await a.tool('wall'); if (a.view().fit) { a.view().fit(); await wait(400); }
      const below = (/** @type {number[]} */ p) => { const q = a.at(p); return [q[0], q[1] + AWAY]; }; const centre = () => String(a.view().map.getView().getCenter()); const start = [2, 2.4]; const end = [2, 4.1]; // high enough for a finger below them in a phone's low plan

      // Given up in each way: no sight left, and nothing begun.
      for (const [name, how] of /** @type {Array<[string, (f: any) => Promise<void>]>} */ ([
        ['a second finger', async (x) => { await x.second([below(start)[0] + 60, below(start)[1] - 20]); assert.equal(sight(), null, 'gone at once'); await x.up(); }],
        ['the browser', (x) => x.cancel()],
        ['Esc', async (x) => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assert.equal(sight(), null); await x.up(); }],
        ['the view\'s edge', async (x) => { const r = a.planEl().getBoundingClientRect(); await x.to([r.left + 1, below(start)[1]]); assert.ok(sight().hasAttribute('data-off') && fingers.seen(sight().querySelector('span')), 'it says so'); const w = sight().querySelector('span').getBoundingClientRect(); assert.ok(w.left >= r.left - 0.5 && w.right <= r.right + 0.5, 'the word whole in the view'); await x.up(); }],
        ['Avbryt in the row', async (x) => { const r = a.q('[data-near-out] button').getBoundingClientRect(); await x.to([r.left + r.width / 2, r.top + r.height / 2]); assert.ok(sight().hasAttribute('data-off')); await x.up(); }],
      ])) { const stood = centre(); f = await fingers.hold(below(start)); assert.ok(sight(), name + ': the sight is there'); await how(f); assert.equal(sight(), null, name); assert.ok(!begun() && a.steps() === 0 && a.q('[data-near-row="tool"]'), name + ' gives no point and keeps the tool'); if (name !== 'a second finger') assert.equal(centre(), stood, name + ': the plan stands'); if (a.view().fit) { a.view().fit(); await wait(200); } }

      // Moved before the sight has come it is a drag, which moves the plan.
      const stood = centre(); await fingers.swipe(below(start), [below(start)[0] + 50, below(start)[1] + 20]); assert.ok(centre() !== stood && !sight() && !begun(), 'a drag is a drag'); a.view().fit(); await wait(300);

      // Two points with the sight, and the snap's mark at it; the wall lies where the sight was.
      f = await fingers.hold([below(start)[0] + 20, below(start)[1] + 12]); await f.to(below(start)); const mark = a.q('.dm-snap-mark'); assert.ok(mark && !mark.hidden && fingers.seen(mark), 'the snap\'s mark'); assert.ok(near([mark.getBoundingClientRect().left, mark.getBoundingClientRect().top], middle(), 24), 'at the sight'); await f.up(); await waitFor(begun, 5000, 'the first point'); assert.ok(mark.hidden, 'and gone with the finger');
      f = await fingers.hold(below(end)); await f.up(); await waitFor(() => a.steps() === 1, 8000, 'the wall between the two');
      const px = a.view().pixelOf([2, 3.2]); const drawn = await waitFor(() => a.view().draftAt(px[0], px[1]), 5000, 'the wall in the plan'); const reach = Math.max(...drawn.pts.map((/** @type {number[]} */ p) => Math.min(Math.hypot(p[0] - start[0], p[1] - start[1]), Math.hypot(p[0] - end[0], p[1] - end[1])))); assert.ok(reach < Math.max(0.25, 14 * a.view().map.getView().getResolution()), `from ${start} to ${end}: ${JSON.stringify(drawn.pts)}`);

      // Near the top the sight stands beside the finger, inside the view.
      // What waits for Godkänn lies over a part of the plan's top: a place beside it.
      const r = a.planEl().getBoundingClientRect(); const top = [0.5, 0.6, 0.7, 0.75, 0.8, 0.4, 0.3, 0.2].map((k) => [r.left + r.width * k, r.top + 20]).find((p) => { const on = fingers.under(p); return a.planEl().contains(on) && !on.closest('button, .ol-control'); }); assert.ok(top, 'the plan\'s top in sight'); f = await fingers.hold(top); assert.ok(sight(), 'a sight near the top'); assert.ok(middle()[1] >= r.top + 8 && Math.abs(middle()[0] - top[0]) > 40, `beside it: ${middle()}, the view from ${r.top}`); await f.cancel();

      // A tap gives its point under the finger, with no sight, as before; and with no tool a finger held still is the menu's.
      await fingers.press(a.q('[data-near-out] button')); await waitFor(() => !a.q('[data-near-row="tool"]'), 5000, 'the tool put down'); await a.tool('wall'); 
      const tapAt = async (/** @type {number[]} */ p) => { const q = a.at(p); const on = fingers.under(q); assert.ok(a.planEl().contains(on), `${innerWidth} px: under the finger at ${p} lies ${on.tagName}.${on.className} "${String(on.textContent).trim().slice(0, 40)}"`); await tap(q); const now = a.at(p); assert.ok(near(now, q), `the plan stands at the tap: ${q} became ${now}`); };
      await tapAt([4, 2.4]); assert.equal(sight(), null); await waitFor(begun, 5000, 'the first tap\'s point'); await tapAt([4, 4.1]); await waitFor(() => a.steps() === 2, 8000, 'a wall with two taps'); // clear of the inner wall, which a finger snaps to in a phone's small plan
      const p2 = a.view().pixelOf([4, 3.2]); assert.ok(await waitFor(() => a.view().draftAt(p2[0], p2[1]), 5000, 'where the taps were'));
      await fingers.press(a.q('[data-near-out] button')); await waitFor(() => !a.q('[data-near-row="tool"]'), 5000, 'the tool put down again'); f = await fingers.hold(a.at([4, 0.1])); assert.equal(sight(), null, 'no sight without a tool'); await f.up(); const menu = await waitFor(() => document.querySelector('[role="menu"]'), 5000, 'the menu'); menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    } finally { await a.close(); }
  }, 240000);

  test('the sight over a map where OpenLayers draws: the corner lies where the sight was with its snap, and a sight given up leaves the shape as it was (F879 a, G1)', async (assert) => {
    const back = fingers.loose(); const ol = await D.require('viz/ol').ensure(); const { AWAY } = D.require('viz/sight'); const el = document.createElement('div'); el.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:360px; z-index:9000; background:white;'; document.body.appendChild(el);
    const map = D.require('viz/ol').trueAim(new ol.Map(Object.assign({ target: el, controls: [], layers: [], view: new ol.View({ center: [180, 180], resolution: 1 }) }, D.require('viz/ol').touchOptions())));
    try {
      D.require('viz/ol').hub(map, el, { active: () => false }); map.renderSync(); const source = new ol.source.Vector(); const snaps = new ol.source.Vector({ features: [new ol.Feature(new ol.geom.Point([250, 200]))] });
      const draw = new ol.interaction.Draw({ source, type: 'LineString' }); /** @type {any} */ let line = null; draw.on('drawstart', (/** @type {any} */ e) => { line = e.feature; }); draw.on('drawabort', () => { line = null; }); map.addInteraction(draw); map.addInteraction(new ol.interaction.Snap({ source: snaps, pixelTolerance: 14 })); map.renderSync();
      // The map's own coordinates have north up: a place on the screen from the map's.
      const at = (/** @type {number[]} */ p) => [p[0], 360 - p[1]]; const under = (/** @type {number[]} */ p) => [p[0], 360 - p[1] + AWAY]; const corners = () => (line ? line.getGeometry().getCoordinates().length - 1 : 0); const centre = String(map.getView().getCenter());
      await tap(at([60, 60])); assert.equal(corners(), 1, 'a tap begins the line');
      let f = await fingers.hold(under([240, 190]), 720); assert.ok(el.querySelector('[data-sight]'), 'the sight'); await f.to(under([246, 206])); await f.up(); assert.equal(corners(), 2, 'one corner more'); assert.deepEqual(line.getGeometry().getCoordinates()[1], [250, 200], 'at what it snapped to');
      f = await fingers.hold(under([120, 220]), 720); await f.to(under([130, 240])); await f.cancel(); assert.equal(corners(), 2, 'given up by the browser'); f = await fingers.hold(under([120, 220]), 720); await f.to([1, 200]); await f.up(); assert.equal(corners(), 2, 'given up at the edge'); assert.equal(el.querySelector('[data-sight]'), null);
      assert.equal(String(map.getView().getCenter()), centre, 'the map stands'); await tap(at([60, 250])); assert.equal(corners(), 3, 'and a tap goes on');
    } finally { back(); map.setTarget(null); el.remove(); }
  }, 30000);

  test('the plan map with a finger: held still it opens the menu of the area under it, Markera flera is there for who marks many, and a swipe or two fingers open nothing (F879 a, G2)', async (assert) => {
    const back = fingers.loose(); const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:30; background:white;'; document.body.appendChild(root); const consent = D.require('platform/consent'); const datasets = D.require('data/datasets'); let id = '';
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const t = D.require('ui/i18n').t; const menu = () => document.querySelector('.dm-menu:has([data-menu-item])'); const item = (/** @type {string} */ name) => /** @type {any} */ (menu() && /** @type {any} */ (menu()).querySelector(`[data-menu-item="${name}"]`));
    try {
      consent.setAsker(async () => ({ allow: false, remember: false })); history.replaceState(null, '', location.pathname + location.search); D.require('ui/finger').set('touch'); await D.ensure(['plan', 'bearbeta']); const plan = D.require('data/plan');
      const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] });
      const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', geometri: box(15.2, 59.27, 0.02, 0.01) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: box(15.2, 59.27, 0.01, 0.01) }, { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: box(15.21, 59.27, 0.01, 0.01) }];
      const ds = await datasets.create({ name: 'Fingrar på plankartan', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) }); id = ds.id;
      const hd = await datasets.ensureOpen(id); hd.meta.plan = Object.assign({}, hd.meta.plan, { slag: 'detaljplan', beteckning: 'DP 1', namn: 'Fingrar på plankartan', crs: 'EPSG:3006', status: 'samråd' }); await hd.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(hd.meta.plan)]); await datasets.save(id);
      const shell = await D.require('app').start(root); shell.store.set({ selectedId: id }); shell.activate('bearbeta'); const map = () => q('.dm-plan-view[data-plan-layers-drawn]'); await waitFor(() => map() && fingers.seen(map()), 30000, 'the plan map'); await wait(900);
      const shut = async () => { if (innerWidth < 1100) for (const side of ['left', 'right']) { const b = q(`.dm-${side} .dm-sheet-close button`); if (b && fingers.seen(b)) { b.click(); await wait(300); } } }; await shut();
      // The two areas lie beside each other: a place by its share of the plan's width, below the middle where no designation stands.
      const at = (/** @type {number} */ k) => { const hold = map()._dmPlan; hold.map.updateSize(); hold.map.renderSync(); const px = hold.map.getPixelFromCoordinate(hold.toMap([15.2 + 0.02 * k, 59.273])); const r = map().querySelector('.ol-viewport').getBoundingClientRect(); return [r.left + px[0], r.top + px[1]]; }; const west = at(0.3); const picked = () => map().getAttribute('data-plan-picked') || '0';
      await tap(west); await waitFor(() => picked() === '1', 5000, 'one area marked'); await wait(400); await shut();
      let f = await fingers.hold(at(0.7)); assert.ok(!menu() && picked() === '1', 'nothing happens while it is held'); await f.up(); await waitFor(menu, 4000, 'the menu'); await wait(400); assert.equal(picked(), '1', 'the menu changes nothing');
      for (const x of /** @type {any} */ (menu()).querySelectorAll('[data-menu-item]')) { const r = x.getBoundingClientRect(); assert.ok((r.height >= 43.5 || !(innerWidth < 760 || matchMedia('(any-pointer: coarse)').matches)) && r.left >= 0 && r.right <= innerWidth + 0.5, `${x.textContent}: ${Math.round(r.width)}×${Math.round(r.height)}`); }
      assert.equal(item('add').textContent.trim(), t('plan.menu.add')); await fingers.press(item('add')); await waitFor(() => picked() === '2', 5000, 'added'); f = await fingers.hold(at(0.7)); await f.up(); await waitFor(menu, 4000, 'the menu again'); assert.equal(item('add').textContent.trim(), t('plan.menu.remove')); await fingers.press(item('none')); await waitFor(() => picked() === '0', 5000, 'all let go');

      // A swipe that is slow, and two fingers held, open nothing.
      f = await fingers.hold(at(0.3), 200); await f.to([west[0] + 40, west[1]]); await wait(500); await f.up(); assert.ok(!menu(), 'a drag'); f = await fingers.hold(at(0.4), 100); await f.second(at(0.6)); await wait(600); await f.up(); assert.ok(!menu() && picked() === '0', 'two fingers');

      // Who marks many turns on Markera flera, in sight or in Fler alternativ, and then a tap is enough.
      const many = () => q('[data-view-tool="selectMany"]'); const inMore = () => Array.from(root.querySelectorAll('dm-menu-button')).filter(fingers.seen).some((/** @type {any} */ b) => { const x = typeof b.items === 'function' ? b.items() : b.items; return Array.isArray(x) && x.some((y) => y && y.label === t('viewbar.selectMany')); });
      assert.ok(many() && (fingers.seen(many()) || inMore()), 'Markera flera is within reach'); f = await fingers.hold(at(0.45)); await f.up(); await waitFor(menu, 4000, 'the menu once more'); assert.equal(item('many').getAttribute('aria-checked'), 'false'); await fingers.press(item('many')); await waitFor(() => map().hasAttribute('data-plan-many'), 3000, 'Markera flera on'); await wait(300);
      await tap(at(0.25)); await waitFor(() => picked() === '1', 5000, 'one'); await wait(300); await tap(at(0.75)); await waitFor(() => picked() === '2', 5000, 'two with two taps');
    } finally { back(); consent.setAsker(null); D.require('ui/finger').set(''); root.remove(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
