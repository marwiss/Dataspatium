// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A rebuilding's materials before, demolished, kept, new and after (P-2547, analysis/material-flow): the steps come of the elements' Status,
 * a door without one follows its wall, and what has no status or no quantity is counted and never guessed. Made-up models only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const datasets = D.require('data/datasets');
  const say = D.require('ui/i18n').t;

  test('material flow: the five steps, the share kept, per square metre, and what is unknown (P-2547)', (t) => {
    const flows = D.require('analysis/material-flow'); const row = (/** @type {number} */ id, /** @type {string} */ label, /** @type {number|null} */ mass, /** @type {number|null} */ volume) => ({ id, key: 'm:' + label.toLowerCase(), label, hasMaterial: !!label, mass, volume });
    const elements = [{ id: 1, status: 'EXISTING' }, { id: 2, status: 'DEMOLISH' }, { id: 3, status: 'NEW' }, { id: 4, status: '' }, { id: 5, status: 'TEMPORARY' }, { id: 6, status: 'EXISTING', hosted: true }, { id: 7, status: 'EXISTING', hasParts: true }];
    const rows = [row(1, 'Tegel', 300, 0.3), row(2, 'Tegel', 100, 0.1), row(3, 'Trä', 50, 0.1), row(3, 'Gips', null, 0.02), row(4, 'Trä', 20, 0.04), row(5, 'Trä', 999, 9), row(6, '', null, null)];
    const m = flows.build(elements, rows); const of = (/** @type {any} */ f, /** @type {string} */ label) => { const x = f.materials.find((/** @type {any} */ y) => y.label === label); return [x.before, x.demolished, x.kept, x.new, x.after, x.unknown, x.share, x.lacking]; };
    t.deepEqual(of(m, 'Tegel'), [400, 100, 300, 0, 300, 0, 0.75, 0]); t.deepEqual(of(m, 'Trä'), [0, 0, 0, 50, 50, 20, null, 0], 'what has no status is in no step, and the temporary nowhere');
    t.deepEqual(of(m, 'Gips'), [0, 0, 0, null, null, 0, null, 1], 'an unknown weight is no nought'); t.deepEqual(of(m, say('flow.nomaterial')), [null, 0, null, 0, null, 0, null, 1]);
    t.deepEqual([m.total.before, m.total.after, m.total.share, m.unknown, m.temporary, m.unquantified, m.hosted], [400, 350, 0.75, [4], [5], [3, 6], 1]);
    const v = flows.build(elements, rows, 'volume'); t.deepEqual([v.total.new.toFixed(2), v.unquantified], ['0.12', [6]]);
    const a = flows.build(elements, rows, 'perArea', 100); t.deepEqual([a.total.before, a.total.new, a.total.share], [4, 0.5, 0.75]); const none = flows.build(elements, rows, 'perArea', null); t.deepEqual([none.total.before, none.total.share], [null, 0.75]);
    t.ok(flows.words(none).includes(say('flow.noarea')) && flows.words(a, { area: { value: 100, text: 'X' } }).includes(say('flow.area', { area: '100', from: 'X' })));
    const table = flows.table(m); t.ok(table.rows.every((r) => r.length === table.columns.length) && table.rows[table.rows.length - 1][6] === 75, JSON.stringify(table.rows)); t.ok(!/flow\./.test(JSON.stringify([table, flows.words(m), flows.words(v)])), 'every text is there');
    const silent = flows.build([{ id: 4, status: '' }], [row(4, 'Trä', 20, 0.04)]); t.deepEqual([silent.said, silent.total.unknown, flows.words(silent)], [false, 20, [say('flow.nostatus')]]); t.deepEqual(flows.table(flows.build([], [])).rows, []);
    t.ok(flows.words(flows.build([{ id: 3, status: 'NEW' }], [row(3, 'Trä', 50, 1)])).includes(say('flow.nobefore')) && flows.words(flows.build([{ id: 1, status: 'EXISTING' }], [row(1, 'Trä', null, 1)])).includes(say('flow.beforeunknown')));
  });

  test('material flow: read from a model with Status, Qto and density, and shown in the inventory with the way to what is missing (P-2547)', async (t) => {
    const s = small.start({ name: 'ombyggnad.ifc' }); const wall = (/** @type {string} */ name) => s.add(`IFCWALL('${s.G()}',$,'${name}',$,$,#${s.place()},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`);
    const [stays, goes, fresh, silent] = ['Står', 'Rivs', 'Ny', 'Tyst'].map(wall); const door = s.add(`IFCDOOR('${s.G()}',$,'Dörr',$,$,#${s.place()},$,$,2.1,0.9,.DOOR.,$,$)`);
    const hole = s.add(`IFCOPENINGELEMENT('${s.G()}',$,'Öppning',$,$,#${s.place()},$,$,.OPENING.)`); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${stays},#${hole})`); s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${hole},#${door})`);
    s.contain(s.storeys[0], [stays, goes, fresh, silent, door]); s.quantities([stays, goes, fresh, silent], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] });
    for (const [el, word] of /** @type {Array<[number, string]>} */ ([[stays, 'EXISTING'], [goes, 'DEMOLISH'], [fresh, 'NEW']])) s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${el}),#${s.add(`IFCPROPERTYSET('${s.G()}',$,'Pset_WallCommon',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${word}')),$)`)}))`)})`);
    const brick = s.add("IFCMATERIAL('Tegel',$,'brick')"); s.add(`IFCMATERIALPROPERTIES('Pset_MaterialCommon',$,(#${s.add("IFCPROPERTYSINGLEVALUE('MassDensity',$,IFCMASSDENSITYMEASURE(1500.),$)")}),#${brick})`); s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,${s.list([stays, goes, fresh, silent])},#${brick})`);
    const ds = await D.require('io/import').run(s.file(), { format: 'model' }, null, 'Ombyggnaden'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root);
    const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 1000; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    try {
      const inventory = D.require('analysis/inventory'); const built = inventory.build(await inventory.gather(ds.id)); const f = D.require('analysis/material-flow').build(built.elements, built.rows); const x = f.materials.find((/** @type {any} */ m) => m.label === 'Tegel');
      t.deepEqual([x.before, x.demolished, x.kept, x.new, x.after, x.unknown, x.share], [3000, 1500, 1500, 1500, 3000, 1500, 0.5]); t.deepEqual([f.unknown.length, f.hosted, f.unquantified.length], [1, 1, 1], 'the door follows its wall, and has no weight');
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'inventory' } }); shell.activate('analysera'); await wait(() => at('[data-inventory-result="reuse"]'), 'the inventory');
      const set = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; set(await wait(() => at('[data-inventory-view]'), 'the views'), 'flow');
      const shown = await wait(() => at('[data-inventory-result="flow"]'), 'the steps'); t.ok(shown.textContent.includes(say('flow.share', { share: '50', what: say('flow.by.mass') })), shown.textContent); const card = await wait(() => at('[data-flow-card]'), 'what is missing');
      t.deepEqual(Array.from(card.querySelectorAll('[data-flow-missing]')).map((el) => /** @type {any} */ (el).dataset.flowMissing + el.getAttribute('data-n')), ['unknown1', 'unquantified1']); t.ok(!/flow\./.test(card.textContent), card.textContent);
      set(await wait(() => at('[data-flow-measure]'), 'the measure'), 'perArea'); await wait(() => at('[data-inventory-result="flow"]') && at('[data-inventory-result="flow"]').textContent.includes(say('flow.noarea')), 'that no area is known');
      const show = await wait(() => at('[data-flow-show="unknown"]'), 'the way to it'); (show.querySelector('button') || show).click(); await wait(() => at('.dm-center [data-model-view], .dm-center dm-view-bar, .dm-center canvas'), 'the model');
    } finally { root.remove(); await datasets.remove(ds.id, { quiet: true }); }
  }, 120000);
})();
