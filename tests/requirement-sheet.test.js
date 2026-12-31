// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Krav till IDS (P-1110, data/requirement-sheet and ui/kinds/requirement-sheet-card): the columns known by their names and by
 * what the cells say, parts and properties in Swedish, English and German, values as lists, limits, ranges and patterns in SI units, what is
 * guessed and what cannot be read; the file against the app's own lint and a model; and the dialog, where rows are approved and
 * corrected, the file opens in Kontrollera and the rows left out follow as a table.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 50)); } };
  const parts = async () => { await D.ensure(['issues']); return { sheet: D.require('data/requirement-sheet'), tables: await D.require('data/ids-lint').tables() }; };
  const describe = (rows) => 'Rad ' + rows.join(', ');

  test('requirement sheet: parts, properties and values are read from words (P-1110)', async (assert) => {
    const { sheet, tables } = await parts();
    const read = (element, property, value, unit = '') => sheet.readRow({ element, property, value, unit }, tables);
    /** A row in brief: state or why, notes, class with its conditions, place and rule. */
    const brief = (x) => { const q = x.requires[0]; const c = x.classes[0]; const r = q && q.rule; return x.state === 'none' ? x.why : [x.state, x.notes.join(), c.name + (c.predefined ? '.' + c.predefined : '') + c.filter.map((f) => `[${f.name}=${f.value}]`).join(''), [q.set, q.name].filter(Boolean).join('.') || q.type, r.form, r.values.join('|') || r.pattern || [r.min, r.max, r.over, r.under].filter((v) => v !== undefined).join('..')].join(' '); };
    const want = [
      [['Ytterväggar', 'U-värde', '≤ 0,18 W/m²K'], 'ok  IfcWall[IsExternal=true] Pset_WallCommon.ThermalTransmittance max 0.18'],
      [['Icke bärande väggar', 'Tjocklek', '70–120', 'mm'], 'ok  IfcWall[LoadBearing=false] Qto_WallBaseQuantities.Width range 0.07..0.12'],
      [['Bjälklag', 'Tjocklek', '200, 250 mm'], 'ok  IfcSlab Qto_SlabBaseQuantities.Depth values 0.2|0.25'],
      [['Interior doors', 'Fire rating', 'EI 30 or EI 60'], 'ok  IfcDoor[IsExternal=false] Pset_DoorCommon.FireRating values EI 30|EI 60'],
      [['Windows', 'Glazing area fraction', 'at least 25 %'], 'ok  IfcWindow Pset_WindowCommon.GlazingAreaFraction min 0.25'],
      [['Undertak', 'Ytskiktsklass', 'B-s1, d0'], 'ok  IfcCovering.CEILING Pset_CoveringCommon.SurfaceSpreadOfFlame values B-s1,d0'],
      [['Rum', 'Area', '7 m² eller mer'], 'ok  IfcSpace Qto_SpaceBaseQuantities.NetFloorArea min 7'],
      [['Dörr', 'Självstängande', 'Ja'], 'ok  IfcDoor Pset_DoorCommon.SelfClosing values true'],
      [['Dörrar', 'Namn', 'börjar med D-'], 'ok  IfcDoor Name pattern D-.*'],
      [['Pelare', 'Material', 'Betong; Stål'], 'ok  IfcColumn material values Betong|Stål'],
      [['IfcSlab', 'Min_Egen.Kod', 'V-*'], 'ok  IfcSlab Min_Egen.Kod pattern V-.*'],
      [['Trappor', 'Steghöjd', 'mindre än 18 cm'], 'ok  IfcStair Pset_StairCommon.RiserHeight under 0.18'],
      // What is guessed waits for a person.
      [['Dörr', 'Bredd', '900'], 'check unit IfcDoor Qto_DoorBaseQuantities.Width values 0.9'],
      [['Vägg', 'Brandklass', 'minst EI 90'], 'check steps IfcWall Pset_WallCommon.FireRating values EI 90|EI 120|EI 180|EI 240'],
      [['Vägg', 'Ljudklass', 'minst 45 dB'], 'check number IfcWall Pset_WallCommon.AcousticRating pattern [^0-9]*(45|4[6-9]|[5-9][0-9]|[1-9][0-9]{2,})([.,][0-9]+)?([^0-9.,].*)?'],
      [['Vägg', 'Ljudklass', 'minst 44,5 dB'], 'check text IfcWall Pset_WallCommon.AcousticRating exists '],
      [['Dörrar mot trapphus', 'Brandklass', 'EI 30'], 'check left IfcDoor Pset_DoorCommon.FireRating values EI 30'],
      [['Vägg', 'Krav på brandklass', ''], 'check property,empty IfcWall Pset_WallCommon.FireRating exists '],
      [['Ramp', 'Rampens lutning', '1:12'], 'check slope IfcRamp Pset_RampCommon.RequiredSlope max 0.0831412318884'],
      // And what cannot be read says why.
      [['Grönyta', 'Area', '5 m2'], 'class'], [['Vägg', 'Snygghet', 'hög'], 'property'], [['Möbel', 'Brandklass', 'EI 30'], 'place'], [['Dörr', 'Självstängande', 'kanske'], 'bool'],
      [['Dörr', 'Bredd', '3 kg'], 'unit'], [['Dörr', 'Bredd', 'lagom'], 'number'], [['Vägg', 'Brandklass', 'inga krav'], 'nothing'], [['Vägg', 'Brandklass', 'ska uppfylla det som står i brandskyddsbeskrivningen för huset'], 'sentence'],
    ];
    const got = want.map(([row]) => brief(/** @type {any} */ (read)(.../** @type {any} */ (row)))); assert.deepEqual(got, want.map((x) => x[1]));
    assert.deepEqual(read('Väggar och pelare', 'Bärande', 'Ja').requires.map((q) => q.set), ['Pset_WallCommon', 'Pset_ColumnCommon'], 'two classes in one row');
    // The columns by their names, and by what the cells say where the names tell nothing.
    assert.deepEqual(sheet.guess(['Nr', 'Byggdel', 'Egenskap', 'Krav', 'Enhet'], []), { element: 1, property: 2, set: -1, unit: 4, value: 3 });
    const at = sheet.guess(['A', 'B', 'Värde'], [['Yttervägg', 'Brandklass', 'EI 60'], ['Fönster', 'U-värde', '1,2']]); assert.deepEqual([at.element, at.property, at.value], [0, 1, 2]);
    assert.ok(sheet.guess(['Rum', 'Personer'], [['Kök 101', 3], ['Hall 102', 4]]).property < 0, 'a list of rooms is no list of requirements');
    // A row without a part takes the one above, and a part alone is a heading.
    const list = sheet.read([['Yttervägg', '', ''], ['', 'Brandklass', 'EI 60'], ['', '', ''], ['Dörr', 'Bredd', 'minst 0,9 m']], { element: 0, property: 1, value: 2, unit: -1, set: -1 }, tables);
    assert.deepEqual(list.map((x) => [x.row, x.texts.element, x.carried]), [[2, 'Yttervägg', true], [4, 'Dörr', false]]);
    return 'ok';
  }, 60000);

  test('requirement sheet: a German table is read by its headings and words, as a list and with a column for each property (P-2732)', async (assert) => {
    const { sheet, tables } = await parts();
    /** A row in brief: state or why, notes, the classes with their conditions, place and rule. */
    const brief = (x) => { const q = x.requires[0]; const r = q && q.rule; return x.state === 'none' ? x.why : [x.state, x.notes.join(), x.classes.map((c) => c.name + (c.predefined ? '.' + c.predefined : '') + c.filter.map((f) => `[${f.name}=${f.value}]`).join('') + (c.where ? '@' + c.where.text : '')).join('+'), [q.set, q.name].filter(Boolean).join('.') || q.type, r.form, r.values.join('|') || r.pattern || [r.min, r.max, r.over, r.under].filter((v) => v !== undefined).join('..')].join(' '); };
    const columns = ['Nr.', 'Bauteil', 'Eigenschaft', 'Anforderung', 'Maßeinheit']; const want = [
      ['Außenwände', 'U-Wert', '≤ 0,24', 'W/(m²K)', 'ok  IfcWall[IsExternal=true] Pset_WallCommon.ThermalTransmittance max 0.24'],
      ['Nichttragende Innenwände', 'Dicke', 'von 70 bis 120', 'mm', 'ok  IfcWall[IsExternal=false][LoadBearing=false] Qto_WallBaseQuantities.Width range 0.07..0.12'],
      ['Innen- und Außenwände', 'Feuerwiderstandsklasse', 'mindestens F 90', '', 'check steps IfcWall[IsExternal=false]+IfcWall[IsExternal=true] Pset_WallCommon.FireRating values F 90|F 120|F 180|F 240'],
      ['Tragende Außenwände und Stützen', 'Tragend', 'Ja', '', 'ok  IfcWall[IsExternal=true][LoadBearing=true]+IfcColumn Pset_WallCommon.LoadBearing values true'],
      ['Innentüren', 'Feuerwiderstandsklasse', 'EI 30 oder EI 60', '', 'ok  IfcDoor[IsExternal=false] Pset_DoorCommon.FireRating values EI 30|EI 60'],
      ['Fenster', 'Glasflächenanteil', 'mindestens 25 Prozent', '', 'ok  IfcWindow Pset_WindowCommon.GlazingAreaFraction min 0.25'],
      ['Unterdecken', 'Baustoffklasse', 'B-s1, d0', '', 'ok  IfcCovering.CEILING Pset_CoveringCommon.SurfaceSpreadOfFlame values B-s1,d0'],
      ['Räume', 'Fläche', '12 oder mehr', 'm²', 'ok  IfcSpace Qto_SpaceBaseQuantities.NetFloorArea min 12'],
      ['Badezimmer', 'Fläche', 'mind. 4 qm', '', 'check room IfcSpace@badezimmer Qto_SpaceBaseQuantities.NetFloorArea min 4'],
      ['Türen', 'Selbstschließend', 'nein', '', 'ok  IfcDoor Pset_DoorCommon.SelfClosing values false'],
      ['Türen', 'Bezeichnung', 'beginnt mit T-', '', 'ok  IfcDoor Name pattern T-.*'],
      ['Treppen', 'Stufenhöhe', 'kleiner als 18 cm', '', 'ok  IfcStair Pset_StairCommon.RiserHeight under 0.18'],
      ['Aufzüge', 'Hersteller', 'erforderlich', '', 'ok  IfcTransportElement Pset_ManufacturerTypeInformation.Manufacturer exists '],
      // Thousands: sure with decimals or two points, else a person looks.
      ['Träger', 'Länge', 'höchstens 12.500,5 mm', '', 'ok  IfcBeam Qto_BeamBaseQuantities.Length max 12.5005'],
      ['Türen', 'Breite', '1.250', 'mm', 'check point IfcDoor Qto_DoorBaseQuantities.Width values 1.25'], ['Träger', 'Länge', '1.250 m', '', 'check point IfcBeam Qto_BeamBaseQuantities.Length values 1.25'],
      // What a part's words say after a comma is used, or told to be left out.
      ['Innenwände, nichttragend', 'Feuerwiderstand', 'F 30', '', 'ok  IfcWall[IsExternal=false][LoadBearing=false] Pset_WallCommon.FireRating values F 30'], ['Wände, Beton', 'Feuerwiderstand', 'F 30', '', 'check left IfcWall Pset_WallCommon.FireRating values F 30'],
      ['Grünfläche', 'Fläche', '5 m²', '', 'class'], ['Wände', 'Schönheit', 'hoch', '', 'property'], ['Wände', 'nicht brennbar', 'Ja', '', 'property'], ['Möbel', 'Feuerwiderstand', 'EI 30', '', 'place'], ['Türen', 'Selbstschließend', 'vielleicht', '', 'bool'],
      ['Türen', 'Breite', '3 kg', '', 'unit'], ['Wände', 'Feuerwiderstand', 'keine Anforderung', '', 'nothing'],
    ];
    const rows = want.map((x, i) => [i + 1, x[0], x[1], x[2], x[3]]); const at = sheet.guess(columns, rows); assert.deepEqual(at, { element: 1, property: 2, set: -1, unit: 4, value: 3 });
    const got = sheet.read(rows, at, tables); const byRow = new Map(got.map((/** @type {any} */ x) => [x.row, brief(x)])); want.forEach((x, i) => { if (byRow.has(i + 1)) assert.equal(byRow.get(i + 1), x[4], `${x[0]}: ${x[1]}`); }); assert.ok(byRow.size >= want.length - 1, String(byRow.size));
    // A column for each property, the unit in brackets or after in.
    const heads = ['Bauteil', 'Feuerwiderstandsklasse', 'U-Wert [W/(m²K)]', 'Breite in mm', 'Tragend']; const cells = [['Außenwand', 'REI 90', '0,24', '', 'ja'], ['Innentür', 'EI 30', '', '900', '']];
    const wide = sheet.guess(heads, cells); assert.deepEqual([wide.element, wide.property, wide.matrix], [0, -2, [1, 2, 3, 4]]);
    assert.deepEqual(sheet.read(cells, wide, tables, undefined, heads).map((/** @type {any} */ x) => [x.key, x.state, x.requires[0].name, x.requires[0].rule.values.join()]), [['1-2', 'ok', 'FireRating', 'REI 90'], ['1-3', 'ok', 'ThermalTransmittance', '0.24'], ['1-5', 'ok', 'LoadBearing', 'true'], ['2-2', 'ok', 'FireRating', 'EI 30'], ['2-4', 'ok', 'Width', '0.9']]);
    assert.deepEqual(['Raumtemperatur', 'Baujahr', 'Lichte Breite', 'Gebäudeklasse', 'Außendurchmesser'].map((w) => D.require('data/standard-words').namesOf(sheet.fold(w))[0]), ['TemperatureSetPoint', 'YearOfConstruction', 'ClearWidth', 'FireProtectionClass', 'OuterDiameter'], 'the standard’s other properties');
    return 'ok';
  }, 60000);

  test('requirement sheet: the file passes the lint and checks a model as the rows say (P-1110)', async (assert) => {
    const { sheet, tables } = await parts();
    const rows = [['Väggar', 'Bärande', 'Ja'], ['Dörrar', 'Brandklass', 'EI60'], ['Dörrar', 'Brandklass', 'EI60'], ['Fönster', 'U-värde', 'högst 1,2 W/(m²·K)'], ['Dörrar', 'Snygghet', 'hög']];
    const list = sheet.read(rows, { element: 0, property: 1, value: 2, unit: -1, set: -1 }, tables);
    const out = sheet.make(list, tables, { title: 'Prov & krav', date: '2026-12-23', describe });
    assert.equal(out.requirements, 3, 'the same requirement twice is one, and the unreadable row is none');
    const lint = await D.require('data/ids-lint').lint(out.xml);
    assert.ok(lint.ok && lint.tables, JSON.stringify(lint.findings)); assert.deepEqual(lint.findings.map((f) => f.rule), []);
    const doc = new DOMParser().parseFromString(out.xml, 'application/xml');
    const named = (part) => Array.from(doc.querySelectorAll('specification')).filter((x) => x.getAttribute('name') === part).map((x) => [x.getAttribute('ifcVersion'), x.querySelector('applicability entity name').textContent.trim() || Array.from(x.querySelectorAll('applicability entity name *'), (e) => e.getAttribute('value')).filter(Boolean).join()]);
    assert.deepEqual(named('Väggar'), [['IFC2X3 IFC4 IFC4X3_ADD2', 'IFCWALL,IFCWALLSTANDARDCASE']], 'walls by both their names: every release has both');
    const doors = named('Dörrar'); const lists = (v) => doors.filter((x) => x[0].split(' ').includes(v)).map((x) => x[1]);
    assert.deepEqual([lists('IFC2X3'), lists('IFC4')], [['IFCDOOR'], ['IFCDOOR,IFCDOORSTANDARDCASE']], 'doors in two, as only IFC4 has the other name: ' + JSON.stringify(doors));
    const bytes = new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 2, doors: 2 }));
    const got = await D.require('data/ids-check').run(bytes, out.xml);
    const of = (name) => got.summary.specs.find((s) => s.name === name && s.applicable > 0);
    assert.ok(of('Väggar') && of('Väggar').status, 'the walls are load-bearing: ' + JSON.stringify(got.summary.specs));
    assert.ok(of('Dörrar') && !of('Dörrar').status && got.rows.length > 0, 'doors of EI30 fall');
    return 'ok';
  }, 60000);

  const DOOR = { Pset_DoorCommon: { FireRating: { types: ['IFCLABEL'], versions: ['IFC4X3_ADD2', 'IFC4', 'IFC2X3'] } },
    Pset_DoorTypeTurnstile: { IsBidirectional: { types: ['IFCBOOLEAN'], versions: ['IFC4X3_ADD2'] } }, Pset_Warranty: { WarrantyPeriod: { types: ['IFCTIMEMEASURE'], versions: ['IFC4X3_ADD2', 'IFC4'] }, Exclusions: { types: ['IFCTEXT'], versions: ['IFC4', 'IFC2X3'] } },
    Pset_B: { MotorPower: { types: ['IFCPOWERMEASURE'], versions: ['IFC4', 'IFC2X3'] } }, Pset_A: { MotorPower: { types: ['IFCPOWERMEASURE'], versions: ['IFC4', 'IFC2X3'] } } };
  test('requirement sheet: a place IFC2X3 lacks is told, and a value goes in every spelling it has (P-1316, P-1151)', async (assert) => {
    const { sheet, tables } = await parts(); const read = (element, property, value) => sheet.readRow({ element, property, value, unit: '' }, tables);
    const tells = (...row) => /** @type {any} */ (read)(...row).tells.map((x) => x.key + ' ' + x.what);
    assert.deepEqual(tells('Påle', 'Bärande', 'Ja'), ['old Pset_PileCommon'], 'the whole set'); assert.deepEqual(tells('Balkar', 'U-värde', '0,2 W/m²K'), ['old Pset_BeamCommon.ThermalTransmittance'], 'a property in it');
    assert.deepEqual(tells('Vägg', 'Status', 'NEW'), ['old Pset_WallCommon.Status']); assert.deepEqual(tells('Vägg', 'Bärande', 'Ja'), [], 'nothing is told where the release has it');
    assert.equal(read('Påle', 'Bärande', 'Ja').state, 'ok', 'it is told, and asks for no approval');
    const fire = read('Dörr', 'Brandklass', 'EI60; EI 60; EI 30'); assert.deepEqual([fire.requires[0].rule.values, fire.tells.map((x) => x.what)], [['EI60', 'EI 30'], ['EI 60; EI30']]);
    const values = (q) => Array.from(sheet.facetOf(q).matchAll(/enumeration value="([^"]+)"/g), (m) => m[1]);
    assert.deepEqual(values(fire.requires[0]), ['EI 60', 'EI60', 'EI 30', 'EI30']);
    assert.equal(sheet.facetOf(read('Dörr', 'Brandklass', 'EI60').requires[0]), sheet.facetOf(read('Dörr', 'Brandklass', 'EI 60').requires[0]), 'two spellings are one requirement');
    assert.deepEqual(sheet.spellings('B-s1,d0'), ['B-s1,d0', 'B-s1, d0']); assert.deepEqual(sheet.spellings('Betong'), ['Betong']);
    assert.deepEqual(read('Dörrar', 'Namn', 'D 1; D1').requires[0].rule.values, ['D 1', 'D1'], 'a name is kept to the letter');
    return 'ok';
  }, 60000);

  test('requirement sheet: a property outside the app\'s list is found among the standard\'s sets once they are read (P-1149)', async (assert) => {
    const { sheet, tables } = await parts(); const read = (property, value) => sheet.readRow({ element: 'Dörr', property, value, unit: '' }, tables);
    const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); const real = bridge.runIfcClassSets; const asked = []; sheet.forget();
    bridge.runIfcClassSets = async (classes) => { asked.push(classes); return { IfcDoor: DOOR }; };
    try {
      assert.equal(read('MotorPower', 'minst 2 kW').why, 'property', 'unknown before');
      await sheet.standard(['IfcDoor', 'IfcDoor']); await sheet.standard(['IfcDoor']); assert.deepEqual(asked, [['IfcDoor']], 'read once');
      const brief = (x) => x.requires.map((q) => [x.state, x.notes.join(), q.set + '.' + q.name, q.ifc, q.rule.form, q.rule.values.concat(q.rule.min === undefined ? [] : [q.rule.min]).join(), x.tells.map((n) => n.what).join()].join(' | '))[0] || x.why;
      assert.equal(brief(read('Is bidirectional', 'Ja')), 'ok |  | Pset_DoorTypeTurnstile.IsBidirectional | IFCBOOLEAN | values | true | Pset_DoorTypeTurnstile.IsBidirectional');
      assert.equal(brief(read('MotorPower', 'minst 2 kW')), 'check | sets | Pset_A.MotorPower | IFCPOWERMEASURE | min | 2000 | Pset_A.MotorPower', 'two sets have it: a guess'); assert.equal(brief(read('Pset_B.MotorPower', 'minst 2 kW')), 'ok |  | Pset_B.MotorPower | IFCPOWERMEASURE | min | 2000 | Pset_B.MotorPower');
      assert.equal(brief(read('Brandklass', 'EI 30')).split(' | ')[2], 'Pset_DoorCommon.FireRating', 'the app\'s own words go first'); assert.equal(brief(read('Snygghet', 'hög')), 'property');
      assert.ok(sheet.facetOf(read('MotorPower', 'minst 2 kW').requires[0]).includes('dataType="IFCPOWERMEASURE"'));
    } finally { bridge.runIfcClassSets = real; sheet.forget(); }
    return 'ok';
  }, 60000);

  test('requirement sheet: a word in a set of the standard gets the standard\'s name when it is certain, and is told of otherwise (J169)', async (assert) => {
    const { sheet, tables } = await parts(); sheet.forget(); const wrong = [];
    const brief = (x) => (x.requires.length ? [x.state, x.notes.join(), x.requires[0].set + '.' + x.requires[0].name, x.requires[0].rule.kind].join(' | ') : x.why);
    const check = (row, want) => { const [element, property, value, set] = row; const got = brief(sheet.readRow({ element, property, value, unit: '', set }, tables)); if (got !== want) wrong.push(`${row.join(';')}: ${got} (wanted ${want})`); };
    check(['Vägg', 'Brandklass', 'EI 60', 'Pset_WallCommon'], 'ok |  | Pset_WallCommon.FireRating | ');
    check(['Fönster', 'U-värde', 'högst 1,2 W/m²K', 'Pset_WindowCommon'], 'ok |  | Pset_WindowCommon.ThermalTransmittance | u');
    check(['Bjälklag', 'Bärande', 'Ja', 'Pset_SlabCommon'], 'ok |  | Pset_SlabCommon.LoadBearing | bool');
    check(['Dörr', 'Bredd', 'minst 0,9 m', 'Qto_DoorBaseQuantities'], 'ok |  | Qto_DoorBaseQuantities.Width | len');
    check(['Vägg', 'Pset_WallCommon.Brandklass', 'EI 60', ''], 'ok |  | Pset_WallCommon.FireRating | ');
    check(['Vägg', 'FireRating', 'EI 60', 'Pset_WallCommon'], 'ok |  | Pset_WallCommon.FireRating | ');
    // Guessed out of a part of the text: a person approves it.
    check(['Vägg', 'Krav på brandklass', 'EI 60', 'Pset_WallCommon'], 'check | property | Pset_WallCommon.FireRating | ');
    // A thing the set does not have, or that no name of the standard can be, is not written; a name the app does not know is told of.
    check(['Vägg', 'Bredd', 'minst 0,9 m', 'Pset_WallCommon'], 'check | setname | Pset_WallCommon.Bredd | len');
    check(['Vägg', 'Fri höjd', '2 m', 'Pset_WallCommon'], 'setname');
    check(['Vägg', 'Snygghet', 'hög', 'Pset_WallCommon'], 'check | setname | Pset_WallCommon.Snygghet | ');
    // A set of one's own keeps its own words.
    check(['Vägg', 'Brandklass', 'EI 60', 'Min_Egen'], 'ok |  | Min_Egen.Brandklass | ');
    sheet.kept.IfcDoor = DOOR;
    try {
      check(['Dörr', 'Brandklass', 'EI 30', 'Pset_DoorCommon'], 'ok |  | Pset_DoorCommon.FireRating | ');
      check(['Dörr', 'Snygghet', 'hög', 'Pset_DoorCommon'], 'setname');
    } finally { sheet.forget(); }
    assert.equal(wrong.join('\n'), '');
    return 'ok';
  }, 60000);

  const ROOM = { Pset_SpaceThermalRequirements: { SpaceTemperatureMin: { types: ['IFCTHERMODYNAMICTEMPERATUREMEASURE'], versions: ['IFC4', 'IFC2X3'] }, SpaceTemperatureMax: { types: ['IFCTHERMODYNAMICTEMPERATUREMEASURE'], versions: ['IFC4', 'IFC2X3'] } }, Pset_SpaceLightingDesign: { Illuminance: { types: ['IFCILLUMINANCEMEASURE'], versions: ['IFC4X3_ADD2'] } } };
  test('requirement sheet: the standard\'s properties by Swedish words, and temperatures in degrees Celsius (P-1336)', async (assert) => {
    const { sheet, tables } = await parts(); const read = (property, value, unit = '') => sheet.readRow({ element: 'Rum', property, value, unit }, tables); sheet.forget(); sheet.kept.IfcSpace = ROOM;
    try {
      const brief = (x) => (x.requires.length ? [x.state, x.notes.join(), x.requires[0].name, x.requires[0].rule.form, x.requires[0].rule.values.join() || [x.requires[0].rule.min, x.requires[0].rule.max].filter((v) => v !== undefined).join('..'), x.requires[0].rule.unit].join(' | ') : x.why);
      assert.equal(brief(read('Lägsta rumstemperatur', 'minst 20 °C')), 'ok |  | SpaceTemperatureMin | min | 293.15 | °c'); assert.equal(brief(read('Högsta temperatur', 'högst 26', 'grader')), 'ok |  | SpaceTemperatureMax | max | 299.15 | grader');
      assert.equal(brief(read('Högsta temperatur', '300 K')), 'ok |  | SpaceTemperatureMax | values | 300 | k'); assert.equal(brief(read('Högsta temperatur', '20–26')), 'check | unit | SpaceTemperatureMax | range | 293.15..299.15 | °c');
      const both = read('Temperatur', 'minst -5 °C'); assert.equal(brief(both), 'check | word | SpaceTemperatureMin | min | 268.15 | °c'); assert.equal(brief(read('Belysningsstyrka', 'minst 500 lux')), 'ok |  | Illuminance | min | 500 | lux'); assert.equal(brief(read('Trivsel', 'hög')), 'property');
      assert.ok(read('Lägsta temperatur', '20 °C').tells.some((x) => x.key === 'new'), 'IFC 4.3 has another set for it'); assert.equal(brief(read('Lägsta temperatur', '3 kg')), 'unit');
      // Every word leads to names in the form the standard gives its properties.
      const words = D.require('data/standard-words'); assert.ok(words.names().length > 100 && words.names().every((n) => /^[A-Z][A-Za-z0-9_]+$/.test(n)));
      // The file asks in kelvin, and a model in degrees Celsius is compared the same.
      const list = sheet.read([['Rum', 'Lägsta rumstemperatur', 'minst 20 °C']], { element: 0, property: 1, value: 2, unit: -1, set: -1 }, tables); const out = sheet.make(list, tables, { title: 'Klimat', date: '2026-12-23', describe }); assert.ok(out.xml.includes('minInclusive value="293.15"'), out.xml);
      const house = (degrees, unit) => D.require('tests/fixtures/drawing-house').ifcText({}).replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => `#99001=IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.${unit}.);\n#99002=IFCPROPERTYSINGLEVALUE('SpaceTemperatureMin',$,IFCTHERMODYNAMICTEMPERATUREMEASURE(${degrees}),#99001);\n#99003=IFCPROPERTYSET('0Temp00000000000000001',$,'Pset_SpaceThermalRequirements',$,(#99002));\n#99004=IFCSPACE('0Temp00000000000000002',$,'101',$,$,$,$,'Badrum',.ELEMENT.,.INTERNAL.,$);\n#99005=IFCRELDEFINESBYPROPERTIES('0Temp00000000000000003',$,$,$,(#99004),#99003);\nENDSEC;` + a + 'END-ISO');
      const verdict = async (text) => { const got = await D.require('data/ids-check').run(new TextEncoder().encode(text), out.xml); return got.rows.filter((r) => r[3] === '0Temp00000000000000002').map((r) => r[2]).join(); };
      assert.deepEqual([await verdict(house('21.', 'DEGREE_CELSIUS')), await verdict(house('294.15', 'KELVIN'))], ['godkänd', 'godkänd'], 'met'); assert.deepEqual([await verdict(house('18.', 'DEGREE_CELSIUS')), await verdict(house('291.15', 'KELVIN'))], ['underkänd', 'underkänd'], 'and not met');
    } finally { sheet.forget(); }
    return 'ok';
  }, 60000);

  test('requirement sheet: a part narrowed by its elements\' names, and a least for a property that is text (P-1150)', async (assert) => {
    const { sheet, tables } = await parts(); const at = { element: 0, property: 1, value: 2, unit: -1, set: -1 };
    const bath = sheet.readRow({ element: 'Badrum', property: 'Area', value: 'minst 4 m²' }, tables); assert.deepEqual([bath.state, bath.notes, bath.classes[0].name, bath.classes[0].where], ['check', ['room'], 'IfcSpace', { attr: 'LongName', text: 'badrum' }]);
    assert.deepEqual(sheet.readRow({ element: 'Alla rum', property: 'Area', value: '4 m²' }, tables).classes[0].where, null); assert.deepEqual(sheet.readRow({ element: 'Kök, badrum', property: 'Area', value: '4 m²' }, tables).classes.map((c) => c.where.text), ['kök', 'badrum']);
    const door = sheet.readRow({ element: 'Dörrar mot trapphus', property: 'Självstängande', value: 'Ja', where: { attr: 'Name', text: 'Trapphus' } }, tables); assert.deepEqual([door.state, door.classes[0].where, door.left], ['ok', { attr: 'Name', text: 'Trapphus' }, '']);
    assert.equal(sheet.readRow({ element: 'Badrum', property: 'Area', value: '4 m²', where: { attr: '', text: '' } }, tables).classes[0].where, null, 'the person can take it away');
    // The numbers a text may begin with.
    const hits = (value, texts) => { const p = new RegExp('^(?:' + sheet.readRow({ element: 'Vägg', property: 'Ljudklass', value }, tables).requires[0].rule.pattern + ')$'); return texts.filter((x) => p.test(x)); };
    const said = ['9', '44 dB', '45', 'Rw 45 dB', "R'w 46", '48,5 dB', '50', '100', 'okänd', '45 (52) dB']; assert.deepEqual(hits('minst 45 dB', said), said.slice(2, 8).concat(said[9])); assert.deepEqual(hits('högst 45', said), ['9', '44 dB', '45', 'Rw 45 dB', '45 (52) dB']); assert.deepEqual(hits('mer än 45', said), ["R'w 46", '48,5 dB', '50', '100']); assert.deepEqual(hits('mindre än 45', said), ['9', '44 dB']);
    for (const [from, form] of [[7, 'minst'], [10, 'minst'], [99, 'minst'], [189, 'minst'], [7, 'högst'], [10, 'högst'], [99, 'högst'], [120, 'högst']]) { const all = Array.from({ length: 1300 }, (_x, i) => String(i)); assert.deepEqual(hits(`${form} ${from}`, all).map(Number), all.map(Number).filter((n) => (form === 'minst' ? n >= Number(from) : n <= Number(from))), form + ' ' + from); }
    // In the file: only the bathroom is asked.
    const list = sheet.read([['Badrum', 'Namn', 'börjar med 1']], at, tables); list[0].on = true; const out = sheet.make(list, tables, { title: 'Rum', date: '2026-12-23', describe }); const lint = await D.require('data/ids-lint').lint(out.xml); assert.ok(lint.ok, JSON.stringify(lint.findings));
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 1 }).replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => ['101|BADRUM 1', '201|Badrum', '301|Kök'].map((x, i) => `#9900${i}=IFCSPACE('0Rum00000000000000000${i}',$,'${x.split('|')[0]}',$,$,$,$,'${x.split('|')[1].replace('ö', '\\\\X2\\\\00F6\\\\X0\\\\')}',.ELEMENT.,.INTERNAL.,$);`).join('\n') + '\nENDSEC;' + a + 'END-ISO');
    const got = (await D.require('data/ids-check').run(new TextEncoder().encode(text), out.xml)).summary.specs.filter((s) => s.applicable > 0); assert.deepEqual(got.map((s) => [s.applicable, s.status]), [[2, false]], JSON.stringify(got));
    return 'ok';
  }, 60000);

  test('requirement sheet: a matrix with a column for each property is read cell by cell (P-1153)', async (assert) => {
    const { sheet, tables } = await parts(); const heads = ['Nr', 'Byggdel', 'Brandklass', 'U-värde (W/m²K)', 'Bredd [mm]', 'Bärande', 'Anmärkning'];
    const rows = [[1, 'Ytterväggar', 'EI 60', '≤ 0,18', '', 'Ja', 'se ritning'], [2, 'Dörrar', 'x', null, 'minst 900', '-', ''], [3, 'Fönster', 'nej', '1,2', '', '', '']];
    const at = sheet.guess(heads, rows); assert.deepEqual([at.element, at.property, at.matrix], [1, -2, [2, 3, 4, 5]]);
    const list = sheet.read(rows, at, tables, undefined, heads); assert.deepEqual(list.map((x) => [x.key, x.state, x.requires[0].name, x.requires[0].rule.form]), [['1-3', 'ok', 'FireRating', 'values'], ['1-4', 'ok', 'ThermalTransmittance', 'max'], ['1-6', 'ok', 'LoadBearing', 'values'], ['2-3', 'ok', 'FireRating', 'exists'], ['2-5', 'ok', 'Width', 'min'], ['3-4', 'ok', 'ThermalTransmittance', 'values']]);
    assert.equal(list[4].requires[0].rule.min, 0.9, 'the unit of the heading'); const out = sheet.make(list, tables, { title: 'Matris', date: '2026-12-23', describe }); assert.equal(out.requirements, 6); assert.ok((await D.require('data/ids-lint').lint(out.xml)).ok);
    // Neither a list of a model's own doors nor a list of quantities.
    assert.ok(!sheet.guess(['Klass', 'Brandklass', 'U-värde'], [['IfcDoor', 'EI 30', 1], ['IfcDoor', 'EI 30', 1], ['IfcDoor', 'EI 60', 1], ['IfcWall', 'EI 60', 1]]).matrix); assert.ok(!sheet.guess(['Byggdel', 'Material', 'Area', 'Volym'], [['Yttervägg', 'Trä', 5, 1], ['Bjälklag', 'Trä', 9, 1]]).matrix);
    // The dialog: the columns, a part narrowed by a name, and the way back to a list.
    const { t } = D.require('ui/i18n'); await D.ensure(['kontrollera']); const datasets = D.require('data/datasets'); const ds = await datasets.create({ name: 'Kravmatris', columns: heads.map((label, i) => ({ name: 'k' + i, label, type: 'text' })), rows: rows.map((r) => r.map((v) => (v === null ? null : String(v)))) });
    try {
      const done = D.require('ui/kinds/requirement-sheet-card').dialog({ shell: { log() {} }, store: { set() {} } }, ds); const at2 = (sel) => /** @type {any} */ (document.querySelector('dialog[open] ' + sel)); const press = (sel) => { const x = at2(sel); (x.querySelector('button') || x).click(); };
      await waitFor(() => at2('[data-reqsheet-matrix]'), 20000, 'the matrix'); assert.equal(at2('[data-reqsheet-matrix]').getAttribute('data-reqsheet-matrix'), '4'); assert.ok(at2('[data-reqsheet-matrix-others]').textContent.includes('Anmärkning') && !at2('[data-reqsheet-col="value"]'));
      press('[data-reqsheet-fix="2-5"]'); const pick = at2('[data-reqsheet-where]'); pick.value = 'Name'; pick.dispatchEvent(new Event('change', { bubbles: true })); const word = at2('[data-reqsheet-where-text]'); assert.ok(!word.hidden); word.value = 'Entré'; word.dispatchEvent(new Event('input', { bubbles: true }));
      assert.ok(at2('[data-reqsheet-now]').textContent.includes(t('reqsheet.where.said', { attr: 'Name', text: 'Entré' }))); press('[data-reqsheet-done]'); assert.ok(at2('[data-reqsheet-row="2-5"]').textContent.includes('Entré'));
      const col = at2('[data-reqsheet-col="property"]'); col.value = '2'; col.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(!at2('[data-reqsheet-matrix]') && at2('[data-reqsheet-col="value"]'), 'a list again');
      // On a phone a property with its set is one word longer than the row, and the dialog does not grow sideways.
      const list2 = at2('[data-reqsheet-row]').closest('ul'); list2.style.width = '240px'; for (const x of list2.querySelectorAll('[data-reqsheet-row]')) assert.ok(x.scrollWidth <= x.clientWidth, `${x.textContent}: ${x.scrollWidth} > ${x.clientWidth}`);
      // The dialog of the sheet, whatever else is open.
      /** @type {any} */ (at2('[data-reqsheet-col]').closest('dialog').querySelector('.dm-dialog-actions dm-button button')).click(); assert.equal(await done, null, 'closed without a file');
    } finally { for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close(); await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('requirement sheet: IfcOpenShell\'s templates give the sets of a class with their releases (Pyodide)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const { sheet } = await parts(); const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); sheet.forget();
    // Python that does not answer is ended, so that this test alone fails and those after it get a session of their own (P-3131).
    const stuck = () => { const said = `Python is ${bridge.state}, with ${bridge.waiting} in line`; const engine = bridge.engine; bridge.forget(); bridge.engine = null; bridge.setState('idle'); if (engine) engine.close().catch(() => {}); return said; };
    await D.require('tests/harness').within(bridge.start(), 180000, 'Python', stuck);
    try {
      const got = await D.require('tests/harness').within(sheet.standard(['IfcDoor', 'IfcPile', 'IfcCovering.CEILING']), 90000, 'the templates\' answer', stuck);
      assert.deepEqual(got.IfcDoor.Pset_DoorCommon.WindLoadRating, { types: ['IFCLABEL'], versions: ['IFC4X3_ADD2', 'IFC4'] });
      // The app's own list of what IFC2X3 lacks says the same as the templates.
      assert.ok(!Object.values(got.IfcPile.Pset_PileCommon).some((p) => p.versions.includes('IFC2X3'))); assert.ok(got['IfcCovering.CEILING'].Pset_CoveringCommon.FireRating.versions.includes('IFC2X3'));
      return Object.keys(got).map((k) => k + ' ' + Object.keys(got[k]).length).join(', ');
    } finally { sheet.forget(); }
  }, 300000);

  test('requirement sheet: a quantity stands in BaseQuantities by its older name in IFC2X3, and the check finds it there (P-1152)', async (assert) => {
    const { sheet, tables } = await parts();
    const list = sheet.read([['Väggar', 'Längd', 'minst 3 m'], ['Bjälklag', 'Tjocklek', '200 mm'], ['Väggar', 'Bärande', 'Ja']], { element: 0, property: 1, value: 2, unit: -1, set: -1 }, tables); for (const x of list) x.on = true;
    const out = sheet.make(list, tables, { title: 'Mängder', date: '2026-12-23', describe }); assert.equal(out.requirements, 3);
    const lint = await D.require('data/ids-lint').lint(out.xml); assert.ok(lint.ok, JSON.stringify(lint.findings)); assert.deepEqual(lint.findings.map((f) => f.rule), []);
    const doc = new DOMParser().parseFromString(out.xml, 'application/xml'); const texts = (el) => (el ? (Array.from(el.querySelectorAll('*'), (e) => e.getAttribute('value')).filter(Boolean).join('|') || el.textContent.trim()) : '');
    const asked = (part, version) => Array.from(doc.querySelectorAll('specification')).filter((x) => x.getAttribute('name') === part && x.getAttribute('ifcVersion').split(' ').includes(version)).flatMap((x) => Array.from(x.querySelectorAll('requirements > property'), (p) => texts(p.querySelector('propertySet')) + '.' + texts(p.querySelector('baseName'))));
    assert.deepEqual(asked('Väggar', 'IFC2X3'), ['BaseQuantities.NominalLength|Length', 'Pset_WallCommon.LoadBearing']); assert.deepEqual(asked('Väggar', 'IFC4'), ['Qto_WallBaseQuantities.Length', 'Pset_WallCommon.LoadBearing']);
    assert.deepEqual([asked('Bjälklag', 'IFC2X3'), asked('Bjälklag', 'IFC4X3_ADD2')], [['BaseQuantities.NominalWidth|Width|Depth'], ['Qto_SlabBaseQuantities.Depth']]);
    const old = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).replace(/FILE_SCHEMA\(\('[^']*'\)\)/, "FILE_SCHEMA(('IFC2X3'))").replace(/'Qto_WallBaseQuantities'/g, "'BaseQuantities'").replace(/IFCQUANTITYLENGTH\('Length'/g, "IFCQUANTITYLENGTH('NominalLength'");
    const walls = async (text) => (await D.require('data/ids-check').run(new TextEncoder().encode(text), out.xml)).summary.specs.filter((s) => s.name === 'Väggar' && s.applicable > 0).map((s) => s.status);
    assert.deepEqual(await walls(old), [true], 'the walls of 4 m by the older name'); assert.deepEqual(await walls(old.replace(/'BaseQuantities'/g, "'Qto_WallBaseQuantities'")), [false], 'not where IFC2X3 has no such set');
    return 'ok';
  }, 60000);

  test('requirement sheet: rows are approved and corrected in the dialog, and the file opens in Kontrollera (P-1110)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const made = [];
    const { sheet } = await parts(); const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge); const real = bridge.runIfcClassSets; sheet.forget();
    bridge.runIfcClassSets = async (classes) => Object.fromEntries(classes.map((c) => [c, c === 'IfcColumn' ? { Pset_ColumnCommon: { Roll: { types: ['IFCPLANEANGLEMEASURE'], versions: ['IFC4'] } } } : {}]));
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const csv = ['Nr;Byggdel;Egenskap;Krav;Enhet', '1;Ytterväggar;U-värde;≤ 0,18;W/m²K', '2;;Brandklass;minst EI 60;', '3;Innerdörrar;Brandklass;EI 30 eller EI 60;', '4;;Bredd;900;', '5;Dörrar mot trapphus;Självstängande;Ja;', '6;Fönster;Glasandel;minst 25;%', '7;Bjälklag;Tjocklek;200, 250;mm', '8;Rum;Area;7 eller mer;m²', '9;Planteringar;Höjd;2;m', '10;Pelare;Utseende;Slät;'].join('\n');
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await importer.run(new File([csv], 'krav.csv'), {}, null, 'Kravlista Kvarnen'); made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the table'); const before = (await datasets.get(ds.id)).updatedAt;
      shell.store.set({ selectedId: ds.id }); await shell.activate('kontrollera');
      const open = await waitFor(() => root.querySelector('[data-card="requirement-sheet"]:not([hidden]) [data-reqsheet-open]'), 20000, 'the card');
      assert.ok(root.querySelector('[data-reqsheet-head]').hidden, 'one way in, not two');
      /** @type {any} */ (open.querySelector('button')).click();
      const dlg = () => /** @type {any} */ (document.querySelector('dialog[open]')); const at = (sel) => /** @type {any} */ (dlg().querySelector(sel)); const press = (sel) => { const x = at(sel); (x.querySelector('button') || x).click(); };
      await waitFor(() => dlg() && at('[data-reqsheet-row]'), 20000, 'the rows');
      const states = () => Object.fromEntries(['ok', 'check', 'none'].map((k) => [k, dlg().querySelectorAll(`[data-reqsheet-row][data-state="${k}"]`).length]));
      assert.deepEqual(states(), { ok: 5, check: 3, none: 2 }); assert.equal(at('[data-reqsheet-count]').getAttribute('data-reqsheet-count'), '5', 'only what is known is on');
      assert.equal(at('[data-reqsheet-row="5"] [data-reqsheet-note="left"]').textContent, t('reqsheet.note.left', { left: 'mot trapphus' }));
      // One guess is approved, and an unreadable row is corrected in its own words.
      const sw = at('[data-reqsheet-row="2"] [data-reqsheet-use]'); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
      press('[data-reqsheet-fix="10"]');
      let field = at('[data-reqsheet-editor="10"] [data-reqsheet-edit="property"]'); assert.equal(field.value, 'Utseende');
      // The standard's sets are read when the person asks for them, and its properties are then chosen from a list (P-1149).
      press('[data-reqsheet-editor="10"] [data-reqsheet-standard]'); const pick = await waitFor(() => at('[data-reqsheet-editor="10"] [data-reqsheet-pick]'), 5000, 'the list of properties');
      pick.value = 'Pset_ColumnCommon.Roll'; pick.dispatchEvent(new Event('change', { bubbles: true })); field = at('[data-reqsheet-editor="10"] [data-reqsheet-edit="property"]'); assert.equal(field.value, 'Pset_ColumnCommon.Roll');
      field.value = 'Bärande'; field.dispatchEvent(new Event('input', { bubbles: true })); assert.ok(at('[data-reqsheet-now]').textContent.includes(t('reqsheet.why.bool')), 'told as it is written');
      const value = at('[data-reqsheet-editor="10"] [data-reqsheet-edit="value"]'); value.value = 'Ja'; value.dispatchEvent(new Event('input', { bubbles: true })); assert.ok(at('[data-reqsheet-now]').textContent.includes('Pset_ColumnCommon.LoadBearing'));
      press('[data-reqsheet-done]'); assert.deepEqual(states(), { ok: 6, check: 3, none: 1 }); assert.equal(at('[data-reqsheet-count]').getAttribute('data-reqsheet-count'), '7');
      /** @type {any} */ (dlg().querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
      const now = await waitFor(async () => { const d = await datasets.get(shell.store.get().selectedId).catch(() => null); return d && d.kind === 'ids' ? d : null; }, 30000, 'the IDS chosen'); made.push(now.id);
      // The card is drawn anew when the IDS is saved: the one that stands there is read.
      const lint = /** @type {any} */ (await waitFor(() => root.querySelector('[data-ids-lint]'), 30000, 'the IDS with its lint')); assert.equal(lint.getAttribute('data-ids-lint-ok'), 'true', lint.textContent);
      const rest = (await datasets.list('all')).find((d) => d.name === t('reqsheet.rest', { name: 'Kravlista Kvarnen' })); assert.ok(rest, 'the list of what did not follow'); made.push(rest.id);
      const rows = await datasets.query(rest.id); assert.deepEqual(rows.map((r) => [r[0], r[5]]), [[4, t('reqsheet.why.notapproved')], [5, t('reqsheet.why.notapproved')], [9, t('reqsheet.why.class')]]);
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the table is as it was');
      return 'ok';
    } finally { bridge.runIfcClassSets = real; sheet.forget(); for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close(); root.remove(); for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);
})();
