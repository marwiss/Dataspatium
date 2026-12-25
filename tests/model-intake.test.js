// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for how an IFC file is taken in (P-92, P-93; data/model-intake, ui/import/model-intake-form): with the wheel stubbed, the
 * default makes an IFC2X3 file IFC4 with the original attached and the safe repairs as one undoable step, a choice takes the file as
 * it is, someone else's model gets neither, and a Python that does not start never stops an import. With the real Pyodide the
 * upgrade keeps every GlobalId and STEP id and says what went.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const recipes = D.require('data/recipes');
  const importer = D.require('io/import');
  const intake = D.require('data/model-intake');
  const files = D.require('data/dataset-files');
  const model = D.require('data/model');
  const kinds = D.require('data/kinds');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  /** A small IFC2X3 file: a window with a style, a stair flight, a space with a boundary that names no element, a space program. */
  const OLD = ["ISO-10303-21;", 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');", "FILE_NAME('gammal.ifc','2010-01-01T00:00:00',(''),(''),'','Testprogram','');",
    "FILE_SCHEMA(('IFC2X3'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPERSON($,'Testare',$,$,$,$,$,$);", "#2=IFCORGANIZATION($,'Testbolaget',$,$,$);", '#3=IFCPERSONANDORGANIZATION(#1,#2,$);', "#4=IFCAPPLICATION(#2,'1','Testprogram','TP');",
    '#5=IFCOWNERHISTORY(#3,#4,$,.ADDED.,$,$,$,1262304000);', '#6=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#7=IFCUNITASSIGNMENT((#6));', '#8=IFCCARTESIANPOINT((0.,0.,0.));',
    '#9=IFCAXIS2PLACEMENT3D(#8,$,$);', "#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);", "#12=IFCPROJECT('0Gammal000000000000001',#5,'Gammal',$,$,$,$,(#10),#7);",
    "#20=IFCSITE('0Gammal000000000000002',#5,'Tomt',$,$,#21,$,$,.ELEMENT.,$,$,$,$,$);", '#21=IFCLOCALPLACEMENT($,#9);', "#22=IFCBUILDING('0Gammal000000000000003',#5,'Hus',$,$,#23,$,$,.ELEMENT.,$,$,$);",
    '#23=IFCLOCALPLACEMENT(#21,#9);', "#24=IFCBUILDINGSTOREY('0Gammal000000000000004',#5,'Plan 1',$,$,#25,$,$,.ELEMENT.,0.);", '#25=IFCLOCALPLACEMENT(#23,#9);',
    "#26=IFCRELAGGREGATES('0Gammal000000000000005',#5,$,$,#12,(#20));", "#27=IFCRELAGGREGATES('0Gammal000000000000006',#5,$,$,#20,(#22));", "#28=IFCRELAGGREGATES('0Gammal000000000000007',#5,$,$,#22,(#24));",
    "#30=IFCWINDOW('0Gammal000000000000010',#5,'F\\X2\\00F6\\X0\\nster',$,$,#31,$,$,1.2,1.);", '#31=IFCLOCALPLACEMENT(#25,#9);',
    "#32=IFCWINDOWSTYLE('0Gammal000000000000011',#5,'Karm',$,$,$,$,$,.WOOD.,.SINGLE_PANEL.,.F.,.F.);", "#33=IFCRELDEFINESBYTYPE('0Gammal000000000000012',#5,$,$,(#30),#32);",
    "#34=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Gammal000000000000013',#5,$,$,(#30,#116),#24);", "#40=IFCSPACE('0Gammal000000000000020',#5,'Rum',$,$,#42,$,$,.ELEMENT.,.INTERNAL.,$);",
    "#41=IFCRELAGGREGATES('0Gammal000000000000021',#5,$,$,#24,(#40));", '#42=IFCLOCALPLACEMENT(#25,#9);', "#43=IFCRELSPACEBOUNDARY('0Gammal000000000000022',#5,$,$,#40,$,$,.VIRTUAL.,.INTERNAL.);",
    "#105=IFCCALENDARDATE(2,3,2010);", "#108=IFCCLASSIFICATION('BSAB','96',#105,'BSAB 96');", "#109=IFCCLASSIFICATIONREFERENCE($,'27.B','Bjälklag',#108);".replace('ä', '\\X2\\00E4\\X0\\'),
    "#110=IFCRELASSOCIATESCLASSIFICATION('0Gammal000000000000103',#5,$,$,(#30),#109);", "#114=IFCSPACEPROGRAM('0Gammal000000000000106',#5,'Rumsprogram',$,$,'RP1',30.,20.,$,25.);",
    "#115=IFCRELASSIGNSTOCONTROL('0Gammal000000000000107',#5,$,$,(#40),$,#114);", "#116=IFCSTAIRFLIGHT('0Gammal000000000000108',#5,'Lopp',$,$,#31,$,$,12,11,0.17,0.25);",
    'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  const file = (text, name) => new File([text], name, { type: 'application/octet-stream' });
  const UPGRADED = { from: 'IFC2X3', schema: 'IFC4', instances: 30, mapped: { 'IfcWindowStyle > IfcWindowType': 1 }, dropped: { IfcSpaceProgram: 1 }, lost: { 'IfcWindowStyle.ConstructionType': 1 }, unset: {}, guids: { before: 20, after: 19, missing: ['0Gammal000000000000106'] } };
  const TIDY = { tool: 'tidy_owner_history', args: { anonymise: false, confirm: true } };
  /** Runs `work` with the wheel's functions replaced; what they were called with is given to it. */
  async function stubbed(over, work) {
    const names = ['runIfcUpgrade', 'runIfcNativeReport', 'runIfcChangeset'];
    const real = names.map((n) => bridge[n]);
    const calls = [];
    const text = new TextEncoder().encode(fixtures.ifcText({ walls: 2, name: 'gammal.ifc' }));
    bridge.runIfcUpgrade = async (bytes, name) => { calls.push(['upgrade', name]); return { bytes: text.slice(), info: UPGRADED, log: [] }; };
    bridge.runIfcNativeReport = async () => { calls.push(['report']); return { steps: [{ tool: 'purge_unused', args: { confirm: true } }, { tool: 'set_classification', args: {} }, TIDY] }; };
    bridge.runIfcChangeset = async (changes) => { calls.push(['steps', changes]); return { bytes: text.slice(), info: { file: 'gammal.ifc', operations: changes.length, created: [], changed: [{ id: 1 }, { id: 2 }], deleted: [], findings: [], errors: 0 }, log: [] }; };
    Object.assign(bridge, over || {});
    try { return await work(calls); } finally { names.forEach((n, i) => { bridge[n] = real[i]; }); }
  }
  const take = async (text, name, choice) => { const meta = await importer.run(file(text, name), { format: 'model', intake: choice }, null, 'Intagsprov'); created.push(meta.id); return meta; };

  test('model intake: the default makes IFC2X3 IFC4 with the original attached, and the safe repairs one step that can be undone', async (assert) => {
    await stubbed(null, async (calls) => {
      const meta = await take(OLD, 'gammal.ifc', intake.defaults());
      assert.deepEqual(calls.map((c) => c[0]), ['upgrade', 'report', 'steps']);
      assert.deepEqual(calls[2][1].map((s) => s.tool), ['tidy_owner_history'], 'neither the guess (a class out of text) nor the purge of types');
      assert.equal(meta.intake.upgraded.guids.after, 19);
      assert.deepEqual(meta.intake.repaired, { steps: 1, created: 0, changed: 2, deleted: 0 });
      const kept = await files.list(meta.id);
      assert.ok(kept.some((f) => f.kind === 'bilaga' && f.name === 'gammal.ifc2x3.ifc'), 'the original beside it: ' + JSON.stringify(kept.map((f) => f.name)));
      const own = await model.original(meta.id);
      assert.ok(new TextDecoder().decode(own.bytes).includes("FILE_SCHEMA(('IFC4'))"), 'the model is IFC4');
      const now = await datasets.get(meta.id);
      assert.equal(now.model.converted.from, 'ifc2x3', 'the facts say so also after the repairs');
      assert.ok(kinds.facts(now).some((f) => f && String(f.value).includes('gammal.ifc')), 'and Hantera shows it');
      assert.equal(recipes.undoLabel(meta.id) !== '', true);
      await recipes.undo(meta.id);
      assert.ok(!recipes.canUndo(meta.id), 'the repairs were one step');
      const lines = D.require('ui/import/model-intake-form').lines(meta.intake).map((l) => l.text);
      assert.ok(lines.some((l) => l.includes('0Gammal000000000000106')), 'the object without a class in IFC4 is named: ' + lines.join(' | '));
    });
    return 'ok';
  }, 30000);

  test('model intake: the choice takes the file as it is, and someone else\'s model gets neither repairs nor IFC4', async (assert) => {
    await stubbed(null, async (calls) => {
      const asIs = await take(OLD, 'gammal.ifc', { other: false, repair: false, upgrade: false });
      assert.equal(asIs.model.schema, 'IFC2X3');
      const other = await take(OLD, 'gammal.ifc', { other: true, repair: true, upgrade: true });
      assert.equal(other.model.schema, 'IFC2X3');
      assert.equal(calls.length, 0, 'Python is never asked');
      assert.equal((await datasets.get(other.id)).source.owner, 'other', 'whose it is, is kept');
      assert.ok(!recipes.canUndo(other.id));
      const plain = await importer.run(file(OLD, 'gammal.ifc'), { format: 'model' }, null, 'Utan val');
      created.push(plain.id);
      assert.ok(!plain.intake && plain.model.schema === 'IFC2X3', 'a flow or a command without the choices takes the file as it is');
    });
    return 'ok';
  }, 30000);

  test('model intake: elements that share a GlobalId are told of, and get their own on the press (G451)', async (assert) => {
    const twice = OLD.replace('0Gammal000000000000108', '0Gammal000000000000010'); const form = D.require('ui/import/model-intake-form'); const said = (m) => form.lines(m.intake).map((l) => l.text);
    await stubbed({ runIfcNativeReport: async () => ({ steps: [] }) }, async (calls) => {
      const meta = await take(twice, 'dubbla.ifc', { other: false, repair: true, upgrade: false });
      assert.deepEqual(meta.intake.shared, { n: 2, names: ['Fönster', 'Lopp'] });
      assert.ok(said(meta).some((x) => x.includes('Fönster, Lopp')) && !said(meta).includes(D.t('intake.done.clean')), said(meta).join(' | '));
      const el = form.result(meta, { check() {} }); assert.ok(el.querySelector('[data-intake-now="guids"]'), 'the way to mend it');
      await intake.now(meta, meta.intake, 'guids');
      assert.deepEqual(calls.filter((c) => c[0] === 'steps').map((c) => c[1].map((s) => s.tool)), [['renew_guids']]);
      assert.ok(!meta.intake.shared && said(meta).includes(D.t('intake.guids.done')), said(meta).join(' | '));
      const other = await take(twice, 'dubbla.ifc', { other: true, repair: true, upgrade: true });
      assert.equal(other.intake.shared.n, 2); assert.equal(form.result(other, { check() {} }).querySelector('[data-intake-now]'), null, 'another\'s model is only told of');
      assert.equal((await take(OLD, 'gammal.ifc', { other: true })).intake.shared, null);
    });
    return 'ok';
  }, 30000);

  test('model intake: a Python that does not start leaves the file as it is, and the result says why', async (assert) => {
    const no = async () => { throw new Error('ingen Python'); };
    await stubbed({ runIfcUpgrade: no, runIfcNativeReport: no }, async () => {
      const meta = await take(OLD, 'gammal.ifc', intake.defaults());
      assert.equal(meta.model.schema, 'IFC2X3');
      assert.deepEqual(meta.intake.failed.map((f) => f.step), ['upgrade', 'repair']);
      const lines = D.require('ui/import/model-intake-form').lines(meta.intake);
      assert.ok(lines.length === 2 && lines.every((l) => l.kind === 'warn' && l.text.includes('ingen Python')));
    });
    return 'ok';
  }, 30000);

  test('model intake: without Python on the device nothing is asked at the import; the steps wait in the result, and are made on the press', async (assert) => {
    const consent = /** @type {any} */ (D.require('platform/consent')); const form = D.require('ui/import/model-intake-form');
    const cat = /** @type {any} */ (catalog); const real = [consent.state, cat.cachedPackages, bridge.state]; const holder = document.createElement('div');
    consent.state = async () => null; cat.cachedPackages = async () => false; bridge.state = 'idle'; document.body.appendChild(holder);
    try {
      let refuse = true;
      const report = async () => { if (refuse) throw new consent.ConsentError('components', 'denied'); return { steps: [TIDY] }; };
      await stubbed({ runIfcNativeReport: report }, async (calls) => {
        const meta = await take(OLD, 'gammal.ifc', intake.defaults());
        assert.equal(calls.length, 0, 'nothing asked for'); assert.equal(meta.model.schema, 'IFC2X3');
        assert.deepEqual([meta.intake.waiting, meta.intake.failed], [['upgrade', 'repair'], []]);
        const made = [];
        // Repairs that only wait are said beside the list in Kontrollera, not as a warning at the import (P-2397).
        const first = form.result(meta, { check: () => {} }); assert.ok(!first.querySelector('[data-intake-now="repair"]') && first.querySelector('[data-intake-now="upgrade"]') && !first.textContent.includes(D.t('intake.waiting.repair')), first.textContent);
        const beside = form.repairsLeft(meta, () => {}); assert.ok(beside && beside.querySelector('[data-intake-now="repair"]') && !beside.querySelector('[data-intake-now="upgrade"], [data-intake-check]'), 'offered in Kontrollera');
        // Refused at the question: said, with the button that asks again.
        await intake.now(meta, meta.intake, 'repair');
        assert.equal(meta.intake.failed.length, 1);
        const again = form.result(meta, { check: () => {} }); holder.appendChild(again);
        assert.ok(again.querySelector('[data-consent-way="components"]') && again.querySelector('[data-intake-now="upgrade"]'), 'the way on from the refusal');
        refuse = false;
        await intake.now(meta, meta.intake, 'repair');
        assert.equal(meta.intake.repaired.steps, 1); assert.deepEqual([meta.intake.waiting, meta.intake.failed], [['upgrade'], []]); assert.equal(form.repairsLeft(meta, () => {}), null, 'nothing left to offer');
        holder.replaceChildren(form.result(meta, { check: () => {}, made: (m) => made.push(m) }));
        /** @type {any} */ (holder.querySelector('[data-intake-now="upgrade"] button')).click();
        for (let i = 0; i < 400 && !made.length; i++) await new Promise((r) => setTimeout(r, 25));
        assert.equal(made.length, 1, 'the model in IFC4 beside it'); created.push(made[0].id);
        assert.ok(made[0].name.endsWith('(IFC4)') && holder.textContent.includes(made[0].name));
        assert.ok(!holder.querySelector('[data-intake-now]') && await datasets.get(meta.id), 'nothing waits, and the one taken in is kept');
      });
    } finally { [consent.state, cat.cachedPackages, bridge.state] = real; holder.remove(); }
    return 'ok';
  }, 60000);

  test('model intake: Inhämta offers the choices with both on, and the result shows what was done', async (assert) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } };
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      await stubbed(null, async (calls) => {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root);
        shell.activate('inhamta');
        const zone = await waitFor(() => root.querySelector('dm-dropzone'), 3000, 'the drop zone');
        zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file(OLD, 'intagsval.ifc')] }, bubbles: true }));
        await waitFor(() => root.querySelector('[data-model-intake="own"]'), 10000, 'the choices');
        const sw = (key) => /** @type {any} */ (root.querySelector(`[data-intake="${key}"]`));
        assert.ok(sw('repair').checked && sw('upgrade').checked, 'both on');
        assert.equal(!!root.querySelector('[data-intake-part]'), D.require('ui/import/model-part').hosts(shell.store.get().datasets).length > 0, 'a part of a model, where there is one (P-89)');
        const owner = /** @type {any} */ (root.querySelector('[data-model-intake] dm-select'));
        owner.value = 'other'; owner.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => root.querySelector('[data-model-intake="other"]'), 3000, 'someone else\'s');
        assert.ok(!sw('repair') && !sw('upgrade'), 'only checked');
        const back = /** @type {any} */ (root.querySelector('[data-model-intake] dm-select'));
        back.value = 'own'; back.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => sw('repair'), 3000, 'my own again');
        const go = await waitFor(() => Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('common.import')), 5000, 'Import');
        /** @type {HTMLElement} */ (go.querySelector('button')).click();
        const result = await waitFor(() => root.querySelector('[data-intake-result]'), 20000, 'the result');
        assert.deepEqual(calls.map((c) => c[0]), ['upgrade', 'report', 'steps']);
        assert.ok(result.textContent.includes(t('intake.upgrade.lost')) && result.querySelector('[data-intake-check]'), 'what was lost, and the way to the checks');
        const made = await waitFor(() => shell.store.get().datasets.find((d) => d.model && /^(intagsval|gammal)\.ifc$/.test(d.model.file) && !created.includes(d.id)), 3000, 'the model');
        created.push(made.id);
      });
    } finally { root.remove(); }
    return 'ok';
  }, 60000);

  test('model intake: Python turns the file into IFC4 with every GlobalId and STEP id, and says what went', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const { bytes, info } = await intake.upgrade(new TextEncoder().encode(OLD), 'gammal.ifc');
    const text = new TextDecoder().decode(bytes);
    assert.ok(text.includes("FILE_SCHEMA(('IFC4'))"), text.slice(0, 400));
    assert.deepEqual(info.mapped, { 'IfcWindowStyle > IfcWindowType': 1 });
    assert.deepEqual(info.dropped, { IfcSpaceProgram: 1, IfcRelAssignsToControl: 1 });
    assert.deepEqual(info.lost, { 'IfcWindowStyle.ConstructionType': 1 });
    assert.deepEqual(info.unset, { 'IfcRelSpaceBoundary.RelatedBuildingElement': 1 });
    assert.ok(/#5=IFCOWNERHISTORY\(#3,#4,\$,\.ADDED\.,1262304000,\$,\$,1262304000\)/.test(text) && info.filled['IfcOwnerHistory.LastModifiedDate'] === 1, 'what was added has the date IFC4 asks for (P-2520): ' + JSON.stringify(info.filled));
    assert.deepEqual(info.guids.missing, ['0Gammal000000000000106', '0Gammal000000000000107']);
    assert.ok(/#32=IFCWINDOWTYPE\('0Gammal000000000000011',.*\.WINDOW\.,\.SINGLE_PANEL\./.test(text), 'the style is a type with its partitioning');
    assert.ok(/#30=IFCWINDOW\('0Gammal000000000000010'/.test(text), 'the window under its own ids');
    assert.ok(/#108=IFCCLASSIFICATION\('BSAB','96','2010-03-02'/.test(text), 'the date as text');
    assert.ok(/#116=IFCSTAIRFLIGHT\(.*,12,11,0\.17,0\.25/.test(text), 'the risers under their new name');
    const whole = await take(OLD, 'gammal.ifc', intake.defaults());
    assert.equal(whole.model.schema, 'IFC4', JSON.stringify(whole.intake));
    assert.deepEqual(whole.intake.failed, []);
    return 'ok';
  }, 900000);

  test('model intake: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
