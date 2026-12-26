// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a photographed floor plan (P-2999): an invented evacuation plan drawn here pixel by pixel, as a camera sees one on a wall:
 * thin grey double walls, light orange doors, blue fittings, red names, a thick purple way out, a warm lamp from one side, and the
 * sheet askew with one side further away. Its colours are read apart, its doors by their leaves, its scale suggested from them, and
 * four corners make it straight again. A ruler beside it is no wall.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const loaded = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));
  const NAMES = { lines: 'Linjer', arcs: 'Bågar', fills: 'Fyllda ytor', colors: { red: 'röd', orange: 'orange', yellow: 'gul', green: 'grön', cyan: 'cyan', blue: 'blå', violet: 'violett', magenta: 'magenta' } };
  /** Metres per pixel of the plan where it is not askew. */
  const PX = 0.0125;
  const GREY = [118, 112, 106]; const ORANGE = [226, 168, 104]; const LIGHT = [204, 178, 146]; const BLUE = [92, 142, 158]; const RED = [178, 72, 70]; const PURPLE = [138, 40, 110];

  /**
   * A photo of the plan. `corners` is where the sheet's four corners lie in it (from the upper left, clockwise), as shares of the picture.
   * @param {{w?: number, h?: number, corners?: number[][], ruler?: boolean, ink?: (c: number[]) => number[]}} [o]
   */
  function photo(o = {}) {
    const w = o.w || 1500; const h = o.h || 1100; const rgba = new Uint8ClampedArray(w * h * 4); let seed = 7; const ink = o.ink || ((c) => c);
    // A warm lamp from the right, darker to the left and below; the paper has a grain.
    const light = (x, y) => 0.8 + 0.16 * x / w - 0.1 * y / h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { seed = (seed * 16807) % 2147483647; const g = light(x, y); const n = seed % 5; rgba.set([240 * g + n, 230 * g + n, 214 * g + n, 255], (y * w + x) * 4); }
    const quad = (o.corners || [[0, 0], [1, 0], [1, 1], [0, 1]]).map((p) => [p[0] * w, p[1] * h]);
    // From the unit square to the four corners (Heckbert's projective mapping).
    const [a, b, c, d] = quad; const sx = a[0] - b[0] + c[0] - d[0]; const sy = a[1] - b[1] + c[1] - d[1]; const [x1, y1, x2, y2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]]; const den = x1 * y2 - x2 * y1; const g = (sx * y2 - x2 * sy) / den; const k = (x1 * sy - sx * y1) / den;
    const seen = (p) => { const u = p[0] / PX / w; const v = 1 - p[1] / PX / h; const z = g * u + k * v + 1; return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + k * d[0]) * v + a[0]) / z, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + k * d[1]) * v + a[1]) / z]; };
    const dot = (q, colour, much) => { const i = Math.round(q[0]); const j = Math.round(q[1]); if (i < 0 || j < 0 || i >= w || j >= h) return; const n = (j * w + i) * 4; const l = light(i, j); for (let m = 0; m < 3; m++) rgba[n + m] = Math.min(rgba[n + m], rgba[n + m] * (1 - much) + colour[m] * l * 1.05 * much); };
    /** A line in metres from the sheet's lower left corner, `pen` pixels wide. */
    const line = (p, q, colour, pen = 2) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; for (let i = 0; i <= l; i += PX / 2) for (let t = -(pen - 1) / 2; t <= (pen - 1) / 2; t += 0.5) dot(seen([p[0] + (q[0] - p[0]) * i / l + n[0] * t * PX, p[1] + (q[1] - p[1]) * i / l + n[1] * t * PX]), ink(colour), 0.95); };
    const box = (x, y, u, v, colour, pen) => { line([x, y], [u, y], colour, pen); line([u, y], [u, v], colour, pen); line([u, v], [x, v], colour, pen); line([x, v], [x, y], colour, pen); };
    const arc = (c0, r, from, to, colour, pen = 1.5) => { for (let i = from; i <= to; i += PX / 2 / r) for (let t = -(pen - 1) / 2; t <= (pen - 1) / 2; t += 0.5) dot(seen([c0[0] + (r + t * PX) * Math.cos(i), c0[1] + (r + t * PX) * Math.sin(i)]), ink(colour), 0.95); };
    /** A door: a leaf as two lines and the light arc of its swing. `dir` is where the leaf points, `turn` to which side it shuts. */
    const door = (c0, r, dir, turn) => { const u = [Math.cos(dir), Math.sin(dir)]; for (const s of [0, 0.05]) line([c0[0] - u[1] * s * turn, c0[1] + u[0] * s * turn], [c0[0] + u[0] * r - u[1] * s * turn, c0[1] + u[1] * r + u[0] * s * turn], ORANGE); const [from, to] = turn > 0 ? [dir, dir + Math.PI / 2] : [dir - Math.PI / 2, dir]; arc(c0, r, from, to, LIGHT); };
    /** A wall between two points with openings along it, as two lines closed at their ends. */
    const wall = (p, q, t, gaps = []) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const at = (x, y) => [p[0] + u[0] * x - u[1] * y, p[1] + u[1] * x + u[0] * y]; let from = 0; for (const [x, y] of [...gaps, [l, l]]) { for (const s of [-t / 2, t / 2]) line(at(from, s), at(x, s), GREY); if (x < l) line(at(x, -t / 2), at(x, t / 2), GREY); if (from > 0) line(at(from, -t / 2), at(from, t / 2), GREY); from = y; } };
    // A corridor between two rows of rooms, 14 × 8 m, 2 m in on the sheet.
    const [X, Y] = [2, 2.4];
    wall([X, Y], [X + 14, Y], 0.3); wall([X + 14, Y], [X + 14, Y + 8], 0.3); wall([X + 14, Y + 8], [X, Y + 8], 0.3, [[2, 3.5], [10.4, 11.9]]); wall([X, Y + 8], [X, Y], 0.3);
    wall([X + 0.15, Y + 3], [X + 13.85, Y + 3], 0.1, [[1, 1.85], [5.5, 6.35], [10, 10.85]]); wall([X + 0.15, Y + 4.6], [X + 13.85, Y + 4.6], 0.1, [[2, 2.85], [6.5, 7.35], [11, 11.85]]);
    for (const x of [4.5, 9.2]) { wall([X + x, Y + 0.15], [X + x, Y + 2.95], 0.1); wall([X + x, Y + 4.65], [X + x, Y + 7.85], 0.1); }
    for (const x of [1, 5.5, 10]) door([X + 0.15 + x, Y + 2.95], 0.85, -Math.PI / 2, 1);
    for (const x of [2, 6.5, 11]) door([X + 0.15 + x, Y + 4.65], 0.85, Math.PI / 2, -1);
    // Two windows in the upper outer wall, whose panes have run together into a band.
    for (const x of [2.1, 10.5]) for (let i = 0; i < 10; i++) line([X + x + 0.02, Y + 7.92 + i * PX], [X + x + 1.48, Y + 7.92 + i * PX], LIGHT, 1.5);
    // A basin and a shower, names, the way out and an exit sign in a doorway.
    for (const x of [3.6, 12.6]) { box(X + x, Y + 0.2, X + x + 0.6, Y + 0.6, BLUE); arc([X + x + 0.3, Y + 0.6], 0.3, 0, Math.PI, BLUE, 2); box(X + x - 0.2, Y + 6.8, X + x + 0.7, Y + 7.7, BLUE); arc([X + x + 0.25, Y + 7.25], 0.4, 0, 2 * Math.PI, BLUE, 2); }
    for (const [x, y] of [[1.4, 1.4], [6, 1.4], [10.6, 1.4], [1.4, 6.2], [6, 6.2], [10.4, 6.2]]) for (let i = 0; i < 5; i++) { line([X + x + i * 0.2, Y + y], [X + x + i * 0.2, Y + y + 0.22], RED); line([X + x + i * 0.2, Y + y + 0.22], [X + x + i * 0.2 + 0.1, Y + y + 0.22], RED); }
    line([X + 1, Y + 3.8], [X + 13, Y + 3.8], PURPLE, 7); arc([X + 5.8, Y + 2.5], 0.09, 0, 2 * Math.PI, PURPLE, 3);
    // A ruler laid under the plan: 20 cm in 1:100, a line a millimetre and a longer one a centimetre.
    if (o.ruler) { box(X - 1, 0.5, X + 14, 1.7, GREY); for (let i = 0; i <= 148; i++) line([X - 0.9 + i * 0.1, 1.7], [X - 0.9 + i * 0.1, i % 10 ? 1.45 : 1.2], GREY, 1); }
    return { rgba, width: w, height: h };
  }
  const kernel = () => D.require('data/scan-lines').kernel(D.require('data/scan-colors').kernel(), D.require('data/scan-swings').kernel());
  const read = (p) => kernel().solve({ rgba: p.rgba, width: p.width, height: p.height, factor: 1, top: p.height, names: NAMES });
  /** What Bygg delar finds in a drawing at so many metres a pixel, with the roles it proposes. */
  function found(drawing, factor) {
    const parts = D.require('data/drawing-parts'); const layers = Object.fromEntries(parts.summarise(drawing, factor).layers.map((x) => [x.name, x.guess]));
    return { layers, finds: parts.recognise(drawing, { place: { origin: [0, 0], factor, angle: 0 }, layers }) };
  }
  const said = (g) => JSON.stringify({ layers: g.layers, walls: g.finds.walls.map((w) => [w.start, w.end, w.t]), openings: g.finds.openings.map((o) => [o.kind, o.width, o.operation, o.at]), left: g.finds.left });
  /** The walls of the plan, on their axes, that have none found along most of them. */
  function missing(finds, off = 0.06) {
    const [X, Y] = [2, 2.4]; const all = [[[0, 0], [14, 0]], [[14, 0], [14, 8]], [[14, 8], [0, 8]], [[0, 8], [0, 0]], [[0, 3], [14, 3]], [[0, 4.6], [14, 4.6]]].concat([4.5, 9.2].flatMap((x) => [[[x, 0], [x, 3]], [[x, 4.6], [x, 8]]]));
    return all.filter(([p, q]) => {
      const a = [p[0] + X, p[1] + Y]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const on = (s) => { const v = [s[0] - a[0], s[1] - a[1]]; return [v[0] * u[0] + v[1] * u[1], u[0] * v[1] - u[1] * v[0]]; };
      const got = finds.walls.reduce((sum, w) => { const [s, e] = [on(w.start), on(w.end)]; return Math.abs(s[1]) < off && Math.abs(e[1]) < off ? sum + Math.max(0, Math.min(l, Math.max(s[0], e[0])) - Math.max(0, Math.min(s[0], e[0]))) : sum; }, 0); return got < 0.9 * l;
    });
  }

  test('photo plan P-2999: the pens of a photo are read apart, and the light doors are found by their leaves', async (assert) => {
    await loaded();
    const got = found(read(photo()), PX); const text = said(got);
    assert.deepEqual([got.layers.Linjer, got.layers['Bågar, orange']], ['wall', 'door'], text);
    assert.ok(Object.entries(got.layers).every(([name, role]) => !role || /^Linjer$|orange$/.test(name)), 'the fittings, names and signs are nothing: ' + text);
    assert.deepEqual(missing(got.finds), [], text);
    assert.equal(got.finds.walls.length, 10, 'and no wall that is none: ' + text);
    const doors = got.finds.openings.filter((x) => x.kind === 'door' && x.operation); assert.equal(doors.length, 6, text); assert.ok(doors.every((x) => Math.abs(x.width - 0.85) <= 0.06), text);
    const windows = got.finds.openings.filter((x) => x.kind === 'window'); assert.deepEqual(windows.map((x) => Math.round(x.at[0] * 10) / 10).sort((a, b) => a - b), [4.9, 13.3], 'the bands in the outer wall are windows: ' + text);
    return 'ok';
  }, 60000);

  test('photo plan P-2999: a ruler laid under the plan is no wall, and gives no scale', async (assert) => {
    await loaded();
    const drawing = read(photo({ ruler: true })); const got = found(drawing, PX); const text = said(got); assert.ok(got.finds.walls.every((w) => Math.min(w.start[1], w.end[1]) > 2.2), text); assert.equal(got.finds.walls.length, 10, text); assert.deepEqual(missing(got.finds), [], text);
    const scale = D.require('data/drawing-scale'); const by = scale.suggest(scale.kernel().facts(scale.handed(drawing))); assert.ok(by.by === 'doors' && Math.abs(by.factor / PX - 1) < 0.04, JSON.stringify(by));
    return 'ok';
  }, 60000);

  test('photo plan P-2999: a drawing in one colour is read as before, whatever the colour', async (assert) => {
    await loaded();
    const colors = D.require('data/scan-colors').kernel(); const lines = D.require('data/scan-lines').kernel();
    for (const c of [[60, 60, 70], [40, 60, 170]]) { const p = photo({ w: 700, h: 520, ink: () => c }); const { ink } = lines.inkOf(p.rgba, p.width, p.height); assert.equal(colors.planes(p.rgba, p.width, p.height, ink), null, String(c)); }
    return 'ok';
  }, 60000);

  test('photo plan P-2999: the scale is suggested by the doors, else by the walls, and a scale no house has is told of', async (assert) => {
    await loaded();
    const scale = D.require('data/drawing-scale'); const drawing = read(photo()); const facts = await scale.factsOf(drawing); const told = JSON.stringify(facts);
    assert.equal(facts.doors, 6, told); const got = scale.suggest(facts); assert.ok(got.by === 'doors' && Math.abs(got.factor / PX - 1) < 0.03, told + JSON.stringify(got));
    assert.equal(scale.seen(facts, PX).odd, null); assert.equal(scale.seen(facts, 5 * PX).odd, 'large'); assert.equal(scale.seen(facts, PX / 5).odd, 'small');
    // Without its doors the thickness most of the double lines have says it, more roughly: here a wall is 0.1 m.
    const bare = scale.kernel().facts(scale.handed({ items: drawing.items.filter((x) => x.kind !== 'arc') })); const by = scale.suggest(bare); assert.ok(by && by.by === 'walls' && by.factor / PX > 0.6 && by.factor / PX < 1.6, JSON.stringify([bare, by]));
    assert.equal(scale.suggest(scale.kernel().facts({ arcs: [], lines: [[0, 0, 10, 0], [0, 0, 0, 10]] })), null, 'two lines say nothing');
    return told;
  }, 60000);

  /** Underlag open on a storey with the photo under it, as a person has it. @param {any} p photo()'s @param {(o: any) => Promise<void>} act */
  async function onPlan(p, act) {
    await loaded(); await D.require('viz/ol').ensure();
    const datasets = D.require('data/datasets'); const made = []; let view = null; let ctl = null;
    const el = document.createElement('div'); el.style.cssText = 'width:600px;height:400px'; const hold = document.createElement('div'); document.body.append(el, hold);
    const waitFor = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 40000) throw new Error(`timeout waiting for ${label}; on the screen: ${(hold.textContent + ' | ' + Array.from(document.querySelectorAll('dialog[open]')).map((x) => x.textContent).join(' | ')).replace(/\s+/g, ' ').slice(0, 700)}`); await new Promise((r) => setTimeout(r, 40)); } };
    const press = (x) => (x.querySelector('button') || x).click(); const toasts = [];
    try {
      const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; /** @type {any} */ (c.getContext('2d')).putImageData(new ImageData(p.rgba, p.width, p.height), 0, 0);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
      made.push(await D.require('io/import').runFiles([new File([blob], 'foto.png', { type: 'image/png' })], { format: 'images' }, 'Fotad plan'));
      made.push(await datasets.create({ name: 'Modellen', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }));
      const PLAN = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] };
      const host = { storeys: () => ['Plan 1'], planOf: () => PLAN, load: async () => {}, types: () => [], ops: () => [], add: () => ({ added: 0, refused: null }) };
      view = await D.require('viz/ol-storey').create(el, PLAN); D.require('ui/bearbeta/drawing-parts').forget(); const all = await datasets.list();
      ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: (x) => toasts.push(x) } } }, { view, datasetId: made[1].id, storey: 'Plan 1', el: hold, datasets: () => all, parts: host }); await ctl.ready;
      const item = await ctl.add({ id: made[0].id, kind: 'image' }); if (!ctl.state.open) press(hold.querySelector('[data-plan-underlays-toggle]'));
      await act({ item, ctl, view, hold, waitFor, press, toasts, dialog: () => /** @type {any} */ (document.querySelector('[data-plan-parts-dialog]')) });
    } finally {
      document.querySelectorAll('dialog[open]').forEach((x) => x.remove());
      if (ctl) ctl.destroy(); if (view) view.destroy(); el.remove(); hold.remove(); D.require('data/underlays').forget(); D.require('data/underlay-drawing').forget();
      for (const x of made) await datasets.remove(x.id).catch(() => {});
    }
  }

  test('photo plan P-2999: Bygg delar says in plain words that the size is unreasonable, and takes the suggested scale only when asked', async (assert) => {
    await onPlan(photo(), async ({ item, ctl, waitFor, press, dialog }) => {
      ctl.openParts(item); const box = await waitFor(dialog, 'the dialog'); const note = () => box.querySelector('[data-plan-scale-note]'); const list = box.querySelector('[data-plan-parts-scale]');
      assert.equal(note().getAttribute('data-plan-scale-note'), 'doors.large', note().textContent); assert.ok(note().textContent.includes(D.t('model.plan.scale.doors.large')) && /1[,.](7[6-9]|8\d?) m/.test(note().textContent), note().textContent);
      assert.deepEqual([Number(list.value), item.scale], [100, 100], 'nothing is changed unasked'); assert.ok(note().querySelector('[data-plan-scale-calibrate]'), 'Kalibrera beside');
      const real = PX / D.require('data/underlays').UNITS.px; assert.ok(list.options.some((x) => Math.abs(Number(x.value) / real - 1) < 0.03 && x.label.includes(D.t('model.plan.scale.by.doors'))), JSON.stringify(list.options));
      press(note().querySelector('[data-plan-scale-use]')); assert.equal(note().getAttribute('data-plan-scale-note'), 'ok'); assert.ok(Math.abs(Number(list.value) / real - 1) < 0.03);
      await waitFor(() => { const x = box.querySelector('[data-plan-parts-role="' + D.t('model.plan.parts.layer.lines') + '"]'); return x && x.value === 'wall'; }, 'the lines proposed as walls in the new scale'); assert.equal(item.scale, 100, 'the underlay waits for the choice');
      const go = Array.from(document.querySelectorAll('dialog[open] dm-button')).find((b) => /** @type {any} */ (b).label === D.t('model.plan.parts.go') || b.textContent.trim() === D.t('model.plan.parts.go')); press(go);
      const panel = ctl.state.parts.panel; await waitFor(() => panel.state.step === 'finds', 'the parts'); assert.ok(Math.abs(item.scale / real - 1) < 0.03, String(item.scale));
      assert.ok(panel.state.finds.walls.length >= 9 && panel.state.finds.openings.filter((x) => x.kind === 'door').length === 6, JSON.stringify(panel.state.finds.left));
    });
    return 'ok';
  }, 120000);

  /** Where a point of the sheet (metres from its lower left corner) is in the picture's own coordinates, on a picture that is not askew. */
  const own = (x, y) => [x / PX, y / PX];

  test('photo plan P-2999, P-3002: one known length gives the scale, in the building or on the paper by a ruler, and the doors tell whether it is right', async (assert) => {
    await onPlan(photo({ ruler: true }), async ({ item, ctl, view, hold, waitFor, press, toasts }) => {
      const at = (q) => hold.querySelector('[data-plan-underlay-cal-' + q + ']'); const real = PX / D.require('data/underlays').UNITS.px; const near = (v, w) => Math.abs(v / w - 1) < 0.01;
      const pick = (p) => view.tool().click(...view.pixelOf(D.require('data/underlays').transformOf(item).to(p))); const type = (q, v) => { const x = at(q); x.value = v; x.dispatchEvent(new Event('input')); };
      const start = () => { press(hold.querySelector('[data-plan-underlay-calibrate]')); assert.ok(at('measure') && !hold.querySelector('[data-plan-underlay-cal-model]'), 'a picture begins with a length'); };
      const apply = () => press(at('apply')); const note = () => waitFor(() => hold.querySelector('[data-plan-scale-note]'), 'what the doors say');
      start(); apply(); assert.equal(toasts.pop(), D.t('model.plan.underlays.cal.missing.points'));
      const first = D.require('data/underlays').transformOf(item).to(own(2, 2.4)); pick(own(2, 2.4)); pick(own(16, 2.4)); assert.equal(view.tool(), null, 'two points are all'); apply(); assert.equal(toasts.pop(), D.t('model.plan.underlays.cal.missing.length'));
      type('length', '14'); apply(); assert.ok(near(item.scale, real), item.scale + ' ' + real); const now = D.require('data/underlays').transformOf(item).to(own(2, 2.4)); assert.ok(Math.hypot(now[0] - first[0], now[1] - first[1]) < 0.05, 'the first point stays');
      assert.equal((await note()).getAttribute('data-plan-scale-note'), 'ok'); assert.ok(/0[,.]8\d? m/.test((await note()).textContent), (await note()).textContent);
      // On the paper: ten centimetres of the ruler in 1:100 are ten metres; in 1:200 the doors tell that it is wrong.
      for (const [scale, factor, odd] of [['100', 1, 'ok'], ['200', 2, 'doors.large']]) {
        start(); const list = at('of'); list.value = 'paper'; list.dispatchEvent(new Event('change')); type('length', '10'); type('paper', String(scale)); assert.ok(at('sum').textContent.includes(String(Number(scale) / 10)), at('sum').textContent);
        pick(own(3, 1.7)); pick(own(13, 1.7)); type('length', '10'); type('paper', String(scale)); apply(); assert.ok(near(item.scale, real * Number(factor)), scale + ': ' + item.scale);
        const told = await note(); assert.equal(told.getAttribute('data-plan-scale-note'), odd, told.textContent); assert.equal(told.textContent.includes(D.t('model.plan.scale.after')), odd !== 'ok');
      }
      assert.ok(ctl.state.checks.size === 1);
    });
    return 'ok';
  }, 120000);

  /** Where the sheet's corners are in a photo taken with the camera tilted so many radians each way, as shares of the picture. */
  function askew(rx, ry, rz) {
    const [A, B] = [1500 * PX, 1100 * PX]; return [[-A / 2, -B / 2], [A / 2, -B / 2], [A / 2, B / 2], [-A / 2, B / 2]].map((p) => {
      let [x, y] = [p[0] * Math.cos(rz) - p[1] * Math.sin(rz), p[0] * Math.sin(rz) + p[1] * Math.cos(rz)]; let z = y * Math.sin(rx); y *= Math.cos(rx); [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), z * Math.cos(ry) - x * Math.sin(ry)]; const d = 19 + z; return [x * 1300 / d / 1500 + 0.5, y * 1300 / d / 1100 + 0.5]; });
  }
  test('photo plan P-2999: four corners make an askew photo straight, with the sides in their own proportion, and its parts are found', async (assert) => {
    await loaded();
    const straight = D.require('data/picture-straight'); const kernel2 = straight.kernel(); const corners = askew(0.28, 0.2, 0.06); const p = photo({ corners }); const q = straight.cornersOf([corners[2], corners[0], corners[3], corners[1]]);
    assert.deepEqual(q.map((x) => x.map((v) => v.toFixed(3))), corners.map((x) => x.map((v) => v.toFixed(3))), 'in whatever order they are pointed at'); const at = kernel2.plan(q, p.width, p.height).rectangle; const [w, h] = [at[2] - at[0], at[3] - at[1]]; assert.ok(Math.abs(w / h / (1500 / 1100) - 1) < 0.01, w / h);
    assert.equal(straight.cornersOf([[0, 0], [1, 0], [0.5, 0.01], [0, 1]]), null, 'three on a line are no corners'); assert.equal(straight.cornersOf([[0, 0], [1, 1]]), null);
    const factor = 1500 * PX / w; const got = found(read(kernel2.straightened({ rgba: p.rgba, width: p.width, height: p.height, corners: q })), factor); const text = said(got); const was = found(read(p), factor);
    const doors = (x) => x.finds.openings.filter((y) => y.kind === 'door' && y.operation).length; const level = (x) => x.finds.walls.filter((y) => y.length > 2 && Math.min(Math.abs(y.start[0] - y.end[0]), Math.abs(y.start[1] - y.end[1])) > 0.01 * y.length).length;
    assert.equal(level(got), 0, 'every long wall is level or upright: ' + text); assert.ok(level(was) > 3, 'which they were not'); assert.ok(doors(got) >= 5, text); const long = (x) => x.finds.walls.reduce((n, y) => n + y.length, 0); assert.ok(long(got) > 70, long(got) + text);
    return text.slice(0, 300);
  }, 60000);

  test('photo plan P-2999: Räta upp points at four corners in the plan, keeps the photo where it was, and gives it back as it came', async (assert) => {
    const corners = askew(0.28, 0.2, 0.06);
    await onPlan(photo({ corners }), async ({ item, view, hold, waitFor, press, toasts, ctl }) => {
      const underlays = D.require('data/underlays'); const before = JSON.parse(JSON.stringify(item)); const shown = await underlays.sourceOf(item); const mid = (it, src) => underlays.transformOf(it).to(src.size.map((v) => v / 2));
      press(hold.querySelector('[data-plan-underlay-straight]')); const count = () => hold.querySelector('[data-plan-underlay-straight-n]').getAttribute('data-plan-underlay-straight-n');
      const pick = (list) => { for (const p of list) view.tool().click(...view.pixelOf(underlays.transformOf(item).to([p[0] * shown.size[0], (1 - p[1]) * shown.size[1]]))); };
      pick([[0.1, 0.1], [0.5, 0.5], [0.9, 0.9], [0.95, 0.95]]); press(hold.querySelector('[data-plan-underlay-straight-apply]')); await waitFor(() => toasts.includes(D.t('model.plan.underlays.straight.bad')), 'that it is no four-sided figure'); assert.equal(count(), '0', 'and they are pointed at anew');
      pick(corners); assert.deepEqual([count(), view.tool()], ['4', null]); press(hold.querySelector('[data-plan-underlay-straight-apply]')); await waitFor(() => item.corners && !ctl.state.loading.size, 'the photo made straight');
      const now = await underlays.sourceOf(item); assert.deepEqual(now.came, shown.size); assert.ok(item.corners.every((p, i) => Math.hypot(p[0] - corners[i][0], p[1] - corners[i][1]) < 0.01), JSON.stringify(item.corners)); assert.deepEqual([item.scale, item.rotation], [before.scale, before.rotation]);
      const [a, b] = [mid(before, shown), mid(item, now)]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 5, 'about where it was: ' + a + ' ' + b);
      // It is kept with the model, and read straight.
      await ctl.flush(); assert.deepEqual((await underlays.read((await D.require('data/datasets').list()).find((x) => x.name === 'Modellen').id))[0].corners, item.corners);
      const lines = await D.require('data/underlay-drawing').read(item); assert.ok(lines.source.items.filter((x) => x.kind === 'path' && x.pts.length === 2 && Math.hypot(x.pts[0][0] - x.pts[1][0], x.pts[0][1] - x.pts[1][1]) > 300).every((x) => Math.min(Math.abs(x.pts[0][0] - x.pts[1][0]), Math.abs(x.pts[0][1] - x.pts[1][1])) < 6), 'the long lines level and upright');
      press(hold.querySelector('[data-plan-underlay-straight]')); press(hold.querySelector('[data-plan-underlay-straight-back]')); await waitFor(() => !item.corners && !ctl.state.loading.size, 'the photo as it came'); assert.ok(Math.hypot(item.origin[0] - before.origin[0], item.origin[1] - before.origin[1]) < 0.02, item.origin + ' ' + before.origin);
    });
    return 'ok';
  }, 120000);

  test('photo plan P-2999: the commands take a photo\'s corners and a length, and tell what its doors say of the scale', async (assert) => {
    const corners = askew(0.28, 0.2, 0.06); const p = photo({ corners });
    await onPlan(p, async () => {
      const { run } = D.require('data/commands'); const commands = { run: async (name, args) => { const got = await run(name, args, { approve: async () => true }); return got.ok ? { ok: true, data: got.result } : got; } }; const list = await D.require('data/datasets').list(); const photoId = list.find((x) => x.name === 'Fotad plan').id; const made = await commands.run('create_dataset', { kind: 'model', name: 'Fotohuset', values: { storey: 'Plan 1', elevation: 0 } }); assert.ok(made.ok, JSON.stringify(made)); const id = made.data.id;
      try {
        const px = (x) => [x[0] * p.width, (1 - x[1]) * p.height]; const lay = (args) => commands.run('add_underlay', Object.assign({ dataset: id, drawing: photoId }, args));
        const bare = await lay({}); assert.ok(bare.ok && !bare.data.scale_sure, JSON.stringify(bare)); const odd = await commands.run('read_drawing_parts', { dataset: id }); assert.ok(odd.ok && odd.data.door_width > 1.35 && odd.data.scale_suggested < 70 && odd.data.notes[0].includes(D.t('model.plan.scale.doors.large')), JSON.stringify(odd.data ? [odd.data.door_width, odd.data.scale_suggested, odd.data.notes] : odd));
        const got = await lay({ corners: corners.map(px), drawing_points: [corners[0], corners[1]].map(px), length: 1500 * PX }); assert.ok(got.ok && got.data.scale_from === 'length', JSON.stringify(got));
        const parts = await commands.run('read_drawing_parts', { dataset: id }); assert.ok(parts.ok && Math.abs(parts.data.door_width - 0.85) < 0.05, JSON.stringify(parts.data ? [parts.data.door_width, parts.data.notes] : parts)); assert.ok(parts.data.counts.find((x) => x.kind === 'door').found >= 5 && parts.data.counts.find((x) => x.kind === 'wall').found >= 8, JSON.stringify(parts.data.counts));
        assert.ok(!(await lay({ corners: [[0, 0], [10, 10], [20, 20], [30, 30]] })).ok);
      } finally { await D.require('data/datasets').remove(id).catch(() => {}); }
    });
    return 'ok';
  }, 120000);
})();
