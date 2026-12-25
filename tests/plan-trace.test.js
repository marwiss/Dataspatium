// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas of a plan map's sheet found by machine (P-1057, data/plan-trace), on made-up maps drawn here pixel by pixel with a known
 * answer: areas with and without colours, a yellowed sheet that lies askew with a scanner's grain, broken lines, dots and crosses, a
 * gap in a line, fine lines of a base map, and the lines of a page that a program has drawn. How far each outline lies from the answer
 * is measured in millimetres of paper; the limit is half the width of a broad line.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['recipes', 'bearbeta'], () => D.require('data/plan-trace'));
  const LIMIT = 0.5;

  /** A made-up plan map to draw on: areas of colour, lines, broken lines, dots, crosses and letters; places in millimetres of paper from the upper left corner. */
  function sheet(wmm, hmm, o = {}) {
    const mm = o.mm || 8; const [w, h] = [Math.round(wmm * mm), Math.round(hmm * mm)]; const rgba = new Uint8ClampedArray(w * h * 4); let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const c = Math.cos(o.turn || 0); const s = Math.sin(o.turn || 0);
    const at = (x, y) => { const [a, b] = [(x - wmm / 2) * mm, (y - hmm / 2) * mm]; return [w / 2 + a * c - b * s, h / 2 + a * s + b * c]; };
    const back = (u, v) => { const [a, b] = [u - w / 2, v - h / 2]; return [(a * c + b * s) / mm + wmm / 2, (-a * s + b * c) / mm + hmm / 2]; };
    const layer = new Float32Array(w * h * 3).fill(1);
    const put = (x, y, col) => { const i = Math.floor(x); const j = Math.floor(y); if (i >= 0 && j >= 0 && i < w && j < h) for (let k = 0; k < 3; k++) layer[(j * w + i) * 3 + k] = col[k] / 255; };
    const inside = (p, ring) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) on = !on; } return on; };
    const fill = (ring, col) => { const q = ring.map((p) => at(p[0], p[1])); const [x0, x1] = [Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0]))]; const [y0, y1] = [Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[1]))]; for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) if (inside(back(x + 0.5, y + 0.5), ring)) put(x, y, col); };
    const INK = [40, 38, 45];
    const line = (a, b, pen = 0.35, col = INK) => { const [p, q] = [at(a[0], a[1]), at(b[0], b[1])]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; const r = pen * mm / 2; for (let i = 0; i <= l * 2; i++) for (let k = -r; k <= r; k += 0.4) put(p[0] + (q[0] - p[0]) * i / l / 2 + n[0] * k, p[1] + (q[1] - p[1]) * i / l / 2 + n[1] * k, col); };
    const path = (ring, pen, col) => { for (let i = 0; i < ring.length; i++) line(ring[i], ring[(i + 1) % ring.length], pen, col); };
    /** A broken line: strokes and gaps, with dots in the gaps when asked. */
    const broken = (a, b, o2 = {}) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const [dash, gap] = [o2.dash || 4, o2.gap || 1.8]; const p = (k) => [a[0] + u[0] * k, a[1] + u[1] * k]; for (let k = o2.from || 0; k < l; k += dash + gap) { line(p(k), p(Math.min(l, k + dash)), o2.pen || 0.35); if (o2.dots && k + dash + gap / 2 < l) line(p(k + dash + gap / 2 - 0.15), p(k + dash + gap / 2 + 0.15), 0.35); } };
    const each = (ring, step, fn) => { const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]); for (let y = Math.min(...ys) + step / 2, r = 0; y < Math.max(...ys); y += step, r++) for (let x = Math.min(...xs) + (r % 2 ? step : step / 2); x < Math.max(...xs); x += step) if (inside([x, y], ring) && [[-1, 0], [1, 0], [0, -1], [0, 1]].every((d) => inside([x + d[0] * 1.2, y + d[1] * 1.2], ring))) fn(x, y); };
    const dots = (ring, step = 3) => each(ring, step, (x, y) => line([x - 0.15, y], [x + 0.15, y], 0.45)); const crosses = (ring, step = 5) => each(ring, step, (x, y) => { line([x - 1, y], [x + 1, y], 0.25); line([x, y - 1], [x, y + 1], 0.25); });
    /** Hatching: slanted lines at an even distance as far as the ring goes; deg from the horizontal. */
    const hatch = (ring, deg = 45, gap = 2, pen = 0.25, col = INK) => { const r = deg * Math.PI / 180; const [a, b] = [Math.sin(r), Math.cos(r)]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = back(i + 0.5, j + 0.5); const d = p[0] * a + p[1] * b; if (d - Math.floor(d / gap) * gap < pen && inside(p, ring)) put(i, j, col); } };
    /** Letters: strokes that hang together, as wide as high, or a single upright one. */
    const letters = (x, y, n = 3, tall = 3) => { for (let i = 0; i < n; i++) { const a = x + i * tall * 0.9; line([a, y], [a, y + tall], 0.4); if (i % 3 !== 1) { line([a, y], [a + tall * 0.5, y + 0.2], 0.4); line([a, y + tall / 2], [a + tall * 0.45, y + tall / 2], 0.4); } } };
    /** The picture as a scanner gives it: the paper's shade, yellowed and darker to one side, and its grain. */
    const picture = () => { for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const shade = o.aged ? [236 - 22 * x / w, 226 - 26 * x / w - 8 * y / h, 198 - 30 * x / w] : [255, 255, 255]; const g = o.grain ? (rnd() - 0.5) * o.grain : 0; for (let k = 0; k < 3; k++) rgba[i * 4 + k] = layer[i * 3 + k] * shade[k] + g; rgba[i * 4 + 3] = 255; } return { rgba, width: w, height: h, mm }; };
    return { mm, w, h, at, back, fill, line, path, broken, dots, crosses, hatch, letters, picture };
  }
  /** The facit: a plan of six areas, as rings in millimetres of paper. A park with a bent side, blocks with and without a colour, and a street round them. */
  const FACIT = {
    homes: { ring: [[30, 30], [90, 30], [90, 70], [30, 70]], col: [250, 222, 110] }, shops: { ring: [[90, 30], [140, 30], [140, 70], [90, 70]], col: [240, 160, 130] },
    street: { ring: [[30, 70], [170, 70], [170, 84], [30, 84]], col: null }, park: { ring: [[140, 30], [160, 30], [170, 50], [170, 70], [140, 70]], col: [170, 210, 140] },
    south: { ring: [[30, 84], [100, 84], [100, 130], [30, 130]], col: [250, 222, 110] }, works: { ring: [[100, 84], [170, 84], [170, 130], [100, 130]], col: [185, 190, 215] },
  };
  const OUTLINE = [[30, 30], [160, 30], [170, 50], [170, 130], [30, 130]];
  function planMap(o = {}) {
    const p = sheet(200, 160, o); for (const a of Object.values(FACIT)) if (a.col && !o.plain) p.fill(a.ring, a.col);
    p.dots([[30, 30], [90, 30], [90, 40], [30, 40]]); p.letters(50, 52, 2, 4); p.letters(110, 48, 1, 4); p.letters(150, 55, 4, 2.5); p.letters(60, 105, 2, 4); p.letters(128, 104, 1, 4); p.letters(75, 75.5, 8, 3);
    for (const a of Object.values(FACIT)) p.path(a.ring, o.pen || 0.35);
    p.path(OUTLINE, 0.8);
    // A house in a block, and what stands beside the plan.
    p.path([[42, 112], [47, 112], [47, 116], [42, 116]], 0.2); p.letters(20, 145, 20, 3); p.path([[8, 8], [192, 8], [192, 152], [8, 152]], 0.5);
    return p;
  }

  // ---- how far an outline is from the answer
  const off = (p, a, b) => { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2; const k = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0; return Math.hypot(p[0] - a[0] - k * (b[0] - a[0]), p[1] - a[1] - k * (b[1] - a[1])); };
  const from = (p, ring) => Math.min(...ring.map((a, i) => off(p, a, ring[(i + 1) % ring.length])));
  const along = (ring) => ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return [0, 0.25, 0.5, 0.75].map((k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); });
  const apart = (a, b) => Math.max(...along(a).map((p) => from(p, b)), ...along(b).map((p) => from(p, a)));
  /** The areas found, each beside its answer. @param {any} p the map drawn @param {Record<string, any>} facit */
  function measured(p, facit, o = {}) {
    const got = D.require('data/plan-trace').kernel().trace(Object.assign(p.picture(), o)); const rings = got.areas.map((a) => a.rings[0].map((q) => p.back(q[0], q[1]))); const by = {};
    for (const [name, f] of Object.entries(facit)) { let best = -1; let least = Infinity; rings.forEach((r, i) => { const d = apart(r, f.ring); if (d < least) { least = d; best = i; } }); by[name] = Object.assign({ off: Math.round(least * 100) / 100 }, got.areas[best]); }
    return { got, by, outline: got.boundary ? apart(got.boundary.rings[0].map((q) => p.back(q[0], q[1])), OUTLINE) : Infinity, text: JSON.stringify([got.areas.length, Object.entries(by).map(([k, x]) => [k, x.off, x.colour, x.seen, x.sign])]) };
  }
  const right = (assert, m) => { for (const [k, x] of Object.entries(m.by)) assert.ok(x.off <= LIMIT, k + ': ' + m.text); };

  test('plan map P-1057: areas with colours and a street without are found, with the plan\'s outline, and the frame, the letters and a house are none', async (assert) => {
    await load(); const m = measured(planMap(), FACIT); right(assert, m);
    assert.equal(m.got.areas.length, 6, m.text); assert.ok(m.outline <= LIMIT, 'the outline: ' + m.outline);
    assert.equal(m.by.street.colour, '', 'the street has the paper\'s'); assert.ok(m.by.homes.colour && m.by.homes.colour === m.by.south.colour, 'one colour, twice: ' + m.text);
    assert.ok(Object.values(m.by).every((x) => x.seen >= 0.98), 'every outline is drawn: ' + m.text);
    return 'ok';
  }, 60000);

  test('plan map P-1057: a yellowed sheet askew with grain, a sheet without colours, and only the colours', async (assert) => {
    await load();
    for (const o of [{ aged: true, turn: 0.03, grain: 24 }, { aged: true, turn: -0.08, grain: 30, mm: 6 }, { aged: true, plain: true, turn: -0.05, grain: 30 }]) { const m = measured(planMap(o), FACIT); right(assert, m); assert.equal(m.got.areas.length, 6, m.text); assert.ok(m.outline <= LIMIT, JSON.stringify(o) + m.outline); }
    const { street, ...coloured } = FACIT; const only = measured(planMap({ aged: true }), coloured, { lines: 'none' }); right(assert, only); assert.ok(street && only.got.areas.length === 5, only.text);
    return 'ok';
  }, 90000);

  test('plan map P-1057: broken lines divide, with dots and crosses told, a hole kept, and a short gap closed', async (assert) => {
    await load(); const YELLOW = [250, 222, 110]; const hole = [[110, 90], [130, 90], [130, 105], [110, 105]];
    const facit = { west: { ring: [[30, 30], [80, 30], [80, 120], [30, 120]] }, north: { ring: [[80, 30], [170, 30], [170, 75], [80, 75]] }, south: { ring: [[80, 75], [170, 75], [170, 120], [80, 120]] }, hole: { ring: hole } };
    for (const [o, dots] of [[{}, false], [{ aged: true, grain: 24, turn: 0.02 }, true]]) {
      const p = sheet(200, 150, o); const all = [[30, 30], [170, 30], [170, 120], [30, 120]]; p.fill(all, YELLOW); p.path(all, 0.8);
      p.broken([80, 30], [80, 120], { dots }); p.broken([80, 75], [170, 75], { dots, from: 1 }); p.crosses(facit.north.ring); p.dots(facit.west.ring); p.fill(hole, [170, 210, 140]); p.path(hole, 0.35); p.line([90, 112], [104, 112]); p.letters(140, 95, 2, 4);
      const m = measured(p, facit); right(assert, m);
      assert.deepEqual(['west', 'north', 'south', 'hole'].map((k) => m.by[k].sign), ['dots', 'crosses', '', ''], m.text); assert.equal(m.by.south.rings.length, 2, 'the hole is out of the area round it');
    }
    const p = sheet(200, 150); p.path([[30, 30], [170, 30], [170, 120], [30, 120]], 0.35); p.line([100, 30], [100, 74]); p.line([100, 75], [100, 120]);
    const m = measured(p, { west: { ring: [[30, 30], [100, 30], [100, 120], [30, 120]] } }); right(assert, m); assert.equal(m.got.areas.length, 2, m.text);
    return 'ok';
  }, 90000);

  test('plan map P-1220: hatched areas are whole, with and without a colour, and told as hatched; nothing is where there is none', async (assert) => {
    await load();
    for (const [o, gap, deg] of /** @type {Array<[any, number, number]>} */ ([[{}, 2, 45], [{ aged: true, grain: 24, turn: 0.03 }, 2, 45], [{ plain: true, mm: 5, grain: 20 }, 2, 45], [{}, 3, 20]])) {
      const p = planMap(o); p.hatch(FACIT.south.ring, deg, gap); p.hatch(FACIT.shops.ring, 180 - deg, gap); p.hatch(FACIT.street.ring, deg, gap);
      const m = measured(p, FACIT); for (const [k, x] of Object.entries(m.by)) assert.ok(x.off <= 0.65, k + ': ' + m.text); assert.equal(m.got.areas.length, 6, m.text);
      assert.deepEqual(Object.keys(FACIT).map((k) => m.by[k].sign), ['', 'hatch', 'hatch', '', 'hatch', ''], m.text);
      const { angle, gap: apartBy } = m.by.shops.hatch; assert.ok(Math.abs(angle - (180 - (180 - deg))) <= 4 && Math.abs(apartBy / p.mm - gap) < 0.2, JSON.stringify(m.by.shops.hatch));
    }
    const none = measured(planMap({ grain: 40, aged: true }), FACIT); assert.ok(none.got.areas.every((a) => !a.sign && !a.hatch), none.text);
    return 'ok';
  }, 90000);
  test('plan map P-1348: areas hatched both ways are whole, with both directions told and no dots made of where the lines cross', async (assert) => {
    await load(); const near = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d) <= 4; };
    for (const [o, gap, deg] of /** @type {Array<[any, number, number]>} */ ([[{}, 2, 45], [{ aged: true, grain: 24, turn: 0.03 }, 2, 45], [{ plain: true, mm: 5, grain: 20 }, 2, 45], [{}, 3, 0]])) {
      const p = planMap(o); for (const d of [deg, deg + 90]) p.hatch(FACIT.south.ring, d, gap); for (const d of [deg, deg + 60]) p.hatch(FACIT.shops.ring, d, gap);
      const m = measured(p, FACIT); for (const [k, x] of Object.entries(m.by)) assert.ok(x.off <= 0.9, k + ': ' + m.text); assert.equal(m.got.areas.length, 6, m.text);
      assert.deepEqual(Object.keys(FACIT).map((k) => m.by[k].sign), ['', 'hatch', '', '', 'hatch', ''], m.text);
      for (const [k, by] of /** @type {Array<[string, number]>} */ ([['south', 90], ['shops', 60]])) { const x = m.by[k].hatch; const want = [180 - deg, 180 - deg - by]; const text = k + ' ' + JSON.stringify([o, x]); assert.ok(x.across && Math.abs(x.gap / p.mm - gap) < 0.2 && Math.abs(x.across.gap / p.mm - gap) < 0.2, text); assert.ok(want.every((v) => near(x.angle - (o.turn || 0) * 57.3, v) || near(x.across.angle - (o.turn || 0) * 57.3, v)), text); }
    }
    return 'ok';
  }, 90000);
  test('plan map P-1348: what is hatched without a line of its own is an area as far as the slanted lines go, and the areas under it stay whole', async (assert) => {
    await load(); const inner = [[110, 92], [150, 92], [150, 120], [110, 120]]; const over = [[60, 45], [120, 45], [120, 62], [60, 62]];
    for (const [o, gap, deg = 45] of /** @type {Array<[any, number, number?]>} */ ([[{}, 2], [{ aged: true, grain: 24, turn: 0.03 }, 2], [{ plain: true, mm: 5, grain: 20 }, 2], [{}, 3, 20], [{}, 3, 12]])) {
      const p = planMap(o); p.hatch(inner, deg, gap); p.hatch(over, deg, gap); p.hatch(FACIT.street.ring, deg, gap); const m = measured(p, Object.assign({ inner: { ring: inner }, over: { ring: over } }, FACIT));
      for (const [k, x] of Object.entries(m.by)) assert.ok(x.off <= (k in FACIT ? 0.65 : deg < 45 ? 1.25 * gap : 1.5), k + ': ' + m.text); assert.equal(m.got.areas.length, 8, m.text);
      assert.ok(m.by.inner.rings[0].length <= 8, 'no teeth along the sides (P-1396): ' + m.by.inner.rings[0].length); assert.ok(m.by.inner.part && m.by.over.part && m.by.inner.sign === 'hatch' && !m.by.works.part && !m.by.works.sign, m.text); assert.ok(m.by.street.sign === 'hatch' && !m.by.street.part, 'an area hatched all over is told once: ' + m.text); assert.ok(m.outline <= 0.65, 'the outline is as before: ' + m.outline);
    }
    return 'ok';
  }, 90000);
  test('plan map P-1360: words and tables beside the plan are no hatching, however many their lines', async (assert) => {
    await load(); const p = planMap({ aged: true, grain: 24 }); for (let y = 88; y < 128; y += 5) p.letters(104, y, 18, 2.6); for (let y = 135; y < 150; y += 3) p.line([110, y], [150, y], 0.25); for (let x = 110; x <= 150; x += 8) p.line([x, 135], [x, 147], 0.25);
    const m = measured(p, FACIT); assert.ok(m.got.areas.every((a) => !a.hatch && a.sign !== 'hatch'), m.text); assert.ok(['homes', 'street', 'park'].every((k) => m.by[k].off <= LIMIT), m.text);
    return 'ok';
  }, 60000);

  test('plan map P-1057: the fine lines of a base map divide only when asked, and a boundary drawn twice is a band of its own', async (assert) => {
    await load(); const drawn = () => { const p = planMap(); for (let i = 0; i < 9; i++) p.line([30 + i * 17, 20], [33 + i * 17, 140], 0.15); return p; };
    const wide = measured(drawn(), FACIT, { lines: 'wide' }); right(assert, wide); assert.equal(wide.got.areas.length, 6, wide.text);
    assert.ok(measured(drawn(), FACIT).got.areas.length > 20, 'each line divides');
    const p = sheet(200, 150, { aged: true }); const inner = [[33, 33], [167, 33], [167, 117], [33, 117]]; p.fill(inner, [222, 184, 120]); p.path(inner, 0.35); const outer = [[30, 30], [170, 30], [170, 120], [30, 120]]; p.path(outer, 0.8);
    const twice = measured(p, { inner: { ring: inner }, band: { ring: outer } }); right(assert, twice); assert.equal(twice.by.band.rings.length, 2, twice.text); assert.ok(twice.got.boundary && twice.got.boundary.parts === 2, 'the outline is the outer one');
    return 'ok';
  }, 90000);

  /** A sheet coloured by hand on a map without colour: six blocks with uneven edges and no outline, and streets between them that run on out over the map. */
  function handColoured() {
    const p = sheet(220, 170, { aged: true }); const uneven = (ring) => { const out = []; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d < l; d += 1) { const off = 0.35 * Math.sin(d * 1.9 + i); out.push([a[0] + (b[0] - a[0]) * d / l - (b[1] - a[1]) / l * off, a[1] + (b[1] - a[1]) * d / l + (b[0] - a[0]) / l * off]); } }); return out; };
    const blocks = [[40, 35, 82, 80], [90, 35, 132, 80], [140, 35, 180, 80], [40, 88, 82, 135], [90, 88, 132, 135], [140, 88, 180, 135]].map(([x, y, u, v]) => [[x, y], [u, y], [u, v], [x, v]]);
    blocks.forEach((b, i) => p.fill(uneven(b), i % 2 ? [236, 205, 150] : [205, 222, 170]));
    for (const x of [82, 90, 132, 140]) { p.line([x, 8], [x, 34], 0.15); p.line([x, 136], [x, 162], 0.15); } for (const y of [80, 88]) { p.line([8, y], [39, y], 0.15); p.line([181, y], [212, y], 0.15); }
    return { p, blocks };
  }
  test('plan map P-1218: blocks coloured by hand on a map without colour get one outline across their streets, and few corners', async (assert) => {
    await load(); const { p, blocks } = handColoured(); const whole = [[40, 35], [180, 35], [180, 135], [40, 135]];
    for (const lines of ['all', 'none']) {
      const m = measured(p, Object.fromEntries(blocks.map((b, i) => ['b' + i, { ring: b }])), { lines }); assert.ok(Object.values(m.by).every((x) => x.off <= 1), lines + ': ' + m.text);
      const ring = m.got.boundary && m.got.boundary.rings[0]; assert.ok(ring, lines + ': an outline'); const text = lines + ': ' + JSON.stringify([ring.length, m.got.boundary.rings.length, Object.values(m.by).map((x) => x.rings[0].length)]);
      const size = Math.abs(ring.reduce((s, q, i) => { const [a, b] = [p.back(q[0], q[1]), p.back(...(/** @type {[number, number]} */ (ring[(i + 1) % ring.length])))]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2); const off = apart(ring.map((q) => p.back(q[0], q[1])), whole);
      assert.ok(Math.abs(size - 14000) < 700 && off <= 6, text + ' size ' + size + ' off ' + off); assert.equal(m.got.boundary.rings.length, 1, 'the streets are no holes: ' + text);
      assert.ok(Object.values(m.by).every((x) => x.rings[0].length <= 16), 'few corners: ' + text);
    }
    return 'ok';
  }, 90000);

  test('plan map P-1218: an outline drawn in a broader line is the plan\'s, though much within has no colour', async (assert) => {
    await load(); const p = sheet(240, 190); const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n]]; const outer = ring(17, 17, 223, 173);
    p.fill(ring(20, 20, 140, 170), [222, 184, 120]); p.path(ring(20, 20, 140, 170), 0.5); p.path(ring(140, 20, 220, 170), 0.5); p.path(outer, 1);
    const m = measured(p, { block: { ring: ring(20, 20, 140, 170) }, street: { ring: ring(140, 20, 220, 170) } }); right(assert, m);
    assert.ok(m.got.boundary && apart(m.got.boundary.rings[0].map((q) => p.back(q[0], q[1])), outer) <= LIMIT, 'round the street too: ' + m.text);
    return 'ok';
  }, 60000);

  test('plan map P-1057: neighbours share their line point for point, and joined it falls away', async (assert) => {
    await load(); const { got } = measured(planMap({ aged: true, turn: 0.03, grain: 24 }), FACIT); const joined = D.require('data/plan-proposals').joined;
    const size = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const whole = joined(got.areas.map((a) => a.rings)); assert.deepEqual([whole.length, whole[0].length], [1, 1], 'all six are one without a hole');
    assert.ok(Math.abs(size(whole[0][0]) - got.areas.reduce((s, a) => s + size(a.rings[0]), 0)) < 1, 'as large as they are together'); assert.ok(Math.abs(size(whole[0][0]) - size(got.boundary.rings[0])) < 1, 'and as the outline');
    const square = (x, y) => [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]]; assert.deepEqual([joined([square(0, 0), square(1, 1)]).length, joined([square(0, 0), square(3, 0)]).length], [2, 2], 'a corner touched or a gap is no line shared');
    const ring = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]].map(([x, y]) => square(x, y)); const around = joined(ring); assert.deepEqual([around.length, around[0].length], [1, 2], 'round a hole');
    return 'ok';
  }, 60000);

  test('plan map P-1057: found in a worker that can be stopped; a page\'s own lines give the exact corners, and an empty sheet nothing', async (assert) => {
    const trace = await load(); const p = planMap({ mm: 5 }); const pic = p.picture(); const segments = Object.values(FACIT).flatMap((a) => a.ring.map((q, i) => p.at(q[0], q[1]).concat(p.at(...(/** @type {[number, number]} */ (a.ring[(i + 1) % a.ring.length]))))));
    const got = await trace.run(Object.assign({}, pic, { rgba: pic.rgba.slice(), segments })); assert.equal(got.areas.length, 6);
    for (const k of ['homes', 'shops', 'south', 'works', 'street']) assert.ok(Math.min(...got.areas.map((a) => apart(a.rings[0].map((q) => p.back(q[0], q[1])), FACIT[k].ring))) < 0.01, k + ' to the hundredth of a millimetre');
    const stop = new AbortController(); stop.abort(); let why = ''; await trace.run(Object.assign({}, pic, { rgba: pic.rgba.slice() }), stop.signal).catch((err) => { why = err.name; }); assert.equal(why, 'AbortError');
    const blank = new Uint8ClampedArray(300 * 200 * 4).fill(250); const none = trace.kernel().trace({ rgba: blank, width: 300, height: 200 }); assert.deepEqual([none.areas.length, none.boundary], [0, null]);
    return 'ok';
  }, 60000);
})();
