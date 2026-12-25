// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of reference designations (PLAN IB-19, F550 a): the write tool set_reference_designation (ifc-model-ops 1.25.0, catalogue
 * 1.21.0) checks the form after IEC 81346, takes out spaces, clears with null, checks refs and keeps them through rebase and
 * GlobalIds; data/designations reads the Tags and the systems and finds the wrong forms, the doubles and the system members without
 * a designation; the card Beteckningar och system in Kontrollera shows them for a model, proposes designations from the storeys,
 * systems and classes (PLAN 9 c) and writes them as one change set (the recipe stubbed). With the real Pyodide (`?python=1` or
 * cached components) the wheel writes two designations in the walls' Tag.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const writeTools = D.require('ai/write-tools');
  const designations = D.require('data/designations');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('designations: set_reference_designation takes out spaces, clears with null, refuses another form and keeps its ids through rebase and GlobalIds', async (assert) => {
    assert.ok(writeTools.has('set_reference_designation') && !writeTools.CREATES.includes('set_reference_designation'), 'a write tool that changes');
    const tool = writeTools.TOOLS.find((x) => x.name === 'set_reference_designation');
    assert.ok(tool && tool.parameters.properties.designations, 'the tool as the providers see it, from the catalogue');
    const cs = writeTools.create('designation-test');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', { storeys: [{ name: 'Plan 1', elevation: 0 }], grid: null }).ok);
    assert.ok(writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [5, 0], thickness: 0.2, height: 2.7, name: 'V1' }).ok);
    const ok = writeTools.call(cs, 'set_reference_designation', { designations: [{ id: 'new-1', designation: ' = A1 - UAA001 ' }, { id: 77, designation: '+B1=A1-QQA1:1' }, { id: '12', designation: null }] });
    assert.ok(ok.ok, JSON.stringify(ok));
    const op = cs.ops[cs.ops.length - 1];
    assert.deepEqual(op, { tool: 'set_reference_designation', designations: [{ id: 'new-1', designation: '=A1-UAA001' }, { id: 77, designation: '+B1=A1-QQA1:1' }, { id: 12, designation: null }] }, 'spaces out, the id as a number, null clears');
    for (const bad of ['A1-UAA001', '=A1 UAA001!', '=', '=A1:']) {
      const r = writeTools.call(cs, 'set_reference_designation', { designations: [{ id: 77, designation: bad }] });
      assert.ok(r.error && r.error.includes('is not a reference designation') && r.error.includes('item 1') && !r.error.includes('UAA001!'), `${bad} is refused, by its place and not quoted: ${JSON.stringify(r)}`);
    }
    assert.ok(writeTools.call(cs, 'set_reference_designation', { designations: [{ id: 'new-9', designation: '=A1' }] }).error, 'a ref the change set has not made');
    assert.ok(writeTools.call(cs, 'set_reference_designation', { designations: [] }).error, 'an empty list');
    const line = writeTools.describe(op);
    assert.ok(line.includes('=A1-UAA001') && line.includes(t('ai.change.set_reference_designation.none')), line);
    const shifted = writeTools.rebase({ designations: [{ id: 'new-1', designation: '=A1' }, { id: 5, designation: null }] }, 3);
    assert.deepEqual(shifted.designations, [{ id: 'new-4', designation: '=A1' }, { id: 5, designation: null }], 'rebase shifts the refs inside the designations');
    const guids = writeTools.withGuids(writeTools.toWheel(cs), (id) => (id === 77 ? '3Ax9uWVqb0cOdn1mH3x6Zn' : null));
    assert.deepEqual(guids[guids.length - 1].designations.map((d) => d.id), ['new-1', '3Ax9uWVqb0cOdn1mH3x6Zn', 12], 'a proposal names the element by its GlobalId');
    return 'ok';
  });

  test('designations: the check finds the wrong forms, the doubles and the system members without one, and faults no model without designations', async (assert) => {
    const el = (id, tagg) => ({ id, guid: 'g' + id, typ: 'IfcWall', namn: 'V' + id, tagg });
    const rows = [el(1, '=A1-UAA001'), el(2, '= A1-UAA002'), el(3, '=A1-UAA001'), el(4, 'X99'), el(5, '=A1-'), el(6, ''), el(7, '-RB1')];
    const r = designations.check(rows, [{ kind: 'system', name: 'Stomme', ids: [1, 4, 6] }, { kind: 'party', name: 'Bolaget', ids: [1, 2, 3] }]);
    assert.deepEqual(r.designations.map((x) => [x.designation, x.elements.map((e) => e.id)]), [['-RB1', [7]], ['=A1-UAA001', [1, 3]], ['=A1-UAA002', [2]]], 'sorted, spaces out');
    assert.deepEqual(r.invalid.map((x) => x.element.id), [5], 'a Tag that begins as a designation with another form');
    assert.deepEqual(r.duplicates.map((x) => x.designation), ['=A1-UAA001'], 'two elements with one designation');
    assert.equal(r.other, 1, 'a Tag of another kind is only counted');
    assert.equal(r.systems.length, 1, 'parties are no systems');
    assert.deepEqual([r.systems[0].members, r.systems[0].designated, r.systems[0].missing.map((e) => e.id)], [3, 1, [4, 6]], 'the members without one');
    assert.equal(r.findings, 4);
    assert.equal(designations.check([el(4, 'X99'), Object.assign(el(9, 'R1'), { typ: 'IfcSpace' })], []).other, 1, 'a space\'s is not counted, since the proposals leave it out');
    const none = designations.check([el(1, 'V11'), el(2, '')], [{ kind: 'system', name: 'Stomme', ids: [1, 2] }]);
    assert.ok(!none.used && none.findings === 0 && none.systems[0].missing.length === 0 && none.other === 1, 'no designations, no findings: ' + JSON.stringify(none));
    return 'ok';
  });

  test('designations: proposals from the storey, the system and the class, numbered past the designations the model has, as set_reference_designation steps (PLAN 9 c)', async (assert) => {
    assert.deepEqual(['VS01 Värme', 'Våning 2', 'Plan -1', 'Plan 1', '  ', 'Källare 1.2'].map(designations.codeOf), ['VS01', 'VANING2', 'PLANM1', 'PLAN1', '', 'KALLARE1.2'], 'the codes of names');
    const el = (id, typ, vaning, tagg, klassificering = '') => ({ id, guid: 'g' + id, typ, namn: 'E' + id, tagg, vaning, klassificering });
    const rows = [el(1, 'IfcDuctSegment', 'Plan 1', ''), el(2, 'IfcDoor', 'Plan 1', '', 'QQA Dörr, 27.1 Dörrar'), el(3, 'IfcDuctSegment', 'Plan 2', '+PLAN2=VS01-DS001'),
      el(4, 'IfcDuctSegment', 'Plan 2', 'X99'), el(5, 'IfcDuctSegment', 'Plan 2', '=A1-'), el(6, 'IfcSpace', 'Plan 2', ''), el(7, 'IfcDuctSegment', 'Plan 2', ''), el(8, 'IfcWallStandardCase', 'Plan 1', '')];
    const groups = [{ kind: 'system', name: 'VS01 Värme', ids: [1, 3, 4, 5, 6, 7] }, { kind: 'system', name: 'LB01 Luft', ids: [1, 2] }, { kind: 'party', name: 'Bolaget', ids: [8] }];
    const pairs = (r) => r.items.map((x) => [x.element.id, x.designation]);
    const r = designations.suggest(rows, groups);
    assert.deepEqual(pairs(r), [[1, '+PLAN1=LB01-DS001'], [2, '+PLAN1=LB01-QQA001'], [5, '+PLAN2=VS01-DS002'], [7, '+PLAN2=VS01-DS003']],
      'the systems\' elements, the first system by name, the class from the file, past the designation the model has, the wrong form replaced and no space');
    assert.deepEqual([r.kept, r.several], [1, 1], 'X99 kept, one element in two systems');
    const all = designations.suggest(rows, groups, { scope: 'all', storey: false, system: false });
    assert.deepEqual(pairs(all), [[1, '-DS001'], [5, '-DS002'], [7, '-DS003'], [2, '-QQA001'], [8, '-W001']], 'all building elements, the product aspect alone');
    const alike = designations.suggest([el(1, 'IfcWall', '', ''), el(2, 'IfcWindow', '', ''), el(3, 'IfcDoor', '', ''), el(4, 'IfcDuctSegment', '', ''), el(5, 'IfcDuctSilencer', '', ''), el(6, 'IfcWallStandardCase', '', '')], [], { scope: 'all' });
    assert.deepEqual(pairs(alike).sort((a, b) => a[0] - b[0]), [[1, '-WA001'], [2, '-WI001'], [3, '-D001'], [4, '-DUSE001'], [5, '-DUSI001'], [6, '-WA002']], 'two classes never share a letter');
    const replaced = designations.suggest(rows, groups, { replace: true });
    assert.ok(replaced.kept === 0 && replaced.items.some((x) => x.element.id === 4), 'a Tag of another kind replaced when the person says so');
    assert.ok(r.items.every((x) => designations.FORM.test(x.designation)), 'every proposal has the form');
    const steps = designations.stepsOf(all.items);
    assert.deepEqual(steps.map((s) => [s.tool, s.args.designations.length]), [['set_reference_designation', 5]], 'one step');
    const cs = writeTools.create('designation-proposals');
    for (const s of steps) assert.ok(writeTools.call(cs, s.tool, s.args).ok, 'the write tool takes them');
    const many = Array.from({ length: 1201 }, (_x, i) => ({ element: el(i + 1, 'IfcDuctSegment', '', ''), designation: '-DS' + (i + 1) }));
    assert.deepEqual(designations.stepsOf(many).map((s) => s.args.designations.length), [500, 500, 201], 'at most 500 a step');
    return 'ok';
  });

  test('designations: the card Beteckningar och system in Kontrollera reads a model\'s Tags and systems on the button', async (assert) => {
    // Three walls per storey: the first of each in the system Stomme (tests/fixtures/ifc-fixture groups).
    const text = fixtures.ifcText({ walls: 3, groups: true }).replace("'V11'", "'=A1-UAA001'").replace("'V12'", "'= A1-UAA002'").replace("'V13'", "'=A1-UAA001'").replace("'V21'", "'X99'").replace("'V22'", "'=A1-'");
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    let model = null;
    try {
      const shell = await D.require('app').start(root);
      model = await importer.run(new File([text], 'beteckningar.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Beteckningshuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'designations');
      assert.ok(card.textContent.includes(t('designations.title')), 'the card\'s title');
      /** @type {HTMLElement} */ (card.querySelector('[data-designations-run] button') || card.querySelector('[data-designations-run]')).click();
      const findings = await waitFor(() => card.querySelector('[data-designations-findings]'), 8000, 'the result');
      assert.equal(findings.getAttribute('data-designations-findings'), '3', findings.textContent);
      assert.ok(card.querySelector('[data-designation-invalid]') && card.querySelector('[data-designation-duplicate="=A1-UAA001"]'), 'the wrong form and the double');
      const system = card.querySelector('[data-designation-system="Stomme"]');
      assert.ok(system && system.getAttribute('data-missing') === '1' && system.textContent.includes('Vägg 2.1'), 'Stomme with its member without one: ' + (system && system.textContent));
      assert.ok(card.querySelector('[data-designation="=A1-UAA002"]'), 'the designation without spaces in the list');
      assert.equal(card.querySelector('[data-designations-other]').getAttribute('data-designations-other'), '4', 'X99, V23 and the slab\'s B1 and the door\'s D1 are Tags of another kind');
      // PLAN 9 c: Stomme's member without one has X99, which is kept; for all building elements V22's wrong form gets a proposal.
      assert.equal(card.querySelector('[data-designations-suggest]').getAttribute('data-designations-suggest'), '0', 'no proposal for the systems\' elements');
      assert.equal(card.querySelector('[data-designations-kept]').getAttribute('data-designations-kept'), '1', 'X99 kept');
      const scope = /** @type {any} */ (card.querySelector('[data-designations-scope]'));
      scope.value = 'all'; scope.dispatchEvent(new Event('change'));
      const one = await waitFor(() => card.querySelector('[data-designations-suggest="1"]'), 3000, 'a proposal');
      const prop = one.querySelector('[data-designation-proposal]');
      assert.ok(prop && /-W001$/.test(prop.getAttribute('data-designation-proposal')) && prop.textContent.includes('Vägg 2.2'), 'V22 as a wall: ' + (prop && prop.textContent));
      const recipes = D.require('data/recipes');
      const real = recipes.apply;
      const applied = [];
      recipes.apply = async (id, step, params) => { applied.push({ id, step, params }); return { ok: true }; };
      try {
        /** @type {HTMLElement} */ (one.querySelector('[data-designations-write] button') || one.querySelector('[data-designations-write]')).click();
        await waitFor(() => card.querySelector('[data-designations-written="1"]'), 8000, 'written');
      } finally { recipes.apply = real; }
      assert.equal(applied.length, 1, 'one change set');
      assert.ok(applied[0].id === model.id && applied[0].step === 'ifc_changeset', 'as a step of the model');
      const changes = JSON.parse(applied[0].params.changes);
      assert.ok(changes.length === 1 && changes[0].tool === 'set_reference_designation' && changes[0].designations[0].designation === prop.getAttribute('data-designation-proposal'), JSON.stringify(changes));
      assert.equal(JSON.parse(applied[0].params.provenance).card, 'designations', 'with where it came from');
      return 'ok';
    } finally { if (model) await datasets.remove(model.id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }, 60000);

  test('designations: a model without systems is offered designations for all its elements at once', async (assert) => {
    const real = designations.read;
    designations.read = async (/** @type {string} */ id) => ({ ...(await real(id)), systems: [] });
    const model = await importer.run(new File([fixtures.ifcText({ walls: 2 })], 'utan-system.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Utan system');
    const card = D.require('ui/kinds/designations-card').card({ ui: { button: D.require('ui/basic').button } }, model);
    document.body.appendChild(card);
    try {
      const run = card.querySelector('[data-designations-run]');
      /** @type {HTMLElement} */ (run.querySelector('button') || run).click();
      const scope = /** @type {any} */ (await waitFor(() => card.querySelector('[data-designations-scope]'), 8000, 'the scope'));
      assert.equal(scope.value, 'all');
      return 'ok';
    } finally { designations.read = real; card.remove(); await D.require('data/datasets').remove(model.id); }
  });

  test('designations: Python writes two designations in the walls\' Tag and clears a third', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const { bridge } = D.require('data/python-bridge');
    const ifcOps = D.require('data/ifc-ops');
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Beteckningsprov');
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const walls = (await datasets.query(meta.id)).filter((r) => r[2] === 'IfcWall').map((r) => Number(r[0]));
      assert.ok(walls.length >= 3, 'the fixture\'s walls');
      const cs = writeTools.create(meta.id);
      assert.ok(writeTools.call(cs, 'set_reference_designation', { designations: [{ id: walls[0], designation: '=A1-UAA001' }, { id: walls[1], designation: '=A1-UAA001' }, { id: walls[2], designation: null }] }).ok);
      const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
      assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
      const text = typeof res.bytes === 'string' ? res.bytes : new TextDecoder().decode(res.bytes);
      const tagOf = (id) => { const line = text.split('\n').find((x) => x.startsWith('#' + id + '=')); return line ? line : ''; };
      assert.ok(tagOf(walls[0]).includes("'=A1-UAA001'") && tagOf(walls[1]).includes("'=A1-UAA001'"), 'the designations in the Tag');
      assert.ok(!/'V\d+'/.test(tagOf(walls[2])), 'the third Tag cleared: ' + tagOf(walls[2]));
      assert.ok(JSON.stringify(res.report).includes('more than one'), 'the double is noted: ' + JSON.stringify(res.report.notes || res.report));
      return 'ok';
    } finally { await datasets.remove(meta.id); }
  }, 900000);
})();
