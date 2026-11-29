// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a detailed plan's map symbols after BFS 2020:6 (B-90, PLAN 19): the boundaries with their hierarchy (data/plan-geometry),
 * the line types, patterns and blocks drawn by one function for the map and the list (viz/plan-symbols), and the designations
 * placed all or none with leader lines (viz/plan-labels, B-85, B-85.1). No map library; own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const pg = D.require('data/plan-geometry');
  const symbols = D.require('viz/plan-symbols');
  const labels = D.require('viz/plan-labels');
  const t = D.require('ui/i18n').t;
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

  test('plan symbols: the list\'s swatch is drawn by the map\'s own function, pixel for pixel', async (assert) => {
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
  });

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

  test('plan symbols: designations all or none, inside their areas or moved out with a leader line, and none when they do not fit', async (assert) => {
    const blocks = pg.labelBlocks(fixture().concat([{ id: 'e2', kind: 'prop', block: { rows: ['e₂'], height: '+12,0' }, rings: sq(55, 10, 95, 90) }]));
    const j2 = blocks.find((b) => b.id === 'j2');
    assert.ok(j2.ids.includes('e2') && j2.block.height === '+12,0', 'a property area at the use\'s pole is written in its block');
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
  });
})();
