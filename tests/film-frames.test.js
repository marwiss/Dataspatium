// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for pictures out of a film (P-153; data/film-frames): the times looked at, what counts as sharp, and the sharpest frame of
 * each interval, with a film made of drawings in place of the browser's player.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const harness = D.require('tests/harness');
  /** Every test waits for the group the modules are in. */
  const test = (/** @type {string} */ name, /** @type {(assert: any) => any} */ run) => harness.test(name, async (/** @type {any} */ assert) => { await D.ensure(['bearbeta']); return run(assert); });
  const film = () => D.require('data/film-frames');

  test('film frames: the times cover the film, no more pictures than asked, and a sharp picture beats a blurred one', (assert) => {
    const rows = film().timesOf(10, 2); assert.equal(rows.length, 5); assert.ok(rows[0][0] > 0 && rows[4][4] < 10 && rows.flat().every((t, i, l) => !i || t > l[i - 1])); assert.equal(film().timesOf(600, 1).length, film().MOST); assert.equal(film().timesOf(0.5, 2).length, 1);
    const w = 16; const picture = (f) => ({ data: Array.from({ length: w * w * 4 }, (_, i) => { const p = i >> 2; return i % 4 === 3 ? 255 : f(p % w); }) });
    assert.ok(film().sharpness(picture((x) => (x < 8 ? 0 : 255)), w, w) > 5 * film().sharpness(picture((x) => Math.max(0, Math.min(255, (x - 4) * 32))), w, w) && film().sharpness(picture(() => 90), w, w) === 0);
  });

  test('film frames: the sharpest frame of each interval becomes a picture named by its time, and stopping stops', async (assert) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = /** @type {any} */ (c.getContext('2d')); let closed = 0;
    // Sharp only at the third look of each interval, where the picture is red.
    const open = async () => ({ duration: 4, width: 640, height: 360, picture: c, close: () => { closed++; }, seek: async (t) => { const sharp = Math.abs((t % 2) - 1) < 0.01; g.fillStyle = '#888888'; g.fillRect(0, 0, 640, 360); if (sharp) { g.fillStyle = '#ff0000'; for (let x = 0; x < 640; x += 40) g.fillRect(x, 0, 20, 360); } } });
    const seen = []; const got = await film().frames(new File(['x'], 'varv.mp4'), { every: 2, open, progress: (i, n) => seen.push(`${i}/${n}`) });
    assert.deepEqual(got.map((f) => f.name), ['varv 00-01.0.jpg', 'varv 00-03.0.jpg']); assert.deepEqual(seen, ['1/2', '2/2']); assert.equal(closed, 1);
    const bitmap = await createImageBitmap(got[0]); assert.equal(bitmap.width, 640); g.drawImage(bitmap, 0, 0); const px = g.getImageData(10, 100, 1, 1).data; assert.ok(px[0] > 200 && px[1] < 80, 'the sharp frame'); bitmap.close();
    // Out of memory the browser gives no picture: that is said, no file holds the word null, and the film is closed.
    const toBlob = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = (done) => done(null);
    try { await assert.throws(() => film().frames(new File(['x'], 'a.mp4'), { every: 2, open }), new RegExp(D.t('photo.err.frame').slice(0, 20))); } finally { HTMLCanvasElement.prototype.toBlob = toBlob; } assert.equal(closed, 2);
    const stop = new AbortController(); stop.abort(); await assert.throws(() => film().frames(new File(['x'], 'a.mp4'), { open, signal: stop.signal })); assert.equal(closed, 3);
    await assert.throws(() => film().frames(new File(['no film'], 'a.mp4', { type: 'video/mp4' })), /play/);
  });
})();
