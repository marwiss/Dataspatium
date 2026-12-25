// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Building parts from a volume (P-128): the volume read from its triangles (data/volume-parts), its steps, and the tool (ui/bearbeta/volume-tool). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const near = (a, b, d = 0.002) => Math.abs(a - b) <= d;

  /** A box over [0, 0] to [w, d] from base to the eaves, with a gable's ridge along x at top when it is over the eaves. */
  function house(w, d, base, eaves, top) {
    const out = []; const tri = (...p) => p.forEach((x) => out.push(...x));
    const ring = [[0, 0], [w, 0], [w, d], [0, d]]; const z = (p, h) => [p[0], p[1], h];
    tri(z(ring[0], base), z(ring[2], base), z(ring[1], base)); tri(z(ring[0], base), z(ring[3], base), z(ring[2], base));
    ring.forEach((p, i) => { const q = ring[(i + 1) % 4]; tri(z(p, base), z(q, base), z(q, eaves)); tri(z(p, base), z(q, eaves), z(p, eaves)); });
    const a = ring.map((p) => z(p, eaves));
    if (top > eaves) {
      const r0 = [0, d / 2, top]; const r1 = [w, d / 2, top];
      tri(a[1], a[2], r1); tri(a[3], a[0], r0); tri(a[0], a[1], r1); tri(a[0], r1, r0); tri(a[2], a[3], r0); tri(a[2], r0, r1);
    } else { tri(a[0], a[1], a[2]); tri(a[0], a[2], a[3]); }
    return out;
  }
  /** Triangles turned counter-clockwise and moved in plan. */
  function placed(tris, turn, dx, dy) {
    const c = Math.cos(turn); const s = Math.sin(turn);
    return tris.map((v, i) => (i % 3 === 0 ? v * c - tris[i + 1] * s + dx : i % 3 === 1 ? tris[i - 1] * s + v * c + dy : v));
  }

  test('volume parts: a turned volume with a gable gives its outline, eaves and pitch, and its parts stay within it', async (assert) => {
    await ai();
    const parts = D.require('data/volume-parts');
    const v = parts.volumeOf(placed(house(12, 8, 1, 6.5, 9.5), 0.3, 10, 20));
    assert.deepEqual([v.outline.length, v.base, v.top, v.roof.shape, v.roof.eaves], [4, 1, 9.5, 'gable', 6.5]);
    assert.ok(near(v.roof.pitch, Math.atan(3 / 4) * 180 / Math.PI, 0.1), 'the pitch: ' + v.roof.pitch);
    assert.equal(parts.storeysFor(v), 2);
    const steps = parts.stepsOf(v, { name: 'Hus B', storeys: 2, wall: 0.3, slab: 0.25, roof: 0.3 });
    assert.deepEqual(steps.map((x) => x.tool), ['create_building', 'create_storeys_and_grid', 'create_slab', 'create_wall', 'create_wall', 'create_wall', 'create_wall', 'create_slab', 'create_wall', 'create_wall', 'create_wall', 'create_wall', 'create_roof', 'extend_walls']);
    const b = steps[0].args;
    assert.ok(near(b.at[0], 10) && near(b.at[1], 20) && near(b.rotation, 0.3 * 180 / Math.PI, 0.02) && b.elevation === 1.25, 'the building stands at the corner, turned as its longest side: ' + JSON.stringify(b));
    assert.deepEqual(steps[2].args.outline, [[0, 0], [12, 0], [12, 8], [0, 8]], 'the lowest slab in the building\'s own axes, under the walls');
    assert.deepEqual(steps[7].args.outline, [[0.3, 0.3], [11.7, 0.3], [11.7, 7.7], [0.3, 7.7]], 'the next between them');
    assert.deepEqual([steps[3].args.start, steps[3].args.end], [[0.15, 0.15], [11.85, 0.15]], 'the wall\'s outer face in the outline');
    const roof = steps[12].args; const storey = steps[1].args.storeys[1].elevation;
    assert.ok(near(b.elevation + storey + roof.base + 0.3 / Math.cos(roof.pitch * Math.PI / 180), 6.5), 'the roof\'s top meets the volume\'s eaves');
    assert.ok(roof.direction % 180 === 0, 'the ridge along the long side: ' + roof.direction);
    assert.deepEqual(steps[13].args(Array.from({ length: 13 }, (_x, i) => 'r' + i)), { ids: ['r8', 'r9', 'r10', 'r11'], to: 'r12' }, 'the top storey\'s walls up to the roof');
  });

  test('volume parts: a flat volume\'s roof lies within it, and what cannot be made is told', async (assert) => {
    await ai();
    const parts = D.require('data/volume-parts'); const t = D.require('ui/i18n').t;
    const v = parts.volumeOf(house(12, 8, 0, 6, 6));
    assert.deepEqual([v.roof.shape, v.roof.eaves], ['flat', 6]);
    const o = { name: 'Hus', storeys: 2, wall: 0.3, slab: 0.25, roof: 0.4 };
    const steps = parts.stepsOf(v, o);
    const last = steps[steps.length - 1];
    assert.ok(last.tool === 'create_roof' && near(steps[0].args.elevation + steps[1].args.storeys[1].elevation + last.args.base + 0.4, 6), 'the roof\'s top is the volume\'s, and flat needs no walls extended');
    const said = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
    const key = (k, p) => t('model.edit.volumeparts.err.' + k, p);
    assert.equal(said(() => parts.stepsOf(v, Object.assign({}, o, { storeys: 5 }))), key('storeys', { n: 5 }));
    assert.equal(said(() => parts.stepsOf(v, Object.assign({}, o, { name: ' ' }))), key('name'));
    assert.equal(said(() => parts.stepsOf(v, Object.assign({}, o, { wall: 4 }))), key('narrow'));
    assert.equal(said(() => parts.volumeOf(house(12, 8, 0, 1, 1))), key('low'));
    assert.equal(said(() => parts.volumeOf(house(12, 8, 0, 6, 6).concat(placed(house(4, 4, 0, 6, 6), 0, 30, 0)))), key('shape'), 'two volumes in one');
    // An outline with a corner on a straight side, clockwise.
    assert.deepEqual(parts.tidyRing([[0, 0], [0, 8], [12, 8], [12, 0], [6, 0]]).length, 4);
  });

  test('volume parts: the tool reads the volume clicked, makes its parts one change with the volume gone, and Ångra steg takes them all back', async (assert) => {
    await ai();
    const writeTools = D.require('ai/write-tools'); const tools = D.require('ui/bearbeta/model-tools'); const t = D.require('ui/i18n').t;
    const cs = writeTools.create('volume');
    let under = 40;
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => under, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, volume: async (id) => (id === 40 ? house(12, 8, 0, 6, 8) : null),
      add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const until = async (fn, label) => { const t0 = performance.now(); while (!fn()) { if (performance.now() - t0 > 5000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 20)); } };
    const run = '[data-model-tools-form="volumeparts.run"]';
    try {
      bar.use('volumeparts');
      assert.equal(q(run), null, 'nothing to press before a volume is read');
      under = 41; bar.tool.click(10, 10, {});
      await until(() => q('[data-model-tools-error]'), 'the message');
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.volumeparts.err.read'));
      under = 40; bar.tool.click(10, 10, {});
      await until(() => q(run), 'the volume read');
      assert.equal(q('[data-model-tools-volume]').getAttribute('data-model-tools-volume'), 'gable');
      assert.equal(String(q('[data-model-tools-form="volumeparts.storeys"]').value), '2');
      q(run).click();
      assert.equal(q('[data-model-tools-error]').textContent, t('model.edit.volumeparts.err.name'));
      assert.equal(cs.ops.length, 0);
      const name = q('[data-model-tools-form="volumeparts.name"]'); name.value = 'Hus B'; name.dispatchEvent(new Event('input'));
      q(run).click();
      assert.equal(q('[data-model-tools-error]'), null, 'no error');
      assert.deepEqual([cs.ops.length, cs.ops[0].tool, cs.ops[13].tool, cs.ops[14].tool], [15, 'create_building', 'extend_walls', 'delete_elements']);
      assert.deepEqual([cs.ops[13].ids.length, cs.ops[13].to, cs.ops[14].ids], [4, cs.ops[12].ref, [40]], 'the walls reach the roof and the volume goes');
      bar.undo();
      assert.equal(cs.ops.length, 0, 'one change, undone as one');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);
})();
