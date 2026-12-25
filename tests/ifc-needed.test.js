// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for an IFC file with only what an IDS file asks for (P-435, data/ifc-needed): the properties an IDS names, sets and relations
 * that fall, shared sets and properties, types' lists, and that all else is the file's own bytes. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => new Promise((resolve, reject) => D.ensure(['kontrollera', 'import'], () => resolve(null)).catch(reject));
  const enc = (s) => new TextEncoder().encode(s); const dec = (b) => new TextDecoder().decode(b);
  const FILE = ['ISO-10303-21;', 'HEADER;', "FILE_NAME('a (b), #5','',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', "#1=IFCWALL('g1',$,'Vägg #20;',$,$,$,$,$,$);",
    "#2=IFCWALLTYPE('g2',$,'T',$,$,(#10,#11),$,$,$,.SOLIDWALL.);", "#3=IFCWALLTYPE('g3',$,'T',$,$,(#11),$,$,$,.SOLIDWALL.);", "#10=IFCPROPERTYSET('p1',$,'Pset_WallCommon',$,(#20,#21));", "#11=IFCPROPERTYSET('p2',$,'\\X2\\00C5\\X0\\k',$,(#22,#23));",
    "#12=IFCELEMENTQUANTITY('p3',$,'Qto_WallBaseQuantities',$,$,(#24));", "#13=IFCPROPERTYSET('p4',$,'Annan',$,(#21));", "#20=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);", "#21=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$);",
    "#22=IFCPROPERTYSINGLEVALUE('X',$,IFCLABEL('å);,'),$);", "#23=IFCCOMPLEXPROPERTY('Y',$,'u',(#25));", "#24=IFCQUANTITYLENGTH('Length',$,$,1.,$);", "#25=IFCPROPERTYSINGLEVALUE('Z',$,IFCLABEL('z'),$);",
    "#30=IFCRELDEFINESBYPROPERTIES('r1',$,$,$,(#1),#10);", "#31=IFCRELDEFINESBYPROPERTIES('r2',$,$,$,(#1),#11);", "#32=IFCRELDEFINESBYPROPERTIES('r3',$,$,$,(#1),IFCPROPERTYSETDEFINITIONSET((#12,#13)));", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  const lines = (s) => new Map(s.split('\n').filter((l) => l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l]));

  test('ifc needed: the properties asked for stay, what then joins nothing goes, and the rest is the file\'s own bytes', async (assert) => {
    await load();
    const needed = D.require('data/ifc-needed');
    const r = await needed.filter(enc(FILE), [{ sets: ['Pset_WallCommon'], names: ['IsExternal'] }, { sets: ['Annan'], names: null }]);
    const before = lines(FILE); const after = lines(dec(r.bytes));
    assert.deepEqual(Array.from(after.keys()), ['#1', '#2', '#3', '#10', '#13', '#20', '#21', '#30', '#32'], 'LoadBearing stays, since another set holds it');
    assert.equal(after.get('#10'), "#10=IFCPROPERTYSET('p1',$,'Pset_WallCommon',$,(#20));");
    assert.equal(after.get('#2'), "#2=IFCWALLTYPE('g2',$,'T',$,$,(#10),$,$,$,.SOLIDWALL.);"); assert.equal(after.get('#3'), "#3=IFCWALLTYPE('g3',$,'T',$,$,$,$,$,$,.SOLIDWALL.);", 'a type without sets has none');
    assert.equal(after.get('#32'), "#32=IFCRELDEFINESBYPROPERTIES('r3',$,$,$,(#1),IFCPROPERTYSETDEFINITIONSET((#13)));");
    for (const id of ['#1', '#13', '#20', '#21', '#30']) assert.equal(after.get(id), before.get(id));
    assert.deepEqual(r.count, { sets: 4, setsGone: 2, properties: 6, propertiesGone: 4 });
    const all = await needed.filter(enc(FILE), [{ sets: null, names: null }]);
    assert.equal(dec(all.bytes), FILE, 'when everything is asked for the file is itself');
    assert.equal((await needed.filter(enc(FILE), [{ sets: ['Åk'], names: ['X'] }])).count.setsGone, 3, 'a name in STEP\'s own escapes is read');
  });

  test('ifc needed: what an IDS file names, in what it applies to and what it requires', async (assert) => {
    await load();
    const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`;
    const prop = (set, name, how = 'required') => `<ids:property cardinality="${how}"><ids:propertySet>${set}</ids:propertySet><ids:baseName>${name}</ids:baseName></ids:property>`;
    const need = await D.require('io/importers/ids').needed(`<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><ids:info><ids:title>B</ids:title></ids:info><ids:specifications>
      <ids:specification name="V" ifcVersion="IFC4"><ids:applicability><ids:entity><ids:name>${v('IFCWALL')}</ids:name></ids:entity><ids:property><ids:propertySet>${v('A')}</ids:propertySet><ids:baseName>${v('Typ')}</ids:baseName></ids:property></ids:applicability>
      <ids:requirements>${prop(v('B'), '<xs:restriction><xs:enumeration value="X"/><xs:enumeration value="Y"/></xs:restriction>', 'optional')}${prop('<xs:restriction><xs:pattern value="C.*"/></xs:restriction>', v('Z'))}${prop(v('D'), v('Q'), 'prohibited')}</ids:requirements></ids:specification></ids:specifications></ids:ids>`);
    assert.deepEqual(need, [{ sets: ['A'], names: ['Typ'] }, { sets: ['B'], names: ['X', 'Y'] }, { sets: null, names: ['Z'] }]);
  });
})();
