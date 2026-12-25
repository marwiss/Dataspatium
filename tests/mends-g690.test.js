// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the mends of the walk's findings G690–G696 (P-2192): a survey in metres of its own is no latitude and longitude, a PDF's time is
 * shown in the reader's own, a terrain's scale says that it is cut, a spike is pointed out in the view, the first building has a name in
 * the person's language, and the building's logbook is made through the real dialogs without an error that nobody handles.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const press = (el) => { (el.querySelector('button') || el).click(); };

  test('mends G696: a survey with local coordinates is no latitude and longitude, and degrees still are', async (assert) => {
    const sense = D.require('io/file-sense'); const importer = D.require('io/import');
    const state = async (text) => { const p = await importer.preview(new File([text], 'inmatning.csv', { type: 'text/csv' })); const c = sense.coordinates(p); return [c ? c.state : null, sense.questions(p).map((q) => q.id).join()]; };
    assert.deepEqual(await state('x,y,z\n0,0,10.2\n50,100,10.4\n80,95,11\n'), [null, ''], 'y up to 100 is no swapped latitude');
    assert.deepEqual(await state('punkt;x;y\n1;0;0\n2;60;120\n'), [null, ''], 'nor without a height');
    assert.deepEqual(await state('east,north,height\n0,0,10.2\n50,100,10.4\n'), [null, ''], 'nor by other names beside a height');
    assert.equal((await state('lon,lat,altitude\n20.26,63.83,12\n22.15,65.58,3\n'))[0], 'degrees', 'a position with its height is one');
    assert.deepEqual(await state('longitude,latitude,z\n59.3,150.1,1\n60.1,151.2,2\n'), ['swapped', 'swap'], 'named so, a latitude of 150 is still asked about');
    assert.equal((await state('x,y,z\n674000,6580000,12\n674100,6580100,13\n'))[0], 'projected', 'SWEREF 99 with heights');
    return 'ok';
  });

  test('mends G695: a PDF\'s time with a zone is a moment, and one without stands as it is', async (assert) => {
    const pdf = D.require('engines/pdf');
    assert.deepEqual(['D:20261224130405Z', "D:20261224130405+01'00'", 'D:20261224130405-0530', "D:202612241304Z00'00'", 'D:20261224130405', 'D:20261224', 'i går', null].map((x) => pdf.pdfDate(x)),
      ['2026-12-24T13:04:05.000Z', '2026-12-24T12:04:05.000Z', '2026-12-24T18:34:05.000Z', '2026-12-24T13:04:00.000Z', '2026-12-24 13:04:05', '2026-12-24', 'i går', null]);
    return 'ok';
  });

  test('mends G692: the first storey of a model without a building goes into one named in the person\'s language', async (assert) => {
    const tools = await D.ensure(['bearbeta', 'ai', 'draw'], () => D.require('ui/bearbeta/model-tools')); const ops = /** @type {any[]} */ ([]); let bare = true;
    const view = { picked: [], select() {}, setSketch() {}, setTool() {}, rayIfc: () => null, pickAt: () => null, cornerNear: () => null };
    const bar = tools.create({ handle: () => view, storeys: () => tools.withPlanned([], ops), buildings: () => (bare ? [] : ['Hus A']), unbuilt: () => bare, ops: () => ops,
      add: (tool, args) => { const op = Object.assign({ tool }, args, tool === 'create_building' ? { ref: 'n' + (ops.length + 1) } : {}); ops.push(op); return { ref: op.ref || null }; } });
    document.body.append(bar.el); const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const storey = (name) => { q('[data-model-tools-storey]').items().find((x) => x.id === 'new').onSelect(); const el = q('[data-model-tools-storey-name]'); el.value = name; el.dispatchEvent(new Event('change', { bubbles: true })); press(q('[data-model-tools-storey-add]')); };
    try {
      storey('Plan 1');
      assert.deepEqual(ops.map((op) => [op.tool, op.name || op.storeys[0].name, op.building || null]), [['create_building', t('newmodel.building'), null], ['create_storeys_and_grid', 'Plan 1', 'n1']]);
      storey('Plan 2'); assert.deepEqual(ops.slice(2).map((op) => op.tool), ['create_storeys_and_grid'], 'one building only');
      bare = false; ops.length = 0; storey('Plan 3'); assert.deepEqual(ops.map((op) => [op.tool, op.building || null]), [['create_storeys_and_grid', null]], 'a model with a building is as before');
      return 'ok';
    } finally { bar.destroy(); bar.el.remove(); }
  }, 60000);

  /** A terrain of 12 × 12 squares of 10 m with a spike of 25 m in it, away from the middle. */
  function spiked() {
    const n = 12; const step = 10; const pts = []; const tri = []; const G = (k) => '0xScRe4drECQ4DMSqUk' + String(k).padStart(3, '0'); const real = (v) => (Number.isInteger(v) ? v + '.' : String(v));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push([i * step, j * step, i === 9 && j === 3 ? 36 : 10 + i * 0.1]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i + 1; tri.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
    const list = (rows, each) => '(' + rows.map((r) => '(' + r.map(each).join(',') + ')').join(',') + ')';
    return new File([['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('mark.ifc','2026-01-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;',
      `#1=IFCPROJECT('${G(1)}',$,'Mark',$,$,$,$,(#5),#3);`, '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', '#4=IFCCARTESIANPOINT((0.,0.,0.));', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", '#6=IFCAXIS2PLACEMENT3D(#4,$,$);', '#8=IFCLOCALPLACEMENT($,#6);',
      `#9=IFCSITE('${G(9)}',$,'Tomt',$,$,#8,$,$,.ELEMENT.,$,$,$,$,$);`, `#10=IFCRELAGGREGATES('${G(10)}',$,$,$,#1,(#9));`,
      `#20=IFCGEOGRAPHICELEMENT('${G(20)}',$,'Mark',$,$,#8,#21,$,.TERRAIN.);`, '#21=IFCPRODUCTDEFINITIONSHAPE($,$,(#22));', "#22=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#23));", `#23=IFCTRIANGULATEDIRREGULARNETWORK(#24,$,.F.,${list(tri, String)},$,(${tri.map(() => 0).join(',')}));`, `#24=IFCCARTESIANPOINTLIST3D(${list(pts, real)},$);`,
      `#99=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(99)}',$,$,$,(#20),#9);`, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n')], 'spik.ifc');
  }

  test('mends G690, G691: a spike is pointed out in the view with the camera at it, and the height\'s scale says that the ground goes higher', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const made = [];
    try {
      const ds = await D.require('io/import').run(spiked(), { format: 'model' }, null, 'Spikmark'); made.push(ds.id);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'terrain'); press(card.querySelector('[data-terrain-run]'));
      press(await waitFor(() => card.querySelector('[data-terrain-mark="T01"]'), 30000, 'the spike'));
      const layer = await waitFor(() => { const x = root.querySelector('[data-finding-marks]'); return x && x.getAttribute('data-finding-marks') === '1' && x; }, 60000, 'the mark'); await wait(500);
      const mark = /** @type {any} */ (layer.querySelector('.dm-finding-mark:not([hidden])')); const m = mark.getBoundingClientRect(); const c = /** @type {any} */ (root.querySelector('.dm-model-canvas')).getBoundingClientRect();
      const off = [(m.left + m.width / 2 - c.left) / c.width, (m.top + m.height / 2 - c.top) / c.height]; assert.ok(off.every((v) => Math.abs(v - 0.5) < 0.2), 'the camera is at the spike: ' + off.join(' '));
      assert.ok(mark.getAttribute('aria-label').includes('T01') && mark.getAttribute('aria-label').includes('90'), mark.getAttribute('aria-label'));
      mark.click(); await waitFor(() => !root.querySelector('[data-finding-marks]'), 3000, 'the last mark pressed takes them away');
      // The colours of the same ground: 98 of 100 corners lie between 10 and 11.2 m.
      shell.activate('rita'); const sel = await waitFor(() => /** @type {any} */ (root.querySelector('.dm-right [data-terrain-color-way]')), 60000, 'the colours'); await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      assert.ok(!root.querySelector('[data-finding-marks]'), 'and they do not come back');
      sel.value = 'height'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      const legend = await waitFor(() => root.querySelector('.dm-right [data-terrain-color-legend="height"]'), 15000, 'the legend');
      assert.ok(String(legend.textContent).includes(t('terraincolor.higher', { v: '' }).trim()) && !String(legend.textContent).includes(t('terraincolor.lower', { v: '' }).trim()), String(legend.textContent));
      return String(legend.textContent);
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('mends G694: the building\'s logbook is made through the real dialogs, and no promise is left without a hand', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const made = [];
    const files = D.require('platform/files'); const download = files.download; const saved = /** @type {string[]} */ ([]); const lost = /** @type {string[]} */ ([]);
    const onLost = (/** @type {PromiseRejectionEvent} */ ev) => { const r = ev.reason; lost.push(`${Object.prototype.toString.call(r)} ${(r && r.constructor && r.constructor.name) || ''} ${String((r && (r.stack || r.message)) || r)}`); };
    window.addEventListener('unhandledrejection', onLost);
    try {
      files.download = (_blob, name) => { saved.push(name); };
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/logbook').ifcText()], 'kvarnen.ifc'), { format: 'model' }, null, 'Kvarnen A-modell'); made.push(ds.id);
      const plan = D.require('data/control-plan'); const point = await plan.add(ds.id, { title: 'Tätskikt i badrum', requirement: 'Obrutet vid golvbrunn', who: 'Kontrollansvarig' }); await plan.addVerification(ds.id, typeof point === 'string' ? point : point.guid, { result: 'pass', who: 'Kontrollansvarig', date: '2026-12-20' });
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id }); shell.activate('dela'); press(await waitFor(() => root.querySelector('[data-logbook-open]'), 30000, 'Byggnadens loggbok'));
      const q = (sel) => document.querySelector('dialog[open] ' + sel); await waitFor(() => q('[data-logbook-missing]'), 60000, 'what is missing');
      for (let i = 0; i < 6 && !q('[data-logbook-made]'); i++) {
        const was = document.querySelector('dialog[open]');
        // The model's people are kept: Python is not started here.
        for (const x of Array.from(document.querySelectorAll('dialog[open] [data-review-ifc]'))) { const sel = /** @type {any} */ (x); sel.value = 'keep'; sel.dispatchEvent(new Event('change')); }
        const all = Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')); press(all[all.length - 1]);
        await waitFor(() => q('[data-logbook-made]') || (document.querySelector('dialog[open]') && document.querySelector('dialog[open]') !== was), 60000, 'the next step');
      }
      for (const b of Array.from(document.querySelectorAll('dialog[open] [data-logbook-save]'))) press(b);
      assert.deepEqual(saved.map((x) => x.split('.').pop()), ['docx', 'icdd']); await wait(500);
      press(q('.dm-dialog-actions dm-button')); await wait(300);
      assert.deepEqual(lost, [], lost.join(' | '));
      return 'ok';
    } finally { window.removeEventListener('unhandledrejection', onLost); files.download = download; document.querySelectorAll('dialog[open]').forEach((x) => { try { /** @type {any} */ (x).close(); } catch { /* gone */ } }); root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();
