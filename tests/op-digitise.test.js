// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older comprehensive plan digitised by its map's colours (P-1127, P-1129), with the made-up map of tests/fixtures/colour-map: what the
 * kernel finds (data/colour-areas), the way from a colour pointed out to an area of the plan (data/op-digitise), and a person's way through
 * the steps in the plan's inspector (tests/person).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('maps.overlays');
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const map = D.require('tests/fixtures/colour-map');
  const colours = D.require('data/colour-areas'); const op = D.require('data/op-digitise');
  const { t } = D.require('ui/i18n');
  const { WIDTH, HEIGHT, COLOURS, BOXES, LEGEND } = map;
  const legend = (more = {}) => Object.keys(COLOURS).map((id) => Object.assign({ id, colour: COLOURS[id], at: LEGEND[id] }, id === 'water' ? { skip: true } : {}, more));
  const boxOf = (ring) => [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];
  const size = ([w, n, e, s]) => (e - w) * (s - n);
  const isBox = (assert, ring, want, slack, what) => assert.ok(boxOf(ring).every((v, i) => Math.abs(v - want[i]) <= slack), `${what}: ${boxOf(ring).join(' ')} for ${want.join(' ')}`);

  test('op digitise G673: Esc lets go of the pointing also with the focus on the button that began it, and not while a field is written in', async (assert) => {
    await D.ensure(['recipes', 'plan', 'bearbeta']); const el = document.createElement('div'); document.body.append(el); const field = document.createElement('input'); document.body.append(field); let hinted = 0;
    const hd = { alive: () => true, el, setInteractive() {}, nextZ: () => 1, proj: 'EPSG:3857', map: { on: () => 1, addLayer() {}, removeLayer() {}, getSize: () => [10, 10] }, view: { fit() {} }, ol: { Observable: { unByKey() {} } } };
    const kept = /** @type {any} */ (globalThis).ol; /** @type {any} */ (globalThis).ol = undefined; const tool = D.require('ui/bearbeta/plan-op-digitise').create({ ui: { toast: { show() {} } }, shell: { log() {} }, store: { get: () => ({ datasets: [] }) } }, { ds: () => ({ id: 'x' }), rows: () => [], info: () => ({}), map: () => hd, before() {}, hinted: () => { hinted++; }, ready() {}, changed() {} });
    try {
      const esc = (at) => { const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); at.dispatchEvent(ev); return ev.defaultPrevented; };
      tool.pointAt('colour'); assert.equal(tool.state.pointing, 'colour'); assert.equal(esc(field), false); assert.equal(tool.state.pointing, 'colour', 'the field keeps its own Esc'); assert.equal(esc(document.body), true); assert.equal(tool.state.pointing, ''); assert.equal(esc(document.body), false, 'and nothing more to let go of'); assert.ok(hinted >= 2);
    } finally { tool.destroy(); el.remove(); field.remove(); /** @type {any} */ (globalThis).ol = kept; }
    return 'ok';
  });

  test('colour areas: a map divided by its legend\'s colours, with what is drawn over them filled, the lake a hole, and neither the railway nor the legend an area', async (assert) => {
    const got = colours.kernel().areas({ rgba: map.pixels(), width: WIDTH, height: HEIGHT, legend: legend() });
    assert.deepEqual([got.cut, got.areas.map((a) => a.row).sort()], [0, ['forest', 'housing', 'housing', 'work']]);
    const of = (row) => got.areas.filter((a) => a.row === row); const [forest] = of('forest'); const [housing, island] = of('housing'); const [work] = of('work');
    isBox(assert, forest.rings[0], BOXES.forest, 2, 'the forest'); isBox(assert, forest.rings[1], BOXES.lake, 2, 'the lake'); isBox(assert, housing.rings[0], BOXES.housing, 2, 'the housing'); isBox(assert, island.rings[0], BOXES.island, 2, 'the island');
    assert.deepEqual([forest.rings.length, housing.rings.length, work.rings.length], [2, 1, 2]);
    assert.ok(Math.abs(forest.area / (size(BOXES.forest) - size(BOXES.lake)) - 1) < 0.02, 'the forest\'s size: ' + forest.area);
    assert.ok(forest.clear > 0.85 && forest.clear < 1 && island.clear > 0.8, 'how much of it is seen: ' + forest.clear);
    // Neighbours have the same points on the line between them.
    const line = (rings) => rings.flat().filter((p) => Math.abs(p[0] - 440) <= 2 && p[1] > 45 && p[1] < 295).map((p) => p.join()).sort(); assert.deepEqual(line(forest.rings), line(housing.rings));
    const lake = colours.kernel().areas({ rgba: map.pixels(), width: WIDTH, height: HEIGHT, legend: legend().map((r) => Object.assign(r, { skip: false })) }).areas.filter((a) => a.row === 'water'); assert.equal(lake.length, 1, 'a colour that is an area after all');
    // A legend whose last colour was not pointed out: its box is no area, as it lies between the others.
    const three = colours.kernel().areas({ rgba: map.pixels(), width: WIDTH, height: HEIGHT, legend: legend().map((r) => (r.id === 'housing' ? Object.assign(r, { at: undefined }) : r)) }).areas; assert.equal(three.filter((a) => a.row === 'housing').length, 2);
    // P-1280: the map's own part marked out, what lies outside is no area and what crosses it is cut there.
    const inside = colours.kernel().areas({ rgba: map.pixels(), width: WIDTH, height: HEIGHT, legend: legend(), frame: [40, 40, 600, 640] }).areas; isBox(assert, inside.find((a) => a.row === 'housing' && a.area > 20000).rings[0], [440, 40, 600, 300], 2, 'cut at the frame');
    // A row of the legend next to those pointed out, and a logo whose drawing hardly has the colour, are none either.
    const px = map.pixels(); const paint = ([w, n, e, s], c) => { for (let y = n; y < s; y++) for (let x = w; x < e; x++) px.set(c, (y * WIDTH + x) * 4); }; paint([60, 554, 100, 578], COLOURS.work);
    assert.deepEqual(colours.kernel().areas({ rgba: px, width: WIDTH, height: HEIGHT, legend: legend() }).areas.map((a) => a.row).sort(), ['forest', 'housing', 'housing', 'work'], 'the row under the legend');
    await assert.throws(() => colours.kernel().areas({ rgba: new Uint8ClampedArray(4), width: 1, height: 1, legend: legend() }));
    return 'ok';
  });

  test('colour areas P-1127: a worn sheet is read as a clean one: yellowed, faded, in shadow, grainy or packed hard as JPEG', async (assert) => {
    const wear = (/** @type {any} */ o) => { const px = map.pixels(); let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }; const paper = o.paper || [255, 255, 255]; const f = o.fade || 0;
      for (let p = 0; p < WIDTH * HEIGHT; p++) { const light = 1 - (o.shade || 0) * (p % WIDTH) / WIDTH; const n = o.grain ? (rnd() + rnd()) * o.grain : 0; for (let q = 0; q < 3; q++) px[p * 4 + q] = (px[p * 4 + q] * (1 - f) + 255 * f) * paper[q] / 255 * light + n; } return px; };
    const packed = async (/** @type {Uint8ClampedArray} */ px, /** @type {number} */ quality) => { const c = document.createElement('canvas'); c.width = WIDTH; c.height = HEIGHT; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); g.putImageData(new ImageData(/** @type {any} */ (px), WIDTH, HEIGHT), 0, 0); const image = await createImageBitmap(await new Promise((r) => c.toBlob(/** @type {any} */ (r), 'image/jpeg', quality))); g.drawImage(image, 0, 0); image.close(); return g.getImageData(0, 0, WIDTH, HEIGHT).data; };
    const old = [250, 240, 215]; const ways = { grain: wear({ grain: 24 }), yellowed: wear({ paper: old }), faded: wear({ fade: 0.4 }), shadow: wear({ shade: 0.15 }) }; if (typeof document !== 'undefined') Object.assign(ways, { jpeg: await packed(wear({}), 0.4), all: await packed(wear({ grain: 24, paper: old, fade: 0.2, shade: 0.1 }), 0.6) });
    for (const [name, px] of Object.entries(ways)) {
      const from = (/** @type {number[]} */ at) => async (/** @type {number} */ side) => { const out = new Uint8ClampedArray(side * side * 4); const half = side >> 1; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const k = ((at[1] - half + y) * WIDTH + at[0] - half + x) * 4; if (at[1] - half + y < HEIGHT) out.set(px.subarray(k, k + 4), (y * side + x) * 4); else out.fill(255, (y * side + x) * 4, (y * side + x) * 4 + 4); } return out; };
      const rows = []; for (const r of legend()) { const got = await colours.pointed(from(r.at)); assert.ok(!got.hatch, `${name}: ${r.id} is a colour`); rows.push(Object.assign({}, r, { colour: got.colour })); }
      const found = colours.kernel().areas({ rgba: px, width: WIDTH, height: HEIGHT, legend: rows }).areas.filter((a) => name !== 'all' || a.area > 2000 /* the railway, a pixel wider with everything at once, is left for the person to take away */); assert.deepEqual(found.map((a) => a.row).sort(), ['forest', 'housing', 'housing', 'work'], name + ' ' + JSON.stringify(found.map((a) => [a.row, a.area, boxOf(a.rings[0])])));
      const [forest] = found.filter((a) => a.row === 'forest'); const [housing, island] = found.filter((a) => a.row === 'housing'); isBox(assert, forest.rings[0], BOXES.forest, 4, name + ', the forest'); isBox(assert, housing.rings[0], BOXES.housing, 4, name + ', the housing'); isBox(assert, island.rings[0], BOXES.island, 4, name + ', the island');
    }
    return 'ok';
  });

  test('colour areas P-1417: beside a colour that nobody pointed out an area ends where its own colour does, and a railway through it is no area', (assert) => {
    const some = (...ids) => colours.kernel().areas({ rgba: map.pixels(), width: WIDTH, height: HEIGHT, legend: legend().filter((r) => ids.includes(r.id)) }).areas;
    const alone = some('housing'); assert.equal(alone.length, 2, alone.map((a) => boxOf(a.rings[0]).join(' ')).join('; ')); const [big, small] = alone.slice().sort((a, b) => b.area - a.area);
    isBox(assert, big.rings[0], BOXES.housing, 2, 'the housing'); isBox(assert, small.rings[0], BOXES.island, 2, 'the island'); assert.ok(Math.abs(big.area / size(BOXES.housing) - 1) < 0.02, 'its size: ' + big.area);
    const [forest, ...more] = some('forest'); assert.equal(more.length, 0); isBox(assert, forest.rings[0], BOXES.forest, 2, 'the forest'); isBox(assert, forest.rings[1], BOXES.lake, 2, 'the lake');
    return 'ok';
  });

  test('colour areas P-1442: yellowed paper inside a white edge is paper, unless the legend has its colour', (assert) => {
    const px = map.pixels(); const YELLOW = [235, 218, 182]; const cut = [600, 90, 612, 290];
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) { const q = (y * WIDTH + x) * 4; const strip = x >= cut[0] && x < cut[2] && y >= cut[1] && y < cut[3]; if (strip || (colours.apart([px[q], px[q + 1], px[q + 2]], [250, 250, 246]) < 5 && x >= 20 && y >= 20 && x < WIDTH - 20 && y < HEIGHT - 20)) px.set(YELLOW, q); }
    const find = (more = []) => colours.kernel().areas({ rgba: px, width: WIDTH, height: HEIGHT, legend: legend().concat(more) }).areas;
    const got = find(); assert.deepEqual(got.map((a) => a.row).sort(), ['forest', 'housing', 'housing', 'work'], 'the areas as on white paper'); const [big] = got.filter((a) => a.row === 'housing').sort((a, b) => b.area - a.area);
    isBox(assert, big.rings[0], BOXES.housing, 2, 'the housing'); assert.ok(big.rings.length === 2, 'the strip of paper is no housing: ' + big.rings.length); isBox(assert, big.rings[1], cut, 2, 'the strip');
    assert.ok(find([{ id: 'park', colour: YELLOW }]).some((a) => a.row === 'park' && a.area > 20000), 'a colour of the legend is an area');
    return 'ok';
  });

  test('colour areas P-1279: slanted lines of the legend are found over a colour and on bare paper, as areas of their own', (assert) => {
    const { HATCH, HATCHED } = map; const px = map.pixels(true); const square = (at, n = 73) => { const out = new Uint8ClampedArray(n * n * 4); const half = (n - 1) / 2; for (let y = 0; y < n; y++) out.set(px.subarray(((at[1] - half + y) * WIDTH + at[0] - half) * 4, ((at[1] - half + y) * WIDTH + at[0] + half + 1) * 4), y * n * 4); return out; };
    for (const [x, y] of [[0, 0], [5, 2], [-10, 5]]) { const f = colours.hatchOf(square([HATCH.at[0] + x, HATCH.at[1] + y]), 73); assert.ok(f && Math.abs(f.angle - 135) <= 4 && Math.abs(f.gap - HATCH.gap) < 0.8 && colours.apart(f.line, HATCH.colour) < 12, JSON.stringify(f)); }
    assert.equal(colours.hatchOf(square(LEGEND.forest), 73), null, 'a pure colour'); assert.equal(colours.hatchOf(square([560, 209]), 73), null, 'letters');
    const f = colours.hatchOf(square(HATCH.at), 73); const got = colours.kernel().areas({ rgba: px, width: WIDTH, height: HEIGHT, legend: legend().concat([{ id: 'reserve', colour: f.line, at: HATCH.at, hatch: f }]) });
    assert.deepEqual(got.areas.map((a) => a.row).sort(), ['forest', 'housing', 'housing', 'reserve', 'reserve', 'work'], 'the legend\'s box is none');
    const mine = got.areas.filter((a) => a.row === 'reserve').sort((a, b) => a.rings[0][0][0] - b.rings[0][0][0]); isBox(assert, mine[0].rings[0], HATCHED.over, 3, 'over the work places'); isBox(assert, mine[1].rings[0], HATCHED.bare, 3, 'on bare paper'); assert.ok(mine.every((a) => a.rings.length === 1 && a.rings[0].length <= 6), 'few corners');
    const work2 = got.areas.find((a) => a.row === 'work'); isBox(assert, work2.rings[0], BOXES.work, 2, 'the colour under the lines'); assert.equal(work2.rings.length, 2);
    return 'ok';
  });

  test('colour areas P-1396: a box hatched both ways is told from one with the same lines one way, and each finds its own areas', (assert) => {
    const { HATCH, HATCHED } = map; const px = map.pixels(true); const BOTH = [600, 532]; const paper = [250, 250, 246];
    const cross = ([w, n, e, s], way) => { for (let y = n; y < s; y++) for (let x = w; x < e; x++) if (((((x + way * y) / Math.SQRT2) % HATCH.gap) + HATCH.gap) % HATCH.gap < 1.6) px.set(HATCH.colour, (y * WIDTH + x) * 4); };
    for (let y = -14; y < 14; y++) for (let x = -21; x < 21; x++) px.set(Math.abs(x + 0.5) > 20 || Math.abs(y + 0.5) > 13 ? [40, 40, 40] : paper, ((BOTH[1] + y) * WIDTH + BOTH[0] + x) * 4);
    const box = [BOTH[0] - 20, BOTH[1] - 13, BOTH[0] + 20, BOTH[1] + 13]; cross(box, 1); cross(box, -1); cross(HATCHED.bare, -1);
    const square = (at, n = 73) => { const out = new Uint8ClampedArray(n * n * 4); const half = (n - 1) / 2; for (let y = 0; y < n; y++) out.set(px.subarray(((at[1] - half + y) * WIDTH + at[0] - half) * 4, ((at[1] - half + y) * WIDTH + at[0] + half + 1) * 4), y * n * 4); return out; };
    const one = colours.hatchOf(square(HATCH.at), 73); const both = colours.hatchOf(square(BOTH), 73); assert.ok(one && !one.across, 'one way: ' + JSON.stringify(one));
    const ways = both && both.across ? [both.angle, both.across.angle].sort((a, b) => a - b) : []; assert.ok(ways.length === 2 && Math.abs(ways[0] - 45) <= 4 && Math.abs(ways[1] - 135) <= 4 && Math.abs(both.across.gap - HATCH.gap) < 0.8, 'both ways: ' + JSON.stringify(both));
    const turned = Object.assign({}, both, both.across, { across: { angle: both.angle, gap: both.gap } }); const rows = [{ id: 'one', colour: one.line, hatch: one }, { id: 'both', colour: both.line, hatch: both }]; assert.deepEqual([op.twin(rows, one.line, undefined, one).id, op.twin(rows, both.line, undefined, turned).id], ['one', 'both']);
    const got = colours.kernel().areas({ rgba: px, width: WIDTH, height: HEIGHT, legend: legend().concat([{ id: 'one', colour: one.line, at: HATCH.at, hatch: one }, { id: 'both', colour: both.line, at: BOTH, hatch: both }]) }).areas; const text = JSON.stringify(got.map((a) => [a.row, a.rings[0].length, boxOf(a.rings[0])]));
    assert.deepEqual(got.map((a) => a.row).sort(), ['both', 'forest', 'housing', 'housing', 'one', 'work'], text); isBox(assert, got.find((a) => a.row === 'one').rings[0], HATCHED.over, 3, 'one way'); isBox(assert, got.find((a) => a.row === 'both').rings[0], HATCHED.bare, 4, 'both ways');
    return 'ok';
  });

  test('colour areas: the colour of a place is the one most of it has, and a pattern says that it is none', (assert) => {
    const square = (at) => { const px = map.pixels(); const out = new Uint8ClampedArray(15 * 15 * 4); for (let y = 0; y < 15; y++) out.set(px.subarray(((at[1] - 7 + y) * WIDTH + at[0] - 7) * 4, ((at[1] - 7 + y) * WIDTH + at[0] + 8) * 4), y * 60); return colours.colourOf(out, 225); };
    const got = square(LEGEND.forest); assert.ok(got.share === 1 && got.colour.every((v, i) => Math.abs(v - COLOURS.forest[i]) <= 1), JSON.stringify(got));
    const stripes = new Uint8ClampedArray(900).fill(255); for (let p = 0; p < 225; p++) if (p % 2) stripes.set([60, 160, 60], p * 4);
    assert.ok(colours.colourOf(stripes, 225).share < op.SURE);
    assert.equal(op.twin(legend(), [178, 225, 171]).id, 'forest'); assert.equal(op.twin(legend(), COLOURS.forest, 'forest'), null);
    return 'ok';
  });

  test('op digitise P-1279: a hatched box pointed out is kept as one in the legend, and told from another', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const made = [];
    try {
      await D.ensure(['recipes']); const ds = await map.raster('Karta med snedstreck', true); made.push(ds.id); const plan = await D.require('data/plan-new').create({ name: 'ÖP 1985', kommunkod: '1880', boundary: false }); made.push(plan.id);
      const [m] = op.maps((await datasets.list('all')).filter((d) => d.id === ds.id), work.normalize(null)); const place = op.placeOf(m); const at = place.toGround(map.HATCH.at.map((v) => v + 0.5)); const got = await op.pick(m, at);
      assert.ok(got.sure && got.hatch && Math.abs(got.hatch.angle - 135) <= 4, JSON.stringify(got)); const plain = await op.pick(m, place.toGround(LEGEND.forest)); assert.ok(plain.sure && !plain.hatch, JSON.stringify(plain));
      const row = { id: 'h', colour: got.colour, hatch: got.hatch, at, heading: 'Reservat', skip: false, tema: 'Användning', typ: 'Bostad' }; await op.keepLegend(plan.id, m, [row]); const entry = op.entryOf(await work.read(plan.id), m);
      assert.deepEqual(entry.legend[0].hatch, got.hatch); assert.equal(op.twin(entry.legend, got.colour, undefined, got.hatch).id, 'h'); assert.equal(op.twin(entry.legend, got.colour), null, 'the same colour without lines is another'); assert.equal(op.twin(entry.legend, got.colour, undefined, Object.assign({}, got.hatch, { angle: 45 })), null);
      const found = await op.find(plan.id, m); assert.equal(found.areas.length, 2, JSON.stringify(found.areas.map((a) => a.row)));
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });

  test('op digitise P-1127: lines far apart one way are not taken for lines both ways, and those both ways still are', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    for (const [gap, both] of [[6, false], [12, false], [16, false], [6, true], [12, true]]) {
      const c = document.createElement('canvas'); c.width = 200; c.height = 150; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); g.fillStyle = 'rgb(250,250,246)'; g.fillRect(0, 0, 200, 150); g.strokeStyle = 'rgb(170,40,50)'; g.lineWidth = Math.max(1.5, Number(gap) / 4.4);
      for (const angle of both ? [45, -45] : [45]) { g.save(); g.translate(103, 76); g.rotate(angle * Math.PI / 180); for (let d = -30; d < 30; d++) { g.beginPath(); g.moveTo(-300, d * Number(gap)); g.lineTo(300, d * Number(gap)); g.stroke(); } g.restore(); }
      const got = await colours.pointed(async (/** @type {number} */ n) => g.getImageData(100 - (n >> 1), 75 - (n >> 1), n, n).data); assert.ok(got.hatch && Math.abs(got.hatch.gap - Number(gap)) < 1 && !!got.hatch.across === both, `${gap} ${both}: ${JSON.stringify(got)}`);
    }
    return 'ok';
  });

  test('op digitise P-2744: the words beside a box on a yellowed, grainy sheet are read on white paper, cut after them, and a hyphen before och stays', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const text = D.require('data/op-legend-text'); const c = document.createElement('canvas'); c.width = 900; c.height = 120; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); g.fillStyle = '#f0e6d2'; g.fillRect(0, 0, 900, 120); g.fillStyle = 'rgb(176,224,170)'; g.fillRect(60, 47, 58, 26); g.fillStyle = '#1d1d1d'; g.fillRect(132, 54, 90, 12);
    const p = g.getImageData(0, 0, 900, 120); let seed = 7; for (let i = 0; i < p.data.length; i += 4) { seed = (seed * 16807) % 2147483647; const n = (seed / 2147483647 - 0.5) * 30; for (let k = 0; k < 3; k++) p.data[i + k] += n; }
    const px = { rgba: p.data, width: 900, height: 120 }; const row = { colour: [176, 224, 170] }; const { box } = /** @type {any} */ (text.besideOf(px, [89, 60], row)); [60, 47, 118, 73].forEach((v, i) => assert.ok(Math.abs(box[i] - v) <= 3, 'the box: ' + box));
    let seen = /** @type {any} */ (null); const word = (/** @type {string} */ s, /** @type {number} */ x) => ({ text: s, confidence: 90, box: [x, 20, 60, 20], line: '1' });
    const said = await text.read(px, [89, 60], row, async (blob, how) => { seen = await createImageBitmap(blob); assert.ok(how.table, 'as one block'); return { words: [word('Ängs-', 30), word('och', 95), word('hagmark', 160)] }; }); assert.equal(said, 'Ängs- och hagmark');
    c.width = seen.width; c.height = seen.height; g.drawImage(seen, 0, 0); assert.ok(seen.width < 500, 'cut after the words: ' + seen.width); const d = g.getImageData(0, 0, seen.width, seen.height).data; let white = 0; for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 235) white++; assert.ok(white / (d.length / 4) > 0.5, 'white paper: ' + white / (d.length / 4));
    return 'ok';
  });

  test('op digitise P-1127: the size of a small area follows the map on the ground, and what is approved or left out is not counted', (assert) => {
    const areas = [[1, 100], [2, 400], [3, 90000], [4, 50, { out: true }], [5, 60, { as: ['x'] }], [6, 70, { out: true, swept: true }]].map(([n, area, more]) => Object.assign({ id: 'a' + n, area, as: [], out: false }, more));
    const entry = { width: WIDTH, height: HEIGHT, bounds: map.BOUNDS, areas }; const m2 = op.placeOf(entry).pixel ** 2; assert.equal(op.smallest(entry), 2000); assert.ok(op.smallest(Object.assign({}, entry, { width: WIDTH / 10, height: HEIGHT / 10 })) === 2000, 'whatever the resolution');
    const got = op.under(entry, 400.5 * m2, new Set(['x'])); assert.deepEqual(got.ids, ['a1', 'a2']); assert.ok(Math.abs(got.share - 500 / 90680) < 1e-9 && Math.abs(got.area - 500 * m2) < 1e-3); assert.deepEqual(op.sweptOf(entry, new Set(['x'])), ['a6']);
    return 'ok';
  });

  test('op digitise P-1127: the words beside a box of the legend are found, those of the next column and of the map are not', async (assert) => {
    const text = D.require('data/op-legend-text'); const [w, h] = [600, 120]; const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
    const fill = (/** @type {number[]} */ b, /** @type {(x: number, y: number) => number[]|null} */ of) => { for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) { const c = of(x, y); if (c) rgba.set(c, (y * w + x) * 4); } };
    fill([19, 19, 81, 45], () => [0, 0, 0]); fill([20, 20, 80, 44], () => [176, 240, 176]); fill([20, 70, 80, 94], (x, y) => ((x + y) % 12 < 2 ? [200, 30, 30] : null)); const p = { rgba, width: w, height: h };
    const plain = text.besideOf(p, [50, 32], { colour: [176, 240, 176] }); assert.deepEqual(plain.box, [20, 20, 80, 44]); assert.ok(plain.strip[0] >= 81 && plain.strip[0] <= 82 && plain.strip[1] >= 10 && plain.strip[3] <= 54, plain.strip.join());
    const hatched = text.besideOf(p, [50, 82], { colour: [200, 30, 30], hatch: { gap: 8.5 } }); assert.ok(hatched && Math.abs(hatched.box[0] - 20) < 8 && Math.abs(hatched.box[2] - 80) < 8 && hatched.box[1] > 60, JSON.stringify(hatched)); assert.equal(text.besideOf(p, [700, 10], { colour: [0, 0, 0] }), null);
    const word = (/** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ y, line = '1', confidence = 90) => ({ text: s, confidence, box: [x, y, 40, 20], line });
    assert.equal(text.headingOf([word('fritids-', 30, 0), word('Tät', 0, 0), word('bebyggelse', 0, 30, '2'), word('|', 75, 0), word('Karta', 400, 0)], 24), 'Tät fritidsbebyggelse'); assert.equal(text.headingOf([word('x', 0, 0, '1', 10)], 24), ''); assert.equal(text.headingOf([word('Sjön', 200, 0)], 24), '', 'what stands far away belongs to something else');
    return 'ok';
  });

  test('op digitise P-1127: the small boxes of a large map are read as finely as it is searched, each a colour and none a hatching of its neighbours', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets'); const work = D.require('data/plan-work'); const made = [];
    // Twelve boxes 23 pixels high, 16 apart, and a hatched one, on a sheet that is shown at 2048 pixels; to the right an area of each.
    const colour = (/** @type {number} */ i) => [[255, 220, 112], [208, 255, 208], [176, 240, 176], [208, 240, 255], [208, 208, 255], [255, 255, 176], [192, 255, 96], [255, 200, 160], [255, 176, 208], [160, 200, 240], [224, 176, 255], [240, 160, 120]][i];
    const slanted = (/** @type {number} */ x, /** @type {number} */ y) => ((x + y) % 14 < 3 ? [200, 30, 30] : [255, 255, 255]);
    const pixel = (/** @type {number} */ x, /** @type {number} */ y) => {
      if (x >= 40 && x < 100) { const i = Math.floor((y - 60) / 39); if (y >= 60 && i < 12 && (y - 60) % 39 < 23) return colour(i); if (y >= 600 && y < 690) return slanted(x, y); }
      if (x >= 600 && x < 4920 && y >= 60 && y < 660) { const i = Math.floor((x - 600) / 360); if ((x - 600) % 360 < 300) return y < 400 ? colour(i) : i < 2 ? slanted(x, y) : [255, 255, 255]; } return [255, 255, 255];
    };
    try {
      await D.ensure(['recipes', 'raster', 'draw']); const file = D.require('tests/fixtures/geotiff').file({ width: 5000, height: 760, strips: 40, geo: { res: 3.6, east: 560000, north: 6720000, epsg: 3006 }, pixel }, 'stor-karta.tif');
      const ds = await D.require('io/import').run(file, {}, null, 'Stor karta'); made.push(ds.id); const plan = await D.require('data/plan-new').create({ name: 'ÖP 1990', kommunkod: '1880', boundary: false }); made.push(plan.id);
      const [m] = op.maps((await datasets.list('all')).filter((d) => d.id === ds.id), work.normalize(null)); assert.ok(m.kept && m.width === 2048, `shown at ${m.width}`); const own = await op.fine(m); assert.equal(own.width, 5000, 'searched at'); const place = op.placeOf(own);
      const rows = []; for (let i = 0; i < 12; i++) { const at = place.toGround([70, 60 + 39 * i + 12]); const got = await op.pick(m, at); assert.ok(got.sure && !got.hatch && got.colour.every((v, k) => Math.abs(v - colour(i)[k]) <= 2), `box ${i}: ${JSON.stringify(got)}`); rows.push({ id: 'r' + i, colour: got.colour, at, heading: 'Rad ' + i, skip: false, tema: 'markochvattenanvandning', typ: 'Bostadsbebyggelse' }); }
      const at = place.toGround([70, 645]); const got = await op.pick(m, at); assert.ok(got.hatch && Math.abs(got.hatch.gap * own.width / m.width - 14 / Math.SQRT2) < 1.5, JSON.stringify(got)); rows.push({ id: 'h', colour: got.colour, hatch: got.hatch, at, heading: 'Streckad', skip: false, tema: 'markochvattenanvandning', typ: 'Bostadsbebyggelse' });
      await op.keepLegend(plan.id, m, rows); const entry = await op.find(plan.id, m); const by = new Map(); for (const a of entry.areas) by.set(a.row, (by.get(a.row) || 0) + 1);
      assert.deepEqual(rows.map((r) => by.get(r.id) || 0), [...Array(12).fill(1), 2], 'each colour its area, and the hatched ones');
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('op digitise: a map\'s pixels lie where the map has them, and nothing is in the plan before it is approved, as one step to undo', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets'); const edit = D.require('data/plan-edit'); const work = D.require('data/plan-work'); const made = [];
    try {
      await D.ensure(['recipes']);
      const ds = await map.raster('Karta från 1992'); made.push(ds.id); const plan = await D.require('data/plan-new').create({ name: 'ÖP 1992', kommunkod: '1880', boundary: false }); made.push(plan.id);
      const list = await datasets.list('all'); const [m] = op.maps(list.filter((d) => made.includes(d.id)), work.normalize(null)); assert.deepEqual([m.id, m.width, m.own], [ds.id, WIDTH, false]);
      const place = op.placeOf(m); const back = place.toPixel(place.toGround([300, 200])); assert.ok(Math.hypot(back[0] - 300, back[1] - 200) < 0.01, back.join());
      assert.ok(Math.abs(place.pixel - 8 * Math.cos(59.28 * Math.PI / 180)) < 0.02, 'metres to a pixel: ' + place.pixel);
      const got = await op.pick(m, place.toGround(LEGEND.work)); assert.ok(got.sure && got.colour.every((v, i) => Math.abs(v - COLOURS.work[i]) <= 1), JSON.stringify(got));
      let outside = ''; try { await op.pick(m, [10, 50]); } catch (err) { outside = err.message; } assert.equal(outside, t('opdigi.err.outside'));
      const says = { forest: ['Skogsbygd', 'markochvattenanvandning', 'Skogsbruk'], housing: ['Bostäder,  befintliga', 'markochvattenanvandning', 'Bostadsbebyggelse'], work: ['Arbetsområde', 'markochvattenanvandning', 'Verksamheter'] };
      const rows = legend().map((r) => Object.assign({}, r, { at: place.toGround(r.at) }, says[r.id] ? { heading: says[r.id][0], tema: says[r.id][1], typ: says[r.id][2] } : { heading: 'Vatten' }));
      await op.keepLegend(plan.id, m, rows.map((r) => (r.id === 'work' ? Object.assign({}, r, { typ: '' }) : r))); let untyped = ''; try { await op.find(plan.id, m); } catch (err) { untyped = err.message; } assert.equal(untyped, t('opdigi.err.untyped'));
      await op.keepLegend(plan.id, m, rows); await op.keepUncertainty(plan.id, m, 35); await op.keepFrame(plan.id, m, [[0, 500], [WIDTH, 0]].map(place.toGround)); const entry = await op.find(plan.id, m); assert.ok(entry.frame && entry.uncertainty === 35 && entry.small === null, 'kept when the areas are found, and nothing is lost of a map as large as its file');
      // A map whose original is not there is searched in a smaller picture, and that is told (P-1802).
      const large = Object.assign({}, m, { width: 2048, height: 1400, side: 9000 }); const scans = (small) => ({ scans: [{ raster: m.id, width: 1600, height: 1200, small }] });
      assert.deepEqual([op.reducedOf(null, large), op.reducedOf(null, Object.assign({}, large, { side: 2100 })), op.reducedOf(null, m), op.reducedOf(scans(true), m), op.reducedOf(scans(false), large)], [{ n: 2048 }, null, null, { n: 1600, sheet: true }, null]); assert.deepEqual(entry.areas.map((a) => a.row).sort(), ['forest', 'housing', 'housing', 'work']);
      const count = async () => (await datasets.allRows(plan.id)).length; assert.equal(await count(), 0, 'nothing yet');
      const forest = entry.areas.find((a) => a.row === 'forest'); const houses = entry.areas.filter((a) => a.row === 'housing');
      assert.ok(Math.abs(op.groundArea(entry, forest) / (96000 * place.pixel ** 2) - 1) < 0.03);
      const ids = await op.approve(plan.id, entry.key, houses.map((a) => a.id)); assert.equal(ids.length, 2);
      const cols = (await datasets.columns(plan.id)).map((c) => c.name); const now = (await datasets.allRows(plan.id)).map((r) => /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, r[i]]))));
      assert.deepEqual(now.map((r) => [r.tema, r.innehallstyp, r.precisering, JSON.parse(r.egenskaper).ursprungligRubrik, JSON.parse(r.egenskaper).lagesosakerhet]), Array(2).fill(['markochvattenanvandning', 'Bostadsbebyggelse', 'Bostäder, befintliga', 'Bostäder, befintliga', 35]));
      const corner = JSON.parse(now[0].geometri).coordinates[0].map((c) => place.toPixel(c)); isBox(assert, corner, BOXES.housing, 2, 'where the map has it');
      const notes = async () => op.entryOf(await work.read(plan.id), m); const states = async () => { const have = new Set((await datasets.allRows(plan.id)).map((r) => String(r[cols.indexOf('objektid')]))); return (await notes()).areas.map((a) => a.row + op.stateOf(a, have)).sort(); };
      assert.deepEqual(await states(), ['forest', 'housingok', 'housingok', 'work']);
      await op.leave(plan.id, entry.key, [forest.id], true); assert.deepEqual(await states(), ['forestout', 'housingok', 'housingok', 'work']);
      await edit.undo(plan.id); assert.deepEqual([await count(), await states()], [0, ['forestout', 'housing', 'housing', 'work']], 'one step');
      const stop = new AbortController(); const going = op.find(plan.id, m, { signal: stop.signal }); stop.abort(); let ended = ''; try { await going; } catch (err) { ended = err.name; } assert.equal(ended, 'AbortError');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  const made = {}; const { part, end } = journey('an older comprehensive plan digitised by its colours', test);
  const at = (px) => op.placeOf({ width: WIDTH, height: HEIGHT, bounds: map.BOUNDS }).toGround(px);
  /** The person opens a step when it is not open. */
  const step = async (p, id) => { const head = () => p.see(`[data-opdigi-step="${id}"] .dm-list-item`); await waitFor(head, 15000, 'the step ' + id); if (head().getAttribute('aria-expanded') !== 'true') await p.press(head, 'the step ' + id); };
  const look = async (p) => { const { handle } = await p.map(); const [[n, w], [s, e]] = map.BOUNDS; handle.view.fit(handle.ol.proj.transformExtent([w, s, e, n], 'EPSG:4326', handle.proj), { size: handle.map.getSize() }); };

  part('the map chosen, and the legend\'s colours pointed out with what they mean', async (assert, p, all) => {
    const ds = await map.raster('Karta från 1992'); const plan = await D.require('data/plan-new').create({ name: 'ÖP 1992', kommunkod: '1880', boundary: false }); all.made.push(ds.id, plan.id); made.plan = plan.id;
    await D.require('data/plan-edit').setFacts(plan.id, { digitaltUrsprung: false });
    await p.shell.reloadDatasets(); await p.open(plan.id); await p.map();
    await waitFor(() => p.see('[data-opdigi-step="papers"]'), 15000, 'the steps'); const section = () => p.see('[data-plan-digitise-fold]'); if (!section().open) { section().querySelector('summary').click(); await waitFor(() => section().open, 5000, 'the section opened'); } await step(p, 'papers');
    assert.equal(p.see('[data-opdigi-lacking]').getAttribute('data-opdigi-lacking'), 'original', 'what is left to say of the plan');
    await step(p, 'legend'); assert.equal(p.see('[data-opdigi-note="nomap"]').textContent, t('opdigi.nomap'));
    await step(p, 'sheet'); await p.choose('[data-opdigi="map"]', /1992/, 'the map'); await step(p, 'legend');
    await p.press('[data-opdigi-point]'); await waitFor(() => p.see('[data-planfind-hint]'), 15000, 'what to do'); await look(p);
    const ocr = await D.ensure(['ocr'], () => D.require('engines/ocr')); ocr.setEngine(async (/** @type {Blob} */ blob) => { assert.ok(blob.size > 0); return { text: '', confidence: 90, words: [{ text: 'Rubrik', confidence: 90, box: [20, 20, 60, 20], line: '1' }, { text: 'läst', confidence: 90, box: [90, 20, 40, 20], line: '1' }] }; });
    for (const [key, heading, what, typ] of [['water', 'Vatten', 'skip', ''], ['forest', 'Skogsbygd', 'markochvattenanvandning', 0], ['housing', 'Bostäder', 'markochvattenanvandning', /bostad/i], ['work', 'Arbetsområde', 'markochvattenanvandning', /verksamh/i]]) {
      await p.clickMap(at(LEGEND[key]));
      // P-1127: the heading read beside the box when it is asked for, and from then on for each new box; the person still writes over it.
      const field = () => p.see('[data-opdigi="heading"]'); if (key === 'forest') { await p.press('[data-opdigi-read]'); await waitFor(() => field().value === 'Rubrik läst', 15000, 'the heading read'); assert.equal(p.see('[data-opdigi-read-note]').textContent, t('opdigi.read.done')); }
      if (key === 'housing') await waitFor(() => field() && field().value === 'Rubrik läst', 15000, 'the next read by itself'); await p.write('[data-opdigi="heading"]', heading, 'the heading for ' + key);
      if (key === 'water') { await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara'); assert.equal(p.see('[data-opdigi="what"]').getAttribute('error'), t('opdigi.err.what'), 'a colour has to mean something'); }
      await p.choose('[data-opdigi="what"]', what);
      if (what !== 'skip') { const f = await waitFor(() => { const x = p.see('[data-opdigi="type"]'); return x && !x.hidden && (x.options || []).length > 3 ? x : null; }, 15000, 'the types'); await p.choose('[data-opdigi="type"]', typ || f.options.find((x) => x.value).value); }
      await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara'); await waitFor(() => p.all('[data-opdigi-row]').some((x) => x.textContent.includes(heading)), 15000, heading + ' in the legend');
    }
    ocr.setEngine(null); assert.equal(p.all('[data-opdigi-row]').length, 4); assert.ok(p.see('[data-plan-digitise-fold]').open, 'the section opened by hand stays open when the first step is taken');
    // The words of the heading give a proposal, which the person takes.
    await p.press(() => p.all('[data-opdigi-row]').find((x) => x.textContent.includes('Bostäder')).querySelector('[data-opdigi-edit]'), 'the housing again'); await p.until('[data-opdigi-hint="Bostadsbebyggelse"]', 'the proposal'); await p.write('[data-opdigi="heading"]', 'Skogsbygd'); await p.press('[data-opdigi-hint="Skogsbruk"]');
    await waitFor(() => p.see('[data-opdigi="type"]').value === 'Skogsbruk', 10000, 'the proposal taken'); await p.press(p.named(t('common.cancel'), '.dm-dialog-actions'), 'Avbryt');
    // The same colour again opens the row that has it.
    await p.clickMap(at([LEGEND.work[0] + 6, LEGEND.work[1]])); await waitFor(() => p.see('[data-opdigi="heading"]') && p.see('[data-opdigi="heading"]').value === 'Arbetsområde', 10000, 'the row that is there'); await p.press(p.named(t('common.cancel'), '.dm-dialog-actions'), 'Avbryt');
    // The map's own part marked out by two corners, so that nothing of the legend is searched.
    await p.press('[data-opdigi-frame]'); await waitFor(() => p.see('[data-planfind-hint]').textContent === t('opdigi.framing'), 10000, 'the first corner asked for'); await p.clickMap(at([20, 480])); await waitFor(() => p.see('[data-planfind-hint]').textContent === t('opdigi.framing.second'), 10000, 'the second corner asked for'); await p.clickMap(at([880, 20]));
    await waitFor(() => p.see('[data-opdigi-frameoff]'), 15000, 'the map marked out');
  });

  part('the areas gone through one at a time, and the two results told apart', async (assert, p) => {
    const work = D.require('data/plan-work'); const raster = op.entries(await work.read(made.plan))[0].raster; await work.write(made.plan, { scans: [{ dataset: 'bladet', kind: 'image', file: 'blad.jpg', raster, width: 1600, height: 1200, pairs: [], small: true }] });
    // G675: what is no number is told in its field, and neither kept nor searched by.
    await step(p, 'find'); const field = (/** @type {string} */ k) => p.see(`[data-opdigi="${k}"]`); await p.write('[data-opdigi="sure"]', 'abc'); assert.equal(field('sure').error, t('opdigi.err.number')); assert.ok(!op.entries(await work.read(made.plan))[0].uncertainty);
    await p.write('[data-opdigi="least"]', 'abc'); await p.press('[data-opdigi-run]'); assert.equal(field('least').error, t('opdigi.err.number')); assert.ok(!p.see('[data-opdigi-count]') && !op.entries(await work.read(made.plan))[0].day, 'nothing searched'); await p.write('[data-opdigi="least"]', '');
    await p.press('[data-opdigi-run]'); const count = () => (p.see('[data-opdigi-count]') || { textContent: '' }).textContent; const said = (left, ok, out) => waitFor(() => count() === t('planfind.count', { left, ok, out }), 20000, `${left} left, ${ok} approved, ${out} out; it says ${count()}`);
    await said(4, 0, 0); assert.equal(p.see('[data-opdigi-small]').textContent, t('planscan.small.read', { n: D.require('ui/i18n').formatNumber(1600) }), 'the reduced copy told'); await work.write(made.plan, { scans: [] }); assert.ok(p.see('[data-opdigi-one]').textContent.includes(t('planfind.one', { n: 1, all: 4 })));
    // P-1127: the small ones left out in one step, by their size on the ground, with their number told before, and all of them back.
    const smalls = () => p.see('[data-opdigi-small-count]').textContent; assert.ok(p.see('[data-opdigi-interpreted]').textContent === t('opdigi.find.interpreted'), 'that it is no legal plan'); assert.equal(field('small').value, D.require('ui/i18n').formatNumber(2000), 'by the map\'s size on the ground'); assert.ok(p.see('[data-opdigi-sweep]').hasAttribute('disabled'), 'nothing that small');
    await p.write('[data-opdigi="small"]', 'abc'); assert.equal(field('small').error, t('opdigi.err.number')); await p.write('[data-opdigi="small"]', '100000'); assert.ok(smalls().startsWith('1 yta') && smalls().includes('3 blir kvar'), smalls());
    await p.press('[data-opdigi-sweep]'); await said(3, 0, 1); assert.ok(D.require('data/op-review').describe(await work.read(made.plan), [], () => 'Kartan').includes(t('opdesc.small', { n: 1 })), 'told in the description');
    await p.press('[data-opdigi-unsweep]'); await said(4, 0, 0); assert.ok(!p.see('[data-opdigi-unsweep]') && !op.entries(await work.read(made.plan))[0].areas.some((a) => a.out || a.swept), 'as before');
    const { handle } = await p.map(); assert.equal(handle.map.getLayers().getArray().filter((l) => l.getSource && l.getSource() && l.getSource().getFeatures).flatMap((l) => l.getSource().getFeatures()).filter((f) => f.get('dmProposal')).length, 4, 'drawn over the plan');
    await p.drawnAgain(() => p.press('[data-opdigi-approve]'), 'the first'); await said(3, 1, 0);
    await p.press('[data-opdigi-leave]'); await said(2, 1, 1);
    // One chosen in the map: the small housing area within the work places.
    await p.press('[data-opdigi-choose]'); await p.clickMap(at([340, 370])); await waitFor(() => p.see('[data-opdigi-none]'), 10000, 'one chosen'); await p.drawnAgain(() => p.press('[data-opdigi-approve]'), 'the chosen one'); await said(1, 2, 1);
    const datasets = D.require('data/datasets'); const cols = (await datasets.columns(made.plan)).map((c) => c.name); const rows = (await datasets.allRows(made.plan)).map((r) => /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, r[i]]))));
    assert.ok(rows.length === 2 && rows[1].precisering === 'Bostäder', 'the chosen area is housing: ' + rows.map((r) => r.precisering).join());
    await step(p, 'result'); const text = (id) => p.see(`[data-opdigi-result="${id}"]`).textContent;
    assert.ok(text('platform').includes(t('opdigi.result.platform.note')) && text('material').includes(t('opdigi.result.material.note', { n: 2 })), 'the file, and the material that has the areas');
    assert.ok(p.see('[data-opdigi-unreviewed]'), 'the review is left');
    // A plan not said to be older has every area in the file: told where the file is described.
    assert.ok(!p.see('[data-opdigi-origin]')); const facts = async (/** @type {boolean} */ own) => { await D.require('data/plan-edit').setFacts(made.plan, { digitaltUrsprung: own }); await p.shell.reloadDatasets(); await waitFor(() => !!p.see('[data-opdigi-origin]') === own, 20000, 'the origin ' + own); }; await facts(true); await facts(false);
    await step(p, 'boundary'); assert.equal(p.see('[data-opdigi-step="boundary"]').getAttribute('data-state'), 'left'); await p.press('[data-opdigi-draw]'); await waitFor(() => p.see('.dm-plan-view[data-plan-drawing]'), 20000, 'the boundary being drawn');
    assert.equal(p.see('[data-plan-edit-target]').value, 'theme:plangeometri'); assert.deepEqual(p.asked, [], 'nothing fetched');
    // The plan's outline, corner by corner in the map.
    await look(p); for (const c of [[40, 40], [760, 40], [760, 440], [40, 440]]) await p.clickMap(at(c)); await p.drawnAgain(() => p.press('[data-plan-draw-finish]'), 'the plan geometry');
    await waitFor(() => p.see('[data-opdigi-step="boundary"]') && p.see('[data-opdigi-step="boundary"]').getAttribute('data-state') === 'done', 20000, 'the step of the plan geometry done');
  });

  part('the text taken in and linked to the areas, the digitising described, and the areas reviewed', async (assert, p, all) => {
    await p.press('[data-plan-edit="done"]').catch(() => {}); const md = ['# Bostäder', 'Husen byggdes på 1960-talet och kompletteras i lucktomterna.', '# Trafik', 'Vägen byggs om.'].join('\n\n');
    const doc = await D.require('io/import').runFiles([new File([md], 'op-1992.md', { type: 'text/markdown' })], { format: 'documents' }, 'Planens text'); all.made.push(doc.id); await p.shell.reloadDatasets(); await p.mode('hantera'); await p.open(made.plan); await p.map();
    const dialog = (name) => p.press(p.named(name, '.dm-dialog-actions'), name); const work = D.require('data/plan-work'); const text = D.require('data/op-text');
    await step(p, 'text'); await p.press('[data-opdigi-text-read]'); await p.until('[data-opdigi-sections="2"]', 'the sections'); await dialog(t('opdigi.text.take')); await waitFor(async () => (await text.sectionsOf(made.plan)).length === 2, 20000, 'the sections in the plan');
    await step(p, 'links'); await p.until('[data-opdigi-link="heading"]', 'the proposal', 20000); assert.ok(p.see('[data-opdigi-quote]').textContent.includes('1960-talet')); assert.ok(!(await text.sectionsOf(made.plan)).some((x) => x.ids.length), 'nothing linked yet');
    await p.press('[data-opdigi-links-approve]'); await waitFor(async () => (await text.sectionsOf(made.plan)).some((x) => x.rubrik === 'Bostäder' && x.ids.length === 1), 20000, 'the link'); await waitFor(() => p.see('[data-opdigi-note="links.none"]'), 20000, 'no more');
    // The AI's panel opens with the question written, and nothing is sent.
    p.shell.showInspector(); /* a sheet in a narrow window, open where the step is pressed */ await p.press('[data-opdigi-links-ai]'); await waitFor(() => p.see('[data-plan-ai] [data-ai-question]') && p.see('[data-plan-ai] [data-ai-question]').value === t('opdigi.links.brief'), 20000, 'the question ready'); assert.deepEqual(p.asked, [], 'nothing sent');
    // G684: it stands above in the inspector, which goes to it, with the question ready to be read on.
    const inView = (/** @type {string} */ when) => waitFor(() => { const q = p.see('[data-plan-ai] [data-ai-question]'); if (!q || !q.contains(document.activeElement)) return false; const [a, b] = [q, q.closest('.dm-right')].map((x) => x.getBoundingClientRect()); return a.top >= b.top - 1 && a.top < b.bottom; }, 10000, 'the question in view, with the focus, ' + when).catch((err) => { const q = p.see('[data-plan-ai] [data-ai-question]'); const at = /** @type {any} */ (document.activeElement); throw new Error(`${err.message}; it is at ${JSON.stringify([q, q && q.closest('.dm-right')].map((x) => { const r = x && x.getBoundingClientRect(); return r && [r.top, r.bottom].map(Math.round); }))}, and the focus on ${at && at.outerHTML.slice(0, 160)}`); });
    await inView('as it opens');
    // The inspector is built anew, as after nearly every answer: the step that was pressed is not taken back into view.
    const was = p.see('.dm-right [data-plan-ai]'); await D.require('api/bridge').disconnect(); await new Promise((r) => setTimeout(r, 300)); assert.ok(p.see('.dm-right [data-plan-ai]') === was, 'the same panel'); await inView('after a redraw');
    await step(p, 'describe'); await p.press('[data-opdigi-describe-write]'); await waitFor(() => p.see('[data-opdigi="how"]'), 10000, 'the description'); assert.ok(p.see('[data-opdigi="how"]').value.includes('Karta från 1992')); await dialog(t('common.save')); await p.until('[data-opdigi-how]', 'the description kept', 20000);
    await step(p, 'review'); const count = () => (p.see('[data-opdigi-reviewed]') || { textContent: '' }).textContent; const said = (ok, unsure) => waitFor(() => count() === t('opdigi.review.count', { ok, all: 2, unsure }), 20000, `${ok} right, ${unsure} unsure; it says ${count()}`);
    await said(0, 0); await p.press('[data-opdigi-review-ok]'); await said(1, 0); await p.press('[data-opdigi-review-unsure]'); await waitFor(() => p.see('[data-opdigi="why"]'), 10000, 'why'); await dialog(t('common.save')); assert.equal(p.see('[data-opdigi="why"]').getAttribute('error'), t('opdigi.review.err.why')); await p.write('[data-opdigi="why"]', 'Gränsen är otydlig'); await dialog(t('common.save')); await said(1, 1);
    assert.equal(p.see('[data-opdigi-step="review"]').getAttribute('data-state'), 'warn'); await p.press('[data-opdigi-showunsure]'); await p.press('[data-opdigi-review-ok]'); await said(2, 0); assert.equal(p.see('[data-opdigi-step="review"]').getAttribute('data-state'), 'done');
    await step(p, 'result'); assert.ok(!p.see('[data-opdigi-unreviewed]'), 'nothing left to review'); assert.ok((await work.read(made.plan)).found.some((f) => f.key === 'op-review'));
    // P-1127: the two results as files. The platform's has the plan geometry and none of the areas; the working material has both.
    const exporter = async () => { await p.press('[data-opdigi-export]'); return waitFor(() => p.all('dm-select').find((x) => x.getAttribute('label') === t('export.format') && x.value === 'plan-oversiktsplan'), 20000, 'the format chosen'); };
    await exporter(); p.saved.length = 0; await p.press('[data-course="export"]'); const file = await waitFor(() => p.saved.find((x) => /\.geojson$/.test(x.name)), 30000, 'the file for the platform'); const shapes = JSON.parse(await file.blob.text()).features.filter((/** @type {any} */ f) => f.properties['feature:typ'] === 'innehallOP');
    assert.equal(shapes.length, 1, 'the plan geometry alone'); assert.equal(shapes[0].properties.innehallstyp.varde, 'Plangeometri'); assert.ok(shapes[0].properties.geometri.position.coordinates.flat(9).length >= 10, 'with its corners');
    p.saved.length = 0; for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; await p.choose('dm-select[label="' + t('export.format') + '"]', 'gpkg', 'GeoPackage'); await p.press('[data-course="export"]'); const material = await waitFor(() => p.saved.find((x) => /\.gpkg$/.test(x.name)), 30000, 'the working material');
    const read = await D.require('io/import').run(new File([material.blob], 'arbetsmaterial.gpkg'), {}, null, 'Arbetsmaterialet'); all.made.push(read.id); assert.equal(read.rowCount, 3, 'the outline and the two areas'); assert.deepEqual(p.asked, [], 'nothing fetched');
    await p.shell.reloadDatasets(); await p.mode('hantera'); await p.open(made.plan); await p.map();
    // Only the file: the steps it needs.
    await step(p, 'papers'); await p.press('[data-opdigi-fileonly]'); await waitFor(() => p.all('[data-opdigi-step]').length === 5, 10000, 'the steps of the file');
  }, 120000);
  end();
})();
