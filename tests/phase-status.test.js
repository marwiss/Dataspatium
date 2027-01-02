// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the status that the phases give (P-3337): data/phase-status, and Ge status in the panel Faser with Python stubbed, and with ?python=1 the whole way from the inspector to the saved file. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const g = (/** @type {string} */ c) => '1' + c.repeat(21); const [A, B, C, E, F, H] = 'abcefh'.split('').map(g);
  const phase = (/** @type {string} */ id, /** @type {string} */ type, /** @type {string[]} */ elements) => ({ id, name: id, predefined_type: type, schedule: 'S', start: null, finish: null, elements });
  const facts = () => ({ schedules: [{ id: 'S', name: 'Ombyggnad' }], phases: [phase('Rivning', 'DEMOLITION', [A, B, C, F]), phase('Nybyggnad', 'CONSTRUCTION', [E, F, H]), phase('Underhall', 'MAINTENANCE', [A])], elements: { [A]: { status: null }, [B]: { status: 'DEMOLISH' }, [C]: { status: 'EXISTING' }, [E]: { status: 'UNSET' }, [F]: { status: null } } });

  test('phase status: what is taken down is DEMOLISH and what is built NEW, and what the phases do not say is not guessed (P-3337)', async (assert) => {
    await D.ensure(['ai']); const phaseStatus = D.require('data/phase-status'); assert.deepEqual(['DEMOLITION', 'DISMANTLE', 'REMOVAL', 'DISPOSAL', 'CONSTRUCTION', 'INSTALLATION', 'RENOVATION', 'MOVE', 'NOTDEFINED', ''].map(phaseStatus.gives), ['DEMOLISH', 'DEMOLISH', 'DEMOLISH', 'DEMOLISH', 'NEW', 'NEW', '', '', '', '']);
    const all = phaseStatus.of(facts()); assert.deepEqual(Array.from(all), [['Rivning', { status: 'DEMOLISH', give: [A], other: [C], both: [F] }], ['Nybyggnad', { status: 'NEW', give: [E, H], other: [], both: [F] }]], 'one that says EXISTING is left, and one in both phases');
    const some = phaseStatus.of(facts(), { statused: new Set([A]), takes: (x) => x !== H }); assert.deepEqual([some.get('Rivning').give, some.get('Nybyggnad').give], [[], [E]], 'a step that waits, and a class without a Status'); assert.equal(phaseStatus.of(facts(), { phases: ['Nybyggnad'] }).get('Nybyggnad').both.length, 0, 'only the phases that count');
    return 'ok';
  });

  test('phase status: Ge status in Faser puts the steps in Ändringar, for the elements without a status (P-3337)', async (assert) => {
    await D.ensure(['ai']); const ifcOps = D.require('data/ifc-ops'); const writeTools = D.require('ai/write-tools'); const real = ifcOps.phasesOf; ifcOps.phasesOf = async () => facts(); const cs = writeTools.create('phases');
    const panel = D.require('ui/bearbeta/phases-panel').create({ datasetId: 'phases', picked: () => [], add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args), pending: () => cs.ops, classes: async () => new Map([A, B, C, E, F, H].map((x, i) => [x, { id: i + 1, takes: x !== H }])) });
    document.body.append(panel.el); const $ = (/** @type {string} */ sel) => /** @type {any} */ (panel.el.querySelector(sel));
    try {
      for (let i = 0; i < 200 && panel.state.loading; i++) await new Promise((r) => setTimeout(r, 20));
      const row = (/** @type {string} */ id) => $(`[data-model-phase="${id}"]`); const word = t('model.edit.props.status.DEMOLISH'); assert.deepEqual(['lacks', 'other', 'both'].map((k) => row('Rivning').querySelector(`[data-model-phase-${k}]`).textContent), [t('model.phases.status.lacks', { n: 1 }), t('model.phases.status.other', { n: 1, status: word }), t('model.phases.status.both', { n: 1 })]);
      assert.ok(row('Nybyggnad').querySelector('[data-model-phase-status]') && !row('Underhall').querySelector('[data-model-phase-status], [data-model-phase-lacks]'), 'upkeep gives no status');
      row('Rivning').querySelector('[data-model-phase-status] button').click(); assert.deepEqual(cs.ops.map((/** @type {any} */ o) => [o.tool, o.ids, o.status]), [['set_status', [A], 'DEMOLISH']]); assert.equal($('[data-model-phases-note]').textContent, t('model.phases.status.given', { n: 1, status: word }));
      assert.ok(!row('Rivning').querySelector('[data-model-phase-status]'), 'nothing more to give while the step waits'); assert.equal(panel.giveStatus('Rivning'), false);
      cs.ops.length = 0; panel.sync(); assert.ok(row('Rivning').querySelector('[data-model-phase-status]'), 'the step taken back, and the button is there again');
    } finally { ifcOps.phasesOf = real; panel.destroy(); }
    return 'ok';
  }, 30000);

  test('phase status with Python: Ge status Rivs in the inspector, approved in Ändringar, is in the saved file, and what has a status by its type is left (P-3337)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'ai', 'model-new']); const datasets = D.require('data/datasets'); const { bridge } = D.require('data/python-bridge'); const { waitFor } = D.require('tests/person');
    // Six walls: four in the demolition, one in the building phase and one in none.
    const s = D.require('tests/fixtures/small-ifc').start({ name: 'faser.ifc' }); const guids = /** @type {Record<string, string>} */ ({}); const walls = /** @type {Record<string, number>} */ ({});
    for (const [i, name] of ['Utan', 'Befintlig', 'Befintlig av typen', 'Rivs av typen', 'Byggs', 'Ingen fas'].entries()) { guids[name] = s.G(); walls[name] = s.add(`IFCWALL('${guids[name]}',$,'${name}',$,$,#${s.place(0, i * 2, 0)},#${s.box(4, 0.2, 2.5)},$,.SOLIDWALL.)`); }
    const status = (/** @type {string} */ v) => s.add(`IFCPROPERTYSET('${s.G()}',$,'Pset_WallCommon',$,(#${s.add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${v}')),$)`)}))`);
    s.add(`IFCRELDEFINESBYPROPERTIES('${s.G()}',$,$,$,(#${walls.Befintlig}),#${status('EXISTING')})`);
    for (const [name, v] of [['Befintlig av typen', 'EXISTING'], ['Rivs av typen', 'DEMOLISH']]) s.add(`IFCRELDEFINESBYTYPE('${s.G()}',$,$,$,(#${walls[name]}),#${s.add(`IFCWALLTYPE('${s.G()}',$,'Typ ${v}',$,$,(#${status(v)}),$,$,$,.SOLIDWALL.)`)})`);
    s.contain(s.storeys[0], Object.values(walls)); const plan = s.add(`IFCWORKSCHEDULE('${s.G()}',$,'Ombyggnad',$,$,$,'2027-01-01T00:00:00',$,$,$,$,'2027-03-01T00:00:00',$,.PLANNED.)`); const keys = /** @type {Record<string, string>} */ ({});
    const tasks = [['Rivning', 'DEMOLITION', ['Utan', 'Befintlig', 'Befintlig av typen', 'Rivs av typen']], ['Nybyggnad', 'CONSTRUCTION', ['Byggs']]].map(([name, type, on]) => {
      keys[String(name)] = s.G(); const task = s.add(`IFCTASK('${keys[String(name)]}',$,'${name}',$,$,$,$,$,$,.F.,$,$,.${type}.)`); s.add(`IFCRELASSIGNSTOPROCESS('${s.G()}',$,$,$,${s.list(/** @type {string[]} */ (on).map((n) => walls[n]))},$,#${task},$)`); return task; });
    s.add(`IFCRELASSIGNSTOCONTROL('${s.G()}',$,$,$,${s.list(tasks)},$,#${plan})`);
    /** The Status in each wall's own set and in its type's, as IfcOpenShell reads them in the file that the app has kept. */
    const read = async (/** @type {string} */ id) => {
      const file = new TextDecoder().decode((await D.require('data/model').original(id)).bytes); const out = await bridge.run(`import json, ifcopenshell, ifcopenshell.util.element as el
m = ifcopenshell.file.from_string(json.loads(${JSON.stringify(JSON.stringify(file))}))
said = lambda e, **k: (el.get_psets(e, psets_only=True, **k).get("Pset_WallCommon") or {}).get("Status") if e else None
one = lambda v: v[0] if isinstance(v, (list, tuple)) and v else v
print("SAID " + json.dumps({w.Name: [one(said(w, should_inherit=False)), one(said(el.get_type(w)))] for w in m.by_type("IfcWall")}))`);
      const text = out.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text || '').join('\n'); const got = /SAID (.*)/.exec(text); assert.ok(got, text.slice(0, 900)); return JSON.parse(/** @type {RegExpExecArray} */ (got)[1]);
    };
    const before = { Utan: [null, null], Befintlig: ['EXISTING', null], 'Befintlig av typen': [null, 'EXISTING'], 'Rivs av typen': [null, 'DEMOLISH'], Byggs: [null, null], 'Ingen fas': [null, null] };
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); let id = '';
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const press = (/** @type {any} */ x) => (x.querySelector('button') || x).click(); const error = () => { const e = q('.dm-right [data-changes-error], .dm-right [data-ai-error], .dm-right [data-model-phases-error]'); if (e) throw new Error(String(e.textContent)); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); id = (await D.require('io/import').run(s.file(), { format: 'model' }, null, 'Faser')).id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 10000, 'the dataset'); assert.deepEqual(await read(id), before, 'the file as it came'); const kept = async () => new TextDecoder().decode((await D.require('data/model').original(id)).bytes); const came = await kept();
      shell.store.set({ selectedId: id }); shell.activate('rita'); const menu = await waitFor(() => q('[data-model-group="data"]'), 60000, 'the menu'); const entry = menu.items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])).find((/** @type {any} */ x) => x.id === 'phases'); entry.onSelect();
      const row = (/** @type {string} */ name) => q(`.dm-right [data-model-phase="${keys[name]}"]`); const n = (/** @type {string} */ name, /** @type {string} */ what) => { const x = row(name).querySelector(`[data-model-phase-${what}]`); return x ? Number(x.getAttribute('data-model-phase-' + what)) : 0; };
      await waitFor(() => { error(); return row('Rivning') && row('Rivning').querySelector('[data-model-phase-status]'); }, 240000, 'Faser with its button');
      assert.deepEqual([n('Rivning', 'lacks'), n('Rivning', 'other'), n('Rivning', 'both'), n('Nybyggnad', 'lacks')], [1, 2, 0, 1], 'a status that stands on the type is a status: ' + row('Rivning').textContent);
      press(row('Rivning').querySelector('[data-model-phase-status]')); await waitFor(() => { error(); return root.querySelectorAll('.dm-right [data-ai-changes] li').length === 1; }, 60000, 'the step in Ändringar'); assert.ok(await kept() === came, 'nothing in the file before the approval'); // by its bytes, as the app's own preview may be using Python
      // A preview is made by itself or asked for; then the change is approved.
      let asked = false; const yes = await waitFor(() => { error(); const a = q('.dm-right [data-ai-approve]'); if (a && a.querySelector('button') && !a.querySelector('button').disabled) return a; const p = q('.dm-right [data-ai-preview]'); if (!asked && p && p.querySelector('button') && !p.querySelector('button').disabled) { asked = true; press(p); } return null; }, 240000, 'the preview'); press(yes);
      await waitFor(() => { error(); const ok = /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button')); if (ok) ok.click(); return !q('.dm-right [data-ai-changes] li'); }, 240000, 'the approval');
      await waitFor(() => { error(); return row('Rivning') && n('Rivning', 'lacks') === 0 && !row('Rivning').querySelector('[data-model-phase-status]'); }, 240000, 'the panel after the approval'); assert.equal(n('Nybyggnad', 'lacks'), 1);
      assert.deepEqual(await read(id), Object.assign({}, before, { Utan: ['DEMOLISH', null] }), 'only the wall without a status has got one, in its own set');
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); if (id) await datasets.remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
    return 'ok';
  }, 600000);
})();
