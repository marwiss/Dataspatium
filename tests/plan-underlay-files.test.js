// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the underlays under a storey in plan (PLAN 15 f, K5; data/underlays, ui/bearbeta/plan-underlays, viz/ol-storey
 * `setDrawing`): the placement and the two-point calibration, a DXF's units from $INSUNITS (millimetres to metres), its lines in the
 * plan with snapping to their ends, `_meta.underlays` kept quietly and over an undo, a picture's extent and a PDF page's extent at
 * 1:100, and Underlag in Bearbeta's model view calibrated by pointing and typing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
  const nearPt = (p, q, eps = 1e-6) => near(p[0], q[0], eps) && near(p[1], q[1], eps);
  const r3 = (p) => p.map((v) => Math.round(v * 1000) / 1000);
  const bearbeta = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));

  /** A DXF in millimetres ($INSUNITS 4): a line of 10 m along x, one of 6 m up from its end, and a circle of radius 0.5 m. */
  const DXF = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LINE', '8', 'Väggar', '10', '0', '20', '0', '30', '0', '11', '10000', '21', '0', '31', '0',
    '0', 'LINE', '8', 'Väggar', '10', '10000', '20', '0', '30', '0', '11', '10000', '21', '6000', '31', '0',
    '0', 'CIRCLE', '8', 'Pelare', '10', '2000', '20', '3000', '30', '0', '40', '500',
    '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
  /** A DXF without $INSUNITS. */
  const BARE = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '30', '0', '11', '3', '21', '4', '31', '0', '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
  /** A plain storey with one axis from (0, 0) to (4, 0). */
  const STOREY = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, type: 'IfcWall', name: 'A', pts: [[0, 0], [4, 0]] }] };
  const fakeCtx = { ui: { toast: { show: () => {} } } };
  async function png(w, hgt) {
    const c = document.createElement('canvas'); c.width = w; c.height = hgt;
    const g = c.getContext('2d'); g.fillStyle = 'rgb(200, 30, 30)'; g.fillRect(0, 0, w, hgt);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    return new File([blob], 'skiss.png', { type: 'image/png' });
  }
  async function pdfFile(pages) {
    const JsPdf = await D.require('viz/export').ensurePdfLibs();
    const doc = new JsPdf();
    for (let p = 1; p <= pages; p++) { if (p > 1) doc.addPage(); doc.text(`Plan ${p}`, 20, 20); }
    return new File([doc.output('arraybuffer')], 'ritningar.pdf', { type: 'application/pdf' });
  }

  /**
   * The model view's storey in plan, used as the select Vy was: the bar's storey menu chooses the storey and the tab 2D shows it
   * (F586 a); the value '' is the tab 3D. @param {Element} root
   */
  function storeyView(root) {
    let value = '';
    const menu = () => /** @type {any} */ (root.querySelector('[data-model-tools-storey]'));
    return {
      get options() { const m = menu(); return [{ value: '', label: '3D' }].concat(m ? m.items().filter((x) => !x.separator && x.id !== 'new').map((x) => ({ value: x.id, label: x.id })) : []); },
      get value() { return value; },
      set value(v) { value = v; },
      dispatchEvent() {
        if (value) menu().items().find((x) => x.id === value).onSelect();
        root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: value ? 'model:2d' : 'model:3d' } }));
        return true;
      },
    };
  }
  test('underlays: a placement, two points, the units and the form of _meta.underlays', async (assert) => {
    await bearbeta();
    const u = D.require('data/underlays');
    // Millimetres to metres: 2500 mm along x and 1000 mm up is (2.5, 1) m.
    const mm = u.normalize({ dataset: 'x', kind: 'dxf', storey: 'Plan 1', units: 'mm' });
    assert.deepEqual(r3(u.transformOf(mm).to([2500, 1000])), [2.5, 1], 'millimetres become metres');
    assert.deepEqual(r3(u.transformOf(mm).from([2.5, 1])), [2500, 1000], 'and back');
    // Two points: (0, 0) and (10 000, 0) mm put on (5, 2) and (5, 12) m is a quarter turn at full size from (5, 2).
    const got = u.twoPoint([0, 0], [10000, 0], [5, 2], [5, 12], 'mm');
    assert.ok(near(got.scale, 1) && near(got.rotation, 90) && nearPt(got.origin, [5, 2]), JSON.stringify(got));
    const placed = Object.assign({}, mm, got);
    assert.deepEqual(r3(u.transformOf(placed).to([10000, 5000])), [0, 12], 'a point of the drawing where it belongs');
    // A picture at 1:100: a pixel is 1/96 inch on paper, a hundred times that in the plan.
    const pic = u.normalize({ dataset: 'y', kind: 'image', storey: 'Plan 1', scale: 100 });
    assert.equal(pic.units, 'px', 'a picture counts in pixels');
    assert.ok(near(u.transformOf(pic).to([96, 0])[0], 2.54), 'an inch of pixels at 1:100 is 2.54 m');
    assert.equal(u.normalize({ dataset: 'z', kind: 'pdf', page: 0 }).page, 1, 'a PDF page from 1');
    assert.equal(u.normalize({ dataset: 'z', kind: 'pdf' }).units, 'pt', 'a PDF page counts in points');
    assert.equal(u.normalize({ dataset: 'z', kind: 'svg' }), null, 'an unknown kind is refused');
    assert.equal(u.twoPoint([1, 1], [1, 1], [0, 0], [1, 0], 'm'), null, 'two points that are one give no placement');
    assert.deepEqual(u.itemsOf({ form: 'other/1', items: [mm] }), [], 'another form gives nothing');
    assert.deepEqual(u.itemsOf(JSON.stringify({ form: u.FORM, items: [mm, { kind: 'dxf' }] })), [mm], 'the form as text, a broken item left out');
    // The DXF's lines in its own units, with its units from $INSUNITS; none without them.
    const dxf = D.require('data/dxf');
    const lines = await dxf.lines(DXF);
    assert.equal(lines.summary.units, 'mm');
    assert.equal(lines.lines.length, 3, 'two lines and a circle');
    assert.deepEqual(lines.lines[0], [0, 0, 10000, 0]);
    const circle = lines.lines[2];
    assert.ok(nearPt([circle[0], circle[1]], [circle[circle.length - 2], circle[circle.length - 1]]), 'a circle ends where it began');
    assert.equal((await dxf.lines(BARE)).summary.units, '', 'no $INSUNITS, no units');
    return 'ok';
  });

  test('underlays: a DXF placed by two points lands where it belongs, snaps at its ends, and _meta.underlays survives an undo', async (assert) => {
    await bearbeta();
    const u = D.require('data/underlays');
    const olStorey = D.require('viz/ol-storey');
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Underlagshus');
    created.push(holder.id);
    const drawing = await importer.run(new File([DXF], 'underlag.dxf', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Underlagsritning');
    created.push(drawing.id);
    const before = await (await datasets.ensureOpen(holder.id)).engine.export();
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, STOREY);
    const line = document.createElement('div'); document.body.appendChild(line);
    try {
      const all = await datasets.list();
      const ctl = D.require('ui/bearbeta/plan-underlays').create(fakeCtx, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all });
      await ctl.ready;
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      assert.ok(u.candidates(all).some((c) => c.id === drawing.id && c.kind === 'dxf'), 'the DXF is a candidate');
      const item = await ctl.add({ id: drawing.id, kind: 'dxf' });
      assert.equal(item.units, 'mm', 'the units from $INSUNITS');
      assert.equal(view.drawingsShown().length, 1);
      assert.equal(view.drawingsShown()[0].lines, 3, 'its lines in the plan');
      // Kalibrera: the drawing's (0, 0) and (10 000, 0) mm, pointed at near them, go to (5, 2) and (5, 12) m in the storey's plane.
      ctl.calibrate(item);
      const tool = view.tool();
      assert.ok(tool, 'pointing takes the plan\'s clicks');
      const px = (q, dx = 3, dy = -2) => { const p = view.pixelOf(q); return [p[0] + dx, p[1] + dy]; };
      tool.click(...px([0, 0], 4, 3));
      tool.click(...px([10, 0]));
      assert.deepEqual(ctl.state.cal.own.map(r3), [[0, 0], [10000, 0]], 'the drawing\'s points, snapped to its ends');
      ctl.state.cal.model = [[5, 2], [5, 12]];
      assert.ok(ctl.applyCalibration(), 'applied');
      assert.equal(view.tool(), null, 'the clicks go back');
      assert.ok(near(item.rotation, 90) && near(item.scale, 1) && nearPt(item.origin, [5, 2]), JSON.stringify(item));
      await waitFor(() => view.drawingsShown().length === 1 && nearPt(view.drawingsShown()[0].extent, [-1, 2], 1e-6), 5000, 'drawn anew where it belongs');
      const ext = view.drawingsShown()[0].extent;
      assert.deepEqual(r3(ext), [-1, 2, 5, 12], 'from (-1, 2) to (5, 12): ' + JSON.stringify(ext));
      // A point near the far corner of the drawing (10 000, 6000) mm snaps to its end, at (-1, 12).
      const snapped = view.snapNear(view.toWorld([-0.97, 11.96]), 0.25, null);
      assert.equal(snapped && snapped.kind, 'end');
      assert.deepEqual(r3(view.toPlan(snapped.at)), [-1, 12], 'the DXF\'s end in the model');
      // Hidden, it does not snap; at 30 % it shows less.
      const sw = /** @type {any} */ (await waitFor(() => line.querySelector('[data-plan-underlay-visible]'), 5000, 'Visa'));
      sw.checked = false; sw.dispatchEvent(new Event('change'));
      assert.equal(view.drawingsShown()[0].visible, false);
      const gone = view.snapNear(view.toWorld([-0.97, 11.96]), 0.25, null);
      assert.ok(!gone || !nearPt(view.toPlan(gone.at), [-1, 12]), 'a hidden drawing does not snap');
      sw.checked = true; sw.dispatchEvent(new Event('change'));
      const opacity = /** @type {any} */ (line.querySelector('[data-plan-underlay-opacity]'));
      opacity.value = '30'; opacity.dispatchEvent(new Event('input'));
      assert.ok(near(view.drawingsShown()[0].opacity, 0.3), 'the opacity');
      // Kept quietly in the model's _meta: no new updatedAt.
      const was = (await datasets.get(holder.id)).updatedAt;
      await ctl.flush();
      const handle = await datasets.ensureOpen(holder.id);
      const r = await handle.engine.exec("select value from _meta where key = 'underlays'");
      const kept = JSON.parse(r[0].values[0][0]);
      assert.equal(kept.form, 'dataspatium-underlays/1');
      assert.deepEqual(Object.keys(kept.items[0]).sort(), ['dataset', 'kind', 'opacity', 'origin', 'rotation', 'scale', 'storey', 'units', 'visible'], 'the item\'s fields');
      assert.deepEqual([kept.items[0].dataset, kept.items[0].storey, kept.items[0].units, kept.items[0].opacity, kept.items[0].visible], [drawing.id, 'Plan 1', 'mm', 0.3, true]);
      assert.equal((await datasets.get(holder.id)).updatedAt, was, 'no new updatedAt');
      assert.deepEqual(await u.read(holder.id), [u.normalize(item)], 'read back as it was given');
      // An undo of the model (an earlier file) keeps the underlays; a file from elsewhere brings its own (none).
      await datasets.replaceBytes(holder.id, before, { action: 'undo' });
      assert.deepEqual((await u.read(holder.id)).map((x) => x.dataset), [drawing.id], 'kept over an undo');
      const r2 = await (await datasets.ensureOpen(holder.id)).engine.exec("select value from _meta where key = 'underlays'");
      assert.ok(r2[0] && r2[0].values.length, 'and in the file after it');
      await datasets.replaceBytes(holder.id, before, null);
      assert.deepEqual(await u.read(holder.id), [], 'another file brings its own');
      ctl.destroy();
    } finally { view.destroy(); el.remove(); line.remove(); }
    return 'ok';
  }, 60000);

  test('underlays: a picture and a PDF page get their extents at 1:100, are never snapped to, and the page can be chosen', async (assert) => {
    await bearbeta();
    const u = D.require('data/underlays');
    const olStorey = D.require('viz/ol-storey');
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Bildhus');
    created.push(holder.id);
    const pics = await importer.runFiles([await png(192, 96)], { format: 'images' }, 'Skisser');
    created.push(pics.id);
    const docs = await importer.runFiles([await pdfFile(2)], { format: 'documents' }, 'Ritningar');
    created.push(docs.id);
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    const view = await olStorey.create(el, STOREY);
    const line = document.createElement('div'); document.body.appendChild(line);
    try {
      const all = await datasets.list();
      const kinds = u.candidates(all).filter((c) => c.id === pics.id || c.id === docs.id).map((c) => c.kind).sort();
      assert.deepEqual(kinds, ['image', 'pdf'], 'the pictures and the PDF are candidates');
      const ctl = D.require('ui/bearbeta/plan-underlays').create(fakeCtx, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all });
      await ctl.ready;
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      const center = view.getCenter();
      const pic = await ctl.add({ id: pics.id, kind: 'image' });
      assert.deepEqual([pic.units, pic.scale, pic.file], ['px', 100, 'skiss.png']);
      const shown = view.drawingsShown().find((d) => d.key === ctl.keyOf(pic));
      assert.ok(shown && shown.raster && shown.lines === 0, 'a raster');
      const [bl, br, , tl] = shown.corners;
      assert.ok(near(Math.hypot(br[0] - bl[0], br[1] - bl[1]), 192 * 0.0254 / 96 * 100), '192 px at 1:100 is 5.08 m wide');
      assert.ok(near(Math.hypot(tl[0] - bl[0], tl[1] - bl[1]), 2.54), 'and 2.54 m high');
      assert.ok(nearPt([(bl[0] + br[0]) / 2, (bl[1] + tl[1]) / 2], center, 1e-3), 'in the middle of what the plan shows');
      assert.equal(view.snapNear(view.toWorld(bl), 0.25, null), null, 'a raster\'s corner is no line to snap to');
      // A PDF page in points at 1:100: an A4 page (595.28 × 841.89 pt) is 21 m wide; the second page can be chosen.
      const page = await ctl.add({ id: docs.id, kind: 'pdf' });
      assert.deepEqual([page.units, page.page, page.file], ['pt', 1, 'ritningar.pdf']);
      const a4 = view.drawingsShown().find((d) => d.key === ctl.keyOf(page));
      const [pbl, pbr, , ptl] = a4.corners;
      assert.ok(near(Math.hypot(pbr[0] - pbl[0], pbr[1] - pbl[1]), 595.28 * 0.0254 / 72 * 100, 0.01), 'an A4 page at 1:100 is 21 m wide');
      assert.ok(near(Math.hypot(ptl[0] - pbl[0], ptl[1] - pbl[1]), 841.89 * 0.0254 / 72 * 100, 0.01), 'and 29.7 m high');
      // Placering: the page field takes page 2, read anew.
      const entry = await waitFor(() => line.querySelector(`[data-plan-underlay="${ctl.keyOf(page)}"]`), 5000, 'the page\'s entry');
      if (!entry.querySelector('[data-plan-underlay-field="page"]')) entry.querySelector('[data-plan-underlay-place]').querySelector('button').click();
      const field = /** @type {any} */ (await waitFor(() => line.querySelector(`[data-plan-underlay="${ctl.keyOf(page)}"] [data-plan-underlay-field="page"]`), 5000, 'the page field'));
      field.value = '2'; field.dispatchEvent(new Event('change'));
      assert.equal(page.page, 2, 'page 2 chosen');
      await waitFor(() => !ctl.state.loading.size, 10000, 'page 2 drawn');
      assert.ok(!ctl.state.errors.size, 'without errors: ' + JSON.stringify(Array.from(ctl.state.errors.values())));
      await ctl.flush();
      assert.deepEqual((await u.read(holder.id)).map((x) => [x.kind, x.page || null]), [['image', null], ['pdf', 2]], 'both kept');
      // Taken away, it goes from the plan and from the model's _meta.
      const remove = line.querySelector(`[data-plan-underlay="${ctl.keyOf(pic)}"] [data-plan-underlay-remove]`);
      remove.querySelector('button').click();
      assert.equal(view.drawingsShown().length, 1, 'the picture taken away');
      await ctl.flush();
      assert.deepEqual((await u.read(holder.id)).map((x) => x.kind), ['pdf']);
      ctl.destroy();
    } finally { view.destroy(); el.remove(); line.remove(); }
    return 'ok';
  }, 90000);

  test('underlays: Underlag in Bearbeta\'s plan adds a DXF and calibrates it by a click in the model and typed coordinates', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const drawing = await importer.run(new File([DXF], 'planritning.dxf', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Planritning');
      created.push(drawing.id);
      const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Underlagsvyhuset');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === drawing.id), 5000, 'datasets in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root));
      sel.value = 'Plan 1';
      sel.dispatchEvent(new Event('change'));
      const mapEl = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan'));
      const view = await waitFor(() => mapEl._dmStorey, 30000, 'the plan drawn');
      // The plan chosen while the 3D view loads is kept when that is done, and when an underlay is added and kept quietly.
      let redrawn = false;
      view.onDestroy(() => { redrawn = true; });
      const same = (label) => assert.ok(!redrawn && root.querySelector('[data-model-plan] .dm-model-plan-map') === mapEl && mapEl._dmStorey === view, 'the plan kept ' + label);
      await waitFor(() => root.querySelector('.dm-model-host:not(.dm-model-plan) canvas'), 60000, 'the 3D view drawn');
      await wait(500);
      same('when the 3D view is drawn');
      const line = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-plan-underlays]'), 5000, 'the line Underlag'));
      const ctl = await waitFor(() => line._dmUnderlays, 5000, 'its handle');
      await ctl.ready;
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      const add = /** @type {any} */ (await waitFor(() => line.querySelector('[data-plan-underlays-add]'), 5000, 'Lägg till underlag'));
      assert.ok(add.options.some((x) => x.value === drawing.id + '|dxf'), 'the DXF offered');
      add.value = drawing.id + '|dxf';
      add.dispatchEvent(new Event('change'));
      // Read the first time it is used, the DXF's reader may load its module (as other lazy modules, up to 30 s).
      await waitFor(() => view.drawingsShown().length === 1 && !ctl.state.loading.size, 30000, 'the DXF under the storey');
      await waitFor(async () => (await D.require('data/underlays').read(meta.id)).length === 1, 5000, 'the underlay kept after the pause');
      await wait(100);
      same('after the underlay is added and kept');
      const item = ctl.state.items[0];
      assert.deepEqual([item.storey, item.units], ['Plan 1', 'mm']);
      // Kalibrera: two points on the drawing, a wall's corner clicked in the model, and the second point typed in.
      const wall = Array.from(view.drawn()).find((id) => view.outlineOf(id));
      const end = view.outlineOf(wall)[0];
      const entry = line.querySelector(`[data-plan-underlay="${ctl.keyOf(item)}"]`);
      entry.querySelector('[data-plan-underlay-calibrate]').querySelector('button').click();
      const tool = await waitFor(() => view.tool(), 3000, 'pointing');
      const tr = D.require('data/underlays').transformOf(item);
      const off = (q) => { const p = view.pixelOf(q); return [p[0] + 3, p[1] - 2]; };
      tool.click(...off(tr.to([0, 0])));
      tool.click(...off(tr.to([10000, 0])));
      assert.deepEqual(ctl.state.cal.own.map(r3), [[0, 0], [10000, 0]], 'the drawing\'s ends');
      tool.click(...view.pixelOf([end[0] + 0.01, end[1] - 0.01]));
      assert.deepEqual(r3(ctl.state.cal.model[0]), r3(end), 'the wall\'s corner, snapped');
      const typed = (key, v) => { const f = /** @type {any} */ (line.querySelector(`[data-plan-underlay-cal-model="${key}"]`)); f.value = v; f.dispatchEvent(new Event('change')); };
      typed('1:x', String(end[0] + 10).replace('.', ','));
      typed('1:y', String(end[1]).replace('.', ','));
      assert.equal(view.tool(), null, 'the clicks back once all four are given');
      line.querySelector('[data-plan-underlay-cal-apply]').querySelector('button').click();
      assert.ok(near(item.rotation, 0) && near(item.scale, 1) && nearPt(item.origin, end), JSON.stringify(item) + ' ' + JSON.stringify(end));
      await waitFor(() => nearPt(view.drawingsShown()[0].extent, end, 1e-6), 5000, 'the drawing moved');
      await ctl.flush();
      assert.deepEqual((await D.require('data/underlays').read(meta.id)).map((x) => r3(x.origin)), [r3(end)], 'kept with the model');
      same('after the calibration is kept');
      return 'ok';
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);

  test('underlays: cleanup', async () => {
    D.require('data/underlays').forget();
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    return 'ok';
  });
})();
