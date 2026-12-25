// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the card Misstänkt fel klass (P-2723; analysis/class-suspects, ui/kinds/suspects-card). The rules are the core's and are
 * tried there; here its answer is stubbed: the checks and their words, the steps of the ticked rows, the findings in Brister with
 * approvals and as BCF, and the AI's read tool, which starts nothing. With the real Pyodide (`?python=1` or cached components) a
 * house with one wall made a slab gives that finding, and no other but the place it closed, and a double door written as a window (core 1.145.1) is found.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const { bridge } = D.require('data/python-bridge');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };

  /** The house with its first wall made a slab, and the STEP ids of its walls, doors and storeys. */
  async function model(name) {
    const { house } = D.require('tests/fixtures/plan-house');
    const text = house.replace(/=IFCWALL\((.*),[^,]*\);/, '=IFCSLAB($1,$);'); const ids = (cls) => Array.from(text.matchAll(new RegExp(`#(\\d+)=${cls}\\('([^']+)',[^,]*,'([^']*)'`, 'g')), (m) => ({ id: Number(m[1]), guid: m[2], name: m[3] }));
    const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);
    return { ds, slab: ids('IFCSLAB')[0], walls: ids('IFCWALL'), doors: ids('IFCDOOR'), storeys: ids('IFCBUILDINGSTOREY') };
  }
  /** What the core answers, in its form (ifc-model-ops suspect_classes). */
  function reportOf(m) {
    const f = (rule, x, cls, reason, certainty, to, more) => Object.assign({ rule, id: x ? x.id : null, global_id: x ? x.guid : null, ifc_class: cls, name: x ? x.name : null, storey: m.storeys[0].name, reason, certainty, proposed_class: to, proposed_predefined_type: null }, more);
    const findings = [f('fills_opening', m.doors[0], 'IfcDoor', 'fills an opening in a wall', 'high', 'IfcDoor', { width: 0.9, height: 2.1, sill: 0 }),
      f('slab_stands', m.slab, 'IfcSlab', 'stands upright and is thin', 'high', 'IfcWall', { height: 2.7, thickness: 0.3 }),
      f('solid_room', m.walls[0], 'IfcWall', 'a solid body the size of a room between walls', 'likely', null, { area: 12.25, share: 0.9 }),
      f('room_missing', null, null, 'walls close round a floor and no space lies there', 'likely', null, { area: 9.5, at: [1, 2, 0], others: [m.walls[0].id] }), f('room_missing', null, null, 'walls close round a floor and no space lies there', 'uncertain', null, { area: 3.1, at: [5, 2, 0], others: [] })];
    const rules = Object.fromEntries(D.require('analysis/class-suspects').CHECKS.map((c) => [c.rule, { title: '', count: findings.filter((x) => x.rule === c.rule).length, tried: true }]));
    const step = (id, cls) => ({ tool: 'change_class', ids: [id], ifc_class: cls, predefined_type: null, object_type: null });
    return { schema: 'IFC4X3', rules, findings, more: 0, steps: [step(m.doors[0].id, 'IfcDoor'), Object.assign(step(m.slab.id, 'IfcWall'), { detach: true })],
      room_steps: [{ tool: 'create_spaces', storey: m.storeys[0].name, height: null, default_name: null, rooms: [{ at: [1, 2], index: null, name: 'Room 1', long_name: null }, { at: null, index: null, name: 'Room 2', long_name: null, outline: [[4, 1], [6, 1], [6, 3], [4, 3]] }] }], bodies: 14, unread: ['x'] };
  }

  test('class suspects: the card lists what the core suspects, its ticked rows become steps, and a body like a room leads to the tool Rum', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'model-new', 'engines', 'recipes']);
    const m = await model('Misstankt'); const real = bridge.runIfcRead; const asked = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; inset:0; z-index:9000; background:var(--dm-bg);'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    bridge.runIfcRead = async (name, _models, args) => { assert.equal(name, 'suspect_classes', 'the core\'s own read'); asked.push(args.limit); return reportOf(m); };
    try {
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === m.ds.id), 10000, 'the model');
      shell.store.set({ selectedId: m.ds.id }); await shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'suspects'); const q = (s) => /** @type {any} */ (card.querySelector(s)); const press = (s) => { const el = q(s); (el.querySelector('button') || el).click(); };
      assert.ok(!asked.length && /Python/.test(q('[data-suspects-run]').getAttribute('title') || q('[data-suspects-run]').getAttribute('data-tip') || (q('[data-suspects-run] button') || q('[data-suspects-run]')).getAttribute('data-tip')), 'the button says that Python starts');
      press('[data-suspects-run]'); await waitFor(() => q('[data-suspects-summary]'), 20000, 'the answer');
      assert.ok(asked[0] >= 1000, 'more than the core gives by itself');
      assert.deepEqual(Array.from(card.querySelectorAll('[data-suspects-check]'), (x) => [x.getAttribute('data-suspects-check'), x.getAttribute('data-suspects-count')]), [['K01', '1'], ['K04', '1'], ['K07', '1'], ['K08', '2']], 'the grave first');
      const text = card.textContent; assert.ok(!/suspects\.|fel klass:/i.test(text) && text.includes(t('suspects.to', { to: 'IfcWall' })) && text.includes(t('suspects.certainty.uncertain')), text.slice(0, 600));
      for (const k of ['K01', 'K04', 'K08']) { const box = q(`[data-suspects-row="${k}"]`); box.checked = true; box.dispatchEvent(new Event('change')); }
      q('[data-suspects-check="K04"]').open = true; q('[data-suspects-check="K08"]').open = true;
      const suspects = D.require('analysis/class-suspects'); const r = suspects.resultOf(reportOf(m), m.ds); const all = new Set(r.checks.flatMap((c) => c.proposals)); const steps = suspects.stepsOf(r, all);
      assert.deepEqual(steps.map((s) => s.tool), ['change_class', 'change_class', 'create_spaces'], 'the classes before the rooms');
      assert.deepEqual(steps[2].args.rooms.map((x) => x.name), [1, 2].map((n) => t('ai.change.spaces.name', { n })), 'the rooms in the person\'s language');
      // The steps are such as the change set takes.
      const write = await D.ensure(['model-new'], () => D.require('ai/write-tools')); const cs = write.create('misstankta');
      for (const s of steps) { const out = write.call(cs, s.tool, s.args); assert.ok(out && out.ok, s.tool + ': ' + JSON.stringify(out)); }
      // The findings as a table: a row each, the measures as numbers.
      const saved = await D.require('tests/card-table').save(assert, shell, () => press('[data-suspects-table]'), m.ds, { name: 'Fynden', title: D.t('suspects.title'), rows: 5, columns: 14 });
      try {
        const at = (/** @type {number} */ i) => [0, 2, 6, 9, 13].map((k) => saved.values[i][k]);
        assert.deepEqual([at(1), at(4)], [['K04', m.slab.guid, 'IfcWall', 2.7, null], ['K08', null, null, null, 3.1]]);
      } finally { await datasets.remove(saved.id); }
      const handed = []; const openIn = D.require('data/open-in'); const open = openIn.open; openIn.open = (_ctx, id, extra) => { handed.push(extra); };
      try { press('[data-suspects-room]'); press('[data-suspects-take]'); } finally { openIn.open = open; }
      assert.equal(handed[0].openModelBuild.tool, 'space'); assert.deepEqual(handed[1].openModelAi.steps.map((s) => s.tool), ['change_class', 'change_class', 'create_spaces']); assert.equal(handed[1].openModelAi.steps[1].args.detach, true);
      const other = suspects.resultOf(reportOf(m), Object.assign({}, m.ds, { source: { owner: 'other' } })); assert.ok(other.checks.every((c) => !c.proposals.length), 'nothing proposed for a model another answers for');
      const bare = reportOf(m); bare.findings = []; bare.rules.room_missing.tried = 'no walls'; assert.equal(suspects.resultOf(bare, m.ds).checks.find((c) => c.id === 'K08').status, 'unread');
    } finally { bridge.runIfcRead = real; history.replaceState(null, '', location.pathname + location.search); root.remove(); await datasets.remove(m.ds.id); }
    return 'ok';
  }, 180000);

  test('class suspects: the kept answer is among the defects, can be approved and sent as BCF, and the AI reads it without starting Python', async (assert) => {
    await D.ensure(['kontrollera', 'draw', 'model-new', 'engines', 'recipes', 'ai-tools', 'share']);
    const m = await model('Misstankt2'); const real = bridge.runIfcRead; const state = bridge.state; const defects = D.require('analysis/defects'); const tools = D.require('ai/model-tools'); let runs = 0;
    bridge.runIfcRead = async () => { runs++; return reportOf(m); };
    try {
      bridge.state = 'idle';
      assert.ok(tools.TOOLS.some((x) => x.name === 'get_class_suspects') && /Misstänkt fel klass/.test((await tools.call(m.ds.id, 'get_class_suspects', {})).error) && runs === 0, 'nothing started');
      const first = await defects.gather(m.ds.id); assert.ok(first.never.includes('suspects') && !first.all.some((d) => d.source === 'suspects'));
      const card = D.require('ui/kinds/suspects-card').create({ ui: { button: D.require('ui/basic').button, toast: { show() {} } }, store: { set() {} }, shell: { log() {}, activate() {} } }, await datasets.get(m.ds.id)); await card.el.check.run(); assert.equal(runs, 1);
      const list = await defects.gather(m.ds.id); const mine = list.defects.filter((d) => d.source === 'suspects');
      assert.deepEqual([list.never.includes('suspects'), mine.map((d) => [d.code, d.count]), runs], [false, [['K01', 1], ['K04', 1], ['K07', 1], ['K08', 2]], 1], 'counted without being tried anew');
      const k4 = mine[1]; assert.ok(k4.mend && k4.mend.apart && k4.mend.steps[0].args.ids[0] === m.slab.id && k4.findings[0].guid === m.slab.guid && k4.title === t('suspects.K04'), 'mended by itself, never with the others: ' + JSON.stringify(k4.mend));
      const k8 = mine[3]; assert.equal(new Set(k8.findings.map((f) => f.key)).size, 2, 'each place a finding of its own');
      const bcf = await D.ensure(['share', 'issues'], () => D.require('analysis/defect-issues')); const issues = await bcf.issuesOf(await datasets.get(m.ds.id), mine, list);
      const issue = issues.find((x) => JSON.stringify(x).includes(m.slab.guid)); assert.ok(issues.length === 4 && issue && JSON.stringify(issue).includes(t('suspects.K04')), 'as BCF topics: ' + JSON.stringify(issues).slice(0, 400));
      await D.require('data/approvals').approve(m.ds.id, [k4.findings[0]], true, { who: 'Provaren', why: 'En stående skiva av betong' });
      const after = await defects.gather(m.ds.id); assert.ok(!after.defects.some((d) => d.key === 'suspects/K04') && after.approved.some((a) => a.defect.key === 'suspects/K04'), 'approved');
      const read = await tools.call(m.ds.id, 'get_class_suspects', { check: 'K04' }); assert.ok(runs === 1 && read.counts.K04 === 1 && read.findings.length === 1 && read.findings[0].proposed === 'IfcWall' && read.findings[0].guid === m.slab.guid && read.more === 0, JSON.stringify(read));
      const some = await tools.call(m.ds.id, 'get_class_suspects', { limit: 2 }); assert.deepEqual([some.findings.length, some.more], [2, 3]); assert.ok((await tools.call(m.ds.id, 'get_class_suspects', { check: 'X' })).error.includes('K10'));
      assert.ok((await D.require('docgen/model-quality').markdownFor(m.ds.id)).includes(t('suspects.title')), 'in the quality report');
    } finally { bridge.runIfcRead = real; bridge.state = state; await datasets.remove(m.ds.id); }
    return 'ok';
  }, 180000);

  test('class suspects: Python finds the wall made a slab, and little else', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['kontrollera', 'draw', 'model-new', 'engines', 'recipes']); const m = await model('Misstankt3');
    try {
      await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const suspects = D.require('analysis/class-suspects'); const r = await suspects.run(m.ds.id); const k4 = r.checks.find((c) => c.id === 'K04');
      assert.ok(k4.count === 1 && k4.found[0].id === m.slab.id && k4.found[0].to === 'IfcWall' && k4.proposals.length === 1, JSON.stringify(r.checks.filter((c) => c.count)).slice(0, 900));
      // Its name still says Wall, which is another sign of the same; the room it closed may be seen as open.
      assert.deepEqual(r.checks.filter((c) => c.count && c.id !== 'K04' && c.id !== 'K08').map((c) => [c.id, c.found.map((x) => x.id)]), [['K10', [m.slab.id]]], 'nothing else');
      // The door between the two rooms as a double door, 1.8 m wide, that was written as a window.
      const text = D.require('tests/fixtures/plan-house').house.replace(/(IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#(?:495|518),)0\.9,/g, '$11.8,').replace(/IFCCARTESIANPOINT\(\(0\.45,0\.\)\)/g, 'IFCCARTESIANPOINT((0.9,0.))')
        .replace(/=IFCDOOR\((.*),2\.1,0\.9,\.DOOR\.,\$,\$\);/, '=IFCWINDOW($1,2.1,1.8,.WINDOW.,$,$);');
      const made = (text.match(/=IFCWINDOW\('([^']+)',[^\n]*,2\.1,1\.8,/) || [])[1]; assert.ok(made, 'the fixture has the door');
      const wide = await D.require('io/import').run(new File([text], 'Pardorr.ifc'), { format: 'model' }, null, 'Pardorr');
      try {
        const k3 = (await suspects.run(wide.id)).checks.find((c) => c.id === 'K03');
        assert.deepEqual([k3.found.map((x) => [x.guid, x.to, x.width, x.height, x.certainty]), k3.proposals.length], [[[made, 'IfcDoor', 1.8, 2.1, 'uncertain']], 1]);
      } finally { await datasets.remove(wide.id); }
      return `${r.parts} bodies in ${r.seconds} s`;
    } finally { await datasets.remove(m.ds.id); }
  }, 900000);
})();
