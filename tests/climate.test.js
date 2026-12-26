// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the preliminary climate declaration (analysis/climate, api/klimatdatabas, ui/analysis/climate-panel), with the
 * network stubbed: the rules on known elements (category, layer, provisional categories that still count), IsExternal derived
 * from the topology and from the wall a door or window sits in, parts and the person's settlement, the quantities from the
 * quantity sets, the extrusions (rectangle, polyline, circle, I-shape through a mapped item, a tilted roof), a door's size or
 * none, the proposals by IfcMaterial.Category and by name, GWP summed per post, category and layer, the database fetched only
 * on the button through the preset (a virtual address here) and refused without consent for the real host, the tool in
 * Analysera, the declaration as it is handed in (P-860), and the decisions with a place in IFC, the materials' resources among them, as steps for Ändringar in Bearbeta
 * (phase 3 d). Own test data only: the IFC is written here and the database's values are made up in Boverket's form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const climate = D.require('analysis/climate');
  const klimatdb = D.require('api/klimatdatabas');
  const declaration = D.require('analysis/climate-declaration');
  const connectors = D.require('api/connectors');
  const consent = D.require('platform/consent');
  const imports = D.require('io/import');
  const model = D.require('data/model');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const BASE = 'dataspatium-asset://tests/klimat';
  const KEYS = ['klimat:databas', 'klimat:resurser', 'klimat:kategorier', 'klimat:epd', 'klimat:byggplats', 'klimat:tidigare'];
  const created = [];
  const saved = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const near = (a, b, tol = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= tol;

  /** A small IFC4 building in millimetres, written for these tests; nothing comes from a real project. */
  function ifcText() {
    const lines = []; let next = 100; let g = 1;
    const add = (text) => { const id = next++; lines.push(`#${id}=${text};`); return id; };
    const G = () => ('0Klimat' + String(g++).padStart(15, '0')).slice(0, 22);
    const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
    const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)')},#${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')}))`);
    const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
    const zDir = add('IFCDIRECTION((0.,0.,1.))');
    const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${zDir},#${add('IFCDIRECTION((1.,0.,0.))')})`);
    const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
    const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
    const project = add(`IFCPROJECT('${G()}',$,'Klimatprojekt',$,$,$,$,(#${context}),#${units})`);
    const place = add(`IFCLOCALPLACEMENT($,#${world})`);
    const site = add(`IFCSITE('${G()}',$,'Tomten',$,$,#${place},$,$,.ELEMENT.,$,$,$,$,$)`);
    const building = add(`IFCBUILDING('${G()}',$,'Klimathuset',$,$,#${place},$,$,.ELEMENT.,$,$,$)`);
    const storey = add(`IFCBUILDINGSTOREY('${G()}',$,'Plan 1',$,$,#${place},$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${project},(#${site}))`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${site},(#${building}))`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${building},(#${storey}))`);
    const p2 = add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},$)`);
    const rep = (kind, items) => add(`IFCSHAPEREPRESENTATION(#${body},'Body','${kind}',(${items.map((i) => '#' + i).join(',')}))`);
    const shape = (...items) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep('SweptSolid', items)}))`);
    const extrude = (profile, depth, dir) => add(`IFCEXTRUDEDAREASOLID(#${profile},#${world},#${dir || zDir},${num(depth)})`);
    const rect = (x, y) => add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${p2},${num(x)},${num(y)})`);
    const el = (cls, name, shapeId, extra) => add(`${cls}('${G()}',$,'${name}',$,$,#${place},${shapeId ? '#' + shapeId : '$'},$${extra ? ',' + extra : ''})`);
    const pset = (name, props, on) => add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${on}),#${add(`IFCPROPERTYSET('${G()}',$,'${name}',$,(${props.map(([n, v]) => '#' + add(`IFCPROPERTYSINGLEVALUE('${n}',$,IFCBOOLEAN(.${v ? 'T' : 'F'}.),$)`)).join(',')}))`)})`);
    const material = (name, category) => add(`IFCMATERIAL('${name}',$,'${category}')`);
    const associate = (on, mat) => add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${on}),#${mat})`);
    const opening = (host) => { const o = add(`IFCOPENINGELEMENT('${G()}',$,'Öppning',$,$,#${place},$,$,.OPENING.)`); add(`IFCRELVOIDSELEMENT('${G()}',$,$,$,#${host},#${o})`); return o; };
    const fill = (o, filler) => add(`IFCRELFILLSELEMENT('${G()}',$,$,$,#${o},#${filler})`);

    const betong = material('Betong', 'concrete');
    const ull = material('Mineralull', 'insulation');
    // The external wall: properties and quantities in the file, two layers.
    const outer = el('IFCWALL', 'Yttervägg', shape(extrude(rect(4000, 200), 2500)), '.SOLIDWALL.');
    pset('Pset_WallCommon', [['IsExternal', true], ['LoadBearing', true]], outer);
    add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${outer}),#${add(`IFCELEMENTQUANTITY('${G()}',$,'Qto_WallBaseQuantities',$,$,(#${add("IFCQUANTITYAREA('NetSideArea',$,$,10.,$)")},#${add("IFCQUANTITYVOLUME('NetVolume',$,$,2.,$)")}))`)})`);
    const layers = add(`IFCMATERIALLAYERSET((#${add(`IFCMATERIALLAYER(#${betong},150.,$,'Stomme',$,'LoadBearing',$)`)},#${add(`IFCMATERIALLAYER(#${ull},50.,$,'Isolering',$,'Insulation',$)`)}),'Yttervägg 200',$)`);
    associate(outer, add(`IFCMATERIALLAYERSETUSAGE(#${layers},.AXIS2.,.POSITIVE.,0.,$)`));
    // An internal wall without LoadBearing: its volume comes from the extrusion.
    const inner = el('IFCWALL', 'Innervägg', shape(extrude(rect(3000, 100), 2500)), '.SOLIDWALL.');
    pset('Pset_WallCommon', [['IsExternal', false]], inner);
    associate(inner, material('Gips', 'gypsum'));
    // A door in the internal wall and a window in the external one, neither with IsExternal.
    const door = el('IFCDOOR', 'Dörr', null, '2100.,900.,.DOOR.,$,$');
    fill(opening(inner), door);
    add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,(#${door}),#${add(`IFCDOORTYPE('${G()}',$,'Innerdörr 9x21',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$)`)})`);
    const windowEl = el('IFCWINDOW', 'Fönster', null, '1200.,1000.,.WINDOW.,$,$');
    fill(opening(outer), windowEl);
    // The base slab: an L-shaped polyline, 24 m², 300 mm thick.
    const points = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 5000], [0, 5000], [0, 0]].map(([x, y]) => '#' + add(`IFCCARTESIANPOINT((${num(x)},${num(y)}))`));
    const lshape = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${add(`IFCPOLYLINE((${points.join(',')}))`)})`);
    const slab = el('IFCSLAB', 'Platta', shape(extrude(lshape, 300)), '.BASESLAB.');
    associate(slab, betong);
    // The roof: a container with a tilted roof slab 200 mm thick over 20 m².
    const roofSlab = el('IFCSLAB', 'Takplatta', shape(extrude(rect(4000, 5000), 250, add('IFCDIRECTION((0.,0.6,0.8))'))), '.ROOF.');
    const roof = el('IFCROOF', 'Tak', null, '.GABLE_ROOF.');
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${roof},(#${roofSlab}))`);
    // A column, round, 300 mm across and 3 m tall, of a material only its category names.
    const column = el('IFCCOLUMN', 'Pelare', shape(extrude(add(`IFCCIRCLEPROFILEDEF(.AREA.,$,#${p2},150.)`), 3000)), '.COLUMN.');
    associate(column, material('Pelarmaterial', 'concrete'));
    // A beam drawn through its type's representation map: an I-profile 200 × 400, web 10, flanges 20, 5 m long.
    const ishape = add(`IFCISHAPEPROFILEDEF(.AREA.,$,#${p2},200.,400.,10.,20.,$,$,$)`);
    const map = add(`IFCREPRESENTATIONMAP(#${world},#${rep('SweptSolid', [extrude(ishape, 5000)])})`);
    const beamType = add(`IFCBEAMTYPE('${G()}',$,'Balktyp HEA',$,$,$,(#${map}),$,$,.BEAM.)`);
    const mapped = add(`IFCMAPPEDITEM(#${map},#${add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${origin},1.,$)`)})`);
    const beam = el('IFCBEAM', 'Balk', add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep('MappedRepresentation', [mapped])}))`), '.BEAM.');
    add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,(#${beam}),#${beamType})`);
    // What is not included, and what the rules cannot decide.
    const others = [el('IFCPILE', 'Påle', null, '.DRIVEN.,$'), el('IFCFURNITURE', 'Skåp', null, '.NOTDEFINED.'), el('IFCPIPESEGMENT', 'Rör', null, '.RIGIDSEGMENT.'),
      el('IFCCOVERING', 'Parkett', null, '.FLOORING.'), el('IFCBUILDINGELEMENTPROXY', 'Okänd', null, '.NOTDEFINED.')];
    const all = [outer, inner, door, windowEl, slab, roofSlab, roof, column, beam].concat(others);
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',$,$,$,(${all.map((x) => '#' + x).join(',')}),#${storey})`);
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
      "FILE_NAME('klimathus.ifc','2026-11-12T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    return head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
  }

  /** Made-up resources in the form of Boverket's database: GWP-GHG per module, conversions and Boverket's own categories. */
  function database() {
    const values = (typical, conservative, a4, a5) => [{ DataModuleCode: 'A1-A3 Typical', Value: typical }, { DataModuleCode: 'A1-A3 Conservative', Value: conservative }]
      .concat(a4 === undefined ? [] : [{ DataModuleCode: 'A4', Value: a4 }, { DataModuleCode: 'A5.1', Value: a5 }]);
    const resource = (id, sv, en, unit, conversion, category, gwp, synonyms, legs) => ({ TransportItems: legs, ResourceId: id, Name: sv, Names: { SV: sv, EN: en }, InventoryUnit: unit, Conversions: conversion ? [conversion] : null,
      WasteFactor: 1.05, Synonyms: synonyms || '', Categories: [{ ClassificationType: 'Boverket', Code: category[0], Text: category[1] }], DataItems: [{ PropertyCode: 'GWP-GHG AR4', PropertyUnitCode: 'kg CO2 eq./' + unit, DataValueItems: gwp }] });
    const leg = (km, per, name) => ({ Name: 'Sträcka', GenericDistance: km, EnergyUseName: name, EnergyUseValue: per, FuelTypeName: 'Diesel, prov', FuelTypeResourceId: 9000000009 });
    const volume = (v) => ({ Field: 'Volume', Unit: 'kg/m³', Value: v });
    const area = (v) => ({ Field: 'Area', Unit: 'kg/m²', Value: v });
    return { Location: 'SE', Culture: 'sv-se', Publisher: 'Test', Version: '09.09.000', PublishedDate: '2026-01-01T00:00:00Z', Resources: [
      resource(9000000001, 'Fabriksbetong, prov C25/30', 'Ready-mix concrete, test C25/30', 'kg', volume(2400), ['6', 'Betong'], values(0.1, 0.125, 0.005, 0.004)),
      resource(9000000002, 'Betongtakpannor, prov', 'Concrete roof tiles, test', 'kg', volume(2400), ['9', 'Murblock och tegel'], values(0.2, 0.25, 0.06, 0.01)),
      resource(9000000003, 'Glasull, prov', 'Glass wool, test', 'kg', volume(20), ['7', 'Isolering'], values(1, 1.25, 0.04, 0.08), 'Isolering'),
      resource(9000000004, 'Fenolbaserad isolering, prov', 'Phenolic thermal insulation, test', 'kg', volume(40), ['7', 'Isolering'], values(3, 3.75, 0.04, 0.2)),
      resource(9000000005, 'Gipsskiva, prov', 'Gypsum, plasterboard, test', 'kg', volume(700), ['10', 'Byggskivor'], values(0.2, 0.25, 0.03, 0.04), '', [leg(40, 2.5, 'Lastbil, närdistribution, prov'), leg(200, 1, 'Lastbil, landsväg, prov')]),
      resource(9000000006, 'Innerdörr utan glas, prov', 'Interior door, test', 'kg', area(20), ['4', 'Fönster, dörrar och glas'], values(1.6, 2, 0.05, 0)),
      resource(9000000007, 'Fönster, trä, prov', 'Window, wood, test', 'kg', area(40), ['4', 'Fönster, dörrar och glas'], values(2, 2.5, 0.05, 0)),
      resource(9000000008, 'Elektricitet, prov', 'Electricity, test', 'kWh', null, ['3', 'Energi och bränsle'], values(0.04, 0.04)),
      resource(9000000009, 'Diesel, prov', 'Diesel, test', 'MJ', { Field: 'Energy', Unit: 'MJ/liter', Value: 36 }, ['3', 'Energi och bränsle'], values(0.09, 0.09)),
    ] };
  }

  /** The virtual Boverket: the latest version and every resource, counted per call. */
  const served = { latest: 0, resources: 0 };
  D.net.virtual('tests/klimat/', (url) => {
    const p = String(url).slice(BASE.length).split('?')[0];
    if (p === '/api/Klimat/v2/GetLatestVersion/sv/json') { served.latest++; return Promise.resolve({ kind: 'text', data: JSON.stringify({ Version: '09.09.000' }) }); }
    if (p === '/api/Klimat/v2/GetAllResources/09.09.000/sv/json') { served.resources++; return Promise.resolve({ kind: 'text', data: JSON.stringify(database()) }); }
    return Promise.resolve({ kind: 'text', data: '{"Message":"Not Found"}', status: 404 });
  });
  async function virtualConnector() {
    const preset = await connectors.get(klimatdb.CONNECTOR);
    return Object.assign({}, preset, { id: 'test-klimatdatabas', baseUrl: BASE });
  }
  let modelMeta = null;
  async function modelDataset() {
    if (!modelMeta) {
      modelMeta = await imports.run(new File([ifcText()], 'klimathus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Klimathuset');
      created.push(modelMeta.id);
    }
    return modelMeta;
  }

  test('climate: setup keeps the person\'s own database and choices', async () => {
    for (const key of KEYS) saved[key] = await idb.getSetting(key, null);
    for (const key of KEYS) await idb.deleteSetting(key);
    return 'ok';
  });

  test('climate: the rule table decides category and layer on known elements, and a missing LoadBearing keeps a wall in the declaration', async (assert) => {
    const c = (cls, extra) => { const r = climate.classify(Object.assign({ cls }, extra || {})); return [r.category, r.layer, r.uncertain, r.rule]; };
    assert.deepEqual(c('IfcFooting'), ['grund', 1, false, 'footing']);
    assert.deepEqual(c('IfcPile'), ['ingar_inte', 1, false, 'pile'], 'piles are not included');
    assert.deepEqual(c('IfcSlab', { predefined: 'BASESLAB' }), ['grund', 1, false, 'slab-base']);
    assert.deepEqual(c('IfcSlab', { predefined: 'FLOOR' }), ['barande', 2, false, 'floor']);
    assert.deepEqual(c('IfcSlab', { predefined: 'ROOF' }), ['skarm', 3, false, 'slab-roof']);
    assert.deepEqual(c('IfcSlab', { predefined: 'FLOOR', loadBearing: false }), ['inner', 5, true, 'floor-notbearing'], 'a floor that is not load-bearing counts, uncertain');
    assert.deepEqual(c('IfcWallStandardCase', { external: true, loadBearing: true }), ['skarm', 3, false, 'wall-external'], 'an external wall is envelope whether or not it bears');
    assert.deepEqual(c('IfcWall', { external: true }), ['skarm', 3, false, 'wall-external'], 'also without LoadBearing');
    assert.deepEqual(c('IfcWall', { external: false, loadBearing: true }), ['barande', 2, false, 'wall-internal-bearing']);
    assert.deepEqual(c('IfcWall', { external: false, loadBearing: false }), ['inner', 5, false, 'wall-internal']);
    assert.deepEqual(c('IfcWall', { external: false }), ['inner', 5, true, 'wall-internal-unknown'], 'an internal wall without LoadBearing counts, uncertain');
    assert.deepEqual(c('IfcWall', { loadBearing: true }), ['barande', 2, true, 'wall-bearing-unknown']);
    assert.deepEqual(c('IfcWall'), ['inner', 5, true, 'wall-unknown']);
    assert.deepEqual(c('IfcWall', { predefined: 'PARTITIONING' }), ['inner', 5, false, 'partition']);
    assert.deepEqual(c('IfcWall', { predefined: 'MOVABLE', external: false }), ['ingar_inte', 5, false, 'wall-movable'], 'a movable wall is not included');
    assert.deepEqual(c('IfcWindow'), ['skarm', 3, true, 'window']);
    assert.deepEqual(c('IfcDoor', { external: true }), ['skarm', 3, false, 'door-external']);
    assert.deepEqual(c('IfcDoor'), ['inner', 5, true, 'door'], 'a door without IsExternal counts, uncertain');
    assert.deepEqual(c('IfcCovering', { predefined: 'CEILING' }), ['inner', 5, false, 'covering-ceiling'], 'ceilings belong to interior walls');
    assert.deepEqual(c('IfcCovering', { predefined: 'FLOORING' }), ['ingar_inte', 5, false, 'covering-finish'], 'interior surface layers are not included');
    assert.deepEqual(c('IfcRailing'), ['barande', 2, false, 'railing'], 'railings of stairs and balconies are load-bearing parts');
    assert.deepEqual(c('IfcMember', { predefined: 'MULLION' }), ['skarm', 3, false, 'member-mullion']);
    assert.deepEqual(c('IfcFurniture'), ['ingar_inte', 6, false, 'furnishing']);
    assert.deepEqual(c('IfcPipeSegment'), ['ingar_inte', 4, false, 'services']);
    assert.deepEqual(c('IfcSpaceHeater'), ['ingar_inte', 4, false, 'services']);
    assert.deepEqual(c('IfcShadingDevice'), ['ingar_inte', 3, false, 'shading']);
    assert.deepEqual(c('IfcSolarDevice'), ['oklar', null, false, 'solar'], 'solar cells wait for the person');
    assert.deepEqual(c('IfcBuildingElementProxy'), ['oklar', null, false, 'proxy']);
    assert.deepEqual(c('IfcSomethingNew'), ['oklar', null, false, 'unknown']);
    assert.equal(climate.predefinedOf('NOTDEFINED', 'BASESLAB'), 'BASESLAB', 'the type\'s PredefinedType goes first');
    assert.equal(climate.predefinedOf('FLOOR', null), 'FLOOR');
    assert.equal(climate.predefinedOf('USERDEFINED', 'NOTDEFINED'), 'USERDEFINED');
    for (const r of climate.RULES) assert.ok(climate.CATEGORIES.includes(r.category) && (r.layer === null || climate.LAYERS.includes(r.layer)) && (!r.uncertain || !!r.reason), 'rule ' + r.id);
    assert.ok(climate.RULES.filter((r) => r.uncertain).every((r) => climate.DECLARED.includes(r.category)), 'a provisional category is always a declared one');
    const text = climate.classify({ cls: 'IfcWall', external: false }).text;
    assert.ok(text.includes('IsExternal = false') && text.includes(t('climate.reason.bearing')), text);
    assert.deepEqual([true, 'T', '.F.', 'false', null, 'x'].map(climate.bool), [true, true, false, false, null, null]);
    return 'ok';
  });

  test('climate: IsExternal from the topology and from the wall a door sits in, parts take their whole, and the person\'s settlement wins', async (assert) => {
    const derived = climate.externalFromTopology([{ closed: true, external: [{ wall: 10 }], rooms: [{ walls: [10, 11] }] }, { closed: false, external: [{ wall: 20 }], rooms: [{ walls: [20, 21] }] }]);
    assert.deepEqual(Array.from(derived.entries()), [[10, true], [11, false], [20, true]], 'outer walls are external; the others only on a closed storey');
    const raw = (id, cls, extra) => Object.assign({ id, guid: 'g' + id, typ: cls, cls, namn: cls, vaning: 'Plan 1', typnamn: null, predefined: null, external: null, loadBearing: null, parent: null, host: null }, extra || {});
    const data = { elements: [raw(10, 'IfcWall'), raw(11, 'IfcWall'), raw(12, 'IfcWindow', { host: 10 }), raw(13, 'IfcDoor', { host: 11 }), raw(14, 'IfcBuildingElementPart', { parent: 15 }), raw(15, 'IfcFooting'), raw(16, 'IfcWall', { external: false })],
      posts: [{ id: 16, key: 'm:gips' }] };
    const out = climate.decide(data, { derived, settled: { g16: 'barande' } });
    const by = new Map(out.elements.map((e) => [e.id, e]));
    assert.deepEqual([by.get(10).category, by.get(10).externalFrom, by.get(10).uncertain], ['skarm', 'topology', false]);
    assert.ok(by.get(10).ruleText.includes(t('climate.derived.topology')), 'the rule says the value is derived: ' + by.get(10).ruleText);
    assert.deepEqual([by.get(11).category, by.get(11).uncertain], ['inner', true], 'internal from the topology, LoadBearing still unknown');
    assert.deepEqual([by.get(12).category, by.get(12).externalFrom], ['skarm', 'host'], 'the window takes its wall\'s value');
    assert.deepEqual([by.get(13).category, by.get(13).externalFrom], ['inner', 'host'], 'and so does the door');
    assert.deepEqual([by.get(14).category, by.get(14).rule], ['grund', 'part'], 'a part takes the decision of its whole');
    assert.deepEqual([by.get(16).category, by.get(16).layer, by.get(16).rule, by.get(16).ruled.category], ['barande', 2, 'person', 'inner'], 'the person\'s settlement wins and the rule is kept');
    assert.equal(out.posts[0].category, 'barande', 'posts follow their element');
    assert.equal(data.elements[0].external, null, 'gather\'s data is not changed');
    const groups = climate.settleGroups(out.elements, { g16: 'barande' });
    assert.ok(groups.some((g) => g.guids.includes('g16') && g.choice === 'barande') && groups.some((g) => g.guids.includes('g11') && g.uncertain), JSON.stringify(groups.map((g) => [g.label, g.count, g.choice])));
    assert.ok(!groups.some((g) => g.guids.includes('g10')), 'decided elements are not listed');
    return 'ok';
  });

  test('climate: the decisions with a place in IFC become steps set_properties, only where the file is silent and the rules then decide the same for sure (phase 3 d)', (assert) => {
    const raw = (id, cls, extra) => Object.assign({ id, guid: 'g' + id, typ: cls, cls, namn: cls, vaning: 'Plan 1', typnamn: null, predefined: null, external: null, loadBearing: null, parent: null, host: null }, extra || {});
    const data = { posts: [], elements: [
      raw(1, 'IfcWall'), raw(2, 'IfcWall'), raw(3, 'IfcDoor', { host: 1 }),
      raw(4, 'IfcWall', { external: false }), raw(5, 'IfcWall'), raw(6, 'IfcWall', { loadBearing: false }),
      raw(7, 'IfcSlab', { predefined: 'FLOOR' }), raw(8, 'IfcBuildingElementProxy'), raw(9, 'IfcWindow'), raw(10, 'IfcWall', { external: true })] };
    const derived = new Map([[1, true], [2, true]]);
    const settled = { g4: 'barande', g5: 'barande', g6: 'barande', g7: 'inner', g8: 'ingar_inte', g9: 'skarm', g10: 'skarm' };
    const decided = climate.decide(data, { derived, settled });
    const out = climate.stepsOf(decided.elements);
    const steps = out.steps.map((x) => [x.tool, x.args.pset, x.args.properties.map((q) => q.name + '=' + q.value).join(','), x.args.ids.join(' ')]);
    assert.deepEqual(steps, [
      ['set_properties', 'Pset_WallCommon', 'IsExternal=true', 'g1 g2'],
      ['set_properties', 'Pset_DoorCommon', 'IsExternal=true', 'g3'],
      ['set_properties', 'Pset_WallCommon', 'LoadBearing=true', 'g4'],
      ['set_properties', 'Pset_WallCommon', 'IsExternal=false,LoadBearing=true', 'g5'],
      ['set_properties', 'Pset_WindowCommon', 'IsExternal=true', 'g9'],
    ], JSON.stringify(steps));
    assert.deepEqual([out.written, out.kept], [6, 3], 'a load-bearing choice on a wall the file says is not, an internal floor and Ingår inte stay in the browser; a choice the file already carries needs nothing');
    // Written into the elements, the rules alone decide what the person chose, for sure.
    const after = data.elements.map((e) => Object.assign({}, e));
    const byGuid = new Map(after.map((e) => [e.guid, e]));
    for (const x of out.steps) for (const id of x.args.ids) for (const q of x.args.properties) byGuid.get(id)[q.name === 'IsExternal' ? 'external' : 'loadBearing'] = q.value;
    const again = new Map(climate.decide({ elements: after, posts: [] }).elements.map((e) => [e.guid, e]));
    for (const g of ['g1', 'g2', 'g3', 'g4', 'g5', 'g9']) {
      const before = decided.elements.find((e) => e.guid === g);
      assert.deepEqual([again.get(g).category, again.get(g).uncertain], [before.category, false], g + ' decided the same from the file');
    }
    const many = { posts: [], elements: Array.from({ length: 501 }, (_, i) => raw(100 + i, 'IfcWall')) };
    const wide = climate.stepsOf(climate.decide(many, { derived: new Map(many.elements.map((e) => [e.id, false])) }).elements);
    assert.deepEqual(wide.steps.map((x) => x.args.ids.length), [500, 1], 'at most 500 ids a step, the catalogue\'s limit');
    return 'ok';
  });

  test('climate: the resources the person chose become steps set_material with the database as the library, and the density only where the file has none (phase 3 d)', (assert) => {
    const post = (key, name, material) => ({ key, label: name, name, material, materialCategory: null, volume: 1, area: null, mass: null });
    const posts = [post('m:betong', 'Betong', 11), post('m:betong', 'Betong', 12), post('m:gips', 'Gips', 13), post('m:trä', 'Trä', 14),
      post('m:isolering', 'Isolering', 15), post('t:ifcdoor', 'Dörr', null)];
    const r = (id, name, unit, density) => ({ id, name, unit, density, areal: null, a1a3: { typical: 1, conservative: 1.25 } });
    const db = { version: '09.09.000', published: '2026-01-01T00:00:00Z', resources: [r('1', 'Fabriksbetong C30/37', 'kg', 2400), r('2', 'Gipsskiva', 'kg', 700), r('3', 'Konstruktionsvirke', 'kg', 470), r('4', 'Isolering', 'm²', null)] };
    const choices = { 'm:betong': '1', 'm:gips': '2', 'm:isolering': '4', 't:ifcdoor': '1' };
    const library = { library: 'Boverkets klimatdatabas', uri: 'https://example.org/klimat/09.09.000/sv/json' };
    const props = [[12, 'Pset_MaterialCommon', 'MassDensity', 2300], [13, 'Pset_MaterialCommon', 'Porosity', 0.1]];
    const out = climate.materialStepsOf(posts, db, choices, library, props);
    assert.deepEqual(out.steps.map((x) => [x.tool, x.args.material, x.args.density, x.args.resource.code, x.args.resource.name]), [
      ['set_material', 'Betong', null, '1', 'Fabriksbetong C30/37'],
      ['set_material', 'Gips', 700, '2', 'Gipsskiva'],
      ['set_material', 'Isolering', null, '4', 'Isolering'],
    ], 'a concrete with its own density keeps it, a product per m² gives none, the proposal for the wood and the door keyed by its type stay in the browser');
    assert.deepEqual(out.steps[0].args.resource, { library: 'Boverkets klimatdatabas', version: '09.09.000', date: '2026-01-01', library_uri: library.uri, code: '1', name: 'Fabriksbetong C30/37', uri: null });
    assert.deepEqual([out.steps[0].args.category, out.written], [null, 3], 'the category stays the file\'s');
    assert.deepEqual(climate.materialStepsOf(posts, null, choices, library, props).steps, [], 'without a database nothing');
    // Each step is one the write tools take as it is.
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('climate');
    for (const x of out.steps) assert.ok(writeTools.call(cs, x.tool, x.args).ok, JSON.stringify(x.args));
    return 'ok';
  });

  /** An IFC4 storey in millimetres with a glass partition (IsExternal false) and a façade without IsExternal, each a curtain wall
   * that aggregates a mullion, a panel and a moulding, written for these tests. */
  function glazedText() {
    const lines = []; let next = 100; let g = 1;
    const add = (text) => { const id = next++; lines.push(`#${id}=${text};`); return id; };
    const G = () => ('0Glas' + String(g++).padStart(17, '0')).slice(0, 22);
    const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)')},#${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')}))`);
    const zDir = add('IFCDIRECTION((0.,0.,1.))');
    const world = add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,0.,0.))')},#${zDir},#${add('IFCDIRECTION((1.,0.,0.))')})`);
    const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
    const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
    const project = add(`IFCPROJECT('${G()}',$,'Glasprojekt',$,$,$,$,(#${context}),#${units})`);
    const place = add(`IFCLOCALPLACEMENT($,#${world})`);
    const site = add(`IFCSITE('${G()}',$,'Tomten',$,$,#${place},$,$,.ELEMENT.,$,$,$,$,$)`);
    const building = add(`IFCBUILDING('${G()}',$,'Glashuset',$,$,#${place},$,$,.ELEMENT.,$,$,$)`);
    const storey = add(`IFCBUILDINGSTOREY('${G()}',$,'Plan 1',$,$,#${place},$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${project},(#${site}))`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${site},(#${building}))`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${building},(#${storey}))`);
    const p2 = add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},$)`);
    const box = (x, y, depth) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${body},'Body','SweptSolid',(#${add(`IFCEXTRUDEDAREASOLID(#${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${p2},${x}.,${y}.)`)},#${world},#${zDir},${depth}.)`)}))`)}))`);
    const el = (cls, name, shapeId, pt) => add(`${cls}('${G()}',$,'${name}',$,$,#${place},${shapeId ? '#' + shapeId : '$'},$,.${pt}.)`);
    const material = (name, category) => add(`IFCMATERIAL('${name}',$,'${category}')`);
    const aluminium = material('Aluminium', 'aluminium'); const glas = material('Glas', 'glass');
    const glazed = (name) => {
      const whole = el('IFCCURTAINWALL', name, null, 'NOTDEFINED');
      const mullion = el('IFCMEMBER', name + ' Post 1', box(50, 150, 2500), 'MULLION');
      const panel = el('IFCPLATE', name + ' Glas 1.1', box(1000, 30, 1200), 'CURTAIN_PANEL');
      // A covering of the curtain wall is a part of it in IFC4, as the wheel's cover makes it.
      const molding = el('IFCCOVERING', name + ' List 1', box(20, 40, 1000), 'MOLDING');
      add(`IFCRELAGGREGATES('${G()}',$,$,$,#${whole},(#${mullion},#${panel},#${molding}))`);
      add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${mullion}),#${aluminium})`);
      add(`IFCRELASSOCIATESMATERIAL('${G()}',$,$,$,(#${panel}),#${glas})`);
      return whole;
    };
    const partition = glazed('Glasvägg');
    add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${partition}),#${add(`IFCPROPERTYSET('${G()}',$,'Pset_CurtainWallCommon',$,(#${add("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.F.),$)")}))`)})`);
    const facade = glazed('Fasad');
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',$,$,$,(#${partition},#${facade}),#${storey})`);
    const head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
      "FILE_NAME('glashus.ifc','2026-11-22T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
    return head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
  }

  test('climate: the mullions and panels of an internal curtain wall are interior walls with it, from the file or the topology, its other parts keep their rules, and an external or unknown one\'s stay envelope', async (assert) => {
    const raw = (id, cls, extra) => Object.assign({ id, guid: 'g' + id, typ: cls, cls, namn: cls, vaning: 'Plan 1', typnamn: null, predefined: null, external: null, loadBearing: null, parent: null, host: null }, extra || {});
    const glazed = (id, external) => [raw(id, 'IfcCurtainWall', { external }), raw(id + 1, 'IfcMember', { predefined: 'MULLION', parent: id }),
      raw(id + 2, 'IfcPlate', { predefined: 'CURTAIN_PANEL', parent: id }), raw(id + 3, 'IfcMember', { predefined: 'MULLION', parent: id, loadBearing: true }),
      raw(id + 4, 'IfcCovering', { predefined: 'MOLDING', parent: id }), raw(id + 5, 'IfcMember', { predefined: 'POST', parent: id, loadBearing: true })];
    const data = { elements: [].concat(glazed(10, false), glazed(20, true), glazed(30, null), glazed(40, null)),
      posts: [{ id: 12, key: 'm:glas' }, { id: 22, key: 'm:glas' }, { id: 42, key: 'm:glas' }, { id: 14, key: 't:ifccovering' }, { id: 15, key: 'm:stål' }] };
    const out = climate.decide(data, { derived: new Map([[40, false]]) });
    const by = new Map(out.elements.map((e) => [e.id, e]));
    const cat = (id) => [by.get(id).category, by.get(id).layer, by.get(id).rule, by.get(id).uncertain];
    const inner = ['inner', 5, 'part', false];
    assert.deepEqual([cat(10), cat(11), cat(12), cat(13)], [['inner', 5, 'curtainwall-internal', false], inner, inner, inner], 'IsExternal false: the partition and its mullions and panels, a load-bearing mullion too, are interior walls');
    assert.deepEqual([cat(14), cat(15), cat(44)], [['ingar_inte', 5, 'covering-finish', false], ['barande', 2, 'member-bearing', false], ['ingar_inte', 5, 'covering-finish', false]],
      'a part its own rule puts outside the envelope keeps it: a moulding is not included, a load-bearing post is load-bearing');
    assert.ok(by.get(11).ruleText === t('climate.reason.part', { cls: 'IfcCurtainWall', rule: by.get(10).ruleText }) && by.get(11).ruleText.includes('IsExternal = false'), 'the rule names the whole that decided: ' + by.get(11).ruleText);
    assert.deepEqual([cat(20), cat(21), cat(22)], [['skarm', 3, 'curtainwall', false], ['skarm', 3, 'member-mullion', false], ['skarm', 3, 'plate-curtain', false]], 'an external façade\'s parts are envelope by their own rules');
    assert.deepEqual([cat(30), cat(31), cat(32)], [['skarm', 3, 'curtainwall', false], ['skarm', 3, 'member-mullion', false], ['skarm', 3, 'plate-curtain', false]], 'and so are those of one without IsExternal, as before');
    assert.deepEqual([cat(40), cat(41), cat(42)], [['inner', 5, 'curtainwall-internal', false], inner, inner], 'internal from the topology');
    assert.ok(by.get(41).ruleText.includes(t('climate.derived.topology')), 'the rule says the whole\'s value is derived: ' + by.get(41).ruleText);
    assert.deepEqual(out.posts.map((p) => p.category), ['inner', 'skarm', 'inner', 'ingar_inte', 'barande'], 'the posts follow their parts');
    const totals = new Map(climate.summarize(out.posts, 'category').map((s) => [s.group, s.elements]));
    assert.deepEqual(['inner', 'skarm', 'barande', 'total', 'ingar_inte'].map((g) => totals.get(g)), [2, 1, 1, 4, 1], 'the moulding stays out of the declared total: ' + JSON.stringify(Array.from(totals)));
    // The same from a model file: Pset_CurtainWallCommon.IsExternal and IfcRelAggregates as the file gives them.
    const meta = await imports.run(new File([glazedText()], 'glashus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Glashuset');
    created.push(meta.id);
    const gathered = await climate.gather(meta.id);
    assert.ok(gathered.hasFile && gathered.containers === 2, 'the two curtain walls are counted in their parts: ' + gathered.containers);
    const decided = climate.decide(gathered);
    const of = (name) => { const e = decided.elements.find((x) => x.namn === name); return e ? [e.category, e.layer, e.rule] : null; };
    assert.deepEqual([of('Glasvägg'), of('Glasvägg Post 1'), of('Glasvägg Glas 1.1'), of('Glasvägg List 1')], [['inner', 5, 'curtainwall-internal'], ['inner', 5, 'part'], ['inner', 5, 'part'], ['ingar_inte', 5, 'covering-finish']],
      'the glass partition\'s mullion and panel are interior walls, and its moulding is not included');
    assert.deepEqual([of('Fasad'), of('Fasad Post 1'), of('Fasad Glas 1.1'), of('Fasad List 1')], [['skarm', 3, 'curtainwall'], ['skarm', 3, 'member-mullion'], ['skarm', 3, 'plate-curtain'], ['ingar_inte', 5, 'covering-finish']], 'the façade\'s are envelope');
    const panel = decided.posts.find((p) => p.namn === 'Glasvägg Glas 1.1');
    assert.ok(panel && panel.category === 'inner' && near(panel.volume, 1 * 0.03 * 1.2), 'the partition\'s glass counts with the interior walls: ' + JSON.stringify(panel && [panel.category, panel.volume]));
    const sums = new Map(climate.summarize(climate.compute(decided.posts), 'category').map((s) => [s.group, s.elements]));
    assert.deepEqual(['inner', 'skarm', 'total', 'ingar_inte'].map((g) => sums.get(g)), [2, 2, 4, 2], 'the two mouldings stay out of the declared total: ' + JSON.stringify(Array.from(sums)));
    return 'ok';
  }, 60000);

  test('climate: quantities from the quantity sets, else the extrusion, else a door\'s size, else none; layers by thickness', async (assert) => {
    const q = climate.quantitiesOf('IfcWall', [['NetFootprintArea', 0.8, 'area'], ['NetSideArea', 10, 'area'], ['GrossVolume', 2.2, 'volym'], ['NetVolume', 2, 'volym']], null);
    assert.deepEqual([q.volume, q.area, q.sources], [2, 10, { volume: 'qto', area: 'qto' }], 'net before gross, the side area of a wall');
    const posts = climate.postsOf({ cls: 'IfcWall', typnamn: 'Yttervägg 200' }, q, { kind: 'layers', items: [['Betong', 0.15, null, 'LoadBearing', 'concrete'], ['Mineralull', 0.05, null, 'Insulation', 'insulation']] });
    assert.deepEqual(posts.map((p) => [p.key, p.thickness, Math.round(p.volume * 1e6) / 1e6, p.area, p.materialCategory]), [['m:betong', 0.15, 1.5, 10, 'concrete'], ['m:mineralull', 0.05, 0.5, 10, 'insulation']]);
    const x = climate.quantitiesOf('IfcSlab', [], { volume: 5.4, clipped: true, openings: 2 });
    assert.deepEqual([x.volume, x.sources.volume, x.notes.length], [5.4, 'extrusion', 2], 'from the extrusion, with what it does not deduct');
    const d = climate.quantitiesOf('IfcDoor', [], { volume: null, overall: [2.1, 0.9] });
    assert.ok(near(d.area, 1.89) && d.sources.area === 'overall', 'from the door\'s size');
    assert.deepEqual(climate.postsOf({ cls: 'IfcDoor', typnamn: 'Innerdörr 9x21' }, d, null).map((p) => [p.key, p.name]), [['t:innerdörr 9x21', 'Innerdörr 9x21']], 'a door is one post keyed by its type');
    const none = climate.quantitiesOf('IfcBeam', [], { volume: null });
    assert.deepEqual([none.volume, none.area, none.mass], [null, null, null], 'otherwise none');

    // The same from a model dataset and its file.
    const meta = await modelDataset();
    const data = await climate.gather(meta.id);
    assert.ok(data.hasFile, 'the file is read');
    assert.equal(data.containers, 1, 'the roof is counted in its slab');
    assert.equal(data.elements.length, 14, 'every building element');
    const el = (name) => data.elements.find((e) => e.namn === name);
    const post = (name, key) => data.posts.find((p) => p.namn === name && (!key || p.key === key));
    assert.deepEqual([el('Yttervägg').external, el('Yttervägg').loadBearing, el('Innervägg').external, el('Innervägg').loadBearing], [true, true, false, null], 'the properties as given');
    assert.deepEqual([el('Platta').predefined, el('Dörr').predefined, el('Balk').predefined], ['BASESLAB', 'DOOR', 'BEAM'], 'PredefinedType read from the file');
    assert.equal(el('Dörr').host, el('Innervägg').id, 'the door sits in the internal wall');
    assert.equal(el('Fönster').host, el('Yttervägg').id, 'the window in the external wall');
    assert.equal(el('Takplatta').parent, el('Tak').id, 'the roof slab is part of the roof');
    assert.ok(near(post('Yttervägg', 'm:betong').volume, 1.5) && near(post('Yttervägg', 'm:mineralull').volume, 0.5) && post('Yttervägg', 'm:betong').sources.volume === 'qto', 'layers from the quantity sets');
    assert.equal(post('Yttervägg', 'm:betong').materialCategory, 'concrete', 'IfcMaterial.Category read');
    assert.ok(near(post('Innervägg').volume, 0.75) && post('Innervägg').sources.volume === 'extrusion', 'rectangle × depth: ' + post('Innervägg').volume);
    assert.ok(near(post('Platta').volume, 7.2), 'polyline × depth: ' + post('Platta').volume);
    assert.ok(near(post('Takplatta').volume, 4), 'a tilted extrusion counts its thickness: ' + post('Takplatta').volume);
    assert.ok(near(post('Pelare').volume, Math.PI * 0.15 * 0.15 * 3), 'circle × depth: ' + post('Pelare').volume);
    assert.ok(near(post('Balk').volume, 0.0116 * 5) && post('Balk').key === 't:balktyp hea', 'an I-profile through a mapped item: ' + post('Balk').volume);
    assert.ok(near(post('Dörr').area, 1.89) && post('Dörr').sources.area === 'overall' && near(post('Fönster').area, 1.2), 'doors and windows from their size');
    assert.ok(!post('Tak'), 'no post for the container');
    for (const name of ['Påle', 'Skåp', 'Rör', 'Parkett', 'Okänd']) assert.ok(post(name) && post(name).volume === null && post(name).area === null, name + ' has no quantity');
    const decided = climate.decide(data);
    const cat = (name) => { const e = decided.elements.find((x) => x.namn === name); return [e.category, e.layer, e.uncertain, e.externalFrom]; };
    assert.deepEqual(cat('Yttervägg'), ['skarm', 3, false, null]);
    assert.deepEqual(cat('Innervägg'), ['inner', 5, true, null]);
    assert.deepEqual(cat('Dörr'), ['inner', 5, false, 'host']);
    assert.deepEqual(cat('Fönster'), ['skarm', 3, false, 'host']);
    assert.deepEqual(cat('Platta'), ['grund', 1, false, null]);
    assert.deepEqual(cat('Takplatta'), ['skarm', 3, false, null]);
    assert.deepEqual(cat('Pelare'), ['barande', 2, false, null]);
    assert.deepEqual(cat('Påle'), ['ingar_inte', 1, false, null]);
    assert.deepEqual(cat('Skåp'), ['ingar_inte', 6, false, null]);
    assert.deepEqual(cat('Rör'), ['ingar_inte', 4, false, null]);
    assert.deepEqual(cat('Okänd'), ['oklar', null, false, null]);
    return 'ok';
  }, 60000);

  test('climate: proposals follow IfcMaterial.Category before the name, the person\'s choice wins, and GWP sums per post, category and layer', async (assert) => {
    const db = klimatdb.compact(database(), '09.09.000');
    assert.deepEqual(db.resources.map((r) => r.id), ['9000000001', '9000000002', '9000000003', '9000000004', '9000000005', '9000000006', '9000000007'], 'energy is not a building product');
    assert.deepEqual([db.resources[0].density, db.resources[0].group, db.resources[0].a1a3, db.resources[0].a4, db.resources[0].a5], [2400, '6', { typical: 0.1, conservative: 0.125 }, 0.005, 0.004]);
    const first = (name, kinds, category) => (climate.suggest(name, db.resources, kinds, 1, category)[0] || { id: null }).id;
    assert.equal(first('Betong', ['volume'], 'concrete'), '9000000001', 'concrete in the concrete category, not the roof tiles');
    assert.equal(first('Pelarmaterial', ['volume'], 'concrete'), '9000000001', 'the category proposes when the name says nothing');
    assert.equal(first('Mineralull', ['volume'], 'insulation'), '9000000003', 'the category\'s first product when the word only names the category');
    assert.equal(first('Gips', ['volume'], 'gypsum'), '9000000005');
    assert.equal(first('Betong', ['volume'], null), '9000000001', 'by name: the compound that ends with the word');
    assert.deepEqual([first('Stahlbeton C30/37', ['volume'], null), first('Stahlbeton', ['volume'], 'Stahlbeton'), first('Mineralwolle', ['volume'], 'Dämmung')], ['9000000001', '9000000001', '9000000003'], 'a German name by what the databases call it (P-2732)');
    assert.equal(first('Innerdörr 9x21', ['area'], null), '9000000006', 'a door per square metre');
    assert.equal(first('Innerdörr 9x21', ['volume'], null), null, 'only resources the quantity can count');
    assert.equal(first('Mineralull', ['volume'], null), null, 'no proposal without a match');

    const meta = await modelDataset();
    const decided = climate.decide(await climate.gather(meta.id));
    const rows = climate.compute(decided.posts, { db, choices: { 'm:mineralull': '9000000004' } });
    const row = (name, key) => rows.find((r) => r.namn === name && (!key || r.key === key));
    const expect = (volume, density, a13, a4, a5) => { const m = volume * density; return { a1a3: m * a13, a4: m * a4, a5: m * a5, total: m * (a13 + a4 + a5) }; };
    const concrete = row('Yttervägg', 'm:betong');
    assert.ok(concrete.resource.id === '9000000001' && !concrete.chosen && concrete.basis === 'volume', 'the proposal counts, marked as one');
    const e1 = expect(1.5, 2400, 0.125, 0.005, 0.004);
    assert.ok(near(concrete.gwp.a1a3, e1.a1a3) && near(concrete.gwp.a4, e1.a4) && near(concrete.gwp.a5, e1.a5) && near(concrete.gwp.total, e1.total), JSON.stringify(concrete.gwp));
    const wool = row('Yttervägg', 'm:mineralull');
    assert.ok(wool.resource.id === '9000000004' && wool.chosen && near(wool.gwp.total, expect(0.5, 40, 3.75, 0.04, 0.2).total), 'the person\'s choice wins');
    const door = row('Dörr');
    assert.ok(door.basis === 'area' && near(door.mass, 1.89 * 20) && near(door.gwp.a1a3, 1.89 * 20 * 2), 'a door per square metre');
    assert.ok(!row('Fönster').resource && !row('Fönster').gwp, 'no proposal for a window without a type name');
    const typical = climate.compute(decided.posts, { db, value: 'typical' }).find((r) => r.namn === 'Yttervägg' && r.key === 'm:betong');
    assert.ok(near(typical.gwp.a1a3, 1.5 * 2400 * 0.1), 'the typical value when asked');

    const sums = climate.summarize(rows, 'category');
    const sum = (group) => sums.find((s) => s.group === group);
    const total = (names) => rows.filter((r) => names.includes(r.category) && r.gwp).reduce((s, r) => s + r.gwp.total, 0);
    assert.deepEqual(sums.map((s) => s.group), ['grund', 'barande', 'skarm', 'inner', 'total', 'ingar_inte', 'oklar']);
    assert.ok(near(sum('total').total, total(['grund', 'barande', 'skarm', 'inner']), 1e-6) && near(sum('total').total, sum('grund').total + sum('barande').total + sum('skarm').total + sum('inner').total, 1e-6), 'the declaration is the four categories');
    assert.ok(near(sum('grund').total, expect(7.2, 2400, 0.125, 0.005, 0.004).total, 1e-6), 'the base slab is the foundation');
    assert.ok(sum('inner').uncertain === 1 && sum('inner').total > 0, 'the internal wall without LoadBearing counts, as uncertain');
    assert.ok(near(sum('grund').share + sum('barande').share + sum('skarm').share + sum('inner').share, 100, 1e-6), 'shares of the declaration');
    assert.equal(sum('oklar').elements, 1, 'the proxy waits for the person');
    const layers = climate.summarize(rows, 'layer');
    assert.deepEqual(layers.map((s) => s.group), ['1', '2', '3', '4', '5', '6', '']);
    assert.ok(near(layers.reduce((s, x) => s + x.total, 0), rows.filter((r) => r.gwp).reduce((s, r) => s + r.gwp.total, 0), 1e-6), 'every post in some layer');
    const table = climate.elementTable(rows);
    const at = (name) => table.columns.findIndex((c) => c.name === name);
    const tr = table.rows.find((r) => r[at('namn')] === 'Innervägg');
    assert.deepEqual([tr[at('kategori')], tr[at('beslut')], tr[at('enhet')], tr[at('mangdkalla')]], [t('climate.cat.inner'), t('climate.decision.uncertain'), 'm³', t('climate.source.extrusion') + ', ' + t('climate.source.openings', { n: 1 })], 'the door\'s opening is not deducted');
    const st = climate.summaryTable(rows, 'category');
    assert.ok(st.columns[0].width >= 280, 'the two load-bearing categories can be told apart');
    assert.equal(st.rows[4][0], t('climate.cat.total'));
    const bare = climate.summaryTable(rows.map((r) => Object.assign({}, r, { resource: null, gwp: null })), 'category').rows;
    assert.equal(bare[4][1], null, 'without the database the climate is unknown, not nought');
    return 'ok';
  }, 60000);

  test('climate: the database is fetched only on the person\'s action, through the preset, with consent for api.boverket.se, and kept with its version', async (assert) => {
    const preset = await connectors.get(klimatdb.CONNECTOR);
    assert.ok(preset && preset.baseUrl === 'https://api.boverket.se/klimatdatabas' && preset.level === 1 && (preset.auth || {}).type === 'none', 'the preset, open and without a key');
    assert.deepEqual(preset.endpoints.map((e) => e.id), ['resurser', 'senaste-version', 'versioner']);
    assert.equal(await klimatdb.cached(), null, 'nothing kept and nothing fetched before');
    assert.deepEqual(served, { latest: 0, resources: 0 });
    klimatdb.setConnector(await virtualConnector());
    try {
      const db = await klimatdb.fetchLatest();
      assert.deepEqual(served, { latest: 1, resources: 1 }, 'the latest version, then its resources');
      assert.ok(db.version === '09.09.000' && db.resources.length === 7 && db.fetchedAt, 'kept in its compact form');
      assert.equal((await klimatdb.cached()).version, '09.09.000', 'read back without the network');
      assert.deepEqual(await klimatdb.library('09.09.000'), { library: 'Boverkets klimatdatabas', uri: BASE + '/api/Klimat/v2/GetAllResources/09.09.000/sv/json' }, 'the library of IFC, its address naming the version');
      assert.deepEqual(served, { latest: 1, resources: 1 });
    } finally { klimatdb.setConnector(null); }
    // The real host: a refusal stops the call before anything leaves the browser.
    const key = 'dataspatium.consent';
    const override = localStorage.getItem(key);
    const prior = await D.require('tests/harness').consentKept('api');
    const before = D.net.log().length;
    localStorage.removeItem(key);
    try {
      await consent.set('api', 'denied');
      let err = await klimatdb.fetchLatest().catch((e) => e);
      assert.ok(err && err.name === 'ConsentError', 'refused: ' + (err && err.message));
      await consent.set('api', null);
      const asked = [];
      consent.setAsker(async (purpose, info) => { asked.push(purpose + ':' + info.host); return { allow: false, remember: false }; });
      err = await klimatdb.fetchLatest().catch((e) => e);
      assert.ok(err && err.name === 'ConsentError', 'asked and refused');
      assert.deepEqual(asked, ['api:api.boverket.se'], 'the purpose api for Boverket\'s host');
      assert.ok(!D.net.log().slice(before).some((r) => /boverket/.test(r.url)), 'no request reached the network');
    } finally {
      consent.setAsker(null);
      await consent.set('api', prior === 'granted' || prior === 'denied' ? prior : null);
      if (override !== null) localStorage.setItem(key, override);
    }
    return 'ok';
  });

  test('climate: the tool in Analysera fetches on its button, shows the summary marked preliminary, proposes resources and lets the person settle', async (assert) => {
    const meta = await modelDataset();
    await klimatdb.forget();
    const calls = served.latest + served.resources;
    klimatdb.setConnector(await virtualConnector());
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'the dataset');
      shell.store.set({ selectedId: meta.id, openModelTool: { datasetId: meta.id, tool: 'climate' } });
      shell.activate('analysera');
      const summary = await waitFor(() => root.querySelector('[data-climate-result="summary"]'), 30000, 'the summary');
      assert.ok(summary.textContent.includes(t('climate.note.summary')) && String((root.querySelector('[data-climate-db]') || root).textContent).length > 10, 'preliminary, and no database yet: ' + summary.textContent);
      // P-2990: what it is counted from is folded, the inspector speaks of the view shown, and a phone has one list for the two rows of tabs.
      const how = /** @type {HTMLDetailsElement} */ (await waitFor(() => root.querySelector('[data-model-how]'), 5000, 'how it is counted')); assert.ok(!how.open && how.textContent.includes(t('climate.note.uplift')));
      const lead = String(/** @type {HTMLElement} */ (summary.querySelector('.dm-help')).textContent); assert.ok(lead.includes(t('climate.note.noarea')) && !lead.includes(t('climate.note.uplift')) && lead.length < 360, lead);
      const about = () => String((root.querySelector('[data-climate-about]') || root).textContent); await waitFor(() => about().includes(t('climate.about.summary')), 5000, 'the inspector on the view');
      const tool = /** @type {any} */ (root.querySelector('[data-model-tool-pick]')); assert.equal(tool.value, 'climate'); assert.ok(tool.options.length > 12 && tool.querySelectorAll('optgroup').length > 3, JSON.stringify(tool.options)); assert.equal(getComputedStyle(tool).display === 'none', innerWidth >= 760);
      assert.equal(served.latest + served.resources, calls, 'opening the tool fetches nothing');
      /** @type {any} */ (root.querySelector('[data-climate-fetch]')).click();
      await waitFor(() => { const s = root.querySelector('[data-climate-db]'); return s && s.textContent.includes('09.09.000'); }, 10000, 'the database');
      assert.equal(served.latest + served.resources, calls + 2, 'fetched on the button');
      await waitFor(() => { const s = root.querySelector('[data-climate-result="summary"]'); return s && s.parentElement.textContent.includes(t('climate.db.source', { version: '09.09.000', date: D.require('ui/i18n').formatDate() })); }, 10000, 'the source under the summary');
      const view = (v) => { const el = /** @type {any} */ (root.querySelector('[data-climate-view]')); el.value = v; el.dispatchEvent(new Event('change')); };
      view('materials');
      await waitFor(() => root.querySelector('[data-climate-result="materials"]'), 10000, 'the materials');
      await waitFor(() => about().includes(t('climate.about.materials')), 5000, 'and on the next');
      const betong = await waitFor(() => root.querySelector('[data-climate-material="m:betong"]'), 5000, 'the concrete');
      assert.equal(/** @type {any} */ (betong).value, '9000000001', 'proposed');
      /** @type {any} */ (root.querySelector('[data-climate-accept]')).click();
      await waitFor(async () => (await climate.choices(meta.id))['m:betong'] === '9000000001', 5000, 'the proposals kept as choices');
      view('settle');
      await waitFor(() => root.querySelector('[data-climate-result="settle"]'), 10000, 'the elements to settle');
      const wallRow = await waitFor(() => Array.from(root.querySelectorAll('[data-climate-settle-row]')).find((r) => r.textContent.includes(t('climate.reason.bearing'))), 5000, 'the internal wall');
      const guid = (await model.rowsOf(meta.id, "select guid from data where namn = 'Innervägg'"))[0].guid;
      const pick = /** @type {any} */ (wallRow.querySelector('[data-climate-settle]'));
      pick.value = 'barande'; pick.dispatchEvent(new Event('change'));
      await waitFor(async () => (await climate.settled(meta.id))[guid] === 'barande', 5000, 'the settlement kept');
      view('elements');
      const rows = await waitFor(() => root.querySelector('[data-climate-result="elements"]'), 10000, 'the rows');
      assert.ok(rows.parentElement.textContent.includes(t('climate.db.source', { version: '09.09.000', date: D.require('ui/i18n').formatDate() })), 'the source under the rows');
      // Skriv i modellen: LoadBearing for the wall the person made load-bearing, as a step in Ändringar in Bearbeta (phase 3 d).
      const write = /** @type {any} */ (await waitFor(() => root.querySelector('[data-climate-write]'), 10000, 'the button Skriv i modellen'));
      assert.ok(Number(write.getAttribute('data-climate-write')) >= 1, 'at least the settled wall');
      assert.ok(Number(write.getAttribute('data-climate-write-materials')) >= 1, 'at least the concrete, whose proposal the person accepted');
      write.click();
      const listed = await waitFor(() => Array.from(root.querySelectorAll('[data-ai-changes] li')).find((li) => li.textContent.includes('Fabriksbetong, prov C25/30')), 30000, 'the concrete\'s resource in Ändringar');
      assert.ok(!shell.store.get().openModelAi && listed.textContent.includes(t('ai.change.set_material.resource', { resource: '9000000001 Fabriksbetong, prov C25/30', library: 'Boverkets klimatdatabas 09.09.000' })), 'handed over and listed: ' + listed.textContent);
    } finally {
      klimatdb.setConnector(null);
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 120000);

  /** A house for the declaration as it is handed in: two walls, one with an EPD of its own, an area on its storeys, and a property. */
  function declared(o = {}) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'deklaration.ifc', storeys: ['Plan 1', 'Plan 2'] });
    const outer = m.add(`IFCWALL('${m.G()}',$,'Yttervägg',$,$,#${m.place()},$,$,.STANDARD.)`);
    const inner = m.add(`IFCWALL('${m.G()}',$,'Innervägg',$,$,#${m.place()},$,$,.STANDARD.)`);
    m.contain(m.storeys[0], [outer, inner]);
    m.quantities([outer], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', o.volume || 2], NetSideArea: ['AREA', 10] });
    m.quantities([inner], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1] });
    m.properties([outer], 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', LoadBearing: 'IFCBOOLEAN(.T.)' });
    m.properties([inner], 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.F.)', LoadBearing: 'IFCBOOLEAN(.F.)' });
    m.properties([outer], 'Pset_EnvironmentalImpactIndicators', { FunctionalUnitReference: "IFCLABEL('EPD-BETONG-1')", Unit: "IFCTEXT('m3')", ClimateChangePerUnit: 'IFCMASSMEASURE(200.)' });
    for (const [wall, name] of [[outer, 'Betong'], [inner, 'Gips']]) m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${wall}),#${m.add(`IFCMATERIAL('${name}',$,$)`)})`);
    m.properties([m.storeys[0]], 'Pset_BuildingStoreyCommon', { GrossPlannedArea: 'IFCAREAMEASURE(60.)' });
    if (!o.partial) m.properties([m.storeys[1]], 'Pset_BuildingStoreyCommon', { GrossPlannedArea: 'IFCAREAMEASURE(40.)' });
    m.properties([m.site], 'Pset_LandRegistration', { LandID: "IFCIDENTIFIER('Provby 1:2')" });
    return m;
  }
  async function declaredDataset(o, name) { const meta = await imports.run(declared(o).file(), { format: 'model' }, null, name); created.push(meta.id); return meta; }
  const CHOSEN = { 'm:betong': '9000000001', 'm:gips': '9000000005' };
  /** What the tool counts of a model, as the panel does it. */
  async function counted(id, db, more = {}) {
    const data = await climate.gather(id); const decided = climate.decide(data);
    const rows = climate.compute(decided.posts, Object.assign({ db, choices: CHOSEN, specific: await declaration.specificFor(id, data.posts) }, more));
    return { data, decided, rows, outer: rows.find((r) => r.namn === 'Yttervägg'), inner: rows.find((r) => r.namn === 'Innervägg') };
  }

  test('climate: a layer of several materials is marked, left out of Godta förslagen, and counted by the share the person gives (G640)', async (assert) => {
    const meta = await imports.run(new File([ifcText().replace("IFCMATERIAL('Gips',$,'gypsum')", "IFCMATERIAL('Reglar med isolering',$,'concrete')")], 'regelhus.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Regelhuset'); created.push(meta.id);
    const key = 'm:reglar med isolering'; const share = D.require('analysis/climate-composite').keyOf(key);
    await klimatdb.forget(); klimatdb.setConnector(await virtualConnector());
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); const at = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 3000, 'the dataset');
      shell.store.set({ selectedId: meta.id, openModelTool: { datasetId: meta.id, tool: 'climate' } }); shell.activate('analysera'); (await waitFor(() => at('[data-climate-fetch]'), 30000, 'the tool')).click();
      await waitFor(() => at('[data-climate-db]') && at('[data-climate-db]').textContent.includes('09.09.000'), 10000, 'the database'); const view = at('[data-climate-view]'); view.value = 'materials'; view.dispatchEvent(new Event('change'));
      await waitFor(() => at(`[data-climate-material-row="${key}"] [data-climate-composite-state="whole"]`), 10000, 'the layer marked'); assert.ok(root.textContent.includes(t('climate.note.composite', { n: 1 })), 'and said beside the figures');
      at('[data-climate-accept]').click(); await waitFor(async () => (await climate.choices(meta.id))['m:betong'], 5000, 'the proposals kept'); assert.ok(!(key in (await climate.choices(meta.id))), 'not taken without a word');
      const field = await waitFor(() => at(`[data-climate-share="${key}"]`), 5000, 'the share'); field.value = '15'; field.dispatchEvent(new Event('change')); await waitFor(async () => (await climate.choices(meta.id))[share] === '0.15', 5000, 'the share kept');
      await waitFor(() => at(`[data-climate-material-row="${key}"] [data-climate-composite-state="share"]`), 10000, 'counted by the share');
      const restKey = D.require('analysis/climate-composite').restKeyOf(key); const rest = await waitFor(() => at(`[data-climate-material="${restKey}"]`), 5000, 'what the rest is'); assert.equal(rest.value, '', 'nothing is made up');
      const pick = rest.options.find((/** @type {any} */ x) => x.value); rest.value = pick.value; rest.dispatchEvent(new Event('change')); await waitFor(async () => (await climate.choices(meta.id))[restKey] === pick.value, 5000, 'the rest kept (P-2199)');
      await waitFor(() => { const x = at(`[data-climate-material-row="${key}"] [data-climate-composite-state="share"]`); return x && x.textContent.includes(t('climate.composite.both', { part: '¤', rest: '¤' }).split('¤').pop()); }, 10000, 'the rest said to count'); assert.ok(at(`[data-climate-material-row="${key}"] [data-climate-transport="${restKey}"]`), 'with a transport of its own (P-2231)');
    } finally { root.remove(); }
    return 'ok';
  }, 90000);

  test('climate: an EPD replaces the generic A1–A3 when it is said to be reviewed, the waste only when asked, A4 never (P-860)', async (assert) => {
    const db = klimatdb.compact(database(), '09.09.000');
    const ds = await declaredDataset({}, 'Deklarationshuset');
    let got = await counted(ds.id, db);
    assert.ok(got.outer.epdReason === 'review' && !got.outer.specific && near(got.outer.gwp.a1a3, 600), 'not said to be reviewed: generic: ' + JSON.stringify(got.outer));
    const model = await declaration.modelEpds(ds.id); const key = declaration.modelKey(model.get(got.outer.id));
    assert.deepEqual(declaration.modelList(got.rows, model, {}).map((g) => [g.epd.source, g.elements, g.reason]), [['EPD-BETONG-1', 1, 'review']]);
    await declaration.setEpd(ds.id, key, { indicator: 'GWP-total', reviewed: true, waste: false });
    assert.equal((await counted(ds.id, db)).outer.epdReason, 'uptake', 'the uptake is not included (8 §)');
    await declaration.setEpd(ds.id, key, { indicator: 'GWP-GHG', reviewed: true, waste: false });
    got = await counted(ds.id, db);
    assert.ok(near(got.outer.gwp.a1a3, 400) && near(got.outer.gwp.a4, 24) && near(got.outer.gwp.a5, 19.2) && near(got.outer.gwp.total, 443.2), '2 m³ of 200 kg, transport and waste generic: ' + JSON.stringify(got.outer.gwp));
    await declaration.setEpd(ds.id, key, { indicator: 'GWP-GHG', reviewed: true, waste: true });
    got = await counted(ds.id, db);
    assert.ok(near(got.outer.gwp.a5, 0.05 * (400 + 24)), 'the waste as the database counts it, with the EPD\'s value: ' + got.outer.gwp.a5);
    const total = climate.summarize(got.rows, 'category').find((g) => g.group === 'total');
    assert.ok(near(total.specificShare, 400 / 575 * 100), 'the share of A1–A3: ' + total.specificShare);
    const table = climate.elementTable(got.rows); const at = (name) => table.columns.findIndex((c) => c.name === name);
    assert.deepEqual(table.rows.map((r) => r[at('klimatdata')]), [t('climate.data.specific'), t('climate.data.generic')]);
    // An EPD for a material: its unit must answer to a quantity of the row.
    await declaration.setEpd(ds.id, 'm:gips', { number: 'EPD-GIPS', perUnit: 3, unitId: 'm2', indicator: 'GWP-fossil', reviewed: true, waste: false });
    got = await counted(ds.id, db);
    assert.ok(got.inner.epdReason === 'unit' && near(got.inner.gwp.a1a3, 175), 'no area on the row: generic, and said');
    await declaration.setEpd(ds.id, 'm:gips', { number: 'EPD-GIPS', perUnit: 0.1, unitId: 'kg', indicator: 'GWP-fossil', reviewed: true, waste: false });
    assert.ok(near((await counted(ds.id, db)).inner.gwp.a1a3, 70), '700 kg by the resource\'s density');
    // Reasons that need no model.
    const post = { id: 1, key: 'm:x', volume: 2, area: null, mass: null }; const e = { number: 'x', perUnit: 1, unitId: 'm3', indicator: 'GWP-GHG', reviewed: true, waste: false, from: 'model' };
    const why = (patch) => declaration.hinder(Object.assign({}, e, patch), post, null);
    assert.deepEqual([why({}), why({ perUnit: null }), why({ phase: 'WHOLELIFECYCLE' }), why({ indicator: '' }), why({ perUnit: -1 }), why({ unitId: 'st' })], ['', 'value', 'phase', 'indicator', 'uptake', 'unit']);
    await declaration.setEpd(ds.id, key, null); await declaration.setEpd(ds.id, 'm:gips', null);
    assert.deepEqual(await declaration.epds(ds.id), {});
    return 'ok';
  }, 60000);

  test('climate: an EPD of the model counts for its whole element, shared by the materials, and what the person gives for a material goes first (P-1235)', async (assert) => {
    const res = (id, name, density) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density, areal: null, waste: 1.1, category: 'Prov', group: '1', a1a3: { typical: 1, conservative: 1 }, a4: 0.1, a5: 0.2, transport: [] });
    const db = { version: '1', energy: [], resources: [res('1', 'Tegel, prov', 1000), res('2', 'Betong, prov', 3000)] };
    const post = (id, key, volume, area) => ({ id, key, label: key, name: key, category: 'skarm', layer: 1, rule: 'wall', volume, area, mass: null, notes: [], sources: {} });
    const posts = [post(1, 'm:tegel', 1, 10), post(1, 'm:betong', 1, 10), post(2, 'm:tegel', 1, 10)]; const choices = { 'm:tegel': '1', 'm:betong': '2' };
    const epd = (unitId, perUnit) => ({ source: 'EPD-VÄGG', unit: unitId, unitId, phase: 'PRODUCTION', perUnit, total: null });
    const count = (unitId, perUnit, more = {}) => { const model = new Map([[1, epd(unitId, perUnit)]]); const kept = Object.assign({ [declaration.modelKey(model.get(1))]: { indicator: 'GWP-GHG', reviewed: true, waste: false } }, more);
      const rows = climate.compute(posts, { db, choices, specific: declaration.specificOf(posts, model, kept) }); return { rows, a: rows.map((r) => r.gwp.a1a3), list: declaration.modelList(rows, model, kept)[0] }; };
    let got = count('m2', 40);
    assert.ok(near(got.a[0], 100) && near(got.a[1], 300) && near(got.a[2], 1000), '10 m² of 40 kg once, by the materials\' mass; the other wall generic: ' + got.a.join(' '));
    assert.deepEqual([got.rows.map((r) => !!(r.specific && r.specific.whole)), got.list.reason, got.list.elements, got.list.several], [[true, true, false], '', 1, 1]);
    assert.ok(near(got.rows[0].gwp.a4, 100) && near(got.rows[1].gwp.a4, 300), 'the transport stays generic');
    assert.deepEqual([count('kg', 0.5).a.slice(0, 2), count('m3', 7).a.slice(0, 2)], [[500, 1500], [7, 7]]); got = count('st', 8); assert.ok(near(got.a[0], 2) && near(got.a[1], 6), 'one piece');
    const text = climate.elementTable(got.rows); const at = text.columns.findIndex((c) => c.name === 'epd_anm'); assert.ok(String(text.rows[0][at]).includes(t('climate.epd.whole')) && !text.rows[2][at], 'the row says so');
    // The person's own for the bricks: the wall's EPD keeps the concrete's share.
    got = count('m2', 40, { 'm:tegel': { number: 'EPD-TEGEL', perUnit: 2, unitId: 'kg', indicator: 'GWP-GHG', reviewed: true, waste: false } });
    assert.ok(near(got.a[0], 2000) && near(got.a[1], 300) && got.rows[0].epd.number === 'EPD-TEGEL' && !got.rows[0].specific.whole, got.a.join(' '));
    const d = declaration.build({ name: 'Prov', facts: { buildings: [], property: '', address: '', project: '' }, elements: [], rows: got.rows, site: { area: 100, areaFrom: 'person', energy: [], transports: {}, state: 'built', form: null }, model: { value: null, from: '', partial: null, missing: [] }, db, value: 'conservative' });
    const whole = d.epds.find((u) => u.whole); assert.ok(whole.whole.elements === 1 && whole.whole.rows === 1 && near(whole.whole.a1a3, 300) && d.epds.length === 2, JSON.stringify(d.epds));
    const report = D.require('docgen/climate-report').text(d).replace(/\\/g, ''); assert.ok(report.includes(t('climate.report.whole')) && /\| EPD-VÄGG \| 1 \| 1 \| 300 \|/.test(report), report);
    assert.ok(declaration.table(d).rows.some((r) => r[1] === t('climate.epd.whole.of', { name: 'EPD-VÄGG' }) && r[2] === 300), 'and the dataset');
    return 'ok';
  });

  test('climate: the area is the model\'s or the person\'s and never guessed, the site\'s energy is a line of its own, and an earlier version stands beside (P-860)', async (assert) => {
    const db = klimatdb.compact(database(), '09.09.000');
    assert.deepEqual(db.energy.map((r) => [r.id, r.unit, r.value, r.per]), [['9000000008', 'kWh', 0.04, null], ['9000000009', 'MJ', 0.09, { unit: 'liter', value: 36 }]]);
    const ds = await declaredDataset({}, 'Deklarationshuset'); const bare = await declaredDataset({ partial: true, volume: 3 }, 'Deklarationshuset före');
    const area = await declaration.modelArea(ds.id); const part = await declaration.modelArea(bare.id);
    assert.deepEqual([area.value, area.from], [100, 'storeys']);
    assert.deepEqual([part.value, part.partial, part.missing], [null, 60, ['Plan 2']], 'a storey without an area: no figure');
    let site = await declaration.site(ds.id);
    assert.equal(declaration.areaOf(site, part).value, null);
    site = await declaration.setSite(ds.id, { area: 120 });
    assert.deepEqual([declaration.areaOf(site, area).value, declaration.areaOf(site, area).from], [120, 'person'], 'the person\'s goes first');
    site = await declaration.setSite(ds.id, { area: null, energy: [{ resource: '9000000008', amount: 1000, unit: 'kWh' }, { resource: '9000000009', amount: 10, unit: 'liter' }, { resource: '9000000009', amount: 10, unit: 'kWh' }, { resource: '9000000009', amount: null, unit: 'MJ' }] });
    const energy = declaration.energyOf(site, db);
    assert.ok(near(energy.rows[0].gwp, 40) && near(energy.rows[1].gwp, 32.4) && near(energy.rows[2].gwp, 3.24) && energy.rows[3].gwp === null && energy.counted === 3, JSON.stringify(energy.rows.map((r) => r.gwp)));
    const got = await counted(ds.id, db);
    const facts = await declaration.facts(ds.id);
    assert.deepEqual([facts.property, facts.buildings, facts.project], ['Provby 1:2', ['Hus'], 'Litet']);
    const against = await declaration.against(ds.id, { datasetId: bare.id, label: 'Före' }, got.rows, { db, choices: CHOSEN, settled: {}, value: 'conservative' });
    assert.equal(against.figures.rows.length, 1, 'only the envelope differs: ' + JSON.stringify(against.figures.rows));
    assert.ok(against.quantities.rows.some((r) => r.includes(3) && r.includes(2)), JSON.stringify(against.quantities.rows));
    const input = { name: ds.name, facts, elements: got.decided.elements, rows: got.rows, site, model: area, db, value: 'conservative', version: await declaration.versionOf(ds.id), against };
    const d = declaration.build(input);
    const kg = 643.2 + 224 + 75.64;
    assert.ok(near(d.total.total, kg, 1e-6) && near(d.total.perArea, kg / 100, 1e-6), 'the walls and the energy over the area: ' + d.total.total);
    assert.equal(d.groups.find((g) => g.group === 'energi').total, energy.total);
    const open = (x) => x.open.map((p) => p.id);
    assert.ok(['state', 'energyrows', 'epd', 'builder'].every((k) => open(d).includes(k)) && !open(d).includes('area'), open(d).join(' '));
    assert.ok(open(declaration.build(Object.assign({}, input, { site: Object.assign({}, site, { state: 'designed' }) }))).includes('designed'));
    const none = declaration.build(Object.assign({}, input, { model: part, site: Object.assign({}, site, { state: 'built' }) }));
    assert.ok(none.total.perArea === null && open(none).includes('area') && !open(none).includes('state'));
    const table = declaration.table(d);
    assert.ok(table.rows.every((r) => r.length === table.columns.length) && !table.rows.some((r) => r.some((v) => /climate\./.test(String(v)))), 'every text is there');
    const report = D.require('docgen/climate-report');
    const text = report.text(d);
    for (const x of [t('climate.report.send'), 'Provby 1:2', '09.09.000', t('climate.state.unset'), 'Före', t('climate.cat.energi'), 'deklaration.ifc']) assert.ok(text.replace(/\\/g, '').includes(x), x + ' in the report');
    assert.ok(!/climate\.|undefined|NaN|null/.test(text), text);
    assert.ok(report.text(none).replace(/\\/g, '').includes(t('climate.area.nofigure')), 'no figure without an area');
    for (const [format, head] of [['html', '<!doctype'], ['docx', 'PK'], ['pdf', '%PDF']]) assert.ok((await (await report.toBlob(d, format)).slice(0, 9).text()).startsWith(head), format);
    await declaration.setSite(ds.id, { energy: [] });
    return 'ok';
  }, 90000);

  test('climate: the declaration as it is handed in, through the tool: an EPD judged, the area, the energy, the version and the report (P-860)', async (assert) => {
    await klimatdb.store(klimatdb.compact(database(), '09.09.000'));
    const before = await declaredDataset({ volume: 3 }, 'Kvarnen bygglov'); const ds = await declaredDataset({}, 'Kvarnen A-modell'); await climate.choose(ds.id, CHOSEN);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const files = D.require('platform/files'); const download = files.download; const saves = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      files.download = (blob, name) => { saves.push([name, blob.size]); };
      const at = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (el) => (el.querySelector('button') || el).click();
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } });
      shell.activate('analysera');
      await waitFor(() => at('[data-climate-result="summary"]'), 30000, 'the summary');
      // The fields are drawn anew after a choice, so each one is waited for.
      const pick = async (sel, v) => set(await waitFor(() => at(sel), 20000, sel), v);
      const view = async (v) => { await pick('[data-climate-view]', v); await waitFor(() => at(`[data-climate-result="${v}"]`), 20000, v); };
      await view('materials');
      press(await waitFor(() => at('[data-climate-epd-model]'), 20000, 'the model\'s EPD'));
      const dialog = await waitFor(() => /** @type {any} */ (document.querySelector('[data-epd-dialog]')), 5000, 'the dialog');
      set(dialog.querySelector('[data-epd="indicator"]'), 'GWP-GHG'); dialog.querySelector('[data-epd="reviewed"]').checked = true;
      press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      await waitFor(() => at('[data-climate-model-epds] [data-climate-epd-state="ok"]'), 10000, 'the EPD counts');
      press(at('[data-climate-epd="m:gips"]'));
      const own = await waitFor(() => /** @type {any} */ (document.querySelector('[data-epd-dialog] [data-epd="number"]')), 5000, 'the material\'s dialog');
      press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      await waitFor(() => { const e = /** @type {any} */ (document.querySelector('[data-epd-error]')); return e && !e.hidden; }, 3000, 'nothing given is refused');
      own.value = 'EPD-GIPS'; const inDialog = own.closest('[data-epd-dialog]'); inDialog.querySelector('[data-epd="value"]').value = '3,5'; set(inDialog.querySelector('[data-epd="unit"]'), 'm2');
      press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      await waitFor(() => at('[data-climate-material-row="m:gips"] [data-climate-epd-state="review"]'), 10000, 'not reviewed, and said');
      assert.equal((await declaration.epds(ds.id))['m:gips'].perUnit, 3.5);
      await view('materials');
      press(await waitFor(() => at('[data-climate-transport="m:gips"]'), 10000, 'the transport of the gypsum'));
      const way = await waitFor(() => /** @type {any} */ (document.querySelector('[data-transport-dialog]')), 5000, 'the transport\'s dialog');
      assert.ok(way.querySelectorAll('[data-transport-leg]').length === 2 && !/climate\./.test(way.textContent), 'the database\'s own legs: ' + way.textContent);
      set(way.querySelector('[data-transport-leg="1"] [data-transport="km"]'), '');
      press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      await waitFor(() => !/** @type {any} */ (way.querySelector('[data-transport-error]')).hidden, 3000, 'a leg without its distance is refused');
      set(way.querySelector('[data-transport-leg="1"] [data-transport="km"]'), '100');
      assert.ok(way.querySelector('[data-transport-error]').hidden, 'and taken when it is given');
      press(document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'));
      await waitFor(() => at('[data-climate-material-row="m:gips"] [data-climate-transport-state="ok"]'), 10000, 'the transport counts');
      assert.equal((await declaration.site(ds.id)).transports['m:gips'].legs[1].km, 100);
      // An EPD and a transport on one material: its controls stay on one line, the states under the name.
      const mid = (sel) => { const r = at(sel).getBoundingClientRect(); return r.top + r.height / 2; };
      assert.ok(Math.abs(mid('[data-climate-material="m:gips"]') - mid('[data-climate-transport="m:gips"]')) < 8, 'one line: ' + mid('[data-climate-material="m:gips"]') + ', ' + mid('[data-climate-transport="m:gips"]'));
      await view('site');
      assert.equal(at('[data-climate-area-now]').getAttribute('data-climate-area-now'), '100', 'the storeys\' sum');
      press(at('[data-climate-energy-add]'));
      set(await waitFor(() => at('[data-climate-energy="0"] [data-energy="amount"]'), 5000, 'an energy row'), '1000');
      await waitFor(() => { const e = at('[data-climate-energy-gwp]'); return e && e.getAttribute('data-climate-energy-gwp') === '40'; }, 5000, 'its emissions');
      await view('form');
      assert.ok(!/climate\./.test(at('[data-climate-result="form"]').textContent), at('[data-climate-result="form"]').textContent);
      const line = (id) => at(`[data-form-line="${id}"]`).getAttribute('data-value');
      assert.ok(line('uplifted') === '' && line('a13specific') === '400' && line('energy') === '40' && line('a4generic') === '24' && line('a4project') === '13', 'nothing is uplifted before the coverage is given');
      set(at('[data-climate-form="coverage"]'), '40');
      assert.ok(line('uplifted') === '' && at('[data-climate-form="coverage"]').error, 'under 50 is refused, and said');
      set(at('[data-climate-form="coverage"]'), '80');
      assert.equal(line('uplifted'), String(Math.round((443.2 + 175 + 12.6 + 28) / 0.8)));
      set(at('[data-climate-form="municipality"]'), 'Provby'); set(at('[data-climate-form="storeys"]'), '2'); at('[data-climate-use="kontor"]').click();
      await waitFor(async () => { const f = (await declaration.site(ds.id)).form; return f.coverage === 80 && f.municipality === 'Provby' && f.storeys === 2 && f.uses.join() === 'kontor'; }, 5000, 'the details are kept');
      await view('declaration');
      await pick('[data-climate-state]', 'built');
      await waitFor(async () => (await declaration.site(ds.id)).state === 'built', 5000, 'as built');
      await waitFor(() => at('[data-climate-result="declaration"]') && at('[data-climate-against]'), 10000, 'the version to compare with');
      await pick('[data-climate-against]', before.id);
      const card = await waitFor(() => at('[data-climate-against-card]'), 20000, 'the comparison');
      assert.ok(at('[data-climate-against-figures]') && at('[data-climate-against-quantities]') && !/climate\./.test(card.textContent), card.textContent);
      await pick('[data-climate-builder="name"]', 'Provbygge AB'); await pick('[data-climate-builder="number"]', '556000-0000');
      assert.ok(at('[data-climate-builder-keep]').checked === false && await declaration.keptBuilder(ds.id) === null, 'not kept');
      at('[data-climate-builder-keep]').click();
      await waitFor(async () => ((await declaration.keptBuilder(ds.id)) || {}).name === 'Provbygge AB', 5000, 'kept when ticked');
      at('[data-climate-builder-keep]').click();
      await waitFor(async () => (await declaration.keptBuilder(ds.id)) === null, 5000, 'and gone when not');
      press(at('[data-climate-report]'));
      await waitFor(() => saves.length === 1, 30000, 'the report');
      assert.ok(/\.docx$/.test(saves[0][0]) && saves[0][1] > 2000, saves[0].join(' '));
      await view('summary');
      assert.ok(at('[data-climate-result="summary"]').parentElement.textContent.includes('100'), 'the area in the note');
    } finally {
      files.download = download;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('climate: what Boverket\'s form asks for: the uplift by the coverage after its own example, the split, the weights, and the model\'s own statements (P-861)', async (assert) => {
    const form = D.require('analysis/climate-form');
    const none = form.clean({ coverage: '95', uses: ['kontor', 'x'], storeys: -1, garage: 10.4 });
    assert.deepEqual([none.coverage, none.uses, none.storeys, none.garage, none.municipality], [null, ['kontor'], null, 10, '']);
    // Boverket's example: 2 078 728 kg at 95 % is 2 188 135 kg.
    const row = (o) => Object.assign({ category: 'grund', mass: 100, specific: null, resource: { name: 'Fabriksbetong', category: 'Betong' }, gwp: { a1a3: 0, a4: 0, a5: 0, total: 0 } }, o);
    const rows = [row({ gwp: { a1a3: 2000000, a4: 0, a5: 8728 } }), row({ mass: 300, resource: { name: 'Balk', category: 'Stål' }, specific: { a1a3: 50000, a5: true }, gwp: { a1a3: 50000, a4: 15000, a5: 5000 } }), row({ mass: null }), row({ category: 'skarm', mass: 900, gwp: null })];
    const count = (coverage, energy) => form.figures({ rows, energy, area: 1000, entered: form.clean({ coverage }) });
    const f = count(95, 1000);
    assert.deepEqual([f.a13, f.a4, f.spill, f.products, Math.round(f.uplifted), Math.round(f.total)], [[2000000, 50000], [15000, 0], [8728, 5000], 2078728, 2188135, 2189135], 'the energy is added after the uplift');
    assert.ok(near(f.perArea, 2189.1347, 1e-3), String(f.perArea));
    assert.deepEqual([f.weights.grund.list.map((x) => [x.name, x.share]), f.weights.grund.without, f.weights.barande.list], [[['Stål', 75], ['Betong', 25]], 1, []], 'only the load-bearing parts, by weight');
    assert.deepEqual([count(49, 1).total, count(101, 1).total, count(null, 1).uplifted, count(95, null).total, Math.round(count(95, null).uplifted)], [null, null, null, null, 2188135], 'nothing is uplifted without a valid coverage, and no total without the energy');
    const lines = form.lines({ property: '', area: null, entered: none, figures: count(null, null) });
    assert.deepEqual(form.missing(lines), [t('climate.fact.property'), t('climate.form.municipality'), t('climate.form.north'), t('climate.form.east'), t('climate.form.storeys')]);
    assert.ok(!/climate\./.test(JSON.stringify(lines.map((g) => [g.label, g.lines.map((x) => [x.label, x.text])]))), 'every text is there');
    // The model proposes only what it states.
    const bare = await declaredDataset({}, 'Formulärhuset utan läge');
    assert.deepEqual(await form.proposals(bare.id), { place: null, storeys: null });
    const m = declared();
    const crs = m.add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)");
    const context = /(#\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(await m.file().text());
    m.add(`IFCMAPCONVERSION(${context ? context[1] : '$'},#${crs},500000.,6580000.,0.,$,$,$)`);
    m.properties([m.storeys[0]], 'Pset_BuildingStoreyCommon', { AboveGround: 'IFCLOGICAL(.F.)' });
    m.properties([m.storeys[1]], 'Pset_BuildingStoreyCommon', { AboveGround: 'IFCLOGICAL(.T.)' });
    const ds = await imports.run(m.file(), { format: 'model' }, null, 'Formulärhuset'); created.push(ds.id);
    assert.deepEqual(await form.proposals(ds.id), { place: { north: 6580000, east: 500000 }, storeys: { storeys: 1, basements: 1 } });
    return 'ok';
  }, 60000);

  test('climate: the project\'s own transports take the place of the generic A4 with the database\'s values for the fuel (P-890)', async (assert) => {
    const transport = D.require('analysis/climate-transport'); const db = klimatdb.compact(database(), '09.09.000');
    const gypsum = db.resources.find((r) => r.id === '9000000005');
    const own = transport.start(gypsum);
    assert.deepEqual(own.legs.map((l) => [l.km, l.perTkm, l.fuel, l.vehicle]), [[40, 2.5, '9000000009', 'Lastbil, närdistribution, prov'], [200, 1, '9000000009', 'Lastbil, landsväg, prov']]);
    assert.ok(near(transport.perKg(own, db), (40 * 2.5 + 200) * 0.09 / 1000, 1e-9), 'the generic legs: km × MJ per tonne-kilometre × the fuel');
    assert.deepEqual(transport.vehicles(db).map((v) => v.vehicle).sort(), ['Lastbil, landsväg, prov', 'Lastbil, närdistribution, prov']);
    // Boverket's two examples (Indata för transport): 174 litres of HVO100, and 30 t over 100 and 40 km with diesel.
    const theirs = { energy: [{ id: 'hvo', unit: 'MJ', value: 0.0204, per: { unit: 'liter', value: 34 } }, { id: 'diesel', unit: 'MJ', value: 0.0757, per: null }], resources: [] };
    assert.ok(near(transport.ofFuel(transport.clean({ way: 'fuel', fuel: 'hvo', amount: 174, unit: 'liter' }), theirs), 120.7, 0.05));
    const trip = transport.clean({ way: 'distance', legs: [{ km: 100, perTkm: 1, fuel: 'diesel' }, { km: 40, perTkm: 1.5, fuel: 'diesel' }] });
    assert.ok(near(transport.perKg(trip, theirs) * 30000, 363.4, 0.05));
    assert.deepEqual(transport.cleanAll({ a: { way: 'x' }, b: null, c: { way: 'fuel', fuel: 'hvo', amount: -1, unit: 'MJ' } }), { c: { way: 'fuel', legs: [], fuel: 'hvo', amount: null, unit: 'MJ' } });
    // On rows: the declared ones of the material, the fuel shared out by weight, and why a row keeps the generic value.
    const row = (o) => Object.assign({ key: 'm:gips', label: 'Gips', category: 'inner', mass: 100, gwp: { a1a3: 25, a4: 3, a5: 4, total: 32 } }, o);
    const rows = [row({}), row({ mass: 300 }), row({ mass: null }), row({ category: 'ingar_inte' }), row({ key: 'm:betong' })];
    const fuel = transport.clean({ way: 'fuel', fuel: '9000000009', amount: 10, unit: 'liter' });
    const got = transport.apply(rows, { 'm:gips': fuel }, db);
    assert.ok(near(got[0].gwp.a4, 8.1) && near(got[1].gwp.a4, 24.3) && near(got[0].gwp.total, 37.1), JSON.stringify(got));
    assert.deepEqual(got.slice(2).map((r) => [r.gwp.a4, r.transportReason || '']), [[3, 'mass'], [3, ''], [3, '']]);
    assert.equal(rows[0].gwp.a4, 3, 'the rows given are not changed');
    assert.equal(transport.apply(rows, { 'm:gips': transport.clean({ way: 'fuel', fuel: '', amount: 10, unit: 'liter' }) }, db)[0].transportReason, 'data');
    // Through the declaration of a model: kept with the model alone, in the form's own field, and in the report.
    const ds = await declaredDataset({}, 'Transporthuset'); const other = await declaredDataset({}, 'Huset bredvid');
    const site = await declaration.setSite(ds.id, { transports: { 'm:gips': { way: 'distance', legs: [{ km: 100, perTkm: 1, fuel: '9000000009', vehicle: 'Lastbil, landsväg, prov' }] } } });
    assert.deepEqual((await declaration.site(other.id)).transports, {}, 'another model has none of it');
    const c = await counted(ds.id, db, { transport: await declaration.transportFor(ds.id, db) });
    assert.ok(near(c.inner.gwp.a4, 700 * 100 * 0.09 / 1000) && near(c.outer.gwp.a4, 24) && near(c.inner.gwp.a5, 28), '700 kg over 100 km; concrete and the waste as before: ' + JSON.stringify(c.inner.gwp));
    const d = declaration.build({ name: ds.name, facts: await declaration.facts(ds.id), elements: c.decided.elements, rows: c.rows, site, model: await declaration.modelArea(ds.id), db, value: 'conservative' });
    assert.deepEqual(d.figures.a4.map((v) => Math.round(v * 10) / 10), [24, 6.3]);
    const text = D.require('docgen/climate-report').text(d).replace(/\\/g, '');
    assert.ok(text.includes(t('climate.report.transport')) && text.includes('Lastbil, landsväg, prov') && !/climate\.|undefined|NaN/.test(text), text);
    assert.ok(declaration.table(d).rows.some((r) => r[1] === t('climate.transport.of', { name: 'Gips' }) && r[2] === 6.3));
    await declaration.setSite(ds.id, { transports: {} });
    return 'ok';
  }, 60000);

  test('climate: a part of its own that is a surface layer, and materials named in the app\'s other languages (P-883)', async (assert) => {
    const parts = (name, o = {}, parent = {}, settled = {}) => {
      const wall = Object.assign({ id: 1, guid: 'W', typ: 'IfcWall', cls: 'IfcWall', namn: 'Vägg', typnamn: '', predefined: null, external: false, loadBearing: false, parent: null, host: null, hasParts: true }, parent);
      const part = Object.assign({ id: 2, guid: 'P', typ: 'IfcBuildingElementPart', cls: 'IfcBuildingElementPart', namn: '', typnamn: '', predefined: null, external: null, loadBearing: null, parent: 1, host: null }, o);
      const posts = climate.postsOf(part, { volume: 0.02, area: o.thick ? 0.2 : 10, mass: null, sources: {}, notes: [] }, { kind: 'single', items: [[name, null, null, null, null, null]] }).map((p) => Object.assign(p, { id: 2, guid: 'P', typ: part.typ, typnamn: '' }));
      const p = climate.decide({ elements: [wall, part], posts }, { settled }).posts[0];
      return [p.surface ? (p.surface.sure ? 'ut' : p.surface.reason) : '-', p.category, p.surface ? p.surface.key : ''];
    };
    assert.deepEqual(parts('Tapet'), ['ut', 'ingar_inte', 'P#0'], 'a wallpaper is always towards a room');
    assert.deepEqual(parts('Målning'), ['part', 'inner', 'P#0'], 'a paint counts until the person has chosen, since the part\'s place is not read');
    assert.equal(parts('Målning', { namn: 'Invändigt ytskikt' })[0], 'ut', 'the part\'s own name says the inner side');
    assert.equal(parts('Material A', { namn: 'Puts' })[0], 'part', 'the part\'s name when the material says nothing');
    assert.deepEqual([parts('Gipsskiva')[0], parts('Betong')[0], parts('Fasadputs', {}, { external: true })[0], parts('Parkett', { thick: true })[0]], ['-', '-', '-', 'thick']);
    assert.equal(parts('Tapet', {}, { cls: 'IfcStair', typ: 'IfcStair' })[0], '-', 'only walls, slabs and roofs');
    assert.deepEqual([parts('Målning', {}, {}, { 'P#0': 'ingar_inte' })[1], parts('Tapet', {}, {}, { 'P#0': 'ingar' })[1], parts('Tapet', {}, {}, { P: 'inner' })[1]], ['ingar_inte', 'inner', 'inner'], 'the person decides');
    // Layers of an interior wall: a finish, a core and a board, by the names of each language.
    const ends = (finish, board) => {
      const el = { id: 1, guid: 'G', typ: 'IfcWall', cls: 'IfcWall', namn: 'x', typnamn: '', predefined: null, external: false, loadBearing: false, parent: null, host: null };
      const items = [[finish, 0.001], [board, 0.013], ['Kern', 0.1]].map(([n, d]) => [n, d, null, null, null, null, null, null]);
      return climate.decide({ elements: [el], posts: climate.postsOf(el, { volume: 1, area: 10, mass: null, sources: {}, notes: [] }, { kind: 'layers', items }).map((p) => Object.assign(p, { id: 1, guid: 'G' })) }).posts.map((p) => (p.surface && p.surface.sure ? 'ut' : '-')).join('');
    };
    for (const [finish, board] of [['Vægmaling', 'Gipsplade'], ['Fliser', 'Krydsfinerplade'], ['Maling', 'Gipsplate'], ['Innvendig puss', 'Sponplate'], ['Sparkel', 'Gipsplater'], ['Maalaus', 'Kipsilevy'], ['Tapetti', 'Lastulevy'], ['Tasoite', 'Kipsilevy'], ['Málning', 'Gifsplata'], ['Veggfóður', 'Spónaplata'], ['Flísar', 'Gifsplötur']]) assert.equal(ends(finish, board), 'ut--', finish + ' on ' + board);
    assert.equal(ends('Letklinker', 'Lettklinkerblokk'), '---', 'lightweight aggregate is no tile');
    assert.deepEqual([climate.groupsOf('Træ'), climate.groupsOf('eriste'), climate.groupsOf('gler')], [['12'], ['7'], ['4']], 'the category of IfcMaterial too');
    return 'ok';
  });

  test('climate: interior surface layers among the material layers are proposed as not included by place, category and material, and the person decides (P-875)', async (assert) => {
    const decided = (cls, o, layers, settled = {}, more = {}) => {
      const el = Object.assign({ id: 1, guid: 'G', typ: cls, cls, namn: 'x', vaning: '', typnamn: 'T', predefined: null, external: null, loadBearing: null, parent: null, host: null }, o);
      const items = layers.map(([name, mm, category, priority]) => [name, mm / 1000, null, category || null, null, null, priority === undefined ? null : priority, null]);
      const posts = climate.postsOf(el, { volume: 1, area: 10, mass: null, sources: {}, notes: [] }, Object.assign({ kind: 'layers', items }, more)).map((p) => Object.assign(p, { id: 1, guid: 'G', typ: cls, typnamn: 'T' }));
      return climate.decide({ elements: [el], posts }, { settled }).posts;
    };
    const says = (...a) => decided(...a).map((p) => (p.surface ? (p.surface.sure ? 'ut' : p.surface.reason) : '-')).join(' ');
    const inner = { external: false, loadBearing: false }; const outer = { external: true };
    assert.equal(says('IfcWall', inner, [['Färg', 1], ['Gipsskiva 13', 13], ['Mineralull', 70], ['Gipsskiva 13', 13], ['Kakel', 8]]), 'ut - - - ut', 'paint and tile go, the boards stay');
    assert.equal(says('IfcWall', inner, [['Tapet', 1], ['Spackel', 2], ['Betong', 150], ['Puts', 10]]), 'ut ut - ut', 'a layer under another surface layer too');
    assert.equal(says('IfcWall', outer, [['Fasadtegel', 108], ['Mineralull', 200], ['Plastfolie', 1], ['Gips', 13], ['Färg', 1]]), '- - - - ut', 'the brick tells which side is outside');
    assert.equal(says('IfcWall', outer, [['Puts', 10], ['Betong', 150], ['Puts', 10]]), 'side - side', 'nothing tells the sides apart');
    assert.equal(says('IfcWall', outer, [['Puts', 10], ['Lättklinkerblock', 250], ['Tapet', 1]]), '- - ut', 'the wallpaper is inside, so the plaster is the façade\'s');
    assert.equal(says('IfcWall', outer, [['Puts', 10, 'Outer finish'], ['Betong', 150], ['Puts', 10, 'Inner finish']]), '- - ut', 'the layers\' own categories');
    assert.equal(says('IfcWall', {}, [['Färg', 1], ['Betong', 150]]), 'side -', 'IsExternal is not given');
    assert.equal(says('IfcWall', inner, [['Material A', 5, 'Finish'], ['Betong', 150]]), 'material -');
    assert.equal(says('IfcWall', inner, [['Material A', 5, 'Finish', 10], ['Betong', 150, 'LoadBearing', 90]]), 'ut -', 'the lowest priority of the set');
    assert.equal(says('IfcWall', inner, [['Gipsskiva', 13, 'Finish'], ['Betong', 150]]), '- -', 'a board stays whatever its category');
    assert.equal(says('IfcSlab', { predefined: 'FLOOR' }, [['Betong', 200], ['Parkett', 14]]), '- ut');
    assert.equal(says('IfcSlab', { predefined: 'FLOOR' }, [['Betong', 200], ['Klinker', 60]]), '- thick');
    assert.equal(says('IfcSlab', { predefined: 'ROOF' }, [['Färg', 1], ['Betong', 200], ['Färg', 1]], {}, { sense: 1 }), 'ut - -', 'a roof\'s layers run upwards');
    assert.equal(says('IfcSlab', { predefined: 'ROOF' }, [['Färg', 1], ['Betong', 200], ['Färg', 1]], {}, { sense: -1 }), '- - ut');
    assert.equal(says('IfcWall', inner, [['Betong', 150], ['Färg', 1], ['Betong', 50]]), '- - -', 'a paint within the wall is no surface');
    assert.equal(says('IfcColumn', {}, [['Betong', 150], ['Färg', 1]]), '- -');
    // What counts, the rule said, and the person's own choice.
    const wall = [['Färg', 1], ['Betong', 150]];
    const cat = (settled, o = inner) => { const p = decided('IfcWall', o, wall, settled)[0]; return [p.category, p.uncertain, p.rule]; };
    assert.deepEqual([cat({}), cat({ 'G#0': 'ingar' }), cat({}, { external: false, loadBearing: true })], [['ingar_inte', false, 'surface'], ['inner', false, 'person'], ['ingar_inte', false, 'surface']]);
    const unsure = { external: null, loadBearing: true, predefined: null };
    assert.deepEqual([cat({}, unsure)[0], cat({}, unsure)[1], cat({ 'G#0': 'ingar_inte' }, unsure)[0]], ['barande', true, 'ingar_inte'], 'an unsure layer counts until the person has chosen');
    const posts = decided('IfcWall', inner, wall);
    assert.equal(posts[0].ruleText, t('climate.surface.room', { material: 'Färg' }));
    assert.deepEqual(climate.surfaceGroups(posts).map((g) => [g.count, g.keys, g.sure, g.choice]), [[1, ['G#0'], true, '']]);
    const table = climate.settleTable([], posts);
    assert.ok(table.rows.length === 1 && table.rows[0].length === table.columns.length && table.rows[0].includes(t('climate.cat.ingar_inte')), JSON.stringify(table.rows));
    assert.deepEqual(decided('IfcWall', { external: false, predefined: 'MOVABLE' }, wall).map((p) => p.surface), [undefined, undefined], 'nothing to say of what is not included anyway');
    return 'ok';
  });

  test('climate: the surface layers of a model file stand under Att avgöra with the rule, and a choice there counts them again (P-875)', async (assert) => {
    await klimatdb.store(klimatdb.compact(database(), '09.09.000'));
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'ytskikt.ifc', storeys: ['Plan 1'] });
    const mat = (name) => m.add(`IFCMATERIAL('${name}',$,$)`);
    const betong = mat('Betong'); const farg = mat('Målning'); const puts = mat('Puts'); const tapet = mat('Tapet');
    const layer = (id, d, category, priority) => m.add(`IFCMATERIALLAYER(#${id},${d},$,$,$,${category ? `'${category}'` : '$'},${priority === undefined ? '$' : priority})`);
    const usage = (layers, axis, sense) => m.add(`IFCMATERIALLAYERSETUSAGE(#${m.add(`IFCMATERIALLAYERSET(${m.list(layers)},'Uppbyggnad',$)`)},.${axis}.,.${sense}.,0.,$)`);
    const element = (cls, name, tail) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,${tail})`);
    const inner = element('IFCWALL', 'Innervägg', '.STANDARD.'); const unknown = element('IFCWALL', 'Vägg utan uppgift', '.STANDARD.'); const roof = element('IFCSLAB', 'Tak', '.ROOF.');
    // A wall whose layers are elements of their own: IfcBuildingElementPart aggregated by the wall, one material each.
    const whole = element('IFCWALL', 'Vägg av delar', '.STANDARD.');
    const [core, paper, paint] = ['Kärna', 'Beklädnad', 'Yta'].map((name) => element('IFCBUILDINGELEMENTPART', name, '.NOTDEFINED.'));
    m.aggregate(whole, [core, paper, paint]);
    m.contain(m.storeys[0], [inner, unknown, roof, whole]);
    [[core, 1.5], [paper, 0.01], [paint, 0.01]].forEach(([id, volume]) => m.quantities([id], 'Mängder', { NetVolume: ['VOLUME', volume], NetArea: ['AREA', 10] }));
    m.properties([inner, whole], 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.F.)', LoadBearing: 'IFCBOOLEAN(.F.)' });
    m.quantities([inner, unknown], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 1.51], NetSideArea: ['AREA', 10] });
    m.quantities([roof], 'Qto_SlabBaseQuantities', { NetVolume: ['VOLUME', 2.02], NetArea: ['AREA', 10] });
    const tie = (id, u) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${id}),#${u})`);
    tie(core, betong); tie(paper, tapet); tie(paint, farg);
    tie(inner, usage([layer(farg, 0.001, '', 5), layer(betong, 0.15, 'LoadBearing', 90)], 'AXIS2', 'POSITIVE'));
    tie(unknown, usage([layer(puts, 0.01), layer(betong, 0.15)], 'AXIS2', 'POSITIVE'));
    tie(roof, usage([layer(farg, 0.001), layer(betong, 0.2), layer(farg, 0.001)], 'AXIS3', 'NEGATIVE'));
    const ds = await imports.run(m.file(), { format: 'model' }, null, 'Ytskiktshuset'); created.push(ds.id);
    const data = await climate.gather(ds.id);
    const read = data.posts.find((p) => p.namn === 'Innervägg').materials;
    assert.deepEqual([read.sense, read.items[0][6], read.items[1][6]], [1, 5, 90], 'the direction and the priorities of the file');
    const of = (decided, name) => decided.posts.filter((p) => p.namn === name).map((p) => p.category);
    const first = climate.decide(data);
    assert.deepEqual([of(first, 'Innervägg'), of(first, 'Vägg utan uppgift'), of(first, 'Tak')], [['ingar_inte', 'inner'], ['inner', 'inner'], ['skarm', 'skarm', 'ingar_inte']], 'the roof\'s first layer is its top');
    assert.deepEqual(['Vägg av delar', 'Kärna', 'Beklädnad', 'Yta'].map((name) => of(first, name)), [[], ['inner'], ['ingar_inte'], ['inner']], 'the whole counts in its parts: the wallpaper is out, the paint counts until the person has chosen');
    assert.deepEqual(first.posts.filter((p) => p.surface && p.typ === 'IfcBuildingElementPart').map((p) => [p.namn, p.surface.reason, p.surface.key === p.guid + '#0']), [['Beklädnad', 'partroom', true], ['Yta', 'part', true]]);
    assert.ok(climate.decide(data, { surfaces: false }).posts.every((p) => p.category !== 'ingar_inte'), 'the material inventory keeps every layer with its element');
    const d = declaration.build({ name: ds.name, facts: await declaration.facts(ds.id), elements: first.elements, rows: climate.compute(first.posts, {}), site: await declaration.site(ds.id), model: await declaration.modelArea(ds.id), db: null, value: 'conservative' });
    assert.deepEqual(['surfacesout', 'surfaces'].map((k) => (d.open.find((p) => p.id === k) || {}).n), [3, 2], JSON.stringify(d.open));
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const at = (sel) => /** @type {any} */ (root.querySelector(sel));
      await waitFor(() => shell.store.get().datasets.some((x) => x.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } });
      shell.activate('analysera');
      await waitFor(() => at('[data-climate-result="summary"]'), 30000, 'the summary');
      assert.ok(at('[data-climate-result="summary"]').parentElement.textContent.includes(t('climate.note.surfaces', { out: 3, unsure: 2 })), 'never silent');
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set(await waitFor(() => at('[data-climate-view]'), 10000, 'the views'), 'settle');
      const card = await waitFor(() => at('[data-climate-surfaces]'), 20000, 'the surface layers');
      assert.equal(card.getAttribute('data-climate-surfaces'), '5', 'one group for each wall, the roof and each part that is a surface layer');
      assert.equal(at('[data-climate-surface-row="0"]').getAttribute('data-climate-surface-sure'), 'false', 'the unsure one first');
      assert.ok(card.textContent.includes(t('climate.surface.side', { material: 'Puts' })) && !/climate\./.test(card.textContent), card.textContent);
      const wall = Array.from(card.querySelectorAll('[data-climate-surface-row]')).find((r) => r.textContent.includes('IfcWall') && r.getAttribute('data-climate-surface-sure') === 'true');
      const part = Array.from(card.querySelectorAll('[data-climate-surface-row]')).find((r) => r.textContent.includes(t('climate.surface.part', { material: 'Målning' })));
      assert.equal(part && part.getAttribute('data-climate-surface-sure'), 'false', 'the part waits for the person');
      set(wall.querySelector('[data-climate-surface]'), 'ingar');
      await waitFor(async () => Object.values(await climate.settled(ds.id)).includes('ingar'), 5000, 'the choice is kept');
      assert.deepEqual(of(climate.decide(data, { settled: await climate.settled(ds.id) }), 'Innervägg'), ['inner', 'inner'], 'the paint counts when the person says so');
      set(await waitFor(() => { const rows = Array.from(root.querySelectorAll('[data-climate-surface-row]')); const r = rows.find((x) => x.textContent.includes(t('climate.surface.part', { material: 'Målning' }))); return r && rows.some((x) => x.querySelector('[data-climate-surface]').value === 'ingar') ? r.querySelector('[data-climate-surface]') : null; }, 10000, 'the part\'s row, drawn again'), 'ingar_inte');
      await waitFor(async () => Object.values(await climate.settled(ds.id)).includes('ingar_inte'), 5000, 'the part\'s choice is kept');
      assert.deepEqual(of(climate.decide(data, { settled: await climate.settled(ds.id) }), 'Yta'), ['ingar_inte'], 'the part\'s paint goes when the person says so');
    } finally { root.remove(); }
    return 'ok';
  }, 120000);

  test('climate: the builder of the declaration stays in memory until the person keeps it, and leaves only by the review (P-876)', async (assert) => {
    const ds = await declaredDataset({}, 'Byggherrehuset'); const review = D.require('ui/share/review'); const scan = D.require('data/share-scan');
    const who = { number: '556000-0000', name: 'Provbygge AB', address: 'Provgatan 1, 123 45 Provby', email: 'prov@example.com' };
    assert.equal(await declaration.keptBuilder(ds.id), null);
    const report = D.require('docgen/climate-report');
    const input = { name: ds.name, facts: await declaration.facts(ds.id), elements: [], rows: [], site: await declaration.site(ds.id), model: await declaration.modelArea(ds.id), db: null, value: 'conservative' };
    const missing = (d) => d.open.some((p) => p.id === 'builder');
    const full = declaration.build(Object.assign({ builder: who }, input));
    assert.ok(!missing(full) && missing(declaration.build(input)) && missing(declaration.build(Object.assign({ builder: { name: 'Provbygge AB' } }, input))));
    const text = report.text(full).replace(/\\/g, '');
    assert.ok(Object.values(who).every((x) => text.includes(x)), text);
    assert.ok(!JSON.stringify(declaration.table(full)).includes('Provbygge'), 'the dataset made of the declaration has nothing of it');
    await declaration.keepBuilder(ds.id, who);
    assert.deepEqual(await declaration.keptBuilder(ds.id), who);
    const log = async (id) => JSON.stringify(await (await datasets.ensureOpen(id)).engine.exec('select * from _log'));
    assert.ok(!(await log(ds.id)).includes('Provbygge'), 'nothing in the history');
    const part = (await scan.inspect(ds.id)).parts.find((p) => p.id === 'builder');
    assert.deepEqual([part.names, part.start], [['Provbygge AB'], 'remove']);
    const answer = async (value) => {
      const open = async (spec) => { const el = Array.from(spec.body.querySelectorAll('dm-select')).find((x) => String(x.getAttribute('label') || x.label).includes('Provbygge AB')); assert.ok(el, 'the review names it'); if (value) { el.value = value; el.dispatchEvent(new Event('change')); } return true; };
      const got = await review.review(/** @type {any} */ ({ store: { get: () => ({ datasets: [ds] }) }, ui: { dialog: { open } } }), [ds.id]);
      return got.transform[ds.id];
    };
    const holds = async (tr) => { const copy = await datasets.importBytes(await scan.copy(ds.id, tr), { name: 'Kopia' }); created.push(copy.id); return declaration.keptBuilder(copy.id); };
    assert.equal(await holds(undefined), null, 'a copy without the review has none');
    assert.equal(await holds(await answer('')), null, 'left out from the start');
    assert.deepEqual(await holds(await answer('keep')), who, 'kept when the person says so');
    await declaration.keepBuilder(ds.id, null);
    assert.ok(await declaration.keptBuilder(ds.id) === null && !(await scan.inspect(ds.id)).parts.some((p) => p.id === 'builder'));
    return 'ok';
  }, 90000);

  test('climate: cleanup', async () => {
    D.net.unvirtual('tests/klimat/');
    klimatdb.setConnector(null);
    for (const key of KEYS) { if (saved[key] === null || saved[key] === undefined) await idb.deleteSetting(key); else await idb.setSetting(key, saved[key]); }
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();
