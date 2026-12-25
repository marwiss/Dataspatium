// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the shape in Jämför versioner (P-1829), without a model: the surfaces are compared and not the measures, a move and a turn
 * are told from a new shape, and the change nearly all elements share, the table and the sentences (P-1830, P-1831).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const words = D.require('data/diff-words');
  const t = D.require('ui/i18n').t;

  /** A box of outward triangles, or one with a square hole straight through it from below. */
  function box(x, y, z, l, w, h, hole = null) {
    const pos = []; const idx = [];
    const quad = (a, b, c, d) => { const k = pos.length / 3; for (const p of [a, b, c, d]) pos.push(p[0], p[1], p[2]); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const side = (x0, y0, x1, y1, out) => { const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; for (let i = 0; i < 4; i++) { const [a, b] = out ? [p[i], p[(i + 1) % 4]] : [p[(i + 1) % 4], p[i]]; quad([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h]); } };
    const flat = (x0, y0, x1, y1) => { quad([x0, y0, z + h], [x1, y0, z + h], [x1, y1, z + h], [x0, y1, z + h]); quad([x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]); };
    side(x, y, x + l, y + w, true);
    if (hole) { const [a, b, s] = hole; side(a, b, a + s, b + s, false); flat(x, y, x + l, b); flat(x, b + s, x + l, y + w); flat(x, b, a, b + s); flat(a + s, b, x + l, b + s); } else flat(x, y, x + l, y + w);
    return [{ pos: Float64Array.from(pos), idx: Uint32Array.from(idx) }];
  }
  const turned = (parts, deg, dx = 0, dy = 0) => parts.map((p) => { const c = Math.cos(deg * Math.PI / 180); const s = Math.sin(deg * Math.PI / 180); const pos = p.pos.slice(); for (let i = 0; i < pos.length; i += 3) { const [x, y] = [pos[i], pos[i + 1]]; pos[i] = c * x - s * y + dx; pos[i + 1] = s * x + c * y + dy; } return { pos, idx: p.idx }; });
  const at = (x, y, z) => [x, y, z, 1, 0, 0, 0, 0, 1];
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

  test('shape compare: a hole, a new height and a slant are other shapes, another order of the triangles is not', async (assert) => {
    const core = D.require('analysis/shape-compare').create();
    const slab = box(0, 0, 0, 6, 4, 0.2);
    assert.equal(core.compare(slab, box(0, 0, 0, 6, 4, 0.2)).how, 'same');
    const other = [{ pos: slab[0].pos.slice(), idx: Uint32Array.from(Array.from({ length: slab[0].idx.length / 3 }, (_x, i) => Array.from(slab[0].idx.slice(i * 3, i * 3 + 3))).reverse().flat()) }];
    assert.equal(core.compare(slab, other).how, 'same', 'the triangles in another order');
    assert.equal(core.compare(slab, box(0, 0, 0, 6, 4, 0.2).map((p) => ({ pos: p.pos.map((v) => v + 0.0004), idx: p.idx }))).how, 'same', 'within a millimetre');
    const holed = core.compare(box(0, 0, 0, 6, 4, 0.2, [2, 1, 0.5]), slab);
    assert.equal(holed.how, 'changed', 'a hole through it, though no outer corner has moved');
    assert.ok(near(holed.here.volume, 4.8 - 0.05) && near(holed.there.volume, 4.8) && holed.still, JSON.stringify(holed));
    assert.deepEqual(holed.here.size.map((v) => Math.round(v * 1000) / 1000), [6, 4, 0.2], 'the same outer measures');
    const taller = core.compare(box(1, 1, 0, 0.6, 0.6, 1.8), box(1, 1, 0, 0.6, 0.6, 1.35), at(1.3, 1.3, 0.9), at(1.3, 1.3, 0.675));
    assert.ok(taller.how === 'changed' && taller.still, 'taller on the same floor has not moved, though its placement in the middle has');
    assert.ok(!core.compare(box(1, 3, 0, 0.6, 0.6, 1.8), box(1, 1, 0, 0.6, 0.6, 1.35)).still, 'taller and moved');
    assert.equal(core.compare(null, null).how, 'none'); assert.equal(core.compare(slab, null).there, null, 'a shape where there was none');
    return 'ok';
  });

  test('shape compare: a mere move and a turn are told from a new shape, by the placement or in the file\'s own numbers', async (assert) => {
    const core = D.require('analysis/shape-compare').create();
    const far = 6500000; const wall = box(far, 700000, 10, 4, 0.2, 2.5);
    assert.equal(core.compare(box(far + 3, 700000, 10, 4, 0.2, 2.5), wall, at(far + 3, 700000, 10), at(far, 700000, 10)).how, 'own', 'moved as its placement says, far from the origin');
    const moved = core.compare(box(far, 700000.25, 10, 4, 0.2, 2.5), wall);
    assert.ok(moved.how === 'moved' && near(moved.here[1] - moved.there[1], 0.25, 1e-4) && near(moved.here[0], moved.there[0], 1e-4), JSON.stringify(moved));
    const base = box(0, 0, 0, 4, 0.2, 2.5);
    for (const deg of [30, 90, -45]) { const got = core.compare(turned(base, deg, 7, 2), base); assert.ok(got.how === 'turned' && (near(got.angle, deg, 1e-3) || near(Math.abs(got.angle - deg), 180, 1e-3)), deg + ' ' + JSON.stringify(got)); }
    const both = core.compare(turned(box(0, 0, 0, 4.1, 0.2, 2.5), 90), base);
    assert.equal(both.how, 'changed', 'turned and longer'); assert.deepEqual(both.here.size.map((v) => Math.round(v * 1000) / 1000), [4.1, 0.2, 2.5], 'its length along itself, whichever way it lies');
    return 'ok';
  });

  test('shape compare: a body of many triangles is answered within time, and one dent is found', async (assert) => {
    const core = D.require('analysis/shape-compare').create(); const N = 160;
    const ball = (dent, back) => {
      const pos = []; const quads = [];
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = Math.PI * i / N; const v = 2 * Math.PI * j / N; const r = dent && i === 80 && j === 40 ? 1.97 : 2; pos.push(r * Math.sin(u) * Math.cos(v), 1.3 * r * Math.sin(u) * Math.sin(v), r * Math.cos(u)); }
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; quads.push([a, a + 1, a + N + 1], [a + 1, a + N + 2, a + N + 1]); }
      return [{ pos: Float64Array.from(pos), idx: Uint32Array.from((back ? quads.reverse() : quads).flat()) }];
    };
    const t0 = performance.now();
    assert.equal(core.compare(ball(false), ball(false, true)).how, 'same'); assert.equal(core.compare(ball(true, true), ball(false)).how, 'changed');
    const ms = performance.now() - t0; assert.ok(ms < 20000, ms + ' ms');
    return Math.round(ms) + ' ms';
  }, 40000);

  // ---- what nearly all share, the table and the sentences
  const el = (i, fields) => ({ guid: 'G' + i, id: i, typ: 'IfcWall', namn: 'Vägg ' + i, vaning: 'Plan 1', idThere: i, fields, moreFields: 0 });
  const diffOf = (changed, more = {}) => { const tally = words.tally(); for (const e of changed) tally.add(e.fields); return Object.assign({ onlyHere: [], onlyThere: [], changed, common: tally.common(), counts: { here: 20, there: 20, onlyHere: 0, onlyThere: 0, changed: changed.length }, other: { label: 'Före' } }, more); };

  test('diff words: a change nearly all elements share is one, whether the values are one, new on each, or a move of the whole model', async (assert) => {
    const number = (i) => ({ name: 'Elementnummer.Nummer', here: String(9000 + i), there: null });
    const fire = { name: 'Pset_WallCommon.FireRating', here: 'EI60', there: 'EI30' };
    const list = Array.from({ length: 11 }, (_x, i) => el(i + 1, [number(i)].concat(i < 2 ? [fire] : [])));
    const d = diffOf(list);
    assert.deepEqual(d.common, [{ name: 'Elementnummer.Nummer', kind: 'new', n: 11, here: null, there: null }], 'the number of its own on each, and not the fire rating of two');
    assert.ok(words.commonText(d.common[0]).includes('Elementnummer.Nummer') && words.commonText(d.common[0]).includes('11'));
    assert.deepEqual(list.map((e) => e.fields.filter((f) => !words.isOf(d.common[0], f)).length).filter(Boolean), [1, 1], 'two have changes of their own');
    const same = diffOf(Array.from({ length: 6 }, (_x, i) => el(i, [fire])));
    assert.deepEqual(same.common.map((c) => [c.kind, c.n, c.here, c.there]), [['same', 6, 'EI60', 'EI30']]);
    const move = diffOf(Array.from({ length: 6 }, (_x, i) => el(i, [{ name: 'placering', here: `${i}.250`, there: `${i}.000`, by: '0.250, 0.000, 0.000' }])));
    assert.ok(move.common.length === 1 && move.common[0].by === '0.250, 0.000, 0.000' && words.commonText(move.common[0]).includes('0.250'), 'each at a place of its own, moved alike');
    assert.deepEqual(diffOf(Array.from({ length: 4 }, (_x, i) => el(i, [fire]))).common, [], 'four elements are told each');
    assert.deepEqual(diffOf(Array.from({ length: 6 }, (_x, i) => el(i, [{ name: 'namn', here: 'A' + i, there: 'B' + i }]))).common, [], 'six elements with new names of their own are six changes');
    assert.deepEqual(diffOf(Array.from({ length: 6 }, (_x, i) => el(i, [{ name: 'GlobalId', here: 'A' + i, there: 'B' + i }]))).common.map((c) => c.kind), ['each']);
    return 'ok';
  });

  test('diff words: the table has a row per change with before and after, and the sentences are plain text in the order the changes went', async (assert) => {
    const changed = [el(1, [{ name: 'namn', here: 'Ny', there: 'Gammal' }, { name: 'form', here: '4 × 0,2 × 2,6 m', there: '4 × 0,2 × 2,5 m' }])];
    const gone = Object.assign(el(7, []), { typ: 'IfcSlab', namn: 'Platta\n\u202e"; =1+1', vaning: '' });
    const d = diffOf(changed, { onlyThere: [gone], onlyHere: [el(8, [])], counts: { here: 9, there: 9, onlyHere: 1, onlyThere: 1, changed: 1 } });
    const table = words.rows(d);
    assert.deepEqual(table.columns.length, 8);
    assert.deepEqual(table.rows.map((r) => [r[0], r[1], r[5], r[6], r[7]]), [[t('compare.kind.label.removed'), 'G7', '', '', ''], [t('compare.kind.label.changed'), 'G1', words.nameOf('namn'), 'Gammal', 'Ny'],
      [t('compare.kind.label.changed'), 'G1', words.nameOf('form'), '4 × 0,2 × 2,5 m', '4 × 0,2 × 2,6 m'], [t('compare.kind.label.added'), 'G8', '', '', '']]);
    const back = words.rows(d, { from: 'here' });
    assert.deepEqual([back.rows[0][1], back.rows[1][6], back.rows[1][7], back.rows[3][1]], ['G8', 'Ny', 'Gammal', 'G7'], 'from this version to the other');
    const text = words.sentences(d, { name: 'Nu' }); const lines = text.split('\n');
    assert.equal(lines.length, 4, text);
    assert.ok(lines[0].includes('Före') && lines[0].includes('Nu') && lines[0].indexOf('Före') < lines[0].indexOf('Nu'), lines[0]);
    assert.ok(!/[\u0000-\u0009\u202e]/.test(text) && lines[1].includes('Platta "; =1+1'), 'a line break and a turned text in a name stay out: ' + lines[1]);
    assert.ok(lines[2].includes('Gammal') && lines[2].includes('2,6 m') && lines[2].includes('Plan 1'), lines[2]);
    const many = diffOf(Array.from({ length: 30 }, (_x, i) => el(i, [{ name: 'namn', here: 'A' + i, there: 'B' + i }])));
    const short = words.sentences(many, { name: 'Nu', most: 10 }).split('\n');
    assert.ok(short.length === 12 && short[11].includes('20'), 'what there was no room for is counted: ' + short[11]);
    return text;
  });
})();
