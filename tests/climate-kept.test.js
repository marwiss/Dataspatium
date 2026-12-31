// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A material's climate value belongs to its model (P-2490, P-2491, P-2510, P-559, analysis/climate-kept): the same name in another model is not counted with
 * it, what the browser had for every model waits until the person takes it over, an undo keeps it, a file's own word is cleaned, and the view of
 * the materials says where each value comes from. Made-up models and values only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const OLD = ['klimat:epd', 'klimat:livscykel:material', 'klimat:resurser', 'klimat:resurser:br18', 'klimat:databas', 'klimat:kategorier'];

  /** A house with one wall of 1 m³ of plaster board. */
  async function opened(name) {
    const s = small.start({ name: name + '.ifc' }); const w = s.add(`IFCWALL('${s.G()}',$,'Vägg',$,$,#${s.place()},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`); s.contain(s.storeys[0], [w]);
    s.quantities([w], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] }); s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,(#${w}),#${s.add("IFCMATERIAL('Gips',$,'gypsum')")})`);
    return D.require('io/import').run(s.file(), { format: 'model' }, null, name);
  }
  const epd = (number, perUnit) => ({ number, perUnit, unitId: 'm3', indicator: 'GWP-fossil', reviewed: true, waste: false });
  /** Run with the browser's own values put aside. */
  async function apart(fn) {
    const had = await Promise.all(OLD.map((k) => idb.getSetting(k, null))); const made = [];
    try { for (const k of OLD) await idb.deleteSetting(k); return await fn(async (name) => { const ds = await opened(name); made.push(ds.id); return ds; }); } finally {
      for (let i = 0; i < OLD.length; i++) { if (had[i] === null) await idb.deleteSetting(OLD[i]); else await idb.setSetting(OLD[i], had[i]); }
      for (const id of made) await datasets.remove(id, { quiet: true });
    }
  }
  /** The A1–A3 of a model's one wall. */
  async function a1a3(id) { const climate = D.require('analysis/climate'); const data = await climate.gather(id); const rows = climate.compute(climate.decide(data).posts, { specific: await D.require('analysis/climate-declaration').specificFor(id, data.posts) }); return rows[0].gwp ? rows[0].gwp.a1a3 : null; }

  test('climate values: a value for a material counts in its own model and in no other (P-2490)', async (t) => apart(async (open) => {
    const declaration = D.require('analysis/climate-declaration'); const life = D.require('analysis/climate-life'); const [one, two] = [await open('Hus 1'), await open('Hus 2')]; const key = 'm:gips';
    await Promise.all([declaration.setEpd(one.id, key, epd('EPD-1', 7)), life.setEntry(one.id, key, { source: 'EPD-1', indicator: 'GWP-fossil', unitId: 'm3', values: { c3: 2 } })]);
    t.deepEqual([await a1a3(one.id), await a1a3(two.id)], [7, null], 'the other has the same name and no value');
    t.deepEqual([(await life.entries(one.id))[key].values, (await life.entries(two.id))[key]], [{ c3: 2 }, undefined], 'both of two at once stand, and in the one model');
    await declaration.setEpd(two.id, key, epd('EPD-2', 9)); t.deepEqual([await a1a3(one.id), await a1a3(two.id)], [7, 9]);
    // An undo of the model keeps what the person has said, and the file has it when it is read again.
    const before = await datasets.exportBytes(one.id); await declaration.setEpd(one.id, key, epd('EPD-1', 8)); await datasets.replaceBytes(one.id, before, { action: 'undo', description: 'prov' }); t.equal(await a1a3(one.id), 8, 'kept through an undo');
    await declaration.setEpd(one.id, key, null); t.equal(await a1a3(one.id), null, 'taken away');
  }), 60000);

  test('climate values: what the browser had for every model waits for the person, and a file is not trusted (P-2490)', async (t) => apart(async (open) => {
    const kept = D.require('analysis/climate-kept'); const declaration = D.require('analysis/climate-declaration'); const [one, two] = [await open('Hus 1'), await open('Hus 2')]; const keys = ['m:gips', 'm:sten'];
    await idb.setSetting('klimat:epd', { 'm:gips': epd('EPD-G', 5), 'm:annat': epd('EPD-A', 1), 'e:X|m3|1': { indicator: 'GWP-fossil', reviewed: true } });
    t.equal(await a1a3(one.id), null, 'not counted'); t.deepEqual(Object.keys(await declaration.epds(one.id)), ['e:X|m3|1'], 'what is said of a declaration holds in every model that has it');
    t.deepEqual((await kept.earlier(one.id, keys)).keys, ['m:gips'], 'told of, for the materials here'); await kept.adopt(one.id, keys);
    t.deepEqual([await a1a3(one.id), await a1a3(two.id), (await kept.earlier(one.id, keys)).keys, (await kept.earlier(two.id, keys)).keys], [5, null, [], ['m:gips']]);
    await kept.forget(keys); t.deepEqual([await a1a3(one.id), (await kept.earlier(two.id, keys)).keys, Object.keys(await idb.getSetting('klimat:epd', {})).sort()], [5, [], ['e:X|m3|1', 'm:annat']], 'thrown away, and the model keeps its own');
    await datasets.updateMeta(two.id, { [kept.KEY]: { epd: { 'm:gips': { number: { a: 1 }, perUnit: '9', reviewed: 'ja' }, 'm:x': 3 }, later: { 'e:Y': { indicator: 'GWP-fossil', values: { c3: 'x', c4: 1 } } }, life: [] } }, { quiet: true });
    t.deepEqual(await kept.of(two.id), { res: {}, 'res:br18': {}, 'res:co2data': {}, settled: {}, epd: { 'm:gips': { number: '', perUnit: null, unitId: '', indicator: '', reviewed: false, waste: false } }, life: {}, later: { 'e:Y': { indicator: 'GWP-fossil', values: { c4: 1 } } }, right: {} });
  }), 60000);

  /** A made-up climate database with two boards. */
  const database = () => { const res = (id, name, a) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density: 1000, areal: null, waste: 1, category: 'Prov', group: '10', a1a3: { typical: a, conservative: a }, a4: 0, a5: 0, transport: [] }); return { version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [res('1', 'Gipsskiva, prov', 1), res('2', 'Gipsskiva brand, prov', 3)], energy: [] }; };

  test('climate values: the chosen resource is the model\'s own, each database apart, and the earlier choices wait (P-2510)', async (t) => apart(async (open) => {
    const kept = D.require('analysis/climate-kept'); const climate = D.require('analysis/climate'); const [one, two] = [await open('Hus 1'), await open('Hus 2')]; const db = database(); const k = 'm:gips';
    const counted = async (id) => { const data = await climate.gather(id); return climate.compute(climate.decide(data).posts, { db, choices: await climate.choices(id) })[0].gwp.a1a3; }; const plain = await counted(two.id);
    await Promise.all([climate.choose(one.id, { [k]: '2' }), climate.choose(one.id, { 'm:sten': '' }), climate.choose(one.id, { [k]: '#D9' }, 'br18')]);
    t.deepEqual([await climate.choices(one.id), await climate.choices(one.id, 'br18'), await climate.choices(two.id)], [{ [k]: '2', 'm:sten': '' }, { [k]: '#D9' }, {}], 'three at once stand, each in its place, and none is a choice too');
    t.equal(await counted(one.id), 3000); await climate.choose(two.id, { [k]: '1' }); t.deepEqual([await counted(one.id), await counted(two.id)], [3000, 1000], 'the same name, another product'); await climate.choose(two.id, { [k]: null }); t.equal(await counted(two.id), plain, 'the proposal again');
    // What the browser had: with the share of a layer, what its rest is and the count, all of the one material.
    const old = { [k]: '2', ['andel:' + k]: '0.5', ['rest:' + k]: '1', ['antal:' + k]: '4', 'm:annat': '1' }; await idb.setSetting('klimat:resurser', old); await idb.setSetting('klimat:resurser:br18', { [k]: '#D1' });
    t.equal(await counted(two.id), plain, 'not counted'); t.deepEqual((await kept.earlier(one.id, [k])).keys, [], 'the model has its own choice'); const was = await kept.earlier(two.id, [k]); t.deepEqual([was.keys, was.res], [[k], { [k]: '2', ['andel:' + k]: '0.5', ['rest:' + k]: '1', ['antal:' + k]: '4' }]);
    await kept.adopt(two.id, [k]); t.deepEqual([await climate.choices(two.id), await climate.choices(two.id, 'br18'), (await kept.earlier(two.id, [k])).keys, (await kept.earlier(two.id, [k], 'br18')).res], [was.res, {}, [], { [k]: '#D1' }], 'only of the database that was asked for');
    await kept.forget([k]); t.deepEqual([await idb.getSetting('klimat:resurser', {}), await idb.getSetting('klimat:resurser:br18', {}), await climate.choices(two.id)], [{ 'm:annat': '1' }, { [k]: '#D1' }, was.res]);
    // Finland's database came later (P-1767): its choices have a place of their own, and the browser never had any.
    await climate.choose(two.id, { [k]: '9004' }, 'co2data'); t.deepEqual([await climate.choices(two.id, 'co2data'), await climate.choices(two.id), (await kept.earlier(one.id, [k], 'co2data')).res], [{ [k]: '9004' }, was.res, {}]); await kept.forget([k], 'co2data'); t.deepEqual(await climate.choices(two.id, 'co2data'), { [k]: '9004' });
    const stamp = () => D.require('analysis/climate-source').stamp(two.id); const before = await stamp(); await climate.choose(two.id, { [k]: '1' }); t.ok(before !== await stamp(), 'the figures beside the drawing are counted again');
  }), 60000);

  test('climate values: what is settled of an element is the model\'s own, kept through an undo, and the earlier settlements wait (P-559)', async (t) => apart(async (open) => {
    const kept = D.require('analysis/climate-kept'); const climate = D.require('analysis/climate'); const [one, two] = [await open('Hus 1'), await open('Hus 2')]; const guid = (await D.require('data/model').rowsOf(one.id, "select guid from data where namn = 'Vägg'"))[0].guid; const layer = guid + '#0';
    const counted = async (id) => climate.decide(await climate.gather(id), { settled: await climate.settled(id) }).elements[0].category; const rule = await counted(two.id); t.ok(rule !== 'grund', rule);
    await Promise.all([climate.settle(one.id, { [guid]: 'grund' }), climate.settle(one.id, { [layer]: 'ingar' })]); t.deepEqual([await climate.settled(one.id), await climate.settled(two.id)], [{ [guid]: 'grund', [layer]: 'ingar' }, {}], 'both of two at once, and in the one model');
    t.deepEqual([await counted(one.id), await counted(two.id)], ['grund', rule], 'a copy with the same elements is settled by itself'); const before = await datasets.exportBytes(one.id); await climate.settle(one.id, { [guid]: 'inner' }); await datasets.replaceBytes(one.id, before, { action: 'undo', description: 'prov' }); t.equal(await counted(one.id), 'inner', 'kept through an undo');
    // The dataset's own file has it, read in as another.
    const other = await datasets.importBytes(await datasets.exportBytes(one.id)); try { t.equal((await climate.settled(other.id))[guid], 'inner', 'with the file of the dataset'); } finally { await datasets.remove(other.id, { quiet: true }); }
    await climate.settle(one.id, { [guid]: null }); t.deepEqual(await climate.settled(one.id), { [layer]: 'ingar' }, 'handed back to the rules');
    // What the browser had, of elements here and elsewhere.
    await idb.setSetting('klimat:kategorier', { [guid]: 'skarm', [layer]: 'ingar_inte', annan: 'grund' }); t.equal(await counted(two.id), rule, 'not counted');
    const mine = await kept.earlier(one.id, [], '', [guid]); t.deepEqual([mine.settled, mine.elements], [{ [guid]: 'skarm' }, 1], 'the model\'s own goes first'); t.deepEqual((await kept.earlier(two.id, [], '', [guid])).elements, 1, 'an element and its layer are one');
    await kept.adopt(two.id, [], '', [guid]); t.deepEqual([await climate.settled(two.id), (await kept.earlier(two.id, [], '', [guid])).elements], [{ [guid]: 'skarm', [layer]: 'ingar_inte' }, 0]);
    await kept.forget([], '', [guid]); t.deepEqual([await idb.getSetting('klimat:kategorier', {}), await climate.settled(two.id)], [{ annan: 'grund' }, { [guid]: 'skarm', [layer]: 'ingar_inte' }], 'thrown away here only');
  }), 60000);

  test('climate values: the earlier settlements are offered in the climate declaration and in the inventory (P-559)', async (t) => apart(async (open) => {
    const say = D.require('ui/i18n').t; const climate = D.require('analysis/climate'); const ds = await open('Hus 1'); const guid = (await D.require('data/model').rowsOf(ds.id, "select guid from data where namn = 'Vägg'"))[0].guid; await idb.setSetting('klimat:kategorier', { [guid]: 'grund' });
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const at = (sel) => /** @type {any} */ (root.querySelector(sel));
    const wait = async (fn, what) => { for (let i = 0; i < 1000; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); }; const press = (el) => (el.querySelector('button') || el).click();
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'inventory' } }); shell.activate('analysera'); const there = await wait(() => at('[data-climate-earlier-settled="1"]'), 'the card in the inventory'); t.equal(there.querySelector('p').textContent, say('climate.earlier.settled', { n: 1 }));
      shell.store.set({ openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('hantera'); shell.activate('analysera'); await wait(() => at('[data-climate-view]') && at('[data-climate-earlier-settled="1"]'), 'the card in the declaration');
      press(at('[data-climate-earlier-forget]')); const dialog = await wait(() => document.querySelector('dialog[open]'), 'the question'); t.ok(dialog.textContent.includes(say('climate.earlier.elements', { n: 1 })), dialog.textContent); dialog.close(); await new Promise((r) => setTimeout(r, 100)); t.equal(Object.keys(await idb.getSetting('klimat:kategorier', {})).length, 1, 'closed, nothing is taken away');
      press(at('[data-climate-earlier-adopt]')); await wait(async () => (await climate.settled(ds.id))[guid] === 'grund' && at('[data-climate-result]') && !at('[data-climate-earlier]'), 'taken over and counted');
    } finally { root.remove(); }
  }), 90000);

  test('climate values: the material passport, the logbook and its reuse tell of the earlier choices, and take them over, and so does Publicera (P-2533, P-2570)', async (t) => apart(async (open) => {
    const climate = D.require('analysis/climate'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays'); const [pass, book, diary, page] = [await open('Hus 1'), await open('Hus 2'), await open('Hus 3'), await open('Hus 4')]; const guids = /** @type {Record<string, string>} */ ({}); for (const ds of [pass, book, diary, page]) guids[ds.id] = (await D.require('data/model').rowsOf(ds.id, "select guid from data where namn = 'Vägg'"))[0].guid;
    const wait = async (fn, what) => { for (let i = 0; i < 600; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); }; const press = (el) => (el.querySelector('button') || el).click();
    const adopt = async (root, ds, what) => { press(await wait(() => root.querySelector('[data-climate-earlier-settled="1"] [data-climate-earlier-adopt]'), 'the card in ' + what)); await wait(async () => (await climate.settled(ds.id))[guids[ds.id]] === 'grund', 'taken over in ' + what); await wait(() => !root.querySelector('[data-climate-earlier]'), 'the card gone in ' + what); };
    await D.ensure(['draw', 'bearbeta', 'analysera', 'issues', 'docgen', 'export', 'exportera', 'dela']);
    const documentOf = (ds) => { const panel = D.require('ui/docs/document-panel').create({ store: { get: () => ({ datasets: [ds], selectedId: ds.id }) }, shell: { log() {} } }); document.body.append(panel.el); panel.choose('builtin-materialpass'); return panel; };
    // Nothing in the browser: nothing is said.
    const quiet = documentOf(pass); await wait(() => quiet.el.querySelector('[data-climate-told]') && quiet.el.querySelector('.dm-doc-preview h1'), 'the passport'); await new Promise((r) => setTimeout(r, 200)); t.ok(quiet.el.querySelector('[data-climate-told]').hidden, 'and no card'); quiet.el.remove();
    for (const ds of [pass, book, diary]) await idb.changeSetting('klimat:kategorier', {}, (was) => Object.assign({}, was, { [guids[ds.id]]: 'grund' }));
    const panel = documentOf(pass);
    await adopt(panel.el, pass, 'the passport'); panel.el.remove();
    // The same document made into a page in Dela, Publicera (P-2570).
    await idb.changeSetting('klimat:kategorier', {}, (was) => Object.assign({}, was, { [guids[page.id]]: 'grund' })); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((d) => d.id === page.id), 'the dataset'); shell.store.set({ selectedId: page.id, delaTab: 'publish' }); shell.activate('dela'); await D.require('tests/person').publishAs(root, 'builtin-materialpass', page.name);
      t.ok((await wait(() => root.querySelector('[data-climate-earlier-about]'), 'the card in Publicera')).textContent.toLowerCase().includes('materialpass'), 'the card says that it is about the material passport (P-2583)');
      await adopt(root, page, 'Publicera'); t.ok(!root.querySelector('[data-climate-told]:not([hidden])'), 'nothing left to say');
    } finally { root.remove(); }
    // The logbook's dialog, which reads the model anew with what was taken over.
    const ui = { button: basic.button, toast: { show() {} }, dialog: { confirm: overlays.dialog.confirm, open: async (o) => { document.body.append(o.body); try { await wait(() => o.body.querySelector('[data-logbook-missing], [data-logbook-facts]'), 'the logbook'); await adopt(o.body, book, 'the logbook'); return false; } finally { o.body.remove(); } } } };
    await D.require('ui/share/logbook').create({ ui, shell: { log() {}, activate: async () => null }, store: { get: () => ({ datasets: [book], trash: [] }), set() {} }, services: { exporter: D.require('io/export'), files: { safeName: (n, x) => `${n}.${x}`, download() {} } } }, book);
    // The diary with the reuse and the values: the values and the resources too, since the climate is counted there.
    await idb.setSetting('klimat:databas', database()); await idb.setSetting('klimat:resurser', { 'm:gips': '2' });
    const view = D.require('ui/bearbeta/logbook-view').create({ name: () => 'Hus 3', onClose() {}, choose() {}, datasetId: () => diary.id, ops: () => [], picked: () => [] }); document.body.append(view.el);
    try {
      await view.show('v1', async () => (await D.require('data/model').original(diary.id)).bytes); const card = await wait(() => view.el.querySelector('[data-climate-earlier="1"]'), 'the card over the diary'); t.ok(card.textContent.includes('Gipsskiva brand, prov'), card.textContent);
      await adopt(view.el, diary, 'the diary'); t.deepEqual(await climate.choices(diary.id), { 'm:gips': '2' }, 'the resource too');
    } finally { view.destroy(); }
  }), 120000);

  test('climate values: the materials say where their value comes from, and the earlier ones are offered (P-2490)', async (t) => apart(async (open) => {
    const say = D.require('ui/i18n').t; const ds = await open('Hus 1'); await idb.setSetting('klimat:epd', { 'm:gips': epd('EPD-G', 5) }); await idb.setSetting('klimat:resurser', { 'm:gips': '2' }); await idb.setSetting('klimat:databas', database());
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const at = (sel) => /** @type {any} */ (root.querySelector(sel));
    const wait = async (fn, what) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera');
      const first = await wait(() => at('[data-climate-earlier]'), 'the earlier values over the sums too'); t.ok(first.textContent.includes('EPD-G') && first.textContent.includes('Gipsskiva brand, prov'), first.textContent);
      const view = await wait(() => at('[data-climate-view]'), 'the view'); view.value = 'materials'; view.dispatchEvent(new Event('change', { bubbles: true }));
      const card = await wait(() => at('[data-climate-result="materials"]') && at('[data-climate-earlier]'), 'the earlier values'); t.ok(card.textContent.includes('EPD-G') && !/climate\./.test(card.textContent), card.textContent); t.equal(at('[data-climate-from]').getAttribute('data-climate-from'), 'db', 'only the proposal counts yet'); t.equal(at('[data-climate-material="m:gips"]').value, '1', 'the proposal, not the earlier choice');
      const button = at('[data-climate-earlier-adopt]'); (button.querySelector('button') || button).click();
      const from = await wait(() => at('[data-climate-from="person"]'), 'where the value comes from'); t.equal(from.textContent, say('climate.from', { list: say('climate.from.person', { name: 'EPD-G' }) })); t.ok(!at('[data-climate-earlier]'), 'offered once'); t.equal(at('[data-climate-material="m:gips"]').value, '2', 'the earlier choice taken over');
    } finally { root.remove(); }
    // With the climate database and several sources, each with its elements.
    const row = (id, more) => Object.assign({ id, key: 'm:gips', gwp: { a1a3: 1 } }, more); const list = D.require('ui/analysis/climate-sources').of([row(1, {}), row(2, {}), row(3, { specific: {}, epd: { from: 'model', number: 'EPD-M' } }), row(4, { gwp: null }), row(5, { specific: {}, epd: { from: 'person', file: true, number: 'EPD-F' } })], '');
    t.deepEqual(list.map((x) => [x.kind, x.n]), [['db', 2], ['model', 1], ['none', 1], ['file', 1]]);
  }), 90000);
})();
