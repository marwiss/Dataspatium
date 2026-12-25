// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Small IFC4 files in metres written line by line, for the checks that read a model's tables: a project, a site, a building and the
 * storeys asked for, and then what the test adds. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/small-ifc', [], () => {
    const guid = (n) => ('0Litet' + String(n).padStart(16, '0')).slice(0, 22);
    /** @param {{storeys?: string[], name?: string, units?: (add: (s: string) => number) => number[]}} [options] units: more units for the project */
    function start(options = {}) {
      const lines = []; let next = 1; let g = 1;
      const add = (s) => { const id = next++; lines.push(`#${id}=${s};`); return id; };
      const G = () => guid(g++);
      const list = (ids) => '(' + ids.map((i) => '#' + i).join(',') + ')';
      const world = add(`IFCAXIS2PLACEMENT3D(#${add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`);
      const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
      const units = add(`IFCUNITASSIGNMENT(${list([add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), ...(options.units ? options.units(add) : [])])})`);
      const place = (x = 0, y = 0, z = 0, on = null) => add(`IFCLOCALPLACEMENT(${on ? '#' + on : '$'},#${add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}))`)},$,$)`)})`);
      /** A box of the sizes, as the form of an element; with `axis` also a wall's straight Axis along its x; `mid` where its middle lies. */
      const box = (dx = 1, dy = 1, dz = 1, axis = false, mid = [0, 0]) => {
        const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${add(mid[0] || mid[1] ? `IFCCARTESIANPOINT((${mid[0].toFixed(3)},${mid[1].toFixed(3)}))` : 'IFCCARTESIANPOINT((0.,0.))')},$)`)},${dx.toFixed(3)},${dy.toFixed(3)})`);
        const line = axis ? [add(`IFCSHAPEREPRESENTATION(#${ctx},'Axis','Curve2D',(#${add(`IFCPOLYLINE(${list([-dx / 2, dx / 2].map((x) => add(`IFCCARTESIANPOINT((${x.toFixed(3)},0.))`)))})`)}))`)] : [];
        return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${line.map((i) => `#${i},`).join('')}#${add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${add(`IFCEXTRUDEDAREASOLID(#${prof},#${world},#${add('IFCDIRECTION((0.,0.,1.))')},${dz.toFixed(3)})`)}))`)}))`);
      };
      const project = add(`IFCPROJECT('${G()}',$,'Litet',$,$,$,$,(#${ctx}),#${units})`);
      const site = add(`IFCSITE('${G()}',$,'Tomt',$,$,#${place()},$,$,.ELEMENT.,$,$,$,$,$)`);
      const building = add(`IFCBUILDING('${G()}',$,'Hus',$,$,#${place()},$,$,.ELEMENT.,$,$,$)`);
      const aggregate = (whole, parts) => add(`IFCRELAGGREGATES('${G()}',$,$,$,#${whole},${list(parts)})`);
      aggregate(project, [site]); aggregate(site, [building]);
      const storeys = (options.storeys || ['Plan 1']).map((n, i) => add(`IFCBUILDINGSTOREY('${G()}',$,'${n}',$,$,#${place(0, 0, i * 3)},$,$,.ELEMENT.,${(i * 3).toFixed(1)})`));
      if (storeys.length) aggregate(building, storeys);
      const contain = (where, items) => add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',$,$,$,${list(items)},#${where})`);
      /** Quantities ({name: ['AREA'|'VOLUME'|'LENGTH', value]}) on elements. */
      const quantities = (ids, set, values) => add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,${list(ids)},#${add(`IFCELEMENTQUANTITY('${G()}',$,'${set}',$,$,${list(Object.entries(values).map(([n, [kind, v]]) => add(`IFCQUANTITY${kind}('${n}',$,$,${v.toFixed(3)},$)`)))})`)})`);
      /** Properties ({name: STEP value or null}) on elements. */
      const properties = (ids, set, values) => add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,${list(ids)},#${add(`IFCPROPERTYSET('${G()}',$,'${set}',$,${list(Object.entries(values).map(([n, v]) => add(`IFCPROPERTYSINGLEVALUE('${n}',$,${v === null ? '$' : v},$)`)))})`)})`);
      const text = () => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", `FILE_NAME('${options.name || 'litet.ifc'}','2026-12-23T12:00:00',(''),(''),'Prov','Prov','');`, "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;']
        .concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
      return { add, G, list, place, box, project, site, building, storeys, aggregate, contain, quantities, properties, text,
        file: (name = options.name || 'litet.ifc') => new File([text()], name, { type: 'application/octet-stream' }) };
    }
    return { start };
  });
})();
