// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Own test data for the CAD and BIM tests: a small IFC4 building written by hand (millimetres; two storeys, walls of
 * 4000 × 200 × 2500 mm, a slab, a door without geometry, a type, property sets, quantities, materials and a
 * classification) and a small DXF drawing (R12-style sections with lines, a polyline, a circle, an arc, a text and a
 * block). Nothing here comes from a real project.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/ifc', [], () => {
    const guid = (n) => ('0Dataspatium' + String(n).padStart(10, '0')).slice(0, 22);

    /**
     * The IFC text. @param {{walls?: number, name?: string, classes?: boolean, far?: boolean, persons?: boolean, party?: boolean|'contact', spaces?: boolean, groups?: boolean, doors?: number}} [options] walls per storey (at least 2);
     * classes adds a proxy, a USERDEFINED covering without ObjectType and furniture outside the spatial structure on the first storey;
     * persons gives made-up people for the review before sharing: the header's author, organisation and authorisation, a person with
     * a home address, e-mail and phone as the owner, an organisation with its own address, an actor and an occupant (other people),
     * an e-mail address in a wall's description and an identity number in a property of the type; party gives the model a responsible
     * party (an organisation with its role assigned to the project; 'contact' with a contact at it); far gives a small proxy 80 m from the building; spaces gives each storey a room
     * of 4 × 3 m north of the first wall (101 Kök and 201 Sovrum, 2.5 m high) and the site a place on earth (63°49'30" N, 20°15'46" E,
     * 12 m above sea level), for the placement of a photo; doors (a number) gives the door on the first storey a Pset_DoorCommon with
     * FireRating EI60 and that many doors on the second (D21 …, 1000 × 2100 mm) of a door type whose Pset_DoorCommon says EI30, and with
     * spaces each storey's doors bound its room (IfcRelSpaceBoundary), for the schedules (K6)
     */
    function ifcText(options = {}) {
      const walls = Math.max(2, options.walls || 2);
      const lines = [];
      let next = 1000;
      const add = (text) => { const id = next++; lines.push(`#${id}=${text};`); return id; };
      const people = !!options.persons;
      const head = ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
        people ? `FILE_NAME('${options.name || 'testhus.ifc'}','2026-11-04T12:00:00',('Anna Andersson'),('Arkitektkontoret Test AB'),'Testverktyg','Testprogram 1.0','Bo Berg');`
          : `FILE_NAME('${options.name || 'testhus.ifc'}','2026-11-04T12:00:00',('Testare'),('Testbolaget'),'Testverktyg','Testprogram 1.0','');`,
        "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'];
      // Made-up people for the review before sharing: a person with a home address, e-mail and phone, an organisation with its own.
      const person = people
        ? add(`IFCPERSON('AA1','Andersson','Anna',$,$,$,$,(#${add("IFCPOSTALADDRESS(.HOME.,$,$,$,('Testgatan 1'),$,'Ume\\X2\\00E5\\X0\\',$,'90000','Sverige')")},#${add("IFCTELECOMADDRESS(.OFFICE.,$,$,('+46 70 000 00 01'),$,$,('anna.andersson@example.se'),$,$)")}))`)
        : add("IFCPERSON($,'Testare',$,$,$,$,$,$)");
      const org = people
        ? add(`IFCORGANIZATION($,'Arkitektkontoret Test AB',$,$,(#${add("IFCTELECOMADDRESS(.OFFICE.,$,$,('+46 90 000 00 02'),$,$,('info@arkitekt.example.se'),$,$)")}))`)
        : add("IFCORGANIZATION($,'Testbolaget',$,$,$)");
      const po = add(`IFCPERSONANDORGANIZATION(#${person},#${org},$)`);
      const app = add(`IFCAPPLICATION(#${org},'1.0','Testprogram','TP')`);
      const owner = add(`IFCOWNERHISTORY(#${po},#${app},$,.ADDED.,1320688800,$,$,1320688800)`);
      const units = add(`IFCUNITASSIGNMENT((#${add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)')},#${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},#${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},#${add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
      const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
      const zDir = add('IFCDIRECTION((0.,0.,1.))');
      const xDir = add('IFCDIRECTION((1.,0.,0.))');
      const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${zDir},#${xDir})`);
      const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
      const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${context},$,.MODEL_VIEW.,$)`);
      let g = 1;
      const G = () => guid(g++);
      const project = add(`IFCPROJECT('${G()}',#${owner},'Testprojekt',$,$,$,$,(#${context}),#${units})`);
      const placeAt = (x, y, z, parent) => {
        const p = add(`IFCAXIS2PLACEMENT3D(#${add(`IFCCARTESIANPOINT((${x}.,${y}.,${z}.))`)},#${zDir},#${xDir})`);
        return add(`IFCLOCALPLACEMENT(${parent ? '#' + parent : '$'},#${p})`);
      };
      const sitePl = placeAt(0, 0, 0, null);
      const site = add(options.spaces ? `IFCSITE('${G()}',#${owner},'Tomten',$,$,#${sitePl},$,$,.ELEMENT.,(63,49,30,0),(20,15,46,0),12.,$,$)` : `IFCSITE('${G()}',#${owner},'Tomten',$,$,#${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`);
      const buildingPl = placeAt(0, 0, 0, sitePl);
      const building = add(`IFCBUILDING('${G()}',#${owner},'Testhuset',$,$,#${buildingPl},$,$,.ELEMENT.,$,$,$)`);
      add(`IFCRELAGGREGATES('${G()}',#${owner},$,$,#${project},(#${site}))`);
      add(`IFCRELAGGREGATES('${G()}',#${owner},$,$,#${site},(#${building}))`);
      const storeyPl = [placeAt(0, 0, 0, buildingPl), placeAt(0, 0, 3000, buildingPl)];
      const storeys = [add(`IFCBUILDINGSTOREY('${G()}',#${owner},'Plan 1',$,$,#${storeyPl[0]},$,$,.ELEMENT.,0.)`), add(`IFCBUILDINGSTOREY('${G()}',#${owner},'Plan 2',$,$,#${storeyPl[1]},$,$,.ELEMENT.,3000.)`)];
      add(`IFCRELAGGREGATES('${G()}',#${owner},$,$,#${building},(#${storeys[0]},#${storeys[1]}))`);
      if (people) {
        const bo = add("IFCPERSON($,'Berg','Bo',$,$,$,$,$)");
        add(`IFCACTOR('${G()}',#${owner},'Byggherre',$,$,#${add(`IFCPERSONANDORGANIZATION(#${bo},#${org},$)`)})`);
        const tenant = add(`IFCOCCUPANT('${G()}',#${owner},'Hyresg\\X2\\00E4\\X0\\st',$,$,#${add("IFCPERSON($,'Ek','Cecilia',$,$,$,$,$)")},.TENANT.)`);
        add(`IFCRELASSIGNSTOACTOR('${G()}',#${owner},$,$,(#${building}),$,#${tenant},$)`);
      }
      if (options.party) {
        // A responsible party as the app writes it (a made-up company): an organisation with its role, assigned to the project;
        // party 'contact' adds a contact at the organisation, named by a role word, never a person's name.
        const role = add('IFCACTORROLE(.ARCHITECT.,$,$)');
        const firm = add(`IFCORGANIZATION($,'Exempel Arkitekter AB',$,(#${role}),$)`);
        const who = options.party === 'contact' ? add(`IFCPERSONANDORGANIZATION(#${add("IFCPERSON($,'Kontaktperson',$,$,$,$,$,$)")},#${firm},$)`) : firm;
        const actor = add(`IFCACTOR('${G()}',#${owner},'A','Uppdragsansvarig',$,#${who})`);
        add(`IFCRELASSIGNSTOACTOR('${G()}',#${owner},$,$,(#${project}),$,#${actor},#${role})`);
      }
      const solid = (xDim, yDim, depth) => {
        const p2d = add(`IFCAXIS2PLACEMENT2D(#${add('IFCCARTESIANPOINT((0.,0.))')},#${add('IFCDIRECTION((1.,0.))')})`);
        const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${p2d},${xDim}.,${yDim}.)`);
        return add(`IFCEXTRUDEDAREASOLID(#${profile},#${world},#${zDir},${depth}.)`);
      };
      const shapeOf = (s) => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${add(`IFCSHAPEREPRESENTATION(#${body},'Body','SweptSolid',(#${s}))`)}))`);
      const colored = (s, r, gr, b) => {
        const rgb = add(`IFCCOLOURRGB($,${r},${gr},${b})`);
        const rendering = add(`IFCSURFACESTYLERENDERING(#${rgb},0.,$,$,$,$,$,$,.NOTDEFINED.)`);
        const style = add(`IFCSURFACESTYLE($,.BOTH.,(#${rendering}))`);
        add(`IFCSTYLEDITEM(#${s},(#${style}),$)`);
      };
      // The wall type carries a property set that its walls inherit.
      const typeProps = [add("IFCPROPERTYSINGLEVALUE('Tillverkare',$,IFCLABEL('Testfabriken'),$)")].concat(people ? [add("IFCPROPERTYSINGLEVALUE('Ansvarig',$,IFCTEXT('Kontrollant 19121212-1212'),$)")] : []);
      const typePset = add(`IFCPROPERTYSET('${G()}',#${owner},'Typens egenskaper',$,(${typeProps.map((x) => '#' + x).join(',')}))`);
      const wallType = add(`IFCWALLTYPE('${G()}',#${owner},'Yttervägg 200',$,$,(#${typePset}),$,$,$,.STANDARD.)`);
      const material = add("IFCMATERIAL('Betong',$,$)");
      const insulation = add("IFCMATERIAL('Mineralull',$,$)");
      const layers = add(`IFCMATERIALLAYERSET((#${add(`IFCMATERIALLAYER(#${material},150.,$,$,$,$,$)`)},#${add(`IFCMATERIALLAYER(#${insulation},50.,$,$,$,$,$)`)}),'Vägg 200',$)`);
      const usage = add(`IFCMATERIALLAYERSETUSAGE(#${layers},.AXIS2.,.POSITIVE.,0.,$)`);
      const code = add("IFCCLASSIFICATIONREFERENCE($,'B123',\"Bärande vägg\",$,$,$)".replace(/"/g, "'"));
      const allWalls = [];
      // For the schedules: a door type with its own fire rating, which its doors inherit.
      const doorType = options.doors ? add(`IFCDOORTYPE('${G()}',#${owner},'D 10x21',$,$,(#${add(`IFCPROPERTYSET('${G()}',#${owner},'Pset_DoorCommon',$,(#${add("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI30'),$)")}))`)}),$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$)`) : 0;
      const typedDoors = [];
      storeys.forEach((storey, si) => {
        const contained = [];
        const doorsHere = [];
        for (let w = 0; w < walls; w++) {
          const s = solid(4000, 200, 2500);
          if (w === 0) colored(s, 0.8, 0.2, 0.2);
          const about = people && si === 0 && w === 0 ? "'Kontakt bo.berg@example.se'" : '$';
          const wall = add(`IFCWALL('${G()}',#${owner},'Vägg ${si + 1}.${w + 1}',${about},'Yttervägg',#${placeAt(w * 5000, 0, 0, storeyPl[si])},#${shapeOf(s)},'V${si + 1}${w + 1}',.SOLIDWALL.)`);
          contained.push(wall); allWalls.push(wall);
          const pset = add(`IFCPROPERTYSET('${G()}',#${owner},'Pset_WallCommon',$,(#${add(`IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$)`)},#${add(`IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$)`)},#${add(`IFCPROPERTYSINGLEVALUE('ThermalTransmittance',$,IFCTHERMALTRANSMITTANCEMEASURE(0.17),$)`)}${options.groups ? `,#${add(`IFCPROPERTYSINGLEVALUE('Status',$,IFCLABEL('${w === 0 ? 'NEW' : 'EXISTING'}'),$)`)}` : ''}))`);
          add(`IFCRELDEFINESBYPROPERTIES('${G()}',#${owner},$,$,(#${wall}),#${pset})`);
          const qto = add(`IFCELEMENTQUANTITY('${G()}',#${owner},'Qto_WallBaseQuantities',$,$,(#${add("IFCQUANTITYLENGTH('Length',$,$,4000.,$)")},#${add("IFCQUANTITYAREA('NetSideArea',$,$,10.,$)")},#${add("IFCQUANTITYVOLUME('NetVolume',$,$,2.,$)")}))`);
          add(`IFCRELDEFINESBYPROPERTIES('${G()}',#${owner},$,$,(#${wall}),#${qto})`);
        }
        if (si === 0) {
          const slab = add(`IFCSLAB('${G()}',#${owner},'Bjälklag ÅÄÖ','En \\X2\\00E4\\X0\\kta platta',$,#${placeAt(0, 2000, -300, storeyPl[0])},#${shapeOf(solid(6000, 3000, 300))},'B1',.FLOOR.)`);
          contained.push(slab);
          add(`IFCRELASSOCIATESMATERIAL('${G()}',#${owner},$,$,(#${slab}),#${material})`);
          const door = add(`IFCDOOR('${G()}',#${owner},'Dörr 1',$,$,#${placeAt(0, 0, 0, storeyPl[0])},$,'D1',2100.,900.,.DOOR.,$,$)`);
          contained.push(door); doorsHere.push(door);
          add(`IFCRELASSOCIATESCLASSIFICATION('${G()}',#${owner},$,$,(#${door}),#${code})`);
          if (options.doors) add(`IFCRELDEFINESBYPROPERTIES('${G()}',#${owner},$,$,(#${door}),#${add(`IFCPROPERTYSET('${G()}',#${owner},'Pset_DoorCommon',$,(#${add("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$)")}))`)})`);
          if (options.far) {
            // A small proxy 80 m east and 60 m north of the building, as a site's marker far from the house.
            contained.push(add(`IFCBUILDINGELEMENTPROXY('${G()}',#${owner},'Markor',$,$,#${placeAt(80000, 60000, 0, storeyPl[0])},#${shapeOf(solid(500, 500, 500))},'F1',$)`));
          }
          if (options.classes) {
            // For the class check: a proxy, a covering USERDEFINED without ObjectType, and furniture outside the spatial structure.
            // The letters outside ASCII in STEP's own encoding, which IfcOpenShell reads (raw UTF-8 it drops).
            contained.push(add(`IFCBUILDINGELEMENTPROXY('${G()}',#${owner},'Ok\\X2\\00E4\\X0\\nd l\\X2\\00E5\\X0\\da',$,'L\\X2\\00E5\\X0\\da',#${placeAt(8000, 1000, 0, storeyPl[0])},$,'P1',$)`));
            contained.push(add(`IFCCOVERING('${G()}',#${owner},'Golvbel\\X2\\00E4\\X0\\ggning',$,$,#${placeAt(0, 2000, 0, storeyPl[0])},$,'C1',.USERDEFINED.)`));
            add(`IFCFURNITURE('${G()}',#${owner},'L\\X2\\00F6\\X0\\s stol',$,$,#${placeAt(1000, 1000, 0, storeyPl[0])},$,'M1',$)`);
          }
        }
        if (options.doors && si === 1) {
          for (let d = 0; d < options.doors; d++) {
            const door = add(`IFCDOOR('${G()}',#${owner},'D\\X2\\00F6\\X0\\rr 2.${d + 1}',$,$,#${placeAt(d * 1200, 0, 0, storeyPl[1])},$,'D2${d + 1}',2100.,1000.,.DOOR.,$,$)`);
            contained.push(door); doorsHere.push(door); typedDoors.push(door);
          }
        }
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',#${owner},$,$,(${contained.map((c) => '#' + c).join(',')}),#${storey})`);
        if (options.spaces) {
          const room = add(`IFCSPACE('${G()}',#${owner},'${si + 1}01',$,$,#${placeAt(0, 2000, 0, storeyPl[si])},#${shapeOf(solid(4000, 3000, 2500))},'${si ? 'Sovrum' : 'K\\X2\\00F6\\X0\\k'}',.ELEMENT.,.SPACE.,$)`);
          add(`IFCRELAGGREGATES('${G()}',#${owner},$,$,#${storey},(#${room}))`);
          if (options.doors) for (const door of doorsHere) add(`IFCRELSPACEBOUNDARY('${G()}',#${owner},$,$,#${room},#${door},$,.PHYSICAL.,.INTERNAL.)`);
        }
      });
      add(`IFCRELDEFINESBYTYPE('${G()}',#${owner},$,$,(${allWalls.map((c) => '#' + c).join(',')}),#${wallType})`);
      if (typedDoors.length) add(`IFCRELDEFINESBYTYPE('${G()}',#${owner},$,$,(${typedDoors.map((c) => '#' + c).join(',')}),#${doorType})`);
      add(`IFCRELASSOCIATESMATERIAL('${G()}',#${owner},$,$,(${allWalls.map((c) => '#' + c).join(',')}),#${usage})`);
      if (options.groups) {
        // For the model view's filters (PLAN 25 T1): the first wall of each storey in a system, every wall with a party, and
        // a party that is only a person, whose name never becomes the filter's.
        const system = add(`IFCBUILDINGSYSTEM('${G()}',#${owner},'Stomme',$,$,.LOADBEARING.,$)`);
        add(`IFCRELASSIGNSTOGROUP('${G()}',#${owner},$,$,(${allWalls.filter((_x, i) => i % walls === 0).map((c) => '#' + c).join(',')}),$,#${system})`);
        const builder = add(`IFCACTOR('${G()}',#${owner},'Stomentreprenör',$,$,#${add("IFCORGANIZATION($,'Byggbolaget',$,$,$)")})`);
        add(`IFCRELASSIGNSTOACTOR('${G()}',#${owner},$,$,(${allWalls.map((c) => '#' + c).join(',')}),$,#${builder},$)`);
        const alone = add(`IFCACTOR('${G()}',#${owner},$,$,$,#${add("IFCPERSON($,'Persson',$,$,$,$,$,$)")})`);
        add(`IFCRELASSIGNSTOACTOR('${G()}',#${owner},$,$,(#${allWalls[0]}),$,#${alone},#${add("IFCACTORROLE(.CONTRACTOR.,$,$)")})`);
      }
      return head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n') + '\n';
    }
    function ifcFile(options = {}) { return new File([ifcText(options)], options.name || 'testhus.ifc', { type: 'application/octet-stream' }); }

    /** A small DXF drawing. */
    function dxfText() {
      const pairs = (...rows) => rows.flat().join('\n');
      const line = (layer, x1, y1, x2, y2) => pairs(['0', 'LINE', '8', layer, '10', x1, '20', y1, '11', x2, '21', y2]);
      const entities = [
        line('Väggar', 0, 0, 10, 0), line('Väggar', 10, 0, 10, 5),
        pairs(['0', 'LWPOLYLINE', '8', 'Rum', '90', 4, '70', 1, '10', 1, '20', 1, '10', 4, '20', 1, '10', 4, '20', 3, '10', 1, '20', 3]),
        pairs(['0', 'CIRCLE', '8', 'Rum', '10', 7, '20', 2, '40', 1]),
        pairs(['0', 'ARC', '8', 'Dorrar', '10', 2, '20', 2, '40', 1, '50', 0, '51', 90]),
        pairs(['0', 'TEXT', '8', 'Text', '10', 1, '20', 4, '40', 0.5, '1', 'Kök & <hall>']),
        pairs(['0', 'INSERT', '8', 'Inredning', '2', 'BORD', '10', 5, '20', 1, '41', 2, '42', 2, '50', 0]),
      ];
      return pairs(['0', 'SECTION', '2', 'TABLES'], ['0', 'TABLE', '2', 'LAYER', '70', 5],
        ...['Väggar', 'Rum', 'Dorrar', 'Text', 'Inredning'].map((n, i) => ['0', 'LAYER', '2', n, '70', 0, '62', i + 1, '6', 'CONTINUOUS']),
        ['0', 'ENDTAB', '0', 'ENDSEC'],
        ['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '2', 'BORD', '8', '0', '70', 0, '10', 0, '20', 0, '3', 'BORD'],
        [line('0', 0, 0, 1, 0)], [line('0', 1, 0, 1, 1)], ['0', 'ENDBLK', '0', 'ENDSEC'],
        ['0', 'SECTION', '2', 'ENTITIES'], entities, ['0', 'ENDSEC', '0', 'EOF']) + '\n';
    }
    function dxfFile() { return new File([dxfText()], 'testritning.dxf', { type: 'application/octet-stream' }); }

    return { ifcText, ifcFile, dxfText, dxfFile };
  });
})();
