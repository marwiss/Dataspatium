// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a door or a window lies in its hole, however its file places it (P-2561, data/ifc-step's `fills` and viz/sheet-holes): the chain of measures on a
 * floor plan follows the hole, the door's leaf hangs in it, and a hole with nothing in it is measured as well. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const placed = D.require('tests/fixtures/placed-fills');
  const round = (/** @type {number[]} */ p) => p.map((v) => Math.round(v * 1000) / 1000 + 0);
  const planOf = async (/** @type {any} */ made) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(made.text))).storeys[0];
  const HOUSE = { name: 'Plan 1', floor: 0, box: [0, -0.15, 6, 5], walls: [0, -0.15, 6, -0.15, 6, -0.15, 6, 5, 6, 5, 0, 5, 0, 5, 0, -0.15], rooms: [] };
  const FACTS = { model: 'Provhuset', file: 'provhuset.ifc', sha256: 'ab'.repeat(32), date: '2026-12-25' };
  const sheetOf = async (/** @type {any} */ step, more = {}) => { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return sheets.planSheetOf(HOUSE, Object.assign({ facts: FACTS, step, sheet: [1, 1] }, more)).facts; };

  for (const way of Object.keys(placed.WAYS)) test(`Holes on drawings: a window placed ${way} is measured where its hole is (P-2561)`, async (assert) => {
    const step = await planOf(placed.make(way)); const f = step.fills[0];
    const ends = [f.origin, [f.origin[0] + Math.cos(f.angle) * f.width, f.origin[1] + Math.sin(f.angle) * f.width]].map(round).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(ends, [[1, 0], [2, 0]], 'its width from end to end of the hole');
    assert.deepEqual((await sheetOf(step)).chains, [{ side: '-y', measures: [1000, 1000, 4000] }]);
  });

  test('Holes on drawings: a door hangs in its hole however it is placed (P-2561)', async (assert) => {
    const marks = D.require('viz/plan-marks'); const hinge = { corner: 1, middle: 1, turned: 2, 'turned middle': 2, backwards: 1, 'middle without an outline': 1, 'corner without an outline': 1 };
    for (const [way, x] of Object.entries(hinge)) {
      const step = await planOf(placed.make(way, { door: true })); const f = step.fills[0]; const o = step.outlines.find((/** @type {any} */ y) => y.id === f.id);
      const { lines } = marks.symbolOf(f, { rings: o ? o.rings : null }); const xs = lines.flat().map((/** @type {number[]} */ p) => p[0]);
      assert.deepEqual([round(lines[0][0])[0], round([Math.min(...xs), Math.max(...xs)])], [x, [1, 2]], way);
      // Its mirror image in the middle of the wall stands in the image of the hole.
      const to = D.require('data/plan-moves').imaged(f, (/** @type {number[]} */ p) => [6 - p[0], p[1]]);
      assert.deepEqual(round([to.origin[0], to.origin[0] + Math.cos(to.angle) * f.width].sort((a, b) => a - b)), [4, 5], way);
    }
  });

  test('Holes on drawings: a window whose hole is not read is measured by its own form (P-2561)', async (assert) => {
    for (const way of ['corner', 'middle', 'turned', 'backwards']) { const step = await planOf(placed.make(way, { unread: true })); assert.equal(step.voids.length, 0); assert.deepEqual((await sheetOf(step)).chains, [{ side: '-y', measures: [1000, 1000, 4000] }], way); }
  });

  test('Holes on drawings: a hole with nothing in it is measured, one that is bricked up is not, and its piece of wall is no wall of its own (P-2561)', async (assert) => {
    assert.deepEqual((await sheetOf(await planOf(placed.make('')))).chains, [{ side: '-y', measures: [1000, 1000, 4000] }], 'an empty hole');
    const made = placed.make('middle', { piece: true }); const step = await planOf(made);
    const seen = async (/** @type {any[]} */ ...hidden) => { const f = await sheetOf(step, { shown: (/** @type {number} */ id) => !hidden.includes(id) }); return [f.chains, f.walls]; };
    const chain = [{ side: '-y', measures: [1000, 1000, 4000] }];
    assert.deepEqual(await seen(made.piece), [chain, [6000]], 'with the window');
    assert.deepEqual(await seen(made.fill), [[], [6000]], 'with the piece of wall');
    assert.deepEqual(await seen(made.fill, made.piece), [chain, [6000]], 'with neither');
    assert.deepEqual(await seen(made.fill, made.piece, made.host), [[], []], 'nor of a wall that is not shown');
  });

  test('Holes on drawings: a demolition plan measures the piece of wall that is to be sawn out, in the chain of an outer wall and along an inner one (P-2582)', async (assert) => {
    const made = placed.make('', { piece: true }); const step = await planOf(made); const style = (/** @type {number} */ id) => ({ cls: 'IfcWall', cut: 0.5, seen: 0.25, mark: id === made.piece ? 'demolish' : '', color: '#000000', dash: [], material: '', hatch: null });
    const seen = async (/** @type {any} */ more) => { const f = await sheetOf(step, Object.assign({ style }, more)); return [f.chains, f.walls]; }; const chain = [{ side: '-y', measures: [1000, 1000, 4000] }];
    assert.deepEqual(await seen({ phase: 'demolition' }), [chain, [6000]], 'in an outer wall');
    assert.deepEqual([await seen({}), await seen({ phase: 'demolition', style: undefined })], [[[], [6000]], [[], [6000]]], 'not on another plan, nor a piece that stays');
    const inside = Object.assign({}, HOUSE, { box: [0, -5, 6, 5], walls: [0, -5, 6, -5, 6, -5, 6, 5, 6, 5, 0, 5, 0, 5, 0, -5] }); const sheets = D.require('viz/model-sheets');
    const inner = (/** @type {any} */ drawing, phase = 'demolition') => { const f = sheets.planSheetOf(inside, { facts: FACTS, step, sheet: [1, 1], style, phase, drawing }).facts; return [f.chains, f.walls]; };
    assert.deepEqual([inner(undefined), inner(undefined, 'after')], [[[], [1000, 1000, 4000]], [[], [6000]]], 'in an inner wall');
    assert.deepEqual(['rooms', 'outer', 'none'].map((measures) => inner({ kind: 'plan', measures })[1]), [[1000, 1000, 4000], [], []], 'with the rooms\' measures too, and not where only the outside is measured');
  });
})();
