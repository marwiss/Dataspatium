// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A wall that two people change at the same time (P-3108): 3.25 m long, 0.15 m thick and 2.70 m high in the base; one lowers it to
 * 2.55 m, the other puts a door of 0.9 × 2.1 m in it. Both write its net area, 8.2875 and 6.885 m², and the merged wall's is
 * neither: 3.25 × 2.55 − 0.9 × 2.1 = 6.3975 m². `file(options)` gives a side with other values, another method or a shared set.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/merge-quantities', [], () => {
    const WALL = '1QtoWallAllrum00000001'; const OTHER = '1QtoWallOther000000002'; const NAME = 'Innervägg allrum';
    const LONG = 3.25; const THICK = 0.15; const HOLE = 0.9 * 2.1;
    /** The net area and the net volume of the wall. @param {number} height @param {boolean} door */
    const net = (height, door) => { const area = LONG * height - (door ? HOLE : 0); return [area, area * THICK]; };
    const num = (/** @type {number} */ v) => { const s = String(Math.round(v * 1e6) / 1e6); return s.includes('.') ? s : s + '.'; };
    /**
     * A side's file. @param {{height?: number, door?: boolean, area?: number, volume?: number, method?: string, set?: string, shared?: boolean}} [o]
     *   area, volume: what the set says instead of what the form gives; method: MethodOfMeasurement; set: the set's name; shared: a second wall has the same set
     */
    function file(o = {}) {
      const height = o.height || 2.7; const [area, volume] = net(height, !!o.door);
      const lines = [
        "#1=IFCPROJECT('1QtoProject00000000001',$,'P',$,$,$,$,(#10),#5);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#3=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);', '#4=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);', '#5=IFCUNITASSIGNMENT((#2,#3,#4));',
        '#6=IFCCARTESIANPOINT((0.,0.,0.));', '#7=IFCDIRECTION((0.,0.,1.));', '#8=IFCDIRECTION((1.,0.,0.));', '#9=IFCAXIS2PLACEMENT3D(#6,#7,#8);',
        "#10=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#9,$);", "#11=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#10,$,.MODEL_VIEW.,$);",
        "#12=IFCSITE('1QtoSite00000000000001',$,'T',$,$,#20,$,$,$,$,$,$,$,$);", "#13=IFCBUILDING('1QtoBuilding0000000001',$,'B',$,$,#21,$,$,$,$,$,$);", "#14=IFCBUILDINGSTOREY('1QtoStorey000000000001',$,'Plan 1',$,$,#22,$,$,$,0.);",
        "#15=IFCRELAGGREGATES('1QtoAggregate000000001',$,$,$,#1,(#12));", "#16=IFCRELAGGREGATES('1QtoAggregate000000002',$,$,$,#12,(#13));", "#17=IFCRELAGGREGATES('1QtoAggregate000000003',$,$,$,#13,(#14));",
        '#20=IFCLOCALPLACEMENT($,#9);', '#21=IFCLOCALPLACEMENT(#20,#9);', '#22=IFCLOCALPLACEMENT(#21,#9);', '#23=IFCLOCALPLACEMENT(#22,#9);',
        `#30=IFCWALL('${WALL}',$,'Innerv\\X2\\00E4\\X0\\gg allrum',$,$,#23,#37,$,.SOLIDWALL.);`, '#31=IFCCARTESIANPOINT((1.625,0.));', '#32=IFCAXIS2PLACEMENT2D(#31,$);', '#33=IFCRECTANGLEPROFILEDEF(.AREA.,$,#32,3.25,0.15);',
        `#35=IFCEXTRUDEDAREASOLID(#33,#9,#7,${num(height)});`, "#36=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#35));", '#37=IFCPRODUCTDEFINITIONSHAPE($,$,(#36));',
        `#40=IFCWALL('${OTHER}',$,'V2',$,$,#41,#47,$,.SOLIDWALL.);`, '#41=IFCLOCALPLACEMENT(#22,#43);', '#42=IFCCARTESIANPOINT((0.,5.,0.));', '#43=IFCAXIS2PLACEMENT3D(#42,#7,#8);', '#45=IFCEXTRUDEDAREASOLID(#33,#9,#7,2.7);', "#46=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#45));", '#47=IFCPRODUCTDEFINITIONSHAPE($,$,(#46));',
        "#50=IFCRELCONTAINEDINSPATIALSTRUCTURE('1QtoContained000000001',$,$,$,(#30,#40),#14);",
        `#60=IFCELEMENTQUANTITY('1QtoSet000000000000001',$,'${o.set || 'Qto_WallBaseQuantities'}',$,${o.method ? `'${o.method}'` : '$'},(#61,#62,#63));`, `#61=IFCQUANTITYLENGTH('Height',$,$,${num(height)},$);`, `#62=IFCQUANTITYAREA('NetSideArea',$,$,${num(o.area === undefined ? area : o.area)},$);`, `#63=IFCQUANTITYVOLUME('NetVolume',$,$,${num(o.volume === undefined ? volume : o.volume)},$);`,
        `#64=IFCRELDEFINESBYPROPERTIES('1QtoDefines00000000001',$,$,$,(${o.shared ? '#30,#40' : '#30'}),#60);`];
      if (o.door) {
        lines.push('#100=IFCCARTESIANPOINT((1.5,0.,0.));', '#101=IFCAXIS2PLACEMENT3D(#100,#7,#8);', '#102=IFCLOCALPLACEMENT(#23,#101);', '#103=IFCCARTESIANPOINT((0.,0.));', '#104=IFCAXIS2PLACEMENT2D(#103,$);', '#105=IFCRECTANGLEPROFILEDEF(.AREA.,$,#104,0.9,0.4);',
          '#106=IFCEXTRUDEDAREASOLID(#105,#9,#7,2.1);', "#107=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#106));", '#108=IFCPRODUCTDEFINITIONSHAPE($,$,(#107));', "#109=IFCOPENINGELEMENT('1QtoOpening00000000001',$,'H',$,$,#102,#108,$,.OPENING.);", "#110=IFCRELVOIDSELEMENT('1QtoVoids0000000000001',$,$,$,#30,#109);",
          '#111=IFCLOCALPLACEMENT(#102,#9);', '#112=IFCRECTANGLEPROFILEDEF(.AREA.,$,#104,0.9,0.05);', '#113=IFCEXTRUDEDAREASOLID(#112,#9,#7,2.1);', "#114=IFCSHAPEREPRESENTATION(#11,'Body','SweptSolid',(#113));", '#115=IFCPRODUCTDEFINITIONSHAPE($,$,(#114));', "#116=IFCDOOR('1QtoDoor00000000000001',$,'D1',$,$,#111,#115,$,2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.,$);",
          "#117=IFCRELFILLSELEMENT('1QtoFills0000000000001',$,$,$,#109,#116);", "#118=IFCRELCONTAINEDINSPATIALSTRUCTURE('1QtoContained000000002',$,$,$,(#116),#14);");
      }
      return "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition[DesignTransferView]'),'2;1');\nFILE_NAME('model.ifc','2026-12-26T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
    }
    /** What a file's set says of the wall. @param {string} text */
    const said = (text) => ['NetSideArea', 'NetVolume'].map((name) => { const m = new RegExp(`IFCQUANTITY(?:AREA|VOLUME)\\('${name}',[^,]*,[^,]*,([-0-9.Ee+]+)`).exec(text); return m ? Number(m[1]) : NaN; });
    return { file, said, net, WALL, NAME, ours: { height: 2.55 }, theirs: { door: true }, merged: net(2.55, true) };
  });
})();
