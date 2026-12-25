// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a curtain wall's grid (P-296): the lines read from the parts, a line moved, added and removed and a panel replaced as the
 * core's steps (data/curtain-grid; tried against the core when they were written), and the grid in Form and by its handles.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const model = D.require('tests/shape-fixture');
  const step = D.require('data/ifc-step');
  const grids = D.require('data/curtain-grid');
  const IDS = model.IDS;
  const read = (id) => step.shape('test:curtain', async () => model.bytes(), id);
  const flat = (list) => list.map((x) => Object.assign({ tool: x.tool }, x.args));
  const r = (v) => Math.round(v * 1000) / 1000;
  const lines = (g) => [g.u.map((l) => r(l.at)), g.v.map((l) => r(l.at))];
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 8000) throw new Error('timeout waiting for ' + label); await wait(30); } }

  test('curtain grid: its lines, and one moved, added and removed (P-296)', async (assert) => {
    const f = await read(IDS.curtain); const g = grids.gridOf(f);
    assert.deepEqual(lines(g), [[0.03, 1.677, 3.323, 4.97], [0.03, 1.5, 2.97]]);
    assert.deepEqual([g.parts.filter((p) => p.role === 'panel').length, g.size.map(r), g.types.map((x) => [x.name, x.thickness])], [6, [5, 3], [['CW1', 0.03]]]);
    // A post moved: what stands on both sides follows, and the change set's own steps are the grid's next start.
    const moved = grids.move(g, 'u', 1, 0.4);
    const now = grids.gridOf(f, flat(moved.steps));
    assert.deepEqual(lines(now), [[0.03, 2.077, 3.323, 4.97], [0.03, 1.5, 2.97]]);
    const panel = (x, id) => { const p = x.parts.find((q) => q.id === id); return p.u.concat(p.v).map(r); };
    assert.deepEqual(panel(now, IDS.panel), [0.06, 2.047, 0.06, 1.47], 'the panel before it reaches to it');
    assert.deepEqual(flat(moved.steps), [{ tool: 'edit_curtain_wall', id: IDS.curtain, lines: [{ direction: 'vertical', line: 2, at: 2.076667, remove: null }], panels: null }], 'one step, with the line by its number');
    assert.equal(r(grids.move(g, 'v', 1, 9).by), r(2.94 - 1.53 - grids.LEAST), 'a line stops before the next');
    assert.equal(grids.move(g, 'u', 0, 1).why, 'outer');
    // A new line, an inner one taken away and a panel of another kind: one step each, whose parts show in the preview.
    const added = grids.insert(g, 'u', 0.8);
    assert.deepEqual([added.steps.length, added.steps[0].args.lines], [1, [{ direction: 'vertical', line: null, at: 0.8, remove: null }]]);
    assert.equal(grids.insert(g, 'v', 2.2).steps[0].args.lines[0].direction, 'horizontal');
    assert.deepEqual([grids.insert(g, 'u', 1.7).why, grids.insert(g, 'u', 8).why, grids.insert(g, 'u', NaN).why], ['close', 'close', 'noparts']);
    assert.equal(grids.gridOf(f, flat(added.steps)).why, 'pending');
    const gone = grids.remove(g, 'u', 1);
    assert.deepEqual([gone.steps.length, gone.steps[0].args.lines], [1, [{ direction: 'vertical', line: 2, at: null, remove: true }]]);
    assert.equal(grids.remove(g, 'v', 2).why, 'outer');
    assert.deepEqual(grids.replace(g, IDS.panel, '900').steps[0].args, { id: IDS.curtain, lines: null, panels: [{ bay: 1, row: 1, type: 900, ifc_class: null }] }, 'a panel by its bay and row');
    assert.deepEqual(grids.replace(g, IDS.panel, 'IfcDoor').steps[0].args.panels, [{ bay: 1, row: 1, type: null, ifc_class: 'IfcDoor' }]);
    // Panels that are no straight extrusions have no grid to change, but say so.
    const odd = JSON.parse(JSON.stringify(f)); odd.curtain.parts[14].items[0].kind = 'mesh';
    assert.equal(grids.gridOf(odd).why, 'irregular');
    assert.deepEqual(grids.handles(g).map((h) => [h.key, r(h.value)]), [['u:1', 1.677], ['u:2', 3.323], ['v:1', 1.5]]);
    return 'ok';
  }, 30000);

  test('curtain grid: Form shows the lines with their places, a new line and the panel\'s filling (P-296)', async (assert) => {
    const t = D.require('ui/i18n').t;
    const host = document.createElement('div'); document.body.appendChild(host);
    const steps = []; const ops = []; const refused = []; let id = IDS.curtain;
    const form = D.require('ui/bearbeta/shape-section').create({ element: () => id, view: () => null, refused: (text) => refused.push(text), add: (list) => { steps.push(list); ops.push(...flat(list)); },
      source: () => ({ key: 'test:curtain', bytes: async () => model.bytes(), ops }) });
    host.appendChild(form.el);
    try {
      form.sync(); await waitFor(() => form.facts(), 'the grid read');
      const q = (sel) => /** @type {any} */ (form.el.querySelector(sel));
      const set = (sel, value) => { const f = q(sel); f.value = value; f.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.deepEqual(Array.from(form.el.querySelectorAll('[data-curtain-line]')).map((x) => x.getAttribute('data-curtain-line')), ['u:1', 'u:2', 'v:1']);
      assert.ok(form.el.textContent.includes('3 × 2') && !q('[data-curtain-fill]'), form.el.textContent);
      set('[data-curtain-line="v:1"]', '1');
      assert.deepEqual([steps.length, q('[data-curtain-line="v:1"]').value], [1, '1']);
      set('[data-curtain-at]', '1,7'); q('[data-curtain-add]').click();
      assert.deepEqual([steps.length, refused], [1, [t('model.curtain.refused', { why: t('model.shape.why.close') })]]);
      id = IDS.panel; form.sync(); await waitFor(() => form.facts() && q('[data-curtain-fill]'), 'the panel');
      set('[data-curtain-fill]', 'IfcWindow');
      assert.equal(steps[1][0].args.panels[0].ifc_class, 'IfcWindow');
      assert.equal(q('[data-shape-why]').getAttribute('data-shape-why'), 'pending', 'the rest waits for the preview');
    } finally { form.destroy(); host.remove(); }
    return 'ok';
  }, 30000);
})();
