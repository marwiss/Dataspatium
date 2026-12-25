// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Installations named in pure IFC (P-1607) in the house of tests/fixtures/drawing-house: the ventilation LB01 with its supply air LB01-T
 * as a system of its own under it, the cold water KV1, the types K1, K2 and R1, a class of the project's own list on LB01 and K1, a duct
 * in no system, a pipe without a type, two ducts with the same Tag and one with the number of a design program. With `unit` also a unit in LB01 whose fan, casing and, nested in the fan, sensor are in no system
 * themselves, and whose damper is in LB01-T.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/systems', ['tests/fixtures/drawing-house'], (house) => {
    const G = (/** @type {number} */ n) => `'0Syst${String(n).padStart(17, '0')}'`;
    /** The parts: STEP id, class, name, Tag, where they begin, radius and length along x. @type {Array<[number, string, string, string, number[], number, number]>} */
    const PARTS = [[98001, 'IFCDUCTSEGMENT', 'Kanal 1', '', [1, 1.5, 2.3], 0.16, 4], [98002, 'IFCDUCTSEGMENT', 'Kanal 2', 'LB01-T-K1-001', [5.2, 1.5, 2.3], 0.16, 3.8], [98003, 'IFCDUCTSEGMENT', 'Kanal 3', '482211', [1, 3, 2.3], 0.1, 3],
      [98004, 'IFCDUCTSEGMENT', 'Kanal 4', 'D7', [4.5, 3, 2.3], 0.1, 3], [98005, 'IFCDUCTSEGMENT', 'Kanal 5', 'D7', [1, 4.5, 2.3], 0.16, 6], [98006, 'IFCDUCTSEGMENT', 'Kanal utan system', '', [1, 6, 2.3], 0.1, 4],
      [98007, 'IFCPIPESEGMENT', 'Ledning 1', '', [1, 7, 2.3], 0.05, 5], [98008, 'IFCPIPESEGMENT', 'Ledning 2', '', [6.2, 7, 2.3], 0.05, 2.5]];
    function text(/** @type {{unit?: boolean}} */ options = {}) {
      const lines = PARTS.flatMap(([id, cls, name, tag, at, r, l], i) => { const b = 98100 + i * 12; return [
        `#${id}=${cls}(${G(id)},$,'${name}',$,$,#${b + 9},#${b + 6},${tag ? `'${tag}'` : '$'},.RIGIDSEGMENT.);`, `#${b}=IFCCIRCLEPROFILEDEF(.AREA.,$,#98091,${r.toFixed(3)});`, `#${b + 4}=IFCEXTRUDEDAREASOLID(#${b},#98095,#98096,${l.toFixed(3)});`,
        `#${b + 5}=IFCSHAPEREPRESENTATION(#18,'Body','SweptSolid',(#${b + 4}));`, `#${b + 6}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${b + 5}));`, `#${b + 7}=IFCCARTESIANPOINT((${at.map((v) => v.toFixed(3)).join(',')}));`, `#${b + 8}=IFCAXIS2PLACEMENT3D(#${b + 7},$,$);`, `#${b + 9}=IFCLOCALPLACEMENT(#31,#${b + 8});`]; })
        .concat(['#98090=IFCCARTESIANPOINT((0.,0.));', '#98091=IFCAXIS2PLACEMENT2D(#98090,$);', '#98092=IFCCARTESIANPOINT((0.,0.,0.));', '#98093=IFCDIRECTION((1.,0.,0.));', '#98094=IFCDIRECTION((0.,1.,0.));', '#98095=IFCAXIS2PLACEMENT3D(#98092,#98093,#98094);', '#98096=IFCDIRECTION((0.,0.,1.));',
          `#98300=IFCDISTRIBUTIONSYSTEM(${G(300)},$,'LB01',$,$,'Luftbehandling',.VENTILATION.);`, `#98301=IFCDISTRIBUTIONSYSTEM(${G(301)},$,'LB01-T',$,$,'Tilluft',.VENTILATION.);`, `#98302=IFCDISTRIBUTIONSYSTEM(${G(302)},$,'KV1',$,$,$,.DOMESTICCOLDWATER.);`,
          `#98303=IFCRELAGGREGATES(${G(303)},$,$,$,#98300,(#98301));`, `#98304=IFCRELASSIGNSTOGROUP(${G(304)},$,$,$,(#98001,#98002,#98003,#98004,#98005),$,#98300);`, `#98305=IFCRELASSIGNSTOGROUP(${G(305)},$,$,$,(#98001,#98002),$,#98301);`, `#98306=IFCRELASSIGNSTOGROUP(${G(306)},$,$,$,(#98007,#98008),$,#98302);`,
          `#98310=IFCDUCTSEGMENTTYPE(${G(310)},$,'K1',$,$,$,$,$,$,.RIGIDSEGMENT.);`, `#98311=IFCDUCTSEGMENTTYPE(${G(311)},$,'K2',$,$,$,$,$,$,.RIGIDSEGMENT.);`, `#98312=IFCPIPESEGMENTTYPE(${G(312)},$,'R1',$,$,$,$,$,$,.RIGIDSEGMENT.);`,
          `#98313=IFCRELDEFINESBYTYPE(${G(313)},$,$,$,(#98001,#98002,#98005,#98006),#98310);`, `#98314=IFCRELDEFINESBYTYPE(${G(314)},$,$,$,(#98003,#98004),#98311);`, `#98315=IFCRELDEFINESBYTYPE(${G(315)},$,$,$,(#98007),#98312);`,
          "#98320=IFCCLASSIFICATION('Projektet','1',$,'Projektets lista',$,$,$);", "#98321=IFCCLASSIFICATIONREFERENCE($,'L1','Luft',#98320,$,$);", "#98322=IFCCLASSIFICATIONREFERENCE($,'L1.2','Kanaler',#98321,$,$);",
          `#98323=IFCRELASSOCIATESCLASSIFICATION(${G(323)},$,$,$,(#98300),#98321);`, `#98324=IFCRELASSOCIATESCLASSIFICATION(${G(324)},$,$,$,(#98310),#98322);`]);
      if (options.unit) lines.push(...['UNITARYEQUIPMENT', 'FAN', 'BUILDINGELEMENTPROXY', 'SENSOR', 'DAMPER'].map((cls, i) => `#${98400 + i}=IFC${cls}(${G(400 + i)},$,'${['Aggregat', 'Fan', 'Casing', 'Sensor', 'Damper'][i]}',$,$,#98109,$,$,$);`),
        `#98410=IFCRELAGGREGATES(${G(410)},$,$,$,#98400,(#98401,#98402,#98404));`, `#98411=IFCRELNESTS(${G(411)},$,$,$,#98401,(#98403));`, `#98412=IFCRELASSIGNSTOGROUP(${G(412)},$,$,$,(#98400),$,#98300);`, `#98413=IFCRELASSIGNSTOGROUP(${G(413)},$,$,$,(#98404),$,#98301);`,
        `#98414=IFCRELCONTAINEDINSPATIALSTRUCTURE(${G(414)},$,$,$,(#98400),#35);`);
      const base = house.ifcText({ style: true }).replace(/(#260=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\()/, '$1' + PARTS.map((p) => `#${p[0]},`).join('')); const at = base.lastIndexOf('ENDSEC;');
      return base.slice(0, at) + lines.join('\n') + '\n' + base.slice(at);
    }
    return { text, PARTS };
  });
})();
