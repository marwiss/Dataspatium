// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Levels in feet and inches, and sheets told apart into their drawings (P-3062): a framed sheet in a DXF file, on its paper or in natural
 * size, and a scanned one, straight, askew, noisy and crowded, whose split is only proposed: nothing is taken before a person has. The
 * sheets are made up and drawn here pixel by pixel. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; commands.setStrict(true);
  const loaded = () => D.ensure(['bearbeta', 'ai']);

  // ---- a sheet in a drawing file: an A1 frame with two plans, a section and a title block; `n` drawing units per millimetre of paper
  const line = (x1, y1, x2, y2) => [0, 'LINE', 8, 'FRAME', 10, x1, 20, y1, 11, x2, 21, y2];
  const rect = (layer, x, y, w, h) => [0, 'LWPOLYLINE', 8, layer, 90, 4, 70, 1, 10, x, 20, y, 10, x + w, 20, y, 10, x + w, 20, y + h, 10, x, 20, y + h];
  const text = (x, y, h, s) => [0, 'TEXT', 8, 'TEXT', 10, x, 20, y, 40, h, 1, s];
  const dxf = (ents) => [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(4), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
  function framed(n, scale, one = false) {
    const R = (l, x, y, w, h) => rect(l, x * n, y * n, w * n, h * n); const T = (x, y, h, s) => text(x * n, y * n, h * n, s);
    const house = (x, y, w, h, title) => [R('WALL', x, y, w, h), R('WALL', x + 4, y + 4, w - 8, h - 8), T(x, y - 15, 5, title), scale ? T(x, y - 24, 3, scale) : []];
    return [R('FRAME', 20, 10, 811, 574), line(651 * n, 10 * n, 651 * n, 584 * n), ['Projekt', 'Ritad av', 'Datum', 'Skala'].map((s, i) => T(660, 200 - i * 30, 3, s)),
      house(60, 340, 240, 180, 'Plan 1'), T(120, 430, 2.5, 'Kök'), one ? [] : [house(340, 340, 240, 180, 'Plan 2'), house(60, 80, 240, 140, 'Sektion A-A')]];
  }
  const viewsOf = async (ents) => { const s = await D.require('data/drawing-parts').open(dxf(ents), 0.001); try { return s.summary.drawings; } finally { s.close(); } };

  // ---- the same sheet as a scanner sees it, `K` pixels per millimetre of paper
  const K = 2;
  function scanned(degrees, noise, gap = 40, one = false) {
    const [w, h] = [841 * K, 594 * K]; const rgba = new Uint8ClampedArray(w * h * 4); let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < w * h; i++) { const g = noise ? 205 + rnd() * 40 : 236 + rnd() * 8; rgba.set([g, g, g - 6, 255], i * 4); }
    const [c, s] = [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)]; const at = (x, y) => { const [a, b] = [(x - 420) * K, (y - 297) * K]; return [w / 2 + a * c - b * s, h / 2 - (a * s + b * c)]; };
    const dot = (x, y) => { const [i, j] = [Math.round(x), Math.round(y)]; if (i >= 0 && j >= 0 && i < w && j < h && !(noise && rnd() < 0.12)) rgba.set([50, 50, 60, 255], (j * w + i) * 4); };
    const pen = (x1, y1, x2, y2, wide = 3) => { const [a, b] = [at(x1, y1), at(x2, y2)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; for (let i = 0; i <= l * 2; i++) for (let k = -(wide - 1) / 2; k <= (wide - 1) / 2; k += 0.5) dot(a[0] + (b[0] - a[0]) * i / l / 2 + n[0] * k, a[1] + (b[1] - a[1]) * i / l / 2 + n[1] * k); };
    const box = (x, y, a, b) => { pen(x, y, x + a, y); pen(x + a, y, x + a, y + b); pen(x + a, y + b, x, y + b); pen(x, y + b, x, y); };
    const letters = (x, y, n, high) => { for (let i = 0; i < n; i++) { pen(x + i * high * 0.9, y, x + i * high * 0.9, y + high, 2); pen(x + i * high * 0.9, y + high, x + i * high * 0.9 + high * 0.6, y + high, 2); } };
    const house = (x, y, a, b) => { box(x, y, a, b); box(x + 3, y + 3, a - 6, b - 6); pen(x + a * 0.4, y + 3, x + a * 0.4, y + b - 3); pen(x + a * 0.4 + 2, y + 3, x + a * 0.4 + 2, y + b - 3); letters(x, y - 12, 10, 5); };
    box(20, 10, 811, 574); box(651, 10, 180, 60); pen(651, 30, 831, 30); pen(651, 50, 831, 50); pen(740, 10, 740, 50); for (const y of [15, 35, 55]) letters(656, y, 8, 4);
    house(60, 320, 300, 200); if (!one) { house(360 + gap, 320, 300, 200); house(60, 180 - gap, 300, 140); }
    if (noise) for (let i = 0; i < 4000; i++) { const [x, y] = [rnd() * w, rnd() * h]; for (let k = 0; k < 4; k++) dot(x + rnd() * 2, y + rnd() * 2); }
    const word = (s, x, y, high) => { const p = at(x, y); return { id: 9e5, ins: -1, layer: 'Texter', kind: 'text', text: s, h: high * K, c: [p[0], h - p[1]] }; };
    const words = [word('PLAN 1 1:100', 90, 310, 5), word('PLAN 2 1:100', 390 + gap, 310, 5), word('SEKTION A-A 1:100', 95, 170 - gap, 5), word('Projekt', 670, 60, 3), word('Ritad av', 670, 40, 3), word('Datum', 670, 20, 3), word('Skala', 750, 20, 3)];
    /** Where each drawing is on the picture, as the reading should have it, a y that goes up. */
    const truth = [[60, 180 - gap, 300, 140], [60, 320, 300, 200], [360 + gap, 320, 300, 200]].map(([x, y, a, b]) => { const p = [[x, y], [x + a, y], [x + a, y + b], [x, y + b]].map(([u, v]) => { const q = at(u, v); return [q[0], h - q[1]]; }); return [0, 1].flatMap((f) => [0, 1].map((i) => Math[f ? 'max' : 'min'](...p.map((q) => q[i])))); });
    return { rgba, width: w, height: h, words, truth };
  }
  const read = (p, words) => { const d = D.require('data/scan-lines').whole().solve({ rgba: p.rgba, width: p.width, height: p.height, factor: 1, top: p.height, names: { lines: 'Linjer', arcs: 'Bågar', fills: 'Ytor' } }); return Object.assign(d, { scanned: true, per: K, items: d.items.concat(words) }); };
  const short = (list) => JSON.stringify(list.map((v) => [v.name, v.scale, v.box.map((b) => Math.round(b / K)), v.guess]));
  /** Whether the drawings found are those there are, within a share of a millimetre on every side; with the titles' strokes among the lines a view reaches over its title. */
  const fits = (list, truth, below = 1.5) => list.length === truth.length && truth.every((b) => list.some((v) => v.box.every((x, i) => (i === 1 ? x - b[1] < 1.5 * K && b[1] - x < below * K : Math.abs(x - b[i]) < 1.5 * K))));
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };

  test('sheet split: heights, lengths and scales in feet and inches are read, and what is no height is not', async (assert) => {
    await loaded(); const feet = D.require('data/feet-inches');
    for (const [s, z, signed] of /** @type {any[]} */ ([["10'-0\"", 3.048, false], ["+9'-6 1/2\"", 2.9083, true], ['LEVEL 2 10’-0”', 3.048, false], ["±0'-0\"", 0, true], ["-1'-6\"", -0.4572, true], ['9′-6½″', 2.9083, false], ["3'-1/2\"", 0.9271, false], ['−6"', -0.1524, true], ["+12'", 3.6576, true], ["5'-0", 1.524, false]])) { const got = feet.mark(s); assert.ok(got && Math.abs(got.z - z) < 1e-4 && got.signed === signed, s + ': ' + JSON.stringify(got)); }
    for (const s of ["12'", '6"', "10'-13\"", "N 59 12' 30\"", '+2,800', "1/4\" = 1'-0\"", 'Plan 1']) assert.equal(feet.mark(s), null, s);
    assert.deepEqual(["1/4\" = 1'-0\"", 'SCALE: 1/8" = 1\'-0"', "1 1/2\" = 1'-0\"", '1″ = 20′', "3/16\"=1'-0\""].map((s) => feet.scales(s).map((x) => x.n)), [[48], [96], [8], [240], [64]]);
    const { scaleOf } = D.require('data/pdf-lines'); assert.deepEqual([scaleOf(["1/4\" = 1'-0\""], [1224, 792]).own, scaleOf(["1/4\" = 1'-0\"", "1/8\" = 1'-0\""], [1224, 792]).own], [48, null], 'the page\'s scale, none when it has two');
  }, 30000);

  test('sheet split: a section\'s levels in feet and inches are its levels, and a length without a level\'s name is none', async (assert) => {
    await loaded(); const heights = D.require('data/drawing-heights'); const items = []; const add = (x) => items.push(Object.assign({ id: items.length + 1, ins: -1, layer: 'x' }, x)); const FT = 304.8;
    for (const [name, s, z] of /** @type {any[]} */ ([['Level 1', "0'-0\"", 0], ['Level 2', "9'-6 1/2\"", 9 + 6.5 / 12], ['Roof', "19'-1\"", 19 + 1 / 12]])) { const y = z * FT + 5000; add({ kind: 'path', pts: [[-2000, y], [12000, y]], closed: false }); add({ kind: 'text', text: name, h: 200, c: [-2500, y + 350] }); add({ kind: 'text', text: s, h: 200, c: [-2500, y + 50] }); }
    add({ kind: 'text', text: "8'-0\"", h: 200, c: [5000, 6200] }); add({ kind: 'path', pts: [[4000, 6100], [6000, 6100]], closed: false });
    const of = (list, known) => { const r = heights.read({ items: list }, { factor: 0.001, kind: 'section', known }); return [r.sure, r.levels.map((x) => [x.name, x.z, x.role, x.agrees])]; }; const want = [true, [['Level 1', 0, 'storey', true], ['Level 2', 2.908, 'storey', true], ['Roof', 5.817, 'roof', true]]];
    const round = ([sure, list]) => [sure, list.map((x) => [x[0], Math.round(x[1] * 1000) / 1000, x[2], x[3]])];
    assert.deepEqual(round(of(items, ['Level 1', 'Level 2'])), want); assert.deepEqual(round(of(items.map((x) => (x.kind === 'text' && /'/.test(x.text) && x.c[0] < 0 ? Object.assign({}, x, { text: '+' + x.text }) : x)), [])), want, 'and with a sign');
    assert.deepEqual(of(items.filter((x) => !/Level|Roof/.test(x.text || '')), []), [false, []], 'lengths alone are no levels');
    // One drawn a foot too low is told of, not mended.
    const wrong = of(items.map((x) => (x.text === "19'-1\"" ? Object.assign({}, x, { text: "+20'-1\"" }) : x)), []); assert.deepEqual(wrong[1].map((x) => x[3]), [true, true, false], JSON.stringify(wrong));
  }, 30000);

  test('sheet split: a framed sheet in a DXF file is read as its drawings, on its paper or in natural size, and one drawing with its title block as one', async (assert) => {
    await loaded(); const names = (list) => list.map((x) => [x.name, x.kind, x.scale]);
    const natural = await viewsOf(framed(50, 'Skala 1:50')); assert.deepEqual(names(natural), [['Sektion A-A', 'other', 1], ['Plan 1', 'plan', 1], ['Plan 2', 'plan', 1]], JSON.stringify(natural)); assert.deepEqual(natural[1].box.map(Math.round), [3000, 17000, 15000, 26000], 'without its frame and its title block');
    assert.deepEqual(names(await viewsOf(framed(1, 'Skala 1:50'))).map((x) => x[2]), [50, 50, 50], 'on its paper: the building is fifty times larger'); assert.deepEqual(names(await viewsOf(framed(1, "1/4\" = 1'-0\""))).map((x) => x[2]), [48, 48, 48]);
    assert.deepEqual(names(await viewsOf(framed(50, ''))).map((x) => x[0]), ['Sektion A-A', 'Plan 1', 'Plan 2'], 'no scale said'); assert.deepEqual(names(await viewsOf(framed(50, 'Skala 1:50', true))), [['Plan 1', 'plan', 1]]);
    const apart = D.require('data/drawings-apart'); assert.deepEqual([apart.isGuess(natural), apart.forStorey(natural, 'Plan 2')], [false, 2]);
  }, 60000);

  test('sheet split: the framed file\'s section gives its heights in its own scale', async (assert) => {
    await loaded(); const n = 1; const mark = (z, name) => [line(50, 80 + z * 20, 320, 80 + z * 20), text(305, 80 + z * 20 + 1, 3, name + ' +' + z.toFixed(2).replace('.', ','))];
    const d = await D.require('io/import').run(new File([dxf([framed(n, 'Skala 1:50'), mark(0, 'Plan 1'), mark(2.8, 'Plan 2')])], 'blad.dxf'), { format: 'model' }, null, 'Inramat blad');
    try { const got = await D.require('data/drawing-set').gather(await datasets.get(d.id), { known: ['Plan 1', 'Plan 2'] }); assert.deepEqual(got.seen.map((x) => [x.from.title, x.scale, x.read.levels.map((y) => [y.storey, y.z, y.agrees])]), [['Sektion A-A', 50, [['Plan 1', 0, true], ['Plan 2', 2.8, true]]]]); } finally { await datasets.remove(d.id); }
  }, 60000);

  test('sheet split: a scanned sheet is told apart, straight, askew and noisy, with how sure it is, and none of its drawings is taken before a person has', async (assert) => {
    await loaded(); const apart = D.require('data/drawings-apart'); const seen = /** @type {string[]} */ ([]);
    for (const [name, degrees, noise, gap, sure] of /** @type {any[]} */ ([['straight', 0, false, 40, 'high'], ['askew 1.2', 1.2, false, 40, 'high'], ['askew -2.5', -2.5, false, 40, 'high'], ['noisy', 0, true, 40, 'high'], ['askew and noisy', 1.2, true, 40, 'high'], ['crowded', 0, false, 14, 'medium']])) {
      const p = scanned(degrees, noise, gap); const list = apart.find(read(p, p.words), 0.0001); seen.push(name + ' ' + (list[0] ? list[0].guess.sure : '-')); const told = name + ': ' + short(list);
      assert.ok(fits(list, p.truth), told); assert.deepEqual(list.map((v) => v.name + ' ' + v.scale).sort(), ['PLAN 1 100', 'PLAN 2 100', 'SEKTION A-A 100'], told); assert.ok(list.every((v) => v.guess.sure === sure && Math.abs(v.guess.turn - degrees) < 0.15), told);
      assert.deepEqual([apart.isGuess(list), apart.forStorey(list, 'Plan 1'), apart.which(list, { kind: 'image' }, 'Plan 1'), list[apart.likely(list, 'Plan 1')].name, apart.which(list, { kind: 'image', drawing: 2 }, 'Plan 1')], [true, -1, -1, 'PLAN 1', 2], 'proposed, then the one a person took');
      // A title that could not be read: the drawing is there without a name, less sure.
      const lost = apart.find(read(p, p.words.slice(0, 1).concat(p.words.slice(2))), 0.0001); assert.ok(fits(lost, p.truth, 16) && lost.filter((v) => !v.name).length === 1 && lost.every((v) => v.guess.sure !== 'high' && v.guess.why.includes('untitled')), name + ', a title lost: ' + short(lost));
      // No words at all: the lines alone, with the strokes of the titles among them.
      const bare = apart.find(read(p, []), 0.0001); assert.ok(bare.every((v) => v.guess.sure === 'low' && !v.name), name + ', no words: ' + short(bare)); if (gap === 40) assert.ok(fits(bare, p.truth, 16), name + ', no words: ' + short(bare));
    }
    const alone = scanned(1.2, true, 40, true); assert.deepEqual([[], alone.words.slice(0, 1).concat(alone.words.slice(3))].map((w) => apart.find(read(alone, w), 0.0001).length), [0, 0], 'one drawing with its title block is not told apart');
    return seen.join('; ');
  }, 240000);

  test('sheet split: the commands propose a scanned sheet\'s drawings and read the one given, and Bygg delar asks for it', async (assert) => {
    await loaded(); const p = scanned(1.2, false); const canvas = document.createElement('canvas'); canvas.width = p.width; canvas.height = p.height; /** @type {any} */ (canvas.getContext('2d')).putImageData(new ImageData(p.rgba, p.width, p.height), 0, 0);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png')); const pics = await D.require('io/import').runFiles([new File([/** @type {any} */ (blob)], 'blad.png', { type: 'image/png' })], { format: 'images' }, 'Skannat blad'); const m = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Skannhuset');
    const run = async (name, args) => { const got = await commands.run(name, args, { approve: async () => true }); assert.ok(got.ok, name + ': ' + got.error); return got.result; }; const el = document.createElement('div'); const hold = document.createElement('div'); let view = /** @type {any} */ (null); let ctl = /** @type {any} */ (null); const SCALE = 100 * 96 / 25.4 / K;
    try {
      await run('add_underlay', { dataset: m.id, drawing: pics.id, scale: SCALE, origin: [0, 0] }); const all = await run('read_drawing_parts', { dataset: m.id });
      assert.deepEqual(all.parts.map((x) => [x.part, x.read, x.proposed]), [[1, false, 'low'], [2, false, 'low'], [3, false, 'low']], JSON.stringify(all.parts)); assert.ok(all.notes[0].endsWith(t('commands.underlay.sheet.guess')) && all.notes[0].includes(t('drawing.sheet.sure.low')), all.notes[0]);
      const one = await run('read_drawing_parts', { dataset: m.id, part: 1 }); assert.deepEqual(one.parts.map((x) => x.read), [true, false, false]); const walls = (r) => r.counts.filter((x) => x.kind === 'wall').reduce((n, x) => n + x.found, 0); assert.ok(walls(one) > 0 && walls(one) < walls(all), walls(one) + ' of ' + walls(all)); assert.ok(!one.notes.some((x) => x.includes(t('commands.underlay.sheet.guess'))));
      await run('delete_underlay', { dataset: m.id, underlay: 1 });
      // The dialog: the whole sheet stands chosen, the proposal is told, and the drawing taken is kept with the underlay.
      el.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px'; document.body.append(el, hold); const PLAN = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] }; view = await D.require('viz/ol-storey').create(el, PLAN); const ui = D.require('ui/bearbeta/drawing-parts'); ui.forget(); const list = await datasets.list();
      ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} } } }, { view, datasetId: m.id, storey: 'Plan 1', el: hold, datasets: () => list, parts: { storeys: () => ['Plan 1'], planOf: () => PLAN, load: async () => {}, types: () => [], ops: () => [], add: () => ({ added: 0, refused: null }) } }); await ctl.ready;
      const item = await ctl.add({ id: pics.id, kind: 'image' }); item.scale = SCALE; item.origin = [0, 0]; const press = (x) => (x.querySelector('button') || x).click(); if (!ctl.state.open) press(hold.querySelector('[data-plan-underlays-toggle]')); press(await waitFor(() => Array.from(hold.querySelectorAll('[data-plan-underlay-parts]')).pop(), 15000, 'Bygg delar'));
      const dialog = await waitFor(() => /** @type {any} */ (document.querySelector('[data-plan-parts-dialog]')), 30000, 'the dialog'); const which = dialog.querySelector('[data-plan-parts-drawing]'); const said = () => dialog.querySelector('[data-plan-parts-drawing-text]').textContent;
      assert.deepEqual([which.value, which.querySelectorAll('option').length], ['', 4], 'none is chosen'); assert.ok(said().endsWith(t('model.plan.parts.drawing.guess')) && said().includes(t('drawing.sheet.sure.low')), said());
      // None of them has a title read: the sheet in small shows where each one lies, and a press takes it.
      const marks = Array.from(dialog.querySelectorAll('[data-plan-parts-map-drawing]')); assert.deepEqual([marks.length, marks.map((x) => x.textContent), dialog.querySelectorAll('.is-chosen').length], [3, ['1', '2', '3'], 0], 'numbered'); marks[2].dispatchEvent(new MouseEvent('click', { bubbles: true })); assert.deepEqual([which.value, marks.map((x) => x.classList.contains('is-chosen'))], ['2', [false, false, true]], 'the one pressed is chosen');
      which.value = '1'; which.dispatchEvent(new Event('change')); assert.ok(!said().includes(t('model.plan.parts.drawing.guess')), said()); press(Array.from(dialog.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
      await waitFor(() => ctl.state.parts && ctl.state.parts.panel.state.step === 'finds' && ctl.state.parts.panel.state.finds, 30000, 'the finds'); assert.equal(item.drawing, 1, 'the one taken stays the underlay\'s');
    } finally { document.querySelectorAll('dialog[open]').forEach((x) => x.remove()); if (ctl) ctl.destroy(); if (view) view.destroy(); el.remove(); hold.remove(); D.require('data/underlays').forget(); for (const x of [pics, m]) await datasets.remove(x.id).catch(() => {}); }
  }, 180000);
})();
