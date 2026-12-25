// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The measures of the wall, door or window chosen, typed where they stand in the view (P-910, ui/bearbeta/gap-marks).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const model = D.require('tests/shape-fixture');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 8000) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const square = (x, y, w, d) => [[[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]];
  const wall = (id, x, y, w, d) => ({ axis: { id, guid: 'g' + id, type: 'IfcWall', pts: [[x, y + d / 2], [x + w, y + d / 2]] }, outline: { id, type: 'IfcWall', rings: square(x, y, w, d) } });

  /** The tools over a view seen from above, 100 pixels a metre at first, with a canvas to lay the figures on. */
  function stage(more) {
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('gaps');
    const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:900px; height:700px; z-index:9000;';
    const canvas = document.createElement('canvas'); host.appendChild(canvas); document.body.appendChild(host);
    const listeners = new Set(); const at = { scale: 100 };
    const view = { renderer: { domElement: canvas }, screenOf: (p) => [50 + p[0] * at.scale, 650 - p[1] * at.scale], onView: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      rayIfc: () => null, pickAt: () => null, select() {}, setSketch() {}, setTool() {} };
    let bar = /** @type {any} */ (null);
    bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, pending: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const mark = (key) => /** @type {HTMLElement} */ (host.querySelector(`[data-gap-mark="${key}"]`));
    const field = () => /** @type {any} */ (host.querySelector('[data-gap-form] input'));
    const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    return { host, view, cs, bar, mark, field, key, listeners, zoom: (n) => { at.scale = n; for (const fn of listeners) fn(); }, type: (v) => { field().value = v; key(field(), 'Enter'); }, done: () => { bar.destroy(); bar.el.remove(); host.remove(); } };
  }

  test('gap marks: a wall\'s measures stand in the view, and one typed there moves the wall straight across (P-910)', async (assert) => {
    await ai();
    const list = [wall(1, 0, 0, 6, 0.2), wall(2, 1, 3.2, 3, 0.1), wall(3, 0, 6, 6, 0.2)];
    const plan = { axes: list.map((x) => x.axis), outlines: list.map((x) => x.outline) };
    let one = /** @type {any} */ ({ id: 2, type: 'IfcWall', storey: 'Plan 1', axis: list[1].axis.pts });
    const x = stage({ planOf: () => plan, chosen: () => one });
    const text = (key) => String(x.mark(key).textContent).replace('.', ',');
    try {
      assert.deepEqual([text('1'), text('-1')], ['2,7 m', '3 m'], 'to the faces of the walls above and below');
      const box = x.mark('-1').getBoundingClientRect(); const mid = x.view.screenOf([2.5, 1.7]);
      assert.ok(Math.abs((box.left + box.right) / 2 - mid[0]) <= 1.5 && Math.abs((box.top + box.bottom) / 2 - mid[1]) <= 1.5, `midway on its line: ${JSON.stringify([box, mid])}`);
      assert.ok(String(x.mark('-1').getAttribute('aria-label')).startsWith(D.require('ui/i18n').t('model.edit.gap.down')), 'named by its way on the screen');

      x.mark('-1').click();
      assert.ok(document.activeElement === x.field() && x.field().value === '3', 'the figure is a field with its value');
      assert.ok(x.bar.midway(), 'and no preview draws the view anew meanwhile');
      x.key(x.field(), 'Escape');
      assert.ok(!x.field() && document.activeElement === x.mark('-1') && !x.cs.ops.length, 'Escape leaves without a step, back at the figure');
      x.key(x.mark('-1'), '2');
      assert.equal(x.field().value, '2', 'a digit opens it from the keyboard');
      x.type('-1');
      assert.ok(x.field().getAttribute('aria-invalid') === 'true' && !x.cs.ops.length, 'below zero is refused at the field');
      x.type('2400 mm');
      const op = x.cs.ops[0];
      assert.deepEqual([x.cs.ops.length, op.tool, op.ids, op.dx, op.dy], [1, 'transform_elements', [2], 0, -0.6]);
      assert.deepEqual([text('1'), text('-1')], ['3,3 m', '2,4 m'], 'both figures follow');
      assert.ok(!x.field() && document.activeElement === x.mark('-1'), 'and the focus is on the one typed');
      // The step draws the plan anew: the view takes the focus first, and the figure has it back.
      x.host.appendChild(x.view.renderer.domElement); x.mark('-1').blur(); x.host.tabIndex = -1; x.host.focus(); x.bar.attach();
      assert.ok(document.activeElement === x.mark('-1'), 'also when the view is drawn anew');
      x.mark('1').click(); x.mark('-1').focus();
      assert.ok(!x.field(), 'a press outside leaves too');

      // Seen from far away the two figures do not lie on each other.
      x.zoom(6);
      const [a, b] = ['1', '-1'].map((key) => x.mark(key).getBoundingClientRect());
      assert.ok(a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1, JSON.stringify([a, b]));
      x.zoom(100);
      x.bar.use('wall');
      assert.ok(!x.mark('1'), 'none while a tool takes the clicks');
      x.bar.use('');
      assert.ok(x.mark('1'), 'and there again after it');
      one = null; x.bar.render();
      assert.ok(!x.mark('1') && !x.listeners.size, 'gone with the choice, and the view is let go of');
    } finally { x.done(); }
  }, 30000);

  test('gap marks: a window\'s measures run to both ends of its wall, and one typed moves it along (P-910)', async (assert) => {
    await ai();
    const { window: id, wall: host } = model.IDS;
    const facts = await D.require('data/ifc-step').shape('test:shape', async () => model.bytes(), id); const shapes = D.require('data/shape-edit');
    const gaps = D.require('ui/bearbeta/gap-marks').openingGaps(shapes.stateOf(facts), facts.opening);
    assert.deepEqual(gaps.map((g) => [g.key, g.gap]), [['start', 2], ['end', 4.8]], 'a window of 1.2 m two metres in, in a wall of 8 m');
    const x = stage({ planOf: () => null, chosen: () => ({ id, type: 'IfcWindow', storey: 'Plan 1', axis: null }), shapeOf: async () => facts });
    try {
      await waitFor(() => x.mark('end'), 'the measures');
      x.mark('end').click(); x.type('1');
      const op = x.cs.ops[0];
      assert.deepEqual([op.tool, op.id, op.wall_id, op.offset, op.sill], ['move_opening', id, host, 5.8, undefined]);
      assert.deepEqual(['start', 'end'].map((key) => String(x.mark(key).textContent).replace('.', ',')), ['5,8 m', '1 m'], 'the step is counted before the preview');
      x.mark('start').click(); x.type('7');
      assert.ok(x.field().getAttribute('aria-invalid') === 'true' && x.cs.ops.length === 1, 'past the end of the wall is refused');
      x.type('0');
      assert.equal(x.cs.ops[1].offset, 0, 'to the very end is not');
    } finally { x.done(); }
  }, 30000);
})();
