// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a model's Instrumentpanel (P-431; analysis/model-board, ui/analysis/board-panel): the figures of a house with a cost
 * schedule and a work schedule, what the cards without a figure say, the table saved, and the way to Tidplan in Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const guid = (n) => ('0Board' + String(n).padStart(16, '0')).slice(0, 22);
  const LINES = [`#9020=IFCWORKSCHEDULE('${guid(20)}',$,'Tidplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
    `#9021=IFCTASK('${guid(21)}',$,'Formning',$,$,'A1',$,$,$,.F.,$,#9031,.CONSTRUCTION.);`, `#9022=IFCTASK('${guid(22)}',$,'Gjutning',$,$,'A2',$,$,$,.F.,$,#9032,.CONSTRUCTION.);`,
    "#9031=IFCTASKTIME($,$,$,$,$,'2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#9032=IFCTASKTIME($,$,$,$,$,'2026-01-12T07:00:00','2026-01-16T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);",
    `#9040=IFCRELASSIGNSTOCONTROL('${guid(40)}',$,$,$,(#9021,#9022),$,#9020);`,
    `#9050=IFCCOSTSCHEDULE('${guid(50)}',$,'Kalkyl',$,$,$,$,$,$,.BUDGET.);`, '#9051=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(1500.),$,$,$,$,$,$,$);', `#9052=IFCCOSTITEM('${guid(52)}',$,'Grund',$,$,'1',$,(#9051),$);`, `#9054=IFCCOSTITEM('${guid(54)}',$,'Tak',$,$,'2',$,$,$);`,
    `#9053=IFCRELASSIGNSTOCONTROL('${guid(53)}',$,$,$,(#9052,#9054),$,#9050);`];

  test('Instrumentpanel: a model\'s key figures, what is missing, the table and the way to the schedule (P-431)', async (assert) => {
    await D.ensure(['analysera']);
    const board = D.require('analysis/model-board'); const datasets = D.require('data/datasets');
    const house = D.require('tests/house-fixture').house(); const end = house.text.lastIndexOf('ENDSEC;'); let ds = null;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      ds = await D.require('io/import').run(new File([house.text.slice(0, end) + LINES.join('\n') + '\n' + house.text.slice(end)], 'hus.ifc'), { format: 'model' }, null, 'Hus');
      const cards = {}; for (const id of ['elements', 'areas', 'checks', 'issues', 'control', 'cost', 'time']) cards[id] = await board.card(ds, id);
      const value = (id, key) => { const l = cards[id].lines.find((x) => x.key === key); return l && (l.text || l.value); };
      assert.equal(value('elements', 'elements'), ds.model.elements); assert.equal(cards.elements.lines.find((l) => l.label === 'IfcWall').value, 10, 'ten walls');
      assert.equal(value('elements', 'storeys'), 2); assert.equal(value('areas', 'rooms'), 4);
      assert.ok(Math.abs(value('areas', 'nta') - 78) < 0.5, 'the rooms\' floors: ' + value('areas', 'nta'));
      assert.deepEqual(['checks', 'issues', 'control'].map((id) => cards[id].missing), ['checks', 'issues', 'control'], 'nothing made up');
      assert.deepEqual([value('cost', 'schedule'), value('cost', 'items'), value('cost', 'unpriced')], [1500, 2, 1], 'the roof has no price');
      assert.deepEqual([value('time', 'start'), value('time', 'finish'), value('time', 'tasks')], ['2026-01-05', '2026-01-16', 2]);
      await D.require('data/ifc-validation').record(ds.id, 'schema', { findings: 3, express: true });
      const checked = await board.card(ds, 'checks'); assert.deepEqual([checked.lines[0].value, checked.lines[0].warn], [3, true], 'the latest validation');
      const table = board.tableOf([cards.cost, cards.time], D.t);
      assert.deepEqual([table.rows[0].slice(1, 3), table.rows[3].slice(1, 4)], [['Kalkyl', 1500], [D.t('board.line.finish'), null, '2026-01-16']]);
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'board' } }); shell.activate('analysera');
      await waitFor(() => q('[data-board-value="cost"]') && q('[data-board-value="time"]') && q('[data-board-value="areas"]'), 60000, 'the cards');
      assert.equal(q('[data-board-value="time"]').textContent, '2026-01-16');
      assert.ok(q('[data-board-missing="control"]'), 'the card says that there is no plan');
      await waitFor(() => !q('[data-board-save]').hasAttribute('disabled'), 30000, 'the table can be saved');
      q('[data-board-open="time"]').click();
      await waitFor(() => { const x = q('[data-schedule4d]'); return x && x.textContent.includes('Gjutning'); }, 60000, 'Tidplan in Bearbeta');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (ds) await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();
