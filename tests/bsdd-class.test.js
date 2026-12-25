// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of bSDD in Ändra (P-926, P-927, P-928): the dictionaries of a model, a class and its properties as steps (data/bsdd-class), and
 * the parts of the editor for one element and for the marked (ui/bearbeta/class-bsdd). bSDD's answers are the fixture's; nothing goes to
 * the network, and nothing is asked before a press.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixture = D.require('tests/fixtures/bsdd-service');
  const { BASE, HUS, NOR, OLD, IFC, CCI, WALL, NORWALL, ID, TEMPLATE, INFO, asked, made } = fixture;
  const load = () => new Promise((resolve, reject) => D.ensure(['ai'], () => resolve(true)).catch(reject));
  const rulesOf = () => D.require('data/bsdd-class');
  const api = () => D.require('api/bsdd');
  /** With the stub in the service's place, and one of the app's languages. */
  async function served(fn, lang) {
    const i18n = D.require('ui/i18n'); const was = i18n.language();
    api().setBase(BASE); asked.length = 0; fixture.state.status = 200;
    if (lang && lang !== was) { await i18n.loadLanguage(lang); i18n.setLanguage(lang); }
    try { return await fn(); } finally { if (lang && lang !== was) i18n.setLanguage(was); api().setBase(null); fixture.state.status = 200; }
  }

  test('bsdd in Ändra: a dictionary the model has is chosen, the one kept out never is in any edition, and the language is the app\'s where there is one', async (assert) => {
    await load();
    const rules = rulesOf(); const idb = D.require('platform/storage/idb');
    const tree = { systems: [{ name: 'Hus', edition: '1.0', uri: HUS + '/' }, { name: 'BSAB 96', edition: null, uri: null }, { name: 'CCI Construction', edition: '1.0', uri: CCI }], classes: [{ system: 1, uri: NOR + '/class/N9' }] };
    assert.deepEqual(rules.modelDictionaries(tree).map((d) => [d.uri, d.name]), [[HUS, 'Hus'], [CCI, 'CCI Construction'], [NOR, 'BSAB 96']], 'by the systems\' addresses and the classes\'');
    const ids = ['bsdd-prov-1'];
    try {
      const first = await rules.chosen({ id: ids[0], tree, ds: null });
      assert.ok(first.some((d) => d.uri === HUS && d.own) && first.some((d) => d.uri === IFC && !d.own) && !first.some((d) => d.uri === CCI), JSON.stringify(first));
      await rules.choose(ids[0], [{ uri: OLD, name: 'Gammal' }, { uri: ID + 'molio/cciconstruction/2.0', name: 'CCI' }]);
      assert.deepEqual((await rules.chosen({ id: ids[0], tree })).map((d) => d.uri).sort(), [HUS, NOR, OLD].sort(), 'the person\'s choice, with the model\'s own');
    } finally { await idb.setSetting('bsdd:model:' + ids[0], null); }
    const hus = { languages: ['EN', 'sv-SE'], language: 'EN' };
    assert.deepEqual([rules.languageOf(hus, 'sv'), rules.languageOf(hus, 'en'), rules.languageOf(hus, 'fi'), rules.languageOf({ languages: ['no-NO'], language: 'EN' }, 'nn')].map((x) => [x.code, x.tag]), [['sv-SE', 'sv-SE'], ['', 'EN'], ['', 'EN'], ['no-NO', 'no-NO']]);
    assert.deepEqual([rules.ifcNames('IfcWallStandardCase', 'SOLIDWALL'), rules.ifcNames('IfcWallType', 'NOTDEFINED')], [['IfcWall', 'IfcWallSOLIDWALL', 'IfcWallStandardCase'], ['IfcWall', 'IfcWallType']]);
  });

  test('bsdd in Ändra: a property goes in the set bSDD names by IFC\'s template or by bSDD\'s own type and unit, one that cannot is named with the reason, and its value is tried', async (assert) => {
    await load();
    const rules = rulesOf();
    const list = await served(async () => (await api().propertiesOf(WALL)).properties);
    const thing = { templates: [TEMPLATE], held: ['Annan_Mall'], blocked: (_s, n) => n === 'IsExternal' };
    const plan = (code, where = thing) => rules.planOf(list.find((p) => p.code === code), where);
    assert.deepEqual(list.map((p) => plan(p.code).why), ['', '', 'app', '', '', '', 'noset', 'notclass', 'attribute', 'quantity', 'kind']);
    assert.deepEqual([plan('FireRating').field.kind, plan('FireRating').field.values, plan('FireRating').name], ['enum', ['EI30', 'EI60'], 'FireRating'], 'bSDD\'s allowed values on IFC\'s property, by its code');
    const stud = plan('StudDistance'); const p = list.find((x) => x.code === 'StudDistance');
    assert.deepEqual([stud.own, stud.field.unit, stud.field.measure, rules.valueOf(p, stud.field, '450'), rules.valueOf(p, stud.field, '700'), rules.valueOf(p, stud.field, 'x')], [true, 'mm', 'IfcLengthMeasure', { value: 0.45 }, { error: 'bounds' }, { error: 'number' }], 'typed in millimetres, written in metres');
    const mark = list.find((x) => x.code === 'Mark'); const layers = list.find((x) => x.code === 'Layers');
    assert.deepEqual([rules.valueOf(mark, plan('Mark').field, 'V12'), rules.valueOf(mark, plan('Mark').field, 'V'), rules.valueOf(layers, plan('Layers').field, '2,5'), rules.valueOf(layers, plan('Layers').field, '0'), rules.valueOf(layers, plan('Layers').field, '3')], [{ value: 'V12' }, { error: 'pattern' }, { error: 'integer' }, { error: 'bounds' }, { value: 3 }]);
    // Bounds in bSDD's unit against a value in the template's.
    const height = Object.assign({}, p, { name: 'Height', code: 'Height', propertySet: 'Pset_WallCommon', bounds: { maxInclusive: 3000 }, value: '2700' });
    const h = rules.planOf(height, thing);
    assert.deepEqual([h.field.unit, rules.valueOf(height, h.field, '2.9'), rules.valueOf(height, h.field, '3.1'), rules.givenValue(height, h.field)], ['m', { value: 2.9 }, { error: 'bounds' }, '2.7']);
    assert.deepEqual([rules.planOf(Object.assign({}, p, { propertySet: 'annan_mall' }), thing).why, rules.planOf(p, { templates: [], templated: false }).field.measure], ['notclass', null], 'a set of the model\'s own for another class, and one that can have no template');
    const steps = rules.propertySteps([{ target: { ids: [1, 2, 3] }, plan: stud, value: 0.45 }, { target: { ids: [1, 2, 3] }, plan: plan('Mark'), value: 'V1' }, { target: { materials: ['Betong'] }, plan: plan('Mark'), value: 'V2' }], 2);
    assert.deepEqual(steps.map((x) => [x.tool, x.args.ids || x.args.materials || x.args.name, (x.args.properties || []).map((q) => q.name)]), [['define_pset_template', 'Hus_Vagg', ['StudDistance']], ['set_properties', [1, 2], ['StudDistance', 'Mark']], ['set_properties', [3], ['StudDistance', 'Mark']], ['set_properties', ['Betong'], ['Mark']]]);
    assert.equal(steps[0].args.properties[0].measure, 'IfcLengthMeasure');
  });

  test('bsdd in Ändra: a measure beside length, area, volume and angle is written with its measure in the project\'s own unit (P-1012)', async (assert) => {
    await load();
    const rules = rulesOf();
    const units = rules.unitsIn([[{ kind: 'POWERUNIT', symbol: 'kW', factor: 1000 }, { kind: 'THERMODYNAMICTEMPERATUREUNIT', symbol: '°C', factor: null }, { kind: 'FORCEUNIT', symbol: 'lbf', factor: null }]]);
    const p = (over) => Object.assign({ name: 'X', code: 'X', propertySet: 'Hus_Vagg', dataType: 'Real', ifcType: '', unit: '', values: [], bounds: {}, description: '', valueKind: 'Single', value: '', pattern: '' }, over);
    const wrote = (over, v, thing = {}) => { const q = p(over); const { field } = rules.planOf(q, Object.assign({ templates: [], units }, thing)); return [field.measure, field.unit, rules.valueOf(q, field, v).value]; };
    assert.deepEqual([wrote({ unit: 'W' }, '500'), wrote({ unit: 'K' }, '293.15'), wrote({ unit: 'W/(m²·K)' }, '0,18'), wrote({ unit: 'g', ifcType: 'IfcMassMeasure' }, '1500'), wrote({ ifcType: 'IfcPressureMeasure' }, '50')],
      [['IfcPowerMeasure', 'W', 0.5], ['IfcThermodynamicTemperatureMeasure', 'K', 20], ['IfcThermalTransmittanceMeasure', 'W/(m²·K)', 0.18], ['IfcMassMeasure', 'g', 1.5], ['IfcPressureMeasure', 'Pa', 50]], 'in the project\'s unit, and in SI where it has none');
    assert.deepEqual([wrote({ unit: 'dB', ifcType: 'IfcSoundPowerLevelMeasure' }, '45'), wrote({ unit: 'dB' }, '45'), wrote({ unit: 'kN' }, '3'), wrote({ unit: 'W' }, '500', { units: undefined }), wrote({ unit: '%' }, '50')],
      [['IfcSoundPowerLevelMeasure', 'dB', 45], [null, 'dB', 45], [null, 'kN', 3], [null, 'W', 500], [null, '%', 50]], 'a bare number where the measure or the project\'s unit cannot be told');
    // Over several files: only one unit for all, and a template some of them have is left alone.
    const two = rules.unitsIn([[{ kind: 'POWERUNIT', symbol: 'kW', factor: 1000 }], []]);
    assert.deepEqual([wrote({ unit: 'W' }, '500', { units: two }), wrote({ unit: 'N' }, '3', { units: two }), wrote({ unit: 'mm' }, '450', { several: true }), wrote({ unit: 'mm' }, '450', { several: true, held: ['Hus_Vagg'], templates: [{ name: 'Hus_Vagg', properties: [] }] })],
      [[null, 'W', 500], ['IfcForceMeasure', 'N', 3], ['IfcLengthMeasure', 'mm', 0.45], [null, 'mm', 450]]);
    // A template's own unit against bSDD's: the bounds are turned, also a temperature's.
    const warm = p({ propertySet: 'Pset_A', unit: 'K', bounds: { maxInclusive: 300 } }); const plan = rules.planOf(warm, { templates: [{ name: 'Pset_A', properties: [{ name: 'X', kind: 'number', unit: '°C' }] }] });
    assert.deepEqual([rules.limitsOf(warm, plan.field).max, rules.valueOf(warm, plan.field, '30').error, rules.valueOf(warm, plan.field, '20').value], [26.85, 'bounds', 20]);
    // Files with different units: a value typed in the first one's is turned into the other's (P-1390).
    const fields = ['W', 'kW', 'fot'].map((unit) => rules.planOf(p({ propertySet: 'Pset_A', unit: 'W' }), { templates: [{ name: 'Pset_A', properties: [{ name: 'X', kind: 'number', unit }] }] }).field);
    assert.deepEqual(fields.map((f) => rules.valueOf(p({ propertySet: 'Pset_A', unit: 'W', bounds: { maxInclusive: 2000 } }), f, '750', fields[0])), [{ value: 750 }, { value: 0.75 }, { error: 'unit' }]);
    const fed = D.require('data/federation');
    assert.deepEqual(fed.inEach('add_classification', { system: 'Hus' }, new Set([0, 2])), [{ slot: 0, args: { system: 'Hus' } }, { slot: 2, args: { system: 'Hus' } }]);
    assert.equal(fed.inEach('set_properties', { ids: [1] }, [0, 1]), null, 'a step that names elements is split by them');
  });

  test('bsdd in Ändra: a dictionary goes into every file the marked lie in (P-1012)', async (assert) => {
    await load();
    const one = await made(); const two = await made(); const added = []; const root = document.body.appendChild(h('div', {}));
    try {
      await served(async () => {
        const part = D.require('ui/bearbeta/class-bsdd').create({ datasetId: one.id, several: [one.id, two.id], targets: () => [] });
        root.append(part.classEl); await part.start();
        assert.equal(part.state.error, ''); assert.ok(typeof part.state.units === 'function', 'the units of both files');
        press(await wait(() => part.classEl.querySelector('[data-bsdd-dictionaries]'), 'Ordböcker'));
        press(await wait(() => document.querySelector(`dialog [data-bsdd-system-add="${NOR}"]`), 'the dictionary offered'));
        const use = Array.from(document.querySelectorAll('dialog dm-button')).find((b) => b.getAttribute('label') === t('bsddclass.dictionaries.use')); press(/** @type {any} */ (use));
        await wait(() => part.classEl.querySelector('[data-bsdd-system]'), 'the dictionary going in'); added.push(...part.steps().steps);
      });
      assert.deepEqual(added.map((x) => [x.tool, x.args.dictionary_uri]), [['add_classification', NOR]]);
    } finally { root.remove(); for (const ds of [one, two]) await D.require('data/datasets').remove(ds.id); }
  }, 60000);

  const wait = async (fn, label) => { const end = Date.now() + 15000; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
  const choose = (el, value) => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event('change')); };
  const toggle = (el, on) => { /** @type {any} */ (el).checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const type = (el, value) => { /** @type {any} */ (el).value = value; el.dispatchEvent(new Event('input')); };

  test('bsdd in Ändra: bSDD is a library of Klassificering, a class is found a page at a time for the wall\'s IFC class, shown in Swedish with its licence, and written with its dictionary and the corresponding one', async (assert) => {
    await load();
    const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.editInfoOf; const ds = await made(); const added = [];
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(INFO));
    const root = document.body.appendChild(h('div', {}));
    try {
      await served(async () => {
        const ed = D.require('ui/bearbeta/element-edit').create({ datasetId: ds.id, element: { id: 6, typ: 'IfcWall', namn: 'V1' }, add: async (tool, args) => { added.push([tool, args]); return { ok: true }; }, onDone: () => {} });
        root.append(ed.el); const q = (sel) => ed.el.querySelector(sel);
        const lib = await wait(() => q('[data-element-edit-class-lib]'), 'the libraries');
        choose(lib, 'bsdd');
        assert.ok(!q('[data-element-edit-class-code]'), 'no fields for a class of one\'s own beside bSDD');
        const dict = await wait(() => q('[data-bsdd-dictionary]'), 'the class part');
        assert.ok(dict.options.some((o) => o.value === HUS) && !dict.options.some((o) => o.value === CCI || o.value === IFC), 'the model\'s dictionary is there without a choice, the one kept out and IFC are not');
        assert.equal(asked.length, 0, 'nothing is asked before a press');
        choose(dict, HUS);
        press(q('[data-bsdd-search]'));
        await wait(() => q('[data-bsdd-hit]'), 'the classes');
        const call = asked.find((u) => u.pathname.endsWith('/Dictionary/v1/Classes'));
        assert.deepEqual([call.searchParams.getAll('RelatedIfcEntities'), call.searchParams.get('languageCode'), call.searchParams.get('Offset')], [['IfcWall'], 'sv-SE', '0'], 'kept to the wall\'s class and in Swedish');
        assert.equal(q('[data-bsdd-count]').textContent, t('bsddclass.count', { n: '50', total: '60' }), 'how many there are is said');
        press(q('[data-bsdd-more]'));
        await wait(() => ed.el.querySelectorAll('[data-bsdd-hit]').length === 60, 'the rest');
        assert.ok(!q('[data-bsdd-more]'), 'and no more');
        press(q(`[data-bsdd-hit="${WALL}"]`));
        const card = await wait(() => q(`[data-bsdd-pick="${WALL}"]`), 'the class taken');
        assert.ok(card.textContent.includes('V1 Innervägg') && card.querySelector('[data-bsdd-definition]').textContent === 'En vägg inne i huset', 'in Swedish');
        assert.ok(card.querySelector('[data-bsdd-language]').textContent.includes(t('bsddclass.written', { name: 'V1 Inner wall' })), 'and what the file gets is said');
        const facts = card.querySelector('[data-bsdd-facts]');
        assert.ok(facts.textContent.includes('Husgruppen') && facts.querySelector('a').getAttribute('href') === 'https://creativecommons.org/licenses/by/4.0/', 'its publisher and licence before anything is written');
        toggle(card.querySelector('[data-bsdd-parents]'), true);
        // The corresponding class of another dictionary, only when that is chosen for the model.
        press(q('[data-bsdd-relate]'));
        await wait(() => q('[data-bsdd-related="0"]'), 'no dictionary chosen has a corresponding class');
        const part = ed.el.querySelector('[data-bsdd-class]');
        press(part.querySelector('[data-bsdd-dictionaries]'));
        const dialog = await wait(() => document.querySelector('dialog [data-bsdd-dictionaries-dialog]'), 'the dictionaries');
        const row = (uri) => dialog.querySelector(`[data-bsdd-row="${uri}"]`);
        await wait(() => row(NOR), 'the list');
        assert.ok(row(CCI).querySelector('[data-bsdd-locked]') && row(CCI).querySelector('[data-bsdd-use]').disabled, 'the one kept out is shown with the reason');
        assert.ok(row(HUS).querySelector('[data-bsdd-inmodel]') && row(HUS).querySelector('[data-bsdd-use]').checked && !row(HUS).querySelector('[data-bsdd-system-add]'), 'the model\'s own is chosen and not put in again');
        assert.ok(!row(OLD), 'an inactive one is not shown at once');
        toggle(dialog.querySelector('[data-bsdd-dictionaries-all]'), true);
        assert.ok(row(OLD).textContent.includes(t('bsddclass.status.inactive')), 'but on a choice');
        toggle(row(NOR).querySelector('[data-bsdd-use]'), true);
        press(row(OLD).querySelector('[data-bsdd-system-add]'));
        press(Array.from(dialog.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).find((b) => b.textContent.includes(t('bsddclass.dictionaries.use'))));
        await wait(() => q('[data-bsdd-dictionary]').options.some((o) => o.value === NOR), 'the choice');
        assert.ok(q(`[data-bsdd-system="${OLD}"]`), 'the one to put in is listed');
        const pick = ed.el.querySelector(`[data-bsdd-pick="${WALL}"]`);
        press(pick.querySelector('[data-bsdd-drop]'));
        assert.ok(!q('[data-bsdd-pick]'), 'a class let go');
        choose(q('[data-bsdd-dictionary]'), ''); type(q('[data-bsdd-query]'), 'wall');
        q('[data-bsdd-query]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        const hit = await wait(() => q(`[data-bsdd-hit="${WALL}"]`), 'over the chosen, by Enter');
        assert.ok(!q(`[data-bsdd-hit^="${CCI}"]`), 'nothing of the one kept out');
        press(hit); await wait(() => q('[data-bsdd-parents]'), 'the class again');
        toggle(q('[data-bsdd-parents]'), true);
        press(q('[data-bsdd-relate]'));
        press(await wait(() => q(`[data-bsdd-corresponding="${NORWALL}"]`), 'the corresponding class'));
        await wait(() => q(`[data-bsdd-pick="${NORWALL}"]`), 'both taken');
        const called = new Intl.DisplayNames(['sv'], { type: 'language' }); const said = q(`[data-bsdd-pick="${NORWALL}"] [data-bsdd-language]`).textContent;
        assert.ok(said.includes(t('bsddclass.language.other', { language: '', app: called.of('sv') }).split(':')[0]), `a dictionary without Swedish says so: "${said}", and the browser calls Swedish "${called.of('sv')}"`);
        assert.equal(await ed.apply(), 3);
        assert.deepEqual(added, [
          ['add_classification', { system: 'Gammal', edition: '1', source: 'Husgruppen', dictionary_uri: OLD }],
          ['set_classification', { ids: [6], system: 'Hus', edition: '1.0', source: 'Husgruppen', dictionary_uri: HUS, code: 'V1', name: 'Inner wall', uri: WALL, parents: [{ code: 'V', name: 'Walls', uri: HUS + '/class/V' }] }],
          ['set_classification', { ids: [6], system: 'Nor', edition: '2', source: 'Norgruppen', dictionary_uri: NOR, code: 'N9', name: 'Innervegg', uri: NORWALL }],
        ]);
        const cs = D.require('ai/write-tools').create('bsdd'); const writeTools = D.require('ai/write-tools');
        for (const [tool, args] of added) assert.ok(!writeTools.call(cs, tool, args).error, 'the change set takes it');
      }, 'sv');
    } finally { ifcOps.editInfoOf = real; root.remove(); await D.require('platform/storage/idb').setSetting('bsdd:model:' + ds.id, null); await D.require('data/datasets').remove(ds.id); }
  }, 60000);

  test('bsdd in Ändra: the properties of the class the wall has are ticked and filled in, one it has is kept unless asked, and a value outside the bounds stops it', async (assert) => {
    await load();
    const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.editInfoOf; const ds = await made(); const added = [];
    ifcOps.editInfoOf = async () => JSON.parse(JSON.stringify(INFO));
    const root = document.body.appendChild(h('div', {}));
    try {
      await served(async () => {
        const ed = D.require('ui/bearbeta/element-edit').create({ datasetId: ds.id, element: { id: 6, typ: 'IfcWall', namn: 'V1' }, add: async (tool, args) => { added.push([tool, args]); return { ok: true }; }, onDone: () => {} });
        root.append(ed.el); const q = (sel) => ed.el.querySelector(sel); const box = await wait(() => q('[data-bsdd-props]'), 'the part');
        box.open = true;
        const source = await wait(() => q('[data-bsdd-source]'), 'the sources');
        assert.deepEqual(source.options.map((o) => o.value), ['c:' + WALL, `c:${IFC}/class/IfcWall`, 'groups', 'text'], 'the class it has, by its address, first');
        assert.equal(asked.length, 0, 'nothing is asked before a press');
        press(q('[data-bsdd-props-go]'));
        const row = (name) => q(`[data-bsdd-prop-row="${name}"]`);
        await wait(() => row('FireRating'), 'the properties');
        assert.deepEqual(Array.from(ed.el.querySelectorAll('[data-bsdd-why]')).map((x) => x.getAttribute('data-bsdd-why')).sort(), ['app', 'attribute', 'kind', 'noset', 'notclass', 'quantity'], 'what cannot go in is said with the reason');
        assert.ok(row('LoadBearing').querySelector('[data-bsdd-prop]').disabled && row('LoadBearing').textContent.includes(t('bsddclass.has', { value: t('common.no') })), 'the value it has is shown and kept');
        assert.ok(row('StudDistance').querySelector('[data-bsdd-prop]').getAttribute('label').includes('Stud'), 'its name beside the code (G489)');
        toggle(row('FireRating').querySelector('[data-bsdd-prop]'), true);
        const fire = row('FireRating').querySelector('[data-bsdd-value]');
        assert.deepEqual([fire.options.map((o) => o.value), fire.value], [['', 'EI30', 'EI60'], 'EI60'], 'the allowed values as a list, the predefined one filled in');
        toggle(row('StudDistance').querySelector('[data-bsdd-prop]'), true);
        const stud = () => row('StudDistance').querySelector('[data-bsdd-value]');
        assert.ok(String(stud().getAttribute('label')).includes('mm') && row('StudDistance').textContent.includes('≥ 300, ≤ 600'), 'the unit and the bounds');
        type(stud(), '900');
        assert.equal(await ed.apply(), 0); assert.equal(added.length, 0, 'nothing goes in');
        assert.equal(q('[data-element-edit-error]').textContent, t('bsddclass.err.bounds', { name: 'StudDistance' }));
        type(stud(), '450');
        toggle(q('[data-bsdd-overwrite]'), true);
        toggle(row('LoadBearing').querySelector('[data-bsdd-prop]'), true);
        choose(row('LoadBearing').querySelector('[data-bsdd-value]'), 'true');
        toggle(q('[data-bsdd-ifconly]'), true);
        assert.ok(!row('StudDistance') && q('[data-bsdd-chosen="Hus_Vagg.StudDistance"]'), 'only IFC\'s own, and the one ticked is still listed');
        assert.equal(await ed.apply(), 3);
        assert.deepEqual(added.map(([tool, a]) => [tool, a.name || a.pset, a.properties.map((p) => [p.name, p.measure || p.value])]), [['define_pset_template', 'Hus_Vagg', [['StudDistance', 'IfcLengthMeasure']]], ['set_properties', 'Pset_WallCommon', [['FireRating', 'EI60'], ['LoadBearing', true]]], ['set_properties', 'Hus_Vagg', [['StudDistance', 0.45]]]]);
        const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('bsdd');
        for (const [tool, args] of added) { const out = writeTools.call(cs, tool, args); assert.ok(!out.error, String(out.error)); }
      });
    } finally { ifcOps.editInfoOf = real; root.remove(); await D.require('data/datasets').remove(ds.id); }
  }, 60000);

  test('bsdd in Ändra: a property found by a word, a group of properties, and what is said when bSDD is asked too often or does not answer the browser', async (assert) => {
    await load();
    const ds = await made();
    const part = () => D.require('ui/bearbeta/class-bsdd').create({ datasetId: ds.id, targets: () => [{ value: 'element', label: 'x', classes: [], groups: [{ cls: 'IfcWall', target: { ids: [6] }, templates: [TEMPLATE], current: () => [] }] }] });
    const root = document.body.appendChild(h('div', {}));
    try {
      await served(async () => {
        const one = part(); root.append(one.classEl, one.propsEl); await one.start();
        /** @type {any} */ (one.propsEl).open = true;
        const q = (sel) => root.querySelector(sel);
        choose(await wait(() => q('[data-bsdd-source]'), 'the sources'), 'text');
        type(q('[data-bsdd-word]'), 'fire'); press(q('[data-bsdd-props-go]'));
        press(await wait(() => q('[data-bsdd-item]'), 'the property found'));
        await wait(() => q('[data-bsdd-set="Pset_WallCommon"]'), 'the set of the wall');
        assert.ok(!q('[data-bsdd-set="Pset_SlabCommon"]') && q('[data-bsdd-why="notclass"]').textContent.includes('Pset_SlabCommon.FireRating'), 'not the slab\'s');
        choose(q('[data-bsdd-source]'), 'groups'); choose(q('[data-bsdd-props-dictionary]'), HUS); press(q('[data-bsdd-props-go]'));
        press(await wait(() => q(`[data-bsdd-item="${HUS}/class/G1"]`), 'the group'));
        await wait(() => q('[data-bsdd-prop-row="Mark"]'), 'its properties');
        const before = asked.length; choose(q('[data-bsdd-source]'), 'groups'); press(q('[data-bsdd-props-go]')); await wait(() => q('[data-bsdd-item]'), 'the group again');
        assert.equal(asked.length, before, 'what bSDD has answered is not asked again');
        fixture.state.status = 429; choose(q('[data-bsdd-dictionary]'), HUS); type(q('[data-bsdd-query]'), 'other'); press(q('[data-bsdd-search]'));
        assert.equal((await wait(() => q('[data-bsdd-class] [data-bsdd-error]'), 'the limit')).textContent, t('bsdd.err.limit'));
      });
      // The browser is let in by neither the service nor the bridge: one short line where the person pressed.
      const http = D.require('api/http'); const request = http.request;
      http.request = async () => { throw Object.assign(new Error('CORS'), { code: 'cors' }); };
      try {
        const two = part(); root.replaceChildren(two.classEl); await two.start();
        choose(root.querySelector('[data-bsdd-dictionary]'), HUS); press(root.querySelector('[data-bsdd-search]'));
        const line = await wait(() => root.querySelector('[data-bsdd-bridge]'), 'the line of the bridge');
        assert.ok(line.textContent.includes(t('bsddclass.bridge')) && line.querySelector('[data-bsdd-bridge-help]'), 'with its help');
      } finally { http.request = request; }
    } finally { root.remove(); await D.require('data/datasets').remove(ds.id); }
  }, 60000);

  test('bsdd in Ändra: the marked get the class in one step, and a property goes to those that lack it, by their classes', async (assert) => {
    await load();
    const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.templatesOf; const ds = await made(); const added = [];
    ifcOps.templatesOf = async (_id, ids) => ids.map((id) => (Number(id) === 8 ? [] : [TEMPLATE]));
    const root = document.body.appendChild(h('div', {}));
    try {
      await served(async () => {
        const b = D.require('ui/bearbeta/elements-batch').create({ datasetId: ds.id, elements: [{ id: 6, typ: 'IfcWall' }, { id: 7, typ: 'IfcWall' }, { id: 8, typ: 'IfcSlab' }], add: async (tool, args) => { added.push([tool, args]); return { ok: true }; }, onDone: () => {} });
        root.append(b.el); const q = (sel) => b.el.querySelector(sel);
        const cls = await wait(() => q('[data-model-batch-bsdd]'), 'the part'); cls.open = true;
        choose(await wait(() => q('[data-bsdd-dictionary]'), 'the dictionaries'), HUS); press(q('[data-bsdd-search]'));
        press(await wait(() => q(`[data-bsdd-hit="${WALL}"]`), 'the class'));
        const go = await wait(() => q('[data-bsdd-props-of]'), 'the class taken');
        press(go);  // its properties in the same go
        const row = (name) => q(`[data-bsdd-prop-row="${name}"]`);
        await wait(() => row('LoadBearing'), 'its properties');
        assert.ok(row('LoadBearing').textContent.includes(t('bsddclass.has.n', { n: 1, total: 3 })) && row('LoadBearing').textContent.includes(t('bsddclass.reach', { n: 2, total: 3 })), 'how many have it and how many it reaches');
        toggle(row('LoadBearing').querySelector('[data-bsdd-prop]'), true); choose(row('LoadBearing').querySelector('[data-bsdd-value]'), 'false');
        toggle(row('Mark').querySelector('[data-bsdd-prop]'), true); type(row('Mark').querySelector('[data-bsdd-value]'), 'V7');
        assert.equal(await b.apply(), 3);
        assert.deepEqual(added.map(([tool, a]) => [tool, a.ids, a.pset || a.system]), [['set_classification', [6, 7, 8], 'Hus'], ['set_properties', [6], 'Pset_WallCommon'], ['set_properties', [6, 7, 8], 'Hus_Vagg']]);
      });
    } finally { ifcOps.templatesOf = real; root.remove(); await D.require('data/datasets').remove(ds.id); }
  }, 60000);
  const h = D.require('ui/base').h;
})();
