// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * bSDD as the tests and the pictures meet it: its answers, in the forms its documentation gives, at a virtual address (made-up
 * dictionaries, and the names of IFC and of the one the app keeps out), a small model with a class of one of them, and what Python would
 * say of its wall. Nothing goes to the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/bsdd-service', [], () => {
    const BASE = 'dataspatium-asset://tests/bsddklass';
    const ID = 'https://identifier.buildingsmart.org/uri/';
    const HUS = ID + 'test/hus/1.0'; const NOR = ID + 'test/nor/2'; const OLD = ID + 'test/gammal/1'; const IFC = ID + 'buildingsmart/ifc/4.3'; const CCI = ID + 'molio/cciconstruction/1.0';
    const DICTS = [
      { uri: HUS, name: 'Hus', version: '1.0', organizationNameOwner: 'Husgruppen', defaultLanguageCode: 'EN', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', status: 'Active', isLatestVersion: true, availableLanguages: [{ code: 'EN', name: 'English' }, { code: 'sv-SE', name: 'Swedish' }] },
      { uri: NOR, name: 'Nor', version: '2', organizationNameOwner: 'Norgruppen', defaultLanguageCode: 'nb-NO', license: 'MIT', status: 'Active', isLatestVersion: true, availableLanguages: [{ code: 'nb-NO', name: 'Norwegian' }] },
      { uri: OLD, name: 'Gammal', version: '1', organizationNameOwner: 'Husgruppen', defaultLanguageCode: 'EN', license: 'MIT', status: 'Inactive', isLatestVersion: false, availableLanguages: [] },
      { uri: IFC, name: 'IFC', version: '4.3', organizationNameOwner: 'buildingSMART International', defaultLanguageCode: 'EN', license: 'CC BY-ND 4.0', status: 'Preview', isLatestVersion: true, availableLanguages: [{ code: 'sv-SE', name: 'Swedish' }] },
      { uri: CCI, name: 'CCI Construction', version: '1.0', organizationNameOwner: 'Molio', defaultLanguageCode: 'EN', license: 'MIT', status: 'Active', isLatestVersion: true, availableLanguages: [] },
    ];
    const prop = (o) => Object.assign({ propertyUri: `${HUS}/prop/${o.propertyCode}`, propertyValueKind: 'Single' }, o);
    const PROPS = [
      prop({ name: 'Fire Rating', propertyCode: 'FireRating', propertySet: 'Pset_WallCommon', dataType: 'String', ifcDataType: 'IfcLabel', allowedValues: [{ value: 'EI30' }, { value: 'EI60' }], predefinedValue: 'EI60', definition: 'Fire class of the wall' }),
      prop({ name: 'Load Bearing', propertyCode: 'LoadBearing', propertySet: 'Pset_WallCommon', dataType: 'Boolean' }),
      prop({ name: 'Is External', propertyCode: 'IsExternal', propertySet: 'Pset_WallCommon', dataType: 'Boolean' }),
      prop({ name: 'Studs', propertyCode: 'StudDistance', propertySet: 'Hus_Vagg', dataType: 'Real', ifcDataType: 'IfcLengthMeasure', units: ['mm'], minInclusive: 300, maxInclusive: 600, isRequired: true }),
      prop({ name: 'Layers', propertyCode: 'Layers', propertySet: 'Hus_Vagg', dataType: 'Integer', minExclusive: 0 }),
      prop({ name: 'Mark', propertyCode: 'Mark', propertySet: 'Hus_Vagg', dataType: 'String', pattern: 'V[0-9]+' }),
      prop({ name: 'Sound', propertyCode: 'Sound', propertySet: '', dataType: 'Real', units: ['dB'] }),
      prop({ name: 'Slope', propertyCode: 'Slope', propertySet: 'Pset_RoofCommon', dataType: 'Real' }),
      prop({ name: 'Name', propertyCode: 'Name', propertySet: 'Attributes', dataType: 'String' }),
      prop({ name: 'Net Area', propertyCode: 'NetSideArea', propertySet: 'Qto_WallBaseQuantities', dataType: 'Real' }),
      prop({ name: 'Colours', propertyCode: 'Colours', propertySet: 'Hus_Vagg', dataType: 'String', propertyValueKind: 'List' }),
    ];
    const WALL = `${HUS}/class/V1`; const NORWALL = `${NOR}/class/N9`;
    const named = (sv, lang) => (lang === 'sv-SE' ? { name: sv ? 'Innervägg' : 'Väggar', definition: 'En vägg inne i huset' } : { name: sv ? 'Inner wall' : 'Walls', definition: 'A wall inside the building' });
    const asked = /** @type {URL[]} */ ([]); const state = { status: 200 };
    const json = (data, code = 200) => ({ kind: 'text', data: JSON.stringify(data), status: code });
    D.net.virtual('tests/bsddklass/', async (url) => {
      const u = new URL(String(url).replace('dataspatium-asset://', 'http://')); const g = (k) => u.searchParams.get(k) || ''; const at = u.pathname.replace(/^.*\/api\//, '');
      asked.push(u);
      if (state.status !== 200) return json({ message: 'slow down' }, state.status);
      if (at === 'Dictionary/v1') return json({ dictionaries: g('Uri') ? DICTS.filter((d) => d.uri === g('Uri')) : DICTS });
      if (at === 'Dictionary/v1/Classes') {
        if (g('ClassType') === 'GroupOfProperties') return json({ name: 'Hus', classes: [{ uri: HUS + '/class/G1', code: 'G1', name: 'Wall properties', classType: 'GroupOfProperties' }], classesTotalCount: 1 });
        if (g('Uri') !== HUS) return json({ name: 'Nor', classes: [], classesTotalCount: 0 });
        const all = Array.from({ length: 60 }, (_x, i) => ({ uri: i ? `${HUS}/class/V${i + 1}` : WALL, code: `V${i + 1}`, name: i ? `Wall ${i + 1}` : named(true, g('languageCode')).name, classType: 'Class', descriptionPart: '' }));
        return json({ name: 'Hus', classes: all.slice(Number(g('Offset')), Number(g('Offset')) + Number(g('Limit'))), classesTotalCount: all.length });
      }
      if (at === 'Class/Search/v1') return json({ classes: [{ uri: WALL, referenceCode: 'V1', name: 'Inner wall', dictionaryUri: HUS, dictionaryName: 'Hus' }, { uri: CCI + '/class/B', name: 'Wall', dictionaryUri: CCI }], totalCount: 2 });
      if (at === 'Class/v1') {
        if (g('Uri') === NORWALL) return json({ uri: NORWALL, name: 'Innervegg', code: 'N9', dictionaryUri: NOR, definition: 'En vegg', hierarchy: [{ level: 1, uri: NORWALL, name: 'Innervegg', code: 'N9' }] });
        if (g('Uri') !== WALL) return json({ message: 'not found', statusCode: 400 }, 400);
        return json(Object.assign({ uri: WALL, code: 'V1', dictionaryUri: HUS, status: 'Active', relatedIfcEntityNames: ['IfcWall'], hierarchy: [{ level: 1, uri: HUS + '/class/V', code: 'V', name: named(false, g('languageCode')).name }, { level: 2, uri: WALL, code: 'V1', name: 'x' }] }, named(true, g('languageCode'))));
      }
      if (at === 'Class/Properties/v1') return json({ classProperties: g('ClassUri') === NORWALL ? [] : PROPS, totalCount: g('ClassUri') === NORWALL ? 0 : PROPS.length });
      if (at === 'Class/Relations/v1') return json({ classRelations: g('GetReverseRelations') === 'true' ? [{ relationType: 'IsEqualTo', classUri: NORWALL, className: 'Innervegg', dictionaryUri: NOR }] : [{ relationType: 'HasReference', classUri: CCI + '/class/B', className: 'Wall', dictionaryUri: CCI }, { relationType: 'HasReference', classUri: OLD + '/class/A', className: 'Old', dictionaryUri: OLD }], totalCount: 2 });
      if (at === 'TextSearch/v2') return json({ dictionaries: DICTS, classes: /vägg/i.test(g('SearchText')) ? [{ uri: WALL, code: 'V1', name: 'Innervägg', dictionaryUri: HUS, description: 'En vägg inne i huset' }] : undefined, properties: [{ uri: HUS + '/prop/FireRating', code: 'FireRating', name: 'Fire Rating', dictionaryUri: HUS }] });
      if (at === 'Property/v5') return json(Object.assign({}, PROPS[0], { uri: g('uri'), code: 'FireRating', propertyCode: undefined, propertySet: undefined }));
      if (at === 'Property/Classes/v1') return json({ propertyClasses: [{ uri: 'a', propertySet: 'Pset_SlabCommon' }, { uri: 'b', propertySet: 'Pset_WallCommon' }, { uri: 'c', propertySet: 'Pset_WallCommon' }] });
      return json({ message: 'unknown ' + at }, 404);
    });
    const TEMPLATE = { name: 'Pset_WallCommon', template_type: 'PSET_TYPEDRIVENOVERRIDE', properties: [{ name: 'FireRating', kind: 'text' }, { name: 'LoadBearing', kind: 'boolean' }, { name: 'IsExternal', kind: 'boolean' }, { name: 'Height', kind: 'number', unit: 'm' }] };
    /** The model: two walls and a slab, and a class of the test's dictionary on the second wall. */
    async function made() {
      const text = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('k.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\n#2=IFCUNITASSIGNMENT((#1));\n#3=IFCPROJECT('1BsddAndraProv00000003',$,'Hus',$,$,$,$,$,#2);
#6=IFCWALL('1BsddAndraProv00000006',$,'V1',$,$,#92,$,$,$);\n#7=IFCWALL('1BsddAndraProv00000007',$,'V2',$,$,#92,$,$,$);\n#8=IFCSLAB('1BsddAndraProv00000008',$,'B1',$,$,#92,$,$,$);
#20=IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$);\n#21=IFCPROPERTYSET('1BsddAndraProv00000021',$,'Pset_WallCommon',$,(#20));\n#22=IFCRELDEFINESBYPROPERTIES('1BsddAndraProv00000022',$,$,$,(#7),#21);
#90=IFCCARTESIANPOINT((0.,0.,0.));\n#91=IFCAXIS2PLACEMENT3D(#90,$,$);\n#92=IFCLOCALPLACEMENT($,#91);
#80=IFCCLASSIFICATION('Husgruppen','1.0',$,'Hus',$,'${HUS}',$);\n#81=IFCCLASSIFICATIONREFERENCE($,'V1','Inner wall',#80,$,$);\n#85=IFCRELASSOCIATESCLASSIFICATION('1BsddAndraProv00000085',$,$,$,(#7),#81);\nENDSEC;\nEND-ISO-10303-21;\n`;
      return D.require('io/import').run(new File([text], 'bsddklass.ifc'), { format: 'ifc' }, null, 'bsddklass');
    }
    const INFO = { parameters: { id: 6, kind: 'wall', name: 'V1', thickness: 0.2, height: 2.7, type: null }, types: [], templates: [TEMPLATE], storeys: [], storey: null, material: { kind: 'material', name: 'Betong' }, classes: [{ system: 'Hus', edition: '1.0', code: 'V1', name: 'Inner wall', from_type: false }],
      materialClasses: { materials: ['Betong'], classes: [] }, resourceSets: { materialTemplates: [], profileTemplates: [], materials: [{ name: 'Betong', sets: [] }], profiles: [] }, systems: [{ name: 'Hus', edition: '1.0' }], typed: null,
      sets: [{ name: 'Pset_WallCommon', qto: false, on: 'element', properties: [{ name: 'LoadBearing', value: false, simple: true }] }] };
    return { BASE, ID, HUS, NOR, OLD, IFC, CCI, WALL, NORWALL, TEMPLATE, INFO, asked, state, made };
  });
})();
