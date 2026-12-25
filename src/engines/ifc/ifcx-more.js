// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * More of an IFC model in an IFCX file (P-881): what IFC keeps as attributes of its own, beside Name, Description and ObjectType.
 *
 * IFCX alpha has a component for one of them, the membership: `bsi::ifc::system::partofsystem` stands on the member and holds
 * `[{"ref": path}]`, a system of its own node. Groups and zones are said the same way. The rest are properties under IFC's own
 * attribute names, `bsi::ifc::prop::<attribute>`, as the app already writes Name, Description and ObjectType:
 * - LongName, PredefinedType (USERDEFINED with ObjectType, on a type with ElementType) and Tag;
 * - what the doors, windows and piles have of their own (sizes, swing, panes, construction), the elevations of buildings, storeys and
 *   rooms, and the site's position (`fields`); lengths in metres, latitude and longitude as IFC's lists of degrees, minutes and seconds;
 * - the material's layers: MaterialLayers, a list in the set's order with each layer's Material, LayerThickness (metres),
 *   IsVentilated, Name, Description, Category and Priority; LayerSetName; and of the usage LayerSetDirection, DirectionSense,
 *   OffsetFromReferenceLine and ReferenceExtent. The set stands on what has it in IFC, the element or its type;
 * - a material's constituents, MaterialConstituentSet with its Name, Description and MaterialConstituents, and the names of a material
 *   list, Materials.
 * A room's boundary (P-888) is a node of its relationship's class under the room, with IFCX's `bsi::ifc::spaceBoundary`, whose
 * `relatedelement` names the element, and IFC's PhysicalOrVirtualBoundary and InternalOrExternalBoundary; its surface has no place.
 * A port of an installation's part (P-1579) is a node under the part, with IFCX's own `bsi::ifc::system::flowdirection`, and on the
 * relating port of a connection `bsi::ifc::system::connectsto`, the ports it is connected to; its place is the node's matrix, and its
 * PredefinedType and SystemType are properties. What realises a connection has no place.
 *
 * A type's are inherited by its occurrences, so a reader has to ask what a node says itself (`moreOf`, in engines/ifcx's worker).
 * A PredefinedType that IFC 4.3 does not have for the class, and a name on a class without that attribute, stay ordinary properties.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * Runs in the worker; a named function without outer references.
   * @param {any[]} files IFCX files, weakest first
   * @returns {{of: Map<string, any>, groups: Array<{path: string, cls: string, name: string, description: string, objectType: string}>, ports: Array<{path: string, owner: string, name: string, description: string, objectType: string, flow: string, to: string[], world: number[][]}>, allows: (cls: string, value: any) => boolean, fields: Object<string, any[]>, bounds: Array<{path: string, cls: string, room: string, element: string, name: string, description: string}>, onlyBounds: (room: string, element: string) => boolean}}
   *   `of`: by path what a node says itself, by IFC's names, and `groups`, the paths of the groups it is in; `allows`: whether IFC 4.3
   *   has a PredefinedType for a class; `fields`: a class's further attributes in IFC's order, [name, kind, words of an enumeration]; `bounds`:
   *   the rooms' boundaries; `onlyBounds`: whether an element is in a room by a boundary alone, and stands somewhere else
   */
  function dataspatiumIfcxMore(files) {
    'use strict';
    var CLASS = 'bsi::ifc::class'; var PROP = 'bsi::ifc::prop::'; var MEMBER = 'bsi::ifc::system::partofsystem'; var BOUND = 'bsi::ifc::spaceBoundary';
    var FLOW = 'bsi::ifc::system::flowdirection'; var CONNECT = 'bsi::ifc::system::connectsto'; var MATRIX = 'usd::xformop';
    var GROUP = /^Ifc(Group|System|Zone|BuildingSystem|BuiltSystem|DistributionSystem|DistributionCircuit)$/;
    var NAMES = ['LongName', 'PredefinedType', 'Tag', 'ElementType', 'MaterialLayers', 'LayerSetName', 'LayerSetDirection', 'DirectionSense', 'OffsetFromReferenceLine', 'ReferenceExtent', 'MaterialConstituentSet', 'Materials', 'PhysicalOrVirtualBoundary', 'InternalOrExternalBoundary', 'SystemType'];
    // What a class has after Tag (LongName and CompositionType of a spatial part, ElementType of a type). P: a length above nothing, L: a length,
    // T: words, E: an enumeration, K: PredefinedType, B: yes or no, A: an angle. A stair flight's are left out: IFC has them in its property set.
    var SWING = 'DOUBLE_DOOR_DOUBLE_SWING DOUBLE_DOOR_FOLDING DOUBLE_DOOR_LIFTING_VERTICAL DOUBLE_DOOR_SINGLE_SWING DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_RIGHT DOUBLE_DOOR_SLIDING DOUBLE_SWING_LEFT DOUBLE_SWING_RIGHT FOLDING_TO_LEFT FOLDING_TO_RIGHT LIFTING_HORIZONTAL LIFTING_VERTICAL_LEFT LIFTING_VERTICAL_RIGHT REVOLVING REVOLVING_VERTICAL ROLLINGUP SINGLE_SWING_LEFT SINGLE_SWING_RIGHT SLIDING_TO_LEFT SLIDING_TO_RIGHT SWING_FIXED_LEFT SWING_FIXED_RIGHT USERDEFINED';
    var PANES = 'DOUBLE_PANEL_HORIZONTAL DOUBLE_PANEL_VERTICAL SINGLE_PANEL TRIPLE_PANEL_BOTTOM TRIPLE_PANEL_HORIZONTAL TRIPLE_PANEL_LEFT TRIPLE_PANEL_RIGHT TRIPLE_PANEL_TOP TRIPLE_PANEL_VERTICAL USERDEFINED';
    var KIND = ['PredefinedType', 'K'];
    var FIELDS = {
      IfcDoor: [['OverallHeight', 'P'], ['OverallWidth', 'P'], KIND, ['OperationType', 'E', SWING], ['UserDefinedOperationType', 'T']],
      IfcWindow: [['OverallHeight', 'P'], ['OverallWidth', 'P'], KIND, ['PartitioningType', 'E', PANES], ['UserDefinedPartitioningType', 'T']],
      IfcStairFlight: [null, null, null, null, KIND],
      IfcPile: [KIND, ['ConstructionType', 'E', 'CAST_IN_PLACE COMPOSITE PRECAST_CONCRETE PREFAB_STEEL USERDEFINED']],
      IfcSite: [['RefLatitude', 'A'], ['RefLongitude', 'A'], ['RefElevation', 'L'], ['LandTitleNumber', 'T']],
      IfcBuilding: [['ElevationOfRefHeight', 'L'], ['ElevationOfTerrain', 'L']],
      IfcBuildingStorey: [['Elevation', 'L']],
      IfcSpace: [KIND, ['ElevationWithFlooring', 'L']],
      IfcDoorType: [KIND, ['OperationType', 'E', SWING], ['ParameterTakesPrecedence', 'B'], ['UserDefinedOperationType', 'T']],
      IfcWindowType: [KIND, ['PartitioningType', 'E', PANES], ['ParameterTakesPrecedence', 'B'], ['UserDefinedPartitioningType', 'T']],
      IfcFurnitureType: [['AssemblyPlace', 'E', 'FACTORY SITE'], KIND],
    };
    Object.keys(FIELDS).forEach(function (c) { FIELDS[c].forEach(function (x) { if (x && NAMES.indexOf(x[0]) < 0) NAMES.push(x[0]); }); });
    // IFC 4.3's enumerations for the classes engines/ifcx writes as themselves.
    var KINDS = {
      IfcWall: 'ELEMENTEDWALL MOVABLE PARAPET PARTITIONING PLUMBINGWALL POLYGONAL RETAININGWALL SHEAR SOLIDWALL STANDARD WAVEWALL',
      IfcSlab: 'APPROACH_SLAB BASESLAB FLOOR LANDING PAVING ROOF SIDEWALK TRACKSLAB WEARING',
      IfcRoof: 'BARREL_ROOF BUTTERFLY_ROOF DOME_ROOF FLAT_ROOF FREEFORM GABLE_ROOF GAMBREL_ROOF HIPPED_GABLE_ROOF HIP_ROOF MANSARD_ROOF PAVILION_ROOF RAINBOW_ROOF SHED_ROOF',
      IfcBeam: 'BEAM CORNICE DIAPHRAGM EDGEBEAM GIRDER_SEGMENT HATSTONE HOLLOWCORE JOIST LINTEL PIERCAP SPANDREL T_BEAM',
      IfcColumn: 'COLUMN PIERSTEM PIERSTEM_SEGMENT PILASTER STANDCOLUMN',
      IfcMember: 'ARCH_SEGMENT BRACE CHORD COLLAR MEMBER MULLION PLATE POST PURLIN RAFTER STAY_CABLE STIFFENING_RIB STRINGER STRUCTURALCABLE STRUT STUD SUSPENDER SUSPENSION_CABLE TIEBAR',
      IfcPlate: 'BASE_PLATE COVER_PLATE CURTAIN_PANEL FLANGE_PLATE GUSSET_PLATE SHEET SPLICE_PLATE STIFFENER_PLATE WEB_PLATE',
      IfcCovering: 'CEILING CLADDING COPING FLOORING INSULATION MEMBRANE MOLDING ROOFING SKIRTINGBOARD SLEEVING TOPPING WRAPPING',
      IfcFooting: 'CAISSON_FOUNDATION FOOTING_BEAM PAD_FOOTING PILE_CAP STRIP_FOOTING',
      IfcRailing: 'BALUSTRADE FENCE GUARDRAIL HANDRAIL',
      IfcRamp: 'HALF_TURN_RAMP QUARTER_TURN_RAMP SPIRAL_RAMP STRAIGHT_RUN_RAMP TWO_QUARTER_TURN_RAMP TWO_STRAIGHT_RUN_RAMP',
      IfcRampFlight: 'SPIRAL STRAIGHT',
      IfcStair: 'CURVED_RUN_STAIR DOUBLE_RETURN_STAIR HALF_TURN_STAIR HALF_WINDING_STAIR LADDER QUARTER_TURN_STAIR QUARTER_WINDING_STAIR SPIRAL_STAIR STRAIGHT_RUN_STAIR THREE_QUARTER_TURN_STAIR THREE_QUARTER_WINDING_STAIR TWO_CURVED_RUN_STAIR TWO_QUARTER_TURN_STAIR TWO_QUARTER_WINDING_STAIR TWO_STRAIGHT_RUN_STAIR',
      IfcShadingDevice: 'AWNING JALOUSIE SHUTTER',
      IfcFurniture: 'BED CHAIR DESK FILECABINET SHELF SOFA TABLE TECHNICALCABINET',
      IfcBuildingElementProxy: 'COMPLEX ELEMENT PARTIAL PROVISIONFORSPACE PROVISIONFORVOID',
      IfcPipeSegment: 'CULVERT FLEXIBLESEGMENT GUTTER RIGIDSEGMENT SPOOL',
      IfcPipeFitting: 'BEND CONNECTOR ENTRY EXIT JUNCTION OBSTRUCTION TRANSITION',
      IfcDuctSegment: 'FLEXIBLESEGMENT RIGIDSEGMENT',
      IfcDuctFitting: 'BEND CONNECTOR ENTRY EXIT JUNCTION OBSTRUCTION TRANSITION',
      IfcAirTerminal: 'DIFFUSER GRILLE LOUVRE REGISTER',
      IfcLightFixture: 'DIRECTIONSOURCE POINTSOURCE SECURITYLIGHTING',
      IfcSanitaryTerminal: 'BATH BIDET CISTERN SANITARYFOUNTAIN SHOWER SINK TOILETPAN URINAL WASHHANDBASIN WCSEAT',
      IfcCableSegment: 'BUSBARSEGMENT CABLESEGMENT CONDUCTORSEGMENT CONTACTWIRESEGMENT CORESEGMENT FIBERSEGMENT FIBERTUBE OPTICALCABLESEGMENT STITCHWIRE WIREPAIRSEGMENT',
      IfcGeographicElement: 'SOIL_BORING_POINT TERRAIN VEGETATION',
      IfcTransportElement: 'CRANEWAY ELEVATOR ESCALATOR HAULINGGEAR LIFTINGGEAR MOVINGWALKWAY',
      IfcDoor: 'BOOM_BARRIER DOOR GATE TRAPDOOR TURNSTILE',
      IfcWindow: 'LIGHTDOME SKYLIGHT WINDOW',
      IfcStairFlight: 'CURVED FREEFORM SPIRAL STRAIGHT WINDER',
      IfcPile: 'BORED COHESION DRIVEN FRICTION JETGROUTING SUPPORT',
      IfcSpace: 'BERTH EXTERNAL GFA INTERNAL PARKING SPACE',
      IfcBuildingSystem: 'FENESTRATION FOUNDATION LOADBEARING OUTERSHELL SHADING TRANSPORT',
      IfcBuiltSystem: 'EROSIONPREVENTION FENESTRATION FOUNDATION LOADBEARING MOORING OUTERSHELL PRESTRESSING RAILWAYLINE RAILWAYTRACK REINFORCING SHADING TRACKCIRCUIT TRANSPORT',
      IfcDistributionSystem: 'AIRCONDITIONING AUDIOVISUAL CATENARY_SYSTEM CHEMICAL CHILLEDWATER COMMUNICATION COMPRESSEDAIR CONDENSERWATER CONTROL CONVEYING DATA DISPOSAL DOMESTICCOLDWATER DOMESTICHOTWATER DRAINAGE EARTHING ELECTRICAL ELECTROACOUSTIC EXHAUST FIREPROTECTION FIXEDTRANSMISSIONNETWORK FUEL GAS HAZARDOUS HEATING LIGHTING LIGHTNINGPROTECTION MOBILENETWORK MONITORINGSYSTEM MUNICIPALSOLIDWASTE OIL OPERATIONAL OPERATIONALTELEPHONYSYSTEM OVERHEAD_CONTACTLINE_SYSTEM POWERGENERATION RAINWATER REFRIGERATION RETURN_CIRCUIT SECURITY SEWAGE SIGNAL STORMWATER TELEPHONE TV VACUUM VENT VENTILATION WASTEWATER WATERSUPPLY',
    };
    KINDS.IfcDistributionCircuit = KINDS.IfcDistributionSystem;
    var keys = [CLASS, MEMBER, BOUND, FLOW, CONNECT, MATRIX].concat(['Name', 'Description', 'ObjectType'].concat(NAMES).map(function (n) { return PROP + n; }));
    var said = new Map();
    files.forEach(function (f) {
      f.data.forEach(function (n) {
        var a = n.attributes;
        if (!a || typeof a !== 'object') return;
        keys.forEach(function (k) {
          if (!Object.prototype.hasOwnProperty.call(a, k)) return;
          var own = said.get(n.path); if (!own) { own = new Map(); said.set(n.path, own); }
          if (a[k] === null) own.delete(k); else own.set(k, a[k]);
        });
      });
    });
    var word = function (v) { return typeof v === 'string' ? v : ''; };
    var of = new Map(); var groups = []; var bounds = []; var ports = [];
    said.forEach(function (own, path) {
      var rec = { groups: [] };
      NAMES.forEach(function (n) { var v = own.get(PROP + n); if (v !== undefined && v !== '') rec[n] = v; });
      var member = own.get(MEMBER);
      (Array.isArray(member) ? member : [member]).forEach(function (x) { var to = x && x.ref; if (typeof to === 'string' && to !== path && rec.groups.indexOf(to) < 0) rec.groups.push(to); });
      of.set(path, rec);
      var cls = own.get(CLASS); var code = word(cls && cls.code);
      if (GROUP.test(code)) groups.push({ path: path, cls: code, name: word(own.get(PROP + 'Name')), description: word(own.get(PROP + 'Description')), objectType: word(own.get(PROP + 'ObjectType')) });
      if (code === 'IfcDistributionPort') {
        var joins = own.get(CONNECT); var flow = word(own.get(FLOW)).toUpperCase();
        ports.push({ path: path, owner: '', name: word(own.get(PROP + 'Name')), description: word(own.get(PROP + 'Description')), objectType: word(own.get(PROP + 'ObjectType')), flow: /^(SOURCE|SINK|SOURCEANDSINK)$/.test(flow) ? flow : '',
          to: (Array.isArray(joins) ? joins : [joins]).map(function (x) { return word(x && x.ref); }).filter(Boolean), world: [] });
      }
      var to = own.get(BOUND);
      if (/^IfcRelSpaceBoundary(1stLevel|2ndLevel)?$/.test(code) && to && typeof to === 'object') bounds.push({ path: path, cls: code, room: word(to.relatingspace && to.relatingspace.ref), element: word(to.relatedelement && to.relatedelement.ref), name: word(own.get(PROP + 'Name')), description: word(own.get(PROP + 'Description')) });
    });
    // What hangs where, only asked for when there are boundaries or ports: the room is the node above when the boundary does not name it.
    var above = new Map(); var pairs = new Set();
    if (bounds.length || ports.length) {
      var kids = new Map();
      files.forEach(function (f) { f.data.forEach(function (n) { if (!n.children || typeof n.children !== 'object') return; var now = kids.get(n.path); if (!now) { now = new Map(); kids.set(n.path, now); } Object.keys(n.children).forEach(function (k) { now.set(k, n.children[k]); }); }); });
      kids.forEach(function (now, path) { now.forEach(function (to) { if (typeof to !== 'string') return; if (!above.has(to)) above.set(to, []); above.get(to).push(path); }); });
      bounds.forEach(function (b) { if (!b.room) b.room = (above.get(b.path) || [''])[0]; pairs.add(b.room + '\n' + b.element); });
    }
    // A port belongs to the element above it; its place in the world is its matrix through those above, a row times the matrix.
    var codeOf = function (path) { var own = said.get(path); var c = own && own.get(CLASS); return word(c && c.code); };
    var placed = function (path) {
      var m = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
      for (var cur = path, i = 0; cur && i < 200; cur = (above.get(cur) || [''])[0], i++) {
        var own = said.get(cur); var x = own && own.get(MATRIX); var t = x && x.transform;
        if (!Array.isArray(t) || t.length !== 4 || !t.every(function (r) { return Array.isArray(r) && r.length === 4 && r.every(function (v) { return typeof v === 'number' && isFinite(v); }); })) continue;
        m = m.map(function (r) { return [0, 1, 2, 3].map(function (c) { return r[0] * t[0][c] + r[1] * t[1][c] + r[2] * t[2][c] + r[3] * t[3][c]; }); });
      }
      return m;
    };
    ports = ports.filter(function (p) {
      p.owner = (above.get(p.path) || []).find(function (up) { return !/^Ifc(Project|Site|Building|BuildingStorey|Space|SpatialZone|DistributionPort)?$/.test(codeOf(up)); }) || '';
      if (p.owner) p.world = placed(p.path);
      return !!p.owner;
    });
    var onlyBounds = function (room, element) {
      if (!pairs.has(room + '\n' + element) || !above.has(element)) return false;
      var seen = new Set([element]); var list = [element];
      while (list.length) { var up = above.get(list.pop()) || []; for (var i = 0; i < up.length; i++) { if (up[i] === room) return false; if (!seen.has(up[i])) { seen.add(up[i]); list.push(up[i]); } } }
      return true;
    };
    return { of: of, groups: groups, ports: ports, fields: FIELDS, bounds: bounds, onlyBounds: onlyBounds, allows: function (cls, value) { return value === 'USERDEFINED' ? /^Ifc(CurtainWall|Chimney)$/.test(cls) || !!KINDS[cls] : typeof value === 'string' && value !== '' && (' ' + (KINDS[cls] || '') + ' ').indexOf(' ' + value + ' ') >= 0; } };
  }

  D.define('engines/ifcx-more', ['analysis/schedule', 'platform/turns', 'data/ifc-places'], (schedule, turns, places) => {
    const PROP = 'bsi::ifc::prop::'; const MEMBER = 'bsi::ifc::system::partofsystem'; const BOUND = 'bsi::ifc::spaceBoundary';
    const FLOW = 'bsi::ifc::system::flowdirection'; const CONNECT = 'bsi::ifc::system::connectsto';
    /** A class's further attributes by its name in capitals, and where the first of them stands. */
    const FIELDS = new Map(Object.entries(dataspatiumIfcxMore([]).fields).map(([cls, list]) => [cls.toUpperCase(), { from: /^Ifc(Site|Building|BuildingStorey|Space)$|Type$/.test(cls) ? 9 : 8, list }]));
    /** Whether an attribute is written, by its place. @param {string} cls in capitals @param {number} i */
    const carried = (cls, i) => { const f = FIELDS.get(cls); return !!(f && f.list[i - f.from]); };
    /** The groups that are written, with where their LongName and PredefinedType stand. */
    const GROUPS = new Map([['IFCGROUP', ['IfcGroup']], ['IFCSYSTEM', ['IfcSystem']], ['IFCZONE', ['IfcZone', 5]], ['IFCBUILDINGSYSTEM', ['IfcBuildingSystem', 6, 5]], ['IFCBUILTSYSTEM', ['IfcBuiltSystem', 6, 5]],
      ['IFCDISTRIBUTIONSYSTEM', ['IfcDistributionSystem', 5, 6]], ['IFCDISTRIBUTIONCIRCUIT', ['IfcDistributionCircuit', 5, 6]]]);
    /** The names of this module: as a property of a set, such a name is written with its set. */
    const OWN = new Set('LongName PredefinedType Tag ElementType MaterialLayers LayerSetName LayerSetDirection DirectionSense OffsetFromReferenceLine ReferenceExtent MaterialConstituentSet Materials PhysicalOrVirtualBoundary InternalOrExternalBoundary SystemType'.split(' '));
    for (const f of FIELDS.values()) for (const x of f.list) if (x) OWN.add(x[0]);
    const NAMES = { test: (name) => OWN.has(name) };
    const SPATIAL = /^IFC(SITE|BUILDING|BUILDINGSTOREY|SPACE|SPATIALZONE|EXTERNALSPATIALELEMENT|(FACILITY|BRIDGE|ROAD|RAILWAY|MARINE)(PART(COMMON)?)?|MARINEFACILITY)$/;
    /** Where a class has its PredefinedType, -1 when it has none. @param {string} cls in capitals */
    const placeOf = (cls) => places.predefined(cls);
    const ref = (v) => (v && typeof v === 'object' && v.r !== undefined ? v.r : null);
    const refs = (v) => (Array.isArray(v) ? v.map(ref).filter((x) => x !== null) : []);
    const plain = (v) => (v && typeof v === 'object' && v.t !== undefined ? v.v : v);
    const word = (v) => { const x = plain(v); return typeof x === 'string' && x ? x : undefined; };
    const number = (v) => { const x = plain(v); return typeof x === 'number' && Number.isFinite(x) ? x : undefined; };
    const kind = (v) => (v && typeof v === 'object' && typeof v.e === 'string' && !/^(T|F|U|NOTDEFINED)$/.test(v.e) ? v.e : undefined);
    /** An object without the names that have no value. */
    const tidy = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; };

    /** An attribute's value by its kind (`fields`), a length through `long`. */
    const OF = { P: (v, long) => long(v), L: (v, long) => long(v), T: (v) => word(v), E: (v) => kind(v), B: (v) => (v && v.e === 'T' ? true : v && v.e === 'F' ? false : undefined),
      A: (v) => (Array.isArray(v) && v.length > 2 && v.every((x) => Number.isInteger(plain(x))) ? v.map(plain) : undefined) };

    /** Whether `gather` needs the entities of a class. @param {string} typ */
    const wanted = (typ) => !/^IFC(PROPERTY|QUANTITY|PHYSICAL|COMPLEXPROPERTY|CLASSIFICATION|DOCUMENT|ELEMENTQUANTITY|REL(?!NESTS$|CONNECTSPORT|ASSIGNSTOGROUP$|ASSOCIATESMATERIAL$|SPACEBOUNDARY))/i.test(typ);
    /** Metres in the file's length unit. */
    function metresOf(at) {
      const project = at.first('IFCPROJECT'); const units = project && at(ref(project[8]));
      for (const id of units ? refs(units[0]) : []) {
        const u = at(id); if (!u || !u[1] || u[1].e !== 'LENGTHUNIT') continue;
        const named = at.cls(id) === 'IFCSIUNIT';
        if (named) return { MILLI: 1e-3, CENTI: 1e-2, DECI: 1e-1, KILO: 1e3 }[(u[2] || {}).e] || 1;
        const m = at(ref(u[3])); const base = m && at(ref(m[1])); const f = m && number(m[0]);
        if (f) return f * (({ MILLI: 1e-3, CENTI: 1e-2, DECI: 1e-1, KILO: 1e3 })[((base && base[2]) || {}).e] || 1);
      }
      return 1;
    }
    /** The entities that say a network of ports. */
    const NETWORK = /^IFC(DISTRIBUTIONPORT|RELNESTS|RELCONNECTSPORTTOELEMENT|RELCONNECTSPORTS)$/;
    /**
     * The ports with the element each is of (nested in it, or in the way of IFC2X3 connected to it) and the connections between them.
     * @param {Array<[number, string, any[]]>} list the entities of NETWORK: [id, class in capitals, attributes]
     * @returns {{ports: Map<number, any>, connections: Array<{a: any, b: any, over: number|null}>}}
     */
    function networkOf(list) {
      const ports = new Map(); const connections = [];
      for (const [id, cls, a] of list) if (cls === 'IFCDISTRIBUTIONPORT') ports.set(id, { id, guid: word(a[0]), name: word(a[2]) || null, description: word(a[3]) || null, objectType: word(a[4]) || null, owner: null, flow: kind(a[7]) || null, to: [], more: tidy({ PredefinedType: kind(a[8]), SystemType: kind(a[9]) }) });
      const own = (port, element) => { const p = ports.get(port); if (p && p.owner === null) p.owner = element; };
      for (const [, cls, a] of list) {
        if (cls === 'IFCRELNESTS') for (const x of refs(a[5])) own(x, ref(a[4]));
        else if (cls === 'IFCRELCONNECTSPORTTOELEMENT') own(ref(a[4]), ref(a[5]));
        else if (cls === 'IFCRELCONNECTSPORTS') {
          const c = { a: ports.get(ref(a[4])) || null, b: ports.get(ref(a[5])) || null, over: ref(a[6]) };
          connections.push(c); if (c.a && c.b && c.a !== c.b && !c.a.to.includes(c.b.id)) c.a.to.push(c.b.id);
        }
      }
      return { ports, connections };
    }
    /**
     * What an IFC file says of this, by STEP id. @param {any[][]} rows the entities `wanted`, [id, class, the text of its attributes] (data/ifc-step tables)
     * @returns {Promise<{of: Map<number, any>, in: Map<number, number[]>, groups: Map<number, any>, bounds: any[], ports: any[]}>} `of`: IFC's names and values of the
     *   elements, spatial parts and types; `in`: the groups each is in; `bounds`: the rooms' boundaries with their room's and element's id
     */
    async function gather(rows) {
      const texts = new Map(rows.map((r) => [Number(r[0]), r])); const turn = turns.pace();
      const at = /** @type {any} */ ((id) => { const r = texts.get(id); return r ? schedule.argsOf(String(r[2] || '')) : null; });
      at.cls = (id) => { const r = texts.get(id); return r ? String(r[1]).toUpperCase() : ''; };
      at.first = (cls) => { const r = rows.find((x) => String(x[1]).toUpperCase() === cls); return r ? at(Number(r[0])) : null; };
      const metres = metresOf(at); const long = (v) => { const x = number(v); return x === undefined ? undefined : Math.round(x * metres * 1e9) / 1e9; };
      const sets = new Map();
      /** The layers of a material that is a set of them, or null. */
      const layersOf = (id) => {
        if (sets.has(id)) return sets.get(id);
        let out = null; const usage = at.cls(id) === 'IFCMATERIALLAYERSETUSAGE' ? at(id) : null; const from = usage ? ref(usage[0]) : id;
        const nameIn = (v) => word((at(ref(v)) || [])[0]); const parts = at.cls(id) === 'IFCMATERIALCONSTITUENTSET' ? at(id) : null;
        if (parts) out = refs(parts[2]).length ? { MaterialConstituentSet: tidy({ Name: word(parts[0]), Description: word(parts[1]), MaterialConstituents: refs(parts[2]).map((x) => at(x)).filter(Boolean).map((a) => tidy({ Name: word(a[0]), Description: word(a[1]), Material: nameIn(a[2]), Fraction: number(a[3]), Category: word(a[4]) })) }) } : null;
        else if (at.cls(id) === 'IFCMATERIALLIST') { const names = refs(at(id)[0]).map((x) => word((at(x) || [])[0])).filter(Boolean); out = names.length ? { Materials: names } : null; }
        const set = at.cls(from) === 'IFCMATERIALLAYERSET' ? at(from) : null;
        const list = set ? refs(set[0]).map((x) => at(x)).filter(Boolean) : [];
        if (list.length) {
          out = tidy({ MaterialLayers: list.map((a) => tidy({ Material: nameIn(a[0]), LayerThickness: long(a[1]) || 0, IsVentilated: a[2] && a[2].e ? (a[2].e === 'T' ? true : a[2].e === 'F' ? false : undefined) : undefined, Name: word(a[3]), Description: word(a[4]), Category: word(a[5]), Priority: number(a[6]) })), LayerSetName: word(set[1]) });
          if (usage) tidy(Object.assign(out, { LayerSetDirection: kind(usage[1]), DirectionSense: kind(usage[2]), OffsetFromReferenceLine: long(usage[3]), ReferenceExtent: long(usage[4]) }));
        }
        sets.set(id, out);
        return out;
      };
      const of = new Map(); const inside = new Map(); const groups = new Map(); const layered = []; const members = []; const bounds = []; const network = [];
      for (const [id0, typ] of rows) {
        if (turn.due()) await turn.rest();
        const id = Number(id0); const cls = String(typ).toUpperCase();
        if (cls === 'IFCRELASSOCIATESMATERIAL') { layered.push(at(id)); continue; }
        if (cls === 'IFCRELASSIGNSTOGROUP') { members.push(at(id)); continue; }
        if (/^IFCRELSPACEBOUNDARY/.test(cls)) { const b = at(id); bounds.push({ guid: word(b[0]), cls: 'IfcRelSpaceBoundary' + cls.slice(19).toLowerCase().replace('level', 'Level'), name: word(b[2]) || null, description: word(b[3]) || null, room: ref(b[4]), element: ref(b[5]), more: tidy({ PhysicalOrVirtualBoundary: kind(b[7]), InternalOrExternalBoundary: kind(b[8]) }) }); continue; }
        if (NETWORK.test(cls)) { network.push(/** @type {[number, string, any[]]} */ ([id, cls, at(id)])); continue; }
        if (/^IFC(REL|MATERIAL|SIUNIT|CONVERSION|MEASURE|UNIT|PROPERTY)/.test(cls)) continue;
        const a = at(id); const g = GROUPS.get(cls);
        if (g) { groups.set(id, { id, guid: word(a[0]), cls: g[0], name: word(a[2]) || null, description: word(a[3]) || null, objectType: word(a[4]) || null, more: tidy({ LongName: g[1] ? word(a[g[1]]) : undefined, PredefinedType: g[2] ? kind(a[g[2]]) : undefined }) }); continue; }
        const place = placeOf(cls); const PredefinedType = place < 0 ? undefined : kind(a[place]);
        const more = tidy(cls === 'IFCPROJECT' ? { LongName: word(a[5]) } : /TYPE$/.test(cls) ? { Tag: word(a[7]), PredefinedType, ElementType: word(a[8]) } : { [SPATIAL.test(cls) ? 'LongName' : 'Tag']: word(a[7]), PredefinedType });
        const own = FIELDS.get(cls);
        if (own) own.list.forEach((x, i) => { const v = x && x[1] !== 'K' ? OF[x[1]](a[own.from + i], long) : undefined; if (v !== undefined) more[x[0]] = v; });
        if (Object.keys(more).length) of.set(id, more);
      }
      for (const a of layered) { const l = layersOf(ref(a[5])); if (l) for (const x of refs(a[4])) of.set(x, Object.assign({}, of.get(x), l)); }
      for (const a of members) if (groups.has(ref(a[6]))) for (const x of refs(a[4])) { const l = inside.get(x) || []; inside.set(x, l); if (!l.includes(ref(a[6]))) l.push(ref(a[6])); }
      return { of, in: inside, groups, bounds, ports: Array.from(networkOf(network).ports.values()) };
    }

    /** What a node says, by key. @param {any} n with `more` and `groups` (GlobalIds) @param {(guid: string) => string} pathOf @returns {Array<[string, any]>} */
    const said = (n, pathOf) => /** @type {Array<[string, any]>} */ (Object.entries(n.more || {}).map(([k, v]) => [PROP + k, v])).concat((n.groups || []).length ? [[MEMBER, n.groups.map((g) => ({ ref: pathOf(g) }))]] : []);
    /** Write it, or with `was` what differs from it, what is gone as null. @param {any} w io/exporters/ifcx's writer @param {string} path @param {any} n @param {(guid: string) => string} pathOf @param {any} [was] */
    function write(w, path, n, pathOf, was) {
      const old = new Map(was ? said(was, pathOf).map(([k, v]) => [k, JSON.stringify(v)]) : []);
      for (const [key, value] of said(n, pathOf)) { if (old.get(key) !== JSON.stringify(value)) w.set(path, key, value); old.delete(key); }
      for (const key of old.keys()) w.set(path, key, null);
    }
    /** A room's boundary, a node of its own under the room. @param {any} w @param {any} b @param {string} path @param {(guid: string) => string} pathOf @param {any} [was] */
    function writeBound(w, b, path, pathOf, was) {
      const says = (x) => ({ relatingspace: { ref: pathOf(x.room) }, relatedelement: { ref: pathOf(x.element) } });
      if (!was || was.cls !== b.cls) w.set(path, 'bsi::ifc::class', { code: b.cls, uri: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/' + b.cls });
      if (!was || JSON.stringify(says(was)) !== JSON.stringify(says(b))) w.set(path, BOUND, says(b));
      for (const [field, key] of [['name', 'Name'], ['description', 'Description']]) if ((b[field] || '') !== ((was && was[field]) || '')) w.set(path, PROP + key, b[field] || null);
      write(w, path, b, pathOf, was);
    }
    /** What a port has of its own: the way of its flow and the ports it is connected to. @param {any} w @param {any} p @param {string} path @param {(guid: string) => string} pathOf @param {any} [was] */
    function writePort(w, p, path, pathOf, was) {
      const joins = (x) => (x ? x.to.map((g) => ({ ref: pathOf(g) })) : []);
      if ((p.flow || '') !== ((was && was.flow) || '')) w.set(path, FLOW, p.flow || null);
      if (JSON.stringify(joins(p)) !== JSON.stringify(joins(was))) w.set(path, CONNECT, p.to.length ? joins(p) : null);
    }
    const text = { dataType: 'String', optional: true }; const real = { dataType: 'Real' }; const arrayOf = (value) => ({ dataType: 'Array', arrayRestrictions: { value } }); const objectOf = (values) => ({ dataType: 'Object', objectRestrictions: { values } }); const listOf = (values) => ({ value: arrayOf(objectOf(values)) });
    /** The schemas of the keys whose values are lists. */
    const SCHEMAS = { [MEMBER]: listOf({ ref: { dataType: 'String' } }), [CONNECT]: listOf({ ref: { dataType: 'String' } }), [FLOW]: { value: { dataType: 'String' } },
      [PROP + 'MaterialLayers']: listOf({ Material: text, LayerThickness: real, IsVentilated: { dataType: 'Boolean', optional: true }, Name: text, Description: text, Category: text, Priority: { dataType: 'Real', optional: true } }),
      [PROP + 'MaterialConstituentSet']: { value: objectOf({ Name: text, Description: text, MaterialConstituents: arrayOf(objectOf({ Name: text, Description: text, Material: text, Fraction: { dataType: 'Real', optional: true }, Category: text })) }) },
      [PROP + 'Materials']: { value: arrayOf({ dataType: 'String' }) }, [PROP + 'RefLatitude']: { value: arrayOf({ dataType: 'Integer' }) }, [PROP + 'RefLongitude']: { value: arrayOf({ dataType: 'Integer' }) } };
    return { moreOf: dataspatiumIfcxMore, GROUPS, NAMES, SCHEMAS, SPATIAL, placeOf, carried, wanted, NETWORK, networkOf, gather, write, writeBound, writePort };
  });
})();
