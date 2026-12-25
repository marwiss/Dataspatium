// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a detailed plan's map symbols after BFS 2020:6 (B-90, PLAN 19): the boundaries with their hierarchy (data/plan-geometry),
 * the line types, patterns and blocks drawn by one function for the map and the list (viz/plan-symbols), and the designations
 * placed all or none with leader lines (viz/plan-labels, B-85, B-85.1), and a comprehensive plan's symbols and legend groups
 * (viz/op-symbols, B-95). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const pg = D.require('data/plan-geometry');
  const symbols = D.require('viz/plan-symbols');
  const labels = D.require('viz/plan-labels');
  const t = D.require('ui/i18n').t;
  /** A test of the plan map's paper colours, run in the light theme whatever the system's (the dark theme turns them, B-118). */
  const inLight = (fn) => async (assert) => { const ui = D.require('ui/theme'); const kept = ui.get(); ui.set('light'); try { return await fn(assert); } finally { ui.set(kept); } };
  const sq = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
  /** The fixture Kv Väktaren in metres: the plan, two uses, a property area and a secondary area that shares three of its edges. */
  const fixture = () => [
    { id: 'dp', kind: 'plan', rings: sq(0, 0, 100, 100) },
    { id: 'j1', kind: 'use', block: { big: 'J' }, rings: sq(0, 0, 50, 100) },
    { id: 'j2', kind: 'use', block: { big: 'J' }, rings: sq(50, 0, 100, 100) },
    { id: 'e1', kind: 'prop', block: { rows: ['e₁'] }, rings: sq(10, 10, 40, 40) },
    { id: 'n1', kind: 'sec', block: { rows: ['n₁'] }, rings: sq(10, 10, 25, 40) },
  ];

  test('plan symbols: a lower boundary is not drawn where a higher one lies, and the two property boundaries have their own line (BFS 2020:6 3.1–3.4)', async (assert) => {
    const b = pg.boundaries(fixture());
    const m = (k) => Math.round(b.length[k]);
    assert.equal(m('plan'), 400, 'the plan boundary hides the uses\' outer edges');
    assert.equal(m('use'), 100, 'the use boundary between J and J');
    assert.equal(m('both'), 60, 'egenskapsgräns and sekundär egenskapsgräns together');
    assert.equal(m('prop'), 60, 'egenskapsgräns alone');
    assert.equal(m('sec'), 30, 'sekundär egenskapsgräns alone');
    assert.deepEqual(b.types, ['plan', 'use', 'prop', 'sec', 'both'], 'the types in the order of the hierarchy');
    assert.equal(pg.typeOf(pg.BIT.use | pg.BIT.prop | pg.BIT.sec), 'use', 'a use boundary hides both property boundaries');
    assert.equal(pg.typeOf(pg.BIT.plan | pg.BIT.use), 'plan');
    // A T-junction becomes a shared vertex, so that a neighbour's corner on an edge is not drawn twice.
    const t = [{ rings: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] }, { rings: [[[10, 5], [20, 5], [20, 15], [10, 15], [10, 5]]] }];
    assert.equal(pg.node(t), 2, 'the neighbour\'s corners put into the edge');
  });

  test('plan symbols: a vertex snapped onto a neighbour\'s edge goes into the neighbour, once, in order along the edge', async (assert) => {
    const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    assert.equal(pg.insertOnEdges(ring, [[10, 5], [20, 5], [10, 10], [10.0000001, 9.9999999]]), 1, 'only the point on an edge, not one at a vertex or off it');
    assert.deepEqual(ring, [[0, 0], [10, 0], [10, 5], [10, 10], [0, 10], [0, 0]], 'between the edge\'s ends');
    assert.equal(pg.insertOnEdges(ring, [[10, 5]]), 0, 'not twice');
    const line = [[0, 0], [10, 0]];
    assert.equal(pg.insertOnEdges(line, [[7, 0], [3, 0.0005]]), 2, 'two on one edge, within the tolerance');
    assert.deepEqual(line.map((p) => p[0]), [0, 3, 7, 10], 'in order along it');
    assert.equal(pg.insertOnEdges([[0, 0], [10, 0]], [[5, 0.01]]), 0, 'too far off');
  });

  test('plan symbols: the plan\'s rows as areas with patterns, indices below the line, and no dash for a provision without a designation', async (assert) => {
    const g = (type, coordinates) => JSON.stringify({ type, coordinates });
    const rows = [
      { objektid: 'a', objekttyp: 'anvandning', beteckning: 'GATA1', geometri: g('Polygon', sq(0, 0, 1, 1)) },
      { objektid: 'b', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad.', geometri: g('Polygon', sq(0, 0, 1, 1)) },
      { objektid: 'c', objekttyp: 'egenskap', beteckning: 'e1', egenskaper: JSON.stringify({ sekundarEgenskapsgrans: true }), geometri: g('MultiPolygon', [sq(0, 0, 1, 1), sq(2, 2, 3, 3)]) },
      { objektid: 'd', objekttyp: 'egenskap', beteckning: '', formulering: 'Utfart får inte finnas.', geometri: g('LineString', [[0, 0], [1, 1]]) },
      { objektid: 'e', objekttyp: 'egenskap', beteckning: '', formulering: 'Största byggnadsarea är 200 m².', geometri: g('Polygon', sq(0, 0, 1, 1)) },
      { objektid: 'f', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får endast förses med komplementbyggnad.', geometri: g('Polygon', sq(0, 0, 1, 1)) },
      { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', overkant: 12, geometri: g('Polygon', sq(0, 0, 1, 1)) },
    ];
    const f = pg.featuresOf(rows, (p) => [p[0] * 100, p[1] * 100]);
    const area = (id) => f.areas.find((a) => a.id === id);
    assert.deepEqual(area('a').block, { big: 'GATA₁' }, 'the index below the line');
    assert.equal(area('b').symbol, 'prick', 'prickmark');
    assert.equal(area('f').symbol, 'kors', 'korsmark');
    assert.equal(area('b').block, null, 'a pattern is the designation');
    assert.equal(area('e').block, null, 'no dash for a provision without a designation');
    assert.equal(f.areas.filter((a) => a.id === 'c').length, 2, 'each part of a multipolygon an area');
    assert.equal(area('c').kind, 'sec', 'a secondary property boundary');
    assert.deepEqual(area('h').block, { rows: ['h₁'], height: '+12,0' }, 'the height for its romb');
    assert.equal(f.lines.length, 1, 'the line of a provision');
    assert.equal(f.lines[0].symbol, 'utfart', 'utfart får inte finnas');
    assert.deepEqual(area('a').rings[0][2], [100, 100], 'in the map\'s grid, to the millimetre');
  });

  test('plan symbols: uses on one geometry are one area BD in the first use\'s colour, a use limited in height in parentheses (BFS 2020:6 2.5, 3.5)', async (assert) => {
    const g = (coordinates) => JSON.stringify({ type: 'Polygon', coordinates });
    const d = (x0, y0, x1, y1) => sq(15 + x0 / 10000, 59 + y0 / 10000, 15 + x1 / 10000, 59 + y1 / 10000);
    const rows = [
      { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: g(d(0, 0, 5, 10)) },
      // The same geometry written another way is the same area.
      { objektid: 'd', objekttyp: 'anvandning', beteckning: 'D', formulering: 'Vård', geometri: JSON.stringify({ coordinates: d(0, 0, 5, 10), type: 'Polygon' }) },
      { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA1', formulering: 'Gata', overkant: 5, geometri: g(d(5, 0, 10, 10)) },
      { objektid: 'c', objekttyp: 'anvandning', beteckning: 'C', formulering: 'Centrum', underkant: 5, geometri: g(d(5, 0, 10, 10)) },
      { objektid: 'e', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m².', geometri: g(d(1, 1, 4, 9)) },
    ];
    const f = pg.featuresOf(rows, (p) => [p[0] * 100000, p[1] * 100000]);
    const uses = f.areas.filter((a) => a.kind === 'use');
    assert.deepEqual(uses.map((a) => [a.id, a.rows.map((r) => r.objektid).join(''), a.code]), [['b', 'bd', 'BD'], ['g', 'gc', '(C)(GATA₁)']], 'one area per geometry, its designations together in alphabetical order');
    assert.deepEqual(uses[0].block, { big: 'BD' });
    assert.deepEqual(pg.labelBlocks(f.areas).map((b) => b.block.big || b.block.rows.join(' ')), ['BD', '(C)(GATA₁)'], 'the property designation in its use\'s block');
    assert.deepEqual(pg.areaRows(rows, rows[1]).map((r) => r.objektid), ['b', 'd'], 'the rows of D\'s area');
    assert.deepEqual(pg.areaRows(rows, rows[4]).map((r) => r.objektid), ['e'], 'a property provision alone');
    assert.deepEqual(pg.usesOf(rows, rows[4]).map((r) => r.objektid), ['b', 'd'], 'e1 lies in B and D');
    assert.ok(!pg.heightsMeet(rows[2], rows[3]) && pg.heightsMeet(rows[0], rows[2]), 'GATA up to +5 and C from +5 do not meet');
    // The list of provisions: e1 linked to B only says that it applies to B of BD.
    const provisions = D.require('ui/bearbeta/plan-provisions');
    const linked = rows.map((r) => (r.objektid === 'e' ? Object.assign({}, r, { egenskaper: JSON.stringify({ reglerarAnvandningsbestammelse: ['B'] }) }) : r));
    assert.deepEqual(pg.partOf(linked, linked[4]).map((r) => r.objektid), ['b'], 'the link compared without case');
    const el = provisions.create({ rows: linked });
    document.body.appendChild(el);
    try {
      const part = el.querySelector('[data-plan-provision-part]');
      assert.ok(part && part.getAttribute('data-plan-provision-part') === 'B' && part.textContent.includes(t('plan.dp.applies.part', { uses: 'B' })), 'gäller B: ' + (part && part.textContent));
    } finally { el.remove(); }
    const whole = provisions.create({ rows: rows.map((r) => (r.objektid === 'e' ? Object.assign({}, r, { egenskaper: JSON.stringify({ reglerarAnvandningsbestammelse: ['b', 'd'] }) }) : r)) });
    assert.ok(!whole.querySelector('[data-plan-provision-part]'), 'nothing said when it applies to the whole area');
  });

  test('plan symbols: a tile the browser cannot give is made once more, and then the pattern is a plain colour, so that the map goes on (P-1673)', (assert) => {
    const { tileFill, tiles } = D.require('viz/pattern-tiles'); let drawn = 0; let asked = 0; const draw = () => { drawn++; };
    const lost = (/** @type {number} */ times) => ({ createPattern: () => { if (++asked <= times) throw new DOMException('lost', 'InvalidStateError'); return 'pattern'; } });
    assert.equal(tileFill(lost(0), 'prov', 8, draw, 'grey'), 'pattern'); assert.equal(tileFill(lost(0), 'prov', 8, draw, 'grey'), 'pattern'); assert.equal(drawn, 1, 'one tile for all');
    asked = 0; assert.equal(tileFill(lost(1), 'prov', 8, draw, 'grey'), 'pattern'); assert.equal(drawn, 2, 'made once more');
    asked = 0; assert.equal(tileFill(lost(9), 'prov', 8, draw, 'grey'), 'grey'); assert.ok(!tiles.has('prov'), 'and not kept');
    const none = { createPattern() { throw new DOMException('lost', 'InvalidStateError'); } };
    assert.equal(typeof symbols.pattern(/** @type {any} */ (none), 'prick', 1), 'string'); assert.equal(D.require('viz/op-symbols').pattern(/** @type {any} */ (none), 'fwd', '#102030', 1), 'rgba(16,32,48,0.35)');
  });

  test('plan symbols: the list\'s swatch is drawn by the map\'s own function, pixel for pixel', inLight(async (assert) => {
    const p = Math.min(3, globalThis.devicePixelRatio || 1);
    for (const d of symbols.LINE_TYPES) {
      const sw = symbols.lineSwatch(d.id);
      const c = document.createElement('canvas'); c.width = sw.width; c.height = sw.height;
      d.draw(/** @type {any} */ (c.getContext('2d')), [[2 * p, 7 * p], [(56 - 2) * p, 7 * p]], p);
      const a = sw.getContext('2d').getImageData(0, 0, sw.width, sw.height).data;
      const b = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let diff = 0; let ink = 0;
      for (let i = 3; i < a.length; i += 4) { if (a[i] !== b[i]) diff++; if (a[i] > 0) ink++; }
      assert.equal(diff, 0, d.id + ': the same pixels');
      assert.ok(ink > 20, d.id + ': ink drawn');
    }
    // The patterns differ from each other, and each draws something.
    // The swatch is paper with ink: the pattern's dark pixels.
    const dark = (cv) => { const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0 && px[i] < 200) n++; return n; };
    const counts = ['prick', 'kors', 'ring'].map((k) => dark(symbols.patternSwatch(k)));
    assert.ok(counts.every((n) => n > 10) && new Set(counts).size === 3, 'three patterns: ' + counts.join(', '));
  }));

  test('plan symbols: the section Planbestämmelser lists the provisions as on a paper plan map, every heading and category folding', async (assert) => {
    const provisions = D.require('ui/bearbeta/plan-provisions');
    const g = (coordinates) => JSON.stringify({ type: 'Polygon', coordinates });
    // In degrees near Örebro: the plan, B and GATA, prickmark, e1 under its category, a provision without a designation, and the time.
    const d = (x0, y0, x1, y1) => sq(15 + x0 / 10000, 59 + y0 / 10000, 15 + x1 / 10000, 59 + y1 / 10000);
    const rows = [
      { objektid: 'p', objekttyp: 'planomrade', geometri: g(d(0, 0, 10, 10)) },
      { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: g(d(0, 0, 5, 10)) },
      { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: g(d(5, 0, 10, 10)) },
      { objektid: 'x', objekttyp: 'egenskap', beteckning: '', formulering: 'Marken får inte förses med byggnad.', kategori: 'Begränsning av markens utnyttjande', anvandningsform: 'Kvartersmark', geometri: g(d(0, 0, 1, 10)) },
      { objektid: 'e', objekttyp: 'egenskap', beteckning: 'e1', formulering: 'Största byggnadsarea är 200 m².', kategori: 'Bebyggandets omfattning', anvandningsform: 'Kvartersmark', geometri: g(d(1, 1, 4, 9)) },
      { objektid: 'n', objekttyp: 'egenskap', beteckning: '', formulering: 'Byggnader ska placeras minst 4 meter från fastighetsgräns.', kategori: 'Placering', anvandningsform: 'Kvartersmark', geometri: g(d(1, 1, 4, 9)) },
      { objektid: 't', objekttyp: 'administrativ', beteckning: '', formulering: 'Genomförandetiden är 5 år från det datum planen vinner laga kraft.', kategori: 'Genomförandetid', geometri: g(d(0, 0, 10, 10)) },
    ];
    const picked = [];
    const el = provisions.create({ rows, pick: (rs) => picked.push(...rs) });
    document.body.appendChild(el);
    try {
      const parts = Array.from(el.querySelectorAll('[data-plan-provisions-part]')).map((x) => x.getAttribute('data-plan-provisions-part'));
      assert.deepEqual(parts.filter((x) => !x.includes(':')), ['lines', 'use.allman', 'use.kvarter', 'prop.kvarter', 'time'], 'the headings in the order of BFS 2020:6, Genomförandetid last');
      assert.ok(el.textContent.includes(t('plan.provisions.lead')) && el.textContent.includes(t('plan.provisions.lead.all')), 'the standard sentences, with the one for provisions without a designation');
      const lines = Array.from(el.querySelectorAll('[data-plan-provisions-part="lines"] [data-plan-line]')).map((c) => c.getAttribute('data-plan-line'));
      assert.deepEqual(lines, ['plan', 'use', 'prop'], 'only the boundaries the plan has');
      const cats = Array.from(el.querySelectorAll('[data-plan-provisions-part="prop.kvarter"] dm-collapsible[data-level="2"]')).map((c) => c.getAttribute('heading'));
      assert.deepEqual(cats.sort(), ['Bebyggandets omfattning', 'Begränsning av markens utnyttjande', 'Placering'], 'the categories, each folding');
      assert.ok(el.querySelector('[data-plan-pattern="prick"]'), 'prickmark as a pattern');
      assert.ok(!/(^|\s)[–-](\s|$)/.test(el.textContent), 'no dash for a provision without a designation');
      // Every heading folds, and the fold is kept for the next drawing.
      const head = /** @type {any} */ (el.querySelector('[data-plan-provisions-part="use.allman"]'));
      head.querySelector('summary').click();
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(!head.open, 'folded');
      const again = provisions.create({ rows });
      document.body.appendChild(again);
      assert.ok(!(/** @type {any} */ (again.querySelector('[data-plan-provisions-part="use.allman"]'))).open, 'still folded when drawn again');
      /** @type {any} */ (again.querySelector('[data-plan-provisions-part="use.allman"] summary')).click();
      await new Promise((r) => setTimeout(r, 50));
      again.remove();
      /** @type {HTMLElement} */ (el.querySelector('[data-plan-provisions-part="use.kvarter"] .dm-plan-provision')).click();
      assert.ok(picked.length === 1 && picked[0].objektid === 'b', 'a provision chooses its areas');
    } finally { el.remove(); }
  });

  test('plan symbols: a designation in the legend keeps the legend\'s size whatever A+ is, and its box grows with its text', async (assert) => {
    const kept = symbols.getTextScale();
    try {
      symbols.setTextScale(symbols.TEXT_STEPS[0]);
      const small = symbols.useSwatch('#ffffce', 'NATUR');
      symbols.setTextScale(symbols.TEXT_STEPS[symbols.TEXT_STEPS.length - 1]);
      const large = symbols.useSwatch('#ffffce', 'NATUR');
      assert.equal(large.style.width, small.style.width, 'the same width at the smallest and the largest map size');
      assert.equal(symbols.getTextScale(), symbols.TEXT_STEPS[symbols.TEXT_STEPS.length - 1], 'the map\'s size is kept');
      const inner = symbols.useSwatch('#ffffce', 'GATA');
      assert.ok(parseFloat(inner.style.width) >= 56, 'never narrower than before');
    } finally { symbols.setTextScale(kept); }
    return 'ok';
  });

  test('plan symbols: designations all or none, inside their areas or moved out with a leader line, and none when they do not fit', async (assert) => {
    const blocks = pg.labelBlocks(fixture().concat([{ id: 'e2', kind: 'prop', block: { rows: ['e₂'], height: '+12,0' }, rings: sq(55, 10, 95, 90) }]));
    const j2 = blocks.find((b) => b.id === 'j2');
    assert.ok(j2.ids.includes('e2') && j2.block.height === '+12,0', 'a property area at the use\'s pole is written in its block');
    const many = pg.labelBlocks([{ id: 'u', kind: 'use', block: { big: 'B' }, rings: sq(0, 0, 100, 100) }].concat(['p₂', 'h₂', 'e₁₀', 'p₁', 'e₂', 'h₁', 'h₂'].map((code, i) => ({ id: 'q' + i, kind: 'prop', block: { rows: [code] }, rings: sq(0, 0, 100, 100) }))));
    assert.deepEqual(many[0].block.rows, ['e₂ e₁₀ h₁ h₂ p₁', 'p₂'], 'in the order of letters and indices, each once, five to a line');
    // At 4 px a metre everything fits; at 0.2 px a metre the blocks cannot be read.
    const at = (scale) => labels.candidates(blocks, (c) => [20 + c[0] * scale, 20 + (100 - c[1]) * scale], { w: 40 + 100 * scale, h: 40 + 100 * scale });
    const big = labels.place(at(4), { w: 440, h: 440 });
    assert.ok(big.ok && big.placed.length === blocks.length, 'every block placed: ' + big.placed.length);
    const small = labels.place(at(0.2), { w: 60, h: 60 });
    assert.ok(!small.ok && small.placed.length === 0, 'none placed when one cannot be: ' + small.reason);
    // A narrow area's block is moved out a little with a leader line from the area.
    const narrow = [{ id: 'u', ids: ['u'], block: { rows: ['u₁'] }, rings: sq(50, 0, 52, 100), anchor: [51, 50], area: 200, box: [50, 0, 52, 100] }];
    const res = labels.place(labels.candidates(narrow, (c) => [c[0] * 3, 300 - c[1] * 3], { w: 300, h: 300 }), { w: 300, h: 300 });
    assert.ok(res.ok && res.leaders === 1 && res.placed[0].leader, 'a leader line');
    // Long enough to be seen, and the block in its box, so that it is read as pointing at the strip, not lying where it stands.
    const [from, to] = res.placed[0].leader;
    assert.ok(Math.hypot(to[0] - from[0], to[1] - from[1]) >= 13, 'the leader line is at least about 14 px: ' + JSON.stringify(res.placed[0].leader));
    const drawn = [];
    const rec = new Proxy({}, { get: (_t, k) => (k === 'canvas' ? null : (...a) => { drawn.push(String(k)); return a; }), set: () => true });
    symbols.drawBlock(/** @type {any} */ (rec), 50, 50, 1, { rows: ['u₁'] }, 0, true);
    assert.ok(drawn.includes('strokeRect') && drawn.includes('fillRect'), 'a block on a leader line is drawn in a box: ' + drawn.join(','));
    drawn.length = 0;
    symbols.drawBlock(/** @type {any} */ (rec), 50, 50, 1, { rows: ['u₁'] });
    assert.ok(!drawn.includes('strokeRect'), 'a block in its area is not');
    // B-97: a step further out than before they still show, overlapping a little (A− makes them smaller).
    // At the map's size 1, whatever another test or A+ left it at: the layout and the placing must agree on it.
    const keptScale = symbols.getTextScale(); symbols.setTextScale(1);
    const l = D.require('viz/plan-symbols').layout({ rows: ['B'] });
    // A map of the block's own shape, so that the block fits however wide the type makes it (a square map failed where the
    // block came out wider than tall, at 768 px, run alone).
    const k = Math.sqrt(1 / 0.75); const sw = (l.w + 2) * k; const sh = (l.h + 2) * k;
    const whole = [[[0, 0], [sw, 0], [sw, sh], [0, sh], [0, 0]]];
    const crowded = labels.place([{ id: 'c', block: { rows: ['B'] }, px: whole, anchor: [sw / 2, sh / 2], area: sw * sh }], { w: sw, h: sh });
    assert.ok(crowded.ok, 'a block over 75 % of the map is shown (was hidden over 45 %, then 70 %): ' + crowded.reason);
    const two = (dx) => [0, 1].map((i) => ({ id: 'o' + i, block: { rows: ['B'] }, px: [[[0, 0], [400, 0], [400, 400], [0, 400], [0, 0]]], anchor: [200 + i * dx, 200], area: 160000 }));
    const some = labels.place(two(l.w * 0.8), { w: 400, h: 400 });
    assert.ok(some.ok && some.placed.length === 2, 'two blocks overlapping by a fifth both show');
    assert.equal(labels.TOL, 0.35, 'the overlap allowed (F163 b)');
    // A block in a box on a leader line covers what lies under it, so it goes where it covers no other block when there is room,
    // even where the first place tried would overlap one by less than allowed (2026-12-05: E over R₁).
    const lu = symbols.layout({ rows: ['u₁'] }); const lb = symbols.layout({ big: 'B' });
    const uw = lu.w + 2 + 2 * symbols.FRAME_PAD; const uh = lu.h + 2 + 2 * symbols.FRAME_PAD; const bw = lb.w + 2; const bh = lb.h + 2;
    const d = Math.SQRT1_2 * 14; const first = { x0: 99 + d, y1: 150 - d }; first.x1 = first.x0 + uw; first.y0 = first.y1 - uh;
    const ox = 0.2 * Math.min(uw * uh, bw * bh) / Math.min(uh, bh);
    const bAt = [first.x1 + bw / 2 - ox, (first.y0 + first.y1) / 2];
    const rect = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]];
    const pair = labels.place([
      { id: 'b', block: { big: 'B' }, px: rect(100, 0, 300, 300), anchor: bAt, area: 60000 },
      { id: 'u', block: { rows: ['u₁'] }, px: rect(98, 0, 100, 300), anchor: [99, 150], area: 600 },
    ], { w: 300, h: 300 });
    const pb = pair.placed.find((p) => p.c.id === 'b'); const pu = pair.placed.find((p) => p.c.id === 'u');
    assert.ok(pair.ok && pb && !pb.leader && pu && pu.leader, 'B at its pole, u₁ on a leader line: ' + pair.reason);
    const over = Math.max(0, Math.min(pu.x1, pb.x1) - Math.max(pu.x0, pb.x0)) * Math.max(0, Math.min(pu.y1, pb.y1) - Math.max(pu.y0, pb.y0));
    assert.equal(over, 0, 'the box covers no part of B: ' + JSON.stringify([pu.x0, pu.y0, pu.x1, pu.y1, pb.x0, pb.y0, pb.x1, pb.y1]));
    const [la, lz] = pu.leader;
    assert.ok(!labels.segmentHitsBox(la[0], la[1], lz[0], lz[1], pb.x0, pb.y0, pb.x1, pb.y1), 'and its leader line does not cross B');
    symbols.setTextScale(keptScale);
  });

  // ---- a comprehensive plan's symbols (viz/op-symbols, B-95) ----------------------------------------------------------------
  const op = D.require('viz/op-symbols');
  const planData = D.require('data/plan');
  const C = D.require('data/plan-catalog').COLORS;
  const box = (x) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, 59], [x + 0.01, 59], [x + 0.01, 59.01], [x, 59.01], [x, 59]]] });
  const row = (o) => Object.assign({ objektid: '', tema: '', innehallstyp: '', namn: '', anvandningsstatus: '', farg: '', lager: '', egenskaper: '', geometrityp: 'Polygon', geometri: box(15) }, o);

  test('op symbols: each category of the ÖP model gets its group and symbol: land use filled and hatched when new, national interests hatched by kind, the themes as overlays, the boundary as an edge', inLight(async (assert) => {
    const use = op.symbolOf(row({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Pågående' }));
    assert.deepEqual([use.group, use.fill, use.hatch, use.planned], ['markochvattenanvandning', planData.OP_USE_COLORS.bostadsbebyggelse, null, false], 'housing in its colour, solid');
    const nu = op.symbolOf(row({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Ny' }));
    assert.ok(nu.fill === use.fill && nu.hatch === 'back' && nu.planned && nu.key !== use.key && nu.label.endsWith(t('op.legend.planned')), 'new housing hatched over the same colour, its own entry');
    const natur = op.symbolOf(row({ tema: 'riksintressen', innehallstyp: 'Naturvård' }));
    const kultur = op.symbolOf(row({ tema: 'riksintressen', innehallstyp: 'Kulturmiljövård' }));
    assert.ok(natur.hatch === 'back' && !natur.fill && natur.stroke !== kultur.stroke && natur.hatchColor === natur.stroke, 'national interests hatched, a colour per kind');
    const own = op.symbolOf(row({ tema: 'riksintressenop', innehallstyp: 'Naturvård' }));
    assert.ok(own.hatch === 'fwd' && own.dash && own.stroke === natur.stroke, 'the municipality\'s position on it: the other hatch, a dashed edge, the same colour');
    assert.equal(op.symbolOf(row({ tema: 'lis', innehallstyp: 'LIS' })).hatch, 'cross', 'LIS cross-hatched');
    const flood = op.symbolOf(row({ tema: 'klimatrelateradrisk', innehallstyp: 'Risk för översvämning' }));
    const slide = op.symbolOf(row({ tema: 'klimatrelateradrisk', innehallstyp: 'Risk för skred' }));
    assert.ok(flood.hatch === 'horiz' && slide.hatch === 'back' && flood.stroke !== slide.stroke, 'flooding and landslides apart');
    const edge = op.symbolOf(row({ tema: 'plangeometri' }));
    assert.ok(edge.edgeOnly && !edge.fill && !edge.hatch && edge.stroke === '#000000' && edge.dash, 'the plan boundary a black dash-dot edge');
    // A colour name the row carries goes first (F108); lines and points take the colour, points their group's shape.
    assert.equal(op.symbolOf(row({ tema: 'riksintressen', innehallstyp: 'Naturvård', farg: 'Gul' })).stroke, C.gul, 'farg first');
    const line = op.symbolOf(row({ tema: 'utvecklingsinriktning', innehallstyp: 'Grön- och blåstruktur', geometrityp: 'LineString' }));
    assert.ok(line.mark === 'line' && !line.hatch && line.width >= 2.5, 'a development line');
    const pt = op.symbolOf(row({ tema: 'riksintressen', innehallstyp: 'Friluftsliv', geometrityp: 'Point' }));
    assert.ok(pt.mark === 'point' && pt.shape === 'square' && pt.fill === pt.stroke, 'a national interest point as a square');
    return 'ok';
  }));

  test('op symbols: the uses\' colours differ from each other also to the colour-blind, a black designation can be read on each, and red is red', async (assert) => {
    // Simulated full protanopia and deuteranopia (Machado, Oliveira and Fernandes 2009, on linear RGB); the distance is CIE76 in Lab.
    const SEEN = { normal: [1, 0, 0, 0, 1, 0, 0, 0, 1], protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998], deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881] };
    const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    const times = (m, v) => [0, 1, 2].map((r) => Math.min(1, Math.max(0, m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2])));
    const lab = (rgb) => { const f = [[0.4124564, 0.3575761, 0.1804375, 0.95047], [0.2126729, 0.7151522, 0.072175, 1], [0.0193339, 0.119192, 0.9503041, 1.08883]].map((r) => { const x = (r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]) / r[3]; return x > 0.008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116; }); return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])]; };
    // Fiske is the older name of yrkesfiske, in the same colour.
    const uses = Object.entries(planData.OP_USE_COLORS).filter(([k]) => k !== 'fiske');
    assert.equal(uses.length, 21, 'every use of the catalogue');
    for (const [sight, m] of Object.entries(SEEN)) {
      const seen = uses.map(([k, c]) => [k, lab(times(m, linear(c)))]);
      let least = [Infinity, ''];
      seen.forEach(([a, x], i) => seen.slice(i + 1).forEach(([b, y]) => { const d = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); if (d < least[0]) least = [d, a + ' / ' + b]; }));
      assert.ok(least[0] >= 8.5, `${sight}: ${least[1]} ${least[0].toFixed(1)}`);
    }
    // The dark theme's own colours (P-1573): apart from each other too, and with a white designation on each.
    const dark = Object.entries(planData.OP_USE_DARK).filter(([k]) => k !== 'fiske'); assert.equal(dark.length, 21);
    for (const [sight, m] of Object.entries(SEEN)) { const seen = dark.map(([, c]) => lab(times(m, linear(c)))); assert.ok(seen.every((x, i) => seen.slice(i + 1).every((y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) >= 8)), 'dark, ' + sight); }
    for (const [k, c] of dark) assert.ok(op.contrast(c, '#ffffff') >= 4.5, 'white text on ' + k);
    // The lines of new or changed use show over every fill, also over a colour of the municipality's own.
    for (const c of uses.concat(dark).map((x) => x[1]).concat(['#ffffff', '#000000', '#808080', '#ff0000', '#0000ff', '#00ff00'])) assert.ok(op.contrast(c, op.hatchOn(c)) >= 3, 'hatching on ' + c);
    // Each use has two letters of its own, for greyscale.
    assert.equal(new Set(uses.map(([k]) => op.CODES[k])).size, 21); assert.ok(uses.every(([k]) => /^\p{L}{2}$/u.test(op.CODES[k])));
    for (const [k, c] of uses) { const v = linear(c); assert.ok((0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] + 0.05) / 0.05 >= 4.5, 'black text on ' + k); }
    const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.round(Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI); };
    assert.ok(Math.abs(hue(C.röd)) <= 5 && Math.abs(hue(C.gul) - 60) <= 5, 'red is red and yellow yellow in a detailed plan');
    for (const id of Object.keys(op.THEME)) assert.ok(/^#[0-9a-f]{6}$/.test(op.THEME[id].color), 'a colour for ' + id);
    return 'ok';
  });

  test('op symbols: layers of other names are mapped to the ÖP model by their words, and what stays unknown is an outline of its own', async (assert) => {
    const props = (o) => JSON.stringify(o);
    const g = (o) => { const s = op.symbolOf(row(o)); return [s.group, s.category]; };
    assert.deepEqual(g({ tema: 'sammanhangandebostadsbebyggelse', lager: 'sammanhangande_bostadsbebyggelse', innehallstyp: 'sammanhangande_bostadsbebyggelse' }), ['markochvattenanvandning', 'bostadsbebyggelse']);
    assert.deepEqual(g({ tema: 'mangfunktionellbebyggelse', lager: 'mangfunktionell_bebyggelse' }), ['markochvattenanvandning', 'funktionsblandad bebyggelse']);
    assert.deepEqual(g({ tema: 'verksamheter', lager: 'verksamheter', egenskaper: props({ kategori: 'Verksamheter' }) }), ['markochvattenanvandning', 'verksamheter']);
    assert.deepEqual(g({ tema: 'vatten', lager: 'vatten' }), ['markochvattenanvandning', 'vatten']);
    assert.equal(g({ tema: 'riskklimat', lager: 'risk_klimat', egenskaper: props({ kategori: 'Översvämning' }) })[0], 'klimatrelateradrisk');
    assert.equal(op.symbolOf(row({ tema: 'riskklimat', lager: 'risk_klimat', egenskaper: props({ kategori: 'Översvämning' }) })).hatch, 'horiz', 'flooding from its category');
    assert.equal(g({ tema: 'riksintresse', lager: 'riksintresse', innehallstyp: 'Riksintresse naturvård' })[0], 'riksintressen');
    assert.equal(g({ tema: 'utvecklingsinriktning', lager: 'utvecklingsinriktning' })[0], 'utvecklingsinriktning');
    assert.equal(op.groupOf(row({ tema: 'xyz', lager: 'lager_xyz' })), 'annan', 'unknown');
    assert.equal(op.symbolOf(row({ tema: 'markochvattenanvandning', innehallstyp: 'Fiske' })).category, 'yrkesfiske', 'the catalogue 2.3 name of fiske');
    return 'ok';
  });

  test('op symbols: the legend groups in the order of BFS 2024:2, land uses built-up to water, and its swatch paints what the map draws', async (assert) => {
    const rows = [
      row({ tema: 'konsekvenser', innehallstyp: 'Miljökonsekvenser' }),
      row({ tema: 'markochvattenanvandning', innehallstyp: 'Vatten' }),
      row({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse' }),
      row({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', anvandningsstatus: 'Ny' }),
      row({ tema: 'markochvattenanvandning', innehallstyp: 'Grönområde' }),
      row({ tema: 'riksintressen', innehallstyp: 'Naturvård' }),
      row({ tema: 'utvecklingsinriktning', innehallstyp: 'Bebyggelsestruktur' }),
      row({ tema: 'lansstyrelsensinvandning', innehallstyp: 'Invändning riksintresse' }),
      row({ tema: 'plangeometri' }),
      row({ tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse' }),
    ];
    const lg = op.legend(rows);
    assert.deepEqual(lg.map((g) => g.id), ['utvecklingsinriktning', 'markochvattenanvandning', 'riksintressen', 'lansstyrelsensinvandning', 'konsekvenser', 'plangeometri'], 'the regulation\'s order, the boundary last');
    const uses = lg[1].entries;
    assert.deepEqual(uses.map((e) => e.sym.category + (e.sym.planned ? ' ny' : '')), ['bostadsbebyggelse', 'bostadsbebyggelse ny', 'grönområde', 'vatten'], 'built-up first, new after the same use, water last');
    assert.equal(uses[0].rows.length, 2, 'one entry for the two housing areas');
    assert.equal(lg[1].law, '3 kap. 3 §');
    // The swatch paints the fill the map fills with, and the hatch the map hatches with (the same tile).
    const sw = op.swatch(uses[0].sym);
    const px = sw.getContext('2d').getImageData(Math.round(sw.width / 2), Math.round(sw.height / 2), 1, 1).data;
    const hex = '#' + [px[0], px[1], px[2]].map((x) => x.toString(16).padStart(2, '0')).join('');
    assert.equal(hex, uses[0].sym.fill, 'the swatch\'s fill');
    assert.equal(op.swatch(uses[1].sym).getAttribute('data-op-hatch'), 'back', 'the new use hatched');
    const ol = await D.require('viz/ol').ensure();
    const ctx = document.createElement('canvas').getContext('2d');
    const styles = op.olStyles(ol, uses[1].sym, { ctx, ratio: 1, basemap: false });
    assert.ok(styles.length === 2 && styles[1].getFill().getColor() instanceof CanvasPattern && styles[1].getStroke().getColor() === uses[1].sym.stroke, 'the map: the fill, then the hatch with the edge');
    assert.equal(styles[0].getFill().getColor(), 'rgba(' + [1, 3, 5].map((i) => parseInt(uses[1].sym.fill.slice(i, i + 2), 16)).join(',') + ',1)', 'solid on the paper');
    const edge = op.olStyles(ol, lg[5].entries[0].sym, { ctx, ratio: 1, basemap: false });
    assert.ok(!edge[0].getFill(), 'the boundary has no fill to be clicked');
    return 'ok';
  });

  test('plan symbols: the dark theme turns the ink white on black and the colours dark in their own hue (B-118)', async (assert) => {
    const theme = D.require('viz/theme');
    const uiTheme = D.require('ui/theme');
    const op = D.require('viz/op-symbols');
    const hsl = (hex) => {
      const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
      const max = Math.max(...c); const min = Math.min(...c); const d = max - min; const l = (max + min) / 2;
      let hue = 0; if (d) hue = max === c[0] ? ((c[1] - c[2]) / d) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
      return { h: (hue * 60 + 360) % 360, l };
    };
    assert.equal(theme.darkColour('#000000'), '#ffffff', 'black ink turns white');
    assert.equal(theme.darkColour('#ffffff'), '#000000', 'white paper turns black');
    for (const light of ['#cdeac0', '#fff3a8', '#f7b0b0', '#a8d8f0']) {
      const a = hsl(light); const b = hsl(theme.darkColour(light));
      assert.ok(b.l < 0.3 && b.l < a.l, light + ' becomes dark: ' + theme.darkColour(light));
      assert.ok(Math.abs(a.h - b.h) < 3 || Math.abs(a.h - b.h) > 357, light + ' keeps its hue');
    }
    assert.ok(/^rgba\(\d+,\d+,\d+,0\.6\)$/.test(theme.darkColour('rgba(205,234,192,0.6)')), 'rgba keeps its alpha');
    assert.equal(theme.darkFill('#cdeac0'), theme.darkColour('#cdeac0'), 'a light area becomes dark');
    for (const [use, color] of Object.entries(D.require('data/plan').OP_USE_COLORS)) assert.ok(hsl(theme.darkFill(color)).l <= Math.max(0.5, hsl(color).l), use + ' does not glare: ' + theme.darkFill(color));
    assert.equal(theme.darkColour('url(x)'), 'url(x)', 'what is not a colour stays');
    const kept = uiTheme.get();
    try {
      uiTheme.set('light');
      assert.equal(symbols.ink(), '#000000'); assert.equal(theme.mapColour('#cdeac0'), '#cdeac0', 'the light theme is paper');
      const paperUse = op.symbolOf({ tema: 'markochvattenanvandning', innehallstyp: 'bostäder' }, 'polygon');
      uiTheme.set('dark');
      assert.equal(symbols.ink(), '#ffffff', 'the ink is white');
      assert.equal(symbols.paper(), '#000000', 'on black paper');
      assert.equal(theme.mapColour('#cdeac0'), theme.darkColour('#cdeac0'), 'the map colours are the dark ones');
      const darkUse = op.shownSymbolOf({ tema: 'markochvattenanvandning', innehallstyp: 'bostäder' }, 'polygon');
      assert.equal(darkUse.fill, planData.OP_USE_DARK.bostadsbebyggelse, "a comprehensive plan's land use has its own dark colour on screen");
      assert.equal(op.shownSymbolOf({ tema: 'markochvattenanvandning', innehallstyp: 'bostäder', farg: '#ffd37f' }, 'polygon').fill, theme.darkFill('#ffd37f'), "the municipality's own colour dark in its hue");
      assert.equal(darkUse.key, paperUse.key, 'the same category, so that a hidden one stays hidden');
      // The saved maps, the exports, the published pages and the QGIS styles keep the paper's colours in every theme.
      assert.equal(op.symbolOf({ tema: 'markochvattenanvandning', innehallstyp: 'bostäder' }, 'polygon').fill, paperUse.fill, 'on paper as before');
      const layers = D.require('ui/bearbeta/plan-layers');
      const dpRow = { objekttyp: 'anvandning', beteckning: 'B', farg: '' };
      const fillOf = D.require('data/plan').fillOf(dpRow);
      assert.equal(layers.dpSymbol('anvandning', true).byRow(dpRow), theme.darkColour(fillOf), 'the layer of the plan view dark');
      assert.equal(layers.dpSymbol('anvandning').byRow(dpRow), fillOf, 'an overlay in Visualisera on paper');
      assert.deepEqual([layers.dpSymbol('planomrade', true).color, layers.dpSymbol('planomrade').color], [theme.darkColour('#111111'), '#111111'], 'the plan boundary in the list light on the dark ground, dark on paper');
      assert.equal(theme.tokens().grid, getComputedStyle(document.documentElement).getPropertyValue('--dm-grid').trim(), 'the ground and the grid lines follow the theme');
      const sw = symbols.useSwatch('#cdeac0', 'B');
      const px = sw.getContext('2d').getImageData(3, 3, 1, 1).data;
      const want = parseInt(theme.darkColour('#cdeac0').slice(1), 16);
      assert.ok(Math.abs(px[0] - ((want >> 16) & 255)) < 3 && Math.abs(px[1] - ((want >> 8) & 255)) < 3, "the list's swatch is drawn dark");
      assert.equal(getComputedStyle(document.documentElement).getPropertyValue('--dm-plan-paper').trim(), '#000000', 'the swatches stand on black');
    } finally {
      uiTheme.set(kept);
    }
    return 'ok';
  });
})();
