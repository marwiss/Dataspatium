// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of viz/film (P-693): the steps, the size, a film recorded from small pictures made here, the pictures in a ZIP, and a recording cancelled. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['draw'], () => D.require('viz/film'));

  test('film: the steps reach the last day and stay within the most pictures, and the size is even and within its width', async (assert) => {
    const film = await load();
    assert.deepEqual([film.stepsOf(3, 7, 1), film.stepsOf(0, 15, 7), film.stepsOf(5, 5, 7), film.stepsOf(6, 5, 1)], [[3, 4, 5, 6, 7], [0, 7, 14, 15], [5], []]);
    const long = film.stepsOf(0, 40000, 1);
    assert.ok(long.length <= film.LIMITS.frames && long[long.length - 1] === 40000, String(long.length));
    const a = film.sizeOf(2561, 1441); const b = film.sizeOf(301, 200);
    assert.deepEqual([a.width, a.picture, a.height % 2, b.width % 2, b.height > 200], [1280, 720, 0, 0, true]);
    return 'ok';
  });

  test('film: pictures become a film where the browser can record, and PNG files in a ZIP in either case; one cancelled gives nothing', async (assert) => {
    const film = await load(); const drawn = [];
    const frame = (n) => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); g.fillStyle = n % 2 ? 'red' : 'blue'; g.fillRect(0, 0, 160, 90); drawn.push(n); return { image: c, text: 'dag ' + n, name: 'd' + n }; };
    const steps = []; const zip = await film.make([1, 2, 3], frame, { as: 'pictures', ms: 1, onStep: (n, of) => steps.push(n + '/' + of) });
    assert.deepEqual([zip.ext, zip.frames, steps, drawn], ['zip', 3, ['1/3', '2/3', '3/3'], [1, 2, 3]]);
    const files = await D.require('platform/storage/zip').readZip(zip.blob);
    assert.deepEqual(Object.keys(files), ['1-d1.png', '2-d2.png', '3-d3.png']);
    assert.ok(Object.values(files).every((x) => x[0] === 0x89 && x[1] === 0x50));
    assert.equal(await film.make([1, 2], frame, { as: 'pictures', ms: 1, signal: { cancelled: true } }), null);
    if (!film.typeOf()) return 'ok (this browser records no film)';
    const made = await film.make([1, 2, 3, 4], frame, { as: 'film', ms: 120 });
    assert.ok(/^(webm|mp4)$/.test(made.ext) && made.blob.size > 200 && made.blob.type.startsWith('video/') && made.seconds > 0.4, JSON.stringify([made.ext, made.blob.size, made.seconds]));
    if (made.ext === 'webm') assert.deepEqual([...new Uint8Array(await made.blob.slice(0, 4).arrayBuffer())], [0x1a, 0x45, 0xdf, 0xa3], 'a WebM file');
    const signal = { cancelled: false };
    assert.equal(await film.make([1, 2, 3], (n) => { if (n === 2) signal.cancelled = true; return frame(n); }, { as: 'film', ms: 30, signal }), null);
    return 'ok';
  }, 60000);

  test('film: pictures that take long to draw do not make the film longer than its times (P-2481)', async (assert) => {
    const film = await load(); if (!film.typeOf()) return 'skipped: this browser records no film';
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = /** @type {any} */ (c.getContext('2d'));
    const slow = async (/** @type {number} */ n) => { await new Promise((r) => setTimeout(r, 400)); g.fillStyle = n % 2 ? 'red' : 'blue'; g.fillRect(0, 0, 160, 90); return { image: c, text: 'bild ' + n }; };
    const t0 = performance.now(); const made = await film.make([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], slow, { as: 'film', ms: 100 }); const took = (performance.now() - t0) / 1000;
    // The file has no length of its own: the player finds it when it is asked for the end.
    const video = document.createElement('video'); video.muted = true; const url = URL.createObjectURL(made.blob); let length = 0;
    try {
      video.src = url; await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error('the film cannot be played')); setTimeout(() => reject(new Error('the film did not load')), 20000); });
      if (!Number.isFinite(video.duration)) { video.currentTime = 1e7; const until = Date.now() + 20000; while (!Number.isFinite(video.duration) && Date.now() < until) await new Promise((r) => setTimeout(r, 50)); }
      length = video.duration;
    } finally { video.removeAttribute('src'); URL.revokeObjectURL(url); }
    // Ten pictures of a tenth of a second; the first slow one still counts, since nobody knew.
    assert.ok(took > 4 && length > 0.6 && length < 2.4 && made.seconds < 2.4, `the film is ${length} s, said ${made.seconds} s, drawn in ${took} s`); return `${length.toFixed(2)} s`;
  }, 90000);

  test('film: a model being drawn again when the recording is asked for is waited for, not taken for a view that is not in 3D', async (assert) => {
    await D.ensure(['ai', 'draw', 'bearbeta']); const fixture = D.require('tests/strip-fixture');
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90; let there = false; let asked = 0;
    const view = D.require('ui/bearbeta/schedule-view').create({ name: () => 'Huset', onDay: () => {}, choose: () => {}, add: async () => ({}), make: () => {}, onClose: () => {}, still: () => (there ? canvas : null),
      drawn: async () => { asked++; await new Promise((r) => setTimeout(r, 20)); there = true; return true; } });
    document.body.appendChild(view.el);
    try {
      await view.show('a', async () => fixture.file(fixture.PLAN)); view.openForm('film'); const form = view.form().view; await form.ready;
      form.state.as = 'pictures'; form.state.by = '7'; const made = await form.record();
      assert.ok(made && made.ext === 'zip' && asked >= 1, form.state.error);
    } finally { if (view.destroy) view.destroy(); view.el.remove(); }
    return 'ok';
  }, 60000);
})();
