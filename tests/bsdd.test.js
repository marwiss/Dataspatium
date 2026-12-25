// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of bSDD as requirements: a class read with its values and bounds, an IDS file made from classes and properties (data/bsdd-ids,
 * P-393), a model's classes and values tried against bSDD (data/bsdd-check, P-499), and the card in Kontrollera with both. bSDD's
 * answers are stubs at a virtual address; nothing goes to the network. The one live test is by hand only (P-1011): start
 * `python tools/db_bridge.py --port 8791 --token <a throwaway word> --allow-host api.bsdd.buildingsmart.org` and open
 * `tests/index.html?files=bsdd&bsdd=8791:<the word>`; it reads the open dictionaries (api/bsdd OPEN_DICTIONARIES) and nothing else.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const bsdd = D.require('api/bsdd');
  const maker = D.require('data/bsdd-ids');
  const check = D.require('data/bsdd-check');
  const idsCheck = D.require('data/ids-check');
  const BASE = 'dataspatium-asset://tests/bsdd';
  const DICT = 'https://identifier.buildingsmart.org/uri/test/hus/1.0';
  const DOOR = { uri: DICT + '/class/D1', name: 'Branddörr', code: 'D1', dictionaryUri: DICT, dictionaryName: 'Hus', definition: 'En dörr med brandklass', relatedIfcEntityNames: ['IfcDoor'], classProperties: [
    { name: 'Fire Rating', propertyCode: 'FireRating', propertySet: 'Pset_DoorCommon', dataType: 'String', propertyUri: DICT + '/prop/FireRating', isRequired: true, allowedValues: [{ value: 'EI30' }, { value: 'EI60' }] },
    { name: 'IsExternal', propertySet: 'Pset_DoorCommon', dataType: 'Boolean', propertyUri: DICT + '/prop/IsExternal', predefinedValue: 'FALSE' },
    { name: 'Bredd', propertySet: 'Hus_Dörr', dataType: 'Real', units: ['mm'], minInclusive: 800, maxInclusive: 1200 },
    { name: 'Ljud', propertySet: '', dataType: 'Real', units: ['dB'], minInclusive: 30 },
    { name: 'Littera', propertySet: 'Hus_Dörr', dataType: 'String', pattern: 'D[0-9]+' },
  ] };
  const PART = { uri: DICT + '/class/P9', name: 'Innervägg', code: 'P9', dictionaryUri: DICT, dictionaryName: 'Hus', relatedIfcEntityNames: ['IfcWallPARTITIONING', 'IfcCovering'], classProperties: [] };
  const asked = [];
  const json = (data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  D.net.virtual('tests/bsdd/', async (url) => {
    const u = new URL(String(url).replace('dataspatium-asset://', 'http://'));
    // As the service answers: a class without its properties, which are asked for by themselves.
    const whole = [DOOR, PART].find((c) => c.uri === u.searchParams.get('ClassUri'));
    if (u.pathname.endsWith('/Class/Properties/v1')) return json({ classUri: u.searchParams.get('ClassUri'), classProperties: whole.classProperties, totalCount: whole.classProperties.length });
    asked.push(u.searchParams.get('Uri') || u.pathname);
    if (u.pathname.endsWith('/TextSearch/v2')) return json({ dictionaries: [{ uri: DICT, name: 'Hus' }], classes: [DOOR, PART].map((c) => ({ uri: c.uri, name: c.name, code: c.code, dictionaryUri: DICT })) });
    if (u.pathname.endsWith('/Dictionary/v1')) return json({ dictionaries: [{ uri: DICT, name: 'Hus', version: '1.0' }] });
    const cls = [DOOR, PART].find((c) => c.uri === u.searchParams.get('Uri'));
    return cls ? json(Object.assign({}, cls, { classProperties: undefined })) : json({ message: 'Class not found', statusCode: 400 }, 400);
  });
  const guid = (n) => '1BsddKontrollProv0000' + String(n);
  const props = (n, rating, external, width, mark) => `#${n}0=IFCPROPERTYSINGLEVALUE('FireRating',$,${rating ? `IFCLABEL('${rating}')` : '$'},$);
#${n}1=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.${external}.),$);
#${n}2=IFCPROPERTYSINGLEVALUE('Bredd',$,IFCLENGTHMEASURE(${width}.),$);
#${n}3=IFCPROPERTYSINGLEVALUE('Littera',$,IFCLABEL('${mark}'),$);
#${n}4=IFCPROPERTYSET('0BsddKontrollProv000${n}4',$,'Pset_DoorCommon',$,(#${n}0,#${n}1));
#${n}5=IFCPROPERTYSET('0BsddKontrollProv000${n}5',$,'Hus_D\\X2\\00F6\\X0\\rr',$,(#${n}2,#${n}3));
#${n}6=IFCRELDEFINESBYPROPERTIES('0BsddKontrollProv000${n}6',$,$,$,(#${n}),#${n}4);
#${n}7=IFCRELDEFINESBYPROPERTIES('0BsddKontrollProv000${n}7',$,$,$,(#${n}),#${n}5);`;
  /** Two doors and a wall of the class D1 (the second door breaks every value), one of a class bSDD has not, and one system without an address. */
  const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('b.ifc','2026-12-23T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('${guid(3)}',$,'Hus',$,$,$,$,$,#2);
#4=IFCDOOR('${guid(4)}',$,'D-ok',$,$,$,$,$,$,$,$,$,$);
#5=IFCDOOR('${guid(5)}',$,'D-fel',$,$,$,$,$,$,$,$,$,$);
#6=IFCWALL('${guid(6)}',$,'V',$,$,$,$,$,$);
#7=IFCWALL('${guid(7)}',$,'V2',$,$,$,$,$,$);
${props(4, 'EI30', 'F', 900, 'D12')}
${props(5, 'E15', 'T', 700, 'X1')}
#80=IFCCLASSIFICATION('Test','1.0',$,'Hus',$,'${DICT}',$);
#81=IFCCLASSIFICATIONREFERENCE($,'D1','Dörr',#80,$,$);
#82=IFCCLASSIFICATIONREFERENCE('${DICT}/class/Z0','Z0','Okänd',#80,$,$);
#83=IFCCLASSIFICATION($,$,$,'Eget',$,$,$);
#84=IFCCLASSIFICATIONREFERENCE($,'E1','Egen',#83,$,$);
#85=IFCRELASSOCIATESCLASSIFICATION('${guid(8)}',$,$,$,(#4,#5,#6),#81);
#86=IFCRELASSOCIATESCLASSIFICATION('${guid(9)}',$,$,$,(#7),#82);
#87=IFCRELASSOCIATESCLASSIFICATION('${guid(1)}',$,$,$,(#7),#84);
ENDSEC;
END-ISO-10303-21;
`.replace(/[åäöÅÄÖ]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`);
  const from = async (fn) => { bsdd.setBase(BASE); try { return await fn(); } finally { bsdd.setBase(null); } };
  const wait = async (fn, label) => { const end = Date.now() + 15000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();

  test('bsdd: an IDS made of classes asks what the class says, with its addresses, in SI units and per IFC version', async (assert) => {
    const [door, part] = await from(async () => [await bsdd.classOf(DOOR.uri), await bsdd.classOf(PART.uri)]);
    assert.deepEqual([door.dictionary, door.ifc, door.properties[0].required, door.properties[0].values, door.properties[2].bounds, door.properties[2].unit], ['Hus', ['IfcDoor'], true, ['EI30', 'EI60'], { minInclusive: 800, maxInclusive: 1200 }, 'mm']);
    const tables = await D.require('data/ids-lint').tables();
    const chosen = [{ cls: door, properties: door.properties }, { cls: part, properties: [] }];
    const byIfc = maker.make({ title: 'Krav & prov', form: 'ifc', classes: chosen }, tables);
    const read = await idsCheck.parse(byIfc.xml);
    assert.equal(read.title, 'Krav & prov');
    assert.deepEqual(read.specs.map((s) => [s.name, s.requirements.length]), [['D1 Branddörr', 6], ['P9 Innervägg: IFCWALL.PARTITIONING', 1], ['P9 Innervägg: IFCCOVERING', 1]]);
    assert.deepEqual(byIfc.notes, [{ class: 'D1 Branddörr', note: 'set', property: 'Ljud' }], 'a level in dB has one unit');
    assert.ok(byIfc.xml.includes('<xs:minInclusive value="30"/>'), 'and is asked for');
    const asked = (over) => { const said = []; const xml = maker.propertyFacet(Object.assign({ name: 'X', code: 'X', propertySet: 'S', dataType: 'Real', bounds: {} }, over), 'required', (n) => said.push(n)); return said.join() || /(?:simpleValue>|minInclusive value=")([-\d.]+)/.exec(xml.split('</baseName>')[1])[1]; };
    assert.deepEqual([asked({ unit: '°C', value: '20' }), asked({ unit: 'W/(m² K)', value: '0.18' }), asked({ unit: 'kWh', bounds: { minInclusive: 2 } }), asked({ unit: 'm³/h', value: '36' }), asked({ unit: '%', value: '50' })], ['293.15', '0.18', '7200000', '0.01', 'unit'], 'other units in SI (P-1012)');
    assert.ok(maker.propertyFacet({ name: 'X', propertySet: 'S', dataType: 'Real', ifcType: 'IfcPowerMeasure', unit: 'kW', value: '2' }).includes('dataType="IFCPOWERMEASURE"'), 'the data type as IDS writes it');
    assert.ok(byIfc.xml.includes('<baseName><simpleValue>FireRating</simpleValue>') && !byIfc.xml.includes('Fire Rating'), 'the name an IFC file has, bSDD\'s code, not the one people read');
    assert.ok(byIfc.xml.includes(`<classification uri="${DOOR.uri}" cardinality="required">`) && byIfc.xml.includes(`uri="${DICT}/prop/FireRating"`), 'the addresses stand on the facets');
    assert.ok(byIfc.xml.includes('<xs:minInclusive value="0.8"/><xs:maxInclusive value="1.2"/>'), 'bounds in metres');
    assert.ok(/IFCWALL\.PARTITIONING" ifcVersion="IFC4 IFC4X3_ADD2"/.test(byIfc.xml), 'a predefined type IFC2X3 has not is asked for only where it exists');
    const lint = await D.require('data/ids-lint').lint(byIfc.xml);
    assert.deepEqual(lint.findings.filter((f) => f.severity === 'error'), []);
    const byClass = maker.make({ title: 'K', form: 'class', classes: chosen }, tables);
    assert.deepEqual([byClass.specifications, byClass.notes.pop()], [1, { class: 'P9 Innervägg', note: 'nothing' }]);
    const got = await idsCheck.run(new TextEncoder().encode(IFC), byClass.xml);
    const state = (name) => got.rows.filter((r) => r[5] === name).map((r) => r[2] === 'godkänd');
    assert.deepEqual([state('D-ok').filter(Boolean).length, state('D-fel').filter(Boolean).length], [4, 0], 'only the sound property, which no door has, fails on the right door');
    assert.equal(maker.make({ title: 'K', form: 'class', classes: [] }, tables).xml, '');
  });

  test('bsdd: a class of the dictionary IFC is the IFC class itself, and a name bSDD writes with its predefined type is split', async (assert) => {
    const tables = await D.require('data/ids-lint').tables();
    assert.deepEqual(['IfcWall', 'IfcWallSOLIDWALL', 'IfcWall.SOLIDWALL', 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcKerb', 'IfcNothing'].map((n) => { const e = maker.ifcClassOf(n, tables); return e && [e.entity, e.predefined, e.versions.join(' ')]; }),
      [['IFCWALL', '', 'IFC2X3 IFC4 IFC4X3_ADD2'], ['IFCWALL', 'SOLIDWALL', 'IFC4 IFC4X3_ADD2'], ['IFCWALL', 'SOLIDWALL', 'IFC4 IFC4X3_ADD2'], ['IFCKERB', '', 'IFC4X3_ADD2'], null]);
    const ifc = { uri: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall', code: 'IfcWall', name: 'Wall', dictionary: 'IFC', dictionaryUri: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3', ifc: [], definition: '', properties: [] };
    const out = maker.make({ title: 'K', form: 'ifc', classes: [{ cls: ifc, properties: [{ name: 'LoadBearing', propertySet: 'Pset_WallCommon', dataType: 'Boolean', values: [], bounds: {}, value: '', uri: '' }] }] }, tables);
    assert.ok(out.specifications === 1 && !/<classification/.test(out.xml) && /dataType="IFCBOOLEAN"/.test(out.xml), out.xml);
  });

  const made = [];
  test('bsdd: a model\'s classes are looked up once each, and what carries them is tried against class, values, bounds and pattern', async (assert) => {
    const meta = await D.require('io/import').run(new File([IFC], 'bsddprov.ifc'), { format: 'ifc' }, null, 'bsddprov');
    made.push(meta.id);
    check.forget(); asked.length = 0;
    const r = await from(() => check.run(meta.id));
    assert.deepEqual(asked, [DOOR.uri, DICT + '/class/Z0']);
    assert.deepEqual(r.classes.map((c) => [c.code, c.state, c.elements]), [['E1', 'noaddress', null], ['D1', 'name', 3], ['Z0', 'missing', null]]);
    assert.deepEqual(r.unread, ['Eget']);
    assert.deepEqual(r.findings.map((f) => [f.kind, f.asks, f.namn]).sort(), [['entity', 'IfcDoor', 'V'], ['missing', 'Pset_DoorCommon.FireRating', 'V'], ['value', 'Hus_Dörr.Bredd', 'D-fel'], ['value', 'Hus_Dörr.Littera', 'D-fel'], ['value', 'Pset_DoorCommon.FireRating', 'D-fel'], ['value', 'Pset_DoorCommon.IsExternal', 'D-fel']]);
    assert.equal(check.tableOf(r).rows.length, 9);
    const said = await from(() => check.run(meta.id, { dictionaries: { Eget: DICT } }));
    assert.ok(said.classes.some((c) => c.code === 'E1' && c.state === 'missing') && !said.unread.length, 'the person says which dictionary a system is');
  });

  test('bsdd: the card asks bSDD only on a press, shows the deviations and makes an IDS dataset of chosen classes', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    try {
      check.forget(); asked.length = 0;
      shell.store.set({ selectedId: made[0] }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'bsdd');
      assert.equal(asked.length, 0, 'nothing is asked before a press');
      bsdd.setBase(BASE);
      press(card.querySelector('[data-bsdd-run]'));
      const result = await wait(() => card.querySelector('[data-bsdd-result]'), 'the result');
      assert.equal(result.getAttribute('data-bsdd-result'), '6');
      assert.equal(card.querySelector('[data-bsdd-findings="value"]').getAttribute('data-bsdd-count'), '4');
      press(card.querySelector('[data-bsdd-ids]'));
      const dialog = await wait(() => document.querySelector('dialog [data-bsdd-ids-dialog]'), 'the dialog');
      const query = /** @type {any} */ (dialog.querySelector('[data-bsdd-query]'));
      query.value = 'dörr'; query.dispatchEvent(new Event('input', { bubbles: true }));
      press(dialog.querySelector('[data-bsdd-search]'));
      press(await wait(() => dialog.querySelector(`[data-bsdd-take="${DOOR.uri}"]`), 'the class found'));
      await wait(() => dialog.querySelector('[data-bsdd-taken]'), 'the class taken');
      const title = /** @type {any} */ (dialog.querySelector('[data-bsdd-title]'));
      title.value = 'Krav på dörrar'; title.dispatchEvent(new Event('input', { bubbles: true }));
      const go = Array.from(dialog.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button, .dm-dialog-actions button')).find((b) => b.textContent.includes(t('bsddids.make')));
      press(/** @type {Element} */ (go));
      const datasets = D.require('data/datasets');
      let ids = null;
      for (const end = Date.now() + 15000; !ids && Date.now() < end;) { ids = (await datasets.list()).find((d) => d.kind === 'ids' && d.name === 'Krav på dörrar'); if (!ids) await new Promise((r) => setTimeout(r, 60)); }
      assert.ok(ids, 'the IDS file is a dataset');
      made.push(ids.id);
      assert.equal(ids.ids.specifications, 1);
    } finally { bsdd.setBase(null); document.querySelectorAll('dialog').forEach((d) => d.remove()); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  });

  const live = /^(\d{4,5}):([\w-]+)$/.exec(new URLSearchParams(location.search).get('bsdd') || '');
  test('bsdd live: without the bridge the refusal says how to fetch, and through it the open dictionaries are read into an IDS (P-1011)', async (assert) => {
    if (!live) return 'skipped: by hand with ?bsdd=<port>:<token>, see the head of the file';
    const bridge = D.require('api/bridge'); bsdd.setBase(null); const notes = [];
    try {
      await bridge.setRelay(false); const no = await bsdd.dictionaries({ uri: bsdd.IFC_DICTIONARY }).then(() => null, (e) => e); assert.ok(no && no.code === 'cors', 'refused with the reason: ' + String(no && no.message)); notes.push(no.message);
      await bridge.connect('http://127.0.0.1:' + live[1], live[2]); await bridge.setRelay(true);
      for (const d of bsdd.OPEN_DICTIONARIES) { const got = await bsdd.dictionaries({ uri: d.uri }); assert.equal(got.length, 1, d.name); assert.ok(String(got[0].name).length > 0, JSON.stringify(got[0])); notes.push(`${got[0].name} ${got[0].version || ''}`); }
      const wall = await bsdd.classOf(bsdd.IFC_DICTIONARY + '/class/IfcWall', { properties: true }); assert.ok(wall.code === 'IfcWall' && wall.properties.length > 10 && wall.properties.some((p) => p.propertySet === 'Pset_WallCommon' && /FireRating/i.test(p.code)), JSON.stringify(wall).slice(0, 600)); notes.push(`IfcWall ${wall.properties.length}`);
      for (const [d, word] of [[bsdd.OPEN_DICTIONARIES[1], 'door'], [bsdd.OPEN_DICTIONARIES[2], 'pump']]) { const found = await bsdd.search(word, { dictionaries: [d.uri], limit: 5 }); const list = Array.isArray(found) ? found : found.classes || []; assert.ok(list.length, `${d.name} ${word}: ${JSON.stringify(found).slice(0, 300)}`); const one = await bsdd.classOf(list[0].uri); assert.ok(one.name && one.code && bsdd.openDictionaryOf({ uri: one.uri }), JSON.stringify(one).slice(0, 300)); notes.push(`${d.name}: ${one.code} ${one.name}`); }
      const made1 = maker.make({ title: 'Levande prov', form: 'ifc', classes: [{ cls: wall, properties: wall.properties.filter((p) => p.propertySet === 'Pset_WallCommon') }] }, await D.require('data/ids-lint').tables()); const read = await idsCheck.parse(made1.xml); assert.ok(read.specs.length >= 1 && read.specs[0].requirements.length >= 5, made1.xml.slice(0, 600)); notes.push(`IDS ${read.specs[0].requirements.length}`);
    } catch (err) { throw new Error(`${notes.length} read before: ${notes.join(" | ")}: ${(err && err.message) || err}`); } finally { await bridge.setRelay(false); await bridge.disconnect().catch(() => {}); }
    return notes.join(' | ');
  }, 180000);

  test('bsdd: cleanup', async () => { for (const id of made) await D.require('data/datasets').remove(id); });
})();
