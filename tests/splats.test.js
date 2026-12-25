// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Gaussian splats (P-436): the three layouts written here byte by byte and read as the same splats (io/importers/splats),
 * damaged files refused, the ones that cover the most kept; the order from the farthest to the nearest; and in the 3D view
 * (viz/model-splats) the nearest over the farthest from either side, hidden by the model, cut by the section, picked and hidden, and
 * placed by hand beside a model (ui/bearbeta/link-place). Made-up splats only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;
  const C0 = 0.28209479177387814;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** Three splats in the file's own frame: place, scale, turn (x, y, z, w), colour and opacity; the second covers the most. */
  const H = Math.SQRT1_2;
  const THREE_OF = [
    { p: [1, 2, 3], s: [0.1, 0.2, 0.3], q: [0, 0, 0, 1], c: [255, 0, 0], a: 1 },
    { p: [-1, 0.5, 0], s: [0.5, 0.5, 0.25], q: [H, 0, 0, H], c: [0, 128, 255], a: 0.8 },
    { p: [0, 0, 0], s: [0.05, 0.05, 0.05], q: [0.5, 0.5, 0.5, 0.5], c: [255, 255, 255], a: 0.5 },
  ];
  function plyFile(list, name = 'rum.ply') {
    const props = ['x', 'y', 'z', 'nx', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
    const head = new TextEncoder().encode(`ply\nformat binary_little_endian 1.0\nelement vertex ${list.length}\n${props.map((p) => `property float ${p}\n`).join('')}end_header\n`);
    const body = new Float32Array(list.flatMap((x) => [...x.p, 0, ...x.c.map((v) => (v / 255 - 0.5) / C0), Math.log(x.a / (1 - Math.min(x.a, 0.9999))), ...x.s.map(Math.log), x.q[3], x.q[0], x.q[1], x.q[2]]));
    return new File([head, body], name);
  }
  function splatFile(list) {
    const b = new Uint8Array(list.length * 32); const dv = new DataView(b.buffer);
    list.forEach((x, i) => {
      for (let k = 0; k < 3; k++) { dv.setFloat32(i * 32 + k * 4, x.p[k], true); dv.setFloat32(i * 32 + 12 + k * 4, x.s[k], true); b[i * 32 + 24 + k] = x.c[k]; }
      b[i * 32 + 27] = Math.round(x.a * 255);
      [x.q[3], x.q[0], x.q[1], x.q[2]].forEach((v, k) => { b[i * 32 + 28 + k] = Math.min(255, Math.round(v * 128 + 128)); });
    });
    return new File([b], 'rum.splat');
  }
  async function spzFile(list, version, count = list.length) {
    const n = list.length; const pos = version === 1 ? 6 : 9; const rot = version === 3 ? 4 : 3; const b = new Uint8Array(16 + n * (pos + 7 + rot)); const dv = new DataView(b.buffer);
    dv.setUint32(0, 0x5053474e, true); dv.setUint32(4, version, true); dv.setUint32(8, count, true); b[13] = 12;
    list.forEach((x, i) => {
      for (let k = 0; k < 3; k++) {
        const v = Math.round(x.p[k] * 4096); const at = 16 + i * 9 + k * 3; b[at] = v & 255; b[at + 1] = (v >> 8) & 255; b[at + 2] = (v >> 16) & 255;
        b[16 + n * 10 + i * 3 + k] = Math.max(0, Math.min(255, Math.round(((x.c[k] / 255 - 0.5) / C0 * 0.15 + 0.5) * 255)));
        b[16 + n * 13 + i * 3 + k] = Math.round((Math.log(x.s[k]) + 10) * 16);
        if (version < 3) b[16 + n * 16 + i * 3 + k] = Math.round((x.q[k] + 1) * 127.5);
      }
      b[16 + n * 9 + i] = Math.round(x.a * 255);
      if (version === 3) {
        const left = x.q.reduce((m, v, k) => (Math.abs(v) > Math.abs(x.q[m]) ? k : m), 0); let c = left;
        for (let k = 0; k < 4; k++) if (k !== left) c = c * 1024 + (x.q[k] < 0 ? 512 : 0) + Math.round(511 * Math.abs(x.q[k]) / H);
        dv.setUint32(16 + n * 16 + i * 4, c, true);
      }
    });
    const packed = await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    return new File([packed], 'rum.spz');
  }
  const importer = () => D.ensure(['import'], () => D.require('io/importers/splats'));
  const readPly = async (file, o) => { const header = await D.require('io/importers/ply').header(file); const r = await importer(); if (!r.isSplatPly(header)) throw new Error('not known as splats'); return r.read(file, header, o); };
  /** A turn as the matrix's first column and last, so that a quaternion and its opposite are the same. */
  const turnOf = (q) => { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]; };

  test('splats: a trained PLY, SPLAT and SPZ of the same scene are read alike, the largest first, with up as up (P-436)', async (assert) => {
    const r = await importer();
    const files = { ply: await readPly(plyFile(THREE_OF)), splat: await r.read(splatFile(THREE_OF)), 'spz 2': await r.read(await spzFile(THREE_OF, 2)), 'spz 3': await r.read(await spzFile(THREE_OF, 3)) };
    for (const [name, got] of Object.entries(files)) {
      assert.deepEqual([got.total, got.shown, got.up], [3, 3, name.startsWith('spz') ? 'y' : '-y'], name);
      // Y down becomes Y up by half a turn about X.
      const flip = got.up === '-y' ? -1 : 1;
      [THREE_OF[1], THREE_OF[0], THREE_OF[2]].forEach((x, i) => {
        const want = [x.p[0], flip * x.p[1], flip * x.p[2]];
        assert.ok(want.every((v, k) => near(got.positions[i * 3 + k], v, 0.001)), `${name} ${i} place: ${Array.from(got.positions.slice(i * 3, i * 3 + 3))}`);
        assert.ok(x.s.every((v, k) => near(got.scales[i * 3 + k] / v, 1, 0.04)), `${name} ${i} scale`);
        const turned = turnOf(x.q).map((v, k) => (k % 3 ? flip * v : v)); const q = Array.from(got.turns.slice(i * 4, i * 4 + 4), (v) => v / 32767);
        assert.ok(turnOf(q).every((v, k) => near(v, turned[k], 0.04)), `${name} ${i} turn: ${turnOf(q)} for ${turned}`);
        assert.ok(x.c.every((v, k) => near(got.colors[i * 4 + k], v, 5)) && near(got.colors[i * 4 + 3], x.a * 255, 2), `${name} ${i} colour: ${Array.from(got.colors.slice(i * 4, i * 4 + 4))}`);
      });
    }
    const few = await readPly(plyFile(THREE_OF), { most: 1 });
    assert.deepEqual([few.total, few.seen, few.shown], [3, 3, 1]); assert.ok(near(few.positions[0], -1), 'the one that covers the most is kept');
    const map = await readPly(plyFile(THREE_OF.map((x) => Object.assign({}, x, { p: [x.p[0] + 674000, x.p[1] + 6580000, x.p[2]] }))));
    assert.equal(map.up, 'z', 'coordinates of a map have Z up'); assert.ok(near(map.origin[1], 6580000, 5) && map.positions.every((v) => Math.abs(v) < 10));
    const mesh = D.require('data/mesh-model');
    assert.deepEqual([8, 4, 2, 1].map((gb) => mesh.splatsMost(gb)), [2000000, 1000000, 500000, 200000], 'by the memory of the device');
    return 'ok';
  });

  test('splats: damaged, newer and empty files are refused with a reason (P-436)', async (assert) => {
    const r = await importer(); const t = D.t;
    const says = async (go, key) => { let said = ''; try { await go(); } catch (err) { said = err.message; } assert.equal(said, t(key), key); };
    await says(() => r.read(new File([new Uint8Array(33)], 'a.splat')), 'cloud.err.splat.size');
    await says(() => r.read(new File([new Uint8Array(40)], 'a.spz')), 'cloud.err.splat.spz');
    await says(() => r.read(new File([new Uint8Array([0x4e, 0x47, 0x53, 0x50, 4, 0, 0, 0])], 'a.spz')), 'cloud.err.splat.spz.version');
    await says(async () => r.read(await spzFile(THREE_OF, 2, 100000)), 'cloud.err.splat.short');
    await says(() => readPly(plyFile([Object.assign({}, THREE_OF[0], { a: 0.0001 })])), 'cloud.err.splat.empty');
    const whole = plyFile(THREE_OF);
    await says(() => readPly(new File([whole.slice(0, whole.size - 10)], 'a.ply')), 'cloud.err.splat.short');
    return 'ok';
  });

  test('splats: the order is from the farthest to the nearest along any direction (P-436)', async (assert) => {
    const { splatOrder } = await D.ensure(['draw'], () => D.require('viz/model-splats'));
    const n = 5000; let s = 7; const p = new Float32Array(n * 3).map(() => { s = (s * 16807) % 2147483647; return s / 2147483647 * 40 - 20; });
    for (const d of [[0, 0, 1], [0.6, -0.8, 0], [-0.48, 0.6, 0.64]]) {
      const order = splatOrder(p, n, d, new Uint32Array(n)); const depth = Array.from(order, (i) => d[0] * p[i * 3] + d[1] * p[i * 3 + 1] + d[2] * p[i * 3 + 2]);
      assert.equal(new Set(order).size, n, 'each once'); assert.ok(depth.every((v, i) => !i || v >= depth[i - 1] - 0.002), 'in order along ' + d);
    }
    assert.deepEqual(Array.from(splatOrder(new Float32Array(9), 3, [0, 0, 1], new Uint32Array(3))), [0, 1, 2], 'all in one place');
  });

  /** A red and a blue splat, the red two metres nearer the south, as the meshes of the 3D view. */
  async function redAndBlue() {
    const mesh = await D.ensure(['families'], () => D.require('data/mesh-model'));
    const glb = mesh.pointsGlb([{ id: 1, guid: 'tva', cls: 'Splats', positions: new Float32Array([0, 1, 1, 0, 1, -1]), colors: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]), box: [[-1, 0, -2], [1, 2, 2]],
      splats: { scales: new Float32Array([0.3, 0.3, 0.3, 0.3, 0.3, 0.3]), turns: new Int16Array([0, 0, 0, 32767, 0, 0, 0, 32767]), colors: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]) } }]);
    return D.require('viz/model-draw').indexed(await D.require('engines/gltf').meshes(glb));
  }
  const reddish = (p) => p[0] > 200 && p[2] < 60; const bluish = (p) => p[2] > 200 && p[0] < 60;

  test('splats: in the 3D view the nearest covers the farthest from either side, under the section, picked and hidden (P-436)', async (assert) => {
    const { withBoxes, pixels } = await D.ensure(['draw'], () => D.require('tests/fixtures/boxes')); const meshes = await redAndBlue();
    assert.deepEqual([meshes.points, meshes.stats.get(1).min, meshes.stats.get(1).max], [2, [-1, 0, -2], [1, 2, 2]], 'the extent is where most of them are');
    await withBoxes([], async (hd) => {
      const canvas = hd.renderer.domElement;
      assert.equal(canvas.getAttribute('data-model-splats'), '2');
      hd.standardView('front'); assert.ok(reddish(pixels(hd).at(0.5, 0.5)), 'from the south the red: ' + pixels(hd).at(0.5, 0.5));
      hd.standardView('back'); assert.ok(bluish(pixels(hd).at(0.5, 0.5)), 'from the north the blue: ' + pixels(hd).at(0.5, 0.5));
      hd.standardView('front'); hd.setProjection('orthographic');
      const p = pixels(hd); assert.ok(reddish(p.at(0.5, 0.5)), 'without perspective: ' + p.at(0.5, 0.5)); assert.ok(!reddish(p.at(0.02, 0.02)), 'and no further than it reaches');
      assert.equal(hd.pickAt(300, 200), 1, 'picked by its centre');
      hd.setSection([{ location: [0, 0, 0], direction: [0, -1, 0] }]);
      assert.ok(bluish(pixels(hd).at(0.5, 0.5)), 'the south cut away: ' + pixels(hd).at(0.5, 0.5));
      hd.setSection([]); hd.setVisible([]);
      const none = pixels(hd).at(0.5, 0.5); assert.ok(!reddish(none) && !bluish(none), 'hidden: ' + none);
      hd.setVisible(null); hd.setProjection('perspective'); hd.standardView('back');
      // The live view: put in order by the worker.
      hd.redraw(); const mesh = []; hd.scene.traverse((o) => { if (o.userData.splats) mesh.push(o); });
      await waitFor(() => mesh[0].geometry.instanceCount === 2 && mesh[0].geometry.getAttribute('order').array[1] === 1, 5000, 'the order from the worker');
    }, {}, { meshes });
    return 'ok';
  }, 60000);

  test('splats: beside a model they are hidden by what is in front of them, and turn and grow with their place (P-436)', async (assert) => {
    const { withBoxes, pixels, meshes: boxes } = await D.ensure(['draw'], () => D.require('tests/fixtures/boxes')); const draw = D.require('viz/model-draw'); const links = D.require('data/model-links');
    const soft = await redAndBlue(); const host = await draw.indexed(boxes([{ id: 5, min: [-3, -0.2, -3], max: [3, 0, 3], color: [0.2, 0.8, 0.2, 1] }, { id: 6, min: [-1, 0, 2.5], max: [1, 2.2, 2.7], color: [0.2, 0.8, 0.2, 1] }]));
    const seen = async (geo, dir) => withBoxes([], (hd) => { hd.fit(null, dir); return pixels(hd).at(0.5, 0.5); }, {}, { meshes: await draw.federate(host, [{ slot: 1, meshes: soft, geo }]) });
    const front = await seen(null, [0, 0, 1]); assert.ok(front[1] > front[0] && front[1] > front[2], 'the wall in front: ' + front);
    assert.ok(bluish(await seen(null, [0, 0, -1])), 'from behind the blue');
    const turned = links.movedMatrix(null, Object.assign({}, links.NO_PLACE, { turn: 180, scale: 2 }));
    assert.ok(reddish(await seen(turned, [0, 0, -1])), 'turned half a turn the red is to the north');
    const near3 = (a, b) => a.every((v, k) => near(v, b[k], 1e-6)); const box = { min: [0, 0, 0], max: [1, 2, 3] };
    const at = (p) => { const b = links.boxPlaced(box, null, Object.assign({}, links.NO_PLACE, p)); return [...b.min, ...b.max]; };
    assert.ok(near3(at({}), [0, -3, 0, 1, 0, 2]), 'as read: ' + at({}));
    assert.ok(near3(at({ x: 10, y: 20, z: 30, scale: 2 }), [10, 14, 30, 12, 20, 34]), 'moved: ' + at({ x: 10, y: 20, z: 30, scale: 2 }));
    assert.ok(near3(at({ turn: 90 }), [0, 0, 0, 3, 1, 2]), 'a quarter counter-clockwise: ' + at({ turn: 90 }));
    assert.ok(near3(at({ up: 'down' }), [0, 0, -2, 1, 3, 0]), 'upside down: ' + at({ up: 'down' }));
    assert.ok(near(at({ up: 'front' })[5] - at({ up: 'front' })[2], 3, 1e-6), 'tipped');
    return 'ok';
  }, 60000);

  test('splats: a file becomes a dataset, is linked to a model in Bearbeta and placed in its middle by hand (P-436)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      const imports = D.require('io/import'); const { cloud, kinds } = await D.ensure(['import'], () => ({ cloud: D.require('io/importers/cloud'), kinds: D.require('data/kinds') }));
      const p = await cloud.preview(plyFile(THREE_OF)); assert.deepEqual([p.model.points, p.model.elements, p.dataRows[0][1]], [3, 1, 3]); assert.equal(kinds.pointsText(p.model), D.t('cloud.splats.all', { n: '3' }));
      const soft = await imports.run(splatFile(THREE_OF.map((x) => Object.assign({}, x, { p: x.p.map((v) => v + 100) }))), {}, null, 'Fotorum'); made.push(soft.id);
      assert.equal(soft.model.format, 'splat', 'known by its name');
      const host = await imports.run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'ark.ifc' })], 'ark.ifc'), { format: 'model' }, null, 'Splathus'); made.push(host.id);
      const links = await D.ensure(['draw'], () => D.require('data/model-links')); await links.write(host.id, [soft.id]);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id }); shell.activate('rita');
      const canvas = await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas[data-model-splats="3"]'), 30000, 'the splats beside the model');
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-group-items="data"] [data-model-links] button'), 5000, 'Länkade modeller')).click();
      /** @type {HTMLElement} */ (await waitFor(() => document.querySelector(`dialog[open] [data-model-links-place="${soft.id}"] button`), 5000, 'Placera')).click();
      const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-link-place-dialog]'), 10000, 'the dialog'));
      const field = (k) => /** @type {any} */ (box.querySelector(`[data-link-place="${k}"]`));
      field('scale').value = '0'; field('scale').dispatchEvent(new Event('input', { bubbles: true }));
      assert.equal(box.querySelector('[data-link-place-size]').textContent, D.t('linkplace.wrong'));
      field('scale').value = '0,5'; field('scale').dispatchEvent(new Event('input', { bubbles: true }));
      /** @type {HTMLElement} */ (box.querySelector('[data-link-place-middle] button')).click();
      /** @type {HTMLElement} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button')).click();
      await waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas[data-model-splats]'); return c && c !== canvas; }, 30000, 'drawn again');
      const kept = (await links.places(host.id))[soft.id]; assert.equal(kept.scale, 0.5);
      const draw = D.require('viz/model-draw'); const own = draw.boundsOf(await draw.meshesOf(host.id)); const linked = await links.meshesOf(soft.id); const now = links.boxPlaced(linked.focus, null, kept);
      assert.ok([0, 1].every((k) => near(now.min[k] + now.max[k], own.min[k] + own.max[k], 0.01)) && near(now.min[2], own.min[2], 0.01), 'in the middle of the model, on its lowest level: ' + JSON.stringify(now) + JSON.stringify(own));
      await waitFor(() => root.querySelector('[data-model-file-placed="origin:moved"]'), 5000, 'said in Filer');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();
