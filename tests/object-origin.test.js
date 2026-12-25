// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An object's own origin in Objekt (P-2707): the place the app gives it per kind (data/object-origin), and the section in the inspector
 * with the cross in 3D, for a turned sign drawn far from its origin, a chair that has it right, a wall that starts elsewhere and a type.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  const box = (/** @type {number[]} */ min, /** @type {number[]} */ max) => ({ min, max });

  test('object-origin: a place per kind, how far from it, and what is fixed or uncertain', async (assert) => {
    await ai();
    const o = D.require('data/object-origin'); const at = (cls, b, known) => o.told(cls, b, known).at; const b = box([1, 2, 0.5], [2, 3, 1]);
    for (const [cls, kind] of [['IfcDoorType', 'fill'], ['IfcWindowStyle', 'fill'], ['IfcWallStandardCase', 'wall'], ['IfcColumn', 'axis'], ['IfcSlabType', 'flat']]) { const x = o.told(cls, b); assert.deepEqual([x.kind, x.stated, x.sure], [kind, true, true], cls); }
    assert.deepEqual(at('IfcFurniture', b), [1.5, 2.5, 0.5], 'the middle at the floor'); assert.deepEqual(at('IfcSanitaryTerminalType', b), [1.5, 3, 0.5], 'the back, its front towards -Y');
    assert.deepEqual(at('IfcOutlet', b), [1.5, 3, 0.75]); assert.deepEqual(at('IfcLightFixtureType', b), [1.5, 2.5, 1]); assert.deepEqual(at('IfcElementAssembly', b), [1.5, 2.5, 0.5]);
    assert.deepEqual([o.kindOf('IfcSign', b), o.kindOf('IfcSignType', box([0, 0, 0], [0.6, 0.1, 2.4])), o.kindOf('IfcSign', null)], ['mount', 'floor', 'mount'], 'a sign on a wall and one on its post');
    for (const cls of ['IfcBuildingElementProxyType', '', 'IfcWidget']) { const x = o.told(cls, b); assert.deepEqual([x.at, x.sure], [[1.5, 2.5, 0.5], false], cls + ' is uncertain'); } assert.ok(o.told('IfcFurnitureType', b).sure);
    // A couple of millimetres are no difference; five are, however large the object is.
    const chair = (d) => o.told('IfcFurniture', box([-1 + d, -1, 0], [1 + d, 1, 1])); assert.ok(chair(0).on && chair(0.001).on && !chair(0.005).on); assert.equal(Math.round(chair(0.005).away * 1000), 5); assert.equal(chair(0).away, 0);
    // A door with casings 0.08 m on each side and above it, and a window, by their own measures; a door that says none is not judged.
    assert.ok(o.told('IfcDoor', box([-0.08, -0.02, 0], [0.98, 0.1, 2.18]), { overall: [0.9, 2.1] }).on);
    const door = o.told('IfcDoor', box([-0.08, -0.02, 0], [0.98, 0.1, 2.1]), { overall: [0.9, 2.1] }); assert.ok(door.on, JSON.stringify(door.at)); assert.ok(o.told('IfcWindow', box([-0.05, 0, -0.05], [1.25, 0.1, 1.45]), { overall: [1.2, 1.4] }).on);
    assert.ok(!o.told('IfcDoor', box([-0.45, 0, 0], [0.45, 0.1, 2.1]), { overall: [0.9, 2.1] }).on, 'an origin in the middle'); assert.equal(at('IfcDoor', b, {}), null);
    // A wall by its axis, whatever its mitres do to the box; a column within its section; a slab in the plane of its layers.
    assert.ok(o.told('IfcWall', box([-0.15, -0.15, 0], [4, 0.15, 2.5]), { axis: [0, 0] }).on); assert.deepEqual(at('IfcWall', box([1, 0, 0], [4, 0.3, 2.5]), { axis: [1, 0.15] }), [1, 0.15, 0]);
    assert.ok(o.told('IfcColumn', box([0, 0, 0], [0.3, 0.3, 3])).on && !o.told('IfcColumn', box([1, 0, 0], [1.3, 0.3, 3])).on); assert.ok(o.told('IfcSlab', box([5, 5, -0.2], [9, 9, 0])).on && !o.told('IfcSlab', box([5, 5, 1], [9, 9, 1.2])).on);
    assert.deepEqual([o.told('IfcFurniture', null).at, o.told('IfcFurniture', null).away], [null, 0], 'a shape not drawn');
    const lean = (cls, up) => Math.round(o.told(cls, b, {}, up).leans); assert.deepEqual([lean('IfcFurniture', [0, 0, 1]), lean('IfcFurniture', [0.5, 0, 0.866025404]), lean('IfcBeam', [1, 0, 0])], [0, 30, 0]);
  }, 30000);

  test('object-origin: steps that wait move the origin, each from where the one before left it, with the axes the core reads', async (assert) => {
    await ai();
    const o = D.require('data/object-origin'); const tidy = (/** @type {any} */ f) => f && [f.o, f.x, f.y, f.z].map((v) => v.map((c) => Math.round(c * 1e6) / 1e6 + 0)); const step = (/** @type {any} */ more) => Object.assign({ tool: 'move_origin', id: 7 }, more);
    assert.equal(o.movedBy([step({ point: [1, 0, 0] }), { tool: 'edit_type', id: 9 }], ['9', 'guid']), null, 'another object');
    assert.deepEqual(tidy(o.movedBy([step({ point: [1, 2, 0], x_axis: [0, 1, 0] })], ['7'])), [[1, 2, 0], [0, 1, 0], [-1, 0, 0], [0, 0, 1]]);
    // The second counts in the first's axes: its X points along the old Y.
    const two = o.movedBy([step({ point: [1, 2, 0], x_axis: [0, 1, 0] }), step({ id: 'guid', point: [3, 0, 1] })], ['7', 'guid']); assert.deepEqual(tidy(two), [[1, 5, 1], [0, 1, 0], [-1, 0, 0], [0, 0, 1]]); assert.deepEqual(o.pointIn(two, [1, 6, 1]).map(Math.round), [1, 0, 0]);
    assert.deepEqual(tidy(o.movedBy([step({ z_axis: [1, 0, 0] })], ['7'])), [[0, 0, 0], [0, -1, 0], [0, 0, -1], [1, 0, 0]], 'z along the old x');
    assert.deepEqual(tidy(o.within({ o: [10, 0, 0], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] }, two)), [[5, 1, 1], [-1, 0, 0], [0, -1, 0], [0, 0, 1]], 'and in the model');
  }, 30000);

  test('object-origin: an origin near the object is in the picture from the start, one far away when it is asked for', async (assert) => {
    await ai();
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'bild.ifc' }); const { add, G, place } = f; const chair = add(`IFCFURNITURE('${G()}',$,'Stol',$,$,#${place(2, 3, 0)},#${f.box(1, 1, 1)},$,.CHAIR.)`); f.contain(f.storeys[0], [chair]);
    const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:600px; height:400px;'; document.body.append(host); const view = await D.require('viz/model-draw').render(host, { bytes: new TextEncoder().encode(f.text()), visible: [chair] });
    try {
      const own = (/** @type {number} */ d) => ({ o: [2 + d, 3, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }); const sees = (/** @type {number[]} */ p) => { const at = view.screenOf(p); return !!at && at[0] >= 0 && at[0] <= 600 && at[1] >= 0 && at[1] <= 400; }; const canvas = host.querySelector('canvas');
      view.fit([chair]); view.setOwnPlacement(own(0), [chair]); assert.ok(sees([2, 3, 0]) && !view.originFar([chair]) && !canvas.hasAttribute('data-model-own-away')); assert.ok(!sees([7, 3, 0]));
      view.setOwnPlacement(own(5), [chair]); assert.ok(sees([7, 3, 0]) && sees([2, 3, 0]), 'fitted anew with both'); assert.ok(canvas.hasAttribute('data-model-own-away') && !view.originFar([chair]));
      view.setOwnPlacement(own(200), [chair]); assert.ok(view.originFar([chair]) && sees([2, 3, 0]) && !sees([202, 3, 0]), 'the object alone'); view.fit([chair], undefined, undefined, true); assert.ok(sees([202, 3, 0]) && sees([2, 3, 0]), 'asked for');
      view.setOwnPlacement(null); assert.ok(!canvas.hasAttribute('data-model-own-away')); view.fit([chair]); assert.ok(!sees([202, 3, 0]));
    } finally { view.destroy(); host.remove(); }
  }, 60000);

  test('object-origin in Rita: the section for a turned sign far from its origin, a chair, a wall and a type by itself', async (assert) => {
    await ai();
    const datasets = D.require('data/datasets'); const { t } = D.require('ui/base'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'nollpunkt.ifc' }); const { add, G, place } = f; const m = (v) => t('object.origin.metres', { n: D.require('ui/i18n').formatNumber(v) });
    const turned = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((2.,8.,0.))')},#${add('IFCDIRECTION((0.,0.,1.))')},#${add('IFCDIRECTION((0.866025404,0.5,0.))')})`)})`);
    const sign = add(`IFCSIGN('${G()}',$,'Vägskylt',$,$,#${turned},#${f.box(0.6, 0.1, 2.4, false, [4, 0])},$,.PICTORAL.)`); const chair = add(`IFCFURNITURE('${G()}',$,'Stol',$,$,#${place(1, 1, 0)},#${f.box(0.5, 0.5, 0.9)},$,.CHAIR.)`);
    const wall = add(`IFCWALL('${G()}',$,'Vägg',$,$,#${place(4, 3, 0)},#${f.box(6, 0.2, 2.7, true)},$,.STANDARD.)`);
    const stool = f.box(0.4, 0.4, 0.8, false, [2, 0]);
    const rep = add(`IFCREPRESENTATIONMAP(#${add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},#${/#(\d+)/.exec(/** @type {any} */ (/IFCPRODUCTDEFINITIONSHAPE\(\$,\$,\((#\d+)/.exec(f.text().split('\n').find((l) => l.startsWith(`#${stool}=`))))[1])[1]})`);
    const type = add(`IFCFURNITURETYPE('${G()}',$,'Pall',$,$,$,(#${rep}),$,$,.NOTDEFINED.,$)`);
    f.contain(f.storeys[0], [sign, chair, wall]); const text = f.text(); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([text], 'nollpunkt.ifc'), { format: 'model' }, null, 'Nollpunkten'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'in the store'); const say = (part) => (q(`.dm-right [data-object-origin-${part}]`) || {}).textContent || '';
      const show = async (/** @type {number} */ el, /** @type {string} */ kind) => {
        // Out of Objekt and of Rita first: an element asked for is taken when the mode opens.
        if (q('[data-object-up] button')) q('[data-object-up] button').click(); if (shell.store.get().mode === 'rita') { shell.activate('hantera'); await waitFor(() => shell.store.get().mode === 'hantera', 5000, 'Hantera'); }
        shell.store.set({ openElement: { datasetId: id, id: el, ids: [el] } }); shell.activate('rita');
        await waitFor(() => { const b = q('[data-model-open-object] button'); if (b && !(q('[data-object-shown]') && q('[data-object-shown]').getAttribute('data-object-shown') === String(el))) b.click(); return q(`[data-object-shown="${el}"]`) && q(`.dm-right [data-object-origin="${kind}"]`); }, 60000, 'the section of ' + kind);
      };
      await show(sign, 'floor'); let canvas = q('[data-model-frame] .dm-model-host canvas');
      await waitFor(() => canvas.getAttribute('data-model-own-better') === '4 0 0', 20000, 'the cross at the foot of the post, in the sign\'s own axes'); assert.equal(canvas.getAttribute('data-model-own-placement'), '2 8 0 30');
      assert.equal(say('axes'), t('object.origin.proposed', { text: t('object.origin.axes.free') }));
      const now = (place, d, at) => t('object.origin.now', { d: m(d), place: t('object.origin.at.' + place), x: m(at[0]), y: m(at[1]), z: m(at[2]) }); assert.equal(say('now'), now('floor', 4, [4, 0, 0])); assert.ok(!say('fixed') && !say('unsure'));
      await show(chair, 'floor'); canvas = q('[data-model-frame] .dm-model-host canvas'); await waitFor(() => say('now') === t('object.origin.on', { place: t('object.origin.at.floor') }), 10000, 'the chair has it right'); assert.ok(!canvas.hasAttribute('data-model-own-better'), 'no cross');
      await show(wall, 'wall'); canvas = q('[data-model-frame] .dm-model-host canvas'); assert.equal(say('axes'), t('object.origin.stated', { text: t('object.origin.axes.wall') })); await waitFor(() => say('now') === now('wall', 3, [-3, 0, 0]), 10000, 'where its axis begins'); assert.equal(say('fixed'), t('object.origin.fixed.wall')); assert.equal(q('.dm-right [data-object-origin]').querySelectorAll('button, dm-button').length, 0, 'no dead button');
      // A type that nothing is of, by itself.
      const press = (/** @type {any} */ row) => (row.querySelector('[data-part="main"]') || row).click(); const own = () => q(`.dm-left [data-object-open-type="${type}"]`);
      if (!own()) press(await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => x.textContent.includes('IfcFurnitureType')), 10000, 'its class')); press(await waitFor(own, 5000, 'the type'));
      await waitFor(() => q(`[data-object-type-shown="${type}"] canvas[data-model-own-better="2 0 0"]`), 30000, 'the cross in its view'); await waitFor(() => say('now') === now('floor', 2, [2, 0, 0]), 10000, 'and told');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
