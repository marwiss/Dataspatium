// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Modell ur foton (P-153; ui/bearbeta/photo-model) as a person uses it: pictures drawn here of a house of known measures,
 * marked, solved, made into building parts, put in Ändringar and laid beside the model in Foto i modellen. No photos of anything real.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const [W, H] = [800, 600];
  /** A phone's main camera at 800 × 600 pixels: what the app takes for a picture that says nothing of its lens. */
  const F = 26 * Math.hypot(W, H) / Math.hypot(36, 24);
  function camera(at, to) { const d = to.map((x, i) => x - at[i]); const l = Math.hypot(...d); const z = d.map((x) => x / l); const s = Math.hypot(z[0], z[1]); const x = [z[1] / s, -z[0] / s, 0]; const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; return { at, R: [x, y, z], f: F, k: 0, cx: W / 2, cy: H / 2 }; }
  const HOUSE = { A: [0, 0, 0], B: [8, 0, 0], C: [8, 6, 0], D: [0, 6, 0], E: [0, 0, 2.7], F: [8, 0, 2.7], G: [8, 6, 2.7], H: [0, 6, 2.7], I: [0, 3, 4.6], J: [8, 3, 4.6], K: [1, 0, 0], L: [2, 0, 2.1], M: [4, 0, 0.9], N: [5.6, 0, 2.1] };
  const CAMS = [[-7, -9, 1.6], [3, -13, 1.7], [15, -7, 1.6], [16, 12, 1.7], [4, 18, 1.6], [-8, 13, 1.7]].map((at) => camera(at, [4, 3, 1.8]));
  const FACES = [['A', 'B', 'F', 'E'], ['B', 'C', 'G', 'J', 'F'], ['C', 'D', 'H', 'G'], ['D', 'A', 'E', 'I', 'H'], ['E', 'F', 'J', 'I'], ['G', 'H', 'I', 'J'], ['K', 'L', 'M', 'N']];
  /** A drawing of the house from a camera, as a PNG file. */
  async function picture(cam, name) {
    const see = D.require('data/photo-solve').kernel.see; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.fillStyle = '#dfe7ee'; g.fillRect(0, 0, W, H); g.strokeStyle = '#333333';
    for (const f of FACES) { g.beginPath(); f.forEach((id, i) => { const p = see(cam, HOUSE[id]); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); g.stroke(); }
    return new File([/** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))], name, { type: 'image/png' });
  }

  test('photo model: corners clicked in pictures are solved, become a house in the change set, and the photo is laid beside the model', async (assert) => {
    await D.ensure(['bearbeta', 'import']); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]);
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const known = new Set((await datasets.list()).map((d) => d.id));
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Fotohus'); made.push(ds.id); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the model in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita'); await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 30000, 'the 3D view');
      assert.ok(await waitFor(() => root.querySelector('[data-model-group-items="data"] [data-model-photos] button'), 5000, 'Modell ur foton in the menu'));
      // The dialog itself, with a hand on it: the menu's button opens the same.
      let panel = /** @type {any} */ (null); let taken = /** @type {any[]} */ ([]); let from = '';
      const host = { storeys: () => ['Plan 1', 'Plan 2'], startStorey: () => 'Plan 1', planOf: () => ({ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }), load: async () => {}, add: (steps, f) => { taken = steps; from = f; return { added: steps.length, refused: null }; } };
      const mod = D.require('ui/bearbeta/photo-model'); const openIt = () => { panel = null; return mod.open({ store: shell.store, shell, ui: { toast: { show: () => {} } }, services: { files: {} } }, ds, host, { onPanel: (p) => { panel = p; } }); };
      const done = openIt(); await waitFor(() => panel, 5000, 'the dialog'); const $ = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
      await panel.take(await Promise.all(CAMS.map((c, i) => picture(c, `foto ${i + 1}.png`)))); assert.equal(panel.state.error, ''); assert.equal(panel.state.pics.length, 6); assert.equal(shell.store.get().selectedId, ds.id, 'the model stays chosen behind'); assert.ok(near(panel.state.pics[0].f, F, 1) && $('[data-photo-model-collection]').value === panel.state.id, 'read as a new image collection');
      // One under another in a narrow window, or side by side: no picture lies over the next one's choices or over the side.
      const parts = [...panel.el.querySelectorAll('.dm-pm-bar, .dm-pm-board'), $('.dm-pm-side')].map((x) => x.getBoundingClientRect()); assert.equal(parts.length, 5); parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1, `apart: ${[a, b].map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round).join(' ')).join(' and ')}`)));
      // The first corner is clicked in both pictures shown, where it lies.
      const see = D.require('data/photo-solve').kernel.see;
      const click = async (i, id) => { const b = panel.board[i]; b.setPointerCapture = () => {}; await new Promise((r) => setTimeout(r, 60)); const q = see(CAMS[i], HOUSE[id]); const r = b.getBoundingClientRect(); const box = b.viewBox.baseVal; const k = Math.min(r.width / box.width, r.height / box.height); const o = { bubbles: true, button: 0, pointerId: 1, clientX: r.left + (r.width - box.width * k) / 2 + (q[0] - box.x) * k, clientY: r.top + (r.height - box.height * k) / 2 + (q[1] - box.y) * k }; b.dispatchEvent(new PointerEvent('pointerdown', o)); b.dispatchEvent(new PointerEvent('pointerup', o)); return q; };
      const a = await click(0, 'A'); await click(1, 'A'); const first = panel.state.data.points[0]; assert.equal(panel.state.data.points.length, 1); assert.ok(first.name === 'A' && near(first.marks['foto 1.png'][0], a[0], 1) && near(first.marks['foto 1.png'][1], a[1], 1) && first.marks['foto 2.png'], JSON.stringify(first));
      panel.board[0].focus(); const x0 = first.marks['foto 1.png'][0]; panel.board[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); assert.ok(near(first.marks['foto 1.png'][0], x0 + 1, 1e-6), 'moved one pixel by the keyboard');
      // A new point is set in both pictures also where another lies; with none being marked, the mark there is chosen (G511).
      press($('[data-photo-model-add-point]')); await click(0, 'A'); await click(1, 'A'); assert.deepEqual(panel.state.data.points.map((p) => Object.keys(p.marks).length), [2, 2], 'its own marks'); const own = panel.state.point; assert.ok(own && own !== first.id, 'and it is still the one chosen');
      press($('[data-photo-model-drop-point]')); assert.deepEqual([panel.state.data.points.length, panel.state.point], [1, '']); await click(0, 'A'); assert.deepEqual([panel.state.point, panel.state.data.points.length], [first.id, 1], 'the mark there chosen');
      // The two pictures are of lines alone: what the comparison answers is shown and judged, proposals made here in its place.
      panel.state.offers = { now: null, list: ['B', 'C', 'F'].map((id) => ({ id: null, marks: { 'foto 1.png': see(CAMS[0], HOUSE[id]), 'foto 2.png': see(CAMS[1], HOUSE[id]) } })).concat([{ id: first.id, marks: { 'foto 1.png': a, 'foto 2.png': see(CAMS[1], HOUSE.A) } }]) }; panel.redraw();
      const told = () => $('[data-photo-model-offers] [role="status"]').textContent; assert.equal(told(), D.t('photomodel.offer.n', { n: '4' })); const list = panel.state.offers.list; list[0].why = 'two'; panel.redraw(); assert.equal(told(), D.t('photomodel.offer.n.mixed', { n: '4' }), 'green and yellow (G510)'); for (const o of list) o.why = 'two'; panel.redraw(); assert.equal(told(), D.t('photomodel.offer.n.unsure', { n: '4' }), 'all yellow'); for (const o of list) delete o.why; panel.redraw();
      assert.equal(panel.el.querySelectorAll('.dm-pm-offer').length, 8, 'drawn in both'); press($('[data-photo-model-offer-review]')); assert.ok(panel.state.panes[0].box.w < W / 4, 'enlarged');
      press($('[data-photo-model-offer-yes]')); press($('[data-photo-model-offer-no]')); assert.equal(panel.state.offers.list.length, 2); assert.equal(panel.state.data.points.length, 2); press($('[data-photo-model-offer-all]')); assert.equal(panel.state.offers, null); assert.deepEqual(panel.state.data.points.map((p) => Object.keys(p.marks).length), [2, 2, 2], 'taken in, one refused, the marked one moved');
      // The rest of the marks, each a third of a pixel off in some direction.
      panel.state.data.points = Object.keys(HOUSE).map((id, n) => ({ id, name: id, floor: 'ABCD'.includes(id), marks: Object.fromEntries(CAMS.map((c, i) => [`foto ${i + 1}.png`, see(c, HOUSE[id]).map((v, k) => v + 0.33 * Math.sin(n * 7 + i * 3 + k * 5))])) }));
      press($('[data-photo-model-add-measure]')); panel.state.data.measures[0] = { a: 'A', b: 'B', length: 8 }; press($('[data-photo-model-add-measure]')); panel.state.data.measures[1] = { a: 'B', b: 'C', length: 6 }; press($('[data-photo-model-add-plumb]')); panel.state.data.upright[0] = { foot: 'A', top: 'E' };
      press($('[data-photo-model-solve-do]')); await waitFor(() => panel.state.got || panel.state.error, 30000, 'the solution'); assert.equal(panel.state.error, ''); assert.ok(panel.state.got.cameras.every(Boolean) && panel.state.got.px < 0.6, `mean error ${panel.state.got.px}`);
      assert.ok($('[data-photo-model-worst]') && $('[data-photo-model-worst]').textContent.includes('foto '), 'the worst point named with its picture'); assert.ok(near(panel.state.got.measures[1].error, 0, 0.04) && /mm/.test(panel.el.querySelectorAll('[data-photo-model-error]')[1].textContent), 'the check measure in millimetres');
      const part = (kind, ids) => { const s = $('[data-photo-model-add-part]'); s.value = kind; s.dispatchEvent(new Event('change')); for (const id of ids) $(`[data-photo-model-point="${id}"]`).click(); };
      part('room', 'ABCD'); part('door', 'KL'); part('window', 'MN'); part('roof', 'EFGHIJ'); const f = panel.state.finds; assert.deepEqual([f.walls.length, f.slabs.length, f.openings.length, f.roofs.length, f.problems.length], [4, 1, 2, 1, 0]); assert.ok(near(f.openings.find((x) => x.kind === 'window').width, 1.6, 0.05) && near(f.walls[0].height, 2.7, 0.05), 'their measures'); assert.ok(panel.el.querySelector('.dm-pm-wall'), 'drawn over the picture');
      // What is taken when nothing is chosen, by name, and no axis toward its own start (G513).
      const choices = (sel) => $(sel).options.map((o) => o.label); assert.deepEqual([choices('[data-photo-model-origin]')[0], choices('[data-photo-model-along]')[0]], [D.t('photomodel.origin.auto', { name: 'A' }), D.t('photomodel.along.auto', { name: 'B' })]); assert.ok(!choices('[data-photo-model-along]').includes('A') && choices('[data-photo-model-along]').includes('B'));
      press($('[data-photo-model-add]')); assert.equal(await done, true); assert.equal(from, 'photos'); assert.deepEqual(taken.map((x) => x.tool), ['create_elements', 'create_elements', 'create_slab', 'create_roof', 'extend_walls', 'set_approval']); assert.equal(taken[5].args.status, D.t('model.plan.parts.mark.status'));
      const cs = await D.ensure(['ai'], () => D.require('ai/write-tools')).then((tools) => { const c = tools.create('foto'); for (const x of taken) { const got = tools.call(c, x.tool, x.args); assert.ok(!got.error, `${x.tool}: ${got.error}`); } return c; }); assert.equal(cs.ops.length, 6);
      // Opened again the marks and the parts are there, solved anew, and the photo goes beside the model from its solved camera.
      const second = openIt(); await waitFor(() => panel && panel.state.got, 30000, 'opened again, solved'); assert.equal(panel.state.data.parts.length, 4); const cam = panel.cameraIn('foto 1.png'); assert.ok(Math.hypot(cam.x + 7, cam.y + 9, cam.z - 1.6) < 0.15, JSON.stringify(cam)); press($('[data-photo-model-compare]')); await second;
      const view = /** @type {any} */ (await waitFor(() => { const m = shell.modes.get('kontrollera'); return m && m.photo && m.photo.state.from.place === 'solved' && m.photo; }, 30000, 'Foto i modellen')); assert.ok(view.state.photo.name === 'foto 1.png' && near(view.state.cam.x, cam.x, 1e-9) && near(view.state.cam.floor + view.state.cam.eye, cam.z, 1e-6), 'the camera where it was solved'); assert.ok(/rotate/.test(root.querySelector('.dm-photo-shot img').getAttribute('style') || '') || !cam.roll, 'the picture levelled');
      // A point taken away while the solution is on its way leaves it out of date, and marks still being read are not written over with none.
      const third = openIt(); await waitFor(() => panel && panel.state.got, 30000, 'opened a third time'); const solving = panel.solve(); $('[data-photo-model-point="N"]').click(); press($('[data-photo-model-drop-point]')); await solving; assert.ok(panel.state.got && panel.state.stale, 'said to be out of date');
      const kept = panel.state.id; const reading = panel.choose(kept); panel.close(); await third; await reading; assert.equal((await datasets.get(kept)).photoPoints.points.length, 13, 'the marks are still there');
      return 'ok';
    } finally {
      for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close(); for (const d of await datasets.list()) if (!known.has(d.id)) await datasets.remove(d.id).catch(() => {});
      root.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
  }, 120000);

  test('photo model: a name half typed stays when the side is drawn anew, the last collection chosen is shown, and marks that could not be kept are found again', async (assert) => {
    await D.ensure(['bearbeta', 'import']); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const images = await D.ensure(['import'], () => D.require('io/importers/images')); const made = /** @type {string[]} */ ([]); const real = datasets.updateMeta;
    try {
      const shots = await Promise.all(CAMS.slice(0, 2).map((c, i) => picture(c, `foto ${i + 1}.png`)));
      for (const name of ['Ett', 'Två']) made.push((await images.importFiles(shots, { originals: true, beside: true }, name)).id);
      const store = { get: () => ({ datasets: made.map((id, i) => ({ id, kind: 'images', name: String(i) })) }), set: () => {} }; const host = { storeys: () => ['Havsnivå', 'Plan 1'], startStorey: () => 'Plan 1', planOf: () => null, load: async () => {}, add: () => ({ added: 0, refused: null }) };
      let panel = /** @type {any} */ (null); const openIt = () => { panel = null; return D.require('ui/bearbeta/photo-model').open({ store, shell: { log: () => {} }, ui: { toast: { show: () => {} } }, services: { files: {} } }, { id: 'granskat-hus', name: 'Hus' }, host, { onPanel: (p) => { panel = p; } }); };
      const first = openIt(); await waitFor(() => panel, 5000, 'the dialog'); const field = () => panel.el.querySelector('[data-photo-model-name] input');
      await panel.choose(made[0]); assert.equal(panel.state.data.storey, 'Plan 1', 'the storey a model is begun on, not the first of the list (P-866)');
      press(panel.el.querySelector('[data-photo-model-add-point]')); await waitFor(field, 3000, 'the name of the point');
      field().focus(); field().dispatchEvent(new FocusEvent('focusin', { bubbles: true })); field().value = 'Knut'; panel.redraw(); assert.ok(field().value === 'Knut' && document.activeElement === field(), 'still being typed'); assert.equal(panel.state.data.points[0].name, 'A');
      const left = field(); left.blur(); left.dispatchEvent(new Event('blur')); await waitFor(() => panel.state.data.points[0].name === 'Knut', 3000, 'the name taken when the field is left');
      // The first choice waits for the marks to be kept; the second, made meanwhile, is the one that counts.
      let go = /** @type {() => void} */ (() => {}); const gate = new Promise((resolve) => { go = () => resolve(null); }); datasets.updateMeta = async (...a) => { await gate; return real(...a); };
      const slow = panel.choose(''); const last = panel.choose(made[1]); go(); await Promise.all([slow, last]); assert.equal(panel.state.id, made[1], 'the last one chosen'); datasets.updateMeta = real; assert.equal((await datasets.get(made[0])).photoPoints.points[0].name, 'Knut');
      // Refused by the storage at the end: the marks are in the draft and there when the dialog opens again.
      press(panel.el.querySelector('[data-photo-model-add-point]')); datasets.updateMeta = async () => { throw new Error('fullt'); }; panel.close(); await first; datasets.updateMeta = real;
      const again = openIt(); await waitFor(() => panel && panel.state.id === made[1] && panel.state.data.points.length === 1, 10000, 'the marks again'); panel.close(); await again; assert.equal((await datasets.get(made[1])).photoPoints.points.length, 1, 'and kept now');
      return 'ok';
    } finally {
      datasets.updateMeta = real; for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close(); await idb.setSetting('photomodel.draft.granskat-hus', null); for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 60000);

  test('photo model: printed markers and corners in all the photos are proposed, shown and only then taken in, and give the scale', async (assert) => {
    await D.ensure(['bearbeta', 'import']); const datasets = D.require('data/datasets'); const known = new Set((await datasets.list()).map((d) => d.id)); const { camera: from, draw, cornersOf } = D.require('tests/fixtures/photo-house');
    const all = [{ id: 7, on: 0, u: 4, v: 1.2, turn: 1 }, { id: 12, on: 0, u: 7.3, v: 0.6, turn: 2 }, { id: 48, on: 0, u: 2.2, v: 0.5 }].map((m) => Object.assign({ side: 0.4 }, m)); const cams = [[4, -8.5], [6, -8], [8, -7.5]].map(([x, y], i) => from([x, y, 1.5 + 0.2 * i], [5.2, 1.2, 1.2], 0.02 * (i % 2)));
    const file = async (im, name) => { const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); const d = g.createImageData(im.w, im.h); for (let i = 0; i < im.g.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = im.g[i]; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); return new File([/** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))], name, { type: 'image/png' }); };
    let list = await datasets.list(); const files = /** @type {string[]} */ ([]); let panel = /** @type {any} */ (null); const host = { storeys: () => ['Plan 1'], startStorey: () => 'Plan 1', planOf: () => null, load: async () => {}, add: () => ({ added: 0, refused: null }) };
    const ctx = { store: { get: () => ({ datasets: list }), set: () => {} }, shell: { log: () => {}, activate: () => {}, reloadDatasets: async () => { list = await datasets.list(); } }, ui: { toast: { show: () => {} } }, services: { files: { download: (_b, name) => files.push(name), safeName: (a, b) => `${a}.${b}` } } };
    const done = D.require('ui/bearbeta/photo-model').open(ctx, { id: 'none', name: 'Huset' }, host, { onPanel: (p) => { panel = p; } }); const $ = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
    try {
      await waitFor(() => panel, 5000, 'the dialog'); await panel.take(await Promise.all(cams.map((c, i) => file(draw(c, [1, 0], 5 + i, { markers: all }), `foto ${i + 1}.png`)))); assert.equal(panel.state.error, ''); await panel.printSheets(); assert.ok(files.length === 1 && files[0].endsWith('.pdf') && near(panel.state.data.markers.side, 0.16, 1e-9), 'a sheet to print'); panel.state.data.markers.side = 0.4;
      press($('[data-photo-model-markers]')); await waitFor(() => !panel.state.busy, 60000, 'the markers'); assert.equal(panel.state.error, ''); assert.deepEqual(panel.state.offers.list.map((o) => o.marker), [7, 12, 48]); assert.equal(panel.state.data.points.length, 0, 'nothing taken in by itself');
      press($('[data-photo-model-offer-review]'));
      assert.equal(panel.el.querySelectorAll('[data-photo-model-crop]').length, 3, 'shown in each photo'); press($('[data-photo-model-offer-yes]')); assert.deepEqual(panel.state.data.points.map((p) => p.name), ['7:1', '7:2', '7:3', '7:4']); while (panel.state.offers) press($('[data-photo-model-offer-yes]')); assert.equal(panel.el.querySelectorAll('[data-photo-model-marker]').length, 3, 'one row a marker');
      press($('[data-photo-model-solve-do]')); await waitFor(() => !panel.state.busy, 60000, 'the solution'); assert.equal(panel.state.error, ''); const at = (name) => panel.state.got.points.find((p) => p.id === panel.state.data.points.find((x) => x.name === name).id).at; const real = Math.hypot(...cornersOf(all[2])[0].map((v, i) => v - cornersOf(all[1])[0][i])); const got = Math.hypot(...at('48:1').map((v, i) => v - at('12:1')[i])); assert.ok(near(got, real, real * 0.02), `${got} for ${real} m`); assert.equal($('[data-photo-model-marker-check]').getAttribute('data-photo-model-marker-check'), 'scale');
      press($('[data-photo-model-tracks]')); assert.ok($('[data-photo-model-stop]'), 'can be stopped'); await waitFor(() => !panel.state.busy, 80000, 'the corners'); assert.equal(panel.state.error, ''); assert.ok(panel.state.offers && panel.state.offers.list.length >= 8, `${panel.state.offers && panel.state.offers.list.length} corners proposed: ${panel.state.told}`); assert.equal(panel.state.data.points.length, 12, 'still only the markers');
      const n = panel.state.offers.list.length; press($('[data-photo-model-offer-review]'));
      press($('[data-photo-model-offer-no]')); assert.equal(panel.state.offers.list.length, n - 1); assert.equal(panel.state.data.points.length, 12); const sure = panel.state.offers.list.filter((o) => !o.why).length; assert.ok(sure, 'some of them sure'); press($('[data-photo-model-offer-sure]') || $('[data-photo-model-offer-all]')); assert.equal(panel.state.data.points.length, 12 + sure, 'the unsure ones left for the person'); assert.ok(panel.state.data.points.length > 12 && panel.state.stale, 'the sure ones taken in'); return `ok, ${n} corners, ${sure} sure, ${Math.round((got - real) * 1000)} mm of ${real.toFixed(2)} m`;
    } finally {
      if (panel) panel.close(); await done; for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close(); for (const d of await datasets.list()) if (!known.has(d.id)) await datasets.remove(d.id).catch(() => {}); await D.require('platform/storage/idb').setSetting('photomodel.draft.none', null);
    }
  }, 180000);

  test('photo model: the camera of a rolled photo keeps its lean in BCF, and what is kept is read back', (assert) => {
    return D.ensure(['bearbeta'], () => {
      const cam = D.require('data/photo-camera').cameraOf({ x: 0, y: 0, floor: 0, heading: 0, tilt: 0, roll: 90, fov: 50, aspect: 1 }); assert.deepEqual(cam.camera_up_vector, { x: 1, y: 0, z: 0 }); assert.equal(D.require('data/photo-camera').cameraOf({ x: 0, y: 0, floor: 0, heading: 30, tilt: 0, fov: 50, aspect: 1 }).camera_up_vector.z, 1);
      const m = D.require('ui/bearbeta/photo-model'); assert.equal(m.dataOf({ form: 'other', points: [1] }).points.length, 0); assert.equal(m.nextName([{ name: 'A' }, { name: 'C' }]), 'B');
      const data = Object.assign(m.dataOf(null), { points: ['A', 'B', 'C'].map((id) => ({ id, name: id, floor: true, marks: { y: [1, 2] } })), measures: [{ a: 'A', b: 'A', length: 1 }, { a: 'A', b: 'B', length: 2 }, { a: 'B', b: 'C', length: 3 }] }); const { names, task } = m.taskOf(data, [{ name: 'x', w: 1, h: 1, f: 1 }, { name: 'y', w: 4, h: 3, f: 5 }]);
      assert.deepEqual([names, task.pictures.length, task.points[0].marks, task.measures.map((x) => x.check), task.level, task.origin, task.along], [['y'], 1, { 0: [1, 2] }, [false, true], [['A', 'B', 'C']], 'A', 'B']); return 'ok';
    });
  });
})();
