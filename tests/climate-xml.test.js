// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The climate declaration as Boverket's XML file (P-2544, analysis/climate-xml): only what is known is written, as whole numbers in the
 * schema's fields and order, what is missing is told, and the file is saved from the basis for the declaration. WHOLE below was held against
 * Boverket's own schema of June 2026 on 2026-12-25; the schema itself is not in the repository. Made-up models and values only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const say = D.require('ui/i18n').t;

  const row = (/** @type {any} */ o) => Object.assign({ category: 'grund', label: 'M', mass: 100, specific: null, transport: null, resource: { name: 'Fabriksbetong', category: 'Betong', group: '6' }, gwp: { a1a3: 1000.4, a4: 10, a5: 5, total: 0 } }, o);
  const ROWS = [row({}), row({ mass: 50, resource: { name: 'Armering', category: 'Stål och andra metaller', group: '8' }, specific: { a1a3: 1, a5: true }, transport: {} }), row({ mass: 33, resource: { name: 'Aluminiumprofil', category: 'Stål och andra metaller', group: '8' } }),
    row({ mass: 20, resource: { name: 'Cellplast', category: 'Isolering & "folie"', group: '7' } }), row({ mass: 5, resource: null, label: 'Okänt <\u0001x>', gwp: null }), row({ category: 'barande', mass: null, gwp: null }), row({ category: 'skarm' }), row({ category: 'ingar_inte', mass: 9000 })];
  const WHOLE = ['<?xml version="1.0" encoding="UTF-8"?>', '<klimatdeklaration>', '  <byggnad>', '    <kontorBTA>800</kontorBTA>', '    <handelBTA>300</handelBTA>', '    <vaningsplanOvanMark>3</vaningsplanOvanMark>', '    <garageArea>75</garageArea>',
    '    <barandekonstruktionGrundlaggningBetong>48</barandekonstruktionGrundlaggningBetong>', '    <barandekonstruktionGrundlaggningStal>24</barandekonstruktionGrundlaggningStal>', '    <barandekonstruktionGrundlaggningTra>0</barandekonstruktionGrundlaggningTra>',
    '    <barandekonstruktionGrundlaggningOvrigt1Procent>16</barandekonstruktionGrundlaggningOvrigt1Procent>', '    <barandekonstruktionGrundlaggningOvrigt2Procent>12</barandekonstruktionGrundlaggningOvrigt2Procent>',
    '    <barandekonstruktionGrundlaggningOvrigt1Konstruktionsdel>Aluminiumprofil</barandekonstruktionGrundlaggningOvrigt1Konstruktionsdel>',
    '    <barandekonstruktionGrundlaggningOvrigt2Konstruktionsdel>Isolering &amp; &quot;folie&quot;, Okänt &lt;x&gt;</barandekonstruktionGrundlaggningOvrigt2Konstruktionsdel>', '  </byggnad>', '  <klimat>',
    '    <barandekonstruktionsdelarGrundlaggningGK>3001</barandekonstruktionsdelarGrundlaggningGK>', '    <barandekonstruktionsdelarGrundlaggningSK>1000</barandekonstruktionsdelarGrundlaggningSK>', '    <klimatskarmGK>1000</klimatskarmGK>', '    <klimatskarmSK>0</klimatskarmSK>',
    '    <a4TransportGK>40</a4TransportGK>', '    <a4TransportSK>10</a4TransportSK>', '    <a5ByggspillGK>20</a5ByggspillGK>', '    <a5ByggspillSK>5</a5ByggspillSK>', '    <energiPaverkan>400</energiPaverkan>',
    '    <upprakningAvBeraknadKlimatpaverkan>6346</upprakningAvBeraknadKlimatpaverkan>', '    <tackningsgrad>80</tackningsgrad>', '  </klimat>', '</klimatdeklaration>', ''].join('\n');
  function made(/** @type {any} */ entered, /** @type {any} */ o) {
    const form = D.require('analysis/climate-form'); const xml = D.require('analysis/climate-xml'); const e = form.clean(entered); const { rows = ROWS, area = 1200.4, energy = 400 } = o || {};
    return xml.build({ rows, entered: e, area, figures: form.figures({ rows: rows.filter((/** @type {any} */ r) => r.category !== 'ingar_inte'), energy, area, entered: e }), energy: { rows: energy === null ? [] : [1, 2], counted: energy === null ? 0 : 1 } });
  }

  test('climate XML: the figures and details in the schema\'s fields and order, whole numbers, and every text escaped (P-2544)', (t) => {
    const xml = D.require('analysis/climate-xml'); const got = made({ coverage: 80, uses: ['handel', 'kontor'], areas: { kontor: 800, handel: 300, smahus: 5 }, storeys: 3, garage: 75 });
    t.equal(xml.write(got.values), WHOLE); t.deepEqual(xml.check(WHOLE), []); t.equal(got.written, 22);
    t.ok(got.notes.includes(say('climate.form.usearea.sum', { sum: D.require('ui/i18n').formatNumber(1100), area: D.require('ui/i18n').formatNumber(1200) })) && got.notes.includes(say('climate.xml.note.energy', { n: '1' })) && got.notes.length === 3, 'the uses are not the whole, an energy row and a material row lack: ' + got.notes.join(' | '));
    t.deepEqual([got.uplift, made({ uses: ['kontor'] }).uplift], [{ total: 6346, products: 5077, more: 1269, coverage: 80 }, null], 'both the sum and the increase, for the person to see'); t.deepEqual([got.left.map((x) => x.id), got.empty.length], [['a13.barande', 'weight.barande', 'a13.inner'], 6], 'what the model lacks is told, and no zero stands for it');
    t.deepEqual([xml.COUNT, Object.keys(xml.textsOf(got.values)).length], [46, 2]);
    t.equal(made({ uses: ['kontor'], areas: { kontor: 1 } }).values.kontorBTA, 1200, 'one use has the whole gross area');
  });

  test('climate XML: nothing known gives no figure, and a file that is not the schema\'s is told (P-2544)', (t) => {
    const xml = D.require('analysis/climate-xml'); const none = made({}, { rows: [], area: null, energy: null });
    t.deepEqual([none.values, none.written, none.notes], [{}, 0, []]); const ids = none.left.map((x) => x.id);
    t.deepEqual(ids, ['uses', 'storeys', 'a13.grund', 'weight.grund', 'a13.barande', 'weight.barande', 'a13.skarm', 'a13.inner', 'a4', 'a5', 'energy', 'coverage', 'uplifted']); t.ok(!/climate\./.test(JSON.stringify(none)), JSON.stringify(none));
    t.deepEqual(xml.check(xml.write({})), [], 'the two groups are there though empty'); t.deepEqual(made({ uses: ['kontor', 'handel'], areas: { handel: 0 } }).left[0].id, 'usearea.kontor', 'a use without its area');
    t.ok(!('upprakningAvBeraknadKlimatpaverkan' in made({ coverage: 49 }).values), 'no uplift by a coverage the form refuses');
    t.deepEqual(xml.check('<klimatdeklaration><byggnad><kontorBTA>1.5</kontorBTA><okand>1</okand></byggnad><klimat/></klimatdeklaration>'), ['kontorBTA', 'okand']); t.deepEqual([xml.check('<a><klimat/></a>'), xml.check('<a>')], [['a', 'klimat'], ['xml']]);
    t.deepEqual([xml.percents([1, 1, 1]), xml.percents([0, 5])], [[34, 33, 33], [0, 100]], 'whole per cent that are 100 together');
    // A database without A4 and an unknown weight: left out, not nought.
    const old = made({}, { rows: [row({ gwp: { a1a3: 7, a4: null, a5: null, total: 7 }, mass: null })] }); t.deepEqual([old.values.a4TransportGK, old.values.barandekonstruktionGrundlaggningBetong, old.values.barandekonstruktionsdelarGrundlaggningGK], [undefined, undefined, 7]);
  });

  test('climate XML: the tool takes the area of each use, tells what is missing and saves the file for the person (P-2544)', async (t) => {
    const s = small.start({ name: 'klimatxml.ifc' }); const w = s.add(`IFCSLAB('${s.G()}',$,'Platta',$,$,#${s.place()},#${s.box(5, 5, 0.2)},$,.BASESLAB.)`); s.contain(s.storeys[0], [w]);
    s.quantities([w], 'Qto_SlabBaseQuantities', { NetVolume: ['VOLUME', 5] }); s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,(#${w}),#${s.add("IFCMATERIAL('Betong',$,'concrete')")})`);
    const KEYS = ['klimat:databas', 'klimat:byggplats']; const had = await Promise.all(KEYS.map((k) => idb.getSetting(k, null)));
    await idb.setSetting('klimat:databas', { version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [{ id: '1', name: 'Fabriksbetong, prov', nameEn: 'Concrete, test', synonyms: '', unit: 'kg', density: 2400, areal: null, waste: 1, category: 'Betong', group: '6', a1a3: { typical: 0.1, conservative: 0.1 }, a4: 0.01, a5: 0.01, transport: [] }], energy: [] });
    const ds = await D.require('io/import').run(s.file(), { format: 'model' }, null, 'XML-huset'); await D.require('analysis/climate-declaration').setSite(ds.id, { area: 200, areaFrom: 'person' });
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); const at = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    const wait = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 1000; i++) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('no ' + what); };
    const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click(); const set = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const files = D.require('platform/files'); const download = files.download; const saves = /** @type {any[]} */ ([]);
    try {
      files.download = (/** @type {any} */ blob, /** @type {any} */ name) => { saves.push([name, blob]); };
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await wait(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); shell.activate('analysera'); await wait(() => at('[data-climate-result="summary"]'), 'the summary');
      set(await wait(() => at('[data-climate-view]'), 'the view'), 'form'); await wait(() => at('[data-climate-result="form"]'), 'the details');
      at('[data-climate-use="kontor"]').click(); t.ok(!at('[data-climate-use-area]'), 'one use has the whole area, and nothing is asked'); at('[data-climate-use="handel"]').click();
      set(await wait(() => at('[data-climate-use-area="kontor"]'), 'the area of each use'), '120'); set(at('[data-climate-use-area="handel"]'), '60'); t.ok(at('[data-climate-use-sum]').classList.contains('dm-warn') && /180/.test(at('[data-climate-use-sum]').textContent), 'not the whole: ' + at('[data-climate-use-sum]').textContent);
      set(at('[data-climate-use-area="handel"]'), '80'); t.ok(!at('[data-climate-use-sum]').classList.contains('dm-warn'));
      await wait(async () => { const f = (await D.require('analysis/climate-declaration').site(ds.id)).form; return f.uses.length === 2 && f.areas.handel === 80 && f.areas.kontor === 120; }, 'the areas kept');
      set(at('[data-climate-view]'), 'declaration'); press(await wait(() => at('[data-climate-result="declaration"]') && at('[data-climate-xml-save]'), 'the button'));
      let box = await wait(() => document.querySelector('dialog[open] [data-climate-xml]'), 'what the file gets'); t.ok(!/climate\./.test(box.textContent) && box.textContent.includes(say('climate.form.coverage')), box.textContent);
      t.ok(!box.querySelector('[data-climate-xml-uplift]'), 'no coverage, no uplift');
      const action = (/** @type {string} */ label) => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')).find((b) => /** @type {any} */ (b).getAttribute('label') === label || b.textContent === label));
      press(action(say('climate.xml.save'))); const [name, blob] = await wait(() => saves[0], 'the file'); t.ok(/\.xml$/.test(name), name); const text = await blob.text();
      t.deepEqual(D.require('analysis/climate-xml').check(text), []); t.ok(['<kontorBTA>120<', '<handelBTA>80<', '<barandekonstruktionsdelarGrundlaggningGK>1200<', '<barandekonstruktionGrundlaggningBetong>100<', '<a4TransportGK>120<'].every((x) => text.includes(x)) && !/tackningsgrad|klimatskarm|innervaggar|energi/.test(text), text);
      await wait(() => !document.querySelector('dialog[open]'), 'the dialog away'); press(at('[data-climate-xml-save]')); box = await wait(() => document.querySelector('dialog[open] [data-climate-xml]'), 'the dialog again'); press(action(say('climate.xml.fill'))); await wait(() => at('[data-climate-result="form"]'), 'the details to fill in');
      await D.require('analysis/climate-declaration').setSite(ds.id, { form: Object.assign({}, (await D.require('analysis/climate-declaration').site(ds.id)).form, { coverage: 80 }) }); set(at('[data-climate-view]'), 'declaration'); press(await wait(() => at('[data-climate-result="declaration"]') && at('[data-climate-xml-save]'), 'the button again'));
      const both = await wait(() => document.querySelector('dialog[open] [data-climate-xml-uplift]'), 'the uplift'); t.equal(both.getAttribute('data-climate-xml-uplift'), '1800'); t.ok(both.textContent.includes(say('climate.xml.uplift.why', { more: '360' })), both.textContent);
    } finally {
      files.download = download; for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); root.remove(); await datasets.remove(ds.id, { quiet: true });
      for (let i = 0; i < KEYS.length; i++) if (had[i] === null) await idb.deleteSetting(KEYS[i]); else await idb.setSetting(KEYS[i], had[i]);
    }
  }, 120000);
})();
