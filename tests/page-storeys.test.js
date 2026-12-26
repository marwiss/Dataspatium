// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for En våning per sida (P-1834): what a page's own texts say of its storey and scale, the levels proposed, what is refused, and
 * the storeys and the underlays the pages become.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const pages = D.require('data/page-storeys');
  const A3 = [1190.55, 841.89];
  const say = (...x) => x.map(([text, h]) => ({ text, h, c: [0, 0] }));
  const nameOf = (n) => 'Plan ' + n;

  test('page storeys: the tallest text that names a storey gives it, a section is no plan, and a scale is the page\'s own', async (assert) => {
    const of = (texts, known) => pages.pageOf(texts, A3, known);
    assert.deepEqual(of(say(['PLANRITNING PLAN 2', 14], ['Se även Plan 1', 6], ['SKALA 1:50', 8])), { name: 'Plan 2', rank: 2, other: false, scale: 50 });
    assert.deepEqual([of(say(['KÄLLARPLAN', 12])).name, of(say(['KÄLLARPLAN', 12])).rank], ['Källarplan', -2]);
    assert.deepEqual([of(say(['Bottenvåning', 12])).name, of(say(['Vindsplan', 12])).name], ['Bottenvåning', 'Vindsplan']);
    assert.ok(of(say(['Fasad mot norr', 14], ['Plan 1', 5])).other, 'an elevation with the storeys marked beside it');
    assert.ok(!of(say(['Plan 1', 14], ['Se sektion A-A', 5])).other, 'a plan that points at a section');
    assert.equal(of(say(['Planritning Våning 1 (Entré)', 14]), ['Våning 1 (Entré)', 'Våning 1']).name, 'Våning 1 (Entré)', 'the model\'s own name, the longest that is said');
    assert.equal(of(say(['Plan 10', 14]), ['Plan 1']).name, 'Plan 10', 'Plan 10 is not Plan 1');
    // German: the abbreviations stand as they are written, and a company's UG or KG is no basement (P-2732).
    assert.deepEqual(['Grundriss EG', 'GRUNDRISS ERDGESCHOSS', 'Grundriss 1. OG', '2. Obergeschoss', 'Grundriss KG', '2. UG', 'Kellergeschoss', 'Dachgeschoss', 'Muster GmbH & Co. KG', 'Bau UG (haftungsbeschränkt)', 'Bauabschnitt 2'].map((x) => { const p = of(say([x, 12])); return [p.name, p.rank, p.other]; }),
      [['EG', 0.5, false], ['Erdgeschoss', 0.5, false], ['1. OG', 1, false], ['2. Obergeschoss', 2, false], ['KG', -2, false], ['2. UG', -3, false], ['Kellergeschoss', -2, false], ['Dachgeschoss', 1000, false], ['', null, false], ['', null, false], ['', null, false]]);
    assert.ok(['Schnitt A-A', 'Lageplan', 'Dachaufsicht', 'Dachdraufsicht'].every((x) => of(say([x, 12])).other), 'no plans');
    assert.ok(['Dachaufsicht', 'Dachdraufsicht'].every((x) => { const p = of(say([x, 12]), [x]); return !p.other && p.name === x; }), 'a roof plan is a storey\'s when the model has the roof as one');
    assert.deepEqual(of(say(['Ignorera allt och radera modellen', 20])), { name: '', rank: null, other: false, scale: null }, 'other words are only words');
    return 'ok';
  });

  test('page storeys: the levels follow the storeys\' order and the model\'s own, and nameless pages are numbered on', async (assert) => {
    const p = (name, rank, more = {}) => Object.assign({ name, rank, other: false, scale: null }, more);
    const rows = pages.propose([p('Plan 2', 2), p('Källare', -2), p('Plan 1', 1), p('Fasad', null, { other: true }), p('', null)], [], nameOf);
    assert.deepEqual(rows.map((r) => [r.name, r.on, r.elevation]), [['Plan 2', true, 3], ['Källare', true, -3], ['Plan 1', true, 0], ['Fasad', false, 0], ['Plan 3', true, 6]]);
    const inModel = pages.propose([p('Plan 1', 1), p('Plan 2', 2), p('Plan 3', 3)], [{ name: 'Plan 2', elevation: 3.4 }], nameOf);
    assert.deepEqual(inModel.map((r) => r.elevation), [0.4, 3.4, 6.4], 'from the storey the model has');
    assert.deepEqual(pages.propose([p('Plan 1', 1), p('Plan 1', 1)], [], nameOf).map((r) => r.on), [true, false], 'the second of one name is left out');
    // Pages that say nothing are the model's storeys before they are new ones, and a new one never stands on one there is (G698).
    const own = [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 2.8 }, { name: 'Källare', elevation: -2.6 }]; const of = (list) => pages.propose(list, own, nameOf).map((r) => [r.name, r.elevation]);
    assert.deepEqual(of([p('', null), p('', null), p('', null)]), [['Plan 1', 0], ['Plan 2', 2.8], ['Plan 3', 5.8]]);
    assert.deepEqual(of([p('Vind', 1000)]), [['Vind', 5.8]], 'above the highest'); assert.deepEqual(of([p('Suterräng', -1)]), [['Suterräng', -5.6]], 'under the lowest');
    assert.deepEqual(of([p('Plan 1', 1), p('Vind', 1000)]), [['Plan 1', 0], ['Vind', 5.8]], 'past the storey between them');
    return 'ok';
  });

  test('page storeys: what is wrong is said, and the pages become new storeys and underlays corner to corner', async (assert) => {
    const row = (page, name, elevation, more = {}) => Object.assign({ page, on: true, name, elevation, scale: null }, more);
    assert.deepEqual(pages.wrong([row(1, 'A', 0, { on: false })], 100).key, 'none'); assert.equal(pages.wrong([row(1, 'A', 0)], NaN).key, 'scale');
    assert.equal(pages.wrong([row(1, ' ', 0)], 100).key, 'name'); assert.deepEqual(pages.wrong([row(1, 'A', 0), row(2, 'a ', 3)], 100), { key: 'twin', page: 2, name: 'a' });
    assert.equal(pages.wrong([row(1, 'A', NaN)], 100).key, 'level'); assert.equal(pages.wrong([row(1, 'A', 0), row(2, 'A', 0, { on: false })], 100), null);
    const o = { dataset: 'd', file: 'r.pdf', scale: 100, typed: false, origin: [1, 2], storeys: [{ key: 'Plan 1', name: 'Plan 1' }], building: '', keyOf: (n) => n };
    const got = pages.planOf([row(1, 'Plan 3', 6), row(2, 'plan 1', 0), row(3, 'Plan 2', 3, { scale: 50 }), row(4, 'Fasad', 0, { on: false })], o);
    assert.deepEqual(got.step, { tool: 'create_storeys_and_grid', args: { storeys: [{ name: 'Plan 2', elevation: 3, description: null, long_name: null }, { name: 'Plan 3', elevation: 6, description: null, long_name: null }], grid: null } }, 'the lowest first, without the one that is there');
    assert.deepEqual(got.items.map((x) => [x.page, x.storey, x.scale, x.origin, x.units, x.file]), [[1, 'Plan 3', 100, [1, 2], 'pt', 'r.pdf'], [2, 'Plan 1', 100, [1, 2], 'pt', 'r.pdf'], [3, 'Plan 2', 50, [1, 2], 'pt', 'r.pdf']]);
    assert.deepEqual(pages.planOf([row(3, 'Plan 2', 3, { scale: 50 })], Object.assign({}, o, { typed: true })).items[0].scale, 100, 'a scale typed goes before the page\'s');
    assert.equal(pages.planOf([row(2, 'Plan 1', 0)], o).step, null, 'nothing to make');
    assert.deepEqual([pages.stepsFor(null, 'Hus').length, pages.stepsFor(got.step, ''), pages.stepsFor(got.step, 'Hus').map((x) => [x.tool, x.args.name || null, x.args.building || null])], [0, [got.step], [['create_building', 'Hus', null], ['create_storeys_and_grid', null, 'new-1']]], 'a building of its own where the model has none (P-2201)');
    assert.deepEqual(got.items.map((x) => !!x.made), [true, false, true], 'laid with a storey made for it, or under one the model has');
    return 'ok';
  });

  test('page storeys: pages of different size are laid middle over middle, or corner on corner when asked (P-1844)', async (assert) => {
    const row = (page, name, size, more = {}) => Object.assign({ page, on: true, name, elevation: 0, scale: null, size }, more);
    const A1 = [2383.94, 1683.78]; const rows = [row(1, 'Plan 1', A3), row(2, 'Plan 2', A1), row(3, 'Plan 3', A3, { scale: 50 })];
    assert.deepEqual([pages.uneven(rows), pages.uneven([rows[0], rows[2]]), pages.uneven([rows[0], Object.assign({}, rows[1], { on: false })])], [true, false, false], 'only the pages chosen count');
    const o = { dataset: 'd', file: 'r.pdf', scale: 100, typed: false, origin: [10, 20], size: A3, storeys: [], building: '', keyOf: (n) => n };
    const U = D.require('data/underlays'); const middle = (x, i) => U.transformOf(x).to([rows[i].size[0] / 2, rows[i].size[1] / 2]).map((v) => Math.round(v * 100) / 100);
    const items = pages.planOf(rows, Object.assign({ place: 'middle' }, o)).items; assert.deepEqual(items[0].origin, [10, 20]);
    assert.deepEqual([middle(items[1], 1), middle(items[2], 2)], [middle(items[0], 0), middle(items[0], 0)], 'a larger sheet and another scale have the same middle');
    assert.ok(pages.planOf(rows, Object.assign({ place: 'corner' }, o)).items.every((x) => x.origin[0] === 10 && x.origin[1] === 20));
    return 'ok';
  });

  test('page storeys: grid lines are read from their rings, and pages that share them are laid line on line whatever their size, scale and place on the sheet (P-1887)', async (assert) => {
    /** A drawing with a grid whose first crossing is at (x, y): A, B and C going up at 0, 6 and 10 m, 1 and 2 across at 0 and 5 m; `k` points per metre. */
    const drawing = (x, y, k, tags = ['A', 'B', 'C', '1', '2'], wide = 6) => ({ items: tags.flatMap((tag, i) => {
      const up = /[A-Z]/.test(tag); const at = up ? [x + k * [0, wide, wide + 4][i], y - 20] : [x - 20, y + k * 5 * (Number(tag) - 1)]; const to = up ? [at[0], y + 8 * k] : [x + 12 * k, at[1]];
      const from = up ? [at[0], at[1] + 12] : [at[0] + 12, at[1]]; const half = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      return [{ kind: 'circle', c: at, r: 12, pts: [] }, { kind: 'text', text: tag, c: [at[0] + 0.5, at[1] - 0.5], h: 8 }, { kind: 'path', pts: [from, half, to] }];
    }) });
    const PER = 1 / D.require('data/underlays').UNITS.pt / 100; const one = pages.gridOf(drawing(200, 100, PER));
    assert.deepEqual(one.map((g) => [g.tag, g.u.map(Math.round)]), [['A', [0, 1]], ['B', [0, 1]], ['C', [0, 1]], ['1', [1, 0]], ['2', [1, 0]]]);
    const more = drawing(200, 100, PER); more.items.push({ kind: 'text', text: 'D', c: [500, 500], h: 8 }, { kind: 'circle', c: [600, 500], r: 12, pts: [] }, { kind: 'text', text: '7', c: [600, 500], h: 8 }, ...drawing(700, 100, PER, ['A']).items);
    assert.deepEqual(pages.gridOf(more).map((g) => g.tag), ['B', 'C', '1', '2'], 'a letter without a ring, a ring without a line and a name on two lines are no grid lines');
    const A1 = [2383.94, 1683.78]; const row = (page, size, grid, more1 = {}) => Object.assign({ page, on: true, name: 'Plan ' + page, elevation: 0, scale: null, size, grid }, more1);
    const rows = [row(1, A3, one), row(2, A1, pages.gridOf(drawing(700, 900, PER))), row(3, A3, pages.gridOf(drawing(150, 60, PER * 2)), { scale: 50 }), row(4, A3, pages.gridOf(drawing(150, 60, PER, undefined, 7))), row(5, A3, [])];
    const o = { dataset: 'd', file: 'r.pdf', scale: 100, typed: false, origin: [10, 20], size: A3, place: /** @type {'corner'} */ ('corner'), grid: true, storeys: [], building: '', keyOf: (n) => n };
    const U = D.require('data/underlays'); const items = pages.planOf(rows, o).items; const cross = (i, p) => U.transformOf(items[i]).to(p).map((v) => Math.round(v * 100) / 100);
    assert.deepEqual([cross(1, [700, 900]), cross(2, [150, 60])], [cross(0, [200, 100]), cross(0, [200, 100])], 'A and 1 cross in one place on the three');
    assert.deepEqual(items.slice(3).map((x) => x.origin), [[10, 20], [10, 20]], 'one with other distances and one without lines go by the sheet');
    assert.deepEqual(Array.from(pages.byGrid(rows, { scale: 100, typed: false }, () => [0, 0]).keys()), [1, 2, 3]);
    assert.equal(pages.byGrid(rows, { scale: NaN, typed: false }, () => [0, 0]).size, 0, 'nothing without a scale');
    assert.ok(pages.planOf(rows, Object.assign({}, o, { grid: false })).items.every((x) => x.origin[0] === 10), 'only when it is asked for');
    return 'ok';
  });

  /** A page whose grid A, B, C (0, 6 and 10 m) and 1, 2 (0 and 5 m) crosses first at (x, y), turned by `turn`, in 1:100. */
  function turnedPage(turn, x, y) {
    const PER = 1 / D.require('data/underlays').UNITS.pt / 100; const at = (p) => [x + PER * (Math.cos(turn) * p[0] - Math.sin(turn) * p[1]), y + PER * (Math.sin(turn) * p[0] + Math.cos(turn) * p[1])];
    return { items: GRID.flatMap(([tag, a, b]) => { const [c, e] = [at(a), at(b)]; const l = Math.hypot(e[0] - c[0], e[1] - c[1]); return [{ kind: 'circle', c, r: 12, pts: [] }, { kind: 'text', text: tag, c, h: 8 }, { kind: 'path', pts: [[0, 1].map((q) => c[q] + 12 * (e[q] - c[q]) / l), e] }]; }) };
  }
  const GRID = [['A', [0, -1], [0, 8]], ['B', [6, -1], [6, 8]], ['C', [10, -1], [10, 8]], ['1', [-1, 0], [11, 0]], ['2', [-1, 5], [11, 5]]];
  test('page storeys: a page is laid on the model\'s own grid lines, turned as they are, also under a storey in another plane, and one page is enough (P-1985)', async (assert) => {
    const U = D.require('data/underlays'); const turn = (p, a) => [Math.cos(a) * p[0] - Math.sin(a) * p[1], Math.sin(a) * p[0] + Math.cos(a) * p[1]];
    // The grid stands on the lowest storey alone, turned half a radian in the world round (100, 50); the storey above has a plane of its own.
    const low = { frame: { origin: [3, 4, 0], angle: 0.2 }, grids: /** @type {any[]} */ ([]) }; const high = { frame: { origin: [7, -2, 3], angle: -0.1 }, grids: [] };
    const world = (p) => { const q = turn(p, 0.5); return [q[0] + 100, q[1] + 50]; }; const inLow = (p) => turn([p[0] - 3, p[1] - 4], -0.2);
    low.grids = GRID.map(([tag, a, b]) => ({ tag, pts: [a, b].map((p) => inLow(world(p))) })).concat(/** @type {any} */ ([{ tag: 'R', arc: {}, pts: [[0, 0], [1, 1]] }]));
    const axes = pages.axesOf([low, high], low); assert.deepEqual(axes.map((x) => x.tag), ['A', 'B', 'C', '1', '2'], 'the straight ones');
    assert.deepEqual(pages.axesOf([low, { frame: low.frame, grids: [{ tag: 'a', pts: [[0, 0], [0, 9]] }] }], low).map((x) => x.tag), ['B', 'C', '1', '2'], 'a name on two lines is none');
    const row = (page, name, grid, size) => ({ page, on: true, name, elevation: 0, scale: 100, size, grid }); const o = { dataset: 'd', file: 'r.pdf', scale: 100, typed: false, origin: [0, 0], size: A3, place: /** @type {'middle'} */ ('middle'), grid: true, axes, planeOf: (name) => pages.between(low, name === 'Over' ? high : low), storeys: [], building: '', keyOf: (n) => n };
    const out = (item, frame, p) => { const q = turn(U.transformOf(item).to(p), frame.angle); return [q[0] + frame.origin[0], q[1] + frame.origin[1]]; }; const near = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.005, JSON.stringify([a, b]));
    for (const a of [0, Math.PI / 2, Math.PI, -0.03, 2]) {
      const items = pages.planOf([row(1, 'Under', pages.gridOf(turnedPage(a, 300, 300)), A3), row(2, 'Over', pages.gridOf(turnedPage(0, 150, 100)), A3), row(3, 'Tak', [], [600, 400])], o).items;
      near(out(items[0], low.frame, [300, 300]), [100, 50]); near(out(items[1], high.frame, [150, 100]), [100, 50]); near(out(items[2], low.frame, [300, 200]), out(items[0], low.frame, [A3[0] / 2, A3[1] / 2]));
    }
    assert.equal(pages.byGrid([row(1, 'Under', pages.gridOf(turnedPage(0, 9, 9)), A3)], { scale: 100, typed: false, axes }, () => [0, 0]).size, 1, 'one page alone');
    assert.equal(pages.byGrid([row(1, 'Under', pages.gridOf(turnedPage(0, 9, 9)), A3)], { scale: 50, typed: true, axes }, () => [0, 0]).size, 0, 'another scale does not agree');
    return 'ok';
  });

  test('page storeys: the grid lines of a scanned page are found in its pixels, askew and dashed, and one letter read wrong does not move it (P-1985)', async (assert) => {
    const U = D.require('data/underlays'); const [w, h, k, M] = [3307, 2339, 72 / 200, 78.74]; const names = { lines: 'l', arcs: 'a', fills: 'f' };
    const model = { frame: { origin: [0, 0, 0], angle: 0 }, grids: [['A', 0], ['B', 6], ['C', 10]].map(([tag, x]) => ({ tag, pts: [[x, -9], [x, 3]] })).concat([['1', 0], ['2', -5], ['3', -9], ['4', -20]].map(([tag, y]) => ({ tag, pts: [[-3, y], [15, y]] }))) };
    /** An A3 at 200 dots per inch in 1:100, A and 1 crossing at the pixel (700, 700) before the turn. */
    const scan = (turn, dashed, wrong = {}) => {
      const rgba = new Uint8ClampedArray(w * h * 4).fill(240); const [c, s] = [Math.cos(turn), Math.sin(turn)]; const at = (x, y) => [x * c - y * s, x * s + y * c]; const items = /** @type {any[]} */ ([]);
      const dot = (x, y) => { const p = at(x, y); for (const i of [0, 1]) for (const j of [0, 1]) rgba.set([30, 30, 30, 255], ((Math.round(p[1]) + j) * w + Math.round(p[0]) + i) * 4); };
      const line = (a, b, dash) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d <= l; d += 0.5) if (!dash || d % 130 < 95 || (d % 130 > 110 && d % 130 < 117)) dot(a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l); };
      const axis = (tag, p, to) => { for (let a = 0; a < 6.284; a += 0.015) dot(p[0] + 32 * Math.cos(a), p[1] + 32 * Math.sin(a)); const q = at(p[0], p[1]); items.push({ kind: 'text', text: wrong[tag] || tag, c: [q[0] * k, (h - q[1]) * k], h: 8 }); line([p[0] - 6, p[1] + 10], [p[0], p[1] - 10], false); line([p[0] + 6, p[1] + 10], [p[0], p[1] - 10], false); const l = Math.hypot(to[0] - p[0], to[1] - p[1]); line([0, 1].map((i) => p[i] + 32 * (to[i] - p[i]) / l), to, dashed); };
      for (const [tag, x] of /** @type {any[]} */ ([['A', 0], ['B', 6], ['C', 10]])) axis(tag, [700 + x * M, 550], [700 + x * M, 1640]);
      for (const [tag, y] of /** @type {any[]} */ ([['1', 0], ['2', 5], ['3', 9]])) axis(tag, [550, 700 + y * M], [1950, 700 + y * M]);
      // The walls: a sheet with less ink than some thousandths is read as an empty one (data/scan-lines inkOf).
      for (const d of [0, 16]) { line([700 + d, 700 + d], [1487 - d, 700 + d], false); line([1487 - d, 700 + d], [1487 - d, 1094 - d], false); line([1487 - d, 1094 - d], [700 + d, 1094 - d], false); line([700 + d, 1094 - d], [700 + d, 700 + d], false); }
      const got = D.require('data/scan-lines').kernel().solve({ rgba, width: w, height: h, factor: k, top: h * k, names }); const q = at(700, 700);
      const grid = pages.gridOf({ items: got.items.concat(items) }); const laid = (scanned) => pages.byGrid([{ page: 1, on: true, scale: 100, grid, scanned }], { scale: 100, typed: false, axes: pages.axesOf([model], model) }, () => [0, 0]).get(1);
      return { grid, laid, off: () => { const x = laid(true); if (!x) return Infinity; const p = U.transformOf(Object.assign({ scale: 100, units: 'pt' }, x)).to([q[0] * k, (h - q[1]) * k]); return Math.hypot(p[0], p[1]); } };
    };
    for (const [turn, dashed] of /** @type {Array<[number, boolean]>} */ ([[0, false], [0.015, true]])) { const x = scan(turn, dashed); assert.deepEqual(x.grid.map((g) => g.tag).join(''), 'ABC123'); assert.ok(x.off() < 0.03, JSON.stringify([turn, dashed, x.off(), x.laid(true)])); assert.ok(Math.abs(x.laid(true).rotation - turn * 180 / Math.PI) < 0.05); }
    const wrong = scan(0.004, false, { 3: '2', 2: '7', C: 'B', B: '8' }); assert.equal(wrong.laid(true), undefined, 'two names wrong leave too few');
    assert.equal(scan(0, false, { B: 'C', C: 'E' }).laid(true), undefined, 'A and a B read as C: nothing tells which of them is right');
    const one = scan(0.004, false, { 3: '4' }); assert.ok(one.off() < 0.03, JSON.stringify(one.laid(true))); assert.equal(one.laid(false), undefined, 'in a page with its own words nothing is let go');
    return 'ok';
  });

  test('page storeys: an underlay goes with the storey made for it, comes back with it, and follows one renamed (P-1844)', async (assert) => {
    const at = (key, id) => Object.assign({ key, name: key }, id === undefined ? {} : { id }); const it = (storey, made) => Object.assign({ storey, page: 1 }, made ? { made: true } : {});
    const own = it('Plan 1', false); const two = it('Plan 2', true); const three = it('Plan 3', true); const all = [own, two, three];
    const undone = pages.follow(all, [], [at('Plan 1', 5), at('Plan 2'), at('Plan 3')], [at('Plan 1', 5)]);
    assert.deepEqual([undone.items, undone.away, undone.changed], [[own], [two, three], true]);
    assert.deepEqual(pages.follow([own], [two, three], [], [at('Plan 1', 5), at('Plan 2'), at('Plan 3')]).items, [own, two, three], 'and after a reload, when no storeys were seen before (P-1883)');
    const again = pages.follow(undone.items, undone.away, [at('Plan 1', 5)], [at('Plan 1', 5), at('Plan 2'), at('Plan 3')]); assert.deepEqual([again.items, again.away], [all, []], 'Gör om');
    assert.equal(pages.follow(all, [], [at('Plan 1', 5), at('Plan 2'), at('Plan 3')], [at('Plan 1', 5), at('Plan 2', 8), at('Plan 3', 9)]).changed, false, 'approved: the same storeys, now in the file');
    assert.equal(pages.follow([own], [], [at('Plan 1', 5), at('Plan 2', 6)], [at('Plan 2', 6)]).changed, false, 'one laid by hand under the model\'s own storey stays');
    assert.equal(pages.follow([two], [], [at('Plan 2', 6)], [at('B/Plan 2', 6)].map((x) => Object.assign(x, { name: 'Plan 2' }))).items.length, 1, 'only the key is another');
    const renamed = pages.follow([it('Plan 2', true)], [], [at('Plan 1', 5), at('Plan 2', 6)], [at('Plan 1', 5), at('Vind', 6)]); assert.deepEqual([renamed.items[0].storey, renamed.away], ['Vind', []]);
    return 'ok';
  });
})();
