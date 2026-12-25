// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data for the model's drawings (viz/model-sheets): a small IFC4 house in metres written by hand, 10 × 8 m outside, with
 * outer walls in three layers (Tegel 120, Mineralull 150, Betong 80 mm from the outside in: 350 mm), an inner wall of Gips, Träreglar
 * and Gips (13 + 70 + 13 = 96 mm) from x = 6.0 to 6.096, a floor of Betong 100 on Cellplast 200, a door and a window in the south
 * wall, two rooms, a beam at 2.3–2.6 m and two lamps under the ceiling at 2.6 m, and a roof slab of Betong 200 on the storey above
 * that reaches 0.6 m out. Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/drawing-house', [], () => {
    /**
     * @param {{gable?: boolean, style?: boolean, arc?: boolean, drawing?: boolean, dimension?: boolean, gridAt?: number, map?: number[], turn?: number}} [options] turn lets the house stand askew by so many degrees about its corner; style gives the material Betong its own style where a drawing
     *   cuts it (gable: a saddle roof of 27° over the flat one with its ridge along X, a new ground that falls from the west and an existing one): in every view red lines at 0° 2 mm apart, and in sections at 1:50 a blue fill; arc adds a bent wall of 100 mm along a
     *   quarter circle of radius 3 m about (13, 0), its Axis an IfcTrimmedCurve; drawing gives the model a drawing (IfcAnnotation DRAWING) of
     *   its own; dimension a dimension (IfcAnnotation DIMENSION) named Bredd from (0, -1) to (10, -1);
     *   gridAt a storey Havsnivå at that height with nothing but a cube and an IfcGrid Stomnät: axes A, B, Bdu, BEu, Bprsh1 and C across, three of them
     *   20 cm apart, and 1 and 2 along; map its origin's east
     *   and north in SWEREF 99 TM
     */
    function ifcText(options = {}) {
      const out = []; let next = 10; let g = 1;
      const add = (text) => { const id = next++; out.push(`#${id}=${text};`); return '#' + id; };
      const G = () => `'${('0Ritningar' + String(g++).padStart(12, '0')).slice(0, 22)}'`;
      const n = (v) => { const s = String(Math.round(v * 1e6) / 1e6); return /[.e]/.test(s) ? s : s + '.'; };
      const pt = (...v) => add(`IFCCARTESIANPOINT((${v.map(n).join(',')}))`);
      const dir = (...v) => add(`IFCDIRECTION((${v.map(n).join(',')}))`);
      const up = dir(0, 0, 1); const east = dir(1, 0, 0);
      const axes = (x, y, z, ref = east) => add(`IFCAXIS2PLACEMENT3D(${pt(x, y, z)},${up},${ref})`);
      const place = (parent, x, y, z, ref = east) => add(`IFCLOCALPLACEMENT(${parent || '$'},${axes(x, y, z, ref)})`);
      const units = add(`IFCUNITASSIGNMENT((${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},${add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
      const world = axes(0, 0, 0);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`);
      if (options.map) add(`IFCMAPCONVERSION(${context},${add("IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$)")},${n(options.map[0])},${n(options.map[1])},0.,$,$,$)`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);
      const axis = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,${context},$,.GRAPH_VIEW.,$)`);
      const project = add(`IFCPROJECT(${G()},$,'Ritningsprovet',$,$,$,$,(${context}),${units})`);
      const site = add(`IFCSITE(${G()},$,'Tomten',$,$,${place(null, 0, 0, 0)},$,$,.ELEMENT.,$,$,$,$,$)`);
      const building = add(`IFCBUILDING(${G()},$,'Huset',$,$,${place(null, 0, 0, 0)},$,$,.ELEMENT.,$,$,$)`);
      const along = options.turn ? dir(Math.cos((options.turn * Math.PI) / 180), Math.sin((options.turn * Math.PI) / 180), 0) : east; const pl1 = place(null, 0, 0, 0, along); const pl2 = place(null, 0, 0, 2.8, along);
      const one = add(`IFCBUILDINGSTOREY(${G()},$,'Plan 1',$,$,${pl1},$,$,.ELEMENT.,0.)`);
      const two = add(`IFCBUILDINGSTOREY(${G()},$,'Tak',$,$,${pl2},$,$,.ELEMENT.,2.8)`);
      for (const [a, b] of [[project, site], [site, building], [building, `${one},${two}`]]) add(`IFCRELAGGREGATES(${G()},$,$,$,${a},(${b}))`);
      const flat = (x, y) => add(`IFCAXIS2PLACEMENT2D(${pt(x, y)},$)`);
      const boxOf = (x0, y0, w, d, z, h) => add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${flat(x0 + w / 2, y0 + d / 2)},${n(w)},${n(d)})`)},${axes(0, 0, z)},${up},${n(h)})`);
      const shape = (solid, line) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${line ? add(`IFCSHAPEREPRESENTATION(${axis},'Axis','Curve2D',(${line}))`) + ',' : ''}${add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solid}))`)}))`);
      const line = (len) => add(`IFCPOLYLINE((${pt(0, 0)},${pt(len, 0)}))`);
      const material = (name) => add(`IFCMATERIAL('${name}',$,$)`);
      const concrete = material('Betong'); const wool = material('Mineralull'); const brick = material('Tegel');
      const board = material('Gips'); const stud = material('Tr\\X2\\00E4\\X0\\reglar'); const plast = material('Cellplast');
      const setOf = (name, layers) => add(`IFCMATERIALLAYERSET((${layers.map(([m, t]) => add(`IFCMATERIALLAYER(${m},${n(t)},$,$,$,$,$)`)).join(',')}),'${name}',$)`);
      const outer = setOf('YV', [[brick, 0.12], [wool, 0.15], [concrete, 0.08]]);
      const inner = setOf('IV', [[board, 0.013], [stud, 0.07], [board, 0.013]]);
      const floor = setOf('Golv', [[plast, 0.2], [concrete, 0.1]]);
      const use = (set, along, elements, offset = 0) => add(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${elements.join(',')}),${add(`IFCMATERIALLAYERSETUSAGE(${set},.${along}.,.POSITIVE.,${n(offset)},$)`)})`);
      const wall = (name, x, y, ref, len, thick, mid = 0) => add(`IFCWALL(${G()},$,'${name}',$,$,${place(pl1, x, y, 0, ref)},${shape(boxOf(0, 0 - mid, len, thick, 0, 2.6), line(len))},'${name}',.SOLIDWALL.)`);
      // The outer walls with their outside along y = 0 of their own, so that the layers run inward: south, east, north and west.
      // With `meet` their axes run in the middle and end to end at the corners, as a modeller draws them before they are joined.
      const c = options.meet ? 0.175 : 0; const len = options.meet ? 7.65 : 7.3; const from = options.meet ? 0.175 : 0.35;
      const south = wall('V1', 0, c, east, 10, 0.35, c); const eastWall = wall('V2', 10 - c, from, dir(0, 1, 0), len, 0.35, c);
      const north = wall('V3', 10, 8 - c, dir(-1, 0, 0), 10, 0.35, c); const west = wall('V4', c, 8 - from, dir(0, -1, 0), len, 0.35, c);
      const parting = wall('V5', 6.096, 0.35, dir(0, 1, 0), 7.3, 0.096);
      use(outer, 'AXIS2', [south, eastWall, north, west], 0 - c); use(inner, 'AXIS2', [parting]);
      const slab = add(`IFCSLAB(${G()},$,'Golv',$,$,${place(pl1, 0, 0, 0)},${shape(boxOf(0, 0, 10, 8, -0.3, 0.3))},'G1',.BASESLAB.)`);
      use(floor, 'AXIS3', [slab]);
      const beam = add(`IFCBEAM(${G()},$,'Balk',$,$,${place(pl1, 0.35, 5, 2.3)},${shape(boxOf(0, 0, 5.65, 0.2, 0, 0.3))},'B1',.BEAM.)`);
      const lamps = [[3, 2], [8, 4]].map(([x, y], i) => add(`IFCLIGHTFIXTURE(${G()},$,'Lampa ${i + 1}',$,$,${place(pl1, x, y, 2.5)},${shape(boxOf(0, 0, 0.6, 0.6, 0, 0.1))},'L${i + 1}',.NOTDEFINED.)`));
      const cut = (name, x, z, w, h) => {
        const hole = add(`IFCOPENINGELEMENT(${G()},$,'${name}',$,$,${place(pl1, x, 0, z)},${shape(boxOf(0, 0, w, 0.35, 0, h))},$,.OPENING.)`);
        add(`IFCRELVOIDSELEMENT(${G()},$,$,$,${south},${hole})`);
        return hole;
      };
      const door = add(`IFCDOOR(${G()},$,'D\\X2\\00F6\\X0\\rr',$,$,${place(pl1, 1, 0.1, 0)},${shape(boxOf(0, 0, 0.9, 0.05, 0, 2.1))},'D1',2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.,$)`);
      add(`IFCRELFILLSELEMENT(${G()},$,$,$,${cut('Dorrhal', 1, 0, 0.9, 2.1)},${door})`);
      const pane = add(`IFCWINDOW(${G()},$,'F\\X2\\00F6\\X0\\nster',$,$,${place(pl1, 7, 0.1, 0.9)},${shape(boxOf(0, 0, 1.2, 0.05, 0, 1.2))},'F1',1.2,1.2,.WINDOW.,.SINGLE_PANEL.,$)`);
      add(`IFCRELFILLSELEMENT(${G()},$,$,$,${cut('Fonsterhal', 7, 0.9, 1.2, 1.2)},${pane})`);
      const inPlan = [south, eastWall, north, west, parting, slab, beam, ...lamps, door, pane];
      if (options.arc) {
        const circle = add(`IFCCIRCLE(${flat(0, 0)},3.)`);
        const arcLine = add(`IFCTRIMMEDCURVE(${circle},(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(1.5707963267949)),.T.,.PARAMETER.)`);
        const ring = (r, from, to) => { const p = []; for (let i = 0; i <= 18; i++) { const a = from + ((to - from) * i) / 18; p.push(pt(r * Math.cos(a), r * Math.sin(a))); } return p; };
        const corners = ring(3.05, 0, Math.PI / 2).concat(ring(2.95, Math.PI / 2, 0));
        const profile = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${corners.concat([corners[0]]).join(',')}))`)})`);
        const bent = add(`IFCWALL(${G()},$,'V6',$,$,${place(pl1, 13, 0, 0)},${shape(add(`IFCEXTRUDEDAREASOLID(${profile},${axes(0, 0, 0)},${up},2.6)`), arcLine)},'V6',.SOLIDWALL.)`);
        add(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${bent}),${concrete})`);
        inPlan.push(bent);
      }
      const roof = add(`IFCSLAB(${G()},$,'Tak',$,$,${place(pl2, 0, 0, 0)},${shape(boxOf(-0.6, -0.6, 11.2, 9.2, -0.2, 0.2))},'T1',.ROOF.)`);
      add(`IFCRELASSOCIATESMATERIAL(${G()},$,$,$,(${roof},${beam}),${concrete})`);
      const annotations = [];
      if (options.gable) {
        const faces = (points, tris) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${add(`IFCTRIANGULATEDFACESET(${add(`IFCCARTESIANPOINTLIST3D((${points.map((p) => `(${p.map(n).join(',')})`).join(',')}))`)},$,.F.,(${tris.map((f) => `(${f.join(',')})`).join(',')}),$)`)}))`)}))`);
        // The gable's outline (y, z) from eaves to ridge to eaves, its upper side and then its underside, at both ends.
        const side = [[-0.6, 0], [4, 2.35], [8.6, 0], [8.6, -0.2], [4, 2.15], [-0.6, -0.2]]; const tris = [];
        for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tris.push([i + 1, j + 1, j + 7], [i + 1, j + 7, i + 7]); }
        for (const [a, b, c, d] of [[1, 2, 5, 6], [2, 3, 4, 5]]) tris.push([a, c, b], [a, d, c], [a + 6, b + 6, c + 6], [a + 6, c + 6, d + 6]);
        annotations.push(add(`IFCROOF(${G()},$,'Sadeltak',$,$,${place(pl2, 0, 0, 0.2)},${faces([-0.6, 10.6].flatMap((x) => side.map(([y, z]) => [x, y, z])), tris)},'T2',.GABLE_ROOF.)`));
        for (const [name, status, west, east2] of [['Ny mark', 'NEW', 0, -0.6], ['Befintlig mark', 'EXISTING', -0.5, -1.1]]) {
          const ground = add(`IFCGEOGRAPHICELEMENT(${G()},$,'${name}',$,$,${place(pl1, 0, 0, 0)},${faces([[-15, -15, west], [25, -15, east2], [25, 23, east2], [-15, 23, west]], [[1, 2, 3], [1, 3, 4]])},$,.TERRAIN.)`);
          add(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${ground}),${add(`IFCPROPERTYSET(${G()},$,'Pset_GeographicElementCommon',$,(${add(`IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${status}')),$)`)}))`)})`);
          annotations.push(ground);
        }
      }
      if (options.dimension || options.drawing) {
        const planContext = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-05,${world},$)`);
        const note = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Plan',*,*,*,*,${planContext},$,.PLAN_VIEW.,$)`);
        const drawn = (item, kind) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${note},'Annotation','${kind}',(${item}))`)}))`);
        if (options.dimension) annotations.push(add(`IFCANNOTATION(${G()},$,'Bredd',$,'DIMENSION',${place(pl1, 0, -1, 0)},${drawn(add(`IFCGEOMETRICCURVESET((${add(`IFCPOLYLINE((${pt(0, 0)},${pt(10, 0)}))`)}))`), 'Annotation2D')})`));
        if (options.drawing) annotations.push(add(`IFCANNOTATION(${G()},$,'Gammal plan',$,'DRAWING',${place(pl1, 5, 4, 1.2)},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Box','BoundingBox',(${add(`IFCBOUNDINGBOX(${pt(-7, -6, -1.2)},14.,12.,1.2)`)}))`)}))`)})`));
      }
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${inPlan.concat(annotations).join(',')}),${one})`);
      add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${roof}),${two})`);
      const room = (name, long, x, w) => add(`IFCSPACE(${G()},$,'${name}',$,$,${place(pl1, x, 0.35, 0)},${shape(boxOf(0, 0, w, 7.3, 0, 2.6))},'${long}',.ELEMENT.,.SPACE.,$)`);
      add(`IFCRELAGGREGATES(${G()},$,$,$,${one},(${room('1', 'K\\X2\\00F6\\X0\\k', 0.35, 5.65)},${room('2', 'Sovrum', 6.096, 3.554)}))`);
      if (options.style) {
        const colour = (r, gr, b) => add(`IFCCOLOURRGB($,${n(r)},${n(gr)},${n(b)})`);
        const red = colour(1, 0, 0); const curve = (w) => add(`IFCCURVESTYLE($,$,IFCPOSITIVELENGTHMEASURE(${n(w)}),${red},.F.)`);
        const sections = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,${context},${n(1 / 50)},.SECTION_VIEW.,$)`);
        const item = (ctx, styles) => add(`IFCSTYLEDREPRESENTATION(${ctx},'Style','Material',(${add(`IFCSTYLEDITEM($,(${styles.join(',')}),$)`)}))`);
        const lines = add(`IFCFILLAREASTYLE($,(${add(`IFCFILLAREASTYLEHATCHING(${curve(0.0002)},IFCPOSITIVELENGTHMEASURE(0.002),$,$,0.)`)}),.F.)`);
        const blue = add(`IFCFILLAREASTYLE($,(${colour(0, 0, 1)}),.F.)`);
        add(`IFCMATERIALDEFINITIONREPRESENTATION($,$,(${item(context, [curve(0.0007), lines])},${item(sections, [blue])}),${concrete})`);
      }
      if (typeof options.gridAt === 'number') {
        const plSea = place(null, 0, 0, options.gridAt);
        const sea = add(`IFCBUILDINGSTOREY(${G()},$,'Havsniv\\X2\\00E5\\X0\\',$,$,${plSea},$,$,.ELEMENT.,${n(options.gridAt)})`);
        add(`IFCRELAGGREGATES(${G()},$,$,$,${building},(${sea}))`);
        // A cube to place the file by, all that stands there, as Archicad's models have it.
        const cube = add(`IFCBUILDINGELEMENTPROXY(${G()},$,'Riktkub',$,$,${place(plSea, -3, -3, 0)},${shape(boxOf(0, 0, 1, 1, 0, 1))},$,.NOTDEFINED.)`);
        const axisOf = (tag, ...pts) => add(`IFCGRIDAXIS('${tag}',${add(`IFCPOLYLINE((${pts.map((p) => pt(...p)).join(',')}))`)},.T.)`);
        const across = [['A', 0], ['B', 5], ['Bdu', 5.2], ['BEu', 5.4], ['Bprsh1', 5.6], ['C', 10]].map(([tag, x]) => axisOf(tag, [x, -2], [x, 10]));
        const along = [['1', 0], ['2', 8]].map(([tag, y]) => axisOf(tag, [-2, y], [12, y]));
        const grid = add(`IFCGRID(${G()},$,'Stomn\\X2\\00E4\\X0\\t',$,$,${place(plSea, 0, 0, 0)},$,(${across.join(',')}),(${along.join(',')}),$,$)`);
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${grid},${cube}),${sea})`);
      }
      return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');", "FILE_NAME('ritningshus.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;']
        .concat(out, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
    }
    const ifcFile = (options = {}) => new File([ifcText(options)], 'ritningshus.ifc', { type: 'application/octet-stream' });
    return { ifcText, ifcFile };
  });
})();
