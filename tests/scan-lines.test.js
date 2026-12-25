// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the lines of a scanned drawing (P-429, data/scan-lines), on pictures drawn here pixel by pixel: a flat with walls as two
 * lines, a door with its swing, letters beside and a sheet a little askew on a shaded paper; walls filled in black; and pictures that
 * are no drawings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const loaded = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));
  /** Millimetres of the building per pixel: a drawing in 1:100 at 254 dots per inch. */
  const PX = 10;
  const NAMES = { lines: 'Linjer', arcs: 'Bågar', fills: 'Fyllda ytor' };

  /** A picture of w × h pixels to draw on: lines and arcs of a pen, filled boxes; the sheet turned by `turn` radians, its paper shaded. */
  function sheet(w, h, turn = 0) {
    const rgba = new Uint8ClampedArray(w * h * 4); let seed = 7; const c = Math.cos(turn); const s = Math.sin(turn);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { seed = (seed * 16807) % 2147483647; const g = 215 + 25 * x / w - 20 * y / h + seed % 9; rgba.set([g, g, g - 8, 255], (y * w + x) * 4); }
    const dot = (x, y) => { const i = Math.round(x); const j = Math.round(y); if (i >= 0 && j >= 0 && i < w && j < h) rgba.set([45, 45, 60, 255], (j * w + i) * 4); };
    // Millimetres of the building, y up, from a point 1 m in on the sheet.
    const at = (x, y) => { const [a, b] = [x / PX + 100, y / PX + 100]; return [a * c - b * s, h - (a * s + b * c)]; };
    const line = (x1, y1, x2, y2, pen = 3) => { const [a, b] = [at(x1, y1), at(x2, y2)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; for (let i = 0; i <= l * 2; i++) for (let k = -(pen - 1) / 2; k <= (pen - 1) / 2; k += 0.5) dot(a[0] + (b[0] - a[0]) * i / l / 2 + n[0] * k, a[1] + (b[1] - a[1]) * i / l / 2 + n[1] * k); };
    const arc = (x, y, r, from, to) => { for (let a = from; a <= to; a += 0.2 / (r / PX)) for (const k of [-10, 0, 10]) dot(...at(x + (r + k) * Math.cos(a), y + (r + k) * Math.sin(a))); };
    const box = (x1, y1, x2, y2) => { for (let x = x1; x <= x2; x += PX / 2) for (let y = y1; y <= y2; y += PX / 2) dot(...at(x, y)); };
    return { rgba, width: w, height: h, line, arc, box };
  }
  /** What the picture's lines are, in metres: read as an underlay whose unit is a pixel. */
  function read(p) {
    const parts = D.require('data/drawing-parts');
    const drawing = D.require('data/scan-lines').kernel().solve({ rgba: p.rgba, width: p.width, height: p.height, factor: 1, top: p.height, names: NAMES });
    const layers = Object.fromEntries(parts.summarise(drawing, PX / 1000).layers.map((x) => [x.name, x.guess]));
    return { drawing, layers, finds: parts.recognise(drawing, { place: { origin: [-1, -1], factor: PX / 1000, angle: 0 }, layers }) };
  }
  const said = (f) => JSON.stringify({ walls: f.walls.map((w) => [w.start, w.end, w.t, w.why]), openings: f.openings.map((o) => [o.kind, o.width, o.operation, o.at, o.why]), left: f.left });
  /** A flat 8 × 5 m with walls 200 thick as two lines, a wall 100 thick across it and a door 900 wide in the south wall, from x = 2 m. */
  function flat(p) {
    p.line(0, 0, 2000, 0); p.line(2900, 0, 8000, 0); p.line(8000, 0, 8000, 5000); p.line(8000, 5000, 0, 5000); p.line(0, 5000, 0, 0);
    p.line(200, 200, 2000, 200); p.line(2900, 200, 5000, 200); p.line(5100, 200, 7800, 200); p.line(7800, 200, 7800, 4800); p.line(7800, 4800, 5100, 4800); p.line(5000, 4800, 200, 4800); p.line(200, 4800, 200, 200);
    p.line(5000, 200, 5000, 4800); p.line(5100, 200, 5100, 4800);
    p.line(2000, 0, 2000, 200); p.line(2900, 0, 2900, 200);
    p.line(2000, 200, 2000, 1100); p.arc(2000, 200, 900, 0, Math.PI / 2);
    // Letters: small marks beside each other.
    for (let i = 0; i < 6; i++) { p.line(1000 + i * 120, 3000, 1000 + i * 120, 3150, 2); p.line(1000 + i * 120, 3150, 1060 + i * 120, 3150, 2); }
  }
  function isFlat(assert, f) {
    const near = (x, y) => Math.abs(x - y) <= 0.03; const text = said(f);
    assert.equal(f.walls.length, 5, text);
    const wall = (a, b, t) => f.walls.some((w) => Math.abs(w.t - t) <= 0.011 && [[w.start, w.end], [w.end, w.start]].some(([p, q]) => near(p[0], a[0]) && near(p[1], a[1]) && near(q[0], b[0]) && near(q[1], b[1])));
    assert.ok(wall([0.1, 0.1], [7.9, 0.1], 0.2) && wall([7.9, 0.1], [7.9, 4.9], 0.2) && wall([0.1, 4.9], [7.9, 4.9], 0.2) && wall([0.1, 0.1], [0.1, 4.9], 0.2) && wall([5.05, 0.1], [5.05, 4.9], 0.1), text);
    const doors = f.openings.filter((x) => x.kind === 'door');
    assert.equal(doors.length, 1, text); assert.ok(near(doors[0].at[0], 2.45) && Math.abs(doors[0].width - 0.9) <= 0.04 && doors[0].operation === 'SINGLE_SWING_LEFT', text);
  }

  test('scan lines P-429: a flat drawn as two lines a wall, with letters and shaded paper, gives its walls and its door', async (assert) => {
    await loaded();
    const p = sheet(1100, 760); flat(p);
    const got = read(p);
    assert.deepEqual([got.layers.Linjer, got.layers['Bågar']], ['wall', 'door'], JSON.stringify(got.layers));
    isFlat(assert, got.finds);
    return 'ok';
  }, 60000);

  test('scan lines P-429: a sheet askew in the scanner has straight walls that meet', async (assert) => {
    await loaded();
    const turn = 0.02; const p = sheet(1150, 800, turn); flat(p);
    const got = read(p); const parts = D.require('data/drawing-parts');
    // Placed as the person places it: turned back about the picture's lower left corner.
    isFlat(assert, parts.recognise(got.drawing, { place: { origin: [-1, -1], factor: PX / 1000, angle: -turn }, layers: got.layers }));
    return 'ok';
  }, 60000);

  test('scan lines P-429: walls filled in black are followed round their edge', async (assert) => {
    await loaded();
    const p = sheet(1100, 760);
    p.box(0, 0, 8000, 300); p.box(0, 4700, 8000, 5000); p.box(0, 0, 300, 5000); p.box(7700, 0, 8000, 5000); p.box(4000, 300, 4150, 4700);
    p.line(1000, 1500, 3000, 1500); p.line(1000, 2500, 3000, 2500);
    const got = read(p);
    assert.equal(got.layers['Fyllda ytor'], 'wall', JSON.stringify(got.layers));
    const f = got.finds; assert.equal(f.walls.length, 5, said(f));
    assert.equal(f.walls.filter((w) => Math.abs(w.t - 0.3) <= 0.011).length, 4, said(f)); assert.equal(f.walls.filter((w) => Math.abs(w.t - 0.15) <= 0.016).length, 1, said(f));
    return 'ok';
  }, 60000);

  test('scan lines P-429: a window drawn as lines through the wall is proposed', async (assert) => {
    await loaded();
    const p = sheet(1100, 500); p.line(0, 0, 8000, 0); p.line(0, 300, 8000, 300); p.line(0, 0, 0, 300); p.line(8000, 0, 8000, 300); p.line(0, 2000, 8000, 2000); p.line(0, 2300, 8000, 2300); p.line(3000, 0, 3000, 300); p.line(4500, 0, 4500, 300); p.line(3000, 150, 4500, 150);
    const f = read(p).finds; const w = f.openings.filter((x) => x.kind === 'window');
    assert.ok(w.length === 1 && Math.abs(w[0].width - 1.5) < 0.05 && Math.abs(w[0].at[0] - 3.75) < 0.05, said(f)); assert.equal(f.walls.length, 2, said(f));
    return 'ok';
  }, 60000);

  test('scan lines P-429: the letters alone go to the reading, and its words come back as the drawing\'s texts', async (assert) => {
    await loaded();
    const scan = D.require('data/scan-lines'); const p = sheet(1100, 760); flat(p);
    const got = scan.kernel().letters({ rgba: p.rgba, width: p.width, height: p.height });
    // The six letters stand from (200, 400) in pixels from the lower left corner: cut out with 20 pixels of paper around, no wall with them.
    assert.ok(got.width > 90 && got.width < 130 && got.height > 45 && got.height < 70 && got.tall >= 14 && got.tall <= 20, JSON.stringify([got.x, got.y, got.width, got.height, got.tall]));
    assert.ok(Math.abs(got.x - 178) < 6 && Math.abs(got.y - (760 - 400 - 16 - 20)) < 8, JSON.stringify([got.x, got.y]));
    const empty = sheet(300, 200); assert.equal(scan.kernel().letters({ rgba: empty.rgba, width: 300, height: 200 }), null);
    const words = [['Kök', 0, 90], ['101', 60, 90], ['WC', 300, 90], ['|', 330, 90], ['suddig', 360, 10]].map(([text, x, confidence]) => ({ text, confidence, box: [x, 10, 50, 20], line: '1-1-1' })).concat([{ text: 'Hall', confidence: 80, box: [0, 60, 40, 20], line: '2-1-1' }]);
    assert.deepEqual(scan.phrases(words), [{ text: 'Kök 101', box: [0, 10, 110, 20] }, { text: 'WC', box: [300, 10, 50, 20] }, { text: 'Hall', box: [0, 60, 40, 20] }]);
    const engine = D.require('engines/ocr');
    assert.deepEqual(engine.wordsOf('1\t1\t0\t0\t0\t0\t0\t0\t900\t500\t-1\t\n5\t1\t2\t1\t3\t1\t40\t50\t60\t20\t91.5\tKök\n5\tx\n'), [{ text: 'Kök', confidence: 91.5, box: [40, 50, 60, 20], line: '2-1-3' }]);
    return 'ok';
  }, 60000);

  test('scan lines: strokes that became text make no walls, and a line that goes on past the words stays (G536)', async (assert) => {
    await loaded();
    const scan = D.require('data/scan-lines'); const p = sheet(1100, 760); flat(p); const px = (x, y) => [x / PX + 100, y / PX + 100];
    // Two names right under each other in letters 300 mm tall, whose stems stand 100 mm apart, as a wall's sides do.
    for (const y of [2000, 2400]) for (let i = 0; i < 8; i++) p.line(1000 + i * 100, y, 1000 + i * 100, y + 300);
    const { drawing, finds } = read(p); assert.ok(finds.walls.length > 5, 'the letters are walls before: ' + said(finds));
    const texts = [2000, 2400].map((y) => ({ kind: 'text', text: 'HHHH', h: 300 / PX, c: px(1350, y + 150), box: [...px(980, y - 10), ...px(1720, y + 310)] }));
    const left = scan.withoutLetters(drawing.items, texts); assert.ok(left.length < drawing.items.length); const inBox = (q) => texts.some((x) => q[0] > x.box[0] && q[0] < x.box[2] && q[1] > x.box[1] && q[1] < x.box[3]);
    assert.ok(!left.some((x) => x.pts && x.pts.every(inBox)), 'no stroke of theirs is left');
    const parts = D.require('data/drawing-parts'); const layers = Object.fromEntries(parts.summarise(drawing, PX / 1000).layers.map((x) => [x.name, x.guess]));
    isFlat(assert, parts.recognise(Object.assign({}, drawing, { items: left }), { place: { origin: [-1, -1], factor: PX / 1000, angle: 0 }, layers }));
    const through = { id: 1, kind: 'path', pts: [px(0, 2150), px(8000, 2150)] }; assert.deepEqual(scan.withoutLetters([through], texts), [through], 'a line through the words');
    return 'ok';
  }, 60000);

  test('scan lines P-429: a scale written for a sheet says how large a picture of the sheet is', async (assert) => {
    await loaded();
    const { sheetScale } = D.require('data/underlay-drawing'); const size = [1600, 1131];
    const metres = (scale) => scale * 1600 * 0.0254 / 96;
    const both = sheetScale(['SKALA 1:50 (A1) 1:100 (A3)'], size); assert.ok(both.own && Math.abs(metres(both.own) - 42.05) < 0.05 && both.said.length === 1, 'an A3 in 1:100 is 42 m wide: ' + JSON.stringify(both));
    const bare = sheetScale(['Skala 1:100'], size); assert.deepEqual([bare.own, bare.said.length], [null, 5], 'any of the sheets, chosen by the person');
    assert.deepEqual(sheetScale(['SKALA 1:50 (A1)'], [1600, 900]).said, [], 'a picture of a part of a sheet'); assert.equal(sheetScale(['SKALA 1:50 (A1) 1:50 (A3)'], size).own, null, 'two that do not agree');
    return 'ok';
  });

  test('scan lines P-2025: a sheet with a few lines only is read, and one with grain, specks, a hair or a dark edge is still empty', async (assert) => {
    await loaded();
    const kit = D.require('data/scan-lines').kernel(); const [w, h] = [1700, 1200];
    const solve = (p) => kit.solve({ rgba: p.rgba, width: w, height: h, factor: 1, top: h, names: NAMES });
    const said = (p) => { try { solve(p); return ''; } catch (err) { return String(/** @type {any} */ (err).message); } };
    // Two lines of 600 pixels, one of them a single pixel wide: less than 0.2 % of the sheet.
    const few = sheet(w, h); few.line(2000, 2000, 8000, 2000, 3); few.line(2000, 2000, 2000, 8000, 1);
    let dark = 0; for (let i = 0; i < few.rgba.length; i += 4) if (few.rgba[i] < 60) dark++; assert.ok(dark > 1000 && dark < 0.002 * w * h, 'little ink: ' + dark);
    const lines = solve(few).items.filter((x) => x.layer === NAMES.lines); const reach = (k) => { const v = lines.flatMap((x) => x.pts).map((c) => c[k]); return Math.max(...v) - Math.min(...v); };
    assert.ok(lines.length >= 2 && lines.length <= 4, JSON.stringify(lines).slice(0, 400)); assert.ok(Math.abs(reach(0) - 600) < 8 && Math.abs(reach(1) - 600) < 8, JSON.stringify([reach(0), reach(1)]));
    // The same places are ink when the sheet has a frame too, which makes it more than 0.2 %.
    const more = sheet(w, h); more.line(2000, 2000, 8000, 2000, 3); more.line(2000, 2000, 2000, 8000, 1); more.line(1000, 1000, 14000, 1000, 5); more.line(1000, 9000, 14000, 9000, 5);
    const [a, b] = [kit.inkOf(few.rgba, w, h), kit.inkOf(more.rgba, w, h)]; let unlike = 0; for (let i = 0; i < a.ink.length; i++) if (a.ink[i] && !b.ink[i]) unlike++; assert.ok(a.count > 1000 && unlike === 0, JSON.stringify([a.count, unlike]));
    // Empty: specks and a hair shorter than a line, the scanner's own black edge, a shadow.
    const bare = sheet(w, h); assert.equal(said(bare), 'scanempty');
    for (let i = 0; i < 40; i++) bare.line(300 * i + 400, (i * 1700) % 9000 + 300, 300 * i + 440, (i * 1700) % 9000 + 330, 3); bare.line(5000, 5000, 5180, 5090, 1);
    for (let y = 0; y < h; y++) for (const x of [0, 1]) bare.rgba.set([20, 20, 20, 255], (y * w + x) * 4);
    assert.equal(said(bare), 'scanempty', 'specks, a hair and an edge'); assert.equal(kit.inkOf(bare.rgba, w, h).count, 0);
    const shade = sheet(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 1 - 0.18 * x / w; const p = (y * w + x) * 4; for (let c = 0; c < 3; c++) shade.rgba[p + c] *= k; } assert.equal(said(shade), 'scanempty', 'a shadow');
    return 'ok';
  }, 60000);

  test('scan lines P-429: a photo, an empty sheet and noise are refused or give little, never a hang', async (assert) => {
    await loaded();
    const solve = (rgba, w, h) => D.require('data/scan-lines').kernel().solve({ rgba, width: w, height: h, factor: 1, top: h, names: NAMES });
    const refused = (fn) => { try { fn(); return ''; } catch (err) { return String(/** @type {any} */ (err).message); } };
    assert.equal(refused(() => { const p = sheet(300, 200); solve(p.rgba, 300, 200); }), 'scanempty');
    assert.equal(refused(() => solve(new Uint8ClampedArray(400), 300, 200)), 'scanempty', 'fewer pixels than said');
    assert.equal(refused(() => { const p = new Uint8ClampedArray(300 * 200 * 4).fill(255); for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) if ((x >> 3) % 4 || y < 40) p.fill(20, (y * 300 + x) * 4, (y * 300 + x) * 4 + 3); solve(p, 300, 200); }), 'scanphoto');
    let seed = 3; const noise = new Uint8ClampedArray(700 * 700 * 4); for (let i = 0; i < noise.length; i += 4) { seed = (seed * 48271) % 2147483647; const g = seed % 10 < 3 ? 0 : 255; noise.set([g, g, g, 255], i); }
    const began = Date.now(); refused(() => solve(noise, 700, 700)); assert.ok(Date.now() - began < 20000, 'noise is read in time');
    return 'ok';
  }, 60000);

  test('scan lines P-429: read in a worker from a canvas, and stopped when it is not wanted', async (assert) => {
    await loaded();
    const p = sheet(1100, 760); flat(p);
    const canvas = document.createElement('canvas'); canvas.width = p.width; canvas.height = p.height; /** @type {any} */ (canvas.getContext('2d')).putImageData(new ImageData(p.rgba, p.width, p.height), 0, 0);
    // Shown at half its size, as a picture's preview is: the lines are in the preview's pixels.
    const got = await D.require('data/scan-lines').read(canvas, [550, 380], NAMES);
    assert.ok(got.items.length > 10 && Math.abs(got.grain - 0.35) < 1e-9 && got.items.every((x) => x.pts.every((q) => q[0] >= 0 && q[0] <= 550 && q[1] >= 0 && q[1] <= 380)), JSON.stringify([got.items.length, got.grain]));
    const stop = new AbortController(); stop.abort(); let why = '';
    await D.require('data/scan-lines').read(canvas, [550, 380], NAMES, stop.signal).catch((err) => { why = err.name; });
    assert.equal(why, 'AbortError');
    return 'ok';
  }, 60000);

  test('scan lines P-429: the original of a drawing is let go when it has been read, and the plan\'s own preview is kept', async (assert) => {
    await loaded(); const underlays = D.require('data/underlays'); const was = { sourceOf: underlays.sourceOf, bytesOf: underlays.bytesOf, bitmapOf: underlays.bitmapOf };
    const p = sheet(1100, 760); flat(p); const closed = [];
    const picture = async (name) => { const image = await createImageBitmap(new ImageData(p.rgba, p.width, p.height)); const close = image.close.bind(image); /** @type {any} */ (image).close = () => { closed.push(name); close(); }; return image; };
    try {
      const preview = await picture('preview');
      Object.assign(underlays, { sourceOf: async () => ({ image: preview, size: [1100, 760] }), bytesOf: async () => ({ bytes: new Uint8Array(1), type: 'image/png' }), bitmapOf: () => picture('original') });
      const got = await D.require('data/underlay-drawing').read({ kind: 'image' });
      assert.ok(got.source.items.length > 10); assert.deepEqual(closed, ['original']);
      underlays.bitmapOf = async () => { throw new Error('not shown'); };
      assert.ok((await D.require('data/underlay-drawing').read({ kind: 'image' })).source.items.length > 10); assert.deepEqual(closed, ['original']);
    } finally { Object.assign(underlays, was); }
    return 'ok';
  }, 60000);

  test('scan lines P-429: Bygg delar on a picture reads its texts when asked, with the app\'s own questions, and names the room by them', async (assert) => {
    await loaded();
    await D.require('viz/ol').ensure();
    const datasets = D.require('data/datasets'); const engine = D.require('engines/ocr'); const made = []; const read = [];
    const el = document.createElement('div'); el.style.cssText = 'width:600px;height:400px'; const hold = document.createElement('div'); document.body.append(el, hold);
    const waitFor = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 30000) throw new Error(`timeout waiting for ${label}; on the screen: ${(hold.textContent + ' | ' + Array.from(document.querySelectorAll('dialog[open]')).map((x) => x.textContent).join(' | ')).replace(/\s+/g, ' ').slice(0, 700)}`); await new Promise((r) => setTimeout(r, 40)); } };
    const press = (x) => x.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    let view = null; let ctl = null;
    try {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1131; const g = /** @type {any} */ (c.getContext('2d'));
      g.fillStyle = '#fff'; g.fillRect(0, 0, 1600, 1131); g.lineWidth = 3; g.strokeRect(300, 300, 400, 300); g.strokeRect(308, 308, 384, 284); g.fillStyle = '#000'; g.font = '24px sans-serif'; g.fillText('Kok 101', 460, 450);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
      made.push(await D.require('io/import').runFiles([new File([blob], 'plan.png', { type: 'image/png' })], { format: 'images' }, 'Skannad plan'));
      made.push(await datasets.create({ name: 'Modellen', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }));
      // The reading's stand-in: the whole of what it was given is the room's name and number, and the scale is said beside.
      engine.setEngine(async (picture, how) => { const b = await createImageBitmap(picture); read.push([how.words, how.sparse, b.width < 1000]); return { text: '', confidence: 90, words: [{ text: 'Kök', confidence: 90, box: [b.width * 0.3, b.height * 0.4, 30, 20], line: '1' }, { text: '101', confidence: 90, box: [b.width * 0.3 + 40, b.height * 0.4, 30, 20], line: '1' }, { text: 'SKALA 1:100 (A3)', confidence: 90, box: [0, 0, 20, 10], line: '2' }] }; });
      const PLAN = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] };
      const host = { storeys: () => ['Plan 1'], planOf: () => PLAN, load: async () => {}, types: () => [], ops: () => [], add: () => ({ added: 0, refused: null }) };
      view = await D.require('viz/ol-storey').create(el, PLAN); D.require('ui/bearbeta/drawing-parts').forget(); const all = await datasets.list();
      ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} } } }, { view, datasetId: made[1].id, storey: 'Plan 1', el: hold, datasets: () => all, parts: host });
      await ctl.ready;
      const item = await ctl.add({ id: made[0].id, kind: 'image' });
      // Underlag folded out, where the button Bygg delar stands.
      if (!ctl.state.open) press(hold.querySelector('[data-plan-underlays-toggle]')); assert.ok(ctl.state.open && !hold.querySelector('dm-splitter'), 'folded out, with no edge yet');
      ctl.openParts(item); assert.ok(hold.querySelector('dm-splitter'), 'the edge comes with Bygg delar');
      const asked = await waitFor(() => document.querySelector('[data-plan-parts-dialog] [data-plan-parts-texts]'), 'the dialog');
      assert.equal(read.length, 0, 'nothing is read before it is asked for'); press(asked);
      const start = await waitFor(() => { const x = document.querySelector('[data-ocr-state]'); return x && Array.from(/** @type {any} */ (x.closest('dialog')).querySelectorAll('dm-button')).find((b) => b.label === D.t('ocr.read') || b.textContent.trim() === D.t('ocr.read')); }, 'the reading\'s own dialog');
      press(start);
      const scale = await waitFor(() => document.querySelector('[data-plan-parts-dialog] [data-plan-parts-scale]'), 'the dialog again with the scale read');
      assert.deepEqual(read, [[true, true, true]], 'the letters alone, once'); assert.ok(Math.abs(Number(/** @type {any} */ (scale).value) * 1600 * 0.0254 / 96 - 42.05) < 0.05, String(/** @type {any} */ (scale).value));
      const panel = ctl.state.parts.panel; const texts = panel.state.source.items.filter((x) => x.kind === 'text').map((x) => x.text); assert.deepEqual(texts, ['Kök 101', 'SKALA 1:100 (A3)']);
      const kok = panel.state.source.items.find((x) => x.text === 'Kök 101'); assert.ok(kok.c[0] > 300 && kok.c[0] < 700 && kok.c[1] > 531 && kok.c[1] < 831, 'in the room, in the picture\'s pixels: ' + kok.c);
      assert.equal(panel.state.summary.layers.find((x) => x.name === D.t('model.plan.parts.layer.texts')).guess, 'label');
      // Closed and opened again: the texts are there without another reading (G537), and the list's edge can be drawn (G538).
      const cancel = Array.from(document.querySelectorAll('dialog[open] dm-button')).find((b) => /** @type {any} */ (b).label === D.t('common.cancel') || b.textContent.trim() === D.t('common.cancel')); press(cancel.querySelector('button') || cancel);
      await waitFor(() => !ctl.state.parts && !document.querySelector('[data-plan-parts-dialog]'), 'the panel closed'); assert.ok(!hold.querySelector('dm-splitter'), 'no edge without the list');
      ctl.openParts(item); await waitFor(() => document.querySelector('[data-plan-parts-dialog]'), 'the dialog once more'); const again = ctl.state.parts.panel.state;
      assert.deepEqual([read.length, again.read, again.source.items.filter((x) => x.kind === 'text').map((x) => x.text)], [1, 2, texts], 'read once');
      const edge = /** @type {any} */ (hold.querySelector('dm-splitter')); edge.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); assert.ok(parseFloat(hold.style.getPropertyValue('--dm-strip-own-h')) > 0, 'the edge is moved');
    } finally {
      engine.setEngine(null); document.querySelectorAll('dialog[open]').forEach((x) => x.remove());
      if (ctl) ctl.destroy(); if (view) view.destroy(); el.remove(); hold.remove(); D.require('data/underlays').forget();
      for (const x of made) await datasets.remove(x.id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();
