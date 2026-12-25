// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Walls with holes in every way a file holds them, for the tests of volumes (P-1516): each wall is 5 m long, 0.2 m thick and 3 m high,
 * 3 m³ without its holes, and stands 4 m from the next. NET and GROSS are the volumes reckoned by hand. The holes: `through` 1 × 2.1 m
 * (0.42 m³), `outside` only 0.5 × 0.5 m of it in the wall (0.05), `overlap` two of 1 × 1 m that share half (0.3), `recess` 1 × 1 m and
 * 0.1 m deep (0.1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/void-walls', [], () => {
    /** Per wall: its volume with the holes taken out, by hand. */
    const NET = { plain: 3, open: 2.58, cut: 2.58, faceted: 2.58, outside: 2.95, overlap: 2.7, door: 2.58, recess: 2.9, layers: 2.58, onlygross: 2.58, wrongnet: 2.58, rightnet: 2.58 };
    const GROSS = 3;
    /** What the walls' own quantity sets say: [net, gross]. */
    const SAID = { onlygross: [null, 3], wrongnet: [3, 3], rightnet: [2.58, 3] };
    /** [x, z, width, height, depth] of each wall's openings, x along the wall from its start. */
    const HOLES = { plain: [], outside: [[-0.5, 2.5, 1, 1, 0.2]], overlap: [[1, 1, 1, 1, 0.2], [1.5, 1, 1, 1, 0.2]], recess: [[1, 1, 1, 1, 0.1]] };
    const THROUGH = [[1, 0, 1, 2.1, 0.2]];
    /** The wall's front with the hole of `through` in it, going round from the lower left corner. */
    const FRONT = [[0, 0], [1, 0], [1, 2.1], [2, 2.1], [2, 0], [5, 0], [5, 3], [0, 3]];
    const DATA = 'DATA;';

    /**
     * @param {{names?: string[], view?: string, unit?: 'm'|'mm'}} [o] names: the walls to write; view: the header's model view
     * @returns {string} an IFC4 file
     */
    function ifcText(o = {}) {
      const names = o.names || Object.keys(NET); const k = o.unit === 'mm' ? 1000 : 1; const lines = []; let id = 0; let made = 0;
      const add = (text) => { lines.push(`#${++id}=${text};`); return '#' + id; };
      const num = (v) => { const s = String(Math.round(v * k * 1e6) / 1e6); return s.includes('.') ? s : s + '.'; };
      const plain = (v) => (String(v).includes('.') ? String(v) : v + '.');
      const guid = () => `'0VoidWalls${String(++made).padStart(12, '0')}'`;
      const pt = (...c) => add(`IFCCARTESIANPOINT((${c.map(num).join(',')}))`);
      const dir = (...c) => add(`IFCDIRECTION((${c.map(plain).join(',')}))`);
      const place = (at, z, x) => add(`IFCAXIS2PLACEMENT3D(${at},${z || '$'},${x || '$'})`);
      const zero = pt(0, 0, 0); const base = place(zero);
      const units = [add(k === 1 ? 'IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)' : 'IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')];
      const model = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,${base},$)`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${model},$,.MODEL_VIEW.,$)`);
      const project = add(`IFCPROJECT(${guid()},$,'Prov',$,$,$,$,(${model}),${add(`IFCUNITASSIGNMENT((${units.join(',')}))`)})`);
      const at0 = add(`IFCLOCALPLACEMENT($,${base})`);
      const site = add(`IFCSITE(${guid()},$,'Tomt',$,$,${at0},$,$,.ELEMENT.,$,$,$,$,$)`); const building = add(`IFCBUILDING(${guid()},$,'Hus',$,$,${at0},$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY(${guid()},$,'Plan 1',$,$,${at0},$,$,.ELEMENT.,0.)`);
      for (const [a, b] of [[project, site], [site, building], [building, storey]]) add(`IFCRELAGGREGATES(${guid()},$,$,$,${a},(${b}))`);
      const up = dir(0, 0, 1); const east = dir(1, 0, 0); const back = dir(0, 1, 0);
      /** A shape of an outline in plan [[x, y]] raised, or (standing) of an outline [[x, z]] drawn through the thickness from y = 0. */
      const raised = (points, height) => add(`IFCEXTRUDEDAREASOLID(${add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${points.concat([points[0]]).map((q) => pt(...q)).join(',')}))`)})`)},${base},${up},${num(height)})`);
      // In the plane x–z seen from the back, whose axis is +y when the outline's second axis is z: x × z = −y, so the outline is mirrored.
      const standing = (points, depth) => add(`IFCEXTRUDEDAREASOLID(${add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${points.concat([points[0]]).map(([x, z]) => pt(-x, z)).join(',')}))`)})`)},${place(zero, back, dir(-1, 0, 0))},${up},${num(depth)})`);
      const box = (x, y, w, d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
      function faceted(points, depth) {
        const face = (list) => add(`IFCFACE((${add(`IFCFACEOUTERBOUND(${add(`IFCPOLYLOOP((${list.join(',')}))`)},.T.)`)}))`);
        const front = points.map(([x, z]) => pt(x, 0, z)); const rear = points.map(([x, z]) => pt(x, depth, z)); const n = points.length;
        const faces = [face(front), face(rear.slice().reverse())].concat(points.map((_p, i) => face([front[(i + 1) % n], front[i], rear[i], rear[(i + 1) % n]])));
        return add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL((${faces.join(',')}))`)})`);
      }
      const shape = (item, kind) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','${kind}',(${item}))`)}))`);
      const walls = []; let row = 0;
      for (const name of names) {
        const spot = add(`IFCLOCALPLACEMENT(${at0},${place(pt(0, 4 * row++, 0))})`);
        const what = name === 'faceted' ? shape(faceted(FRONT, 0.2), 'Brep') : shape(name === 'cut' ? standing(FRONT, 0.2) : raised(box(0, 0, 5, 0.2), 3), 'SweptSolid');
        const wall = add(`IFCWALL(${guid()},$,'${name}',$,$,${spot},${what},$,$)`); walls.push(wall);
        for (const [x, z, w, h, d] of HOLES[name] || THROUGH) {
          const hole = add(`IFCOPENINGELEMENT(${guid()},$,'hål',$,$,${add(`IFCLOCALPLACEMENT(${spot},${place(pt(0, 0, z))})`)},${shape(raised(box(x, 0, w, d), h), 'SweptSolid')},$,.${name === 'recess' ? 'RECESS' : 'OPENING'}.)`);
          add(`IFCRELVOIDSELEMENT(${guid()},$,$,$,${wall},${hole})`);
          if (name !== 'door') continue;
          const door = add(`IFCDOOR(${guid()},$,'dörr',$,$,${add(`IFCLOCALPLACEMENT(${spot},${place(pt(0, 0, z))})`)},${shape(raised(box(x, 0.05, w, 0.05), h), 'SweptSolid')},$,${num(h)},${num(w)},.DOOR.,.SINGLE_SWING_LEFT.,$)`);
          add(`IFCRELFILLSELEMENT(${guid()},$,$,$,${hole},${door})`); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},$,$,$,(${door}),${storey})`);
        }
        if (name === 'layers') {
          const set = add(`IFCMATERIALLAYERSET((${[['Gips', 0.02], ['Regel', 0.15], ['Puts', 0.03]].map(([m, t]) => add(`IFCMATERIALLAYER(${add(`IFCMATERIAL('${m}',$,$)`)},${num(Number(t))},$,'${m}',$,$,$)`)).join(',')}),'Vägg',$)`);
          add(`IFCRELASSOCIATESMATERIAL(${guid()},$,$,$,(${wall}),${add(`IFCMATERIALLAYERSETUSAGE(${set},.AXIS2.,.POSITIVE.,0.,$)`)})`);
        }
        const said = SAID[name];
        if (said) add(`IFCRELDEFINESBYPROPERTIES(${guid()},$,$,$,(${wall}),${add(`IFCELEMENTQUANTITY(${guid()},$,'Qto_WallBaseQuantities',$,$,(${[['NetVolume', said[0]], ['GrossVolume', said[1]]].filter((q) => q[1] !== null).map(([n, v]) => add(`IFCQUANTITYVOLUME('${n}',$,$,${plain(v)},$)`)).join(',')}))`)})`);
      }
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},$,$,$,(${walls.join(',')}),${storey})`);
      const text = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [${o.view || 'DesignTransferView_V1.0'}]'),'2;1');\nFILE_NAME('halvaggar.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\n${DATA}\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
      return text.replace(/[åäöÅÄÖ]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`);
    }
    return { NET, GROSS, SAID, ifcText };
  });
})();
