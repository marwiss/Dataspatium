// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An object's own origin in Objekt (P-2707): the place proposed per kind, when it is told to lie far away (data/object-origin), and the
 * section in the inspector with the cross in 3D, for a turned sign drawn far from its origin, a chair that has it right and a wall.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } }
  const box = (/** @type {number[]} */ min, /** @type {number[]} */ max) => ({ min, max });

  test('object-origin: a place per kind, none where IFC states the axes, and what is far', async (assert) => {
    await ai();
    const o = D.require('data/object-origin'); const at = (cls, b) => o.told(cls, b).at; const b = box([1, 2, 0.5], [2, 3, 1]);
    for (const [cls, kind] of [['IfcDoorType', 'fill'], ['IfcWindowStyle', 'fill'], ['IfcWallStandardCase', 'wall'], ['IfcColumn', 'axis'], ['IfcSlabType', 'flat']]) { const x = o.told(cls, b); assert.deepEqual([x.kind, x.stated, x.at], [kind, true, null], cls); }
    assert.deepEqual(at('IfcFurniture', b), [1.5, 2.5, 0.5], 'the middle at the floor'); assert.deepEqual(at('IfcSanitaryTerminalType', b), [1.5, 3, 0.5], 'the back, its front towards -Y');
    assert.deepEqual(at('IfcOutlet', b), [1.5, 3, 0.75]); assert.deepEqual(at('IfcLightFixtureType', b), [1.5, 2.5, 1]); assert.deepEqual(at('IfcElementAssembly', b), [1.5, 2.5, 0.5]); assert.deepEqual(at('', b), [1.5, 2.5, 0.5], 'a class not known');
    assert.deepEqual([o.kindOf('IfcSign', b), o.kindOf('IfcSignType', box([0, 0, 0], [0.6, 0.1, 2.4])), o.kindOf('IfcSign', null)], ['mount', 'floor', 'mount'], 'a sign on a wall and one on its post');
    // Half the greatest measure, and 0.3 m for what is small.
    const handle = (d) => o.told('IfcDiscreteAccessory', box([d, 0, 0], [d + 0.12, 0.05, 0.02])).far; assert.ok(!handle(0.29) && handle(0.31), 'a small thing');
    const large = (d) => o.told('IfcFurniture', box([-1, d, 0], [1, d + 0.5, 1])).far; assert.ok(!large(0.95) && large(1.05), 'a large one'); assert.equal(o.told('IfcFurniture', box([-1, -1, 0], [1, 1, 1])).away, 0, 'within the shape');
    assert.ok(o.told('IfcFurniture', box([-1, -1, 0], [1, 1, 1])).on); assert.deepEqual([o.told('IfcFurniture', null).at, o.told('IfcFurniture', null).far], [null, false], 'a shape not drawn');
  }, 30000);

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
        shell.store.set({ openElement: { datasetId: id, id: el, ids: [el] } }); if (shell.store.get().mode !== 'rita') shell.activate('rita');
        await waitFor(() => { const b = q('[data-model-open-object] button'); if (b && !(q('[data-object-shown]') && q('[data-object-shown]').getAttribute('data-object-shown') === String(el))) b.click(); return q(`[data-object-shown="${el}"]`) && q(`.dm-right [data-object-origin="${kind}"]`); }, 60000, 'the section of ' + kind);
      };
      await show(sign, 'floor'); const canvas = q('[data-model-frame] .dm-model-host canvas');
      await waitFor(() => canvas.getAttribute('data-model-own-better') === '4 0 0', 20000, 'the cross at the foot of the post, in the sign\'s own axes'); assert.equal(canvas.getAttribute('data-model-own-placement'), '2 8 0 30');
      assert.equal(say('axes'), t('object.origin.proposed', { text: t('object.origin.axes.free') })); assert.equal(say('place'), t('object.origin.proposed', { text: t('object.origin.at.floor') }));
      assert.equal(say('now'), t('object.origin.now', { x: m(-4), y: m(0), z: m(0) })); assert.ok(say('far').includes(t('object.origin.far', { d: m(3.7) })), say('far'));
      await show(chair, 'floor'); await waitFor(() => say('now') === t('object.origin.on'), 10000, 'the chair has it right'); assert.ok(!canvas.hasAttribute('data-model-own-better') && !say('far'), 'no cross and nothing told');
      await show(wall, 'wall'); assert.equal(say('axes'), t('object.origin.stated', { text: t('object.origin.axes.wall') })); assert.equal(say('place'), t('object.origin.at.wall')); assert.ok(!say('now') && !canvas.hasAttribute('data-model-own-better'), 'IFC has the axes, so nothing is proposed');
      // A type that nothing is of, by itself.
      const press = (/** @type {any} */ row) => (row.querySelector('[data-part="main"]') || row).click(); const own = () => q(`.dm-left [data-object-open-type="${type}"]`);
      if (!own()) press(await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => x.textContent.includes('IfcFurnitureType')), 10000, 'its class')); press(await waitFor(own, 5000, 'the type'));
      await waitFor(() => q(`[data-object-type-shown="${type}"] canvas[data-model-own-better="2 0 0"]`), 30000, 'the cross in its view'); await waitFor(() => say('now') === t('object.origin.now', { x: m(-2), y: m(0), z: m(0) }) && say('far'), 10000, 'and told');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
