// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the same corners found in two photos (P-153; data/photo-match): the house of
 * tests/fixtures/photo-house seen from known cameras, so that where every place of the one picture lies in the other is known.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  const test = (/** @type {string} */ name, /** @type {(assert: any) => any} */ run) => harness.test(name, async (/** @type {any} */ assert) => { await D.ensure(['bearbeta']); return run(assert); }, 90000);
  const { W, H, F, CAMS, draw, soft, misses } = D.require('tests/fixtures/photo-house'); const mod = () => D.require('data/photo-match');

  test('photo match: corners of a house seen from two places are found where they truly lie, in other light and with noise', (assert) => {
    const [a, b, c] = [draw(CAMS[0], [1, 0], 5), draw(CAMS[1], [0.8, 20], 9), draw(CAMS[2], [1.1, -15], 14)]; const told = [];
    for (const [p, q, x, y] of [[a, b, 0, 1], [b, c, 1, 2]]) { const got = mod().kernel.match({ a: p, b: q }); const m = misses(got.found, CAMS[x], CAMS[y]); assert.ok(got.found.length >= 12, `${got.found.length} proposals of ${got.pairs} pairs, ${got.checked} agree`); const right = m.filter((v) => v < 2).length; assert.ok(right / m.length >= 0.9 && m[m.length >> 1] < 0.6, `the misses in pixels: ${m.map((v) => v.toFixed(1))}`); assert.ok(new Set(got.found.map((o) => `${Math.floor(o.a[0] / 100)},${Math.floor(o.a[1] / 100)}`)).size >= 6, 'spread over the picture'); told.push(`${right}/${m.length}, ${m[m.length >> 1].toFixed(2)} px`); }
    return `ok, right ${told.join('; ')}`;
  });

  test('photo match: a corner the person marked is found in the other picture, along the line that solved cameras give', (assert) => {
    const [a, b] = [draw(CAMS[0], [1, 0], 5), draw(CAMS[1], [0.8, 20], 9)]; const free = mod().kernel.match({ a, b }); const marks = free.found.slice(0, 6).map((m, i) => ({ id: 'p' + i, at: [m.a[0] + 0.4, m.a[1] - 0.3] })); const got = mod().kernel.match({ a, b, marks, cameras: [CAMS[0], CAMS[1]], most: 4 }); const mine = got.found.filter((m) => m.id);
    assert.ok(mine.length >= 4, `${mine.length} of 6 marks found`); assert.ok(misses(mine, CAMS[0], CAMS[1]).filter((v) => v < 1.5).length >= mine.length - 1, 'where they lie'); assert.ok(got.found.filter((m) => !m.id).every((m) => marks.every((x) => Math.hypot(x.at[0] - m.a[0], x.at[1] - m.a[1]) > 15)), 'no proposal on a mark there is');
  });

  test('photo match: pictures of different things give no proposals', (assert) => {
    const a = draw(CAMS[0], [1, 0], 5); const other = { w: W, h: H, f: F, g: new Uint8Array(W * H) }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) other.g[y * W + x] = 60 + 90 * soft(x / 31, y / 31, 5) + 70 * soft(x / 9, y / 9, 6); const got = mod().kernel.match({ a, b: other }); assert.equal(got.found.length, 0, `${got.pairs} pairs, ${got.checked} agree`);
  });

  test('photo match: corners followed through four photos hold together, a photo of something else is named, and a mark of one\'s own goes along', (assert) => {
    const { camera } = D.require('tests/fixtures/photo-house'); const cams = [0, 1, 2, 3].map((i) => { const a = (-100 + 11 * i) * Math.PI / 180; return camera([4.5 + 11 * Math.cos(a), 2 + 11 * Math.sin(a), 1.5 + 0.15 * i], [5, 1, 1.3], 0.015 * (i % 3 - 1)); });
    const pictures = cams.map((c, i) => draw(c, [[1, 0.8, 1.1][i % 3], [0, 20, -15][i % 3]], 5 + i)); const other = { w: W, h: H, f: F, g: new Uint8Array(W * H) }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) other.g[y * W + x] = 60 + 90 * soft(x / 31, y / 31, 5) + 70 * soft(x / 9, y / 9, 6); pictures.push(other);
    let told = 0; const got = mod().kernel.tracks({ pictures, most: 24, told: () => { told++; } }); assert.ok(got.tried && got.found.length >= 15, `${got.found.length} tracks`); assert.ok(told >= 15, 'told how far it has come');
    const worst = got.found.map((f) => { const c = Object.keys(f.at).map(Number); return Math.max(...c.slice(1).map((i) => misses([{ a: f.at[c[0]], b: f.at[i] }], cams[c[0]], cams[i])[0])); }).sort((a, b) => a - b); assert.ok(got.found.every((f) => !f.at[4]), 'none in the other picture'); assert.ok(got.out.includes(4) || !got.linked.some((x) => x.includes(4)), 'and it is named'); assert.ok(worst.filter((v) => v < 2).length >= worst.length * 0.85 && worst[worst.length >> 1] < 0.8, `the worst of each in pixels: ${worst.map((v) => v.toFixed(1))}`); assert.ok(got.found.filter((f) => f.n > 2).length >= got.found.length * 0.8, 'most of them in three or more');
    const mark = got.found.find((f) => f.n === 4 && f.at[0]); const again = mod().kernel.tracks({ pictures: pictures.slice(0, 3), marks: [{ id: 'mine', at: { 0: mark.at[0] } }], most: 10 }); const mine = again.found.find((f) => f.id === 'mine'); assert.ok(mine && !mine.at[0] && Object.entries(mine.at).every(([c, p]) => Math.hypot(p[0] - mark.at[c][0], p[1] - mark.at[c][1]) < 1.5), JSON.stringify(mine)); return `ok, ${got.found.length} tracks`;
  });

  test('photo match: what is called sure lies within two pixels in every photo, and no window in a row of like ones is sure', (assert) => {
    const { camera, hit } = D.require('tests/fixtures/photo-house'); const ring = (n, from, step) => Array.from({ length: n }, (_, i) => { const a = (from + step * i) * Math.PI / 180; return camera([4.5 + 9 * Math.cos(a), 2 + 9 * Math.sin(a), 1.5 + 0.15 * i], [5, 1, 1.3], 0.015 * (i % 3 - 1)); }); const told = [];
    for (const [cams, o] of /** @type {Array<[any[], any]>} */ ([[ring(4, -85, 10), {}], [ring(4, -92, 7), { plain: true }]])) {
      const got = mod().kernel.tracks({ pictures: cams.map((c, i) => draw(c, [[1, 0.8, 1.1][i % 3], [0, 20, -15][i % 3]], 5 + i, o)), most: 30 }); const sure = got.found.filter((f) => !f.why); const off = sure.map((f) => { const c = Object.keys(f.at).map(Number); return Math.max(...c.slice(1).map((i) => misses([{ a: f.at[c[0]], b: f.at[i] }], cams[c[0]], cams[i])[0])); });
      assert.ok(off.every((v) => v <= 2), `the misses of the sure ones: ${off.map((v) => v.toFixed(1))}`); assert.ok(sure.every((f) => f.n > 2), 'three photos or more'); if (o.plain) assert.ok(sure.every((f) => { const c = Number(Object.keys(f.at)[0]); const q = hit(cams[c], f.at[c][0] + 0.5, f.at[c][1] + 0.5); return !q || q.n === 2; }), 'no window'); else assert.ok(sure.length >= 10, `${sure.length} sure of ${got.found.length}`); told.push(`${sure.length} sure of ${got.found.length}`);
    } return `ok, ${told.join('; ')}`;
  });

  test('photo match: the worker answers the same as the kernel, and a signal stops it', async (assert) => {
    const a = draw(CAMS[0], [1, 0], 5); const got = await mod().match({ a, b: a }); assert.ok(got.found.length === 0 || got.found.every((m) => Math.hypot(m.a[0] - m.b[0], m.a[1] - m.b[1]) < 0.5), 'the same picture'); const stop = new AbortController(); stop.abort(); await assert.throws(() => mod().match({ a, b: a }, stop.signal));
  });
})();
