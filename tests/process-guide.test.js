// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the process guide (F192 a, PLAN 28.8): the processes as checklists with marks set by the checks or by the person, a
 * person's tick that a passing check does not take over but a failing one does, and the card in Hantera with its statuses, the
 * person's tick and Öppna, which goes to the step's mode with the model chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const idb = D.require('platform/storage/idb');

  test('process guide: the steps are marked by the checks or by the person, and a failing check takes over a tick', async (assert) => {
    const guide = D.require('data/process-guide');
    const id = 'process-test-' + Date.now();
    try {
      assert.deepEqual(guide.PROCESSES.map((p) => p.id), ['bygglov', 'bygghandling', 'kontrollplan', 'lovgranskning']);
      for (const p of guide.PROCESSES) for (const s of p.steps) {
        assert.ok(t('process.step.' + p.id + '.' + s.id) !== 'process.step.' + p.id + '.' + s.id, p.id + '.' + s.id + ' has its words');
        assert.ok(['inhamta', 'hantera', 'soka', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'].includes(s.mode), s.id + ' goes to a mode');
      }
      let p = await guide.progress(id, 'bygglov');
      assert.ok(p.done === 0 && p.steps.every((s) => s.status === 'todo'), 'nothing done');
      await guide.mark(id, 'permit', { ok: false });
      await guide.mark(id, 'drawings', {});
      p = await guide.progress(id, 'bygglov');
      assert.equal(p.steps.find((s) => s.id === 'permit').status, 'fail', 'a check that did not pass');
      assert.equal(p.steps.find((s) => s.id === 'drawings').status, 'done', 'an action that ran');
      assert.equal(p.done, 1);
      await guide.mark(id, 'rules', { by: 'person', ok: true });
      await guide.mark(id, 'rules', { ok: true });
      assert.equal((await guide.marks(id)).rules.by, 'person', 'a passing check leaves the person\'s tick');
      await guide.mark(id, 'rules', { ok: false });
      assert.equal((await guide.progress(id, 'bygghandling')).steps.find((s) => s.id === 'rules').status, 'fail', 'a failing check takes over, also in the other process');
      // Two at once, as the application's package and its site plan are marked (G515).
      await Promise.all([guide.mark(id, 'siteplan', {}), guide.mark(id, 'package', {})]);
      p = await guide.progress(id, 'bygglov'); assert.ok(['siteplan', 'package'].every((x) => p.steps.find((s) => s.id === x).status === 'done'), 'both are kept');
      await guide.unmark(id, 'rules');
      assert.ok(!(await guide.marks(id)).rules, 'unticked');
    } finally { await idb.deleteSetting('process.' + id); }
  });

  test('project browser: two storeys of one name each count their own elements (G704)', async (assert) => {
    const G = (n) => '0Twin' + String(n).padStart(17, '0'); const line = (id, text) => `#${id}=${text};`; let house = null;
    const wall = (id, name) => line(id, `IFCWALL('${G(id)}',$,'${name}',$,$,#14,$,$,$)`); const storey = (id) => line(id, `IFCBUILDINGSTOREY('${G(id)}',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.)`);
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('tva.ifc','2026-12-24T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      line(1, `IFCPROJECT('${G(1)}',$,'Tvillingar',$,$,$,$,$,$)`), line(2, `IFCBUILDING('${G(2)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`), storey(3), storey(4), wall(5, 'A'), wall(6, 'B'), wall(7, 'C'),
      line(8, `IFCRELAGGREGATES('${G(8)}',$,$,$,#1,(#2))`), line(9, `IFCRELAGGREGATES('${G(9)}',$,$,$,#2,(#3,#4))`),
      line(10, `IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(10)}',$,$,$,(#5,#6),#3)`), line(11, `IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(11)}',$,$,$,(#7),#4)`), line(12, 'IFCCARTESIANPOINT((0.,0.,0.))'), line(13, 'IFCAXIS2PLACEMENT3D(#12,$,$)'), line(14, 'IFCLOCALPLACEMENT($,#13)'), 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    try {
      house = await D.require('io/import').run(new File([text], 'tva.ifc'), { format: 'model' }, null, 'Tvillinghuset'); const ds = await D.require('data/datasets').get(house.id);
      assert.deepEqual(ds.model.storeys.map((s) => [s.id, s.name, s.count]).sort((a, b) => a[0] - b[0]), [[3, 'Plan 1', 2], [4, 'Plan 1', 1]]);
      assert.deepEqual(D.require('ui/kinds/model-browser').nodesOf(ds, [], [])[0].children.map((x) => x.count).sort(), [1, 2], 'as the tree shows them');
      return 'ok';
    } finally { if (house) await D.require('data/datasets').remove(house.id).catch(() => {}); }
  }, 60000);

  test('project browser P-442: a model\'s storeys, drawings and saved views as a tree in Hantera, each opened where it is worked on', async (assert) => {
    const datasets = D.require('data/datasets'); const charts = D.require('viz/charts');
    const set = []; const opened = []; let house = null; let view = null; let el = null;
    const ctx = { store: { set: (o) => set.push(o) }, shell: { activate: (mode) => opened.push(mode) } };
    try {
      house = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile(), { format: 'model' }, null, 'Trädhuset');
      const ds = await datasets.get(house.id);
      const record = charts.create('model', ds, 'Från gatan');
      record.model = { datasetId: ds.id, view: null };
      view = await charts.save(record);
      const browser = D.require('ui/kinds/model-browser');
      assert.equal(browser.card(ctx, { id: 'x', kind: 'table' }), null, 'nothing for a table');
      el = browser.card(ctx, ds);
      document.body.appendChild(el);
      const row = (id) => /** @type {HTMLElement} */ (el.querySelector(`[data-tree-row][data-key="${id}"] [data-part="main"]`));
      await waitFor(() => row('storey:0'), 10000, 'the tree');
      const names = ds.model.storeys.map((s) => String(s.name)).reverse();
      const top = ds.model.storeys[names.length - 1];
      assert.ok(names.length && row('storey:0').textContent.includes(names[0]), 'the topmost storey first: ' + row('storey:0').textContent);
      const def = await D.require('data/model-drawings').read(ds.id);
      assert.equal(el.querySelectorAll('[data-key^="drawing:"]').length, def.drawings.length, 'every drawing of the definition');
      row('storey:0').click(); row('drawing:1').click(); row('view:' + view.id).click();
      assert.deepEqual(opened, ['bearbeta', 'visualisera', 'visualisera']);
      assert.deepEqual([set[0].openModelPlan, set[1].openModelDrawings, set[2].openChartId], [{ datasetId: ds.id, storey: top.id === undefined ? names[0] : top.id }, { datasetId: ds.id, drawing: 1 }, view.id], JSON.stringify(set));
      assert.deepEqual(browser.nodesOf(ds, def.drawings, []).map((g) => g.id), ['storeys', 'drawings'], 'no group for no views');
    } finally {
      if (el) el.remove();
      if (view) await charts.remove(view.id);
      if (house) await datasets.remove(house.id).catch(() => {});
    }
  }, 60000);

  test('process guide: the card shows the steps with their status, takes a tick and opens the step\'s mode with the model', async (assert) => {
    const guide = D.require('data/process-guide');
    const id = 'process-card-' + Date.now();
    const opened = []; const set = [];
    const ctx = { ui: { button: D.require('ui/basic').button }, store: { set: (o) => set.push(o) }, shell: { activate: async (mode) => { opened.push(mode); } } };
    await guide.mark(id, 'permit', { ok: true });
    const el = D.require('ui/kinds/process-card').card(ctx, { id, kind: 'model' });
    document.body.appendChild(el);
    try {
      const permit = await waitFor(() => el.querySelector('[data-process-step="permit"]'), 3000, 'the steps');
      assert.equal(permit.getAttribute('data-process-status'), 'done');
      assert.equal(el.querySelector('[data-process-step="place"]').getAttribute('data-process-status'), 'todo');
      assert.ok(el.textContent.includes(t('process.done', { n: 1, of: 7 })), 'one of seven done');
      const tick = /** @type {any} */ (el.querySelector('[data-process-tick="place"]'));
      tick.checked = true; tick.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => el.querySelector('[data-process-step="place"][data-process-status="done"]'), 3000, 'the tick');
      assert.equal((await guide.marks(id)).place.by, 'person');
      /** @type {any} */ (el.querySelector('[data-process-open="drawings"] button')).click();
      await waitFor(() => opened.length, 3000, 'the mode');
      assert.deepEqual(opened, ['exportera'], 'the drawings are made in Exportera');
      assert.ok(set.some((o) => o.selectedId === id), 'with the model chosen');
      const choose = /** @type {any} */ (el.querySelector('[data-process-choose]'));
      choose.value = 'kontrollplan'; choose.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => el.querySelector('[data-process-step="publish"]'), 3000, 'the control plan\'s steps');
    } finally { el.remove(); await idb.deleteSetting('process.' + id); }
  });

  test('process guide: each step opens its own card or panel, or says what it lacks, and a model on the map is placed (G514, G515)', async (assert) => {
    const datasets = D.require('data/datasets'); const house = D.require('tests/fixtures/drawing-house'); const made = /** @type {string[]} */ ([]); const els = /** @type {HTMLElement[]} */ ([]);
    const read = async (name, options) => { const m = await D.require('io/import').run(new File([house.ifcText(options)], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return datasets.get(m.id); };
    const show = (ds) => {
      const got = { set: /** @type {any} */ ({}), mode: '' }; const ctx = { ui: { button: D.require('ui/basic').button }, store: { set: (o) => Object.assign(got.set, o) }, shell: { activate: async (mode) => { got.mode = mode; } } };
      const el = D.require('ui/kinds/process-card').card(ctx, ds); document.body.appendChild(el); els.push(el);
      const to = async (process) => { const c = /** @type {any} */ (await waitFor(() => el.querySelector('[data-process-choose]'), 5000, 'the processes')); c.value = process; c.dispatchEvent(new Event('change', { bubbles: true })); const last = D.require('data/process-guide').PROCESSES.find((p) => p.id === process).steps; await waitFor(() => el.querySelectorAll('[data-process-step]').length === last.length && last.every((s) => el.querySelector(`[data-process-step="${s.id}"]`)), 5000, process); };
      const open = async (id) => { got.set = {}; got.mode = ''; /** @type {any} */ (el.querySelector(`[data-process-open="${id}"] button`)).click(); await waitFor(() => got.mode, 3000, id); return got; };
      return { el, to, open };
    };
    try {
      const placed = await read('Placerad', { map: [674000, 6580000] }); const loose = await read('Lös', {}); const draw = D.require('data/open-in').modeFor('draw', placed);
      // The process chosen last is kept from card to card, so the first is chosen here.
      const a = show(placed); await a.to('bygglov'); const step = /** @type {any} */ (await waitFor(() => a.el.querySelector('[data-process-step="place"][data-process-status="done"]'), 10000, 'placed, as its file says'));
      assert.ok(step.querySelector('input').disabled && step.querySelector('dm-switch').title === t('process.read'), 'read, not ticked'); assert.ok(a.el.textContent.includes(t('process.done', { n: 1, of: 7 })));
      let got = await a.open('place'); assert.deepEqual([got.mode, got.set.openModelGeoref], [draw, { datasetId: placed.id }], 'where it lies');
      const b = show(loose); await waitFor(() => b.el.querySelector('[data-process-step="place"]'), 5000, 'the steps'); assert.equal(await D.require('data/process-guide').placed(loose.id), false);
      got = await b.open('place'); assert.deepEqual([got.mode, got.set.openModelPlace], [draw, { datasetId: loose.id }], 'to be placed'); assert.equal(b.el.querySelector('[data-process-step="place"]').getAttribute('data-process-status'), 'todo');
      await a.to('bygghandling');
      for (const [id, check] of [['clash', 'clash'], ['compare', 'compare'], ['ids', 'validation']]) { got = await a.open(id); assert.deepEqual([got.mode, got.set.openCheck.check], ['kontrollera', check], id); }
      got = await a.open('approval'); assert.deepEqual([got.mode, got.set.openModelApprovals], [draw, { datasetId: placed.id }]); got = await a.open('issue'); assert.deepEqual([got.mode, got.set.delaTab], ['dela', 'cde']);
      await a.to('kontrollplan'); for (const id of ['publish', 'phone']) { got = await a.open(id); assert.deepEqual([got.mode, got.set.openCheck.check], ['kontrollera', 'control-plan'], id); }
      await a.to('lovgranskning'); assert.equal(a.el.querySelectorAll('[data-process-lacks]').length, 3, 'no package has been received');
      assert.ok(/** @type {any} */ (a.el.querySelector('[data-process-open="changes"] button')).disabled && /** @type {any} */ (a.el.querySelector('[data-process-open="decision"] button')).disabled); got = await a.open('receive'); assert.equal(got.mode, 'inhamta', 'where it is received');
      const c = show(Object.assign({}, placed, { source: { permit: { format: 'dataspatium-permit-package/1' } } })); await waitFor(() => c.el.querySelector('[data-process-step="changes"]'), 5000, 'a received model starts in the review');
      assert.ok(!c.el.querySelector('[data-process-lacks]')); got = await c.open('changes'); assert.equal(got.set.openCheck.check, 'permit-review');
    } finally { for (const el of els) el.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); const card = D.require('ui/kinds/process-card').card({ ui: { button: D.require('ui/basic').button }, store: { set() {} }, shell: { activate() {} } }, { id: 'x', kind: 'model' }); const c = /** @type {any} */ (await waitFor(() => card.querySelector('[data-process-choose]'), 3000, 'the card')); c.value = 'bygglov'; c.dispatchEvent(new Event('change', { bubbles: true })); }
  }, 60000);
})();
