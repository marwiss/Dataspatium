// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Punkternas färg (P-1097, viz/cloud-colors and ui/bearbeta/cloud-color): a LAS file's intensity follows its points into the
 * dataset; the points drawn are coloured by height, intensity, class or one colour without the file being read again, and back to their
 * own; and the choice in Bearbeta's inspector does it, keeps it over a new drawing and leaves the dataset as it was.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 50)); } };
  /** LAS 1.2, point format 0: points as [x, y, z, class, intensity]. */
  function lasFile(points, name) {
    const at = 227; const b = new Uint8Array(at + points.length * 20); const dv = new DataView(b.buffer);
    [0x4c, 0x41, 0x53, 0x46].forEach((v, i) => { b[i] = v; }); b[24] = 1; b[25] = 2;
    dv.setUint16(94, 227, true); dv.setUint32(96, at, true); dv.setUint16(105, 20, true); dv.setUint32(107, points.length, true);
    for (let k = 0; k < 3; k++) { dv.setFloat64(131 + k * 8, 0.01, true); const v = points.map((p) => p[k]); dv.setFloat64(179 + k * 16, Math.max(...v), true); dv.setFloat64(187 + k * 16, Math.min(...v), true); }
    points.forEach((p, i) => { const r = at + i * 20; for (let k = 0; k < 3; k++) dv.setInt32(r + k * 4, Math.round(p[k] * 100), true); dv.setUint16(r + 12, p[4], true); b[r + 14] = 9; b[r + 15] = p[3]; });
    return new File([b], name);
  }
  /** A slope of ground with a house and a hedge on it, a point every quarter of a metre. */
  function site() {
    const out = [];
    for (let i = 0; i < 160; i++) for (let j = 0; j < 120; j++) {
      const x = i / 4; const y = j / 4; const ground = 20 + x * 0.12 + Math.sin(y / 4) * 0.5; const house = x > 12 && x < 24 && y > 8 && y < 18; const hedge = !house && y > 25 && y < 27;
      out.push([x, y, house ? 28 + (5 - Math.abs(y - 13)) * 0.6 : hedge ? ground + 1.5 + ((i * 7 + j * 3) % 5) / 10 : ground, house ? 6 : hedge ? 4 : 2, house ? 52000 : hedge ? 9000 : 20000 + ((i * 13 + j * 29) % 40) * 200]);
    }
    return out;
  }

  test('cloud color: the points are coloured anew from what is drawn (P-1097)', async (assert) => {
    const datasets = D.require('data/datasets'); const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const cc = D.require('viz/cloud-colors');
    const points = [[0, 0, 0, 2, 100], [1, 0, 5, 2, 200], [2, 0, 10, 6, 300]];
    const meta = await D.require('io/import').run(lasFile(points, 'tre.las'), {}, null, 'Tre punkter');
    try {
      const m = await draw.meshesOf(meta.id); const no = cc.clouds(m)[0]; const b = m.batches[no];
      assert.deepEqual(Array.from(b.intensity), [100, 200, 300], 'the scanner\'s own numbers follow the points');
      assert.deepEqual(cc.ways(m), ['own', 'height', 'intensity', 'class', 'one']);
      assert.deepEqual(cc.endsOf(m, 'height'), [0, 10]); assert.deepEqual(cc.endsOf(m, 'intensity'), [100, 300]);
      const lin = (c) => c.map((v) => cc.LINEAR[v]); const at = (list, i) => Array.from(list.subarray(i * 3, i * 3 + 3));
      const height = await cc.colorsOf(m, no, 'height', { ends: [0, 10] });
      assert.deepEqual([at(height, 0), at(height, 2)], [lin(cc.RAMP[0]), lin(cc.RAMP[4])], 'low and high at the ends of the ramp');
      const light = await cc.colorsOf(m, no, 'intensity', { ends: [100, 300] });
      assert.ok(light[0] < light[3] && light[3] < light[6] && light[6] < 200 && light[0] > 0, 'darker to lighter, neither black nor white: ' + Array.from(light));
      const cls = await cc.colorsOf(m, no, 'class');
      assert.deepEqual([at(cls, 0), at(cls, 2)], [lin(cc.CLASS_COLORS[2]), lin(cc.CLASS_COLORS[6])]);
      assert.deepEqual(at(await cc.colorsOf(m, no, 'one', { color: [255, 0, 0] }), 1), [255, 0, 0]);
      assert.equal(await cc.colorsOf(m, no, 'own'), null);
      // A cloud whose points all say the same intensity has none to show.
      const flat = await D.require('io/import').run(lasFile(points.map((p) => [...p.slice(0, 4), 7]), 'platt.las'), {}, null, 'Platt');
      try { assert.deepEqual(cc.ways(await draw.meshesOf(flat.id)), ['own', 'height', 'class', 'one']); } finally { await datasets.remove(flat.id); }
      return 'ok';
    } finally { await datasets.remove(meta.id); draw.clearCache(); }
  });

  test('cloud color: linked clouds are coloured together, each with its own range of intensity (P-1154)', async (assert) => {
    const datasets = D.require('data/datasets'); const draw = await D.ensure(['draw'], () => D.require('viz/model-draw')); const cc = await D.ensure(['model'], () => D.require('viz/cloud-colors')); const fed = D.require('data/federation'); const made = [];
    try {
      const one = await D.require('io/import').run(lasFile([[0, 0, 0, 2, 100], [1, 0, 5, 6, 200]], 'ett.las'), {}, null, 'Ett'); made.push(one.id);
      const two = await D.require('io/import').run(lasFile([[0, 0, 0, 2, 20000], [1, 0, 10, 4, 60000]], 'två.las'), {}, null, 'Två'); made.push(two.id);
      const m = await draw.federate(await draw.meshesOf(one.id), [{ slot: 1, meshes: await draw.meshesOf(two.id), geo: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 10, 0, 1] }]);
      assert.deepEqual([cc.clouds(m).length, cc.ways(m)], [2, ['own', 'height', 'intensity', 'class', 'one']]); assert.deepEqual(cc.endsOf(m, 'height'), [0, 20], 'the heights where the clouds stand together');
      const put = new Map(); const handle = { meshes: m, setPointColors: (no, c) => put.set(no, c) }; const panel = D.require('ui/bearbeta/cloud-color').create({ handle: () => handle, model: () => one, metaOf: (slot) => (slot ? two : one), failed: (err) => { throw err; } });
      const choose = async (way) => { put.clear(); panel.draw(); const sel = /** @type {any} */ (panel.el.querySelector('[data-cloud-color-way]')); sel.value = way; sel.dispatchEvent(new Event('change')); await waitFor(() => put.size === 2, 5000, way); return cc.clouds(m).map((no) => Array.from(put.get(no) || [])); };
      const lin = (c) => c.map((v) => cc.LINEAR[v]);
      const light = await choose('intensity'); assert.deepEqual(light[0], light[1], 'the darkest and the lightest of each'); assert.ok(light[0][0] < light[0][3], light[0].join(' '));
      const height = await choose('height'); assert.deepEqual([height[0].slice(0, 3), height[1].slice(3)], [lin(cc.RAMP[0]), lin(cc.RAMP[4])]);
      const cls = await choose('class'); assert.deepEqual([cls[0].slice(3), cls[1].slice(3)], [lin(cc.CLASS_COLORS[6]), lin(cc.CLASS_COLORS[4])], 'the classes of each file'); assert.equal(fed.split(Array.from(m.byElement.keys()).find((id) => fed.isLinked(id))).slot, 1);
      await choose('own'); assert.ok(Array.from(put.values()).every((c) => c === null), 'back to their own');
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id); draw.clearCache(); }
  });

  test('cloud color: two clouds of two million points each are coloured in turns that let the page breathe (P-1154)', async (assert) => {
    const cc = await D.ensure(['model'], () => D.require('viz/cloud-colors')); const N = 2000000; const slot = D.require('data/federation').SLOT;
    const batch = (up) => { const positions = new Float32Array(N * 3); const intensity = new Uint16Array(N); const index = new Uint32Array(N); for (let i = 0; i < N; i++) { positions[i * 3 + 1] = up + i / N * 10; intensity[i] = i & 65535; index[i] = i; } return { points: true, positions, intensity, index }; };
    const m = { batches: [batch(0), batch(10)], byElement: new Map([[3, [0, 0, N / 2]], [7, [0, N / 2, N / 2]], [slot + 5, [1, 0, N]]]) }; const said = [];
    for (const way of ['height', 'intensity', 'class', 'one']) {
      let turns = 0; const timer = setInterval(() => { turns++; }, 0); const t0 = performance.now(); const out = [];
      for (const no of cc.clouds(m)) out.push(await cc.colorsOf(m, no, way, { ends: cc.endsOf(m, way, way === 'intensity' ? no : undefined), colorOf: (id) => cc.ofClass(D.require('data/federation').split(id).id - 1) }));
      clearInterval(timer); const ms = performance.now() - t0; said.push(`${way} ${Math.round(ms)} ms, ${turns} turns`);
      assert.ok(out.every((c) => c && c.length === N * 3), way); assert.ok(ms < 200 || turns > 0, 'the page has its turn: ' + said.join('; '));
      if (way === 'class') assert.deepEqual([Array.from(out[0].slice(0, 3)), Array.from(out[0].slice(-3)), Array.from(out[1].slice(-3))], [2, 6, 4].map((c) => cc.CLASS_COLORS[c].map((v) => cc.LINEAR[v])), 'to the last point');
      if (way === 'height') assert.ok(out[0][0] !== out[1][0], 'one ramp over both');
    }
    return said.join('; ');
  }, 60000);

  test('cloud color: the choice in Bearbeta colours the view and keeps it over a new drawing (P-1097)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const cc = await D.ensure(['model'], () => D.require('viz/cloud-colors'));
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    let id = '';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(lasFile(site(), 'tomt.las'), {}, null, 'Skannad tomt')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset'); const before = (await datasets.get(id)).updatedAt;
      shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; const canvas = () => hd().renderer.domElement;
      const field = (sel) => /** @type {any} */ (root.querySelector('.dm-right ' + sel));
      await waitFor(() => field('[data-cloud-color-way]'), 8000, 'the choice');
      // Of the model's tools a point cloud has Mät, and none that writes IFC.
      await waitFor(() => root.querySelector('.dm-toolrow [data-model-tool="measure"]'), 8000, 'Mät');
      assert.equal(root.querySelectorAll('.dm-toolrow [data-model-tools-group], .dm-toolrow [data-model-tool="walldims"]').length, 0, 'no Bygg, no Ändra');
      assert.deepEqual(field('[data-cloud-color-way]').options.map((o) => o.label), [t('cloudcolor.own.by', { by: t('las.colorBy.class') }), t('cloudcolor.height'), t('cloudcolor.intensity'), t('cloudcolor.class'), t('cloudcolor.one')]);
      const now = () => { const m = hd().meshes; const no = cc.clouds(m)[0]; let found = null; hd().scene.traverse((x) => { if (x.isPoints && x.geometry.getAttribute('color')) found = x.geometry.getAttribute('color').array; }); return { shown: found, own: m.batches[no].colors }; };
      assert.equal(now().shown, now().own, 'its own colours to begin with');
      const choose = async (way) => { const sel = await waitFor(() => field('[data-cloud-color-way]'), 8000, 'the choice for ' + way); sel.value = way; sel.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => canvas().hasAttribute('data-model-point-colors') === (way !== 'own') && !field('[data-cloud-color] [role="status"]'), 8000, way); await new Promise((r) => setTimeout(r, 60)); };
      await choose('height');
      assert.ok(now().shown !== now().own, 'the view has a copy of its own');
      const legend = field('[data-cloud-color-legend]').textContent; assert.ok(/ m .* m$/.test(legend), 'the heights the ramp is between: ' + legend);
      await choose('intensity');
      await choose('one');
      const one = await waitFor(() => field('[data-cloud-color-one]'), 5000, 'the colour'); one.value = '#ff0000'; one.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => now().shown[0] === 255 && now().shown[1] === 0, 8000, 'every point red');
      // Another mode and back: the view is drawn again, and the points keep the colour.
      const was = hd(); shell.activate('hantera'); await new Promise((r) => setTimeout(r, 100)); shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube') && hd() !== was && now().shown && now().shown !== now().own && now().shown[0] === 255 && now().shown[1] === 0, 30000, 'kept');
      await choose('class'); await waitFor(() => (field('[data-cloud-color-legend]') || {textContent: ''}).textContent.includes(t('las.class.6')), 5000, 'the classes by name');
      await choose('own'); assert.equal(now().shown, now().own, 'back to its own');
      assert.equal((await datasets.get(id)).updatedAt, before, 'nothing is written');
      return 'ok';
    } finally { root.remove(); if (id) await datasets.remove(id); D.require('viz/model-draw').clearCache(); }
  }, 120000);
})();
