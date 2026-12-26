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
    // A drawing in a map's coordinates, thousands of kilometres from its origin, is still in the picture when it is turned (G697).
    const far = u.normalize({ dataset: 'x', kind: 'dxf', storey: 'Plan 1', units: 'm', origin: [-674000, -6580000] }); const src = { kind: 'dxf', bounds: [674000, 6580000, 674020, 6580010] };
    const turned = Object.assign({}, far, { rotation: 20, origin: u.originTurned(far, src, 20) }); assert.ok(nearPt(u.transformOf(turned).to([674010, 6580005]), [10, 5], 1e-3), JSON.stringify(turned));
    return 'ok';
  });

  test('underlays: an empty storey is fitted to the drawings laid under it, until someone moves it or something is drawn (J78)', async (assert) => {
    await bearbeta();
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const inside = (view, points) => points.every((q) => { const p = view.pixelOf(q); return p[0] >= 0 && p[0] <= 600 && p[1] >= 0 && p[1] <= 400; });
    const view = await D.require('viz/ol-storey').create(el, Object.assign({}, STOREY, { axes: [] }));
    try {
      view.setDrawing('a', { lines: [[[100, 200], [130, 280]]] }); assert.ok(inside(view, [[100, 200], [130, 280]]), 'the first drawing');
      view.setDrawing('b', { lines: [[[300, 200], [300, 210]]] }); assert.ok(inside(view, [[100, 200], [130, 280], [300, 210]]), 'both');
      view.setDrawing('c', { lines: [[[9000, 0], [9001, 0]]], visible: false }); view.fit(undefined, true);
      assert.ok(inside(view, [[100, 200], [300, 210]]) && !inside(view, [[9000, 0]]), 'Visa allt takes those that show');
    } finally { view.destroy(); el.remove(); }
    const drawn = await D.require('viz/ol-storey').create(document.body.appendChild(el), STOREY);
    try { const at = String(drawn.pixelOf([0, 0])); drawn.setDrawing('a', { lines: [[[100, 200], [130, 280]]] }); assert.equal(String(drawn.pixelOf([0, 0])), at, 'a storey with walls keeps its view'); } finally { drawn.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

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
      // Turned by its field it stays where it is, about its own middle and not its origin (G697).
      if (!line.querySelector('[data-plan-underlay-field="rotation"]')) line.querySelector('[data-plan-underlay-place]').querySelector('button').click();
      const turnTo = async (deg, want) => { const f = /** @type {any} */ (await waitFor(() => line.querySelector('[data-plan-underlay-field="rotation"]'), 5000, 'Vridning')); f.value = String(deg); f.dispatchEvent(new Event('change'));
        await waitFor(() => { const x = view.drawingsShown()[0].extent; return nearPt(x, want, 1e-3) && nearPt(x.slice(2), want.slice(2), 1e-3); }, 5000, 'turned to ' + deg + ': ' + JSON.stringify(item)); };
      await turnTo(0, [-3, 4, 7, 10]); await turnTo(90, [-1, 2, 5, 12]); assert.ok(nearPt(item.origin, [5, 2], 1e-3), JSON.stringify(item));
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

  test('underlays: a page lies in the scale it says as soon as it is laid, and another page in its own, but a scale a person gave stays (P-2975)', async (assert) => {
    await bearbeta(); const u = D.require('data/underlays'); const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Skalhus'); created.push(holder.id);
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf({ orientation: 'landscape', format: 'a3' }); ['SKALA 1:50 (A3)', 'SKALA 1:200 (A3)', 'PLAN 3'].forEach((x, i) => { if (i) doc.addPage(); doc.text(x, 20, 20); });
    const docs = await importer.runFiles([new File([doc.output('arraybuffer')], 'skalor.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Skalor'); created.push(docs.id);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el); const view = await D.require('viz/ol-storey').create(el, STOREY); const line = document.createElement('div'); document.body.appendChild(line);
    try {
      const all = await datasets.list(); const ctl = D.require('ui/bearbeta/plan-underlays').create(fakeCtx, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all }); await ctl.ready;
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      const page = await ctl.add({ id: docs.id, kind: 'pdf' }); const wide = () => { const c = view.drawingsShown()[0].corners; return Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]); };
      assert.equal(page.scale, 50); assert.ok(near(wide(), 21, 0.05), 'an A3 at 1:50 is 21 m wide: ' + wide()); const c = view.drawingsShown()[0].corners; assert.ok(nearPt([(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2], view.getCenter(), 0.01), 'in the middle of what shows');
      const field = async (name) => /** @type {any} */ (await waitFor(() => line.querySelector(`[data-plan-underlay-field="${name}"]`), 5000, name)); const type = async (name, v) => { const f = await field(name); f.value = v; f.dispatchEvent(new Event('change')); }; assert.equal((await field('scale')).value, '50');
      await type('page', '2'); await waitFor(() => page.scale === 200, 10000, 'the second page\'s own scale'); await waitFor(() => !ctl.state.loading.size && near(wide(), 84, 0.1), 10000, 'drawn in it');
      await type('page', '3'); await waitFor(() => page.scale === 100, 10000, 'a page that says none at 1:100');
      await type('scale', '75'); await type('page', '1'); await waitFor(() => page.page === 1 && !ctl.state.loading.size, 10000, 'the first page again'); await wait(200); assert.equal(page.scale, 75, 'what a person gave');
      await ctl.flush(); assert.deepEqual((await u.read(holder.id)).map((x) => [x.page, x.scale]), [[1, 75]]); ctl.destroy();
    } finally { view.destroy(); el.remove(); line.remove(); }
    return 'ok';
  }, 60000);

  test('underlays: a room\'s name in the model stands on a ground of its own over a drawing, so that the drawing\'s text does not show through (P-2974)', async (assert) => {
    await bearbeta(); const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el); const ring = [[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]];
    const view = await D.require('viz/ol-storey').create(el, Object.assign({}, STOREY, { outlines: [{ id: 5, type: 'IfcSpace', name: '101', called: 'SOVRUM', rings: [ring] }] }));
    try {
      // The drawing's text as a page of stripes in a colour nothing else has: what of it shows where the name stands is what would make it unreadable.
      const c = document.createElement('canvas'); c.width = 500; c.height = 300; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 500, 300); g.fillStyle = '#f0f'; for (let x = 0; x < 500; x += 4) g.fillRect(x, 0, 2, 300);
      const lie = [[0, 0], [10, 0], [10, 6], [0, 6]]; const drawn = async () => { view.map.renderSync(); await wait(250); view.map.renderSync(); };
      /** The share of the pixels in a box round the room's middle that have the stripes' colour, and the text's extent there. */
      const share = (w, h) => {
        const at = view.map.getPixelFromCoordinate([5, 3]); let n = 0; let all = 0;
        for (const own of /** @type {HTMLCanvasElement[]} */ (Array.from(el.querySelectorAll('canvas')))) { const r = own.width / own.clientWidth || 1; if (!own.width) continue; const d = /** @type {any} */ (own.getContext('2d')).getImageData(Math.round((at[0] - w / 2) * r), Math.round((at[1] - h / 2) * r), Math.round(w * r), Math.round(h * r)).data; all = Math.max(all, d.length / 4); for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 190 && d[i + 2] > 200 && d[i + 3] > 200) n++; }
        return n / all;
      };
      view.setDrawing('page', { image: c, corners: lie, opacity: 1, visible: true }); await drawn();
      assert.ok(share(300, 200) > 0.2, 'the page shows round the name: ' + share(300, 200)); assert.ok(share(56, 26) < 0.01, 'and not behind it: ' + share(56, 26));
      view.drawingStyle('page', { visible: false }); await drawn(); assert.equal(share(300, 200), 0, 'the page hidden');
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  test('underlays: a picture lies the right way round on its corners, straight, turned and upside down, and never mirrored (G534)', async (assert) => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, STOREY);
    try {
      // Wider than it is high, with a colour of its own in each quarter: upper left, upper right, lower right, lower left.
      const COLOURS = { ul: [220, 0, 0], ur: [0, 160, 0], lr: [0, 0, 220], ll: [230, 200, 0] };
      const pic = document.createElement('canvas'); pic.width = 200; pic.height = 80; const g = pic.getContext('2d');
      for (const [key, x, y] of /** @type {Array<[string, number, number]>} */ ([['ul', 0, 0], ['ur', 100, 0], ['lr', 100, 40], ['ll', 0, 40]])) { g.fillStyle = `rgb(${COLOURS[key].join(',')})`; g.fillRect(x, y, 100, 40); }
      view.map.getView().setCenter([20, 20]); view.map.getView().setResolution(0.03);
      for (const degrees of [0, 30, 90, 200]) {
        const a = degrees * Math.PI / 180; const at = (x, y) => [20 + x * Math.cos(a) - y * Math.sin(a), 20 + x * Math.sin(a) + y * Math.cos(a)];
        const corners = [at(-4, -1.6), at(4, -1.6), at(4, 1.6), at(-4, 1.6)];
        view.setDrawing('pic', { image: pic, corners }); view.map.renderSync();
        assert.deepEqual(view.drawingsShown().find((d) => d.key === 'pic').corners.map(r3), corners.map(r3), 'the corners in their order');
        const c = view.still(); const ratio = c.width / view.map.getSize()[0]; const ctx = c.getContext('2d');
        for (const [key, x, y] of /** @type {Array<[string, number, number]>} */ ([['ul', -3.4, 1.2], ['ur', 3.4, 1.2], ['lr', 3.4, -1.2], ['ll', -3.4, -1.2]])) {
          const px = view.map.getPixelFromCoordinate(at(x, y)); const got = Array.from(ctx.getImageData(Math.round(px[0] * ratio), Math.round(px[1] * ratio), 1, 1).data).slice(0, 3);
          assert.ok(got.every((v, i) => Math.abs(v - COLOURS[key][i]) < 12), `turned ${degrees}°, the picture's ${key} corner: ${got} for ${COLOURS[key]}`);
        }
      }
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 30000);

  test('underlays: En våning per sida makes the storeys a PDF\'s pages name and lays each page under its own, in one step (P-1834)', async (assert) => {
    await bearbeta(); await D.ensure(['ai']);
    const u = D.require('data/underlays'); const olStorey = D.require('viz/ol-storey');
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Sidhus'); created.push(holder.id);
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf();
    ['PLAN 2', 'PLAN 1', 'PLAN 3', 'FASAD MOT NORR'].forEach((name, i) => { if (i) doc.addPage(); doc.setFontSize(20); doc.text(name, 20, 20); doc.setFontSize(9); doc.text('SKALA 1:' + (i === 2 ? 50 : 100), 20, 40); });
    const docs = await importer.runFiles([new File([doc.output('arraybuffer')], 'planer.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Planer'); created.push(docs.id);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await olStorey.create(el, STOREY); const line = document.createElement('div'); document.body.appendChild(line);
    const steps = []; const toasts = [];
    const host = { storeyList: () => [{ key: 'Plan 1', name: 'Plan 1', building: '', elevation: 0 }], load: async () => {}, add: (list) => { steps.push(...list); return { added: list.length }; } };
    try {
      const all = await datasets.list(); const overlays = D.require('ui/overlays');
      const ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: (x) => toasts.push(x) }, dialog: overlays.dialog } }, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all, parts: host });
      await ctl.ready;
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      const add = /** @type {any} */ (await waitFor(() => line.querySelector('[data-plan-underlays-add]'), 5000, 'Lägg till underlag'));
      const option = add.options.find((x) => x.value.includes('|pages|')); assert.ok(option && option.label.includes('planer.pdf') && option.label.includes('4'), 'offered for a PDF with several pages');
      add.value = option.value; add.dispatchEvent(new Event('change'));
      const dialog = /** @type {any} */ (await waitFor(() => { const x = document.querySelector('[data-page-storeys-row]'); return x && x.closest('dialog'); }, 30000, 'the pages read'));
      const get = (what, page) => /** @type {any} */ (dialog.querySelector(`[data-page-storeys-${what}="${page}"]`));
      assert.deepEqual([1, 2, 3].map((p) => [get('name', p).value, get('on', p).checked]), [['Plan 2', true], ['Plan 1', true], ['Plan 3', true]], 'the pages\' own names'); assert.ok(!get('on', 4).checked && !get('name', 4) && get('other', 4), 'and an elevation left out');
      assert.ok(get('known', 2) && !get('level', 2), 'the storey the model has keeps its level'); assert.deepEqual([get('level', 1).value, get('level', 3).value], ['3', '6']);
      assert.equal(/** @type {any} */ (dialog.querySelector('[data-page-storeys-scale]')).value, '100', 'the scale the pages say');
      const run = () => dialog.querySelector('[data-page-storeys-run] button').click();
      // The elevation is read for its levels first; until then the dialog says so instead.
      await waitFor(() => !dialog.querySelector('[data-page-storeys-levelling]'), 30000, 'the elevation read');
      get('name', 3).value = 'Plan 2'; get('name', 3).dispatchEvent(new Event('change')); run();
      assert.ok(dialog.isConnected && dialog.querySelector('[data-page-storeys-error]').textContent.includes('Plan 2'), 'two pages of one name are not laid');
      get('name', 3).value = 'Vind'; get('name', 3).dispatchEvent(new Event('change')); get('level', 3).value = '5,6'; get('level', 3).dispatchEvent(new Event('change')); run();
      await waitFor(async () => (await u.read(holder.id)).length === 3, 15000, 'the pages laid and kept');
      assert.deepEqual(steps, [{ tool: 'create_storeys_and_grid', args: { storeys: [{ name: 'Plan 2', elevation: 3, description: null, long_name: null }, { name: 'Vind', elevation: 5.6, description: null, long_name: null }], grid: null } }]);
      const kept = await u.read(holder.id);
      assert.deepEqual(kept.map((x) => [x.page, x.storey, x.scale]), [[1, 'Plan 2', 100], [2, 'Plan 1', 100], [3, 'Vind', 50]]); assert.ok(kept.every((x) => nearPt(x.origin, kept[0].origin)), 'corner to corner');
      await waitFor(() => view.drawingsShown().length === 1 && !ctl.state.loading.size, 15000, 'the page of the storey shown drawn');
      await waitFor(() => toasts.length, 3000, 'the toast'); assert.ok(toasts[0].includes('2') && toasts[0].includes('3'), toasts[0]);
      ctl.destroy();
    } finally { for (const x of document.querySelectorAll('dialog [data-page-storeys]')) x.closest('dialog').remove(); view.destroy(); el.remove(); line.remove(); }
    return 'ok';
  }, 120000);

  /** A PDF whose first page is a scan (a picture alone) and whose second is a larger sheet with words. */
  async function scannedPdf() {
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf({ orientation: 'landscape', format: 'a3' });
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1131; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 1600, 1131); g.lineWidth = 3; g.strokeRect(300, 300, 400, 300); g.fillStyle = '#000'; g.font = '24px sans-serif'; g.fillText('PLAN 1', 460, 450);
    doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, 420, 297); doc.addPage('a1', 'landscape'); doc.setFontSize(20); doc.text('PLAN 2', 20, 20); doc.setFontSize(9); doc.text('SKALA 1:50', 20, 40);
    return new File([doc.output('arraybuffer')], 'skannat.pdf', { type: 'application/pdf' });
  }
  test('underlays: En våning per sida reads a scanned page when asked and not before, keeps what the person typed, and lays a larger page middle over middle (P-1844)', async (assert) => {
    await bearbeta(); await D.ensure(['ai']); const u = D.require('data/underlays'); const olStorey = D.require('viz/ol-storey'); const ocr = D.require('engines/ocr');
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Skanhus'); created.push(holder.id);
    const docs = await importer.runFiles([await scannedPdf()], { format: 'documents' }, 'Skannat'); created.push(docs.id);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el); const line = document.createElement('div'); document.body.appendChild(line);
    const view = await olStorey.create(el, STOREY); const reads = []; let blind = true; const host = { storeyList: () => [{ key: 'Plan 1', name: 'Plan 1', building: '', elevation: 0 }], load: async () => {}, add: (list) => ({ added: list.length }) };
    ocr.setEngine(async (_picture, how) => { if (blind) return { text: '', confidence: 0, words: [] }; reads.push([how.words, how.sparse]); const word = (text, x, i) => ({ text, confidence: 90, box: [x, 10, 40, 20], line: i }); return { text: '', confidence: 90, words: [word('PLAN', 10, 1), word('1', 55, 1), word('SKALA', 10, 2), word('1:100', 55, 2)] }; });
    const press = (x) => x.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    try {
      const all = await datasets.list(); const overlays = D.require('ui/overlays');
      const ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} }, dialog: overlays.dialog } }, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all, parts: host }); await ctl.ready;
      const going = ctl.addPages(docs.id, 'skannat.pdf');
      const dialog = /** @type {any} */ (await waitFor(() => { const x = document.querySelector('[data-page-storeys-row]'); return x && x.closest('dialog'); }, 30000, 'the pages'));
      const get = (what, page) => /** @type {any} */ (dialog.querySelector(`[data-page-storeys-${what}="${page}"]`));
      assert.ok(get('unread', 1) && !get('unread', 2), 'the scan has no words'); assert.equal(reads.length, 0, 'nothing is read before it is asked for'); assert.equal(get('name', 2).value, 'Plan 2');
      get('name', 2).value = 'Vind'; get('name', 2).dispatchEvent(new Event('change'));
      const scan = async () => { press(dialog.querySelector('[data-page-storeys-ocr] button')); const start = await waitFor(() => { const x = document.querySelector('[data-ocr-state]'); return x && Array.from(/** @type {any} */ (x.closest('dialog')).querySelectorAll('dm-button')).find((b) => b.label === D.t('ocr.read') || b.textContent.trim() === D.t('ocr.read')); }, 5000, 'the reading\'s own questions'); press(start); };
      // A reading that finds nothing says so, and not that the page has no text (G699).
      await scan(); await waitFor(() => dialog.querySelector('[data-page-storeys-read="1"]'), 30000, 'read without a word'); assert.equal(get('unread', 1).textContent, D.t('pagestoreys.unread.none'));
      blind = false; await scan(); await waitFor(() => dialog.querySelector('[data-page-storeys-read="2"]'), 30000, 'read'); assert.deepEqual(reads, [[true, true]], 'the scanned page alone');
      assert.deepEqual([get('name', 1).value, get('name', 2).value, !!get('unread', 1), !!dialog.querySelector('[data-page-storeys-ocr]')], ['Plan 1', 'Vind', false, false], 'the name read, and the one typed kept');
      const place = dialog.querySelector('[data-page-storeys-place]'); assert.ok(place && place.value === 'middle', 'the pages differ in size');
      press(dialog.querySelector('[data-page-storeys-run] button')); await going;
      const kept = await u.read(holder.id); const sizes = [[1190.55, 841.89], [2383.94, 1683.78]]; const middles = kept.map((x, i) => u.transformOf(x).to([sizes[i][0] / 2, sizes[i][1] / 2]));
      assert.deepEqual(kept.map((x) => [x.page, x.storey, !!x.made]), [[1, 'Plan 1', false], [2, 'Vind', true]]); assert.ok(nearPt(middles[0], middles[1], 0.02), JSON.stringify([kept, middles]));
      ctl.destroy(); return JSON.stringify(kept.map((x) => x.scale));
    } finally { ocr.setEngine(null); for (const x of document.querySelectorAll('dialog[open]')) x.remove(); view.destroy(); el.remove(); line.remove(); }
  }, 120000);

  test('underlays: En våning per sida finds the grid lines two pages share and lays them on each other (P-1887)', async (assert) => {
    await bearbeta(); await D.ensure(['ai']); const u = D.require('data/underlays'); const olStorey = D.require('viz/ol-storey');
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf({ orientation: 'landscape', format: 'a3' });
    // The same grid on both, the second one 35 mm to the right and 20 mm down.
    const draw = (name, dx, dy) => {
      doc.setFontSize(20); doc.text(name, 20, 20); doc.setFontSize(9); doc.text('SKALA 1:100', 20, 30); doc.setLineWidth(0.18);
      for (const [tag, x] of [['A', 80], ['B', 140], ['C', 180]]) { doc.circle(x + dx, 60 + dy, 4); doc.text(tag, x + dx, 60 + dy, { align: 'center', baseline: 'middle' }); doc.line(x + dx, 64 + dy, x + dx, 200 + dy); }
      for (const [tag, y] of [['1', 80], ['2', 150]]) { doc.circle(60 + dx, y + dy, 4); doc.text(tag, 60 + dx, y + dy, { align: 'center', baseline: 'middle' }); doc.line(64 + dx, y + dy, 220 + dx, y + dy); }
    };
    draw('PLAN 1', 0, 0); doc.addPage('a3', 'landscape'); draw('PLAN 2', 35, 20);
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Stomhus'); created.push(holder.id);
    const docs = await importer.runFiles([new File([doc.output('arraybuffer')], 'stom.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Stomplaner'); created.push(docs.id);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el); const line = document.createElement('div'); document.body.appendChild(line);
    const view = await olStorey.create(el, STOREY); const host = { storeyList: () => [{ key: 'Plan 1', name: 'Plan 1', building: '', elevation: 0 }], load: async () => {}, add: (list) => ({ added: list.length }) };
    try {
      const all = await datasets.list(); const line2 = () => D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} }, dialog: D.require('ui/overlays').dialog } }, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all, parts: host }); let ctl = line2(); await ctl.ready;
      const going = ctl.addPages(docs.id, 'stom.pdf');
      const place = /** @type {any} */ (await waitFor(() => { const x = /** @type {any} */ (document.querySelector('[data-page-storeys-place]')); return x && x.value === 'grid' ? x : null; }, 30000, 'the grid lines found'));
      const dialog = place.closest('dialog'); assert.ok(!dialog.querySelector('[data-page-storeys-gridless]') && !dialog.querySelector('[data-page-storeys-searching]'), 'both pages have them');
      // The plan is made anew while the dialog stands open, as when a tablet is turned: the one shown then has the pages.
      ctl.destroy(); ctl = line2(); await ctl.ready; dialog.querySelector('[data-page-storeys-run] button').click(); await going; assert.deepEqual(ctl.state.items.map((x) => x.page), [1, 2], 'in the plan shown now');
      const [one, two] = (await u.read(holder.id)).map((x) => x.origin); assert.ok(nearPt([one[0] - 3.5, one[1] + 2], two, 0.02), JSON.stringify([one, two]));
      ctl.destroy(); return JSON.stringify([one, two]);
    } finally { for (const x of document.querySelectorAll('dialog[open]')) x.remove(); view.destroy(); el.remove(); line.remove(); }
  }, 120000);

  test('underlays: En våning per sida lays a drawn page and a scanned one with words behind it on the model\'s own grid lines (P-1985)', async (assert) => {
    await bearbeta(); await D.ensure(['ai']); const u = D.require('data/underlays'); const olStorey = D.require('viz/ol-storey');
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf({ orientation: 'landscape', format: 'a3' });
    const UP = [['A', 80], ['B', 140], ['C', 180]]; const ACROSS = [['1', 80], ['2', 150]]; const turn = 0.02; const askew = (x, y) => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
    // The scan: 150 dots per inch, a little askew, with the words a reader has put behind the picture.
    const c = document.createElement('canvas'); c.width = 2480; c.height = 1754; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(c.width / 420, c.width / 420); g.rotate(turn); g.lineWidth = 0.35; g.fillStyle = '#000'; g.font = '4px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ring = (tag, x, y, x2, y2) => { g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI); g.stroke(); g.fillText(tag, x, y); g.beginPath(); g.moveTo(x + (x2 > x ? 4 : 0), y + (y2 > y ? 4 : 0)); g.lineTo(x2, y2); g.stroke(); };
    for (const [tag, x] of /** @type {any[]} */ (UP)) ring(tag, x, 60, x, 200); for (const [tag, y] of /** @type {any[]} */ (ACROSS)) ring(tag, 60, y, 220, y);
    for (const d of [2, 4]) g.strokeRect(80 + d, 80 + d, 100 - 2 * d, 70 - 2 * d);
    doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, 420, 297);
    const behind = (text, x, y, size = 11) => { doc.setFontSize(size); const p = askew(x, y); doc.text(text, p[0], p[1], { align: 'center', baseline: 'middle', renderingMode: 'invisible' }); };
    behind('PLAN 1', 300, 40, 20); behind('SKALA 1:100', 300, 60); for (const [tag, x] of /** @type {any[]} */ (UP)) behind(tag, x, 60); for (const [tag, y] of /** @type {any[]} */ (ACROSS)) behind(tag, 60, y);
    doc.addPage('a3', 'landscape'); doc.setFontSize(20); doc.text('PLAN 2', 20, 20); doc.setFontSize(9); doc.text('SKALA 1:100', 20, 30); doc.setLineWidth(0.18);
    const drawn = (tag, x, y, x2, y2) => { doc.circle(x, y, 4); doc.text(tag, x, y, { align: 'center', baseline: 'middle' }); doc.line(x + (x2 > x ? 4 : 0), y + (y2 > y ? 4 : 0), x2, y2); };
    for (const [tag, x] of /** @type {any[]} */ (UP)) drawn(tag, x + 35, 80, x + 35, 220); for (const [tag, y] of /** @type {any[]} */ (ACROSS)) drawn(tag, 95, y + 20, 255, y + 20);
    const holder = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Rutnätshus'); created.push(holder.id);
    const docs = await importer.runFiles([new File([doc.output('arraybuffer')], 'rutnat.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Rutnätsplaner'); created.push(docs.id);
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el); const line = document.createElement('div'); document.body.appendChild(line);
    // The model's grid is a quarter turned: A and 1 cross at (50, 20), and the letters go up along y.
    const spot = (x, y) => [50 - y, 20 + x]; const plan = { frame: { origin: [0, 0, 0], angle: 0 }, grids: [['A', 0], ['B', 6], ['C', 10]].map(([tag, x]) => ({ tag, pts: [spot(x, -9), spot(x, 3)] })).concat([['1', 0], ['2', -7]].map(([tag, y]) => ({ tag, pts: [spot(-3, y), spot(14, y)] }))) };
    const view = await olStorey.create(el, STOREY); const host = { storeyList: () => [{ key: 'Plan 1', name: 'Plan 1', building: '', elevation: 0 }], load: async () => {}, add: (list) => ({ added: list.length }), planOf: () => plan };
    try {
      const all = await datasets.list(); const ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} }, dialog: D.require('ui/overlays').dialog } }, { view, datasetId: holder.id, storey: 'Plan 1', el: line, datasets: () => all, parts: host }); await ctl.ready;
      const going = ctl.addPages(docs.id, 'rutnat.pdf');
      const place = /** @type {any} */ (await waitFor(() => { const x = /** @type {any} */ (document.querySelector('[data-page-storeys-place]')); return x && x.value === 'model' ? x : null; }, 60000, 'the model\'s grid lines met'));
      const dialog = place.closest('dialog'); assert.ok(!dialog.querySelector('[data-page-storeys-gridless]'), 'both pages meet them');
      dialog.querySelector('[data-page-storeys-run] button').click(); await going;
      const kept = await u.read(holder.id); const point = (x, y) => [x * 72 / 25.4, (297 - y) * 72 / 25.4]; const a = askew(80, 80);
      const said = JSON.stringify(kept.map((x) => [x.origin, x.rotation])); assert.ok(nearPt(u.transformOf(kept[1]).to(point(115, 100)), [50, 20], 0.01), said); assert.ok(nearPt(u.transformOf(kept[0]).to(point(a[0], a[1])), [50, 20], 0.05), said);
      assert.ok(Math.abs(kept[1].rotation - 90) < 1e-6 && Math.abs(kept[0].rotation - 90 - turn * 180 / Math.PI) < 0.1, said);
      ctl.destroy(); return said;
    } finally { for (const x of document.querySelectorAll('dialog[open]')) x.remove(); view.destroy(); el.remove(); line.remove(); }
  }, 180000);

  test('underlays: the whole way in the model view: a PDF with a storey per page becomes storeys and underlays, seen on the new storey, gone with Ångra, back with Gör om, and approved into the file (P-1843, P-1844)', async (assert) => {
    const u = D.require('data/underlays'); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const python = new URLSearchParams(location.search).get('python') === '1'; const press = (x) => (x.querySelector('button') || x).click();
    const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf();
    ['PLAN 1', 'PLAN 2', 'PLAN 3', 'PLAN 4'].forEach((name, i) => { if (i) doc.addPage(); doc.setFontSize(20); doc.text(name, 20, 20); doc.setFontSize(9); doc.text('SKALA 1:100', 20, 40); });
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root);
      const docs = await importer.runFiles([new File([doc.output('arraybuffer')], 'planer.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Planer hela vägen'); created.push(docs.id);
      const house = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Hela vägen'); created.push(house.id);
      await waitFor(() => [docs.id, house.id].every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'datasets in the store');
      shell.store.set({ selectedId: house.id }); shell.activate('rita'); await waitFor(() => root.querySelector('[data-model-tools-storey]'), 30000, 'the storey menu');
      const sel = /** @type {any} */ (storeyView(root)); const show = (name) => { sel.value = name; sel.dispatchEvent(new Event('change')); };
      const line = async (name) => { const x = await waitFor(() => { const l = /** @type {any} */ (root.querySelector('[data-model-plan-underlays]')); const c = l && l._dmUnderlays; const map = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return c && map && map._dmStorey && root.querySelector('[data-model-tools-storey]') && c.state && map._dmStorey.map ? { ctl: c, view: map._dmStorey, el: l } : null; }, 30000, 'the plan of ' + name); await x.ctl.ready; return x; };
      show('Plan 1'); const first = await line('Plan 1');
      const lay = async () => {
        const going = (await line('Plan 1')).ctl.addPages(docs.id, 'planer.pdf');
        const dialog = /** @type {any} */ (await waitFor(() => { const x = document.querySelector('[data-page-storeys-row]'); return x && x.closest('dialog'); }, 30000, 'the pages read')); press(dialog.querySelector('[data-page-storeys-run]')); return going;
      };
      assert.ok(first); assert.deepEqual(await lay(), { made: 2, laid: 4 }, 'two storeys the model has not, four pages');
      const pagesOf = async () => (await u.read(house.id)).map((x) => x.page).sort().join();
      const menu = () => /** @type {any} */ (root.querySelector('[data-model-tools-storey]')).items().map((x) => x.id); await waitFor(() => menu().includes('Plan 4'), 10000, 'the new storeys in the menu');
      await wait(600); assert.equal(await pagesOf(), '1,2,3,4'); await waitFor(async () => (await line('Plan 1')).view.drawingsShown().length === 1, 15000, 'the page of the storey shown');
      // The new storey in 2D before any preview, with its page, and the step taken back while it shows (P-1881).
      show('Plan 3'); const made = await waitFor(async () => { const x = await line('Plan 3'); return x.view.name === 'Plan 3' && x.view.drawingsShown().length === 1 && !x.ctl.state.loading.size ? x : null; }, 60000, 'the planned storey in 2D with its page');
      assert.ok(root.querySelector('[data-model-plan-empty]') && made.view.frame.origin[2] > first.view.frame.origin[2], 'empty yet, above the first: ' + JSON.stringify([made.view.frame, first.view.frame]));
      // Ångra on the step, before any approval: the pages under the new storeys go, those under the model's own stay.
      press(await waitFor(() => root.querySelector('[data-model-tools-undo]'), 10000, 'Ångra')); await waitFor(async () => (await pagesOf()) === '1,2', 15000, 'gone with their storeys'); assert.ok(!menu().includes('Plan 4'));
      assert.deepEqual((await u.readAway(house.id)).map((x) => [x.page, x.storey]), [[3, 'Plan 3'], [4, 'Plan 4']], 'kept in the model\'s dataset until their storeys are there again, so also after a reload (P-1883)');
      await waitFor(async () => { const x = await line('Plan 1'); return ['Plan 1', 'Plan 2'].includes(x.view.name); }, 30000, 'a storey of the file in its place');
      // Gör om lays the step again, and the pages come back with it, laid by nobody (P-1882).
      press(await waitFor(() => { const x = root.querySelector('[data-model-tools-redo]'); return x && !x.hasAttribute('disabled') ? x : null; }, 10000, 'Gör om')); await waitFor(async () => (await pagesOf()) === '1,2,3,4', 15000, 'back with their storeys'); assert.ok(menu().includes('Plan 4')); assert.deepEqual(await u.readAway(house.id), [], 'and nothing waits any more');
      show('Plan 1'); await waitFor(async () => (await line('Plan 1')).view.name === 'Plan 1', 30000, 'Plan 1');
      press(await waitFor(() => root.querySelector('[data-model-tools-undo]'), 10000, 'Ångra')); await waitFor(async () => (await pagesOf()) === '1,2', 15000, 'gone once more');
      assert.deepEqual(await lay(), { made: 2, laid: 4 }, 'and laid again');
      if (!python) return 'without Python: not approved';
      await D.require('data/python-bridge').bridge.start();
      const button = (what) => waitFor(() => { const x = root.querySelector(`[data-ai-${what}]`); const b = x && (x.querySelector('button') || x); return x && b && !/** @type {any} */ (x).disabled && !x.hasAttribute('disabled') ? x : null; }, 120000, what);
      press(await button('preview')); press(await button('approve'));
      const file = async () => new TextDecoder().decode((await D.require('data/model').original(house.id)).bytes);
      await waitFor(async () => /IFCBUILDINGSTOREY\([^;]*'Plan 4'/.test(await file()), 120000, 'the storeys in the file'); await wait(2500); assert.equal(await pagesOf(), '1,2,3,4', 'the pages stay when the storeys come into the file');
      show('Plan 3'); await waitFor(async () => { const x = await line('Plan 3'); return x.ctl.state.items.some((i) => i.storey === 'Plan 3') && x.view.drawingsShown().length === 1 && !x.ctl.state.loading.size && /Plan 3|3/.test(root.querySelector('[data-model-tools-storey]').getAttribute('data-model-tools-storey')); }, 60000, 'the page under the new storey in 2D');
      const recipes = D.require('data/recipes'); await recipes.undo(house.id);
      await waitFor(async () => (await pagesOf()) === '1,2', 60000, 'the pages gone with the storeys undone'); await recipes.redo(house.id); await waitFor(async () => (await pagesOf()) === '1,2,3,4', 60000, 'and back');
      return 'approved';
    } finally { for (const x of document.querySelectorAll('dialog[open]')) x.remove(); root.remove(); D.require('viz/model-draw').clearCache(); }
  }, 400000);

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
      shell.activate('rita');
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
      // Hämta en fil: a drawing of the computer's lies under the storey at once, with the model still chosen (P-2914).
      const files = D.require('platform/files'); const pick = files.pick; files.pick = async () => [new File([DXF], 'hämtad.dxf', { type: 'application/octet-stream' })];
      try { root.querySelector('[data-plan-underlays-fetch] button').click(); await waitFor(async () => (await D.require('data/underlays').read(meta.id)).length === 2, 30000, 'the file fetched, laid and kept'); } finally { files.pick = pick; }
      const got = (await datasets.list()).find((d) => d.name === 'hämtad'); assert.ok(got && got.source.beside, 'in the workspace too'); created.push(got.id);
      assert.equal(shell.store.get().selectedId, meta.id, 'the model is still chosen'); await waitFor(() => { const v = root.querySelector('[data-model-plan] .dm-model-plan-map'); return v && v._dmStorey && v._dmStorey.drawingsShown().length === 2; }, 20000, 'both drawn');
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
