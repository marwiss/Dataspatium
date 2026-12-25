// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objekt, one object or type by itself (P-2638): its parts with those alike as one, where it is used and the types there are
 * (data/object-parts), a wall's layers from the file, and the whole way in Rita: opened, into a part and out, in plan, the rest faint.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const bytesOf = (text) => new TextEncoder().encode(text);

  /** Two outer doors of one type in a wall with layers, each with a leaf that has three hinges alike and a lock with a cylinder; a third lock lies loose. Made up. */
  function doors(more = false) {
    const f = D.require('tests/fixtures/small-ifc').start({ storeys: ['Plan 1', 'Plan 2'], name: 'dorrar.ifc' }); const { add, G, list, place, box } = f; const ids = /** @type {Record<string, number>} */ ({});
    const part = (key, cls, name, at, form, end) => (ids[key] = add(`${cls}('${G()}',$,'${name}',$,$,#${place(...at)},${form ? '#' + box(...form) : '$'},$${end})`));
    const typed = (type, list1) => add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list(list1)},#${type})`);
    const lock = (key, x, y, z) => part(key, 'IFCDISCRETEACCESSORY', key === 'loose' ? 'Lås lös' : 'Lås ' + key, [x, y, z], [0.15, 0.03, 0.2], ',.NOTDEFINED.');
    for (const [i, x] of [[1, 1], [2, 5]]) {
      for (const j of [1, 2, 3]) part(`hinge${i}${j}`, 'IFCMECHANICALFASTENER', 'Gångjärn', [x - 0.5, 0, j * 0.6], [0.04, 0.04, 0.1], ',$,$,.USERDEFINED.');
      part('cylinder' + i, 'IFCDISCRETEACCESSORY', 'Cylinder', [x + 0.4, 0.05, 1], [0.03, 0.06, 0.03], ',.NOTDEFINED.'); lock('lock' + i, x + 0.4, 0, 0.95); f.aggregate(ids['lock' + i], [ids['cylinder' + i]]);
      part('leaf' + i, 'IFCPLATE', 'Dörrblad', [x, 0, 0], [0.9, 0.05, 2.1], ',.NOTDEFINED.');
      part('door' + i, 'IFCDOOR', 'Ytterdörr ' + i, [x, 0, 0], null, ',2.1,1.,.DOOR.,.SINGLE_SWING_LEFT.,$');
      f.aggregate(ids['door' + i], [ids['leaf' + i], ids[`hinge${i}1`], ids[`hinge${i}2`], ids[`hinge${i}3`], ids['lock' + i]]);
    }
    lock('loose', 8, 2, 0);
    part('wall', 'IFCWALL', 'Yttervägg', [4, 3, 0], [10, 0.3, 2.7, true], ',.STANDARD.'); part('slab', 'IFCSLAB', 'Platta', [4, 1.5, -0.2], [12, 6, 0.2], ',.BASESLAB.');
    ids.doorType = add(`IFCDOORTYPE('${G()}',$,'YD 10x21',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$)`); typed(ids.doorType, [ids.door1, ids.door2]);
    ids.lockType = add(`IFCDISCRETEACCESSORYTYPE('${G()}',$,'Låshus',$,$,$,$,$,$,.NOTDEFINED.)`); typed(ids.lockType, [ids.lock1, ids.lock2, ids.loose]);
    ids.wallType = add(`IFCWALLTYPE('${G()}',$,'YV 300',$,$,$,$,$,$,.STANDARD.)`); typed(ids.wallType, [ids.wall]);
    const layer = (name, d) => add(`IFCMATERIALLAYER(#${add(`IFCMATERIAL('${name}',$,$)`)},${d.toFixed(3)},$,$,$,$,$)`);
    add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${ids.wallType}),#${add(`IFCMATERIALLAYERSET(${list([layer('Tegel', 0.12), layer('Mineralull', 0.15), layer('Gips', 0.03)])},'YV 300',$)`)})`);
    if (more) {
      // Three types that nothing is of: one with a shape, one with layers and one with neither; and a wall turned thirty degrees.
      const body = box(0.6, 0.02, 0.6); const rep = add(`IFCREPRESENTATIONMAP(#${add('IFCAXIS2PLACEMENT3D(#' + add('IFCCARTESIANPOINT((0.,0.,0.))') + ',$,$)')},#${/#(\d+)/.exec(/IFCPRODUCTDEFINITIONSHAPE\(\$,\$,\((#\d+)/.exec(f.text().split('\n').find((l) => l.startsWith(`#${body}=`)) || '')[1])[1]})`);
      ids.signType = add(`IFCSIGNTYPE('${G()}',$,'Skylt P',$,$,$,(#${rep}),$,$,.PICTORAL.)`); ids.innerType = add(`IFCWALLTYPE('${G()}',$,'IV 100',$,$,$,$,$,$,.STANDARD.)`); ids.bareType = add(`IFCDOORTYPE('${G()}',$,'Tom typ',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$)`);
      add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${ids.innerType}),#${add(`IFCMATERIALLAYERSET(${list([layer('Skiva', 0.013), layer('Regel', 0.07)])},'IV 100',$)`)})`);
      const at = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((2.,8.,0.))')},#${add('IFCDIRECTION((0.,0.,1.))')},#${add('IFCDIRECTION((0.866025404,0.5,0.))')})`)})`);
      ids.turned = add(`IFCWALL('${G()}',$,'Sned vägg',$,$,#${at},#${box(4, 0.2, 2.5)},$,.STANDARD.)`);
    }
    f.contain(f.storeys[0], [ids.door1, ids.door2, ids.wall, ids.slab, ids.loose].concat(more ? [ids.turned] : []));
    return { text: f.text(), ids };
  }

  test('object-view: the parts in their levels, alike as one, and where a part and its type are used', async (assert) => {
    await ai();
    const p = D.require('data/object-parts'); const { text, ids } = doors(); const ix = p.indexOf(await D.require('data/ifc-step').structures(bytesOf(text)));
    const groups = p.partsOf(ix, ids.door1); assert.deepEqual(groups.map((g) => [g.name, g.ids.length, g.parts]).sort(), [['Dörrblad', 1, 0], ['Gångjärn', 3, 0], ['Lås lock1', 1, 1]]);
    assert.deepEqual(p.groupsOf(ix, [ids.lock1, ids.lock2, ids.loose]).map((g) => [g.name, g.ids.length]), [['Låshus', 2], ['Lås lös', 1]], 'of one type and with the same parts; the loose one has none');
    assert.equal(p.within(ix, ids.door1).length, 7, 'the door, its five parts and the cylinder'); assert.deepEqual(p.within(ix, ids.wall), [ids.wall]);
    assert.deepEqual(p.levels(ix, ids.cylinder1), [ids.door1, ids.lock1, ids.cylinder1]); assert.deepEqual(p.levels(ix, ids.cylinder1, ids.lock1), [ids.lock1, ids.cylinder1], 'from the one opened');
    const u = p.usedIn(ix, ids.lock1); assert.equal(u.types, 1, 'two doors of one type'); assert.deepEqual([u.type, u.count, u.wholes.map((g) => [g.name, g.ids.length])], [{ id: ids.lockType, name: 'Låshus', count: 3 }, 2, [['YD 10x21', 2]]]);
    const h = p.usedIn(ix, ids.hinge11); assert.deepEqual([h.type, h.count], [null, 1], 'without a type only its own whole');
    assert.deepEqual(p.typesOf(ix).map((c) => [c.cls, c.types.map((x) => [x.name, x.count])]), [['IfcDiscreteAccessoryType', [['Låshus', 3]]], ['IfcDoorType', [['YD 10x21', 2]]], ['IfcWallType', [['YV 300', 1]]]]);
    assert.equal(p.occurrenceOf(ix, ids.doorType), ids.door1); assert.equal(p.occurrenceOf(ix, ids.doorType, (id) => id === ids.leaf2), ids.door2, 'the one that has a shape'); assert.equal(p.occurrenceOf(ix, ids.wall), null);
    assert.ok(p.mayHaveLayers(ix, ids.wall) && !p.mayHaveLayers(ix, ids.door1) && !p.mayHaveLayers(ix, ids.lock1));
    // Two parts that hold each other, as a broken file may have it, end.
    ix.down.set(ids.cylinder1, [ids.lock1]); assert.equal(p.partsOf(ix, ids.lock1).length, 1); assert.ok(p.within(ix, ids.lock1).length === 2);
  }, 30000);

  test('object-view: the layers of a wall come from its type, or its own set, in the file\'s order', async (assert) => {
    await ai();
    const { text, ids } = doors(); const step = D.require('data/ifc-step'); const read = (id) => step.shape('object-view-layers', () => Promise.resolve(bytesOf(text)), id);
    assert.deepEqual((await read(ids.wall)).layerRows, [{ name: 'Tegel', thickness: 0.12 }, { name: 'Mineralull', thickness: 0.15 }, { name: 'Gips', thickness: 0.03 }]);
    assert.equal((await read(ids.slab)).layerRows, null, 'none without a set');
  }, 30000);

  test('object-view in Rita: a type nothing is of is shown by itself, and an object in its own placement', async (assert) => {
    await ai();
    const datasets = D.require('data/datasets'); const { t } = D.require('ui/base'); const { text, ids } = doors(true); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    const p = D.require('data/object-parts'); const ix = p.indexOf(await D.require('data/ifc-step').structures(bytesOf(text)));
    assert.deepEqual(p.typesOf(ix).flatMap((c) => c.types.filter((x) => !x.count).map((x) => x.name)).sort(), ['IV 100', 'Skylt P', 'Tom typ']); assert.equal(p.occurrenceOf(ix, ids.signType), null);
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([text], 'typer.ifc'), { format: 'model' }, null, 'Typerna'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: id, id: ids.turned, ids: [ids.turned] } }); shell.activate('rita');
      const canvas = await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn'); const press = (sel) => q(sel + ' button').click();
      (await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')).querySelector('button').click();
      await waitFor(() => canvas.getAttribute('data-model-own-placement') === '2 8 0 30', 20000, 'the wall in its own placement');
      assert.equal(document.querySelectorAll('[data-gap-mark]').length, 0, 'nothing measured to what is away');
      press('[data-object-flat="true"]'); await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m.getAttribute('data-storey-rotation') === '30'; }, 30000, 'level in plan'); press('[data-object-flat="false"]'); await waitFor(() => !q('[data-model-frame] .dm-model-host').hidden, 10000, '3D');
      const open = async (/** @type {number} */ type, /** @type {string} */ cls) => {
        if (!q(`.dm-left [data-object-open-type="${type}"]`)) { const row = await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => x.textContent.includes(cls)), 10000, cls); /** @type {any} */ (row.querySelector('[data-part="main"]') || row).click(); }
        const row = await waitFor(() => q(`.dm-left [data-object-open-type="${type}"]`), 5000, 'the type'); (row.querySelector('[data-part="main"]') || row).click(); await waitFor(() => q(`[data-object-shown-type="${type}"]`), 10000, 'its line');
      };
      await open(ids.signType, 'IfcSignType'); await waitFor(() => q(`[data-object-type-shown="${ids.signType}"] canvas`), 30000, 'its shape').catch((err) => { const m = q('[data-object-type-view]'); throw new Error(err.message + ': ' + (m ? m.outerHTML.replace(/"/g, '').slice(0, 500) : 'no view')); }); assert.equal(canvas.getAttribute('data-model-shown'), '0', 'nothing of the model'); assert.ok(!canvas.hasAttribute('data-model-own-placement'));
      assert.equal(q('.dm-right [data-object-used-type]').textContent, t('object.type.unused.long', { name: 'Skylt P' })); assert.ok(q('[data-object-unused]'));
      await open(ids.innerType, 'IfcWallType'); await waitFor(() => q(`[data-object-type-shown="${ids.innerType}"]`), 30000, 'a sample of its layers'); await waitFor(() => root.querySelectorAll('.dm-left [data-object-layer]').length === 2, 10000, 'and the layers');
      await open(ids.bareType, 'IfcDoorType'); await waitFor(() => (q('[data-object-type-said]') || {}).textContent === t('object.type.noshape'), 30000, 'said when there is nothing to show');
      // From a type with none to one with an occurrence, and back to the model.
      await open(ids.signType, 'IfcSignType'); press('[data-object-up]'); await waitFor(() => canvas.getAttribute('data-model-shown') === 'all' && !q('[data-object-type-view]'), 10000, 'the model again');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('object-view in Rita: a door by itself, into its lock and out, in plan, a type, and back to the model', async (assert) => {
    await ai();
    const datasets = D.require('data/datasets'); const { t } = D.require('ui/base'); const { text, ids } = doors(); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([text], 'dorrar.ifc'), { format: 'model' }, null, 'Dörrarna'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'in the store');
      shell.store.set({ openElement: { datasetId: id, id: ids.door1, ids: [ids.door1] } }); shell.activate('rita');
      const canvas = await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const tab = () => q('[data-view-tabs]'); const press = (sel) => q(sel + ' button').click(); const shown = () => q('[data-object-bar]:not([hidden]) [data-object-shown]'); const at = () => (shown() ? Number(shown().getAttribute('data-object-shown')) : null);
      assert.ok(tab().tabs.some((x) => x.id === 'model:object'), 'the tab');
      (await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')).querySelector('button').click();
      await waitFor(() => at() === ids.door1 && tab().active === 'model:object', 20000, 'the door by itself');
      assert.ok(q('[data-whole-bar]').hidden, 'one line at the foot');
      await waitFor(() => Number(canvas.getAttribute('data-model-shown')) === 7, 10000, 'the door and what it is made of, alone');
      const rows = () => Array.from(root.querySelectorAll('.dm-left [data-object-part]')).map((x) => [Number(x.getAttribute('data-object-part')), Number(x.getAttribute('data-object-n'))]);
      await waitFor(() => rows().length === 4, 10000, 'Delar'); assert.deepEqual(rows().map((x) => x[1]).sort(), [1, 1, 1, 3], 'the door and its three kinds of parts, the hinges as one');
      const used = () => q('.dm-right [data-object-used]'); await waitFor(() => used() && used().getAttribute('data-object-used') === String(ids.door1), 10000, 'Används i');
      assert.equal(used().querySelector('[data-object-used-type]').textContent, t('object.used.type', { name: 'YD 10x21', n: 2 })); assert.equal(used().querySelector('[data-object-used-wholes]').textContent, t('object.used.nowhole'));
      assert.ok(q('.dm-right [data-object-origin="fill"] [data-object-origin-now]'), 'where its origin lies, by its own width and height (P-2707)');
      assert.ok(canvas.hasAttribute('data-model-own-colours'), 'the object itself, chosen, keeps its colours');
      const line = q('[data-object-bar]').getBoundingClientRect(); const said = q('[data-model-said]'); if (said && !said.hidden) assert.ok(said.getBoundingClientRect().top >= line.bottom, 'the measures clear of the line');
      // Into the lock from the tree, and out with Esc.
      press(`.dm-left [data-object-into="${ids.lock1}"]`); await waitFor(() => at() === ids.lock1 && Number(canvas.getAttribute('data-model-shown')) === 2, 10000, 'the lock and its cylinder'); assert.equal(canvas.getAttribute('data-model-ghosts'), '4', 'the door\'s other parts faint, the rest of the model away');
      assert.equal(q('[data-object-hits]').textContent, '· ' + t('object.hits.types', { types: t('object.hits.ntypes', { n: 1 }), objects: t('object.hits.nobjects', { n: 2 }) }));
      assert.deepEqual(Array.from(root.querySelectorAll('[data-object-level]')).map((x) => x.textContent.trim()), ['Ytterdörr 1']);
      await waitFor(() => used().getAttribute('data-object-used') === String(ids.lock1), 10000, 'the lock chosen'); assert.equal(used().querySelector('[data-object-used-whole]').textContent.trim(), t('object.times', { name: 'YD 10x21', n: 2 }));
      assert.ok(canvas.hasAttribute('data-model-own-colours'), 'a part with a form and parts of its own too');
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await waitFor(() => at() === ids.door1, 10000, 'out again');
      // The rest faint; in plan on its storey.
      press('[data-object-faint]'); await wait(100); assert.equal(q('[data-object-faint] button').getAttribute('aria-pressed'), 'true');
      press('[data-object-flat="true"]'); const map = await waitFor(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey && x.hasAttribute('data-plan-within') && x; }, 30000, 'in plan, the rest faint');
      assert.ok(!map.hasAttribute('data-plan-alone')); press('[data-object-faint]'); await waitFor(() => q('[data-model-plan] .dm-model-plan-map[data-plan-alone]'), 10000, 'the rest away'); assert.equal(tab().active, 'model:object');
      press('[data-object-flat="false"]'); await waitFor(() => !q('[data-model-frame] .dm-model-host').hidden && at() === ids.door1, 10000, '3D again');
      // A type through its occurrence: the wall's layers as layers.
      const folder = await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => x.textContent.includes('IfcWallType')), 10000, 'Typer');
      /** @type {any} */ (folder.querySelector('[data-part="main"]') || folder).click();
      const type = await waitFor(() => q(`.dm-left [data-object-open-type="${ids.wallType}"]`), 5000, 'the type'); (type.querySelector('[data-part="main"]') || type).click();
      await waitFor(() => at() === ids.wall && q(`[data-object-type="${ids.wallType}"]`), 10000, 'the wall type'); await waitFor(() => root.querySelectorAll('.dm-left [data-object-layer]').length === 3, 20000, 'its three layers');
      assert.ok(q('.dm-left [data-object-layer="0"]').textContent.includes('Tegel'));
      assert.deepEqual(q('[data-object-tools]').items().map((x) => x.id).filter((x) => x !== 'shape'), ['place-type', 'edit-type', 'type-class', 'assembly', 'layerparts', 'new-type']);
      q('[data-object-tools]').items().find((x) => x.id === 'edit-type').onSelect(); await waitFor(() => q('.dm-right [data-type-maker] [data-type-maker-layer="2"]'), 30000, 'Redigera typ on it').catch((err) => { const m = q('.dm-right [data-type-maker]'); throw new Error(err.message + ': ' + (m ? m.textContent.slice(0, 200) : 'no form')); });
      // Out of the top level: the whole model.
      press('[data-object-up]'); await waitFor(() => q('[data-object-bar]').hidden && tab().active === 'model:3d', 10000, 'the model again'); await waitFor(() => canvas.getAttribute('data-model-shown') === 'all', 10000, 'all of it');
      assert.equal(root.querySelectorAll('.dm-left [data-object-part]').length, 0);
      // Only Rita has the tab.
      shell.activate('bearbeta'); await waitFor(() => tab() && tab().tabs.some((x) => x.id === 'model:3d'), 30000, 'Bearbeta'); assert.ok(!tab().tabs.some((x) => x.id === 'model:object'));
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
