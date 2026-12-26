// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the marks in 3D where the checks' open findings sit (P-918; viz/finding-marks and ui/bearbeta/finding-marks): marks that would
 * cover each other are one, they follow the filter and the section, an approved finding has none, a changed file has none until it is
 * checked again, and many thousand findings are placed fast enough. Own test house, drawn with WebGL. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { house } = D.require('tests/house-fixture');
  const { t } = D.require('ui/i18n');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 60000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }

  test('finding marks: marks closer than the least distance are one, and thousands are placed without holding the page (P-918)', async (assert) => {
    const marks = await D.ensure(['bearbeta'], () => D.require('viz/finding-marks'));
    const at = (x, y, of) => ({ px: [x, y], of });
    assert.deepEqual(marks.together([at(10, 10, 'a'), at(200, 10, 'b'), at(30, 12, 'c'), at(44, 10, 'd'), at(200, 60, 'e')], 36).map((m) => [m.px, m.of]), [[[10, 10], ['a', 'c', 'd']], [[200, 10], ['b']], [[200, 60], ['e']]], 'the gravest first keeps its place');
    // A stand-in for the view: 10 000 findings over the canvas, at the most marks and quickly.
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px'; document.body.append(host);
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:1200px;height:800px;display:block'; host.append(canvas);
    const list = Array.from({ length: 10000 }, (_x, i) => ({ at: [(i * 37) % 1200, (i * 91) % 800, 0], ids: [i], severity: 'major', name: 'D06' }));
    const view = { renderer: { domElement: canvas }, camera: { matrixWorldInverse: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -5000, 1] } }, meshes: { coordination: null }, visibleIds: () => null, section: () => [], screenOf: (p) => [p[0], p[1]], onView: (fn) => { fn(); return () => {}; } };
    try {
      const layer = marks.create(view, { list: () => list, pick: () => {} });
      const shown = layer.shown(); const took = []; for (let i = 0; i < 5; i++) { const t0 = performance.now(); layer.refresh(); took.push(performance.now() - t0); }
      assert.ok(shown.length > 20 && shown.length <= marks.MOST, String(shown.length)); assert.equal(shown.reduce((n, m) => n + m.n, 0), list.length, 'every finding in one of them');
      const best = Math.min(...took); assert.ok(best < 50, `${best} ms`);
      layer.destroy(); assert.equal(host.querySelector('.dm-finding-marks'), null);
      return `${shown.length} marks, ${took.map((x) => Math.round(x)).join(', ')} ms`;
    } finally { host.remove(); }
  }, 60000);

  test('open in Bearbeta: a sheet over the view is put away for what shows in the view, and stays for what the inspector shows (P-1329)', async (assert) => {
    const openIn = D.require('data/open-in'); const seen = []; let closed = 0; const ctx = { store: { set: (x) => seen.push(x) }, shell: { activate: (m) => { seen.push(m); }, closeSheets: () => { closed++; } } };
    const by = (extra) => { closed = 0; openIn.open(ctx, 'd1', extra); return closed; };
    assert.deepEqual([by(undefined), by({ openModelFindings: { datasetId: 'd1' } }), by({ openElement: { datasetId: 'd1' } }), by({ openModelAi: { datasetId: 'd1' } }), by({ openModelGeoref: { datasetId: 'd1' } })], [1, 1, 1, 0, 0]);
    assert.deepEqual(seen.slice(0, 2), [{ selectedId: 'd1' }, 'bearbeta']);
    openIn.open({ store: ctx.store, shell: { activate: () => {} } }, 'd1'); // a page without sheets
    return 'ok';
  });

  test('finding marks: the open findings of a house in 3D, with the filter, the section, an approval and another file (P-918)', async (assert) => {
    const panels = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/finding-marks')); const defects = D.require('analysis/defects'); const approvals = D.require('data/approvals');
    const made = house({ rail: false }); const ds = await D.require('io/import').run(new File([made.text], 'marken.ifc'), { format: 'model' }, null, 'Märken'); created.push(ds.id);
    const host = document.createElement('div'); host.className = 'dm-model-host'; host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px;z-index:9000'; const side = document.createElement('div'); document.body.append(host, side);
    let hd = /** @type {any} */ (null); let panel = /** @type {any} */ (null); const marked = []; const told = [];
    try {
      hd = await D.require('viz/model-draw').render(host, { datasetId: ds.id }, { navigation: true, label: 'test' });
      panel = panels.create({ store: { set: (x) => told.push(x) }, shell: { activate: (m) => told.push(m) } }, ds, { log: () => {}, mark: (ids) => marked.push(ids) }); side.append(panel.el);
      panel.attach(hd);
      await waitFor(() => panel.state.result && !panel.state.busy, 120000, 'the checks');
      const r = panel.state.result; const places = panel.state.places;
      assert.equal(places.list.length + places.without >= r.defects.reduce((n, d) => n + d.open.length, 0), true);
      const floor = places.list.find((x) => x.name.endsWith('(D06)') && x.ids[0] === made.ids['Bjalklag 2']);
      assert.ok(floor && Math.abs(floor.at[0] - 4) < 0.01 && Math.abs(floor.at[1] - 3.6) < 0.01 && Math.abs(floor.at[2] - 2.9) < 0.01, JSON.stringify(floor));
      const sum = () => panel.shown().reduce((n, m) => n + m.n, 0);
      hd.redraw(); assert.equal(sum(), places.list.length, 'each finding in a mark');
      const mark = /** @type {any} */ (host.querySelector('.dm-finding-mark:not([hidden])'));
      assert.ok(mark && mark.getAttribute('aria-label') && mark.getAttribute('aria-label') === mark.getAttribute('data-tip') && !/findingmarks\./.test(mark.getAttribute('aria-label')), mark && mark.outerHTML);
      mark.click();
      assert.ok(marked.length === 1 && side.querySelector('[data-finding-chosen]') && side.textContent.includes(panel.state.chosen[0].name), 'the panel says what the mark is of');
      hd.setVisible([made.ids['Bjalklag 2']]); hd.redraw();
      assert.equal(sum(), places.list.filter((x) => !x.ids.length || x.ids.includes(made.ids['Bjalklag 2'])).length, 'only of what is shown');
      hd.setVisible(null); hd.setSection([{ location: [0, 0, 1.5], direction: [0, 0, 1] }]); hd.redraw();
      assert.equal(sum(), places.list.filter((x) => x.at[2] <= 1.501).length, 'none in the part cut away');
      hd.setSection([]); hd.redraw();
      // Approved in Brister: its mark is gone, without the checks being made again.
      const d06 = r.defects.find((d) => d.key === 'design/D06'); const own = d06.open.find((f) => f.id === made.ids['Bjalklag 2']);
      await approvals.approve(ds.id, [own], true, { who: 'Provaren', why: 'Tillfälligt' });
      const before = panel.state.result; await panel.load(false);
      assert.ok(panel.state.result !== before && panel.state.result.all === before.all && panel.state.places.list.length === places.list.length - 1 && !panel.state.changed, 'the approved one has no mark');
      hd.redraw(); assert.equal(sum(), places.list.length - 1);
      // A preview has none, and says so.
      panel.attach(null); assert.equal(host.querySelector('.dm-finding-marks'), null); await waitFor(() => side.textContent.includes(t('findingmarks.preview')), 5000, 'the words');
      // Another file of the model: no marks before it is checked again.
      await datasets.ensureOpen(ds.id); const e = (await datasets.ensureOpen(ds.id)).engine;
      await e.run("update _files set bytes = ?, size = ? where kind = 'original'", [new TextEncoder().encode(house({ rail: false, name: 'annat namn.ifc' }).text), 1]);
      panel.attach(hd); await waitFor(() => panel.state.changed, 5000, 'changed'); assert.ok(side.querySelector('[data-finding-stale]') && !panel.shown().length && await defects.latest(ds.id) === null);
      const open = /** @type {any} */ (side.querySelector('[data-finding-open]')); (open.querySelector('button') || open).click(); assert.deepEqual([told[0].openModelDefects, told[1]], [{ datasetId: ds.id }, 'kontrollera']);
      return `${places.list.length} with a place, ${places.without} without`;
    } finally { if (panel) panel.destroy(); if (hd) hd.destroy(); host.remove(); side.remove(); }
  }, 240000);

  test('finding marks: a severity left out, a clash with both its elements, IDS and a linked model in its place (P-942)', async (assert) => {
    const panels = await D.ensure(['bearbeta', 'kontrollera'], () => D.require('ui/bearbeta/finding-marks')); const fed = D.require('data/federation');
    // By hand: a linked file a quarter turn about and 100 m east, 50 m north, 3 m up.
    const matrix = fed.mapMatrix({ eastings: 1000, northings: 2000, height: 10 }, { eastings: 1100, northings: 2050, height: 13, rotation: 90 });
    const clash = { a: {}, b: {} }; const sides = new Map([[clash, { ids: [7, fed.idOf(1, 8)], severity: 'critical' }]]);
    const f = (o) => Object.assign({ ids: [], guid: '', typ: '', namn: '', detail: '', n: 1 }, o);
    const gathered = { defects: [{ source: 'clash', code: '', title: 'Krockar', severity: 'major', open: [f({ point: [1, 2, 3], clash })] }, { source: 'ids', code: 'S', title: 'IDS: S', severity: 'major', open: [f({ guid: 'g' }), f({ guid: 'gone' })] },
      { source: 'design', code: 'D06', title: 'x', severity: 'minor', open: [f({ ids: [5], box: [0, 0, 0, 2, 4, 6] })] }] };
    const own = panels.placed(gathered, (ids) => (ids[0] === 9 ? { min: [0, 0, 0], max: [2, 2, 2] } : null), new Map([['g', 9]]), { slot: 0, matrix: null, name: '', sides });
    assert.deepEqual(own.list.map((x) => [x.at, x.ids, x.severity]), [[[1, 2, 3], [7, fed.idOf(1, 8)], 'critical'], [[1, 1, 1], [9], 'major'], [[1, 2, 3], [5], 'minor']]); assert.equal(own.without, 1);
    const theirs = panels.placed(gathered, () => null, new Map(), { slot: 1, matrix, name: 'Länken' }).list;
    assert.deepEqual(theirs.map((x) => x.at.map((v) => Math.round(v * 1e6) / 1e6)), [[98, 51, 6], [98, 51, 6]], 'turned and moved'); assert.deepEqual(theirs[1].ids, [fed.idOf(1, 5)]); assert.ok(theirs[1].line.endsWith('Länken'));

    // In a view: the house with a second one linked, origin to origin, and what the clash check and IDS kept.
    const validation = D.require('data/ifc-validation'); const importer = D.require('io/import'); const links = D.require('data/model-links');
    const made = house({ rail: false }); const ds = await importer.run(new File([made.text], 'vard.ifc'), { format: 'model' }, null, 'Värden'); created.push(ds.id);
    const other = await importer.run(new File([house({ rail: false, name: 'lank.ifc' }).text], 'lank.ifc'), { format: 'model' }, null, 'Länken'); created.push(other.id);
    await links.write(ds.id, [other.id]);
    const engine = (await datasets.ensureOpen(ds.id)).engine; const row = async (id) => { const r = (await engine.exec('select guid, typ from data where id = ?', [id]))[0].values[0]; return { guid: String(r[0]), typ: String(r[1]) }; };
    const slab = made.ids['Bjalklag 2']; const it = await row(slab);
    const clashing = D.require('analysis/clash'); const keys = await clashing.fileKeys([{ id: ds.id, name: 'Värden', slot: 0 }, { id: other.id, name: 'Länken', slot: 1 }]);
    const part = (id) => ({ id: 1, guid: it.guid, typ: it.typ, namn: 'Bjälklag', file: keys.get(id), datasetId: id });
    const hit = { kind: 'intersection', depth: 0.2, distance: null, point: [2, 2, 2.9], extent: 1, a: part(ds.id), b: part(other.id) };
    // A shallow clash with a roof that was hit in a rafter, as the list has it: the structure is in it, so it is major.
    const roofed = { kind: 'intersection', depth: 0.01, distance: null, point: [3, 3, 5.5], extent: 1, a: Object.assign(part(ds.id), { typ: 'IfcRoof', hitParts: [{ guid: 'x', typ: 'IfcMember', namn: 'Sparre' }] }), b: Object.assign(part(ds.id), { typ: 'IfcDuctSegment', guid: 'g', namn: 'Kanal' }) };
    await D.require('data/clash-store').replace(ds.id, 'prov', () => ({ run: { pairs: [], clashes: new Map([[clashing.keyOf(hit), hit], [clashing.keyOf(roofed), roofed]]) }, answer: null })); await validation.record(ds.id, 'clash', { count: 2 });
    await validation.record(ds.id, 'ids', { failures: [{ spec: 'Krav', req: 'Märke', why: 'saknas', guid: it.guid }] });
    const host = document.createElement('div'); host.className = 'dm-model-host'; host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px;z-index:9000'; const side = document.createElement('div'); document.body.append(host, side);
    let hd = /** @type {any} */ (null); let panel = /** @type {any} */ (null);
    try {
      hd = await D.require('viz/model-draw').render(host, { datasetId: ds.id }, { navigation: true, label: 'test' });
      panel = panels.create({ store: { set: () => {} }, shell: { activate: () => {} } }, ds, { log: () => {}, mark: () => {}, files: () => [{ slot: 1, id: other.id, name: 'Länken', matrix: null }] }); side.append(panel.el);
      panel.attach(hd); await waitFor(() => panel.state.result && !panel.state.busy, 120000, 'the checks');
      const ids = panel.state.places.list.find((x) => x.name.includes('Krav')); assert.ok(ids && ids.ids[0] === slab && ids.line.includes('Märke'), 'IDS has a mark on its element: ' + JSON.stringify(ids));
      const met = panel.state.places.list.find((x) => x.at.join() === '2,2,2.9'); assert.deepEqual(met && [met.severity, met.ids], ['critical', [slab, fed.idOf(1, slab)]], 'the clash marks both its elements, by their GlobalIds');
      const roof = panel.state.places.list.find((x) => x.at.join() === '3,3,5.5'); assert.equal(roof && roof.severity, 'major', 'by the parts that were hit');
      const count = panel.state.places.list.length; const sum = () => { hd.redraw(); return panel.shown().reduce((n, m) => n + m.n, 0); };
      const chips = Array.from(side.querySelectorAll('[data-finding-severity]')); assert.ok(chips.length > 1, String(chips.length)); const chip = /** @type {any} */ (chips[chips.length - 1]); const which = chip.getAttribute('data-finding-severity');
      const all = sum(); chip.click(); assert.equal(sum(), all - panel.state.places.list.filter((x) => x.severity === which).length, 'without the least grave');
      const now = /** @type {any} */ (side.querySelector(`[data-finding-severity="${which}"]`)); assert.equal(now.getAttribute('aria-pressed'), 'false'); now.click(); assert.equal(sum(), all);
      // What is left out is so the next time too, and no more than the severities there are (P-1214).
      const idb = D.require('platform/storage/idb'); const setting = 'finding-marks.off';
      /** @type {any} */ (side.querySelector(`[data-finding-severity="${which}"]`)).click(); await waitFor(async () => (await idb.getSetting(setting, [])).includes(which), 5000, 'kept');
      await idb.setSetting(setting, [which, 'no-such']); await panels.restore(true); assert.equal(sum(), all - panel.state.places.list.filter((x) => x.severity === which).length, 'read again');
      await idb.deleteSetting(setting); await panels.restore(true); assert.equal(sum(), all);
      const sw = /** @type {any} */ (side.querySelector('[data-finding-linked]')); sw.checked = true; sw.dispatchEvent(new Event('change'));
      await waitFor(() => !panel.state.busy && panel.state.of.has(other.id), 120000, 'the linked model checked');
      const linked = panel.state.places.list.filter((x) => x.line.endsWith('Länken')); assert.ok(linked.length && linked.every((x) => x.ids.every(fed.isLinked)) && panel.state.places.list.length === count + linked.length, `${linked.length} of the linked model`);
      const off = /** @type {any} */ (side.querySelector('[data-finding-linked]')); off.checked = false; off.dispatchEvent(new Event('change')); await waitFor(() => panel.state.places.list.length === count, 5000, 'without them');
      return `${count} and ${linked.length}`;
    } finally { if (panel) panel.destroy(); if (hd) hd.destroy(); host.remove(); side.remove(); }
  }, 300000);

  test('finding marks: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();
