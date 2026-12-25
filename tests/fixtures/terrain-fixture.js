// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** A made-up terrain alone, on the map. */
(function () {
  'use strict';
  globalThis.Dataspatium.define('tests/fixtures/terrain-fixture', [], () => {
    /** An IFC4 model with nothing but a terrain, a square of 40 m at 10 m over its zero, at 674000, 6580000 in SWEREF 99 TM. */
    const text = () => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('mark.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('1xS3BCk291UvhgP2a6eflK',$,'Mark',$,$,$,$,(#20),#10);", '#10=IFCUNITASSIGNMENT((#11));', '#11=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);',
    "#20=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#21,$);", '#21=IFCAXIS2PLACEMENT3D(#22,$,$);', '#22=IFCCARTESIANPOINT((0.,0.,0.));',
    "#23=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", '#24=IFCMAPCONVERSION(#20,#23,674000.,6580000.,12.,1.,0.,1.);',
    "#30=IFCSITE('2xS3BCk291UvhgP2a6eflK',$,'Tomt',$,$,#31,$,$,.ELEMENT.,$,$,$,$,$);", '#31=IFCLOCALPLACEMENT($,#21);', "#40=IFCRELAGGREGATES('3xS3BCk291UvhgP2a6eflK',$,$,$,#1,(#30));",
    "#50=IFCGEOGRAPHICELEMENT('0xS3BCk291UvhgP2a6eflK',$,'Mark',$,$,#51,#54,$,.TERRAIN.);", '#51=IFCLOCALPLACEMENT(#31,#21);',
    '#54=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));', "#55=IFCSHAPEREPRESENTATION(#20,'Body','Tessellation',(#56));", '#56=IFCTRIANGULATEDFACESET(#57,$,.F.,((1,2,3),(1,3,4)),$);',
    '#57=IFCCARTESIANPOINTLIST3D(((0.,0.,10.),(40.,0.,10.),(40.,40.,10.),(0.,40.,10.)));',
    "#70=IFCRELCONTAINEDINSPATIALSTRUCTURE('4xS3BCk291UvhgP2a6eflK',$,$,$,(#50),#30);", 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    return { text };
  });
})();
