// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data: a large IFC4 model made up of walls in rows, 50 in each, on storeys Plan 1, Plan 2 … 3 m apart, each wall with a
 * body and a set of properties of its own. For the measurements (tests/perf-model.js) and the pictures of several files together.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/wall-grid', [], () => {
    /**
     * @param {{walls?: number, storeys?: number, dy?: number, code?: string}} [o] walls in all, shared out on the storeys; dy moves
     *   them north, in metres; code is the letter the GlobalIds begin with, one for each file of several
     */
    function ifcText(o = {}) {
      const walls_ = o.walls || 1000; const storeys_ = o.storeys || 10; const dy = o.dy || 0; const code = o.code || 'P';
      const guid = (n) => code + n.toString(36).padStart(21, '0');
      // Every so many walls has a window's opening and, as its file says, a net volume.
      const holes = o.openings || 0;
      const out = []; let n = 0;
      const add = (s) => { n++; out.push(`#${n}=${s};`); return n; };
      let g = 1;
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))'); const z = add('IFCDIRECTION((0.,0.,1.))'); const x = add('IFCDIRECTION((1.,0.,0.))');
      const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${z},#${x})`); const flat = add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},$)`);
      const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
      const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')}))`);
      const project = add(`IFCPROJECT('${guid(g++)}',$,'Prestanda',$,$,$,$,(#${ctx}),#${units})`);
      const building = add(`IFCBUILDING('${guid(g++)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$)`);
      add(`IFCRELAGGREGATES('${guid(g++)}',$,$,$,#${project},(#${building}))`);
      const each = Math.ceil(walls_ / storeys_); const storeys = [];
      for (let s = 0; s < storeys_; s++) {
        const storey = add(`IFCBUILDINGSTOREY('${guid(g++)}',$,'Plan ${s + 1}',$,$,$,$,$,.ELEMENT.,${s * 3}.)`); storeys.push('#' + storey);
        const walls = [];
        for (let i = 0; i < each; i++) {
          const at = add(`IFCLOCALPLACEMENT($,#${add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${(i % 50) * 4}.,${Math.floor(i / 50) * 3 + dy}.,${s * 3}.))`)},#${z},#${x})`)})`);
          const solid = add(`IFCEXTRUDEDAREASOLID(#${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${flat},${(3 + (i % 5) / 10).toFixed(1)},0.2)`)},#${world},#${z},2.8)`);
          const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`);
          const wall = add(`IFCWALL('${guid(g++)}',$,'Vagg ${s + 1}-${i + 1}',$,$,#${at},#${shape},$,$)`);
          const set = add(`IFCPROPERTYSET('${guid(g++)}',$,'Pset_WallCommon',$,(#${add(`IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(${i % 4 ? '.F.' : '.T.'}),$)`)},#${add(`IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI ${30 * (1 + (i % 3))}'),$)`)}))`);
          add(`IFCRELDEFINESBYPROPERTIES('${guid(g++)}',$,$,$,(#${wall}),#${set})`);
          if (holes && i % holes === 0) {
            const long = 3 + (i % 5) / 10; const hole = add(`IFCEXTRUDEDAREASOLID(#${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${flat},1.,0.4)`)},#${add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,0.,0.9))')},#${z},#${x})`)},#${z},1.2)`);
            const form = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${hole}))`)}))`);
            add(`IFCRELVOIDSELEMENT('${guid(g++)}',$,$,$,#${wall},#${add(`IFCOPENINGELEMENT('${guid(g++)}',$,'Hal',$,$,#${at},#${form},$,.OPENING.)`)})`);
            add(`IFCRELDEFINESBYPROPERTIES('${guid(g++)}',$,$,$,(#${wall}),#${add(`IFCELEMENTQUANTITY('${guid(g++)}',$,'Qto_WallBaseQuantities',$,$,(#${add(`IFCQUANTITYVOLUME('NetVolume',$,$,${(long * 0.2 * 2.8 - 0.24).toFixed(4)},$)`)}))`)})`);
          }
          walls.push('#' + wall);
        }
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(g++)}',$,$,$,(${walls.join(',')}),#${storey})`);
      }
      add(`IFCRELAGGREGATES('${guid(g++)}',$,$,$,#${building},(${storeys.join(',')}))`);
      return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('stor.ifc','2026-12-23T00:00:00',(''),(''),'Prov','Prov','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', out.join('\n'), 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    }
    return { ifcText };
  });
})();
