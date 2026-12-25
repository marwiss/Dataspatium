// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Egenskapsmallar under Modellera (ui/bearbeta/pset-template-panel): the form makes the step define_pset_template as the
 * write tools take it and refuses what they would (Pset_ and Qto_ with the same advice, no name, no property); data/ifc-step reads
 * a model's own templates from its STEP text without Python, and the panel lists them and takes one into the form; Ändra in the
 * inspector marks the model's own templates and offers their properties typed; with the real Pyodide (`?python=1` or cached
 * components) a template previewed and read back is offered for the walls it applies to, and not where it does not apply. Own test
 * data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const writeTools = D.require('ai/write-tools');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const catalog = D.require('engines/python/catalog');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
  const ensureAi = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
  /** A model with a project library and two templates of its own, one enumerated, one for doors that are gates. */
  const TEMPLATED = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    "FILE_NAME('mallar.ifc','2026-12-18T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Mallprov',$,$,$,$,$,$);",
    "#2=IFCPROJECTLIBRARY('1YvctVUKr0kugbFTf53O9L',$,'Projektets bibliotek',$,$,$,$,$,$);",
    "#3=IFCRELDECLARES('2YvctVUKr0kugbFTf53O9L',$,$,$,#1,(#2));",
    "#10=IFCPROPERTYENUMERATION('SE-Prov-1_Stadning.Stadklass',(IFCLABEL('A'),IFCLABEL('B'),IFCLABEL('C')),$);",
    "#11=IFCSIMPLEPROPERTYTEMPLATE('3YvctVUKr0kugbFTf53O9L',$,'Stadklass',$,.P_ENUMERATEDVALUE.,'IfcLabel',$,#10,$,$,$,$);",
    "#12=IFCSIMPLEPROPERTYTEMPLATE('0ZvctVUKr0kugbFTf53O9L',$,'BesokPerVecka','Hur ofta',.P_SINGLEVALUE.,'IfcInteger',$,$,$,$,$,$);",
    "#13=IFCPROPERTYSETTEMPLATE('1ZvctVUKr0kugbFTf53O9L',$,'SE-Prov-1_Stadning','Rummens st\\X2\\00E4\\X0\\dning',.PSET_OCCURRENCEDRIVEN.,'IfcSpace',(#11,#12));",
    "#14=IFCSIMPLEPROPERTYTEMPLATE('2ZvctVUKr0kugbFTf53O9L',$,'Bredd',$,.P_SINGLEVALUE.,'IfcLengthMeasure',$,$,$,$,$,$);",
    "#15=IFCPROPERTYSETTEMPLATE('3ZvctVUKr0kugbFTf53O9L',$,'SE-Prov-1_Grind',$,.PSET_TYPEDRIVENOVERRIDE.,'IfcDoor/GATE,IfcWall',(#14));",
    "#16=IFCRELDECLARES('0avctVUKr0kugbFTf53O9L',$,$,$,#2,(#13,#15));",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';

  test('pset templates: templates of a template file go into the project library as steps, and what cannot come along is said (P-110)', async (assert) => {
    await ensureAi();
    const t = D.require('ui/i18n').t;
    const cs = writeTools.create('template-fetch');
    const text = TEMPLATED.replace("#14=", ["#20=IFCSIMPLEPROPERTYTEMPLATE('2AvctVUKr0kugbFTf53O9L',$,'Tider',$,.P_LISTVALUE.,'IfcLabel',$,$,$,$,$,$);",
      "#21=IFCPROPERTYSETTEMPLATE('2BvctVUKr0kugbFTf53O9L',$,'Pset_WallCommon',$,.PSET_TYPEDRIVENOVERRIDE.,'IfcWall',(#12));",
      "#22=IFCPROPERTYSETTEMPLATE('2CvctVUKr0kugbFTf53O9L',$,'SE-Prov-1_Tider',$,.PSET_OCCURRENCEDRIVEN.,'IfcSpace',(#12,#20,#99));",
      "#23=IFCPROPERTYSETTEMPLATE('2DvctVUKr0kugbFTf53O9L',$,'SE-Prov-1_Bara_lista',$,.PSET_OCCURRENCEDRIVEN.,'IfcSpace',(#20));", '#14='].join('\n'));
    let edited = null;
    const fetcher = D.require('ui/bearbeta/template-fetch').create({ own: () => ['se-prov-1_grind'], add: (name, args) => writeTools.call(cs, name, args), edit: (x) => { edited = x; } });
    document.body.appendChild(fetcher.el);
    try {
      await fetcher.take(new File([text], 'mallfil.ifc'));
      assert.equal(fetcher.state.error, '', 'read');
      assert.deepEqual(fetcher.state.offers.map((x) => [x.name, x.refused, x.notes]), [
        ['Pset_WallCommon', t('templatefetch.standard'), []],
        ['SE-Prov-1_Bara_lista', t('templatefetch.empty'), []],
        ['SE-Prov-1_Grind', '', [t('templatefetch.exists')]],
        ['SE-Prov-1_Stadning', '', []],
        ['SE-Prov-1_Tider', '', [t('templatefetch.left', { n: 2 })]]], 'what each gives');
      const box = /** @type {any} */ (fetcher.el.querySelector('[data-template-fetch-item="SE-Prov-1_Grind"]'));
      box.checked = false; box.dispatchEvent(new Event('change'));
      /** @type {any} */ (fetcher.el.querySelector('[data-template-fetch-edit="SE-Prov-1_Stadning"]')).click();
      assert.equal(edited && edited.name, 'SE-Prov-1_Stadning', 'one can be opened in the form instead');
      /** @type {any} */ (fetcher.el.querySelector('[data-template-fetch-add]')).click();
      assert.deepEqual(cs.ops.map((op) => [op.tool, op.name, op.applicable_entity, op.template_type, op.properties]), [
        ['define_pset_template', 'SE-Prov-1_Stadning', ['IfcSpace'], 'PSET_OCCURRENCEDRIVEN', [{ name: 'Stadklass', description: null, measure: 'IfcLabel', values: ['A', 'B', 'C'] }, { name: 'BesokPerVecka', description: 'Hur ofta', measure: 'IfcInteger', values: null }]],
        ['define_pset_template', 'SE-Prov-1_Tider', ['IfcSpace'], 'PSET_OCCURRENCEDRIVEN', [{ name: 'BesokPerVecka', description: 'Hur ofta', measure: 'IfcInteger', values: null }]]], 'the chosen as steps');
      assert.equal(fetcher.el.querySelector('[data-template-fetch-note]').textContent, t('templatefetch.added', { n: 2 }));
      await fetcher.take(new File(['ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n'], 'tom.ifc'));
      assert.equal(fetcher.el.querySelector('[data-template-fetch-error]').textContent, t('templatefetch.none', { name: 'tom.ifc' }), 'a file without templates');
    } finally { fetcher.el.remove(); }
  });

  test('pset templates: what a template file gave and is not fetched waits for the panel drawn next (P-1250)', async (assert) => {
    await ensureAi(); const unsaved = D.require('ui/bearbeta/unsaved'); const id = 'mallar-kvar'; const cs = writeTools.create('template-kept');
    const make = () => D.require('ui/bearbeta/template-fetch').create({ datasetId: () => id, own: () => [], add: (name, args) => writeTools.call(cs, name, args), edit() {} });
    unsaved.drop(id, 'template-fetch');
    try {
      const first = make(); await first.take(new File([TEMPLATED], 'mallfil.ifc')); const names = first.state.offers.map((x) => x.name); assert.ok(names.length > 1);
      first.state.chosen.delete(0); unsaved.collect(id);
      const next = make(); assert.deepEqual([next.state.from, next.state.offers.map((x) => x.name), Array.from(next.state.chosen), next.el.open], ['mallfil.ifc', names, names.map((_x, i) => i).slice(1), true]);
      next.fetchChosen(); assert.equal(cs.ops.length, names.length - 1); unsaved.collect(id); assert.ok(!unsaved.waits(id, 'template-fetch'), 'fetched: nothing waits');
    } finally { unsaved.drop(id, 'template-fetch'); }
    return 'ok';
  });

  test('pset templates: the form makes define_pset_template as the write tools take it, and refuses Pset_, Qto_, no name and no property', async (assert) => {
    await ensureAi();
    const t = D.require('ui/i18n').t;
    const panelMod = D.require('ui/bearbeta/pset-template-panel');
    const cs = writeTools.create('template-form');
    const panel = panelMod.create({ add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(panel.el);
    const q = (sel) => panel.el.querySelector(sel);
    const make = () => q('[data-pset-template-make]').click();
    const error = () => { const x = q('[data-pset-template-error]'); return x ? x.textContent : ''; };
    try {
      assert.ok(!q('[data-pset-template-reload]'), 'without a model nothing to read again');
      make();
      assert.equal(error(), t('model.psettemplate.noname'), 'a set needs a name');
      for (const name of ['Pset_Stadning', 'qto_Stadning']) {
        set(q('[data-pset-template-name]'), name);
        make();
        assert.equal(error(), t('model.psettemplate.reserved'), name + ' is buildingSMART\'s');
      }
      set(q('[data-pset-template-name]'), 'SE-Prov-1_Stadning');
      make();
      assert.equal(error(), t('model.psettemplate.noprop'), 'a template needs a property');
      set(q('[data-pset-template-prop-description="0"]'), 'Utan namn');
      make();
      assert.equal(error(), t('model.psettemplate.propname'), 'a property needs a name');
      assert.equal(cs.ops.length, 0, 'nothing refused was added');
      set(q('[data-pset-template-prop-name="0"]'), 'Stadklass');
      set(q('[data-pset-template-prop-description="0"]'), '');
      set(q('[data-pset-template-prop-values="0"]'), 'A, B ,C');
      q('[data-pset-template-prop-add]').click();
      set(q('[data-pset-template-prop-name="1"]'), 'BesokPerVecka');
      set(q('[data-pset-template-prop-description="1"]'), 'Hur ofta');
      set(q('[data-pset-template-prop-measure="1"]'), 'IfcInteger');
      assert.ok(q('[data-pset-template-prop-values="0"]') && !q('[data-pset-template-prop-values="1"]'), 'Värden only for a text (IfcLabel)');
      q('[data-pset-template-prop-add]').click();
      q('[data-pset-template-prop-remove="2"]').click();
      assert.ok(!q('[data-pset-template-prop="2"]'), 'a row taken away');
      set(q('[data-pset-template-description]'), 'Rummens städning');
      set(q('[data-pset-template-type]'), 'occurrence');
      set(q('[data-pset-template-class]'), 'IfcSpace, IfcDoor/GATE');
      make();
      assert.equal(error(), '', 'taken');
      assert.equal(JSON.stringify(cs.ops[0]), JSON.stringify({ tool: 'define_pset_template', name: 'SE-Prov-1_Stadning', description: 'Rummens städning', applicable_entity: ['IfcSpace', 'IfcDoor/GATE'], template_type: 'PSET_OCCURRENCEDRIVEN', library: null,
        properties: [{ name: 'Stadklass', description: null, measure: 'IfcLabel', values: ['A', 'B', 'C'] }, { name: 'BesokPerVecka', description: 'Hur ofta', measure: 'IfcInteger', values: null }] }), 'the step: ' + JSON.stringify(cs.ops[0]));
      assert.equal(q('[data-pset-template-note]').textContent, t('model.psettemplate.added', { name: 'SE-Prov-1_Stadning' }), 'told it is in Ändringar, without advice for a name of the guidance\'s form');
      assert.equal(/** @type {any} */ (q('[data-pset-template-name]')).value, '', 'the form is empty again');
      // Empty Klass applies to every object; the default is a type an occurrence may override. A name off the guidance gets advice.
      set(q('[data-pset-template-name]'), 'Städning');
      set(q('[data-pset-template-prop-name="0"]'), 'Klass');
      make();
      const op = cs.ops[1];
      assert.ok(op && op.applicable_entity === null && op.template_type === 'PSET_TYPEDRIVENOVERRIDE' && op.properties[0].measure === 'IfcLabel' && op.properties[0].values === null, JSON.stringify(op));
      assert.ok(q('[data-pset-template-note]').textContent.includes(t('model.psettemplate.advice')), 'the naming advice in the app\'s language');
      // What the write tools refuse is shown as they say it.
      const refusing = panelMod.create({ add: () => ({ error: 'refused here' }) });
      set(refusing.el.querySelector('[data-pset-template-name]'), 'SE-Prov-1_X');
      set(refusing.el.querySelector('[data-pset-template-prop-name="0"]'), 'A');
      refusing.el.querySelector('[data-pset-template-make]').click();
      assert.equal(refusing.el.querySelector('[data-pset-template-error]').textContent, 'refused here');
      // Every button has a tip.
      for (const b of panel.el.querySelectorAll('dm-button')) assert.ok(/** @type {any} */ (b).tipText, 'a tip on ' + (b.getAttribute('label') || b.outerHTML.slice(0, 80)));
      assert.equal(panel.el.querySelectorAll('dm-button[variant="primary"]').length, 0, 'no primary button in the panel');
    } finally { panel.el.remove(); }
    return 'ok';
  });

  test('pset templates: data/ifc-step reads a model\'s own templates from its STEP text, and the panel lists them and takes one into the form', async (assert) => {
    await ensureAi();
    const read = await D.require('data/ifc-step').templates(new TextEncoder().encode(TEMPLATED));
    assert.equal(JSON.stringify(read.templates), JSON.stringify([
      { guid: '3ZvctVUKr0kugbFTf53O9L', name: 'SE-Prov-1_Grind', description: null, templateType: 'PSET_TYPEDRIVENOVERRIDE', applicable: ['IfcDoor/GATE', 'IfcWall'], properties: [{ name: 'Bredd', description: null, measure: 'IfcLengthMeasure', values: null }] },
      { guid: '1ZvctVUKr0kugbFTf53O9L', name: 'SE-Prov-1_Stadning', description: 'Rummens städning', templateType: 'PSET_OCCURRENCEDRIVEN', applicable: ['IfcSpace'],
        properties: [{ name: 'Stadklass', description: null, measure: 'IfcLabel', values: ['A', 'B', 'C'] }, { name: 'BesokPerVecka', description: 'Hur ofta', measure: 'IfcInteger', values: null }] }]), 'the templates: ' + JSON.stringify(read.templates));
    const meta = await importer.run(new File([TEMPLATED], 'mallar.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Mallprov');
    created.push(meta.id);
    const panel = D.require('ui/bearbeta/pset-template-panel').create({ datasetId: () => meta.id, add: () => ({ ok: true }) });
    document.body.appendChild(panel.el);
    const q = (sel) => panel.el.querySelector(sel);
    try {
      await waitFor(() => !panel.state.loading && q('[data-pset-template-list]'), 10000, 'the templates listed');
      assert.equal(q('[data-pset-template-list]').getAttribute('data-pset-template-list'), '2', 'two templates');
      q('[data-pset-template-edit="SE-Prov-1_Stadning"]').click();
      assert.equal(/** @type {any} */ (q('[data-pset-template-name]')).value, 'SE-Prov-1_Stadning', 'its name in the form');
      assert.equal(/** @type {any} */ (q('[data-pset-template-type]')).value, 'occurrence', 'Gäller förekomst');
      assert.equal(/** @type {any} */ (q('[data-pset-template-class]')).value, 'IfcSpace');
      assert.equal(/** @type {any} */ (q('[data-pset-template-prop-values="0"]')).value, 'A, B, C', 'the values');
      assert.equal(/** @type {any} */ (q('[data-pset-template-prop-measure="1"]')).value, 'IfcInteger', 'the measure');
      const got = D.require('ui/bearbeta/pset-template-panel').argsOf(panel.state.form);
      assert.ok(got.args && got.args.name === 'SE-Prov-1_Stadning' && got.args.properties.length === 2 && got.args.template_type === 'PSET_OCCURRENCEDRIVEN', 'the same template again: ' + JSON.stringify(got));
      // Typed and not added: the next panel of the model has it, and says when the model's template is another one than it began with (P-1193).
      const unsaved = D.require('ui/bearbeta/unsaved'); panel.state.form.description = 'Min egen'; unsaved.collect(meta.id);
      const make = () => D.require('ui/bearbeta/pset-template-panel').create({ datasetId: () => meta.id, add: () => ({ ok: true }) });
      const next = make(); const changed = () => next.el.querySelector('[data-pset-template-changed]');
      assert.equal(next.state.form.description, 'Min egen'); await waitFor(() => !next.state.loading, 10000, 'read again'); assert.equal(changed(), null, 'the model\'s is as it was');
      next.state.templates[1].properties[0].values = ['A', 'B']; next.render(); assert.ok(changed(), 'changed in the model'); assert.equal(next.state.form.description, 'Min egen', 'what was typed stands');
      changed().querySelector('dm-button button, dm-button').click(); assert.equal(next.state.form.props[0].values, 'A, B'); assert.equal(changed(), null);
      unsaved.collect(meta.id); assert.ok(!unsaved.waits(meta.id, 'pset-template'), 'nothing typed since');
    } finally { panel.el.remove(); D.require('ui/bearbeta/unsaved').drop(meta.id, 'pset-template'); }
    return 'ok';
  }, 30000);

  test('pset templates: Modellera opens Egenskapsmallar, and Ändra marks the model\'s own templates and offers their properties typed', async (assert) => {
    await ensureAi();
    const t = D.require('ui/i18n').t;
    const tools = D.require('ui/bearbeta/model-tools');
    const cs = writeTools.create('template-bar');
    const view = { setTool() {}, setSketch() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [], add: (name, args) => writeTools.call(cs, name, args) });
    document.body.appendChild(bar.el);
    try {
      const toggle = bar.el.querySelector('[data-model-tools-templates-toggle]');
      assert.ok(toggle && /** @type {any} */ (toggle).tipText === t('model.psettemplate.open.tip'), 'the toggle with its tip');
      /** @type {any} */ (toggle).click();
      assert.ok(bar.el.querySelector('[data-pset-template-panel]'), 'Egenskapsmallar opens');
      /** @type {any} */ (bar.el.querySelector('[data-model-tools-templates-toggle]')).click();
      assert.ok(!bar.el.querySelector('[data-pset-template-panel]'), 'and closes');
    } finally { bar.destroy(); bar.el.remove(); }
    // Ändra: Python is stubbed with what _ifc_edit_file gives of a wall and one template of the model's own.
    const ifcOps = D.require('data/ifc-ops');
    const real = ifcOps.editInfoOf;
    ifcOps.editInfoOf = async (_datasetId, id) => ({ parameters: { id, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7, type: null }, types: [],
      templates: [{ name: 'Pset_WallCommon', properties: [{ name: 'FireRating', kind: 'text' }] },
        { name: 'SE-Prov-1_Grind', own: true, properties: [{ name: 'Klass', kind: 'enum', measure: 'IfcLabel', values: ['A', 'B'] }, { name: 'Bredd', kind: 'number', measure: 'IfcLengthMeasure', values: null }] }] });
    const steps = [];
    const ed = D.require('ui/bearbeta/element-edit').create({ datasetId: 'x', element: { id: 7, typ: 'IfcWall', namn: 'V1' }, add: (name, args) => { steps.push([name, args]); return { ok: true }; }, onDone: () => {} });
    try {
      await waitFor(() => !ed.state.loading, 5000, 'the editor read');
      const pset = /** @type {any} */ (ed.el.querySelector('[data-element-edit-pset]'));
      const option = pset.options.find((o) => o.value === 'SE-Prov-1_Grind');
      assert.equal(option && option.label, t('element.edit.pset.template', { name: 'SE-Prov-1_Grind' }), 'marked as the model\'s own');
      assert.equal(pset.options.find((o) => o.value === 'Pset_WallCommon').label, 'Pset_WallCommon', 'IfcOpenShell\'s as before');
      set(pset, 'SE-Prov-1_Grind');
      set(ed.el.querySelector('[data-element-edit-prop]'), 'Klass');
      const value = /** @type {any} */ (ed.el.querySelector('[data-element-edit-value]'));
      assert.equal(value.getAttribute('data-element-edit-value'), 'enum', 'a choice of the values');
      assert.deepEqual(value.options.map((o) => o.value), ['', 'A', 'B']);
      set(ed.el.querySelector('[data-element-edit-prop]'), 'Bredd');
      assert.equal(ed.el.querySelector('[data-element-edit-value]').getAttribute('data-element-edit-value'), 'number', 'a number for a length');
      ed.state.value = '0,9';
      assert.equal(await ed.apply(), 1);
      assert.equal(JSON.stringify(steps[0]), JSON.stringify(['set_properties', { ids: [7], pset: 'SE-Prov-1_Grind', properties: [{ name: 'Bredd', value: 0.9 }] }]), 'the value as a number');
    } finally { ifcOps.editInfoOf = real; ed.destroy(); }
    return 'ok';
  }, 30000);

  test('pset templates: Python offers a template previewed and read back for the walls it applies to, typed, and not for a slab (python=1)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    await ensureAi();
    const { bridge } = D.require('data/python-bridge');
    const ifcOps = D.require('data/ifc-ops');
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Mallmodell');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const panel = D.require('ui/bearbeta/pset-template-panel').create({ add: (name, args) => writeTools.call(cs, name, args) });
    set(panel.el.querySelector('[data-pset-template-name]'), 'SE-Prov-1_Underhall');
    set(panel.el.querySelector('[data-pset-template-class]'), 'IfcWall');
    set(panel.el.querySelector('[data-pset-template-prop-name="0"]'), 'Skick');
    set(panel.el.querySelector('[data-pset-template-prop-values="0"]'), 'Bra, Daligt');
    panel.el.querySelector('[data-pset-template-prop-add]').click();
    set(panel.el.querySelector('[data-pset-template-prop-name="1"]'), 'Intervall');
    set(panel.el.querySelector('[data-pset-template-prop-measure="1"]'), 'IfcInteger');
    panel.el.querySelector('[data-pset-template-make]').click();
    assert.equal(cs.ops.length, 1, 'the step: ' + (panel.el.querySelector('[data-pset-template-error]') || { textContent: '' }).textContent);
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal((res.report.findings || []).filter((f) => f.level === 'error').length, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const after = await importer.run(new File([res.bytes], 'mallmodell.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Mallmodell efter');
    created.push(after.id);
    const handle = await datasets.ensureOpen(after.id);
    const one = async (sql) => Number((await handle.engine.exec(sql))[0].values[0][0]);
    const wallId = await one("select id from data where typ like 'IfcWall%' order by id limit 1");
    const read = await D.require('data/ifc-step').templates((await D.require('data/model').original(after.id)).bytes);
    assert.ok(read.templates.some((x) => x.name === 'SE-Prov-1_Underhall' && x.applicable.join() === 'IfcWall'), 'read without Python: ' + JSON.stringify(read.templates));
    const info = await ifcOps.editInfoOf(after.id, wallId);
    const own = info.templates.find((x) => x.name === 'SE-Prov-1_Underhall');
    assert.ok(own && own.own === true, 'the wall is offered the template, marked own: ' + JSON.stringify(info.templates.map((x) => x.name)));
    assert.equal(JSON.stringify(own.properties.map((p) => [p.name, p.kind, p.measure, p.values])), JSON.stringify([['Skick', 'enum', 'IfcLabel', ['Bra', 'Daligt']], ['Intervall', 'number', 'IfcInteger', null]]), 'typed by the template');
    const slabId = await one("select id from data where typ like 'IfcSlab%' order by id limit 1");
    const other = await ifcOps.editInfoOf(after.id, slabId);
    assert.ok(!other.templates.some((x) => x.name === 'SE-Prov-1_Underhall'), 'not offered where it does not apply');
    return 'ok';
  }, 900000);

  test('pset templates: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
