// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * With Python, against the real core: Räkna exakt in Jämför varianter and the receipt of a swapped door (P-1375), and an outline from
 * Redigera form with more and fewer corners for a footing, a plate and a covering (P-1382). Own models only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1)';
  const real = async () => {
    let asked = false; try { asked = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    if (!asked && !(await D.require('engines/python/catalog').cachedRuntime())) return false;
    await D.ensure(['bearbeta', 'engines', 'ai', 'model-new'], () => true); await D.require('data/python-bridge').bridge.start(); return true;
  };
  const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();
  /** Models made here and taken away again. */
  function shop() {
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ops = D.require('data/ifc-ops'); const made = /** @type {string[]} */ ([]);
    const bytesOf = (/** @type {any} */ x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
    const take = async (/** @type {any} */ bytes, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([bytes], 'prov.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    return {
      take, clean: async () => { for (const x of made) await D.require('data/datasets').remove(x).catch(() => null); },
      empty: async () => take((await bridge.runIfcNewModel('IFC4', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes, 'Prov tom'),
      /** @param {string} id @param {Array<[string, any]>} steps */
      async preview(id, steps) {
        const cs = w.create(id); for (const [tool, args] of steps) { const out = w.call(cs, tool, args); if (!out.ok) throw new Error(tool + ': ' + JSON.stringify(out)); }
        const out = await ops.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); if (out.report.errors) throw new Error(JSON.stringify(out.report.findings)); return { bytes: bytesOf(out.bytes), report: out.report, ops: cs.ops };
      },
      idsOf: async (/** @type {string} */ id, /** @type {string} */ cls) => (await D.require('data/model').rowsOf(id, `select id from data where typ = '${cls}' order by id`)).map((/** @type {any} */ r) => Number(r.id)),
    };
  }
  const wall = (/** @type {number[]} */ start, /** @type {number[]} */ end) => ['create_wall', { storey: 'Plan 1', start, end, height: 2.7, thickness: 0.2 }];

  test('variants with Python: Räkna exakt makes each variant by the core and counts what the draft counted, and the model stays as it was (P-1375)', async (assert) => {
    if (!(await real())) return SKIPPED;
    const f = D.require('tests/strip-fixture');
    await f.open('costs5d', async ({ root, q, shell, id }) => {
      const writeTools = D.require('ai/write-tools'); const cs = writeTools.create(id); const added = writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 6], end: [4, 6], height: 2.5, thickness: 0.2, name: 'Ny' }, { by: 'hand' }); assert.equal(added.error, undefined);
      shell.activate('hantera'); D.require('data/model-drafts').keeper(id).keep(cs, 'change'); await f.waitFor(() => !D.require('data/model-drafts').unsafe(), 5000, 'the draft written'); shell.activate('rita');
      await f.waitFor(() => q('[data-variants-open]'), 60000, 'Jämför varianter under the step'); const file = async () => Array.from((await D.require('data/model').original(id)).bytes).join(); const was = await file();
      press(q('[data-variants-open]')); const values = q('[data-variants-values]'); values.value = '8'; values.dispatchEvent(new Event('input', { bubbles: true })); press(q('[data-variants-compare]')); await f.waitFor(() => q('[data-variants-table="draft"]'), 60000, 'the columns');
      const value = (/** @type {string} */ row, /** @type {number} */ at) => Number(/** @type {any} */ (root.querySelectorAll(`[data-variants-row="${row}"] [data-variants-cell]`)[at]).dataset.value);
      const more = () => ['wall', 'volume'].map((row) => value(row, 1) - value(row, 0)); const draft = more();
      press(q('[data-variants-exact]')); await f.waitFor(() => q('[data-variants-table="exact"]') || q('[data-variants-error]'), 300000, 'the core\'s variants');
      assert.equal(q('[data-variants-error]') ? q('[data-variants-error]').textContent : '', ''); assert.equal(q('[data-variants-refused]'), null, 'the core takes both');
      const exact = more(); exact.forEach((v, i) => assert.ok(v > 0 && Math.abs(v - draft[i]) <= Math.max(0.05 * draft[i], 0.11), `${['wall', 'volume'][i]}: ${v} by the core, ${draft[i]} by the draft`));
      assert.equal(q('[data-variants-exact]'), null, 'counted exactly already'); assert.equal(await file(), was, 'the model is as it was');
    });
    return 'ok';
  }, 600000);

  test('variants with Python: a door swapped for one of a wider type is told by the receipt, with its opening\'s other size (P-1375)', async (assert) => {
    if (!(await real())) return SKIPPED;
    const x = shop(); const step = D.require('data/ifc-step'); const { of } = D.require('data/type-receipt');
    try {
      const door = (/** @type {string} */ name, /** @type {number} */ width) => ['define_type', { kind: 'door', name, operation: 'SINGLE_SWING_LEFT', width, height: 2.1 }];
      const first = await x.preview(await x.empty(), /** @type {any} */ ([wall([0, 0], [6, 0]), door('D9', 0.9), door('D10', 1), ['create_opening', { wall_id: 'new-1', offset: 1, width: null, height: null, sill: null, fill: 'door', name: 'Dörr', type: 'new-2' }]]));
      const id = await x.take(first.bytes, 'Prov dörr'); const [own] = await x.idsOf(id, 'IfcDoor'); const text = new TextDecoder().decode(first.bytes);
      const type = Number(/#(\d+)\s*=\s*IFCDOORTYPE\('[^']*',[^,]*,'D10'/.exec(text)?.[1]); assert.ok(own && type, 'the door and the wider type');
      // No door has the wider type yet: the core has no size to take from it, and the app says so of a type so that Dörr asks for it.
      const listed = (await step.types(first.bytes)).types.filter((y) => y.ifcClass === 'IfcDoorType').map((y) => [y.name, y.opening || null, y.drawn || null]);
      assert.deepEqual(listed.sort(), [['D10', null, { width: 1, height: 2.1 }], ['D9', { width: 0.9, height: 2.1 }, null]], 'but how it is drawn is read (P-1414)');
      const refused = await x.preview(id, [['create_opening', { wall_id: (await x.idsOf(id, 'IfcWall'))[0], offset: 3, width: null, height: null, sill: 0, fill: 'door', type }]]).then(() => '', (err) => String(err.message)); assert.ok(/no door in the model/.test(refused), 'without a size: ' + refused);
      const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
      const storey = (await step.plan(first.bytes)).storeys[0]; const view = await D.require('viz/ol-storey').create(el, storey, {}); const steps = /** @type {any[]} */ ([]);
      const guid = (await step.types(first.bytes)).types.find((y) => y.name === 'D10').guid; const list = [{ ref: guid, kind: 'door', name: 'D10', width: null, bare: true, drawn: { width: 1, height: 2.1 }, model: true }];
      const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [storey], types: () => list, add: (name, args) => { steps.push([name, args]); return { ok: true, description: name }; }, ops: () => [] }); document.body.appendChild(bar.el);
      try {
        bar.use('door'); bar.state.types.door = guid; bar.render(); const fields = () => Array.from(bar.el.querySelectorAll('[data-model-tools-opening]')).map((y) => y.getAttribute('data-model-tools-opening')).join();
        assert.equal(fields(), 'width,height,sill', 'Dörr asks for the size of a type nothing has'); assert.ok(bar.el.querySelector('[data-model-tools-bare]'), 'and says why');
        assert.deepEqual([bar.state.openings.door.width, bar.state.openings.door.height], [1, 2.1], 'with the size it is drawn with'); bar.state.openings.door.height = 2; bar.render(); assert.equal(bar.state.openings.door.height, 2, 'which can be changed'); bar.state.openings.door.height = 2.1;
        const [px, py] = view.pixelOf([4, 0]); bar.tool.click(px, py, {}); assert.equal(bar.state.error, ''); assert.deepEqual([steps.length, steps[0][1].type, steps[0][1].width, steps[0][1].height], [1, guid, 1, 2.1]);
        list[0].bare = false; bar.render(); assert.equal(fields(), 'sill', 'a type with a door gives its own size');
      } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
      const placed = await x.preview(id, [steps[0]]); assert.ok(placed.bytes.length > first.bytes.length, 'the core takes the step');
      const swapped = await x.preview(id, [['swap_fill', { id: own, fill: null, type, width: 1, height: 2.1, sill: null }]]);
      const got = of(swapped.ops, swapped.report, await step.plan(first.bytes), await step.plan(swapped.bytes));
      assert.deepEqual([got.fills, got.resized, got.elements], [1, 1, 0]);
      const same = await x.preview(id, [['swap_fill', { id: own, fill: null, type: Number(/#(\d+)\s*=\s*IFCDOORTYPE\('[^']*',[^,]*,'D9'/.exec(text)?.[1]), width: null, height: null, sill: null }]]).catch((err) => String(err.message));
      if (typeof same !== 'string') assert.equal(of(same.ops, same.report, await step.plan(first.bytes), await step.plan(same.bytes)).resized, 0, 'the type it has changes no opening');
    } finally { await x.clean(); }
    return 'ok';
  }, 300000);

  test('shapes with Python: the core takes an outline with a corner more and with one less from Redigera form, for a footing, a plate and a covering (P-1382)', async (assert) => {
    if (!(await real())) return SKIPPED;
    const x = shop(); const step = D.require('data/ifc-step'); const shapes = D.require('data/shape-edit');
    try {
      const flat = (/** @type {string} */ ifcClass, /** @type {number[][]} */ outline, /** @type {number} */ z, /** @type {number} */ depth) => ['create_element', { storey: 'Plan 1', ifc_class: ifcClass, name: ifcClass, at: null, z, shape: { profile: 'polygon', x: null, y: null, radius: null, outline, depth, along: 'z' } }];
      const first = await x.preview(await x.empty(), /** @type {any} */ ([flat('IfcFooting', [[10, 0], [13, 0], [13, 2], [10, 2]], -0.6, 0.4), flat('IfcPlate', [[10, 5], [12, 5], [12, 6], [10, 6]], 1, 0.02),
        wall([0, 0], [5, 0]), wall([5, 0], [5, 4]), wall([5, 4], [0, 4]), wall([0, 4], [0, 0]), ['create_spaces', { storey: 'Plan 1', rooms: [{ at: [2, 2], index: null, name: 'Rum', long_name: null }], height: null }],
        ['create_coverings', { ids: ['new-7'], predefined_type: 'FLOORING', type: null, thickness: 0.014, height: null, side: null, name: 'Golv' }]]));
      const id = await x.take(first.bytes, 'Prov former'); let turn = 0; const told = [];
      const facts = (/** @type {Uint8Array} */ bytes, /** @type {number} */ el) => step.shape('test:core-shape-' + (turn += 1), async () => bytes, el);
      for (const cls of ['IfcFooting', 'IfcPlate', 'IfcCovering']) {
        const [el] = await x.idsOf(id, cls); const was = shapes.planRing(await facts(first.bytes, el)); assert.ok(was.ring && was.ring.length === 4, cls + ': its corners are read: ' + JSON.stringify(was));
        const [a, b] = was.ring; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const c = was.ring[2]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // A corner out from the middle of the first side, away from the rest.
        const out = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; const sign = out[0] * (c[0] - a[0]) + out[1] * (c[1] - a[1]) > 0 ? -0.3 : 0.3; const peak = mid.map((v, i) => Math.round((v + out[i] * sign) * 1000) / 1000);
        for (const outline of [[a, peak, ...was.ring.slice(1)], was.ring.slice(0, 3)]) {
          const got = await x.preview(id, [['edit_element', { id: el, outline }]]); const now = shapes.planRing(await facts(got.bytes, el));
          assert.ok(now.ring && now.ring.length === outline.length, `${cls} with ${outline.length} corners: ${JSON.stringify(now)}`);
          assert.ok(outline.every((q) => now.ring.some((/** @type {number[]} */ r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 1e-3)), `${cls}: the corners asked for, ${JSON.stringify([outline, now.ring])}`);
        }
        told.push(cls);
      }
      return told.join(', ') + ', with five corners and with three';
    } finally { await x.clean(); }
  }, 600000);
})();
