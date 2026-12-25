// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Redigera form i 3D (P-72, viz/shape-handles through ui/bearbeta/shape-section): the handles of the element chosen, a drag
 * by the grid's step and snapped to another element, Esc, the measure typed, the arrow keys, a slab's corners, and that one change
 * is one step for Ångra. The model is drawn with WebGL as in the model tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/shape-fixture');
  const datasets = D.require('data/datasets');
  const draw = D.require('viz/model-draw');
  const IDS = fixture.IDS; const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + label); await wait(40); } }

  test('shape handles: drag, snap, type and step a shape in 3D, each one change (P-72)', async (assert) => {
    const meta = await D.require('io/import').run(new File([fixture.bytes()], 'form.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Formhus');
    created.push(meta.id);
    const host = document.createElement('div');
    host.className = 'dm-model-host';
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null; let form = null;
    const changes = []; const ops = []; const refused = []; let id = IDS.column; let step = 0.1;
    try {
      hd = await draw.render(host, { datasetId: meta.id }, { navigation: true, label: 'test' });
      hd.setProjection('orthographic'); hd.standardView('front');
      const view = hd;
      form = D.require('ui/bearbeta/shape-section').create({ element: () => id, view: () => view, snapping: () => ({ on: true, step }), refused: (why) => refused.push(why),
        add: (list) => { changes.push(list); ops.push(...list.map((x) => Object.assign({ tool: x.tool }, x.args))); }, source: () => ({ key: 'test:handles', bytes: async () => fixture.bytes(), ops }) });
      const f = form; host.appendChild(form.el);
      const show = async (next) => { id = next; f.sync(); await waitFor(() => f.facts() && f.shown().length, 'the handles of ' + next); };
      const mark = (key) => /** @type {HTMLElement} */ (host.querySelector(`[data-shape-handle="${key}"]`));
      const pointer = (target, type, px, extra = {}) => { const r = hd.renderer.domElement.getBoundingClientRect(); target.dispatchEvent(new PointerEvent(type, Object.assign({ pointerId: 9, isPrimary: true, button: 0, clientX: r.left + px[0], clientY: r.top + px[1], bubbles: true, cancelable: true, composed: true }, extra))); };
      const press = (el, key, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, extra)));
      const drag = (key, to, how = {}) => {
        const at = f.shown().find((x) => x.key === key); const px = hd.screenOf(to);
        pointer(mark(key), 'pointerdown', [at.x, at.y]);
        pointer(window, 'pointermove', [(at.x + px[0]) / 2, (at.y + px[1]) / 2], how);
        pointer(window, 'pointermove', px, how);
        if (how.key) press(window, how.key); else pointer(window, 'pointerup', px, how);
      };

      // The handles come when they are asked for, where the shape is.
      form.set(true);
      await show(IDS.column);
      assert.deepEqual(form.shown().map((x) => x.key), ['end', 'start', 'size:x', 'size:y']);
      const top = form.shown()[0]; const px = hd.screenOf([6, 5, 6]);
      assert.ok(Math.hypot(top.x - px[0], top.y - px[1]) <= 1, 'the upper end where the column ends');
      assert.equal(host.querySelector('[data-shape-handles-toggle]').getAttribute('pressed'), 'true');

      drag('end', [6, 5, 6.52]);
      assert.deepEqual(changes[0].map((x) => x.args.shape), [{ depth: 3.5 }], 'the grid\'s step: ' + JSON.stringify(changes[0]));
      assert.ok(Math.abs(form.shown()[0].y - hd.screenOf([6, 5, 6.5])[1]) <= 1, 'the handle follows the change set');
      // Snapped to the slab's lower edge, which the step of 0.5 m does not meet.
      step = 0.5;
      drag('start', [7.95, 0, 2.83]);
      if (changes.length < 2) throw new Error('nothing snapped: ' + JSON.stringify([f.shown(), hd.screenOf([7.95, 0, 2.83]), hd.snapIn3d(...hd.screenOf([7.95, 0, 2.83]), { snap: true }), refused]));
      assert.deepEqual(changes[1].map((x) => [x.args.base, x.args.shape]), [[-0.2, { depth: 3.7 }]], 'the foot at the slab\'s underside: ' + JSON.stringify(changes[1]));
      drag('end', [6, 5, 8], { key: 'Escape' });
      assert.equal(changes.length, 2, 'Esc lets go without a change');

      // A press opens the field; Enter makes the change, Esc does not.
      const box = () => /** @type {any} */ (host.querySelector('[data-shape-form]'));
      const tap = (key) => { const at = f.shown().find((x) => x.key === key); pointer(mark(key), 'pointerdown', [at.x, at.y]); pointer(window, 'pointerup', [at.x, at.y]); };
      tap('size:x');
      assert.equal(box().querySelector('input').value, D.require('ui/i18n').formatNumber(0.3));
      box().querySelector('input').value = 'bred'; press(box(), 'Enter');
      assert.ok(box().querySelector('[aria-invalid]') && changes.length === 2, 'no number');
      box().querySelector('input').value = '0,45'; press(box(), 'Enter');
      assert.deepEqual([box(), changes[2][0].args.shape], [null, { x: 0.45 }]);
      tap('end'); press(box(), 'Escape');
      assert.deepEqual([box(), changes.length], [null, 3]);
      drag('end', [6, 5, 7], { key: '4' });
      assert.equal(box().querySelector('input').value, '4', 'a digit during the drag is the measure\'s first');
      press(box(), 'Escape');

      // The keyboard: the arrows, then Enter; without Enter nothing.
      mark('end').focus();
      press(mark('end'), 'ArrowUp'); press(mark('end'), 'ArrowUp', { shiftKey: true });
      assert.equal(changes.length, 3);
      press(mark('end'), 'Enter');
      assert.deepEqual(changes[3][0].args.shape, { depth: 3.81 });
      press(mark('end'), 'ArrowDown'); press(mark('end'), 'Escape'); press(mark('end'), 'ArrowLeft'); mark('end').blur();
      assert.equal(changes.length, 4);

      // A slab from above: a corner dragged, one added at a side's middle and one taken away.
      hd.standardView('top'); step = 0.1;
      await show(IDS.slab);
      drag('corner:2', [8.52, 6.41]);
      assert.deepEqual(changes[4][0].args.outline, [[0, 0], [8, 0], [8.5, 6.4], [0, 6]]);
      drag('mid:0', [4, -1.02]);
      assert.deepEqual(changes[5][0].args.outline.length, 5);
      press(mark('corner:1'), 'Delete');
      assert.deepEqual(changes[6][0].args.outline, [[0, 0], [8, 0], [8.5, 6.4], [0, 6]]);
      // A curtain wall's lines (P-296): one dragged along the wall, by the step of its place.
      await show(IDS.curtain);
      assert.deepEqual(f.shown().map((x) => x.key), ['u:1', 'u:2', 'v:1']);
      drag('u:1', [1.341 + 0.4, 11.006 + 0.3]);
      const line = D.require('data/curtain-grid').gridOf(f.facts(), ops).u[1].at;
      assert.ok(Math.abs(line - 2.2) < 1e-6, 'the line at an even place from the wall\'s start: ' + line);
      // Nothing to hold in a mesh: off again, with the reason.
      id = IDS.mesh; form.sync();
      await waitFor(() => refused.length, 'the reason');
      assert.deepEqual([refused[0], form.isOn(), form.shown()], [D.require('ui/i18n').t('model.shape.refused', { why: D.require('ui/i18n').t('model.shape.why.faces') }), false, []]);
      assert.ok(!host.querySelector('[data-shape-handles]'));
    } finally {
      if (form) form.destroy();
      if (hd) hd.destroy();
      host.remove();
    }
    return 'ok';
  }, 120000);

  test('shape handles: handles on each other on the screen are moved apart, and of two corners one is shown (P-846)', (assert) => {
    const { apart } = D.require('viz/shape-handles'); const size = [400, 300];
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // A thin wall from afar: its two sides three pixels apart, and its top; the second side slides along the wall.
    const wall = apart([{ px: [200, 60], dir: [0, -1] }, { px: [200, 150], dir: [1, 0] }, { px: [203, 150], dir: [1, 0] }], 20, size);
    assert.deepEqual([wall[0], wall[1]], [[200, 60], [200, 150]], 'where they were');
    assert.ok(wall[2][0] === 203 && far(wall[1], wall[2]) >= 20, JSON.stringify(wall));
    const wide = apart([{ px: [200, 150], dir: [1, 0] }, { px: [203, 150], dir: [1, 0] }, { px: [300, 60], corner: true }, { px: [330, 60], corner: true }], 24, size, 44);
    assert.ok(wide[1][0] === 203 && far(wide[0], wide[1]) >= 43.9 && wide[2] && wide[3], 'two sides by the finger\'s area, two corners as before (P-2295): ' + JSON.stringify(wide));
    // Under a finger, a small slab with its corners 30 px apart and its height between them: no two areas share a place (P-2470).
    const out = Math.SQRT1_2; const small = apart([[[185, 135], [-out, -out]], [[215, 135], [out, -out]], [[215, 165], [out, out]], [[185, 165], [-out, out]]].map(([px, dir]) => ({ px, dir, corner: true })).concat(/** @type {any} */ ([{ px: [200, 135], dir: null, mid: true }, { px: [200, 150], dir: [0, -1] }])), 24, size, 44);
    assert.deepEqual([small[0], small[4]], [[185, 135], null], 'the first corner where it is, and no middle between them'); const put = small.filter(Boolean); assert.equal(put.length, 5, 'the corners and the height: ' + JSON.stringify(small));
    put.forEach((p, i) => { for (const q of put.slice(0, i)) assert.ok(Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) >= 43.9, JSON.stringify(put)); }); assert.ok(put.slice(0, 4).every((p, i) => far(p, [[185, 135], [215, 135], [215, 165], [185, 165]][i]) <= 66), 'near their corners');
    // Lines close in both directions, at the canvas' edge, all shown and apart.
    const lines = apart([[2, 2], [10, 2], [18, 2], [10, 8]].map((px, i) => ({ px, dir: i < 3 ? [1, 0] : null })), 24, size);
    lines.forEach((p, i) => { assert.ok(p && p[0] >= 0 && p[1] >= 0, 'on the canvas'); for (const q of lines.slice(0, i)) assert.ok(far(p, q) >= 23.9, JSON.stringify(lines)); });
    // A small slab: the first of two corners, no middle by them, the one in focus always; a handle behind the eye not at all.
    assert.deepEqual(apart([{ px: [100, 100], corner: true }, { px: [105, 100], mid: true }, { px: [110, 100], corner: true }, { px: [112, 100], corner: true, keep: true }, { px: null }], 20, size), [[100, 100], null, null, [112, 100], null]);
    return 'ok';
  });

  test('shape handles: on a small slab a finger takes the corner it means, and the corner goes by as much as the finger (P-2470)', async (assert) => {
    const meta = await D.require('io/import').run(new File([fixture.bytes()], 'form.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Formhus i liten vy'); created.push(meta.id);
    const host = document.createElement('div'); host.className = 'dm-model-host'; host.style.cssText = 'position:fixed; left:0; top:0; width:480px; height:440px; z-index:9000; --dm-handle-hit:44px;'; document.body.appendChild(host);
    let hd = /** @type {any} */ (null); let form = /** @type {any} */ (null); const changes = /** @type {any[]} */ ([]);
    try {
      hd = await draw.render(host, { datasetId: meta.id }, { navigation: true, label: 'test' }); hd.setProjection('orthographic'); hd.standardView('top'); hd.setProjection('orthographic', { height: 80 }); hd.redraw();
      form = D.require('ui/bearbeta/shape-section').create({ element: () => IDS.slab, view: () => hd, snapping: () => ({ on: false, step: 0.1 }), refused: () => {}, add: (list) => { changes.push(list); }, source: () => ({ key: 'test:small', bytes: async () => fixture.bytes(), ops: [] }) }); host.appendChild(form.el);
      form.set(true); await waitFor(() => form.facts() && form.shown().length, 'the handles'); const shown = form.shown(); const corners = shown.filter((x) => x.key.startsWith('corner')); assert.equal(corners.length, 4, JSON.stringify(shown));
      shown.forEach((p, i) => { for (const q of shown.slice(0, i)) assert.ok(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) >= 43, JSON.stringify(shown)); });
      const own = hd.screenOf([8, 6, 0]); const at = shown.find((x) => x.key === 'corner:2'); assert.ok(Math.hypot(at.x - own[0], at.y - own[1]) > 5, 'moved out from its corner');
      const by = [hd.screenOf([10, 7, 0])[0] - own[0], hd.screenOf([10, 7, 0])[1] - own[1]]; const r = hd.renderer.domElement.getBoundingClientRect(); const go = (target, type, x, y) => target.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, composed: true }));
      go(host.querySelector('[data-shape-handle="corner:2"]'), 'pointerdown', at.x, at.y); go(window, 'pointermove', at.x + by[0] / 2, at.y + by[1] / 2); go(window, 'pointermove', at.x + by[0], at.y + by[1]); go(window, 'pointerup', at.x + by[0], at.y + by[1]);
      const outline = changes[0][0].args.outline; assert.ok(Math.abs(outline[2][0] - 10) < 0.25 && Math.abs(outline[2][1] - 7) < 0.25, JSON.stringify(outline)); assert.deepEqual([outline[0], outline[1], outline[3]], [[0, 0], [8, 0], [0, 6]], 'and no other');
    } finally { if (form) form.destroy(); if (hd) hd.destroy(); host.remove(); }
    return 'ok';
  }, 60000);

  test('shape handles: a change of several steps is taken whole, and Ångra takes it back whole (P-72)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build');
    const tools = D.require('ui/bearbeta/model-tools');
    const bar = tools.create({ handle: () => null, storeys: () => [{ name: 'Plan 1', elevation: 0 }], add: (name, args) => writeTools.call(cs, name, args, { by: 'hand' }) });
    try {
      const steps = [{ tool: 'transform_elements', args: { ids: [77], dx: 0, dy: 0, dz: -0.5 } }, { tool: 'edit_element', args: { id: 77, height: 3.5 } }];
      assert.ok(bar.addAll(steps) && cs.ops.length === 2);
      bar.undo();
      assert.equal(cs.ops.length, 0, 'both back');
      bar.redo();
      assert.equal(cs.ops.length, 2, 'and both again');
      assert.ok(!bar.addAll([steps[0], { tool: 'edit_element', args: { id: 77, height: -1 } }]));
      assert.ok(cs.ops.length === 2 && bar.state.error, 'one refused, none kept: ' + bar.state.error);
      assert.deepEqual([tools.ownTools({ type: 'IfcColumn', form: true })[0], tools.ownTools({ type: 'IfcWall', form: true })[0], tools.ownTools({ type: 'IfcSlab', form: true, whole: true })[0]], ['shape', 'shape', 'shape'], 'offered first in 3D');
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  }, 30000);

  test('shape handles: cleanup', async () => { for (const x of created) await datasets.remove(x).catch(() => {}); draw.clearCache(); return 'ok'; });
})();
