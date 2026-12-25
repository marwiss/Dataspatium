// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two distribution boards with their circuits in IFC2X3, IFC4 or IFC 4.3, power in kilowatts, for the tests of the electrical load
 * (P-1612). The board EL1 has the breakers F1 to F3 as its parts: F1 feeds two luminaires one after the other, F2 an outlet that says
 * no load, and F3 the board EL2, whose breaker F4 feeds a motor on three phases. An outlet stands by itself. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/electric-net', [], () => {
    /** @param {string} [schema] @param {{plain?: boolean, joined?: boolean}} [options] plain: no circuits named; joined: false leaves every port unconnected */
    function make(schema = 'IFC4', options = {}) {
      const old = schema === 'IFC2X3'; const lines = /** @type {string[]} */ ([]); let next = 1; let g = 1; const ids = /** @type {Record<string, number>} */ ({}); const port = /** @type {Record<string, number>} */ ({});
      const add = (/** @type {string} */ s) => { const id = next++; lines.push(`#${id}=${s};`); return id; }; const G = () => ('0Elnat' + String(g++).padStart(16, '0')).slice(0, 22); const list = (/** @type {number[]} */ x) => '(' + x.map((i) => '#' + i).join(',') + ')';
      const who = add(`IFCPERSONANDORGANIZATION(#${add("IFCPERSON($,'Prov',$,$,$,$,$,$)")},#${add("IFCORGANIZATION($,'Prov',$,$,$)")},$)`); const O = '#' + add(`IFCOWNERHISTORY(#${who},#${add(`IFCAPPLICATION(#${add("IFCORGANIZATION($,'Prov',$,$,$)")},'1','Prov','Prov')`)},$,.${old ? 'ADDED' : 'NOCHANGE'}.,$,$,$,1766000000)`);
      const point = (/** @type {number[]} */ v) => add(`IFCCARTESIANPOINT((${v.map((x) => x.toFixed(3)).join(',')}))`); const world = add(`IFCAXIS2PLACEMENT3D(#${point([0, 0, 0])},$,$)`); const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
      const units = add(`IFCUNITASSIGNMENT(${list(['LENGTHUNIT.,$,.METRE', 'AREAUNIT.,$,.SQUARE_METRE', 'POWERUNIT.,.KILO.,.WATT', 'ELECTRICVOLTAGEUNIT.,$,.VOLT', 'ELECTRICCURRENTUNIT.,$,.AMPERE'].map((x) => add(`IFCSIUNIT(*,.${x}.)`)))})`);
      const place = (/** @type {number[]} */ v) => add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${point(v)},$,$)`)})`);
      const project = add(`IFCPROJECT('${G()}',${O},'El',$,$,$,$,(#${ctx}),#${units})`); const building = add(`IFCBUILDING('${G()}',${O},'Hus',$,$,#${place([0, 0, 0])},$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY('${G()}',${O},'Plan 1',$,$,#${place([0, 0, 0])},$,$,.ELEMENT.,0.)`);
      const aggregate = (/** @type {number} */ whole, /** @type {number[]} */ parts) => add(`IFCRELAGGREGATES('${G()}',${O},$,$,#${whole},${list(parts)})`); aggregate(project, [building]); aggregate(building, [storey]);
      const setOf = (/** @type {string} */ name, /** @type {Record<string, string>} */ values) => add(`IFCPROPERTYSET('${G()}',${O},'${name}',$,${list(Object.entries(values).map(([n, v]) => add(v[0] === '(' ? `IFCPROPERTYENUMERATEDVALUE('${n}',$,${v},$)` : v[0] === '>' ? `IFCPROPERTYBOUNDEDVALUE('${n}',$,$,$,$,${v.slice(1)})` : `IFCPROPERTYSINGLEVALUE('${n}',$,${v},$)`)))})`);
      const says = (/** @type {number} */ id, /** @type {string} */ name, /** @type {Record<string, string>} */ values) => add(`IFCRELDEFINESBYPROPERTIES('${G()}',${O},$,$,(#${id}),#${setOf(name, values)})`);
      const standing = /** @type {number[]} */ ([]);
      /** @param {string} key @param {string} cls its class in IFC4, which in IFC2X3 is its type's @param {string} kind @param {string} ports '<a >b' @param {{shape?: number, sets?: number[], generic?: string, inside?: boolean}} [more] */
      const part = (key, cls, kind, ports, more = {}) => {
        const board = cls === 'IFCELECTRICDISTRIBUTIONBOARD'; const shape = more.shape ? '#' + more.shape : '$'; const base = `'${G()}',${O},'${key}',$,$,#${place([0, 0, 0])},${shape},$`;
        ids[key] = add(old ? board ? `IFCELECTRICDISTRIBUTIONPOINT(${base},.DISTRIBUTIONBOARD.,$)` : `${more.generic}(${base})` : `${cls}(${base},.${kind}.)`); if (!more.inside) standing.push(ids[key]);
        if (!board) add(`IFCRELDEFINESBYTYPE('${G()}',${O},$,$,(#${ids[key]}),#${(ids['type ' + key] = add(`${cls}TYPE('${G()}',${O},'Typ ${key}',$,$,${more.sets ? list(more.sets) : '$'},$,$,$,.${kind}.)`))})`);
        const own = ports.split(' ').map((p) => (port[key + p.slice(1)] = add(`IFCDISTRIBUTIONPORT('${G()}',${O},'${p.slice(1)}',$,$,$,$,.${p[0] === '<' ? 'SINK' : 'SOURCE'}.${old ? '' : ',.CABLE.,.ELECTRICAL.'})`)));
        if (old) for (const p of own) add(`IFCRELCONNECTSPORTTOELEMENT('${G()}',${O},$,$,#${p},#${ids[key]})`); else add(`IFCRELNESTS('${G()}',${O},$,$,#${ids[key]},${list(own)})`);
      };
      const cable = (/** @type {string} */ key, /** @type {number} */ length, /** @type {number} */ mm2, /** @type {string} */ metal, /** @type {number} */ holds) => {
        const line = add(`IFCPOLYLINE(${list([point([0, 0, 0]), point([length - 2, 0, 0]), point([length - 2, 2, 0])])})`); const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','AdvancedSweptSolid',(#${add(`IFCSWEPTDISKSOLID(#${line},0.006,$,0.,2.)`)}))`)}))`);
        const area = `IFCAREAMEASURE(${mm2.toFixed(1)}E-6)`; const conductor = (/** @type {string} */ fn, /** @type {string} */ a) => setOf('Pset_CableSegmentTypeConductorSegment', old ? { CrossSectionalArea: a } : { CrossSectionalArea: a, Function: `(IFCLABEL('${fn}'))`, [schema === 'IFC4' ? 'Material' : 'ConductorMaterial']: `(IFCLABEL('${metal}'))` });
        part(key, 'IFCCABLESEGMENT', 'CABLESEGMENT', '<a >b', { shape, generic: 'IFCFLOWSEGMENT', sets: old ? [conductor('', area)] : undefined });
        if (old) add(`IFCRELASSOCIATESMATERIAL('${G()}',${O},$,$,(#${ids['type ' + key]}),#${add(`IFCMATERIAL('${metal === 'COPPER' ? 'Koppar' : 'Aluminium'}')`)})`);
        else {  // the cable's type is made of its conductors, the protective one thinner
          aggregate(ids['type ' + key], [['LINE', area], ['PROTECTIVEEARTH', 'IFCAREAMEASURE(1.0E-6)']].map(([fn, a]) => add(`IFCCABLESEGMENTTYPE('${G()}',${O},'${key} ${fn}',$,$,(#${conductor(fn, a)}),$,$,$,.CONDUCTORSEGMENT.)`)));
          says(ids[key], 'Pset_CableSegmentOccurrence', { [schema === 'IFC4' ? 'CurrentCarryingCapasity' : 'CurrentCarryingCapacity']: `IFCELECTRICCURRENTMEASURE(${holds.toFixed(1)})` });
        }
      };
      const breaker = (/** @type {string} */ key, /** @type {number} */ amps, /** @type {number} */ poles) => {
        part(key, 'IFCPROTECTIVEDEVICE', 'CIRCUITBREAKER', '<in >ut', { inside: true, generic: 'IFCFLOWCONTROLLER' }); const a = `IFCELECTRICCURRENTMEASURE(${amps.toFixed(1)})`; says(ids[key], 'Pset_ElectricalDeviceCommon', Object.assign({ NumberOfPoles: `IFCINTEGER(${poles})` }, old ? { NominalCurrent: a } : { RatedCurrent: '>' + a }));
      };
      const light = (/** @type {string} */ key, /** @type {number} */ kw) => { part(key, 'IFCLIGHTFIXTURE', 'POINTSOURCE', '<a >b', { generic: 'IFCFLOWTERMINAL', sets: [setOf('Pset_LightFixtureTypeCommon', { TotalWattage: `IFCPOWERMEASURE(${kw.toFixed(3)})` })].concat(old ? [] : [setOf('Pset_ElectricalDeviceCommon', { PowerFactor: 'IFCNORMALISEDRATIOMEASURE(1.)' })]) }); };
      part('EL1', 'IFCELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', '<in'); part('EL2', 'IFCELECTRICDISTRIBUTIONBOARD', 'DISTRIBUTIONBOARD', '<in'); breaker('F1', 10, 1); breaker('F2', 16, 1); breaker('F3', 25, 3); breaker('F4', 10, 3);
      aggregate(ids.EL1, [ids.F1, ids.F2, ids.F3]); aggregate(ids.EL2, [ids.F4]);
      cable('K1', 20, 1.5, 'COPPER', 14); cable('K2', 10, 1.5, 'COPPER', 14); cable('K3', 15, 2.5, 'COPPER', 12); cable('K4', 30, 10, 'ALUMINIUM', 40); cable('K5', 10, 2.5, 'COPPER', 20);
      light('L1', 0.23); light('L2', 0.46); part('U1', 'IFCOUTLET', 'POWEROUTLET', '<a', { generic: 'IFCFLOWTERMINAL' }); part('U2', 'IFCOUTLET', 'POWEROUTLET', '<a', { generic: 'IFCFLOWTERMINAL' });
      part('M1', 'IFCELECTRICMOTOR', 'INDUCTION', '<a', { generic: 'IFCENERGYCONVERSIONDEVICE' });
      if (old) add(`IFCRELDEFINESBYPROPERTIES('${G()}',${O},$,$,(#${ids.M1}),#${add(`IFCELECTRICALBASEPROPERTIES('${G()}',${O},$,$,.ELECTRICAL.,$,.AC.,400.,50.,$,$,$,6.9,3)`)})`);
      else says(port.M1a, 'Pset_DistributionPortTypeCable', { Power: '>IFCPOWERMEASURE(6.9)' });
      says(ids.M1, 'Pset_ElectricalDeviceCommon', Object.assign({ NumberOfPoles: 'IFCINTEGER(3)' }, old ? {} : { PowerFactor: 'IFCNORMALISEDRATIOMEASURE(0.8)' }));
      if (options.joined !== false) for (const x of 'F1ut-K1a K1b-L1a L1b-K2a K2b-L2a F2ut-K3a K3b-U1a F3ut-K4a K4b-EL2in F4ut-K5a K5b-M1a'.split(' ')) { const [a, b] = x.split('-'); add(`IFCRELCONNECTSPORTS('${G()}',${O},$,$,#${port[a]},#${port[b]},$)`); }
      const all = ['K1', 'K2', 'K3', 'K4', 'K5', 'L1', 'L2', 'U1', 'M1']; const group = (/** @type {number} */ s, /** @type {string[]} */ keys) => add(`IFCRELASSIGNSTOGROUP('${G()}',${O},$,$,${list(keys.map((k) => ids[k]))},$,#${s})`);
      const named = options.plain ? [] : ['K1', 'K2', 'L1', 'L2']; const system = (ids.system = add(old ? `IFCSYSTEM('${G()}',${O},'Elkraft',$,$)` : `IFCDISTRIBUTIONSYSTEM('${G()}',${O},'Elkraft',$,$,$,.ELECTRICAL.)`)); group(system, all.filter((k) => !named.includes(k)));
      if (named.length) {
        ids.circuit = add(old ? `IFCELECTRICALCIRCUIT('${G()}',${O},'Belysning hall',$,$)` : `IFCDISTRIBUTIONCIRCUIT('${G()}',${O},'Belysning hall',$,$,$,.LIGHTING.)`); group(ids.circuit, named);
        says(ids.circuit, old ? 'Pset_ElectricalCircuit' : 'Pset_DistributionSystemTypeElectrical', Object.assign({ MaximumAllowedVoltageDrop: 'IFCELECTRICVOLTAGEMEASURE(1.5)' }, old ? { NumberOfPhases: 'IFCINTEGER(1)' } : { NumberOfLiveConductors: schema === 'IFC4' ? 'IFCINTEGER(2)' : 'IFCCOUNTMEASURE(2)' }));
        if (!old) add(`IFCRELASSIGNSTOPRODUCT('${G()}',${O},$,$,(#${ids.circuit}),$,#${port.F1ut})`);
      }
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',${O},$,$,${list(standing)},#${storey})`);
      const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('el.ifc','2026-12-23T12:00:00',(''),(''),'Prov','Prov','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
      return { text, ids, port, file: () => new File([text], 'el.ifc', { type: 'application/octet-stream' }) };
    }
    return { make };
  });
})();
