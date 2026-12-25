// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the printed markers (P-154; data/photo-markers, viz/photo-marker-sheet): put on the walls of the house of
 * tests/fixtures/photo-house and seen from known cameras, so that where every corner lies is known, and read back from their sheet.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  const test = (/** @type {string} */ name, /** @type {(assert: any) => any} */ run) => harness.test(name, async (/** @type {any} */ assert) => { await D.ensure(['bearbeta']); return run(assert); }, 90000);
  const { W, H, camera, draw, see, cornersOf } = D.require('tests/fixtures/photo-house'); const mod = () => D.require('data/photo-markers');
  const put = (side) => [{ id: 1, on: 0, u: 0.6, v: 2.1 }, { id: 7, on: 0, u: 4, v: 1.2, turn: 1 }, { id: 12, on: 0, u: 7.3, v: 0.6, turn: 2 }, { id: 20, on: 1, u: 1, v: 1.8, turn: 3 }, { id: 33, on: 1, u: 4.6, v: 0.9 }, { id: 48, on: 0, u: 2.2, v: 0.5 }].map((m) => Object.assign({ side }, m));
  const off = (found, all, cam) => found.flatMap((f) => cornersOf(all.find((m) => m.id === f.id)).map((p, i) => { const q = see(cam, p); return Math.hypot(q[0] - f.corners[i][0] - 0.5, q[1] - f.corners[i][1] - 0.5); }));

  test('photo markers: any two of the words differ in eleven cells or more, turned and mirrored too, and three wrong cells are put right', (assert) => {
    const { bitsOf, kernel, COUNT } = mod(); const words = Array.from({ length: COUNT }, (_, i) => bitsOf(i + 1)); const mirror = (b) => b.map((_, i) => b[Math.floor(i / 6) * 6 + 5 - i % 6]); const apart = (a, b) => a.reduce((s, v, i) => s + (v === b[i] ? 0 : 1), 0); let least = 99;
    words.forEach((w, i) => { for (let j = i; j < COUNT; j++) for (const face of [words[j], mirror(words[j])]) { let b = face; for (let k = 0; k < 4; k++) { if (i !== j || face !== words[j] || k) least = Math.min(least, apart(w, b)); b = kernel.turned(b); } } }); assert.equal(COUNT, 48); assert.ok(least >= 11, `${least}`);
    const bad = words[8].slice(); for (const i of [0, 17, 30]) bad[i] = 1 - bad[i]; assert.deepEqual(kernel.read(bad), { id: 8, turn: 0, wrong: 3 }); bad[5] = 1 - bad[5]; assert.equal(kernel.read(bad), null);
    // These words are on printed sheets: they may never change.
    assert.equal(words[0].join(''), '110010011110100000011100101110110001'); assert.equal(words[47].join(''), '111111001100001001100100110111101100');
  });

  test('photo markers: found with their corners to parts of a pixel, turned, in noise, half in shadow and through a lens that bends', (assert) => {
    const all = put(0.4); const told = [];
    for (const [o, noise, shade] of [[{}, 7], [{ k: -0.2 }, 25], [{}, 7, 4]]) { const cam = camera([9.5, -8, 1.6], [6, 1, 1.4], 0.1, o); const got = mod().kernel.find(draw(cam, [0.7, 10], 5, { markers: all, noise, shade })); assert.ok(got.found.length >= 4 && got.found.every((f) => all.some((m) => m.id === f.id)), `found ${got.found.map((f) => f.id)}`); const e = off(got.found, all, cam).sort((a, b) => a - b); assert.ok(e[e.length >> 1] < 0.35 && e[e.length - 1] < 1.2, `misses ${e.map((v) => v.toFixed(2))}`); told.push(`${got.found.length} markers, ${e[e.length >> 1].toFixed(2)} px`); }
    return `ok, ${told.join('; ')}`;
  });

  test('photo markers: one in a mirror is none, one number in two places is left out, and a wall without markers gives nothing', (assert) => {
    const cam = camera([4, -8, 1.6], [4, 1, 1.3]); const all = put(0.4); assert.equal(mod().kernel.find(draw(cam, [1, 0], 5, { markers: all.map((m) => Object.assign({ mirror: true }, m)) })).found.length, 0); assert.deepEqual(mod().kernel.find(draw(cam, [1, 0], 5)), { found: [], twice: [] });
    const two = put(0.4); two[1].id = 1; const got = mod().kernel.find(draw(cam, [1, 0], 5, { markers: two })); assert.deepEqual(got.twice, [1]); assert.ok(got.found.length && got.found.every((f) => f.id !== 1), 'the others are there');
  });

  test('photo markers: their size alone gives the scale of the whole house, and one of another size is pointed out', (assert) => {
    const all = put(0.4).concat([{ side: 0.4, id: 5, on: 1, u: 3, v: 2 }]); const cams = [[3, -8], [7, -7], [10, -6], [13, -5]].map(([x, y], i) => camera([x, y, 1.5 + 0.2 * i], [6.5, 1.2, 1.3], 0.03 * (i % 2)));
    const points = /** @type {any[]} */ ([]); cams.forEach((c, i) => { for (const f of mod().kernel.find(draw(c, [1, 0], 5 + i, { markers: all })).found) f.corners.forEach((p, k) => { let x = points.find((y) => y.id === `${f.id}:${k}`); if (!x) points.push(x = { id: `${f.id}:${k}`, marker: { id: f.id, corner: k }, marks: {} }); x.marks[`${i}`] = [p[0] + 0.5, p[1] + 0.5]; }); });
    const model = D.require('ui/bearbeta/photo-model'); const data = Object.assign(model.dataOf(null), { points, markers: { side: 0.4 } }); const pics = cams.map((c, i) => ({ name: `${i}`, w: W, h: H, f: c.f, trust: 0.05 })); const { task } = model.taskOf(data, pics); assert.ok(task.measures.length >= 16 && task.measures.every((m) => !m.check && m.length === 0.4));
    const solve = D.require('data/photo-solve').kernel.solve; const got = solve(task); const at = (id) => got.points.find((p) => p.id === id).at; const far = (a, b) => Math.hypot(...at(a).map((v, i) => v - at(b)[i])); const real = Math.hypot(...cornersOf(all[5])[0].map((v, i) => v - cornersOf(all[2])[0][i])); assert.ok(Math.abs(far('48:0', '12:0') - real) < 0.05, `${far('48:0', '12:0')} for ${real} m`); const check = model.markerCheck(data, got); assert.ok(check.n >= 3 && Math.abs(check.mean - 1) < 0.01 && !check.odd.length, JSON.stringify(check));
    // With a measure of the person's own the markers check it instead. A marker drawn smaller is the odd one out.
    data.measures = [{ a: '48:0', b: '12:0', length: real * 1.1 }]; const other = model.taskOf(data, pics).task; assert.deepEqual([other.measures[0].check, other.measures[1].check], [false, true]); assert.ok(Math.abs(model.markerCheck(data, solve(other)).mean - 1.1) < 0.02, 'ten per cent apart');
    const twelve = got.measures.map((m) => (/^12:/.test(m.a) ? Object.assign({}, m, { solved: m.solved * 0.8 }) : m)); data.measures = []; assert.deepEqual(model.markerCheck(data, { measures: twelve }).odd, [12]); return `ok, ${Math.round((far('48:0', '12:0') - real) * 1000)} mm of ${real.toFixed(2)} m`;
  });

  test('photo markers: the worker gives places in the picture\'s own pixels, and a signal stops it', async (assert) => {
    const cam = camera([4, -8, 1.6], [4, 1, 1.3]); const all = put(0.4); const im = draw(cam, [1, 0], 5, { markers: all }); const seen = []; const [got] = await mod().find(1, async () => ({ w: im.w, h: im.h, g: im.g.slice(), k: 0.5 }), { progress: (n) => seen.push(n) }); assert.deepEqual(seen, [1]); assert.ok(got.found.length >= 3); const f = got.found[0]; const q = see(cam, cornersOf(all.find((m) => m.id === f.id))[0]); assert.ok(Math.hypot(f.corners[0][0] / 2 - q[0], f.corners[0][1] / 2 - q[1]) < 1, 'twice as large there'); const stop = new AbortController(); stop.abort(); await assert.throws(() => mod().find(1, async () => im, { signal: stop.signal }));
  });

  test('photo markers: every marker of the printed sheets is read back from the page', async (assert) => {
    const sheet = D.require('viz/photo-marker-sheet'); for (const [kind, count, pages, first] of /** @type {Array<[string, number, number, number[]]>} */ ([['a4x6', 12, 2, [1, 2, 3, 4, 5, 6]], ['a4', 6, 6, [1]], ['a3', 6, 6, [1]]])) {
      const got = sheet.build(count, kind); assert.equal(got.pages.length, pages); const svg = new DOMParser().parseFromString(got.pages[0], 'image/svg+xml').documentElement; assert.ok(!svg.querySelector('parsererror') && svg.textContent.includes(String(got.side)), 'the size in words');
      if (kind !== 'a4x6') continue; const image = new Image(); const url = URL.createObjectURL(new Blob([got.pages[0]], { type: 'image/svg+xml' })); try { image.src = url; await image.decode(); const c = document.createElement('canvas'); c.width = 840; c.height = 1188; const x = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); x.drawImage(image, 0, 0, 840, 1188); const d = x.getImageData(0, 0, 840, 1188).data; const g = new Uint8Array(840 * 1188); for (let i = 0; i < g.length; i++) g[i] = d[i * 4]; const read = mod().kernel.find({ w: 840, h: 1188, g }).found; assert.deepEqual(read.map((m) => m.id), first); assert.ok(read.every((m) => Math.abs(m.side - got.side * 4) < 1.5), 'of the size said'); } finally { URL.revokeObjectURL(url); }
    }
    const pdf = await sheet.pdf(2, 'a4', 'Markers'); assert.ok(pdf.size > 1000 && (await pdf.slice(0, 5).text()) === '%PDF-');
  });
})();
