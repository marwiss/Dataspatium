// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The two IDS files for reuse and demolition and for running and upkeep (P-223, B-482): listed in every country, each requirement with its source and day, only the
 * standard's own property sets, nothing asked twice, and a made-up model that has the facts told from one that lacks them, in IFC4 and in IFC4.3.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const g = (/** @type {number} */ n) => '0Ids' + String(n).padStart(18, '0');
  const REUSE = 'Dataspatium_Aterbruk.ids'; const CARE = 'Dataspatium_Forvaltning.ids';
  /** What asks for the same things already: the app's other files of the same kind. */
  const OTHERS = ['Dataspatium_Materialpass.ids', 'Dataspatium_Loggbok.ids', 'FI-Dataspatium_Rivningsmaterial.ids'];
  const load = () => D.ensure(['kontrollera', 'analysera', 'import']);

  /** A wall to be taken down and a boiler to be kept. @param {string} schema @param {{good?: boolean, without?: string, keep?: boolean}} [how] without: the one fact left out */
  function facts(schema, { good = true, without = '', keep = false } = {}) {
    const has = (/** @type {string} */ x) => good && without !== x; const lines = []; let n = 100;
    const set = (/** @type {number} */ on, /** @type {string} */ name, /** @type {string[][]} */ props) => {
      const ids = props.map(([key, type, value]) => { n++; lines.push(type === 'enum' ? `#${n}=IFCPROPERTYENUMERATEDVALUE('${key}',$,(IFCLABEL('${value}')),$);` : type === 'bounded' ? `#${n}=IFCPROPERTYBOUNDEDVALUE('${key}',$,$,IFCDURATION('${value}'),$,IFCDURATION('${value}'));` : `#${n}=IFCPROPERTYSINGLEVALUE('${key}',$,${type}('${value}'),$);`); return '#' + n; });
      if (!ids.length) return; n += 2; lines.push(`#${n - 1}=IFCPROPERTYSET('${g(n - 1)}',$,'${name}',$,(${ids.join(',')}));`, `#${n}=IFCRELDEFINESBYPROPERTIES('${g(n)}',$,$,$,(#${on}),#${n - 1});`);
    };
    set(7, 'Pset_WallCommon', [['Status', 'enum', keep ? 'EXISTING' : 'DEMOLISH']]);
    set(7, 'Pset_Condition', [...(has('condition') ? [['AssessmentCondition', 'IFCLABEL', 'Hel, inga sprickor']] : []), ...(has('assessed') ? [['AssessmentDate', 'IFCDATE', '2026-11-02']] : [])]);
    set(8, 'Pset_ServiceLife', has('life') ? [['ServiceLifeDuration', 'bounded', 'P20Y']] : []);
    set(8, 'Pset_Warranty', has('warranty') ? [['WarrantyStartDate', 'IFCDATE', '2024-05-01'], ['WarrantyPeriod', 'IFCDURATION', 'P5Y']] : []);
    if (schema !== 'IFC4') { set(8, 'Pset_InstallationOccurrence', has('installed') ? [['InstallationDate', 'IFCDATE', '2024-04-15']] : []); set(8, 'Pset_MaintenanceTriggerDuration', has('interval') ? [['DurationMaintenanceLevel', 'IFCDURATION', 'P1Y']] : []); }
    if (has('size')) lines.push("#90=IFCQUANTITYLENGTH('Length',$,$,4.2,$);", `#91=IFCELEMENTQUANTITY('${g(91)}',$,'Qto_WallBaseQuantities',$,$,(#90));`, `#92=IFCRELDEFINESBYPROPERTIES('${g(92)}',$,$,$,(#7),#91);`);
    const placed = [has('place') ? '#7' : '', has('room') ? '#8' : ''].filter(Boolean);
    if (placed.length) lines.push(`#93=IFCRELCONTAINEDINSPATIALSTRUCTURE('${g(93)}',$,$,$,(${placed.join(',')}),#6);`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2027-01-02T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;', `#1=IFCPROJECT('${g(1)}',$,'P',$,$,$,$,$,#2);`, '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
      `#5=IFCBUILDING('${g(5)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$);`, `#6=IFCBUILDINGSTOREY('${g(6)}',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.);`, `#7=IFCWALL('${g(7)}',$,${has('name') ? "'V-01'" : '$'},$,$,$,$,$,.STANDARD.);`, `#8=IFCBOILER('${g(8)}',$,'VP-1',$,$,$,$,$,$);`,
      `#9=IFCRELAGGREGATES('${g(9)}',$,$,$,#1,(#5));`, `#10=IFCRELAGGREGATES('${g(10)}',$,$,$,#5,(#6));`, ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }
  const read = async (/** @type {string} */ file) => D.require('analysis/ids-presets').load('presets/ids/' + file);
  /** The identifiers of the specifications that are of the model's version and do not hold. @param {any} ids @param {string} text */
  const failed = async (ids, text) => {
    const marks = [...ids.text.matchAll(/<ids:specification [^>]*identifier="([^"]+)"/g)].map((m) => m[1]);
    return (await D.require('data/ids-check').run(new TextEncoder().encode(text), ids.text)).summary.specs.map((/** @type {any} */ x, /** @type {number} */ i) => (x.status || !x.version ? '' : marks[i])).filter(Boolean);
  };

  test('IDS for reuse and for upkeep: listed with the others in every country, in the standard\'s own names, and every requirement says its source and day', async (assert) => {
    await load(); const presets = D.require('analysis/ids-presets'); const country = D.require('data/country'); const was = country.choice();
    try { for (const code of ['SE', 'NO', 'DE']) { await country.set(code); const files = (await presets.list()).map((/** @type {any} */ x) => x.file); assert.ok(files.includes(REUSE) && files.includes(CARE), code + ': ' + files.join(', ')); } } finally { await country.set(was); }
    for (const [file, marks] of /** @type {Array<[string, string[]]>} */ ([[REUSE, ['RD-01', 'RD-02', 'RD-03', 'RD-04']], [CARE, ['FM-01', 'FM-02', 'FM-03', 'FM-04', 'FM-05']]])) {
      const ids = await read(file); const doc = new DOMParser().parseFromString(ids.text, 'text/xml'); const all = (/** @type {string} */ tag) => Array.from(doc.getElementsByTagNameNS('*', tag));
      assert.deepEqual(all('specification').map((s) => s.getAttribute('identifier')), marks, file);
      for (const s of all('specification')) { const about = String(s.getAttribute('description')); assert.ok(/Source: .{10,}\(.*read \d{4}-\d\d-\d\d\)/.test(about), `${file} ${s.getAttribute('identifier')}: ${about}`); assert.ok(/\b(Law|Advice|The app's own choice)\b/.test(about), 'is it law or advice: ' + about); }
      const sets = all('propertySet').map((x) => String(x.textContent).trim() || all('pattern').map((p) => p.getAttribute('value')).join(' ')); assert.ok(sets.length && sets.every((x) => /^(Pset|Qto)_/.test(x)), sets.join(', '));
      const said = ids.text.replace(/\s+/g, ' '); assert.ok(/does not mean that/.test(said), 'what an answer is not'); assert.ok(!/\b(is|are) approved|complies with the law|meets the law|godkän|uppfyller/i.test(said), file);
      const lint = await D.require('data/ids-lint').lint(ids.text); assert.deepEqual(lint.findings.filter((/** @type {any} */ f) => f.severity === 'error' || f.rule !== 'IDS-L09').map((/** @type {any} */ f) => `${f.rule} ${f.spec}: ${f.message}`), [], file + ': only that the filter leaves the rest out');
    }
    return 'ok';
  }, 60000);

  test('IDS for reuse and for upkeep: nothing that the material passport, the logbook or the demolition file asks for is asked again', async (assert) => {
    await load(); const asked = (/** @type {string} */ text) => Array.from(new DOMParser().parseFromString(text, 'text/xml').getElementsByTagNameNS('*', 'requirements')).flatMap((r) => Array.from(r.children)).map((f) => f.localName + ' ' + Array.from(f.querySelectorAll('*')).map((x) => x.getAttribute('value') || (x.children.length ? '' : String(x.textContent).trim())).filter(Boolean).join('.'));
    const before = new Set(); for (const file of OTHERS) for (const x of asked((await read(file)).text)) before.add(x);
    assert.ok(before.has('property Pset_ManufacturerTypeInformation.Manufacturer'), [...before].join(', '));
    const mine = [...asked((await read(REUSE)).text), ...asked((await read(CARE)).text)]; assert.equal(mine.length, 11, mine.join(', ')); assert.equal(new Set(mine).size, mine.length);
    // The name of an event in the logbook and the name of a part to take down are the same attribute on different things.
    assert.deepEqual(mine.filter((x) => before.has(x)), ['attribute Name']);
    return 'ok';
  }, 60000);

  test('IDS for reuse and for upkeep: a made-up model with the facts holds, one without them does not, and each fact left out is found where it is asked for', async (assert) => {
    await load(); const reuse = await read(REUSE); const care = await read(CARE);
    for (const schema of ['IFC4', 'IFC4X3_ADD2']) {
      const late = schema === 'IFC4' ? [] : ['FM-03', 'FM-04']; const right = facts(schema); const wrong = facts(schema, { good: false });
      assert.deepEqual([await failed(reuse, right), await failed(care, right)], [[], []], schema + ': has them');
      assert.deepEqual([await failed(reuse, wrong), await failed(care, wrong)], [['RD-01', 'RD-02', 'RD-03', 'RD-04'], ['FM-01', 'FM-02', ...late, 'FM-05']], schema + ': lacks them');
    }
    for (const [without, file, mark] of /** @type {Array<[string, any, string]>} */ ([['name', reuse, 'RD-01'], ['place', reuse, 'RD-02'], ['size', reuse, 'RD-03'], ['condition', reuse, 'RD-04'], ['assessed', reuse, 'RD-04'], ['life', care, 'FM-01'], ['warranty', care, 'FM-02'], ['installed', care, 'FM-03'], ['interval', care, 'FM-04'], ['room', care, 'FM-05']])) {
      const text = facts('IFC4X3_ADD2', { without }); assert.deepEqual(await failed(file, text), [mark], without); assert.deepEqual(await failed(file === reuse ? care : reuse, text), [], without + ' in the other file');
    }
    assert.deepEqual(await failed(reuse, facts('IFC4', { keep: true })), ['RD-01'], 'a model that says nothing of what is to be taken down is not said to hold');
    return 'ok';
  }, 120000);
})();
