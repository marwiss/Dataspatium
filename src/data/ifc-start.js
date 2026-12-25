// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The file of a new, empty building model, written here (P-986), so that the first model needs neither Python nor the internet: the
 * same instances as the wheel's `_ifc_new_model` makes (python/dataspatium.py, which the tests compare it with): an IfcProject in
 * metres and metres per second with the contexts Model (Body, Axis) and Plan (Axis, Annotation; P-1725), an IfcSite, an IfcBuilding and the first IfcBuildingStorey at its height, the names
 * and numbers that were entered, and the responsible party as an IfcActor. In IFC2X3 every rooted instance shares one owner history
 * that names the app and no person. Steps after it are the core's, in Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-start', ['data/ifc-step'], (step) => {
    /** The view definition a header names per schema, as the core's set_header writes it. */
    const VIEWS = { IFC2X3: 'ViewDefinition [CoordinationView_V2.0]', IFC4: 'ViewDefinition [notYetAssigned]', IFC4X3_ADD2: 'ViewDefinition [notYetAssigned]' };
    const TEXT = 255;
    /** A text of STEP, `$` for none. */
    const str = (v) => { const s = String(v == null ? '' : v).trim(); return s ? step.stepString(s, TEXT) : '$'; };
    /** A real of STEP, to a nanometre. */
    const num = (v) => { const n = Math.round(Number(v) * 1e9) / 1e9; const s = String(n === 0 ? 0 : n); return /e/.test(s) ? n.toFixed(9) : s.includes('.') ? s : s + '.'; };

    /**
     * @param {string} schema IFC4X3_ADD2, IFC4 or IFC2X3
     * @param {{project: string, site: string, building?: string, storey?: string, elevation?: number, site_only?: boolean, site_long_name?: string, land_id?: string, building_long_name?: string, building_id?: string, storey_description?: string, author?: string, organization?: string, party?: any}} names data/ifc-new settings and identity
     * @param {{fileName: string, created?: Date}} options
     * @returns {{bytes: Uint8Array, entities: number, storeys: number}}
     */
    function write(schema, names, options) {
      const old = schema === 'IFC2X3';
      const created = options.created || new Date();
      const lines = [];
      const add = (text) => { lines.push(`#${lines.length + 1}=${text};`); return '#' + lines.length; };
      const guid = () => `'${step.newGlobalId()}'`;
      let owner = '$';
      if (old) {
        const org = add("IFCORGANIZATION('Dataspatium','Dataspatium',$,$,$)");
        const user = add(`IFCPERSONANDORGANIZATION(${add("IFCPERSON('user','User','',$,$,$,$,$)")},${org},$)`);
        owner = add(`IFCOWNERHISTORY(${user},${add(`IFCAPPLICATION(${org},'3','Dataspatium','Dataspatium')`)},$,.ADDED.,$,$,$,${Math.floor(created.getTime() / 1000)})`);
      }
      const axis = (z) => add(`IFCAXIS2PLACEMENT3D(${add(`IFCCARTESIANPOINT((0.,0.,${num(z)}))`)},${add('IFCDIRECTION((0.,0.,1.))')},${add('IFCDIRECTION((1.,0.,0.))')})`);
      const place = (rel, z = 0) => add(`IFCLOCALPLACEMENT(${rel},${axis(z)})`);
      const si = [['LENGTHUNIT', 'METRE'], ['AREAUNIT', 'SQUARE_METRE'], ['VOLUMEUNIT', 'CUBIC_METRE'], ['PLANEANGLEUNIT', 'RADIAN'], ['TIMEUNIT', 'SECOND']].map(([kind, unit]) => add(`IFCSIUNIT(*,.${kind}.,$,.${unit}.)`));
      // A speed has no unit unless the project assigns one, and IFC has no SI unit of it (P-2670). IFC 4.3 has a Name after the user defined type.
      const speed = add(`IFCDERIVEDUNIT((${add(`IFCDERIVEDUNITELEMENT(${si[0]},1)`)},${add(`IFCDERIVEDUNITELEMENT(${si[4]},-1)`)}),.LINEARVELOCITYUNIT.,$${schema === 'IFC4X3_ADD2' ? ',$' : ''})`);
      const units = add(`IFCUNITASSIGNMENT((${si.concat(speed).join(',')}))`);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${axis(0)},$)`);
      for (const [name, view] of [['Body', 'MODEL_VIEW'], ['Axis', 'GRAPH_VIEW']]) add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('${name}','Model',*,*,*,*,${context},$,.${view}.,$)`);
      // The plan's contexts are there from the start: two people who each make them in the same version get a conflict in the merge (P-1725).
      const flat = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-05,${add(`IFCAXIS2PLACEMENT2D(${add('IFCCARTESIANPOINT((0.,0.))')},${add('IFCDIRECTION((1.,0.))')})`)},$)`);
      for (const [name, view] of [['Axis', 'GRAPH_VIEW'], ['Annotation', 'PLAN_VIEW']]) add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('${name}','Plan',*,*,*,*,${flat},$,.${view}.,$)`);
      const project = add(`IFCPROJECT(${guid()},${owner},${str(names.project)},$,$,$,$,(${context},${flat}),${units})`);
      const holds = (whole, part) => add(`IFCRELAGGREGATES(${guid()},${owner},$,$,${whole},(${part}))`);
      const pset = (of, name, values) => {
        const set = add(`IFCPROPERTYSET(${guid()},${owner},'${name}',$,(${values.map(([key, value]) => add(`IFCPROPERTYSINGLEVALUE('${key}',$,${value},$)`)).join(',')}))`);
        add(`IFCRELDEFINESBYPROPERTIES(${guid()},${owner},$,$,(${of}),${set})`);
      };
      const sitePlace = place('$');
      const site = add(`IFCSITE(${guid()},${owner},${str(names.site)},$,$,${sitePlace},$,${str(names.site_long_name)},.ELEMENT.,$,$,$,$,$)`);
      holds(project, site);
      if (names.land_id) pset(site, 'Pset_LandRegistration', [['LandID', `${old ? 'IFCLABEL' : 'IFCIDENTIFIER'}(${str(names.land_id)})`]]);
      if (!names.site_only) {
        const buildingPlace = place(sitePlace);
        const building = add(`IFCBUILDING(${guid()},${owner},${str(names.building)},$,$,${buildingPlace},$,${str(names.building_long_name)},.ELEMENT.,$,$,$)`);
        holds(site, building);
        if (names.building_id) pset(building, 'Pset_BuildingCommon', [['BuildingID', `IFCIDENTIFIER(${str(names.building_id)})`], ['IsPermanentID', 'IFCBOOLEAN(.T.)']]);
        const z = Number(names.elevation) || 0;
        // IFC 4.3 has the height in the placement alone: IfcBuildingStorey.Elevation is deprecated there.
        holds(building, add(`IFCBUILDINGSTOREY(${guid()},${owner},${str(names.storey)},${str(names.storey_description)},$,${place(buildingPlace, z)},$,$,.ELEMENT.,${schema === 'IFC4X3_ADD2' ? '$' : num(z)})`));
      }
      if (names.party) partyOf(names.party);
      /** The responsible party as the core's set_responsible_party writes it (ai/write-tools partyOp has checked the fields). */
      function partyOf(p) {
        const spelled = old && p.role === 'COMMISSIONINGENGINEER' ? 'COMISSIONINGENGINEER' : p.role; // IFC2X3's spelling
        const role = p.role ? add(`IFCACTORROLE(.${spelled}.,${str(p.user_role)},$)`) : '$';
        const org = add(`IFCORGANIZATION($,${str(p.organization)},$,${role === '$' ? '$' : `(${role})`},$)`);
        const words = String(p.contact_person || '').split(/\s+/).filter(Boolean);
        const who = words.length ? add(`IFCPERSONANDORGANIZATION(${add(`IFCPERSON($,${str(words[words.length - 1])},${str(words.slice(0, -1).join(' '))},$,$,$,$,$)`)},${org},$)`) : org;
        const actor = add(`IFCACTOR(${guid()},${owner},${str(p.designation)},${str(p.contact_role)},$,${who})`);
        add(`IFCRELASSIGNSTOACTOR(${guid()},${owner},$,$,(${project}),$,${actor},${role})`);
      }
      const app = `Dataspatium ${D.version}`;
      const said = (v) => `(${v ? str(v) : "''"})`;
      const head = ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION(('${VIEWS[schema]}'),'2;1');`,
        `FILE_NAME(${str(options.fileName)},'${created.toISOString().slice(0, 19)}+00:00',${said(names.author)},${said(names.organization)},'${app}','Dataspatium - Dataspatium - ${D.version}','');`,
        `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;'];
      const bytes = new TextEncoder().encode(head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;', '']).join('\n'));
      return { bytes, entities: lines.length, storeys: names.site_only ? 0 : 1 };
    }
    return { VIEWS, write };
  });
})();
