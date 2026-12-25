// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for how a model looks in 3D (P-354, viz/model-looks): the surfaces a section cuts filled where the element is solid and not
 * where its surface is open, the lines and the shade over the picture, and Bearbeta's panel 3D-bilden, whose choices follow the view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { withBoxes, pixels, meshes } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const apart = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
  const differing = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 12) n++; return n; };
  /** A solid box to the left, and one without its underside to the right. */
  const PAIR = [{ id: 1, min: [0, 0, 0], max: [4, 4, 4] }, { id: 2, min: [6, 0, 0], max: [10, 4, 4], leave: [0] }];

  test('looks: which elements are closed is read from their triangles (P-354)', async (assert) => {
    const open = await D.require('viz/model-looks').openElements(await D.require('viz/model-draw').indexed(meshes(PAIR)));
    assert.deepEqual(Array.from(open), [2]);
  });

  test('looks: a section fills the solid element and not the open one, and can be shown unfilled (P-354)', async (assert) => {
    await withBoxes(PAIR, async (hd) => {
      const canvas = hd.renderer.domElement;
      hd.standardView('top');
      hd.setSection([{ location: [0, 0, 2], direction: [0, 0, 1] }]);
      await hd.ready(); hd.redraw();
      assert.equal(canvas.getAttribute('data-model-looks'), 'caps:1', 'a picture taken once waits for the filled section');
      const put = (x) => { const p = hd.screenOf([x, -2, 2]); return [p[0] / canvas.clientWidth, p[1] / canvas.clientHeight]; };
      const [sx, sy] = put(2); const [ox, oy] = put(8);
      const filled = pixels(hd);
      const cap = filled.at(sx, sy); const ground = filled.at(0.02, 0.02);
      assert.ok(Math.abs(cap[0] - cap[1]) < 60, 'the cut surface has the cap\'s colour and not the element\'s: ' + cap);
      assert.ok(apart(cap, ground) > 20, 'and not the ground\'s: ' + cap + ' / ' + ground);
      assert.ok(apart(filled.at(ox, oy), ground) < 4, 'the open box has no inside to fill, so the ground shows through it: ' + filled.at(ox, oy));
      hd.setLooks({ caps: false });
      const empty = pixels(hd);
      assert.equal(canvas.getAttribute('data-model-looks'), '');
      assert.ok(empty.at(sx, sy)[0] - empty.at(sx, sy)[1] > 60, 'unfilled, the box\'s inside shows: ' + empty.at(sx, sy));
      assert.equal(hd.view().looks.caps, false, 'the view carries the choice');
      hd.setLooks({ caps: true }); hd.setSection([]);
      hd.redraw();
      assert.equal(canvas.getAttribute('data-model-looks'), '', 'nothing to fill without a section');
    });
  });

  test('looks: a plane has a cap only where it goes through an element, and the cap is the same without the rest (P-1674)', async (assert) => {
    const row = [0, 1, 2, 3].map((i) => ({ id: i + 1, min: [i * 6, 0, 0], max: [i * 6 + 4, 4, 4] }));
    await withBoxes(row, async (hd) => {
      const canvas = hd.renderer.domElement; const looks = () => { hd.redraw(); return canvas.getAttribute('data-model-looks'); };
      hd.standardView('front'); hd.setSection([{ location: [2, 0, 0], direction: [1, 0, 0] }]); await hd.ready();
      assert.equal(looks(), 'caps:1', 'through the first box');
      hd.setSection([{ location: [5, 0, 0], direction: [1, 0, 0] }]); assert.equal(looks(), '', 'between two boxes nothing is cut');
      const draw = D.require('viz/model-draw'); const box = hd.boundsIfc([1, 2], true, 30);
      hd.setSection(draw.boxPlanes(Object.assign(box, { turn: 30 }))); assert.ok(/^caps:[1-4]$/.test(looks()), 'a turned box round two of them cuts what its sides reach: ' + looks());
      // The same cut, seen from above, with the box that is cut alone and with the three others below and above the plane.
      const colour = () => { const p = hd.screenOf([2, -2, 2]); return pixels(hd).at(p[0] / canvas.clientWidth, p[1] / canvas.clientHeight); };
      hd.standardView('top'); hd.setSection([{ location: [0, 0, 2], direction: [0, 0, 1] }]); assert.equal(looks(), 'caps:1'); const all = colour();
      hd.setVisible([1]); assert.equal(looks(), 'caps:1', 'what is shown changes what is cut'); assert.ok(apart(colour(), all) < 4, 'the same surface: ' + colour() + ' / ' + all);
      hd.setVisible([]); assert.equal(looks(), '', 'nothing shown, nothing cut');
    });
  });

  test('looks: contours and shading are drawn over the picture, around what is chosen too, and go away again (P-354)', async (assert) => {
    await withBoxes([{ id: 1, min: [0, 0, 0], max: [8, 0.5, 8] }, { id: 2, min: [2, 0.5, 2], max: [4, 4, 4] }], async (hd) => {
      const canvas = hd.renderer.domElement;
      const plain = pixels(hd);
      hd.setLooks({ contours: true });
      const lines = pixels(hd);
      const drawn = differing(plain, lines);
      assert.equal(canvas.getAttribute('data-model-looks'), 'contours');
      assert.ok(drawn > 200 && drawn < plain.data.length / 4 * 0.2, 'lines, not surfaces: ' + drawn + ' pixels');
      hd.select([2]);
      const chosen = pixels(hd);
      assert.ok(differing(lines, chosen) > drawn / 4, 'the chosen element has its own');
      hd.select([]);
      hd.setLooks({ contours: false, shade: true });
      const shaded = pixels(hd);
      assert.equal(canvas.getAttribute('data-model-looks'), 'shade');
      let lighter = 0; let darker = 0;
      for (let i = 0; i < plain.data.length; i += 4) { const d = shaded.data[i] - plain.data[i]; if (d > 3) lighter++; if (d < -6) darker++; }
      assert.ok(darker > 200, 'corners are darker: ' + darker); assert.ok(lighter < darker / 20, 'and nothing lighter: ' + lighter);
      hd.setProjection('orthographic');
      assert.ok(pixels(hd).data.length > 0, 'also without perspective');
      hd.setProjection('perspective');
      hd.setLooks({ shade: false }); hd.redraw();
      assert.equal(canvas.getAttribute('data-model-looks'), '');
    });
  });

  test('looks: on a light surface the contours are dark in the dark theme too (P-1560)', async (assert) => {
    const page = document.documentElement; const before = page.getAttribute('data-theme');
    page.setAttribute('data-theme', 'dark');
    try {
      await withBoxes([{ id: 1, min: [0, 0, 0], max: [8, 0.5, 8], color: [0.85, 0.85, 0.8, 1] }, { id: 2, min: [2, 0.5, 2], max: [4, 4, 4], color: [0.85, 0.85, 0.8, 1] }], async (hd) => {
        const plain = pixels(hd); const width = hd.still().width; const height = plain.data.length / 4 / width;
        hd.setLooks({ contours: true });
        const lines = pixels(hd); let darker = 0; let lighter = 0;
        const sum = (p, x, y) => { const i = (y * width + x) * 4; return p.data[i] + p.data[i + 1] + p.data[i + 2]; };
        const ground = sum(plain, 1, 1); const surface = (x, y) => Math.abs(sum(plain, x, y) - ground) > 60;
        // Three pixels in from the ground, where a pixel is all surface: the edges between the two boxes.
        for (let y = 3; y < height - 3; y++) for (let x = 3; x < width - 3; x++) {
          if (![[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => surface(x + a, y + b))) continue;
          const d = sum(lines, x, y) - sum(plain, x, y); if (d < -60) darker++; if (d > 30) lighter++;
        }
        assert.ok(darker > 50, 'dark lines on the surfaces: ' + darker); assert.ok(lighter <= darker / 20, 'and no light ones: ' + lighter);
        hd.setLooks({ contours: false });
      });
    } finally { if (before) page.setAttribute('data-theme', before); else page.removeAttribute('data-theme'); }
  });

  test('looks: the panel 3D-bilden in Bearbeta turns them on, and a new drawing keeps them (P-354)', async (assert) => {
    const t = D.require('ui/i18n').t;
    const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Utseendehus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel;
      const btn = /** @type {HTMLElement} */ (root.querySelector('[data-model-scene-toggle]'));
      /** @type {any} */ (btn.querySelector('button')).click();
      const panel = await waitFor(() => root.querySelector('.dm-right [data-model-scene]'), 5000, 'the panel');
      assert.equal(btn.getAttribute('pressed'), 'true');
      const labels = Array.from(panel.querySelectorAll('[data-model-look]')).map((x) => x.getAttribute('label'));
      assert.deepEqual(labels, ['contours', 'shade', 'caps'].map((k) => t('model.scene.' + k)));
      /** @type {any} */ (panel.querySelector('[data-model-look="contours"] input')).click();
      assert.deepEqual(hd().looks(), { contours: true, shade: false, caps: true });
      const before = hd();
      shell.activate('hantera'); await wait(100); shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host') && hd() && hd() !== before && root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the view drawn again');
      await waitFor(() => hd().looks().contours, 5000, 'the choice kept');
      hd().setLooks({ contours: false }); D.require('ui/bearbeta/model-scene').looks.contours = false;
      return 'ok';
    } finally {
      root.remove();
      if (id) await datasets.remove(id);
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();
