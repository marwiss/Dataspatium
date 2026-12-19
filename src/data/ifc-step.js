// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's own reader for IFC files (ISO 10303-21, "STEP"), in a worker: one fast pass over the bytes records where
 * every entity is, then only the entities that matter are parsed. It gives the file's facts (schema, project, units,
 * counts per entity type) and the tables of a model dataset: the elements with storey, type, material and
 * classification, their properties and quantities (inherited from the type too) and the non-geometric entities with
 * their raw attributes. Quantities are converted to SI units with the project's unit assignment. For the review before
 * sharing it also lists what in the file can be personal data (personalOf). For a model edited in another program (data/ifc-edit) it
 * writes the STEP id guard into the outgoing file (guardedOf) and compares the file that came back with the model's (idCheckOf).
 * For a library of classes (data/class-library) it lists the file's classification systems and classes (classesOf), and for a library
 * of types (data/type-library) its types (typesOf), and for Egenskapsmallar its own property set templates (templatesOf). For the Struktur
 * view (data/model-structure) it gives the model's structures by IFC's kinds of relationships (structuresOf). The IFC graph (graphOf, IB-07) and the check against the schema's rules
 * (validateOf) use IFClite's validation, with its schema tables, in a worker of their own.
 * Geometry is not touched here, except the plan of each storey for the plan view (planOf: axes and outlines in plan) and the terrains' face sets (terrainOf); the rest goes
 * through engines/ifc. Standalone worker function: no references outside itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumIfcStepWorker() {
    'use strict';
    var WORDS = ['Standard', 'Case', 'Building', 'Element', 'Proxy', 'Storey', 'Curtain', 'Wall', 'Slab', 'Beam', 'Column', 'Door', 'Window', 'Roof', 'Stair', 'Flight', 'Ramp', 'Railing', 'Covering', 'Member', 'Plate', 'Footing', 'Pile', 'Space', 'Site', 'Spatial', 'Zone', 'Flow', 'Terminal', 'Segment', 'Fitting', 'Controller', 'Moving', 'Storage', 'Treatment', 'Energy', 'Conversion', 'Device', 'Distribution', 'Chamber', 'Port', 'Furnishing', 'Furniture', 'System', 'Opening', 'Virtual', 'Annotation', 'Grid', 'Transport', 'Geographic', 'Civil', 'Discrete', 'Accessory', 'Fastener', 'Mechanical', 'Reinforcing', 'Bar', 'Mesh', 'Tendon', 'Anchor', 'Sensor', 'Actuator', 'Alarm', 'Air', 'Terminal', 'Box', 'Duct', 'Silencer', 'Pipe', 'Cable', 'Carrier', 'Junction', 'Fan', 'Pump', 'Valve', 'Tank', 'Boiler', 'Chiller', 'Coil', 'Compressor', 'Condenser', 'Cooling', 'Tower', 'Damper', 'Filter', 'Fire', 'Suppression', 'Heat', 'Exchanger', 'Humidifier', 'Lamp', 'Light', 'Fixture', 'Motor', 'Connection', 'Outlet', 'Sanitary', 'Stack', 'Switching', 'Transformer', 'Tube', 'Bundle', 'Unitary', 'Equipment', 'Evaporative', 'Cooler', 'Evaporator', 'Electric', 'Appliance', 'Distribution', 'Board', 'Flow', 'Instrument', 'Interceptor', 'Medical', 'Audio', 'Visual', 'Communications', 'Protective', 'Unit', 'Solar', 'Waste', 'Burner', 'Cogeneration', 'Bridge', 'Part', 'Facility', 'Road', 'Railway', 'Rail', 'Marine', 'Alignment', 'Earthworks', 'Cut', 'Fill', 'Kerb', 'Pavement', 'Course', 'Mooring', 'Navigational', 'Sign', 'Signal', 'Vibration', 'Isolator', 'Damper', 'Impact', 'Protection', 'Deep', 'Foundation', 'Structural', 'Surface', 'Curve', 'Action', 'Reaction', 'Load', 'Linear', 'Planar', 'Point', 'Assembly', 'Geotechnical', 'Stratum', 'Tank', 'Project', 'Library', 'Type', 'Style', 'Shading', 'Chimney', 'Building', 'Systems', 'Cartesian', 'Direction', 'Axis', 'Placement', 'Local', 'Shape', 'Representation', 'Product', 'Definition', 'Property', 'Set', 'Single', 'Value', 'Enumerated', 'Bounded', 'List', 'Complex', 'Quantity', 'Length', 'Area', 'Volume', 'Count', 'Weight', 'Time', 'Material', 'Layer', 'Usage', 'Constituent', 'Profile', 'Classification', 'Reference', 'Unit', 'Assignment', 'Conversion', 'Based', 'Measure', 'With', 'Poly', 'Loop', 'Line', 'Closed', 'Connected', 'Open', 'Face', 'Bound', 'Outer', 'Polygonal', 'Half', 'Boolean', 'Clipping', 'Result', 'Extruded', 'Swept', 'Revolved', 'Solid', 'Mapped', 'Geometric', 'Context', 'Sub', 'Person', 'Organization', 'And', 'Application', 'Owner', 'History', 'Styled', 'Item', 'Presentation', 'Assignment', 'Colour', 'Rgb', 'Rendering', 'Rectangle', 'Circle', 'Arbitrary', 'Rel', 'Aggregates', 'Contained', 'In', 'Structure', 'Defines', 'By', 'Associates', 'Properties', 'Voids', 'Fills', 'Nests', 'Connects', 'Elements', 'Space', 'Boundary', 'Assigns', 'To', 'Group', 'Actor', 'Role', 'Address', 'Telecom', 'Postal', 'Trimmed', 'Composite', 'Segment', 'Vertex', 'Edge', 'Oriented', 'Tessellated', 'Triangulated', 'Indexed', 'Spline', 'With', 'Knots', 'Rational', 'Advanced', 'Brep', 'Faceted', 'Manifold', 'Shell', 'Based', 'Model', 'Transformation', 'Operator', 'Three', 'Two', 'Dimensional', 'Derived', 'Exponent', 'Si', 'Text', 'Literal', 'Annotation', 'Fill', 'Hatching', 'Tank', 'Calendar', 'Date', 'Local', 'Coordinated', 'Offset', 'Of', 'Plane', 'Vector', 'Ellipse', 'Curve', 'Master', 'Cross', 'Section', 'Shape', 'Hollow', 'Round', 'Beam', 'Lining', 'Panel', 'Permeable', 'Reinforcement', 'Definition', 'Horizontal', 'Vertical', 'Cant', 'Expression', 'Distance', 'Gradient', 'Sectioned', 'Fixed', 'Directrix', 'Referent', 'Clothoid', 'Spiral', 'Polynomial', 'Cosine', 'Sine', 'Non', 'Uniform', 'Parameter', 'Along', 'Course', 'Earthworks', 'Element', 'Tunnel', 'Positioning'];
    var ROOT_NOT_PRODUCT = /^(IFCREL|IFCPROPERTY|IFCELEMENTQUANTITY|IFCPROJECT|IFCCONTEXT|IFCTYPEOBJECT)|(TYPE|STYLE|TEMPLATE|PROPERTIES)$/;
    var NOT_ELEMENT = { IFCOPENINGELEMENT: 1, IFCOPENINGSTANDARDCASE: 1, IFCDISTRIBUTIONPORT: 1, IFCVIRTUALELEMENT: 1, IFCGRID: 1, IFCANNOTATION: 1, IFCALIGNMENT: 1, IFCALIGNMENTHORIZONTAL: 1, IFCALIGNMENTVERTICAL: 1, IFCALIGNMENTSEGMENT: 1, IFCALIGNMENTCANT: 1, IFCREFERENT: 1, IFCSTRUCTURALANALYSISMODEL: 1 };
    var STRUCTURE = /^IFC(SITE|BUILDING|BUILDINGSTOREY|FACILITY|FACILITYPART|FACILITYPARTCOMMON|BRIDGE|BRIDGEPART|ROAD|ROADPART|RAILWAY|RAILWAYPART|MARINEFACILITY|MARINEPART|SPATIALZONE)$/;
    var ROOMS = /^IFC(SPACE|EXTERNALSPATIALELEMENT)$/;
    // The documents (IfcDocumentInformation and its references) too, for the title blocks of the drawings (viz/model-sheets, K7).
    var KEPT = /^IFC(PROPERTY|QUANTITY|PHYSICALCOMPLEXQUANTITY|COMPLEXPROPERTY|MATERIAL|CLASSIFICATION|SIUNIT|CONVERSIONBASEDUNIT|UNITASSIGNMENT|MEASUREWITHUNIT|DOCUMENT)/;

    function prettyType(name) {
      var rest = name.replace(/^IFC/, '');
      var out = 'Ifc';
      while (rest) {
        var best = '';
        for (var i = 0; i < WORDS.length; i++) {
          var w = WORDS[i];
          if (w.length > best.length && rest.indexOf(w.toUpperCase()) === 0) best = w;
        }
        var digits = /^\d+D?/.exec(rest);  // IFCAXIS2PLACEMENT3D: Axis, 2, Placement, 3D
        if (digits) { out += digits[0]; rest = rest.slice(digits[0].length); continue; }
        if (!best) { out += rest.charAt(0) + rest.slice(1).toLowerCase(); break; }
        out += best;
        rest = rest.slice(best.length);
      }
      return out;
    }

    /** One pass over the file: where every entity is. */
    function scan(b, report) {
      var n = b.length;
      var text = new TextDecoder('latin1').decode(b.subarray(0, Math.min(n, 65536)));
      if (!/ISO-10303-21/.test(text.slice(0, 2048))) throw new Error('notifc');
      var dataAt = text.search(/DATA\s*(\([^)]*\))?\s*;/);
      if (dataAt < 0) throw new Error('notifc');
      var header = text.slice(0, dataAt);
      var cap = 200000;
      var ids = new Int32Array(cap); var types = new Int32Array(cap); var starts = new Uint32Array(cap); var ends = new Uint32Array(cap);
      var count = 0; var maxId = 0;
      var typeNames = []; var typeCounts = []; var byHash = new Map();
      var i = dataAt + 4; var nextReport = 5000000;
      while (i < n) {
        var c = b[i];
        if (c === 35) {
          var id = 0; i++;
          while ((c = b[i]) >= 48 && c <= 57) { id = id * 10 + c - 48; i++; }
          while (i < n && b[i] !== 61) i++;
          i++;
          while (i < n && b[i] <= 32) i++;
          var ts = i; var h = 7;
          while (i < n && (c = b[i]) !== 40 && c > 32) { h = (h * 131 + c) % 1099511627689; i++; }
          var te = i;
          while (i < n && b[i] !== 40) i++;
          var as = i; var inStr = false;
          while (i < n) { c = b[i]; if (c === 39) inStr = !inStr; else if (c === 59 && !inStr) break; i++; }
          if (count === cap) {
            cap = Math.floor(cap * 1.7);
            var a1 = new Int32Array(cap); a1.set(ids); ids = a1;
            var a2 = new Int32Array(cap); a2.set(types); types = a2;
            var a3 = new Uint32Array(cap); a3.set(starts); starts = a3;
            var a4 = new Uint32Array(cap); a4.set(ends); ends = a4;
          }
          var t = byHash.get(h);
          if (t === undefined) { t = typeNames.length; byHash.set(h, t); typeNames.push(String.fromCharCode.apply(null, b.subarray(ts, te)).toUpperCase()); typeCounts.push(0); }
          typeCounts[t]++;
          ids[count] = id; types[count] = t; starts[count] = as; ends[count] = i; count++;
          if (id > maxId) maxId = id;
          i++;
          if (i > nextReport) { nextReport += 5000000; report(i / n * 0.5); }
        } else if (c === 69 && b[i + 1] === 78 && b[i + 2] === 68 && b[i + 3] === 83 && b[i + 4] === 69 && b[i + 5] === 67) {
          break;
        } else if (c === 47 && b[i + 1] === 42) {
          i += 2;
          while (i < n && !(b[i] === 42 && b[i + 1] === 47)) i++;
          i += 2;
        } else i++;
      }
      var indexOf = new Int32Array(maxId + 1).fill(-1);
      for (var k = 0; k < count; k++) indexOf[ids[k]] = k;
      // dataEnd: where the ENDSEC that closes DATA begins (n when the file has none).
      return { b: b, header: header, ids: ids, types: types, starts: starts, ends: ends, count: count, typeNames: typeNames, typeCounts: typeCounts, indexOf: indexOf, dataEnd: i };
    }

    function decodeString(b, from, to) {
      var ascii = true; var plain = true;
      for (var i = from; i < to; i++) { var c = b[i]; if (c >= 128) { ascii = false; break; } if (c === 92 || c === 39) plain = false; }
      var s;
      if (ascii) s = to - from < 8192 ? String.fromCharCode.apply(null, b.subarray(from, to)) : new TextDecoder('latin1').decode(b.subarray(from, to));
      else {
        plain = false;
        try { s = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(from, to)); } catch (_e) { s = new TextDecoder('latin1').decode(b.subarray(from, to)); }
      }
      if (plain) return s;
      s = s.replace(/''/g, "'");
      if (s.indexOf('\\') < 0) return s;
      s = s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, function (_m, hex) { var o = ''; for (var i = 0; i + 4 <= hex.length; i += 4) o += String.fromCharCode(parseInt(hex.substr(i, 4), 16)); return o; });
      s = s.replace(/\\X4\\([0-9A-Fa-f]+)\\X0\\/g, function (_m, hex) { var o = ''; for (var i = 0; i + 8 <= hex.length; i += 8) o += String.fromCodePoint(parseInt(hex.substr(i, 8), 16)); return o; });
      s = s.replace(/\\X\\([0-9A-Fa-f]{2})/g, function (_m, hex) { return String.fromCharCode(parseInt(hex, 16)); });
      s = s.replace(/\\P[A-I]\\/g, '');
      s = s.replace(/\\S\\(.)/g, function (_m, ch) { return String.fromCharCode(ch.charCodeAt(0) + 128); });
      return s.replace(/\\\\/g, '\\');
    }

    /** The attributes of one entity: strings, numbers, null, {r: id}, {e: 'ENUM'}, {t: 'IFCLABEL', v: value} and arrays. */
    function argsOf(f, k) {
      var b = f.b; var pos = f.starts[k]; var end = f.ends[k];
      function ws() { while (pos < end && b[pos] <= 32) pos++; }
      function list() {
        pos++;
        var out = [];
        ws();
        if (b[pos] === 41) { pos++; return out; }
        while (pos < end) {
          out.push(value());
          ws();
          if (b[pos] === 44) { pos++; continue; }
          if (b[pos] === 41) { pos++; break; }
          break;
        }
        return out;
      }
      function value() {
        ws();
        var c = b[pos];
        if (c === 35) { pos++; var id = 0; while ((c = b[pos]) >= 48 && c <= 57) { id = id * 10 + c - 48; pos++; } return { r: id }; }
        if (c === 39) {
          var from = ++pos;
          while (pos < end) { if (b[pos] === 39) { if (b[pos + 1] === 39) { pos += 2; continue; } break; } pos++; }
          var s = decodeString(b, from, pos);
          pos++;
          return s;
        }
        if (c === 36 || c === 42) { pos++; return null; }
        if (c === 46) { var e0 = ++pos; while (pos < end && b[pos] !== 46) pos++; var en = String.fromCharCode.apply(null, b.subarray(e0, pos)); pos++; return { e: en }; }
        if (c === 40) return list();
        if ((c >= 48 && c <= 57) || c === 45 || c === 43) {
          var n0 = pos; pos++;
          while (pos < end && ((c = b[pos]) >= 48 && c <= 57 || c === 46 || c === 69 || c === 101 || c === 45 || c === 43)) pos++;
          return parseFloat(String.fromCharCode.apply(null, b.subarray(n0, pos)));
        }
        if (c === 34) { var h0 = ++pos; while (pos < end && b[pos] !== 34) pos++; var hx = String.fromCharCode.apply(null, b.subarray(h0, pos)); pos++; return hx; }
        var t0 = pos;
        while (pos < end && (c = b[pos]) !== 40 && c !== 44 && c !== 41 && c > 32) pos++;
        var name = String.fromCharCode.apply(null, b.subarray(t0, pos)).toUpperCase();
        ws();
        if (b[pos] === 40) { var inner = list(); return { t: name, v: inner.length === 1 ? inner[0] : inner }; }
        return name ? { t: name, v: null } : null;
      }
      return list();
    }

    function headerFacts(f) {
      var h = f.header;
      var schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(h) || [])[1] || '';
      var fileName = /FILE_NAME\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*\(([^)]*)\)\s*,\s*\(([^)]*)\)\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/.exec(h);
      return { schema: schema, name: fileName ? fileName[1].replace(/''/g, "'") : '', timestamp: fileName ? fileName[2] : '', preprocessor: fileName ? fileName[5] : '', application: fileName ? fileName[6] : '' };
    }

    /** Conversion factors to SI and display names of the project's units. */
    function projectUnits(f, rootedOf) {
      var factors = { LENGTHUNIT: 1, AREAUNIT: 1, VOLUMEUNIT: 1, MASSUNIT: 1, TIMEUNIT: 1 };
      var names = { LENGTHUNIT: 'm', AREAUNIT: 'm²', VOLUMEUNIT: 'm³', MASSUNIT: 'kg', TIMEUNIT: 's' };
      var project = rootedOf('IFCPROJECT')[0];
      if (project === undefined) return { factors: factors, names: names };
      var a = argsOf(f, project);
      var assign = a[8] && a[8].r ? a[8].r : null;
      if (!assign) return { factors: factors, names: names };
      var units = argsOf(f, f.indexOf[assign])[0] || [];
      for (var i = 0; i < units.length; i++) {
        if (!units[i] || !units[i].r) continue;
        var info = unitInfo(f, units[i].r);
        if (info && info.kind && Object.prototype.hasOwnProperty.call(factors, info.kind)) { factors[info.kind] = info.factor; names[info.kind] = info.label; }
      }
      return { factors: factors, names: names };
    }
    var PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 1e1, DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18 };
    var PREFIX_SHORT = { KILO: 'k', HECTO: 'h', DECA: 'da', DECI: 'd', CENTI: 'c', MILLI: 'm', MICRO: 'µ' };
    var SI_NAME = { METRE: 'm', SQUARE_METRE: 'm²', CUBIC_METRE: 'm³', GRAM: 'g', SECOND: 's', WATT: 'W', VOLT: 'V', AMPERE: 'A', KELVIN: 'K', DEGREE_CELSIUS: '°C', JOULE: 'J', NEWTON: 'N', PASCAL: 'Pa', HERTZ: 'Hz', LUMEN: 'lm', LUX: 'lx', RADIAN: 'rad', OHM: 'Ω' };
    function unitInfo(f, id) {
      var k = f.indexOf[id];
      if (k === undefined || k < 0) return null;
      var type = f.typeNames[f.types[k]];
      var a = argsOf(f, k);
      if (type === 'IFCSIUNIT') {
        var kind = a[1] && a[1].e; var prefix = a[2] && a[2].e; var name = a[3] && a[3].e;
        var p = prefix ? (PREFIX[prefix] || 1) : 1;
        var factor = name === 'SQUARE_METRE' ? p * p : (name === 'CUBIC_METRE' ? p * p * p : p);
        if (name === 'GRAM') factor = p / 1000;
        var shortP = prefix ? (PREFIX_SHORT[prefix] || '') : '';
        return { kind: kind, factor: factor, label: shortP + (SI_NAME[name] || String(name || '').toLowerCase()) };
      }
      if (type === 'IFCCONVERSIONBASEDUNIT') {
        var base = a[3] && a[3].r ? argsOf(f, f.indexOf[a[3].r]) : null;
        var value = base && base[0] ? (base[0].v !== undefined ? base[0].v : base[0]) : 1;
        var inner = base && base[1] && base[1].r ? unitInfo(f, base[1].r) : null;
        return { kind: a[1] && a[1].e, factor: Number(value) * (inner ? inner.factor : 1), label: String(a[2] || '').toLowerCase() };
      }
      return null;
    }

    function plain(v) {
      if (v === null || v === undefined) return null;
      if (typeof v === 'object') {
        if (v.e !== undefined) return v.e === 'T' ? true : (v.e === 'F' ? false : (v.e === 'U' ? null : v.e));
        if (v.t !== undefined) return plain(v.v);
        if (Array.isArray(v)) return v.map(plain);
        if (v.r !== undefined) return null;
      }
      return v;
    }

    /**
     * The height of an object placement above the world's origin, in file units, along its IfcLocalPlacement chain (the parents'
     * rotations left aside, as for a storey); null without a placement or for one the reader cannot follow.
     */
    function placementZ(f, ref) {
      if (!ref || ref.r === undefined) return null;
      var z = 0;
      for (var depth = 0; ref && ref.r !== undefined && depth < 64; depth++) {
        var k = f.indexOf[ref.r];
        if (k === undefined || k < 0 || f.typeNames[f.types[k]] !== 'IFCLOCALPLACEMENT') return null;
        var a = argsOf(f, k);
        var axis = a[1] && a[1].r !== undefined ? f.indexOf[a[1].r] : -1;
        if (axis === undefined || axis < 0) return null;
        var loc = argsOf(f, axis)[0];
        var at = loc && loc.r !== undefined && f.indexOf[loc.r] >= 0 ? argsOf(f, f.indexOf[loc.r])[0] : null;
        z += Array.isArray(at) && typeof at[2] === 'number' ? at[2] : 0;
        ref = a[0];
      }
      return z;
    }

    /**
     * Where an object placement lies in the world, along its IfcLocalPlacement chain: its origin [x, y, z] and the angle of its X axis
     * from the world's X axis about Z, in radians, in file units. A tilt (an Axis other than Z up) is left aside, as for a storey.
     * Null without a placement or for one the reader cannot follow.
     */
    function placementFrame(f, ref) {
      if (!ref || ref.r === undefined) return null;
      var chain = [];
      for (var depth = 0; ref && ref.r !== undefined && depth < 64; depth++) {
        var k = f.indexOf[ref.r];
        if (k === undefined || k < 0 || f.typeNames[f.types[k]] !== 'IFCLOCALPLACEMENT') return null;
        var a = argsOf(f, k);
        var axis = a[1] && a[1].r !== undefined ? f.indexOf[a[1].r] : -1;
        if (axis === undefined || axis < 0) return null;
        var p = argsOf(f, axis);
        var at = p[0] && p[0].r !== undefined && f.indexOf[p[0].r] >= 0 ? argsOf(f, f.indexOf[p[0].r])[0] : null;
        var dir = p[2] && p[2].r !== undefined && f.indexOf[p[2].r] >= 0 ? argsOf(f, f.indexOf[p[2].r])[0] : null;
        chain.push({ x: Array.isArray(at) && typeof at[0] === 'number' ? at[0] : 0, y: Array.isArray(at) && typeof at[1] === 'number' ? at[1] : 0, z: Array.isArray(at) && typeof at[2] === 'number' ? at[2] : 0,
          angle: Array.isArray(dir) && typeof dir[0] === 'number' && typeof dir[1] === 'number' && (dir[0] || dir[1]) ? Math.atan2(dir[1], dir[0]) : 0 });
        ref = a[0];
      }
      // From the outermost placement in: each local origin turned by the angles of the placements around it.
      var x = 0; var y = 0; var z = 0; var angle = 0;
      for (var i = chain.length - 1; i >= 0; i--) {
        var c = chain[i]; var cos = Math.cos(angle); var sin = Math.sin(angle);
        x += cos * c.x - sin * c.y; y += sin * c.x + cos * c.y; z += c.z; angle += c.angle;
      }
      return { origin: [x, y, z], angle: angle };
    }

    /**
     * An object placement's full frame in the world along its IfcLocalPlacement chain: its origin and its three axes {o, x, y, z},
     * in file units, with its tilts and a Z axis turned down kept (a covering under a slab, a part laid in a sloping roof's plane,
     * which placementFrame's turn about Z alone would draw mirrored or too long in plan). `bent` says whether any placement of the
     * chain has an Axis other than straight up. Null without a placement or for one the reader cannot follow.
     * @returns {{o: number[], x: number[], y: number[], z: number[], bent: boolean}|null}
     */
    function placementMatrix(f, ref) {
      if (!ref || ref.r === undefined) return null;
      var vec = function (r) { var k = r && r.r !== undefined ? f.indexOf[r.r] : -1; var c = k !== undefined && k >= 0 ? argsOf(f, k)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
      var chain = []; var bent = false;
      for (var depth = 0; ref && ref.r !== undefined && depth < 64; depth++) {
        var k = f.indexOf[ref.r];
        if (k === undefined || k < 0 || f.typeNames[f.types[k]] !== 'IFCLOCALPLACEMENT') return null;
        var a = argsOf(f, k);
        var pk = a[1] && a[1].r !== undefined ? f.indexOf[a[1].r] : -1;
        if (pk === undefined || pk < 0) return null;
        var p = argsOf(f, pk); var two = f.typeNames[f.types[pk]] === 'IFCAXIS2PLACEMENT2D';
        var z = two ? [0, 0, 1] : unit(vec(p[1]) || [0, 0, 1]);
        var r = (two ? vec(p[1]) : vec(p[2])) || [1, 0, 0];
        if (!z) return null;
        if (Math.abs(z[0]) > 1e-9 || Math.abs(z[1]) > 1e-9 || z[2] < 0) bent = true;
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2];
        var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || unit(Math.abs(z[0]) < 0.9 ? [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]] : [-z[1] * z[0], 1 - z[1] * z[1], -z[1] * z[2]]);
        if (!x) return null;
        chain.push({ o: vec(p[0]) || [0, 0, 0], x: x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z: z });
        ref = a[0];
      }
      // From the outermost placement in: each local frame carried by the frames around it.
      var m = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
      var turn = function (v) { return [m.x[0] * v[0] + m.y[0] * v[1] + m.z[0] * v[2], m.x[1] * v[0] + m.y[1] * v[1] + m.z[1] * v[2], m.x[2] * v[0] + m.y[2] * v[1] + m.z[2] * v[2]]; };
      for (var i = chain.length - 1; i >= 0; i--) {
        var c = chain[i]; var o = turn(c.o);
        m = { o: [m.o[0] + o[0], m.o[1] + o[1], m.o[2] + o[2]], x: turn(c.x), y: turn(c.y), z: turn(c.z) };
      }
      m.bent = bent;
      return m;
    }

    /**
     * The name of the building (IfcBuilding, by IfcRelAggregates) each storey is in, by the storey's STEP id, when the file has more
     * than one building: then two buildings' storeys of one name are told apart as building/storey, as the modelling tools name
     * them (ui/bearbeta/model-tools storeyKey), from the whole file and not only from its start. Empty with one building or none.
     * @returns {Map<number, string>}
     */
    function storeyBuildingsOf(f, rooted) {
      var out = new Map();
      var buildings = rooted.of('IFCBUILDING');
      if (buildings.length < 2) return out;
      var named = new Map();
      buildings.forEach(function (k) { var n = argsOf(f, k)[2]; if (typeof n === 'string' && n) named.set(f.ids[k], n); });
      rooted.of('IFCRELAGGREGATES').forEach(function (k) {
        var a = argsOf(f, k); var from = a[4] && a[4].r !== undefined ? a[4].r : null;
        if (from === null || !named.has(from) || !Array.isArray(a[5])) return;
        a[5].forEach(function (v) { if (v && v.r !== undefined) out.set(v.r, named.get(from)); });
      });
      return out;
    }

    function summaryOf(f) {
      var rooted = rootedIndex(f);
      var homes = storeyBuildingsOf(f, rooted);
      var project = rooted.of('IFCPROJECT')[0];
      var site = rooted.of('IFCSITE')[0];
      // An IFC4X3 model of a road, bridge, railway or harbour has a facility in the building's place.
      var building = ['IFCBUILDING', 'IFCROAD', 'IFCBRIDGE', 'IFCRAILWAY', 'IFCMARINEFACILITY', 'IFCFACILITY']
        .map(function (n) { return rooted.of(n)[0]; }).filter(function (k) { return k !== undefined; })[0];
      var nameOf = function (k) { if (k === undefined) return ''; var a = argsOf(f, k); return a[2] || ''; };
      var facts = headerFacts(f);
      var guards = guardsOf(f);
      var counts = f.typeNames.map(function (n, i) { return { name: prettyType(n), count: f.typeCounts[i] - (guards.byType[i] || 0), raw: n, type: i }; })
        .filter(function (t) { return t.count > 0; }).sort(function (a, b) { return b.count - a.count; });
      // Building parts only, as the tables count them: rooted (IFC4X3's geometry, IfcAlignmentHorizontalSegment or
      // IfcPointByDistanceExpression, has names the name test does not know) and neither spatial structure nor rooms.
      var elementTypes = counts.filter(function (t) { return isProductName(t.raw) && rooted.byType.has(t.type) && !STRUCTURE.test(t.raw) && !ROOMS.test(t.raw); });
      var units = projectUnits(f, rooted.of);
      var storeys = rooted.of('IFCBUILDINGSTOREY').map(function (k) {
        var a = argsOf(f, k);
        var z = typeof a[9] === 'number' ? a[9] : placementZ(f, a[5]);  // IFC4.3 deprecates Elevation: then the placement says it
        // The storey's plane in the world, in metres: the drawing tools put a click in it (create_wall's start and end).
        var frame = placementFrame(f, a[5]);
        var m = units.factors.LENGTHUNIT;
        var round = function (v) { return Math.round(v * m * 1e6) / 1e6; };
        var out = { id: f.ids[k], name: a[2] || '', elevation: typeof z === 'number' ? Math.round(z * units.factors.LENGTHUNIT * 1e6) / 1e6 : null,
          frame: frame ? { origin: [round(frame.origin[0]), round(frame.origin[1]), round(frame.origin[2])], angle: Math.round(frame.angle * 1e9) / 1e9 } : null };
        if (homes.has(f.ids[k])) out.building = homes.get(f.ids[k]);
        return out;
      });
      storeys.sort(function (a, b) { return (a.elevation === null ? 0 : a.elevation) - (b.elevation === null ? 0 : b.elevation); });
      return {
        format: 'ifc', schema: facts.schema, timestamp: facts.timestamp, application: facts.application || facts.preprocessor, project: nameOf(project), site: nameOf(site), building: nameOf(building),
        // For BCF's header: the IfcProject's GlobalId and the name the file gives itself in FILE_NAME.
        projectGuid: project === undefined ? '' : String(argsOf(f, project)[0] || ''), headerName: facts.name,
        // maxId: the highest STEP id the file has had (its own highest and its guards'), which data/model keeps for the dataset so
        // that no id is given twice (ifcmerge). The guards are no part of the model and are left out of the counts.
        units: units.names, entities: f.count - guards.count, maxId: Math.max(f.indexOf.length - 1, guards.high), types: counts.map(function (t) { return { name: t.name, count: t.count }; }).slice(0, 400),
        elementTypes: elementTypes.map(function (t) { return { name: t.name, count: t.count }; }), storeys: storeys, parties: partiesOf(f), groups: groupsOf(f),
      };
    }

    /**
     * The file's STEP id guards (decision F70 d; python/dataspatium.py `_ifc_hold_ids`): IfcDocumentReference named StepIdGuard
     * whose Identification (ItemReference in IFC2X3, attribute 2 in all three schemas) is the highest id the document has had.
     * Not rooted, and skipped where the documents are kept, so the tables never show one. {count, high: the highest protected id, at: the highest guard's own id,
     * byType: count per type index}.
     */
    function guardsOf(f) {
      var out = { count: 0, high: 0, at: 0, byType: {} };
      var types = {}; var any = false;
      f.typeNames.forEach(function (n, i) { if (n === 'IFCDOCUMENTREFERENCE') { types[i] = true; any = true; } });
      if (!any) return out;
      for (var k = 0; k < f.count; k++) {
        if (!types[f.types[k]]) continue;
        var a = argsOf(f, k);
        var n = typeof a[1] === 'string' && /^\s*\d+\s*$/.test(a[1]) ? Number(a[1]) : -1;
        if (a[2] !== 'StepIdGuard' || n < 0) continue;
        out.count++;
        out.byType[f.types[k]] = (out.byType[f.types[k]] || 0) + 1;
        if (n > out.high) out.high = n;
        if (f.ids[k] > out.at) out.at = f.ids[k];
      }
      return out;
    }

    /**
     * The model's parties (recommendation 8 of the study of the IFC and BCF guidelines): each IfcActor, not an occupant, that an
     * IfcRelAssignsToActor assigns the project, a site or a building to, the project's first. Per party the organisation's name, the
     * role (the assignment's ActingRole, else the organisation's first; IFC2X3's COMISSIONINGENGINEER read as IFC4 spells it) with
     * its own name for USERDEFINED, the actor's Name (the designation) and Description (whom to contact), and whether it names a
     * person other than the app's neutral user: never the person's name.
     */
    function partiesOf(f) {
      var at = function (v) { var id = v && v.r !== undefined ? v.r : null; var k = id === null ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var typeAt = function (k) { return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var str = function (v) { return typeof v === 'string' ? v.trim() : (v && v.t !== undefined && typeof v.v === 'string' ? v.v.trim() : ''); };
      var rel = f.typeNames.indexOf('IFCRELASSIGNSTOACTOR');
      if (rel < 0) return [];
      var ON = { IFCPROJECT: 'IfcProject', IFCBUILDING: 'IfcBuilding', IFCSITE: 'IfcSite' };
      var RANK = { IfcProject: 0, IfcBuilding: 1, IfcSite: 2 };
      var roleOf = function (k) {
        if (typeAt(k) !== 'IFCACTORROLE') return null;
        var r = argsOf(f, k); var role = r[0] && r[0].e ? r[0].e : '';
        return { role: role === 'COMISSIONINGENGINEER' ? 'COMMISSIONINGENGINEER' : role, userRole: str(r[1]) };
      };
      var named = function (k) {
        if (typeAt(k) !== 'IFCPERSON') return false;
        var p = argsOf(f, k); var names = [p[1], p[2]].concat(p[3] || [], p[4] || [], p[5] || []).map(str).filter(Boolean);
        return !((!str(p[0]) || str(p[0]) === 'user') && names.every(function (n) { return n === 'User'; }) && !(Array.isArray(p[7]) && p[7].length));
      };
      var out = [];
      for (var k = 0; k < f.count && out.length < 20; k++) {
        if (f.types[k] !== rel) continue;
        var a = argsOf(f, k);
        var on = '';
        (Array.isArray(a[4]) ? a[4] : []).forEach(function (x) { var n = ON[typeAt(at(x))]; if (n && (!on || RANK[n] < RANK[on])) on = n; });
        var actor = at(a[6]);
        if (!on || typeAt(actor) !== 'IFCACTOR') continue;
        var act = argsOf(f, actor); var who = at(act[5]); var org = -1; var person = false;
        if (typeAt(who) === 'IFCORGANIZATION') org = who;
        else if (typeAt(who) === 'IFCPERSONANDORGANIZATION') { var po = argsOf(f, who); org = at(po[1]); person = named(at(po[0])); }
        else person = named(who);
        var orgArgs = typeAt(org) === 'IFCORGANIZATION' ? argsOf(f, org) : null;
        var role = roleOf(at(a[7])) || (orgArgs && Array.isArray(orgArgs[3]) && orgArgs[3].length ? roleOf(at(orgArgs[3][0])) : null);
        out.push({ organization: orgArgs ? str(orgArgs[1]) : '', role: role ? role.role : '', userRole: role ? role.userRole : '', designation: str(act[2]), contact: str(act[3]), person: person, on: on });
      }
      // The project's parties first, then the building's and the site's, each in the file's order.
      return out.map(function (p, i) { return [p, i]; }).sort(function (x, y) { return RANK[x[0].on] - RANK[y[0].on] || x[1] - y[1]; }).map(function (x) { return x[0]; });
    }
    /**
     * The elements' systems and parties, for the model view's filters (PLAN 25 T1): each IfcSystem (IfcDistributionSystem,
     * IfcDistributionCircuit, IfcBuildingSystem, IfcBuiltSystem) that an IfcRelAssignsToGroup gives elements, by its Name, and each
     * IfcActor that an IfcRelAssignsToActor gives elements, by its organisation's name, else its Name (the designation), else its
     * role: never a person's name. {kind: 'system'|'party', name, ids: the elements' STEP ids}, at most 200 of each kind, sorted by
     * name; the same name twice is one group.
     */
    function groupsOf(f) {
      var at = function (v) { var id = v && v.r !== undefined ? v.r : null; var k = id === null ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var typeAt = function (k) { return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var str = function (v) { return typeof v === 'string' ? v.trim() : (v && v.t !== undefined && typeof v.v === 'string' ? v.v.trim() : ''); };
      var SYSTEMS = { IFCSYSTEM: 1, IFCDISTRIBUTIONSYSTEM: 1, IFCDISTRIBUTIONCIRCUIT: 1, IFCBUILDINGSYSTEM: 1, IFCBUILTSYSTEM: 1 };
      var NOT_ELEMENT = { IFCPROJECT: 1, IFCSITE: 1, IFCBUILDING: 1, IFCBUILDINGSTOREY: 1 };
      var found = { system: new Map(), party: new Map() };
      var add = function (kind, name, list) {
        if (!name) return;
        var ids = found[kind].get(name);
        if (!ids) { if (found[kind].size >= 200) return; ids = []; found[kind].set(name, ids); }
        (Array.isArray(list) ? list : []).forEach(function (x) { var k = at(x); if (k >= 0 && !NOT_ELEMENT[typeAt(k)] && ids.indexOf(f.ids[k]) < 0) ids.push(f.ids[k]); });
      };
      var partyName = function (actor) {
        var act = argsOf(f, actor); var who = at(act[5]); var org = -1;
        if (typeAt(who) === 'IFCORGANIZATION') org = who;
        else if (typeAt(who) === 'IFCPERSONANDORGANIZATION') org = at(argsOf(f, who)[1]);
        var orgName = typeAt(org) === 'IFCORGANIZATION' ? str(argsOf(f, org)[1]) : '';
        return orgName || str(act[2]);
      };
      var group = f.typeNames.indexOf('IFCRELASSIGNSTOGROUP'); var byFactor = f.typeNames.indexOf('IFCRELASSIGNSTOGROUPBYFACTOR'); var actor = f.typeNames.indexOf('IFCRELASSIGNSTOACTOR');
      if (group < 0 && byFactor < 0 && actor < 0) return [];
      for (var k = 0; k < f.count; k++) {
        var t = f.types[k];
        if (t !== group && t !== byFactor && t !== actor) continue;
        var a = argsOf(f, k);
        if (t === actor) {
          var who = at(a[6]);
          if (typeAt(who) !== 'IFCACTOR') continue;
          var role = at(a[7]); var roleName = typeAt(role) === 'IFCACTORROLE' ? (str(argsOf(f, role)[1]) || ((argsOf(f, role)[0] || {}).e || '')) : '';
          add('party', partyName(who) || roleName, a[4]);
        } else {
          var g = at(a[6]);
          if (SYSTEMS[typeAt(g)]) add('system', str(argsOf(f, g)[2]), a[4]);
        }
      }
      var out = [];
      ['system', 'party'].forEach(function (kind) {
        found[kind].forEach(function (ids, name) { if (ids.length) out.push({ kind: kind, name: name, ids: ids.sort(function (x, y) { return x - y; }) }); });
      });
      return out.sort(function (x, y) { return x.kind === y.kind ? x.name.localeCompare(y.name) : (x.kind === 'system' ? -1 : 1); });
    }
    function isProductName(n) { return !ROOT_NOT_PRODUCT.test(n) && !NOT_ELEMENT[n] && ROOTED_NAME.test(n); }
    /** Names that can only be geometry or resources: never products, so the summary's list stays clean. */
    var ROOTED_NAME = /^IFC(?!CARTESIAN|DIRECTION|AXIS|POLY|FACE|CLOSED|CONNECTED|SHAPE|PRODUCTDEFINITION|LOCALPLACEMENT|STYLED|PRESENTATION|SURFACE|COLOUR|CURVE|TRIMMED|CIRCLE|ELLIPSE|LINE|VECTOR|PLANE|EXTRUDED|REVOLVED|BOOLEAN|HALFSPACE|POLYGONAL|MAPPED|REPRESENTATION|CARTESIANTRANSFORMATION|ARBITRARY|RECTANGLE|PERSON|ORGANIZATION|APPLICATION|OWNERHISTORY|GEOMETRIC|UNIT|SIUNIT|DERIVEDUNIT|DIMENSIONAL|MEASURE|CONVERSION|MONETARY|PROPERTY|QUANTITY|MATERIAL|CLASSIFICATION|REL|BSPLINE|COMPOSITE|INDEXED|TESSELLATED|TRIANGULATED|ADVANCED|ORIENTED|EDGE|VERTEX|TEXT|FILL|DRAUGHTING|EXTERNALLY|LIBRARY|DOCUMENT|TELECOM|POSTAL|ACTOR|CALENDAR|LOCALTIME|COORDINATED|TIME|TABLE|APPROVAL|SECTION|ISHAPE|LSHAPE|TSHAPE|USHAPE|CSHAPE|ZSHAPE|DERIVED|CENTERLINE|PIXEL|BLOB|IMAGE|COMPLEX|PHYSICAL|VOIDING|PROJECTED)/;

    function rootedIndex(f) {
      var byType = new Map();
      var b = f.b;
      for (var k = 0; k < f.count; k++) {
        var as = f.starts[k];
        if (b[as + 1] === 39 && b[as + 24] === 39) {
          var t = f.types[k];
          var list = byType.get(t);
          if (!list) { list = []; byType.set(t, list); }
          list.push(k);
        }
      }
      var nameToType = new Map(f.typeNames.map(function (n, i) { return [n, i]; }));
      return {
        byType: byType,
        of: function (name) { var t = nameToType.get(name); return (t !== undefined && byType.get(t)) || []; },
      };
    }

    /** The tables of a model dataset. */
    function tablesOf(f, report) {
      var rooted = rootedIndex(f);
      var units = projectUnits(f, rooted.of);
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };

      // ---- relations ------------------------------------------------------------------------------------------
      var parent = new Map(); var contained = new Map(); var typeOf = new Map(); var defs = new Map(); var materialOf = new Map(); var classOf = new Map();
      function push(map, key, value) { var l = map.get(key); if (!l) { l = []; map.set(key, l); } l.push(value); }
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name.indexOf('IFCREL') !== 0) return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          if (name === 'IFCRELAGGREGATES' || name === 'IFCRELNESTS') { var from = ref(a[4]); refs(a[5]).forEach(function (x) { if (!parent.has(x)) parent.set(x, from); }); }
          else if (name === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') { var st = ref(a[5]); refs(a[4]).forEach(function (x) { contained.set(x, st); }); }
          else if (name === 'IFCRELVOIDSELEMENT') { if (!parent.has(ref(a[5]))) parent.set(ref(a[5]), ref(a[4])); }
          else if (name === 'IFCRELFILLSELEMENT') { if (!parent.has(ref(a[5]))) parent.set(ref(a[5]), ref(a[4])); }
          else if (name === 'IFCRELDEFINESBYTYPE') { var ty = ref(a[5]); refs(a[4]).forEach(function (x) { typeOf.set(x, ty); }); }
          else if (name === 'IFCRELDEFINESBYPROPERTIES') { var d = ref(a[5]); refs(a[4]).forEach(function (x) { push(defs, x, d); }); }
          else if (name === 'IFCRELASSOCIATESMATERIAL') { var m = ref(a[5]); refs(a[4]).forEach(function (x) { push(materialOf, x, m); }); }
          else if (name === 'IFCRELASSOCIATESCLASSIFICATION') { var c = ref(a[5]); refs(a[4]).forEach(function (x) { push(classOf, x, c); }); }
        }
      });

      // ---- materials, classifications -------------------------------------------------------------------------
      var materialCache = new Map();
      function materialNames(id, depth) {
        if (materialCache.has(id)) return materialCache.get(id);
        var out = [];
        var k = f.indexOf[id];
        if (k !== undefined && k >= 0 && (depth || 0) < 6) {
          var n = nameOfType(k); var a = argsOf(f, k);
          var each = function (list) { refs(list).forEach(function (x) { materialNames(x, (depth || 0) + 1).forEach(function (m) { if (out.indexOf(m) < 0) out.push(m); }); }); };
          if (n === 'IFCMATERIAL') { if (a[0]) out.push(String(a[0])); }
          else if (n === 'IFCMATERIALLIST') each(a[0]);
          else if (n === 'IFCMATERIALLAYERSET') each(a[0]);
          else if (n === 'IFCMATERIALLAYER' || n === 'IFCMATERIALLAYERWITHOFFSETS') each([a[0]]);
          else if (n === 'IFCMATERIALLAYERSETUSAGE' || n === 'IFCMATERIALPROFILESETUSAGE' || n === 'IFCMATERIALPROFILESETUSAGETAPERING') each([a[0]]);
          else if (n === 'IFCMATERIALCONSTITUENTSET') each(a[2]);
          else if (n === 'IFCMATERIALCONSTITUENT') each([a[2]]);
          else if (n === 'IFCMATERIALPROFILESET') each(a[2]);
          else if (n === 'IFCMATERIALPROFILE' || n === 'IFCMATERIALPROFILEWITHOFFSETS') each([a[2]]);
        }
        materialCache.set(id, out);
        return out;
      }
      function classificationText(id) {
        var k = f.indexOf[id];
        if (k === undefined || k < 0) return '';
        var a = argsOf(f, k); var n = nameOfType(k);
        if (n === 'IFCCLASSIFICATIONREFERENCE') { var code = a[1] || ''; var label = a[2] || ''; return code && label ? code + ' ' + label : String(code || label); }
        if (n === 'IFCCLASSIFICATION') return String(a[3] || '');
        return '';
      }

      // ---- property sets and quantities -----------------------------------------------------------------------
      var LENGTHISH = /^IFC(POSITIVE|NONNEGATIVE)?LENGTHMEASURE$/;
      function unitLabelOf(valueType, unitRef) {
        if (unitRef) { var info = unitInfo(f, unitRef); if (info) return info.label; }
        if (!valueType) return null;
        if (LENGTHISH.test(valueType)) return units.names.LENGTHUNIT;
        if (valueType === 'IFCAREAMEASURE') return units.names.AREAUNIT;
        if (valueType === 'IFCVOLUMEMEASURE') return units.names.VOLUMEUNIT;
        if (valueType === 'IFCMASSMEASURE') return units.names.MASSUNIT;
        return null;
      }
      function propertiesOf(k, prefix, out) {
        var n = nameOfType(k); var a = argsOf(f, k);
        var name = prefix + (a[0] || '');
        var add = function (value, valueType, unitRef) {
          var v = plain(value);
          if (v === null || v === undefined || v === '') { out.push([name, null, null, unitLabelOf(valueType, unitRef)]); return; }
          var text = Array.isArray(v) ? v.join(', ') : String(v);
          out.push([name, text, typeof v === 'number' ? v : null, unitLabelOf(valueType, unitRef)]);
        };
        if (n === 'IFCPROPERTYSINGLEVALUE') add(a[2], a[2] && a[2].t, ref(a[3]));
        else if (n === 'IFCPROPERTYENUMERATEDVALUE') add(a[2], null, null);
        else if (n === 'IFCPROPERTYLISTVALUE') add(a[2], null, ref(a[3]));
        else if (n === 'IFCPROPERTYBOUNDEDVALUE') { add(a[2] !== null && a[2] !== undefined ? a[2] : a[3], (a[2] && a[2].t) || (a[3] && a[3].t), ref(a[4])); }
        else if (n === 'IFCCOMPLEXPROPERTY') refs(a[3]).forEach(function (x) { var j = f.indexOf[x]; if (j >= 0) propertiesOf(j, name + ' / ', out); });
      }
      var SLAG = { IFCQUANTITYLENGTH: ['LENGTHUNIT', 'langd'], IFCQUANTITYAREA: ['AREAUNIT', 'area'], IFCQUANTITYVOLUME: ['VOLUMEUNIT', 'volym'], IFCQUANTITYWEIGHT: ['MASSUNIT', 'vikt'], IFCQUANTITYTIME: ['TIMEUNIT', 'tid'], IFCQUANTITYCOUNT: [null, 'antal'], IFCQUANTITYNUMBER: [null, 'antal'] };
      var SI_LABEL = { langd: 'm', area: 'm²', volym: 'm³', vikt: 'kg', tid: 's', antal: null };
      function quantitiesOf(k, prefix, out) {
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCPHYSICALCOMPLEXQUANTITY') { refs(a[2]).forEach(function (x) { var j = f.indexOf[x]; if (j >= 0) quantitiesOf(j, prefix + (a[0] || '') + ' / ', out); }); return; }
        var sl = SLAG[n];
        if (!sl) return;
        var value = plain(a[3]);
        if (typeof value !== 'number') return;
        var info = a[2] && a[2].r ? unitInfo(f, a[2].r) : null;
        var factor = info ? info.factor : (sl[0] ? units.factors[sl[0]] : 1);
        out.push([prefix + (a[0] || ''), value * factor, sl[1], SI_LABEL[sl[1]]]);
      }
      var setCache = new Map();
      function setOf(id) {
        if (setCache.has(id)) return setCache.get(id);
        var res = null;
        var k = f.indexOf[id];
        if (k !== undefined && k >= 0) {
          var n = nameOfType(k);
          var a = argsOf(f, k);
          if (n === 'IFCPROPERTYSET') { var props = []; refs(a[4]).forEach(function (x) { var j = f.indexOf[x]; if (j >= 0) propertiesOf(j, '', props); }); res = { kind: 'p', name: a[2] || '', rows: props }; }
          else if (n === 'IFCELEMENTQUANTITY') { var q = []; refs(a[5]).forEach(function (x) { var j = f.indexOf[x]; if (j >= 0) quantitiesOf(j, '', q); }); res = { kind: 'q', name: a[2] || '', rows: q }; }
        }
        setCache.set(id, res);
        return res;
      }

      // ---- elements -------------------------------------------------------------------------------------------
      function storeyOf(id) {
        var cur = id; var guard = 0;
        while (cur !== null && cur !== undefined && guard++ < 64) {
          var k = f.indexOf[cur];
          if (k !== undefined && k >= 0 && cur !== id) { var n = nameOfType(k); if (n === 'IFCBUILDINGSTOREY' || /PART(COMMON)?$/.test(n)) return argsOf(f, k)[2] || ''; }
          cur = contained.has(cur) ? contained.get(cur) : parent.get(cur);
        }
        return null;
      }
      var elements = []; var properties = []; var quantities = []; var storeyCounts = new Map(); var typeCounts = new Map();
      var done = 0;
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (ROOT_NOT_PRODUCT.test(name) || NOT_ELEMENT[name]) return;
        for (var i = 0; i < list.length; i++) {
          var k = list[i];
          var a = argsOf(f, k);
          var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
          if (!((a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape))) continue;
          var id = f.ids[k];
          var typeId = typeOf.has(id) ? typeOf.get(id) : null;
          var typeArgs = null;
          if (typeId !== null) { var tk = f.indexOf[typeId]; if (tk !== undefined && tk >= 0) typeArgs = argsOf(f, tk); }
          var storey = storeyOf(id);
          var mats = []; (materialOf.get(id) || (typeId !== null && materialOf.get(typeId)) || []).forEach(function (m) { materialNames(m).forEach(function (x) { if (mats.indexOf(x) < 0) mats.push(x); }); });
          var classes = (classOf.get(id) || (typeId !== null && classOf.get(typeId)) || []).map(classificationText).filter(Boolean);
          var pset = {}; var qset = {}; var hasP = false; var hasQ = false;
          var addSet = function (s, source) {
            if (!s) return;
            if (s.kind === 'p') {
              var into = pset[s.name] = pset[s.name] || {};
              for (var r = 0; r < s.rows.length; r++) { var row = s.rows[r]; if (source === 'typ' && into[row[0]] !== undefined) continue; into[row[0]] = row[2] !== null ? row[2] : row[1]; properties.push([id, s.name, row[0], row[1], row[2], row[3], source]); hasP = true; }
            } else {
              var q = qset[s.name] = qset[s.name] || {};
              for (var r2 = 0; r2 < s.rows.length; r2++) { var qr = s.rows[r2]; q[qr[0]] = qr[1]; quantities.push([id, s.name, qr[0], qr[1], qr[2], qr[3]]); hasQ = true; }
            }
          };
          (defs.get(id) || []).forEach(function (d) { addSet(setOf(d), 'objekt'); });
          if (typeId !== null && typeArgs) refs(typeArgs[5]).forEach(function (d) { addSet(setOf(d), 'typ'); });
          if (typeId !== null) (defs.get(typeId) || []).forEach(function (d) { addSet(setOf(d), 'typ'); });
          var pretty = prettyType(name);
          var category = STRUCTURE.test(name) ? 'struktur' : (ROOMS.test(name) ? 'rum' : 'byggdel');
          elements.push([id, a[0], pretty, category, a[2] || null, a[3] || null, typeof a[4] === 'string' ? a[4] : null, typeof a[7] === 'string' ? a[7] : null, storey, typeArgs ? (typeArgs[2] || null) : null, mats.length ? mats.join(', ') : null, classes.length ? classes.join(', ') : null, hasP ? JSON.stringify(pset) : null, hasQ ? JSON.stringify(qset) : null]);
          if (category === 'byggdel') { typeCounts.set(pretty, (typeCounts.get(pretty) || 0) + 1); if (storey !== null) storeyCounts.set(storey, (storeyCounts.get(storey) || 0) + 1); }
          if (++done % 5000 === 0) report(0.5 + 0.4 * Math.min(1, done / Math.max(1, f.count / 10)));
        }
      });
      elements.sort(function (x, y) { return x[0] - y[0]; });

      // ---- the non-geometric entities -------------------------------------------------------------------------
      var entities = []; var latin = new TextDecoder('latin1');
      for (var e = 0; e < f.count; e++) {
        var tn = f.typeNames[f.types[e]];
        var isRooted = f.b[f.starts[e] + 1] === 39 && f.b[f.starts[e] + 24] === 39;
        if (tn === 'IFCDOCUMENTREFERENCE' && argsOf(f, e)[2] === 'StepIdGuard') continue; // a STEP id guard is no part of the model (guardsOf)
        if (isRooted || KEPT.test(tn)) entities.push([f.ids[e], prettyType(tn), latin.decode(f.b.subarray(f.starts[e] + 1, Math.max(f.starts[e] + 1, f.ends[e] - 1)))]);
      }
      var summary = summaryOf(f);
      summary.elements = elements.filter(function (r) { return r[3] === 'byggdel'; }).length;
      summary.rows = elements.length;
      summary.rooms = elements.filter(function (r) { return r[3] === 'rum'; }).length;
      summary.properties = properties.length;
      summary.quantities = quantities.length;
      summary.elementTypes = Array.from(typeCounts.entries()).map(function (x) { return { name: x[0], count: x[1] }; }).sort(function (x, y) { return y.count - x.count || x.name.localeCompare(y.name); });
      summary.storeys.forEach(function (s) { s.count = storeyCounts.get(s.name) || 0; });
      return { summary: summary, elements: elements, properties: properties, quantities: quantities, entities: entities };
    }

    /**
     * What the climate declaration needs per element (analysis/climate), in metres and cubic metres: the PredefinedType of the
     * element and of its type, its materials (name, layer thickness, fraction, the item's and the material's category), the
     * overall height and width of a door or window, the volume of the Body when it is made of extrusions (profile area × depth,
     * through mapped items, and the first operand of a clipping), the element it is a part of, whether it has parts, how many
     * openings void it, and the element a door or window sits in.
     */
    function climateOf(f) {
      var rooted = rootedIndex(f);
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var num = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
      var text = function (v) { return typeof v === 'string' ? v : null; };
      /** The first enumeration from an attribute on: the PredefinedType (booleans and logicals are skipped). */
      var enumFrom = function (a, start) { for (var i = start; i < a.length; i++) { var v = a[i]; if (v && v.e !== undefined && v.e !== 'T' && v.e !== 'F' && v.e !== 'U') return v.e; } return null; };

      var elements = [];
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (ROOT_NOT_PRODUCT.test(name) || NOT_ELEMENT[name] || STRUCTURE.test(name) || ROOMS.test(name)) return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
          if ((a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape)) elements.push({ k: list[i], id: f.ids[list[i]], a: a, name: name });
        }
      });
      var isElement = new Set(elements.map(function (e) { return e.id; }));
      var typeOf = new Map(); var materialOf = new Map(); var parentOf = new Map(); var hasParts = new Set(); var voids = new Map();
      var openingHost = new Map(); var fills = new Map();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name !== 'IFCRELDEFINESBYTYPE' && name !== 'IFCRELASSOCIATESMATERIAL' && name !== 'IFCRELAGGREGATES' && name !== 'IFCRELVOIDSELEMENT' && name !== 'IFCRELFILLSELEMENT') return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          if (name === 'IFCRELDEFINESBYTYPE') { var ty = ref(a[5]); refs(a[4]).forEach(function (x) { typeOf.set(x, ty); }); }
          else if (name === 'IFCRELASSOCIATESMATERIAL') { var m = ref(a[5]); refs(a[4]).forEach(function (x) { if (!materialOf.has(x)) materialOf.set(x, m); }); }
          else if (name === 'IFCRELAGGREGATES') {
            var whole = ref(a[4]);
            if (!isElement.has(whole)) continue;
            refs(a[5]).forEach(function (x) { if (isElement.has(x)) { parentOf.set(x, whole); hasParts.add(whole); } });
          } else if (name === 'IFCRELVOIDSELEMENT') { var host = ref(a[4]); voids.set(host, (voids.get(host) || 0) + 1); openingHost.set(ref(a[5]), host); }
          else fills.set(ref(a[5]), ref(a[4]));
        }
      });

      /** A material's name and its own category (IfcMaterial.Category in IFC4: concrete, steel, wood, glass, gypsum …). */
      function materialOfRef(id) { var k = at(id); if (k < 0 || nameOfType(k) !== 'IFCMATERIAL') return ['', null]; var a = argsOf(f, k); return [String(a[0] || ''), text(a[2])]; }
      function materialSet(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 6) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var each = function (list, fn) { return refs(list).map(function (x) { var j = at(x); return j < 0 ? null : fn(argsOf(f, j)); }).filter(Boolean); };
        // Every item: [name, thickness m, fraction, the item's category (layer, profile, constituent), the material's own category,
        // the IfcMaterial's id (for its properties in materialProps)].
        var item = function (matRef, thickness, fraction, category) { var m = materialOfRef(matRef); return [m[0], thickness, fraction, category, m[1], at(matRef) >= 0 ? matRef : null]; };
        if (n === 'IFCMATERIAL') return { kind: 'single', items: [[String(a[0] || ''), null, null, null, text(a[2]), id]] };
        if (n === 'IFCMATERIALLAYERSETUSAGE' || n === 'IFCMATERIALPROFILESETUSAGE' || n === 'IFCMATERIALPROFILESETUSAGETAPERING') return materialSet(ref(a[0]), depth + 1);
        if (n === 'IFCMATERIALLAYERSET') return { kind: 'layers', items: each(a[0], function (la) { var th = num(la[1]); return item(ref(la[0]), th === null ? null : th * L, null, text(la[5])); }) };
        if (n === 'IFCMATERIALPROFILESET') return { kind: 'profiles', items: each(a[2], function (pa) { return item(ref(pa[2]), null, null, text(pa[5])); }) };
        if (n === 'IFCMATERIALCONSTITUENTSET') return { kind: 'constituents', items: each(a[2], function (ca) { return item(ref(ca[2]), null, num(ca[3]), text(ca[4])); }) };
        if (n === 'IFCMATERIALLIST') return { kind: 'list', items: refs(a[0]).map(function (x) { return item(x, null, null, null); }) };
        return null;
      }

      // ---- the volume of a Body made of extrusions ----------------------------------------------------------------
      function pointsArea(pts) {
        if (pts.length < 3 || pts.some(function (p) { return !p; })) return null;
        var s = 0;
        for (var i = 0; i < pts.length; i++) { var p = pts[i]; var q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; }
        return Math.abs(s) / 2;
      }
      var xy = function (c) { return Array.isArray(c) && c.length >= 2 ? [Number(c[0]) || 0, Number(c[1]) || 0] : null; };
      function curveArea(id) {
        var k = at(id);
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCPOLYLINE') return pointsArea(refs(a[0]).map(function (x) { var j = at(x); return j < 0 ? null : xy(argsOf(f, j)[0]); }));
        if (n === 'IFCINDEXEDPOLYCURVE') {
          var lk = at(ref(a[0]));
          var coords = lk >= 0 ? argsOf(f, lk)[0] : null;
          if (!Array.isArray(coords)) return null;
          var order = [];
          if (Array.isArray(a[1]) && a[1].length) {
            for (var s = 0; s < a[1].length; s++) {
              var seg = a[1][s];
              // An arc would need its curve; only straight segments are counted.
              if (!seg || seg.t !== 'IFCLINEINDEX') return null;
              var idx = Array.isArray(seg.v) ? seg.v : [seg.v];
              for (var i = 0; i < idx.length; i++) if (!order.length || order[order.length - 1] !== idx[i]) order.push(idx[i]);
            }
          } else for (var c = 0; c < coords.length; c++) order.push(c + 1);
          return pointsArea(order.map(function (i) { return xy(coords[Number(i) - 1]); }));
        }
        return null;
      }
      function profileArea(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 4) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var x = function (i) { return num(a[i]); };
        var all = function (list) { return list.every(function (v) { return v !== null; }); };
        if (n === 'IFCRECTANGLEPROFILEDEF') return all([x(3), x(4)]) ? x(3) * x(4) : null;
        if (n === 'IFCROUNDEDRECTANGLEPROFILEDEF') return all([x(3), x(4)]) ? x(3) * x(4) - (4 - Math.PI) * Math.pow(x(5) || 0, 2) : null;
        if (n === 'IFCRECTANGLEHOLLOWPROFILEDEF') return all([x(3), x(4), x(5)]) ? x(3) * x(4) - Math.max(0, x(3) - 2 * x(5)) * Math.max(0, x(4) - 2 * x(5)) : null;
        if (n === 'IFCCIRCLEPROFILEDEF') return x(3) !== null ? Math.PI * x(3) * x(3) : null;
        if (n === 'IFCCIRCLEHOLLOWPROFILEDEF') return all([x(3), x(4)]) ? Math.PI * (x(3) * x(3) - Math.pow(Math.max(0, x(3) - x(4)), 2)) : null;
        if (n === 'IFCELLIPSEPROFILEDEF') return all([x(3), x(4)]) ? Math.PI * x(3) * x(4) : null;
        if (n === 'IFCISHAPEPROFILEDEF') return all([x(3), x(4), x(5), x(6)]) ? 2 * x(3) * x(6) + (x(4) - 2 * x(6)) * x(5) : null;
        if (n === 'IFCARBITRARYCLOSEDPROFILEDEF') return curveArea(ref(a[2]));
        if (n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
          var outer = curveArea(ref(a[2]));
          if (outer === null) return null;
          var inner = refs(a[3]).map(curveArea);
          return inner.some(function (v) { return v === null; }) ? null : Math.max(0, outer - inner.reduce(function (sum, v) { return sum + v; }, 0));
        }
        if (n === 'IFCDERIVEDPROFILEDEF') {
          var parent = profileArea(ref(a[2]), depth + 1);
          var ok = at(ref(a[3]));
          var oa = ok >= 0 ? argsOf(f, ok) : [];
          var s1 = num(oa[3]); s1 = s1 === null ? 1 : s1;
          var s2 = nameOfType(ok) === 'IFCCARTESIANTRANSFORMATIONOPERATOR2DNONUNIFORM' && num(oa[4]) !== null ? num(oa[4]) : s1;
          return parent === null ? null : parent * s1 * s2;
        }
        return null;
      }
      function solidVolume(id, depth, flags) {
        var k = at(id);
        if (k < 0 || depth > 8) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCEXTRUDEDAREASOLID') {
          var area = profileArea(ref(a[0]), 0); var d = num(a[3]); var dk = at(ref(a[2]));
          var dir = dk >= 0 ? argsOf(f, dk)[0] : null;
          if (area === null || d === null || !Array.isArray(dir)) return null;
          var len = Math.sqrt(dir.reduce(function (sum, v) { return sum + (Number(v) || 0) * (Number(v) || 0); }, 0));
          // The profile lies in the placement's XY plane: only the part of the direction along Z adds volume.
          return len ? area * d * Math.abs((Number(dir[2]) || 0) / len) : null;
        }
        if (n === 'IFCBOOLEANCLIPPINGRESULT' || (n === 'IFCBOOLEANRESULT' && a[0] && a[0].e === 'DIFFERENCE')) { flags.clipped = true; return solidVolume(ref(a[1]), depth + 1, flags); }
        if (n === 'IFCMAPPEDITEM') {
          var mk = at(ref(a[0]));
          var v = mk >= 0 ? representationVolume(ref(argsOf(f, mk)[1]), depth + 1, flags) : null;
          if (v === null) return null;
          var tk = at(ref(a[1]));
          if (tk < 0) return v;
          var ta = argsOf(f, tk); var s = num(ta[3]); s = s === null ? 1 : s;
          if (nameOfType(tk) === 'IFCCARTESIANTRANSFORMATIONOPERATOR3DNONUNIFORM') return v * s * (num(ta[5]) === null ? s : num(ta[5])) * (num(ta[6]) === null ? s : num(ta[6]));
          return v * s * s * s;
        }
        return null;
      }
      function representationVolume(id, depth, flags) {
        var k = at(id);
        var items = k >= 0 ? refs(argsOf(f, k)[3]) : [];
        if (!items.length) return null;
        var sum = 0;
        for (var i = 0; i < items.length; i++) { var v = solidVolume(items[i], depth, flags); if (v === null) return null; sum += v; }
        return sum;
      }
      function bodyOf(shape) {
        var k = at(shape);
        var reps = k >= 0 ? refs(argsOf(f, k)[2]) : [];
        var info = reps.map(function (r) { var j = at(r); var a = j >= 0 ? argsOf(f, j) : []; return { id: r, ident: String(a[1] || ''), kind: String(a[2] || '') }; });
        var body = info.filter(function (r) { return /^body$/i.test(r.ident); });
        if (!body.length) body = info.filter(function (r) { return !r.ident && /^(SweptSolid|Clipping|MappedRepresentation|CSG)$/i.test(r.kind); });
        return body.map(function (r) { return r.id; });
      }

      var out = [];
      for (var e = 0; e < elements.length; e++) {
        var el = elements[e]; var a = el.a;
        var typeId = typeOf.has(el.id) ? typeOf.get(el.id) : null;
        var tk = at(typeId);
        var typePredefined = tk >= 0 ? enumFrom(argsOf(f, tk), 9) : null;
        var mat = materialOf.has(el.id) ? materialSet(materialOf.get(el.id), 0) : null;
        if (!mat && typeId !== null && materialOf.has(typeId)) mat = materialSet(materialOf.get(typeId), 0);
        var overall = null;
        if (/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/.test(el.name)) { var h = num(a[8]); var w = num(a[9]); if (h !== null && w !== null) overall = [h * L, w * L]; }
        var geometry = 'none'; var volume = null; var flags = { clipped: false };
        var body = a[6] && a[6].r !== undefined ? bodyOf(a[6].r) : [];
        if (body.length) {
          var total = 0;
          for (var b = 0; b < body.length && total !== null; b++) { var v = representationVolume(body[b], 0, flags); total = v === null ? null : total + v; }
          geometry = total === null ? 'other' : 'extrusion';
          volume = total === null ? null : total * L * L * L;
        }
        // A door or a window fills an opening that voids its host, usually a wall.
        var opening = fills.has(el.id) ? fills.get(el.id) : null;
        var hostId = opening !== null && openingHost.has(opening) ? openingHost.get(opening) : null;
        out.push([el.id, enumFrom(a, 8), typePredefined, mat, overall, volume, flags.clipped, geometry, parentOf.has(el.id) ? parentOf.get(el.id) : null, hasParts.has(el.id), voids.get(el.id) || 0, hostId]);
      }
      return { elements: out, materialProps: materialPropsOf(f) };
    }

    /**
     * Every storey's plan (the plan view, viz/ol-storey): the axes of the elements that have one (their 'Axis' representation) and
     * the outlines in plan of the elements and spaces (their 'FootPrint', else the profile of a body extruded straight up, or the
     * hull of one extruded sideways, also through an IfcMappedItem of their type's shape), in metres in the storey's plane (its
     * origin and the angle of its X axis, as summaryOf's frame), a wall's with the `top` of its body above the storey. A curve the
     * reader cannot follow (an arc of a circle, a B-spline, a tilted placement) is counted per type, never guessed.
     */
    function planOf(f) {
      var rooted = rootedIndex(f);
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var num = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
      var tidy = function (v) { return Math.round(v * 1e6) / 1e6; };

      var contained = new Map(); var parent = new Map(); var typeOf = new Map();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name === 'IFCRELDEFINESBYTYPE') { list.forEach(function (k) { var ta = argsOf(f, k); var ty = ref(ta[5]); refs(ta[4]).forEach(function (x) { typeOf.set(x, ty); }); }); return; }
        if (name !== 'IFCRELCONTAINEDINSPATIALSTRUCTURE' && name !== 'IFCRELAGGREGATES') return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          if (name === 'IFCRELAGGREGATES') { var from = ref(a[4]); refs(a[5]).forEach(function (x) { if (!parent.has(x)) parent.set(x, from); }); }
          else { var st = ref(a[5]); refs(a[4]).forEach(function (x) { contained.set(x, st); }); }
        }
      });
      var storeys = new Map();
      var homes = storeyBuildingsOf(f, rooted);
      rooted.of('IFCBUILDINGSTOREY').forEach(function (k) {
        var a = argsOf(f, k);
        var z = typeof a[9] === 'number' ? a[9] : placementZ(f, a[5]);
        var fr = placementFrame(f, a[5]) || { origin: [0, 0, typeof z === 'number' ? z : 0], angle: 0 };
        storeys.set(f.ids[k], Object.assign({ id: f.ids[k], name: a[2] || '', elevation: typeof z === 'number' ? tidy(z * L) : null,
          frame: { origin: [tidy(fr.origin[0] * L), tidy(fr.origin[1] * L), tidy(fr.origin[2] * L)], angle: Math.round(fr.angle * 1e9) / 1e9 },
          own: fr, axes: [], outlines: [], grids: [], fills: [], unread: {} }, homes.has(f.ids[k]) ? { building: homes.get(f.ids[k]) } : {}));
      });
      function storeyOf(id) {
        var cur = id;
        for (var guard = 0; cur !== null && cur !== undefined && guard < 64; guard++) {
          if (cur !== id && storeys.has(cur)) return storeys.get(cur);
          cur = contained.has(cur) ? contained.get(cur) : parent.get(cur);
        }
        return null;
      }

      // ---- curves and placements in a plane, in file units ------------------------------------------------------
      var xy = function (id) { var k = at(id); var c = k >= 0 ? argsOf(f, k)[0] : null; return Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1]] : null; };
      /** The points of a curve in its own plane; null for a curve the reader does not follow. */
      function curvePoints(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 8) return null;
        var n = nameOfType(k); var a = argsOf(f, k); var pts; var i;
        if (n === 'IFCPOLYLINE') { pts = refs(a[0]).map(xy); return pts.length >= 2 && pts.every(function (p) { return p; }) ? pts : null; }
        if (n === 'IFCINDEXEDPOLYCURVE') {
          var lk = at(ref(a[0]));
          var coords = lk >= 0 ? argsOf(f, lk)[0] : null;
          if (!Array.isArray(coords)) return null;
          var order = [];
          if (Array.isArray(a[1]) && a[1].length) {
            for (var s = 0; s < a[1].length; s++) {
              var seg = a[1][s];
              // An arc's three points stand in for it: the plan shows where it runs, and its ends are exact.
              if (!seg || (seg.t !== 'IFCLINEINDEX' && seg.t !== 'IFCARCINDEX')) return null;
              var idx = Array.isArray(seg.v) ? seg.v : [seg.v];
              for (i = 0; i < idx.length; i++) if (!order.length || order[order.length - 1] !== idx[i]) order.push(idx[i]);
            }
          } else for (i = 0; i < coords.length; i++) order.push(i + 1);
          pts = order.map(function (j) { var c = coords[Number(j) - 1]; return Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1]] : null; });
          return pts.length >= 2 && pts.every(function (p) { return p; }) ? pts : null;
        }
        if (n === 'IFCTRIMMEDCURVE') {
          var bk = at(ref(a[0]));
          if (bk < 0 || nameOfType(bk) !== 'IFCLINE') return null;
          var la = argsOf(f, bk);
          var p0 = xy(ref(la[0])); var vk = at(ref(la[1]));
          if (!p0 || vk < 0) return null;
          var va = argsOf(f, vk); var dk = at(ref(va[0]));
          var o = dk >= 0 ? argsOf(f, dk)[0] : null;
          if (!Array.isArray(o) || typeof o[0] !== 'number' || typeof o[1] !== 'number') return null;
          var step = (num(va[1]) || 1) / (Math.hypot(o[0], o[1]) || 1);
          var trim = function (list) {
            if (!Array.isArray(list)) return null;
            for (var j = 0; j < list.length; j++) if (list[j] && list[j].r !== undefined) return xy(list[j].r);
            for (var m = 0; m < list.length; m++) { var u = num(list[m]); if (u !== null) return [p0[0] + u * step * o[0], p0[1] + u * step * o[1]]; }
            return null;
          };
          var ends = [trim(a[1]), trim(a[2])];
          if (!ends[0] || !ends[1]) return null;
          return a[3] && a[3].e === 'F' ? [ends[1], ends[0]] : ends;
        }
        if (n === 'IFCCOMPOSITECURVE') {
          pts = [];
          var segs = refs(a[0]);
          for (i = 0; i < segs.length; i++) {
            var sk = at(segs[i]);
            if (sk < 0) return null;
            var sa = argsOf(f, sk);
            var part = curvePoints(ref(sa[2]), depth + 1);
            if (!part) return null;
            if (sa[1] && sa[1].e === 'F') part = part.slice().reverse();
            for (var q = 0; q < part.length; q++) { var last = pts[pts.length - 1]; if (!last || last[0] !== part[q][0] || last[1] !== part[q][1]) pts.push(part[q]); }
          }
          return pts.length >= 2 ? pts : null;
        }
        return null;
      }
      /** An IfcAxis2Placement2D or 3D as a frame in its parent's plane; null for a tilted 3D one. */
      function placement(id) {
        if (id === null || id === undefined) return { x: 0, y: 0, angle: 0 };
        var k = at(id);
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var loc = xy(ref(a[0])) || [0, 0];
        var dirOf = function (r) { var j = at(r); var d = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(d) ? d : null; };
        if (n === 'IFCAXIS2PLACEMENT3D') {
          var axis = dirOf(ref(a[1]));
          if (axis && (Math.abs(axis[0] || 0) > 1e-9 || Math.abs(axis[1] || 0) > 1e-9)) return null;
          var rd = dirOf(ref(a[2]));
          return { x: loc[0], y: loc[1], angle: rd && (rd[0] || rd[1]) ? Math.atan2(rd[1] || 0, rd[0] || 0) : 0, flip: !!(axis && axis[2] < 0) };
        }
        if (n === 'IFCAXIS2PLACEMENT2D') { var r2 = dirOf(ref(a[1])); return { x: loc[0], y: loc[1], angle: r2 && (r2[0] || r2[1]) ? Math.atan2(r2[1] || 0, r2[0] || 0) : 0 }; }
        return null;
      }
      var apply = function (pl, p) { var c = Math.cos(pl.angle); var s = Math.sin(pl.angle); var y = pl.flip ? -p[1] : p[1]; return [pl.x + c * p[0] - s * y, pl.y + s * p[0] + c * y]; };
      /** A circle or an ellipse of half-axes rx and ry about the origin, as a ring of 24 corners. */
      var ellipse = function (rx, ry) { var out = []; for (var i = 0; i < 24; i++) out.push([rx * Math.cos(i * Math.PI / 12), ry * Math.sin(i * Math.PI / 12)]); return out; };
      /**
       * The rings of IFC's parameterized profiles about their centre (the bounding box's, as IFC places them), the outer first, then
       * the void of a tube; a fillet's or a lip's roundness is left out, as the plan needs only where the section runs. null for none.
       */
      function shapeRings(n, a) {
        var x = function (i) { return num(a[i]); };
        var all = function (list) { return list.every(function (v) { return v !== null && v > 0; }); };
        var box = function (w, h) { return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]; };
        if (n === 'IFCRECTANGLEPROFILEDEF' || n === 'IFCROUNDEDRECTANGLEPROFILEDEF') return all([x(3), x(4)]) ? [box(x(3), x(4))] : null;
        if (n === 'IFCRECTANGLEHOLLOWPROFILEDEF') return all([x(3), x(4), x(5)]) && x(3) > 2 * x(5) && x(4) > 2 * x(5) ? [box(x(3), x(4)), box(x(3) - 2 * x(5), x(4) - 2 * x(5))] : null;
        if (n === 'IFCCIRCLEPROFILEDEF') return all([x(3)]) ? [ellipse(x(3), x(3))] : null;
        if (n === 'IFCCIRCLEHOLLOWPROFILEDEF') return all([x(3), x(4)]) && x(3) > x(4) ? [ellipse(x(3), x(3)), ellipse(x(3) - x(4), x(3) - x(4))] : null;
        if (n === 'IFCELLIPSEPROFILEDEF') return all([x(3), x(4)]) ? [ellipse(x(3), x(4))] : null;
        var b; var d; var tw; var tf;
        if (n === 'IFCISHAPEPROFILEDEF' || n === 'IFCASYMMETRICISHAPEPROFILEDEF') {
          b = x(3); d = x(4); tw = x(5); tf = x(6);
          if (!all([b, d, tw, tf])) return null;
          return [[[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + tf], [tw / 2, -d / 2 + tf], [tw / 2, d / 2 - tf], [b / 2, d / 2 - tf], [b / 2, d / 2], [-b / 2, d / 2],
            [-b / 2, d / 2 - tf], [-tw / 2, d / 2 - tf], [-tw / 2, -d / 2 + tf], [-b / 2, -d / 2 + tf]]];
        }
        if (n === 'IFCTSHAPEPROFILEDEF') {
          d = x(3); b = x(4); tw = x(5); tf = x(6);
          if (!all([b, d, tw, tf])) return null;
          return [[[-tw / 2, -d / 2], [tw / 2, -d / 2], [tw / 2, d / 2 - tf], [b / 2, d / 2 - tf], [b / 2, d / 2], [-b / 2, d / 2], [-b / 2, d / 2 - tf], [-tw / 2, d / 2 - tf]]];
        }
        if (n === 'IFCLSHAPEPROFILEDEF') {
          d = x(3); b = x(4) === null ? d : x(4); tw = x(5);
          if (!all([b, d, tw])) return null;
          return [[[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + tw], [-b / 2 + tw, -d / 2 + tw], [-b / 2 + tw, d / 2], [-b / 2, d / 2]]];
        }
        if (n === 'IFCUSHAPEPROFILEDEF' || n === 'IFCCSHAPEPROFILEDEF') {
          d = x(3); b = x(4); tw = x(5); tf = n === 'IFCCSHAPEPROFILEDEF' ? x(5) : x(6);
          if (!all([b, d, tw, tf])) return null;
          return [[[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + tf], [-b / 2 + tw, -d / 2 + tf], [-b / 2 + tw, d / 2 - tf], [b / 2, d / 2 - tf], [b / 2, d / 2], [-b / 2, d / 2]]];
        }
        return null;
      }
      /** A profile's rings in its own plane: the outer first, then the voids. */
      function profileRings(id) {
        var k = at(id);
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var shaped = /^IFC.*PROFILEDEF$/.test(n) && n.indexOf('ARBITRARY') < 0 && n !== 'IFCDERIVEDPROFILEDEF' ? shapeRings(n, a) : null;
        if (shaped) {
          var pl = placement(ref(a[2]));
          return pl ? shaped.map(function (r) { return r.map(function (p) { return apply(pl, p); }); }) : null;
        }
        if (n === 'IFCARBITRARYCLOSEDPROFILEDEF' || n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
          var outer = curvePoints(ref(a[2]), 0);
          if (!outer) return null;
          var rings = [outer];
          if (n === 'IFCARBITRARYPROFILEDEFWITHVOIDS') refs(a[3]).forEach(function (c) { var r = curvePoints(c, 0); if (r) rings.push(r); });
          return rings;
        }
        return null;
      }
      /** The rings in plan of a solid extruded straight up or down (in the element's frame); null for any other. */
      function solidRings(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 4) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCBOOLEANCLIPPINGRESULT' || n === 'IFCBOOLEANRESULT') return solidRings(ref(a[1]), depth + 1);
        if (n !== 'IFCEXTRUDEDAREASOLID') return null;
        var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null;
        if (!Array.isArray(d) || Math.abs(d[0] || 0) > 1e-9 || Math.abs(d[1] || 0) > 1e-9) return null;
        var pl = placement(ref(a[1]));
        var rings = pl ? profileRings(ref(a[0])) : null;
        return rings ? rings.map(function (r) { return r.map(function (p) { return apply(pl, p); }); }) : null;
      }
      /** An IfcAxis2Placement3D as its origin and its three axes in its parent's space; null for any other. */
      function frame3(id) {
        if (id === null || id === undefined) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var k = at(id);
        if (k < 0 || nameOfType(k) !== 'IFCAXIS2PLACEMENT3D') return null;
        var a = argsOf(f, k);
        var v3 = function (r, fallback) { var j = at(r); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : fallback; };
        var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
        var z = unit(v3(ref(a[1]), [0, 0, 1]));
        var r = v3(ref(a[2]), [1, 0, 0]);
        if (!z) return null;
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2];
        var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || unit(Math.abs(z[0]) < 0.9 ? [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]] : [-z[1] * z[0], 1 - z[1] * z[1], -z[1] * z[2]]);
        if (!x) return null;
        return { o: v3(ref(a[0]), [0, 0, 0]), x: x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z: z };
      }
      /**
       * The outline in plan of a solid extruded in another direction than straight up or down (a covering along a wall, a beam lying):
       * the convex hull, seen from above, of its profile's corners at both ends of the extrusion; null for a solid it cannot read.
       */
      function solidHull(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 4) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCBOOLEANCLIPPINGRESULT' || n === 'IFCBOOLEANRESULT') return solidHull(ref(a[1]), depth + 1);
        if (n !== 'IFCEXTRUDEDAREASOLID') return null;
        var fr = frame3(ref(a[1]));
        var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null; var len = num(a[3]);
        var rings = fr && Array.isArray(d) && len !== null ? profileRings(ref(a[0])) : null;
        if (!rings || !rings[0]) return null;
        var dl = Math.hypot(Number(d[0]) || 0, Number(d[1]) || 0, Number(d[2]) || 0) || 1;
        var e = [0, 1].map(function (i) { return ((Number(d[0]) || 0) * fr.x[i] + (Number(d[1]) || 0) * fr.y[i] + (Number(d[2]) || 0) * fr.z[i]) / dl * len; });
        var pts = [];
        rings[0].forEach(function (p) {
          var px = fr.o[0] + p[0] * fr.x[0] + p[1] * fr.y[0]; var py = fr.o[1] + p[0] * fr.x[1] + p[1] * fr.y[1];
          pts.push([px, py], [px + e[0], py + e[1]]);
        });
        // Andrew's monotone chain: the hull counter-clockwise, closed on its first corner.
        pts.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
        var cross = function (o, p, q) { return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); };
        var half = function (list) { var out = []; list.forEach(function (p) { while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-12) out.pop(); out.push(p); }); out.pop(); return out; };
        var hull = half(pts).concat(half(pts.slice().reverse()));
        return hull.length >= 3 ? [hull.concat([hull[0]])] : null;
      }
      /**
       * The height of a body's top in the element's frame, in file units: the highest end of its solids extruded (a clipping's first
       * operand, uncut, as the core's wall body is); null when an item is of another kind. For a cladding's Överkant (#6).
       */
      function bodyTop(items) {
        var top = null;
        for (var i = 0; i < items.length; i++) {
          var k = at(items[i]);
          for (var g = 0; k >= 0 && g < 4 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(k)); g++) k = at(ref(argsOf(f, k)[1]));
          if (k < 0 || nameOfType(k) !== 'IFCEXTRUDEDAREASOLID') return null;
          var a = argsOf(f, k); var fr = frame3(ref(a[1])); var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null; var len = num(a[3]);
          if (!fr || !Array.isArray(d) || len === null) return null;
          var dl = Math.hypot(Number(d[0]) || 0, Number(d[1]) || 0, Number(d[2]) || 0) || 1;
          var dz = ((Number(d[0]) || 0) * fr.x[2] + (Number(d[1]) || 0) * fr.y[2] + (Number(d[2]) || 0) * fr.z[2]) / dl * len;
          var up = fr.o[2] + Math.max(0, dz);
          top = top === null ? up : Math.max(top, up);
        }
        return top;
      }
      /**
       * The rings in plan of a body's item: a solid (solidRings, else solidHull), or an IfcMappedItem (a type's shape, such as Typ ur
       * element leaves it) by its RepresentationMap's items, carried by its MappingOrigin and its MappingTarget (turned about Z only,
       * moved and scaled alike, mirrored when its Axis3 points down); null for an item it cannot read.
       */
      function itemRings(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 4) return null;
        if (nameOfType(k) !== 'IFCMAPPEDITEM') return solidRings(id, 0) || solidHull(id, 0);
        var a = argsOf(f, k);
        var mk = at(ref(a[0]));
        if (mk < 0) return null;
        var ma = argsOf(f, mk);
        var origin = placement(ref(ma[0]));
        var rk = at(ref(ma[1]));
        if (!origin || rk < 0) return null;
        var items = refs(argsOf(f, rk)[3]);
        var all = [];
        for (var i = 0; i < items.length; i++) { var got = itemRings(items[i], depth + 1); if (!got) return null; all = all.concat(got); }
        var target = { x: 0, y: 0, angle: 0, flip: false, scale: 1 };
        var tk = at(ref(a[1]));
        if (tk >= 0) {
          var ta = argsOf(f, tk);
          var v = function (r) { var j = at(r); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
          var x1 = v(ref(ta[0])); var y1 = v(ref(ta[1])); var z1 = v(ref(ta[4])); var o = xy(ref(ta[2])) || [0, 0];
          if (z1 && (Math.abs(z1[0]) > 1e-9 || Math.abs(z1[1]) > 1e-9)) return null;
          var sc = num(ta[3]);
          target = { x: o[0], y: o[1], angle: x1 && (x1[0] || x1[1]) ? Math.atan2(x1[1], x1[0]) : y1 && (y1[0] || y1[1]) ? Math.atan2(y1[1], y1[0]) - Math.PI / 2 : 0, flip: !!(z1 && z1[2] < 0), scale: sc === null ? 1 : sc };
        }
        return all.length ? all.map(function (r) { return r.map(function (p) { var q = apply(origin, p); return apply(target, [q[0] * target.scale, q[1] * target.scale]); }); }) : null;
      }

      // ---- the elements --------------------------------------------------------------------------------------
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (!isProductName(name) || STRUCTURE.test(name) || name === 'IFCGRID') return;  // a grid by its axes, below
        for (var i = 0; i < list.length; i++) {
          var k = list[i];
          var a = argsOf(f, k);
          var shape = at(ref(a[6]));
          if (shape < 0) continue;
          var st = storeyOf(f.ids[k]);
          if (!st) continue;
          var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
          // From the element's frame to the storey's plane, in metres.
          var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle); var c2 = Math.cos(st.own.angle); var s2 = Math.sin(st.own.angle);
          // A placement tilted or turned upside down (a covering under a slab, a part in a roof's plane) by its full frame, seen
          // from above, so that it is drawn neither mirrored nor too long; an upright one by its turn about Z, as before.
          var full = placementMatrix(f, a[5]);
          if (full && !full.bent) full = null;
          var toPlan = function (p) {
            var wx = full ? full.o[0] + full.x[0] * p[0] + full.y[0] * p[1] - st.own.origin[0] : own.origin[0] + c1 * p[0] - s1 * p[1] - st.own.origin[0];
            var wy = full ? full.o[1] + full.x[1] * p[0] + full.y[1] * p[1] - st.own.origin[1] : own.origin[1] + s1 * p[0] + c1 * p[1] - st.own.origin[1];
            return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
          };
          var axis = null; var rings = null; var from = ''; var bodies = [];
          var reps = refs(argsOf(f, shape)[2]);
          for (var r = 0; r < reps.length; r++) {
            var rk = at(reps[r]);
            if (rk < 0) continue;
            var ra = argsOf(f, rk); var ident = String(ra[1] || '');
            var items = refs(ra[3]);
            if (/^axis$/i.test(ident) && !axis) { for (var j = 0; j < items.length && !axis; j++) axis = curvePoints(items[j], 0); }
            else if (/^footprint$/i.test(ident) && !rings) {
              var found = [];
              items.forEach(function (it) {
                var ik = at(it);
                var set = ik >= 0 && /^IFCGEOMETRIC(CURVE)?SET$/.test(nameOfType(ik)) ? refs(argsOf(f, ik)[0]) : [it];
                set.forEach(function (c) { var p = curvePoints(c, 0); if (p && p.length >= 3) found.push(p); });
              });
              if (found.length) { rings = found; from = 'footprint'; }
            } else if (/^body$/i.test(ident)) bodies = bodies.concat(items);
          }
          if (!rings && bodies.length) {
            var all = [];
            // A solid extruded sideways (a cladding along its wall, a covering in a slab's tilted plane) by the hull of its two ends.
            for (var b = 0; b < bodies.length && all; b++) { var got = itemRings(bodies[b], 0); all = got ? all.concat(got) : null; }
            if (all && all.length) { rings = all; from = 'body'; }
          }
          var base = { id: f.ids[k], guid: String(a[0] || ''), type: prettyType(name), name: typeof a[2] === 'string' ? a[2] : '' };
          // The whole a part is aggregated in (an IfcElementAssembly, a roof, a stair), so that the plan can choose the whole from a
          // part; a storey or a building aggregating it is no whole.
          var wk = parent.has(base.id) ? at(parent.get(base.id)) : -1;
          var whole = wk >= 0 && !STRUCTURE.test(nameOfType(wk)) && !ROOMS.test(nameOfType(wk)) && isProductName(nameOfType(wk)) ? parent.get(base.id) : null;
          if (axis) st.axes.push(Object.assign({ id: base.id, guid: base.guid, type: base.type, name: base.name, pts: axis.map(toPlan) }, whole !== null ? { whole: whole } : {}));
          // A wall's top above the storey, where its body says it, so that Beklädnad's Överkant is checked before the preview (#6).
          var top = /^IFCWALL/.test(name) && bodies.length ? bodyTop(bodies) : null;
          if (rings) st.outlines.push(Object.assign({ id: base.id, guid: base.guid, type: base.type, name: base.name, from: from, rings: rings.map(function (ring) { return ring.map(toPlan); }) }, whole !== null ? { whole: whole } : {},
            top !== null ? { top: tidy((own.origin[2] + top - st.own.origin[2]) * L) } : {}));
          if (!axis && !rings) st.unread[base.type] = (st.unread[base.type] || 0) + 1;
          // A door or a window, for the drawings' symbols and tags (viz/model-sheets): its frame in the storey's plane (x across the
          // opening, a door opening toward +y), its overall width, its tag and a door's OperationType, its own (IFC4 on) or its type's.
          if (/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/.test(name)) {
            var o0 = toPlan([0, 0]); var o1 = toPlan([1 / L, 0]);
            var op = name.indexOf('DOOR') >= 0 && a[11] && a[11].e ? a[11].e : null;
            if (name.indexOf('DOOR') >= 0 && (!op || op === 'NOTDEFINED' || op === 'USERDEFINED')) {
              var tk = at(typeOf.get(f.ids[k]));
              var tv = tk < 0 ? null : nameOfType(tk) === 'IFCDOORSTYLE' ? argsOf(f, tk)[8] : nameOfType(tk) === 'IFCDOORTYPE' ? argsOf(f, tk)[10] : null;
              op = tv && tv.e ? tv.e : op;
            }
            var width = num(a[9]);
            st.fills.push({ id: base.id, guid: base.guid, type: base.type, name: base.name, tag: typeof a[7] === 'string' ? a[7] : '',
              width: width !== null && width > 0 ? tidy(width * L) : null, operation: op, origin: o0, angle: Math.round(Math.atan2(o1[1] - o0[1], o1[0] - o0[0]) * 1e9) / 1e9 });
          }
        }
      });
      // ---- the grids: an IfcGrid's axes (IfcGridAxis) by their tags, on the storey it stands on, or on every storey when it stands
      // on the building or the site; their curves are in the grid's frame.
      rooted.of('IFCGRID').forEach(function (k) {
        var a = argsOf(f, k);
        var st = storeyOf(f.ids[k]);
        var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        var lines = [];
        [a[7], a[8], a[9]].forEach(function (list) {
          refs(list).forEach(function (axisId) {
            var ak = at(axisId);
            if (ak < 0 || nameOfType(ak) !== 'IFCGRIDAXIS') return;
            var ax = argsOf(f, ak);
            var pts = curvePoints(ref(ax[1]), 0);
            if (pts) lines.push({ tag: typeof ax[0] === 'string' ? ax[0] : '', pts: [pts[0], pts[pts.length - 1]] });
          });
        });
        (st ? [st] : Array.from(storeys.values())).forEach(function (on) {
          var c2 = Math.cos(on.own.angle); var s2 = Math.sin(on.own.angle);
          var toPlan = function (p) {
            var wx = own.origin[0] + c1 * p[0] - s1 * p[1] - on.own.origin[0]; var wy = own.origin[1] + s1 * p[0] + c1 * p[1] - on.own.origin[1];
            return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
          };
          lines.forEach(function (g) { on.grids.push({ id: f.ids[k], tag: g.tag, pts: g.pts.map(toPlan) }); });
        });
      });
      var out = [];
      storeys.forEach(function (st) { out.push(Object.assign({ id: st.id, name: st.name, elevation: st.elevation, frame: st.frame, axes: st.axes, outlines: st.outlines, grids: st.grids, fills: st.fills, unread: st.unread }, st.building ? { building: st.building } : {})); });
      out.sort(function (x, y) { return (x.elevation === null ? 0 : x.elevation) - (y.elevation === null ? 0 : y.elevation); });
      return { storeys: out };
    }

    /**
     * The model's terrains (IfcGeographicElement TERRAIN; Modellera's Terräng from another model, K5): each one's triangles from the
     * items of its 'Body' that are an IfcTriangulatedFaceSet (an IfcTriangulatedIrregularNetwork too) or an IfcPolygonalFaceSet,
     * whose faces are fanned from their first corner and whose voids are left aside, in metres in the model's world along its
     * IfcLocalPlacement chain (turned about Z only, as a storey). An item of another kind (a mapped item, a B-rep) is counted in
     * `unread`, never guessed. Points and triangles are flat: [x, y, z, …] and [i, j, k, …] from 0.
     */
    function terrainOf(f) {
      var rooted = rootedIndex(f);
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var ints = function (v) { var x = plain(v); return Array.isArray(x) ? x.map(Number) : []; };
      var out = []; var unread = 0;
      rooted.of('IFCGEOGRAPHICELEMENT').forEach(function (k) {
        var a = argsOf(f, k);
        if (!a[8] || a[8].e !== 'TERRAIN') return;
        var fr = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        var cos = Math.cos(fr.angle); var sin = Math.sin(fr.angle);
        var points = []; var triangles = [];
        /** A face set's corners carried into the world, and its faces as triangles of their indices (from 1, through PnIndex). */
        var faceSet = function (id) {
          var j = at(id);
          if (j < 0) return false;
          var n = nameOfType(j); var s = argsOf(f, j);
          var tin = n === 'IFCTRIANGULATEDFACESET' || n === 'IFCTRIANGULATEDIRREGULARNETWORK';
          if (!tin && n !== 'IFCPOLYGONALFACESET') return false;
          var lk = at(ref(s[0]));
          var coords = lk >= 0 ? plain(argsOf(f, lk)[0]) : null;
          if (!Array.isArray(coords)) return false;
          var pn = ints(tin ? s[4] : s[3]);
          var base = points.length / 3;
          coords.forEach(function (c) {
            var x = Number(c[0]) || 0; var y = Number(c[1]) || 0; var z = Number(c[2]) || 0;
            points.push((fr.origin[0] + cos * x - sin * y) * L, (fr.origin[1] + sin * x + cos * y) * L, (fr.origin[2] + z) * L);
          });
          var index = function (i) { var p = pn.length ? pn[i - 1] : i; return Number.isInteger(p) && p >= 1 && p <= coords.length ? base + p - 1 : -1; };
          var fan = function (face) {
            var ids = face.map(index);
            for (var q = 1; q + 1 < ids.length; q++) if (ids[0] >= 0 && ids[q] >= 0 && ids[q + 1] >= 0) triangles.push(ids[0], ids[q], ids[q + 1]);
          };
          if (tin) (plain(s[3]) || []).forEach(function (t) { if (Array.isArray(t)) fan(t.map(Number)); });
          else refs(s[2]).forEach(function (fid) { var fk = at(fid); if (fk >= 0) fan(ints(argsOf(f, fk)[0])); });
          return true;
        };
        var shape = at(ref(a[6]));
        (shape >= 0 ? refs(argsOf(f, shape)[2]) : []).forEach(function (rid) {
          var rk = at(rid);
          if (rk < 0) return;
          var ra = argsOf(f, rk);
          if (ra[1] && ra[1] !== 'Body') return;
          refs(ra[3]).forEach(function (item) { if (!faceSet(item)) unread++; });
        });
        if (triangles.length) out.push({ id: f.ids[k], name: a[2] || null, points: points, triangles: triangles });
      });
      return { terrains: out, unread: unread };
    }

    /**
     * The properties of the materials, for the material inventory (analysis/inventory): IFC4's IfcMaterialProperties (such as
     * Pset_MaterialCommon with MassDensity), IFC2X3's IfcExtendedMaterialProperties, and the MassDensity of IFC2X3's
     * IfcGeneralMaterialProperties under Pset_MaterialCommon. One row per single or enumerated value: [material id, set, name, value].
     */
    function materialPropsOf(f) {
      var wanted = {};
      f.typeNames.forEach(function (n, i) { if (n === 'IFCMATERIALPROPERTIES' || n === 'IFCEXTENDEDMATERIALPROPERTIES' || n === 'IFCGENERALMATERIALPROPERTIES') wanted[i] = n; });
      var out = [];
      if (!Object.keys(wanted).length) return out;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var valueOf = function (k) {
        var n = f.typeNames[f.types[k]]; var a = argsOf(f, k);
        if (n !== 'IFCPROPERTYSINGLEVALUE' && n !== 'IFCPROPERTYENUMERATEDVALUE') return null;
        var v = plain(a[2]);
        return [String(a[0] || ''), Array.isArray(v) ? v.join(', ') : v];
      };
      for (var k = 0; k < f.count; k++) {
        var n = wanted[f.types[k]];
        if (!n) continue;
        var a = argsOf(f, k);
        if (n === 'IFCGENERALMATERIALPROPERTIES') { var d = plain(a[3]); if (ref(a[0]) !== null && typeof d === 'number') out.push([ref(a[0]), 'Pset_MaterialCommon', 'MassDensity', d]); continue; }
        var four = n === 'IFCMATERIALPROPERTIES';
        var material = ref(four ? a[3] : a[0]); var set = String((four ? a[0] : a[3]) || '');
        var list = four ? a[2] : a[1];
        if (material === null || !Array.isArray(list)) continue;
        for (var i = 0; i < list.length; i++) {
          var j = at(ref(list[i]));
          var pv = j >= 0 ? valueOf(j) : null;
          if (pv && pv[0] && pv[1] !== null && pv[1] !== undefined && pv[1] !== '') out.push([material, set, pv[0], pv[1]]);
        }
      }
      return out;
    }

    /**
     * What in the file can be personal data, for the review before sharing: the people (IfcPerson with names, identification and
     * addresses), the organisations' addresses (postal and telecom), the owner histories whose user is a person, the header's
     * author, organisation and authorisation, the occupants and the actors that name a person (not an actor that is an
     * organisation alone, such as a model's responsible party), and the strings in Name, Description and properties that
     * may hold an e-mail address or an identity number ('@' or eight digits; the page confirms them with the app's own detectors).
     * The app's own neutral owner (identification "user", family name "User", no address) is not a person.
     */
    function personalOf(f) {
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var str = function (v) { return typeof v === 'string' ? v.trim() : (v && v.t !== undefined && typeof v.v === 'string' ? v.v.trim() : ''); };
      var strs = function (v) { return Array.isArray(v) ? v.map(str).filter(Boolean) : (str(v) ? [str(v)] : []); };
      var typeAt = function (k) { return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var PLACEHOLDER = /^(none|unknown|undefined|not defined|not specified|nobody|n\/a|-|\?)$/i;
      var people = []; var orgs = []; var histories = []; var actors = []; var texts = []; var seenText = new Set();
      var PROPERTY = /^IFC(PROPERTYSINGLEVALUE|PROPERTYENUMERATEDVALUE|PROPERTYLISTVALUE|PROPERTYBOUNDEDVALUE|PROPERTYTABLEVALUE|COMPLEXPROPERTY)$/;
      var leaves = function (v, out) {
        if (typeof v === 'string') out.push(v);
        else if (Array.isArray(v)) v.forEach(function (x) { leaves(x, out); });
        else if (v && v.t !== undefined) leaves(v.v, out);
        return out;
      };
      var candidate = function (s) {
        if (typeof s !== 'string' || s.length < 6 || seenText.has(s) || texts.length >= 20000) return;
        var digits = 0;
        for (var i = 0; i < s.length && digits < 8; i++) { var c = s.charCodeAt(i); if (c >= 48 && c <= 57) digits++; }
        if (s.indexOf('@') < 0 && digits < 8) return;
        seenText.add(s); texts.push(s);
      };
      for (var k = 0; k < f.count; k++) {
        var tn = f.typeNames[f.types[k]];
        if (tn === 'IFCPERSON') people.push(k);
        else if (tn === 'IFCORGANIZATION') orgs.push(k);
        else if (tn === 'IFCOWNERHISTORY') histories.push(k);
        else if (tn === 'IFCACTOR' || tn === 'IFCOCCUPANT') actors.push(k);
        var rooted = f.b[f.starts[k] + 1] === 39 && f.b[f.starts[k] + 24] === 39;
        if (rooted) { var ra = argsOf(f, k); candidate(ra[2]); candidate(ra[3]); }
        else if (PROPERTY.test(tn)) leaves(argsOf(f, k), []).forEach(candidate);
      }
      /** The postal and telecom addresses of a person or organisation, as short words: e-mail, phone, street and town. */
      var addressWords = function (list) {
        var out = [];
        refs(list).forEach(function (x) {
          var j = at(x); var t = typeAt(j); if (j < 0) return;
          var a = argsOf(f, j);
          if (t === 'IFCTELECOMADDRESS') out.push.apply(out, strs(a[6]).concat(strs(a[3]), strs(a[4]), strs(a[5]), strs(a[7]), strs(a[8])));
          else if (t === 'IFCPOSTALADDRESS') out.push.apply(out, strs(a[4]).concat(strs(a[3]), strs(a[5]), strs(a[8]), strs(a[6])));
        });
        return out.filter(Boolean);
      };
      var personOf = function (j) {
        var a = argsOf(f, j);
        var names = strs(a[4]).concat(strs(a[2]), strs(a[3]), strs(a[1]), strs(a[5]));
        var ident = str(a[0]);
        var addresses = addressWords(a[7]);
        var neutral = (!ident || ident === 'user') && !addresses.length && names.every(function (n) { return n === 'User'; });
        return { id: f.ids[j], label: names.filter(function (n) { return n !== 'User' || ident !== 'user'; }).join(' ') || ident || ('#' + f.ids[j]), neutral: neutral, addresses: addresses };
      };
      var orgName = function (j) { var a = argsOf(f, j); return str(a[1]) || str(a[0]) || ('#' + f.ids[j]); };
      /** Who a reference names: a person, an organisation, or both (IfcPersonAndOrganization); null for the neutral owner. */
      var whoOf = function (id) {
        var j = at(id); var t = typeAt(j);
        if (t === 'IFCPERSON') { var p = personOf(j); return p.neutral ? null : p.label; }
        if (t === 'IFCORGANIZATION') return orgName(j);
        if (t === 'IFCPERSONANDORGANIZATION') {
          var a = argsOf(f, j); var pj = at(ref(a[0])); var oj = at(ref(a[1]));
          var person = pj >= 0 ? personOf(pj) : null;
          if (!person || person.neutral) return null;
          return person.label + (oj >= 0 ? ' (' + orgName(oj) + ')' : '');
        }
        return null;
      };
      var out = { persons: [], organizations: [], owner: { count: 0, users: [], applications: [] }, header: [], actors: [], texts: texts };
      people.forEach(function (j) { var p = personOf(j); if (!p.neutral) out.persons.push({ id: p.id, label: p.label }); });
      orgs.forEach(function (j) {
        var words = addressWords(argsOf(f, j)[4]);
        if (words.length) out.organizations.push({ id: f.ids[j], label: orgName(j) + ': ' + words.slice(0, 2).join(', '), addresses: refs(argsOf(f, j)[4]).length });
      });
      var users = new Set(); var apps = new Set();
      histories.forEach(function (j) {
        var a = argsOf(f, j);
        var who = [whoOf(ref(a[0])), whoOf(ref(a[5]))].filter(Boolean);
        if (!who.length) return;
        out.owner.count++;
        who.forEach(function (w) { users.add(w); });
        [ref(a[1]), ref(a[6])].forEach(function (x) { var aj = at(x); if (typeAt(aj) === 'IFCAPPLICATION') { var app = argsOf(f, aj); apps.add([str(app[2]), str(app[1])].filter(Boolean).join(' ')); } });
      });
      out.owner.users = Array.from(users); out.owner.applications = Array.from(apps).filter(Boolean);
      actors.forEach(function (j) {
        var a = argsOf(f, j);
        // An actor that is an organisation alone (a model's responsible party) names nobody; an occupant may be a tenant.
        var whoType = typeAt(at(ref(a[5])));
        if (typeAt(j) === 'IFCACTOR' && !((whoType === 'IFCPERSON' || whoType === 'IFCPERSONANDORGANIZATION') && whoOf(ref(a[5])) !== null)) return;
        out.actors.push({ id: f.ids[j], type: prettyType(typeAt(j)), label: [str(a[2]), whoOf(ref(a[5]))].filter(Boolean).join(': ') || ('#' + f.ids[j]) });
      });
      // The header's FILE_NAME: name, time stamp, (author), (organisation), preprocessor, originating system, authorisation.
      var h = f.header; var fn = h.search(/FILE_NAME\s*\(/);
      if (fn >= 0) {
        try {
          var fa = argsOf({ b: f.b, starts: [h.indexOf('(', fn)], ends: [h.length] }, 0);
          out.header = strs(fa[2]).concat(strs(fa[3]), strs(fa[6])).filter(function (s) { return !PLACEHOLDER.test(s); });
        } catch (_e) { out.header = []; }
      }
      return out;
    }

    /** The GlobalId an entity's record begins with (22 characters of IFC's alphabet in quotes), or ''. */
    function guidAt(f, k) {
      var b = f.b; var pos = f.starts[k] + 1; var end = f.ends[k];
      while (pos < end && b[pos] <= 32) pos++;
      if (b[pos] !== 39 || pos + 23 >= end || b[pos + 23] !== 39) return '';
      for (var i = pos + 1; i < pos + 23; i++) {
        var c = b[i];
        if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36)) return '';
      }
      return String.fromCharCode.apply(null, b.subarray(pos + 1, pos + 23));
    }

    /**
     * The file with a STEP id guard of `floor` (decision F70 d, the form python/dataspatium.py and Dataregium write) at the fresh id
     * floor + 1 before the ENDSEC of DATA, when the file's own highest id and its guards' are below `floor`; null when it needs none
     * or has no DATA section to close. Another program that opens it then numbers new instances above every id the model has had.
     * With `always` (decision F193 a, the file that goes to another program) the guard is written also when nothing was deleted, of
     * the highest of `floor`, the file's own highest id and its guards', unless the file already ends on a guard above them all: the
     * program then numbers above the guard and never gives an id again that it deleted itself and saved before opening the file anew.
     */
    function guardedOf(f, floor, always) {
      var guards = guardsOf(f);
      var own = f.indexOf.length - 1;
      var top = Math.max(own, guards.high);
      if (always) {
        if (guards.at === own && own >= floor && own > guards.high) return null;
        floor = Math.max(floor, top);
      } else if (!(floor > top)) return null;
      if (!(floor > 0) || f.dataEnd >= f.b.length || f.b[f.dataEnd] !== 69) return null;
      var old = /^IFC2X3/i.test(headerFacts(f).schema || '');
      var line = '#' + (floor + 1) + "=IFCDOCUMENTREFERENCE($,'" + floor + "','StepIdGuard'" + (old ? '' : ',$,$') + ');\n';
      var add = new Uint8Array(line.length);
      for (var i = 0; i < line.length; i++) add[i] = line.charCodeAt(i);
      var out = new Uint8Array(f.b.length + add.length);
      out.set(f.b.subarray(0, f.dataEnd), 0);
      out.set(add, f.dataEnd);
      out.set(f.b.subarray(f.dataEnd), f.dataEnd + add.length);
      return out;
    }

    /**
     * What a file that came back from another program does to the model's STEP ids, compared with the model's file (before) and the
     * highest id the model has had (`known`, its maxId): `floor` the highest id before (the most of known, the file's own and its
     * guards'), `reused` the new instances whose id is at or below it (an id the model has had, which ifcmerge would read as a change
     * of what was deleted; LD-63), `regid` the ids that kept their number but lost or changed the GlobalId they had, `guardLost`
     * whether the file no longer holds the history (its highest id and its guards' below the floor), and how many instances were
     * added and removed. At most 20 of each are listed, with the counts beside.
     */
    function idCheckOf(fb, fa, known) {
      var topBefore = Math.max(fb.indexOf.length - 1, guardsOf(fb).high);
      var floor = Math.max(known || 0, topBefore);
      var topAfter = Math.max(fa.indexOf.length - 1, guardsOf(fa).high);
      var out = { floor: floor, topAfter: topAfter, guardLost: topAfter < floor, added: 0, removed: 0, reused: [], reusedCount: 0, regid: [], regidCount: 0 };
      for (var k = 0; k < fa.count; k++) {
        var id = fa.ids[k];
        var j = id < fb.indexOf.length ? fb.indexOf[id] : -1;
        if (j < 0) {
          out.added++;
          if (id <= floor) { out.reusedCount++; if (out.reused.length < 20) out.reused.push({ id: id, type: prettyType(fa.typeNames[fa.types[k]]) }); }
          continue;
        }
        var was = guidAt(fb, j);
        if (!was) continue;
        var now = guidAt(fa, k);
        if (now !== was) { out.regidCount++; if (out.regid.length < 20) out.regid.push({ id: id, type: prettyType(fa.typeNames[fa.types[k]]), before: was, after: now }); }
      }
      for (var m = 0; m < fb.count; m++) { var old = fb.ids[m]; if (old >= fa.indexOf.length || fa.indexOf[old] < 0) out.removed++; }
      return out;
    }

    /**
     * The classification systems and classes of a file, for a library of classes (data/class-library): {systems: [{id, name,
     * edition, source, uri}], classes: [{id, code, name, uri, parent, system}]}, `parent` the id of the class above it (null under
     * the system) and `system` the id of the IfcClassification at the top of its chain. IFC4 and IFC4.3 hang a reference under
     * another (ReferencedSource), which gives the hierarchy; IFC2X3 hangs it under the system. A class without a code and a name, or
     * whose chain does not end in a named system, is left out, and a class under one left out hangs under the system.
     */
    function classesOf(f) {
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var systems = []; var isSystem = {}; var refs = []; var refOf = {};
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]];
        if (n === 'IFCCLASSIFICATION') {
          var a = argsOf(f, k);
          var sys = { id: f.ids[k], name: text(a[3]), edition: text(a[1]), source: text(a[0]), uri: text(a[5]) };
          if (sys.name) { systems.push(sys); isSystem[sys.id] = true; }
        } else if (n === 'IFCCLASSIFICATIONREFERENCE') {
          var b = argsOf(f, k);
          var r = { id: f.ids[k], code: text(b[1]), name: text(b[2]), uri: text(b[0]), parent: ref(b[3]) };
          refs.push(r); refOf[r.id] = r;
        }
      }
      var systemOf = function (r) {
        var seen = {};
        for (var at = r; at && !seen[at.id]; at = refOf[at.parent]) { seen[at.id] = true; if (isSystem[at.parent]) return at.parent; }
        return null;
      };
      var kept = {};
      refs.forEach(function (r) { if ((r.code || r.name) && systemOf(r) !== null) kept[r.id] = true; });
      var classes = [];
      refs.forEach(function (r) {
        if (!kept[r.id]) return;
        var up = r.parent;
        while (up !== null && refOf[up] && !kept[up]) up = refOf[up].parent;
        classes.push({ id: r.id, code: r.code, name: r.name, uri: r.uri, parent: up !== null && kept[up] ? up : null, system: systemOf(r) });
      });
      return { systems: systems, classes: classes };
    }

    /**
     * The types of an IFC file (every IfcTypeObject: IFC*TYPE but the relationships, and IFC2X3's door and window styles), for a
     * library of types: {types: [{guid, name, ifcClass, predefinedType, description, origin}]}, in the file's order. A type without
     * a GlobalId of 22 characters is left out. `origin` is the library a type was taken from (append_type, fas 4): {library, version}
     * from its IfcLibraryReference's IfcLibraryInformation (Name and Version), or the reference's Description for the library's name
     * (IFC 4.3's form, without a version), or in IFC2X3 the IfcLibraryInformation that lists the reference in its LibraryReference
     * (its fifth attribute; IFC4's sixth is a Description); null for a type of the file's own. For the pictures of the types
     * (data/type-shapes, F521 a) each type gives its STEP id (`step`), its RepresentationMaps (`maps`, STEP ids) and the layers of its
     * material layer set (`layers`, [{material, thickness}] in metres, outside first), and the file its `shape` facts: the schema,
     * the highest STEP id, the metres of a length unit and a Body context (STEP id or null).
     */
    function typesOf(f) {
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var out = []; var infos = {}; var refs = {}; var originOf = {}; var listedIn = {};
      var materialOf = {}; var context = null; var body = null;
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]];
        if (n === 'IFCRELASSOCIATESMATERIAL') {
          var rm = argsOf(f, k); var mat = ref(rm[5]);
          (Array.isArray(rm[4]) ? rm[4] : []).forEach(function (x) { var id = ref(x); if (id !== null && mat !== null) materialOf[id] = mat; });
          continue;
        }
        if (n === 'IFCGEOMETRICREPRESENTATIONCONTEXT') { if (context === null) context = f.ids[k]; continue; }
        if (n === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') { if (body === null && text(argsOf(f, k)[0]) === 'Body') body = f.ids[k]; continue; }
        if (n === 'IFCLIBRARYINFORMATION') {
          var li = argsOf(f, k); infos[f.ids[k]] = { name: text(li[0]), version: text(li[1]) };
          if (li.length === 5 && Array.isArray(li[4])) li[4].forEach(function (x) { var id = ref(x); if (id !== null) listedIn[id] = f.ids[k]; });
          continue;
        }
        if (n === 'IFCLIBRARYREFERENCE') { var lr = argsOf(f, k); refs[f.ids[k]] = { description: text(lr[3]), library: ref(lr[5]) }; continue; }
        if (n === 'IFCRELASSOCIATESLIBRARY') {
          var rl = argsOf(f, k);
          var to = ref(rl[5]);
          (Array.isArray(rl[4]) ? rl[4] : []).forEach(function (x) { var id = ref(x); if (id !== null && to !== null) originOf[id] = to; });
          continue;
        }
        if (!(/TYPE$/.test(n) && !/^IFCREL/.test(n)) && n !== 'IFCDOORSTYLE' && n !== 'IFCWINDOWSTYLE') continue;
        var a = argsOf(f, k);
        var guid = text(a[0]);
        if (!guid || guid.length !== 22) continue;
        var last = a.length > 9 ? a[9] : null;
        var maps = (Array.isArray(a[6]) ? a[6] : []).map(ref).filter(function (x) { return x !== null; });
        out.push({ guid: guid, name: text(a[2]), ifcClass: prettyType(n), predefinedType: last && last.e ? last.e : null, description: text(a[3]), id: f.ids[k], maps: maps });
      }
      var metres = projectUnits(f, rootedIndex(f).of).factors.LENGTHUNIT || 1;
      var entity = function (id) { var k = id === null || id === undefined ? undefined : f.indexOf[id]; return k === undefined || k < 0 ? null : { name: f.typeNames[f.types[k]], args: argsOf(f, k) }; };
      /** The layers of a type's material: an IfcMaterialLayerSet, or the set an IfcMaterialLayerSetUsage names. */
      var layersOf = function (id) {
        var e = entity(id);
        if (e && e.name === 'IFCMATERIALLAYERSETUSAGE') e = entity(ref(e.args[0]));
        if (!e || e.name !== 'IFCMATERIALLAYERSET' || !Array.isArray(e.args[0])) return [];
        return e.args[0].map(function (x) {
          var layer = entity(ref(x));
          if (!layer || layer.name !== 'IFCMATERIALLAYER') return null;
          var m = entity(ref(layer.args[0]));
          var thick = Number(plain(layer.args[1]));
          return Number.isFinite(thick) && thick > 0 ? { material: m && m.name === 'IFCMATERIAL' ? text(m.args[0]) : null, thickness: Math.round(thick * metres * 1e6) / 1e6 } : null;
        }).filter(Boolean).slice(0, 20);
      };
      /**
       * The profile a column or beam type carries (one IfcMaterialProfile in its IfcMaterialProfileSet), as create_element's shape
       * names it (rectangle, circle, i, l, u, t, rectangle_hollow, circle_hollow), so that Balk and Pelare take it (profile 'type').
       */
      var PROFILE_KINDS = { IFCRECTANGLEPROFILEDEF: 'rectangle', IFCCIRCLEPROFILEDEF: 'circle', IFCISHAPEPROFILEDEF: 'i', IFCLSHAPEPROFILEDEF: 'l', IFCUSHAPEPROFILEDEF: 'u',
        IFCTSHAPEPROFILEDEF: 't', IFCRECTANGLEHOLLOWPROFILEDEF: 'rectangle_hollow', IFCCIRCLEHOLLOWPROFILEDEF: 'circle_hollow' };
      var profileOf = function (id) {
        var e = entity(id);
        if (e && /^IFCMATERIALPROFILESETUSAGE/.test(e.name)) e = entity(ref(e.args[0]));
        if (!e || e.name !== 'IFCMATERIALPROFILESET' || !Array.isArray(e.args[2]) || e.args[2].length !== 1) return null;
        var mp = entity(ref(e.args[2][0]));
        var pd = mp && mp.name === 'IFCMATERIALPROFILE' ? entity(ref(mp.args[3])) : null;
        return pd ? PROFILE_KINDS[pd.name] || null : null;
      };
      out.forEach(function (x) {
        var r = refs[originOf[x.id]];
        var lib = r ? (r.library !== null ? r.library : listedIn[originOf[x.id]]) : undefined;
        var info = lib !== undefined && lib !== null ? infos[lib] : null;
        var library = (info && info.name) || (r && r.description) || null;
        x.origin = library ? { library: library, version: (info && info.version) || null } : null;
        x.layers = layersOf(materialOf[x.id]);
        var p = profileOf(materialOf[x.id]);
        if (p) x.profile = p;
        x.step = x.id;
        delete x.id;
      });
      var schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(f.header || '') || [])[1] || '';
      return { types: out, shape: { schema: schema.toUpperCase(), maxId: f.indexOf.length - 1, metres: metres, context: body !== null ? body : context } };
    }

    /**
     * The property set templates of a file's own (IfcPropertySetTemplate, IFC4 and later), for Egenskapsmallar under Modellera:
     * {templates: [{guid, name, description, templateType, applicable: ['IfcSpace', 'IfcDoor/GATE'], properties: [{name, description,
     * measure, values}]}]} by name, `applicable` ApplicableEntity split at its commas (empty when it has none), a property's `values`
     * its IfcPropertyEnumeration's (null for a single value). Only IfcSimplePropertyTemplate properties are listed.
     */
    function templatesOf(f) {
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var argsAt = function (id, type) { var k = id === null ? undefined : f.indexOf[id]; return k === undefined || k < 0 || f.typeNames[f.types[k]] !== type ? null : argsOf(f, k); };
      var out = [];
      for (var k = 0; k < f.count; k++) {
        if (f.typeNames[f.types[k]] !== 'IFCPROPERTYSETTEMPLATE') continue;
        var a = argsOf(f, k);
        var name = text(a[2]);
        if (!name) continue;
        var properties = (Array.isArray(a[6]) ? a[6] : []).map(function (x) {
          var p = argsAt(ref(x), 'IFCSIMPLEPROPERTYTEMPLATE');
          if (!p || !text(p[2])) return null;
          var e = argsAt(ref(p[7]), 'IFCPROPERTYENUMERATION');
          var values = e && Array.isArray(e[1]) ? e[1].map(function (v) { return v && typeof v === 'object' && v.t !== undefined ? String(v.v) : String(v); }) : null;
          return { name: text(p[2]), description: text(p[3]), measure: text(p[5]), values: values && values.length ? values : null };
        }).filter(Boolean);
        out.push({ guid: text(a[0]), name: name, description: text(a[3]), templateType: a[4] && a[4].e ? a[4].e : null,
          applicable: (text(a[5]) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean), properties: properties });
      }
      return { templates: out.sort(function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; }) };
    }

    /**
     * The model's structures for the Struktur view (data/model-structure, B-144), from one pass over the relationships: {schema,
     * nodes: {key: {c: class, n: name, g?: GlobalId, p?: PredefinedType, z?: a storey's elevation in metres, x?: 1 for a row of the
     * elements table, s?: 1 for the spatial structure, ref?: the STEP id a made-up node stands for}}, structures: {id: [[parent, child,
     * note?]]}, present: [{id, nodes, elements}]}. A key is a STEP id, or a string for a node IFC has no entity for: a property set's
     * name ('p:'), a material within a set ('m:') and a segment of an IEC 81346 function designation in an element's Tag ('f:').
     * IFC2X3's ports on IfcRelConnectsPortToElement, its classification and document and library references listed by their
     * information, and IFC4's sets of property sets are read as well as IFC4's and IFC4X3's forms.
     */
    function structuresOf(f) {
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refsIn = function (v, out) { out = out || []; if (Array.isArray(v)) v.forEach(function (x) { refsIn(x, out); }); else if (v && v.r !== undefined) out.push(v.r); else if (v && v.t !== undefined) refsIn(v.v, out); return out; };
      var kOf = function (id) { var k = id === null || typeof id !== 'number' ? undefined : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var typeAt = function (id) { var k = kOf(id); return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var argsCache = new Map();
      var argsAt = function (id) { if (argsCache.has(id)) return argsCache.get(id); var k = kOf(id); var a = k < 0 ? [] : argsOf(f, k); argsCache.set(id, a); return a; };
      var schema = ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(f.header || '') || [])[1] || '').toUpperCase();
      var old = schema.indexOf('IFC2X') === 0;
      // Class names that prettyType's words do not split (the rest of the reader's names are left as they are).
      var pretty = {};
      ['IfcDocumentInformation', 'IfcDocumentReference', 'IfcWorkPlan', 'IfcWorkSchedule', 'IfcWorkCalendar', 'IfcCostSchedule', 'IfcCostItem', 'IfcLaborResource', 'IfcCrewResource',
        'IfcSubContractResource', 'IfcConstructionEquipmentResource', 'IfcConstructionMaterialResource', 'IfcConstructionProductResource']
        .forEach(function (x) { pretty[x.toUpperCase()] = x; });
      var classOf = function (n) { return pretty[n] || (pretty[n] = prettyType(n)); };
      var SPATIAL = /^IFC(PROJECT|SITE|BUILDING|BUILDINGSTOREY|SPACE|EXTERNALSPATIALELEMENT|SPATIALZONE|FACILITY|FACILITYPART|FACILITYPARTCOMMON|BRIDGE|BRIDGEPART|ROAD|ROADPART|RAILWAY|RAILWAYPART|MARINEFACILITY|MARINEPART|TUNNEL|TUNNELPART)$/;
      var PROCESS = /^IFC(TASK|PROCEDURE|EVENT|WORKPLAN|WORKSCHEDULE)$/;
      var COST = /^IFC(COSTSCHEDULE|COSTITEM)$/;
      var RESOURCE = /^IFC(?!REL).*RESOURCE$/;
      var SYSTEMS = { IFCSYSTEM: 1, IFCDISTRIBUTIONSYSTEM: 1, IFCDISTRIBUTIONCIRCUIT: 1, IFCBUILDINGSYSTEM: 1, IFCBUILTSYSTEM: 1 };
      var USAGE = /^IFCMATERIAL(LAYERSETUSAGE|PROFILESETUSAGE|PROFILESETUSAGETAPERING)$/;
      // The relationships read, by the group they are read in (and IFC2X3's lists of references in document and library information).
      var WANT = { IFCRELAGGREGATES: 'agg', IFCRELNESTS: 'nests', IFCRELCONTAINEDINSPATIALSTRUCTURE: 'contained', IFCRELREFERENCEDINSPATIALSTRUCTURE: 'referenced',
        IFCRELVOIDSELEMENT: 'voids', IFCRELFILLSELEMENT: 'fills', IFCRELASSIGNSTOGROUP: 'group', IFCRELASSIGNSTOGROUPBYFACTOR: 'group', IFCRELASSIGNSTOPROCESS: 'process',
        IFCRELASSIGNSTOCONTROL: 'control', IFCRELASSIGNSTASKS: 'control', IFCRELASSIGNSTOACTOR: 'actor', IFCRELASSIGNSTORESOURCE: 'resource',
        IFCRELCONNECTSELEMENTS: 'connects', IFCRELCONNECTSPATHELEMENTS: 'connects', IFCRELCONNECTSWITHREALIZINGELEMENTS: 'connects', IFCRELCONNECTSPORTS: 'ports',
        IFCRELCONNECTSPORTTOELEMENT: 'portOf', IFCRELSPACEBOUNDARY: 'boundary', IFCRELSPACEBOUNDARY1STLEVEL: 'boundary', IFCRELSPACEBOUNDARY2NDLEVEL: 'boundary',
        IFCRELDEFINESBYTYPE: 'type', IFCRELDEFINESBYPROPERTIES: 'props', IFCRELDEFINESBYTEMPLATE: 'template', IFCRELDECLARES: 'declares',
        IFCRELASSOCIATESCLASSIFICATION: 'classification', IFCRELASSOCIATESMATERIAL: 'material', IFCRELASSOCIATESDOCUMENT: 'document', IFCRELASSOCIATESLIBRARY: 'library',
        IFCRELASSOCIATESAPPROVAL: 'approval', IFCDOCUMENTINFORMATION: 'docInfo', IFCLIBRARYINFORMATION: 'libInfo' };
      var want = f.typeNames.map(function (n) { return WANT[n] || null; });
      var R = {};
      for (var k = 0; k < f.count; k++) { var g = want[f.types[k]]; if (g) (R[g] || (R[g] = [])).push([f.ids[k], argsOf(f, k)]); }
      var each = function (g, fn) { (R[g] || []).forEach(function (x) { fn(x[1], x[0]); }); };

      var S = {}; var seen = {}; var virtual = {};
      var edge = function (s, p, c, note) {
        if (p === null || p === undefined || c === null || c === undefined || p === c) return;
        var set = seen[s] || (seen[s] = new Set()); var key = p + '>' + c;
        if (set.has(key)) return;
        set.add(key);
        (S[s] || (S[s] = [])).push(note ? [p, c, note] : [p, c]);
      };
      var all = function (s, p, list, note) { refsIn(list).forEach(function (c) { edge(s, p, c, note); }); };

      // ---- decomposition ----
      var owner = {};
      var isPort = function (id) { return /^IFC(DISTRIBUTION)?PORT$/.test(typeAt(id)); };
      each('agg', function (a) {
        var p = ref(a[4]); var pc = typeAt(p);
        if (SPATIAL.test(pc)) { all('spatial', p, a[5]); if (pc === 'IFCSPATIALZONE') all('zones', p, a[5]); }
        else if (PROCESS.test(pc)) all('processes', p, a[5]);
        else if (COST.test(pc)) all('costs', p, a[5]);
        else if (RESOURCE.test(pc)) all('resources', p, a[5]);
        else if (SYSTEMS[pc]) all('systems', p, a[5]);
        else { all('assemblies', p, a[5]); all('spatial', p, a[5]); }
      });
      each('nests', function (a) {
        var p = ref(a[4]); var pc = typeAt(p);
        if (PROCESS.test(pc)) all('processes', p, a[5]);
        else if (COST.test(pc)) all('costs', p, a[5]);
        else if (RESOURCE.test(pc)) all('resources', p, a[5]);
        else { all('nesting', p, a[5]); refsIn(a[5]).forEach(function (c) { if (isPort(c)) owner[c] = p; }); }
      });
      each('portOf', function (a) { var port = ref(a[4]); var el = ref(a[5]); if (port !== null && el !== null) { owner[port] = el; edge('nesting', el, port); } });
      each('contained', function (a) { var s = ref(a[5]); all('spatial', s, a[4]); if (typeAt(s) === 'IFCSPATIALZONE') all('zones', s, a[4]); });
      each('referenced', function (a) { var s = ref(a[5]); all('spatial', s, a[4], 'referenced'); if (typeAt(s) === 'IFCSPATIALZONE') all('zones', s, a[4], 'referenced'); });
      each('voids', function (a) { edge('openings', ref(a[4]), ref(a[5])); });
      each('fills', function (a) { edge('openings', ref(a[4]), ref(a[5])); });

      // ---- membership ----
      each('group', function (a) {
        var gr = ref(a[6]); var gc = typeAt(gr);
        all(SYSTEMS[gc] ? 'systems' : gc === 'IFCZONE' ? 'zones' : (gc === 'IFCASSET' || gc === 'IFCINVENTORY') ? 'assets' : 'groups', gr, a[4]);
      });
      each('process', function (a) { all('processes', ref(a[6]), a[4]); });
      each('control', function (a) { var c = ref(a[6]); var cc = typeAt(c); if (COST.test(cc)) all('costs', c, a[4]); else if (PROCESS.test(cc)) all('processes', c, a[4]); });
      each('actor', function (a) { all('organisation', ref(a[6]), a[4]); });
      each('resource', function (a) { all('resources', ref(a[6]), a[4]); });

      // ---- network: per element what it meets ----
      each('connects', function (a) {
        var x = ref(a[5]); var y = ref(a[6]);
        var ex = a[10] && a[10].e; var ey = a[9] && a[9].e;  // IfcRelConnectsPathElements: RelatingConnectionType, RelatedConnectionType
        edge('connections', x, y, ex && ey ? ex + '/' + ey : null); edge('connections', y, x, ex && ey ? ey + '/' + ex : null);
      });
      var portName = function (p) { return text(argsAt(p)[2]) || ''; };
      each('ports', function (a) {
        var p1 = ref(a[4]); var p2 = ref(a[5]);
        if (p1 === null || p2 === null) return;
        var e1 = owner[p1] !== undefined ? owner[p1] : p1; var e2 = owner[p2] !== undefined ? owner[p2] : p2;
        var n1 = portName(p1); var n2 = portName(p2);
        edge('ports', e1, e2, n1 || n2 ? n1 + '/' + n2 : null); edge('ports', e2, e1, n1 || n2 ? n2 + '/' + n1 : null);
      });
      each('boundary', function (a) {
        var note = [a[7] && a[7].e, a[8] && a[8].e].filter(Boolean).join('/');
        edge('boundaries', ref(a[4]), ref(a[5]), note || null);
      });

      // ---- definition ----
      var occurrences = {};
      each('type', function (a) { var t = ref(a[5]); var objs = refsIn(a[4]); objs.forEach(function (o) { edge('types', t, o); }); if (t !== null) occurrences[t] = (occurrences[t] || []).concat(objs); });
      var holders = new Map();
      var hold = function (def, objs) { var l = holders.get(def); if (!l) { l = []; holders.set(def, l); } objs.forEach(function (o) { l.push(o); }); };
      each('props', function (a) { var objs = refsIn(a[4]); refsIn(a[5]).forEach(function (d) { hold(d, objs); }); });
      Object.keys(occurrences).forEach(function (t) { refsIn(argsAt(Number(t))[5]).forEach(function (d) { hold(d, [Number(t)]); }); });
      var psetKey = function (d) {
        var cls = classOf(typeAt(d)); var name = text(argsAt(d)[2]) || '';
        var key = 'p:' + cls + ':' + name;
        if (!virtual[key]) virtual[key] = { c: cls, n: name };
        return key;
      };
      holders.forEach(function (objs, d) {
        var key = psetKey(d);
        objs.forEach(function (o) { edge('psets', key, o); if (occurrences[o]) occurrences[o].forEach(function (x) { edge('psets', o, x); }); });
      });
      each('template', function (a) {
        var tpl = ref(a[5]);
        refsIn(a[4]).forEach(function (d) { edge('templates', tpl, d); (holders.get(d) || []).forEach(function (o) { edge('templates', d, o); }); });
      });
      each('declares', function (a) { all('libraries', ref(a[4]), a[5]); });

      // ---- association ----
      var walked = {};
      each('classification', function (a) {
        var c = ref(a[5]);
        all('classification', c, a[4]);
        for (var cur = c, depth = 0; cur !== null && !walked[cur] && typeAt(cur) === 'IFCCLASSIFICATIONREFERENCE' && depth < 32; depth++) {
          walked[cur] = true;
          var up = ref(argsAt(cur)[3]);
          edge('classification', up, cur);
          cur = up;
        }
      });
      var materialsOf = function (set) {
        var n = typeAt(set); var a = argsAt(set);
        var parts = n === 'IFCMATERIALLAYERSET' || n === 'IFCMATERIALLIST' ? refsIn(a[0]) : (n === 'IFCMATERIALPROFILESET' || n === 'IFCMATERIALCONSTITUENTSET') ? refsIn(a[2]) : n === 'IFCMATERIALLAYER' ? [set] : [];
        var out = [];
        parts.forEach(function (x) {
          var m = typeAt(x) === 'IFCMATERIAL' ? x : ref(argsAt(x)[/^IFCMATERIAL(PROFILE|CONSTITUENT)/.test(typeAt(x)) ? 2 : 0]);
          if (m !== null && typeAt(m) === 'IFCMATERIAL' && out.indexOf(m) < 0) out.push(m);
        });
        return out;
      };
      var setMaterials = {};
      each('material', function (a) {
        var m = ref(a[5]);
        if (m === null) return;
        var set = USAGE.test(typeAt(m)) ? ref(argsAt(m)[0]) : m;
        if (set === null) return;
        if (typeAt(set) === 'IFCMATERIAL') { all('materials', set, a[4]); return; }
        var mats = setMaterials[set] || (setMaterials[set] = materialsOf(set));
        if (!mats.length) { all('materials', set, a[4]); return; }
        mats.forEach(function (mat) {
          var key = 'm:' + set + ':' + mat;
          if (!virtual[key]) virtual[key] = { c: 'IfcMaterial', n: text(argsAt(mat)[0]) || '', ref: mat };
          edge('materials', set, key);
          all('materials', key, a[4]);
        });
      });
      // IFC2X3 lists a document's and a library's references in its information; IFC4 points from the reference to the information.
      var infoOf = {};
      each('docInfo', function (a, id) { if (Array.isArray(a[3])) refsIn(a[3]).forEach(function (r) { infoOf[r] = id; }); });
      each('libInfo', function (a, id) { if (Array.isArray(a[4])) refsIn(a[4]).forEach(function (r) { infoOf[r] = id; }); });
      each('document', function (a) {
        var d = ref(a[5]); all('documents', d, a[4]);
        if (typeAt(d) === 'IFCDOCUMENTREFERENCE') edge('documents', old ? infoOf[d] : ref(argsAt(d)[4]), d);
      });
      each('library', function (a) {
        var l = ref(a[5]); all('libraryReferences', l, a[4]);
        if (typeAt(l) === 'IFCLIBRARYREFERENCE') edge('libraryReferences', old ? infoOf[l] : ref(argsAt(l)[5]), l);
      });
      each('approval', function (a) { all('approvals', ref(a[5]), a[4]); });

      // ---- the function aspect (IEC 81346, '=') of an element's Tag ----
      var b = f.b; var productType = f.typeNames.map(function (n) { return isProductName(n) && !SPATIAL.test(n); });
      for (var e = 0; e < f.count; e++) {
        var at = f.starts[e];
        if (!productType[f.types[e]] || b[at + 1] !== 39 || b[at + 24] !== 39) continue;
        var hasEq = false;
        for (var i = at + 25, end = f.ends[e]; i < end; i++) if (b[i] === 61) { hasEq = true; break; }
        if (!hasEq) continue;
        var tag = text(argsOf(f, e)[7]);
        var fm = tag && /^[=\-+%#]/.test(tag) ? /=([A-Za-z0-9]+(?:[.=][A-Za-z0-9]+)*)/.exec(tag) : null;
        if (!fm) continue;
        var segs = fm[1].split(/[.=]/); var parent = null;
        for (var s = 0; s < segs.length; s++) {
          var name = '=' + segs.slice(0, s + 1).join('.'); var key = 'f:' + name;
          if (!virtual[key]) virtual[key] = { c: '', n: name };
          if (parent !== null) edge('functions', parent, key);
          parent = key;
        }
        edge('functions', parent, f.ids[e]);
      }

      // ---- the nodes ----
      var L = projectUnits(f, rootedIndex(f).of).factors.LENGTHUNIT || 1;
      var predefinedOf = function (n, a) {
        if (/TYPE$/.test(n)) return a[9] && a[9].e && a[9].e !== 'NOTDEFINED' ? a[9].e : null;
        for (var j = SPATIAL.test(n) ? 9 : 8; j < a.length; j++) if (a[j] && a[j].e && !/^[TFU]$/.test(a[j].e)) return a[j].e === 'NOTDEFINED' ? null : a[j].e;
        return null;
      };
      var actorName = function (a) {
        var who = ref(a[5]); var wt = typeAt(who); var org = null;
        if (wt === 'IFCORGANIZATION') org = who; else if (wt === 'IFCPERSONANDORGANIZATION') org = ref(argsAt(who)[1]);
        return (org !== null && typeAt(org) === 'IFCORGANIZATION' ? text(argsAt(org)[1]) : null) || text(a[2]) || '';  // never a person's name
      };
      var nameOf = function (n, a) {
        switch (n) {
          case 'IFCCLASSIFICATION': return text(a[3]);
          case 'IFCCLASSIFICATIONREFERENCE': { var code = text(a[1]); var label = text(a[2]); return code && label ? code + ' ' + label : code || label; }
          case 'IFCMATERIAL': case 'IFCMATERIALPROFILESET': case 'IFCMATERIALCONSTITUENTSET': case 'IFCLIBRARYINFORMATION': return text(a[0]);
          case 'IFCMATERIALLAYERSET': return text(a[1]);
          case 'IFCDOCUMENTREFERENCE': case 'IFCLIBRARYREFERENCE': return text(a[2]) || text(a[1]) || text(a[0]);
          case 'IFCDOCUMENTINFORMATION': return text(a[1]) || text(a[0]);
          case 'IFCAPPROVAL': return old ? text(a[5]) || text(a[6]) : text(a[1]) || text(a[0]);
          default: return null;
        }
      };
      var nodes = {}; var counts = {};
      Object.keys(S).forEach(function (sid) {
        var inIt = new Set(); var elements = 0;
        S[sid].forEach(function (ed) {
          for (var q = 0; q < 2; q++) {
            var id = ed[q];
            if (inIt.has(id)) continue;
            inIt.add(id);
            if (nodes[id] === undefined) {
              if (typeof id === 'string') nodes[id] = virtual[id];
              else {
                var kk = kOf(id); var n = kk < 0 ? '' : f.typeNames[f.types[kk]]; var a = argsAt(id);
                var rec = { c: n ? classOf(n) : '', n: '' };
                if (kk >= 0 && b[f.starts[kk] + 1] === 39 && b[f.starts[kk] + 24] === 39) {
                  rec.g = text(a[0]) || '';
                  rec.n = (n === 'IFCACTOR' || n === 'IFCOCCUPANT' ? actorName(a) : text(a[2])) || '';
                  var pt = predefinedOf(n, a); if (pt) rec.p = pt;
                  if (SPATIAL.test(n)) rec.s = 1;
                  if (n === 'IFCBUILDINGSTOREY') { var z = typeof a[9] === 'number' ? a[9] : placementZ(f, a[5]); if (typeof z === 'number') rec.z = Math.round(z * L * 1e6) / 1e6; }
                  var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
                  if (!ROOT_NOT_PRODUCT.test(n) && !NOT_ELEMENT[n] && (a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape)) rec.x = 1;
                } else if (n) rec.n = nameOf(n, a) || '';
                if (n === 'IFCMATERIALLIST') rec.n = materialsOf(id).map(function (m) { return text(argsAt(m)[0]) || ''; }).filter(Boolean).join(', ');
                nodes[id] = rec;
              }
            }
            if (nodes[id].x) elements++;
          }
        });
        counts[sid] = { id: sid, nodes: inIt.size, elements: elements };
      });
      return { schema: schema, nodes: nodes, structures: S, present: Object.keys(counts).map(function (sid) { return counts[sid]; }) };
    }

    /**
     * What a writer needs to add entities to a file: its schema, the highest STEP id it has had (its guards' too), the IfcProject's
     * STEP id and the STEP ids of the given GlobalIds (only the entities whose first attribute is one of them; the rest unparsed).
     */
    function anchorsOf(f, guids) {
      var wanted = {}; (guids || []).forEach(function (g) { if (typeof g === 'string' && g.length === 22) wanted[g] = true; });
      var found = {}; var project = null; var projectType = -1;
      f.typeNames.forEach(function (n, i) { if (n === 'IFCPROJECT') projectType = i; });
      for (var k = 0; k < f.count; k++) {
        if (f.types[k] === projectType && project === null) project = f.ids[k];
        var at = f.starts[k];
        if (f.b[at + 1] !== 39 || f.b[at + 24] !== 39) continue;
        var g = String.fromCharCode.apply(null, f.b.subarray(at + 2, at + 24));
        if (wanted[g] && found[g] === undefined) found[g] = f.ids[k];
      }
      var schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(f.header || '') || [])[1] || '';
      return { schema: schema.toUpperCase(), maxId: Math.max(f.indexOf.length - 1, guardsOf(f).high), project: project, found: found };
    }

    /**
     * A control plan in a file, in IFC's own terms (io/exporters/control-plan-ifc reads it into the app's): the IfcWorkPlan with the
     * given GlobalId, else the first whose ObjectType is ControlPlan; its IfcPermit, the actors assigned to it, its property sets,
     * and the tasks its schedules control with what is nested in them, each with its time, elements, actor, classifications,
     * documents, property and quantity sets, approvals (with their metrics and documents) and objectives (with their metrics).
     * Null when the file has no plan. With `owned`, also what of the file is the plan's (ownedOf), for writing a new plan in its place.
     */
    function controlPlanOf(f, guid, withOwned) {
      var byType = {};
      f.typeNames.forEach(function (n, i) { byType[n] = i; });
      var kOf = function (v) { var id = v && v.r !== undefined ? v.r : null; var k = id === null || id >= f.indexOf.length ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var typeAt = function (k) { return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var cache = new Map();
      var args = function (k) { var a = cache.get(k); if (!a) { a = argsOf(f, k); cache.set(k, a); } return a; };
      var text = function (v) { return typeof v === 'string' ? v : (v && v.t !== undefined && (typeof v.v === 'string' || typeof v.v === 'number') ? String(v.v) : null); };
      var valueOf = function (v) {
        if (v === null || v === undefined) return null;
        if (typeof v === 'string' || typeof v === 'number') return v;
        if (v.e !== undefined) return v.e === 'T' ? true : v.e === 'F' ? false : v.e;
        if (v.t !== undefined) return valueOf(v.v);
        return null;
      };
      var refs = function (v) { return Array.isArray(v) ? v.map(kOf).filter(function (k) { return k >= 0; }) : []; };
      var WANTED = ['IFCWORKPLAN', 'IFCRELAGGREGATES', 'IFCRELASSIGNSTOCONTROL', 'IFCRELNESTS', 'IFCRELASSIGNSTOPROCESS', 'IFCRELASSOCIATESAPPROVAL', 'IFCRELASSIGNSTOACTOR',
        'IFCRELASSOCIATESCLASSIFICATION', 'IFCRELASSOCIATESDOCUMENT', 'IFCRELDEFINESBYPROPERTIES', 'IFCRESOURCECONSTRAINTRELATIONSHIP', 'IFCEXTERNALREFERENCERELATIONSHIP', 'IFCRELDECLARES',
        'IFCRELASSOCIATESCONSTRAINT'];
      var lists = {}; var want = {};
      WANTED.forEach(function (n) { lists[n] = []; if (byType[n] !== undefined) want[byType[n]] = n; });
      for (var k = 0; k < f.count; k++) { var wn = want[f.types[k]]; if (wn) lists[wn].push(k); }
      var plan = -1;
      lists.IFCWORKPLAN.forEach(function (j) { var a = args(j); if (guid && a[0] === guid) plan = j; });
      if (plan < 0) lists.IFCWORKPLAN.some(function (j) { if (args(j)[4] === 'ControlPlan') { plan = j; return true; } return false; });
      if (plan < 0) return null;
      // What is the plan's: what the walk reaches, and the relationships that relate only what is the plan's.
      var owned = new Set(); var rels = [];
      var mine = function (k) { if (k >= 0) owned.add(k); return k; };
      var shared = function (r, related) { rels.push({ rel: r.rel, related: related }); };
      // Who is related to what: per related entity, the relationships (index in the file) that name it.
      var index = function (name, relatedAt, relatingAt) {
        var byRelated = new Map(); var byRelating = new Map();
        lists[name].forEach(function (j) {
          var a = args(j); var to = kOf(a[relatingAt]);
          refs(a[relatedAt]).forEach(function (x) { var l = byRelated.get(x); if (!l) { l = []; byRelated.set(x, l); } l.push({ rel: j, to: to, a: a }); });
          var l2 = byRelating.get(to); if (!l2) { l2 = []; byRelating.set(to, l2); } l2.push({ rel: j, a: a, related: refs(a[relatedAt]) });
        });
        return { of: function (x) { return byRelated.get(x) || []; }, from: function (x) { return byRelating.get(x) || []; } };
      };
      var aggregates = index('IFCRELAGGREGATES', 5, 4);
      var control = index('IFCRELASSIGNSTOCONTROL', 4, 6);
      var nests = index('IFCRELNESTS', 5, 4);
      var process = index('IFCRELASSIGNSTOPROCESS', 4, 6);
      var approvals = index('IFCRELASSOCIATESAPPROVAL', 4, 5);
      var actors = index('IFCRELASSIGNSTOACTOR', 4, 6);
      var classes = index('IFCRELASSOCIATESCLASSIFICATION', 4, 5);
      var documents = index('IFCRELASSOCIATESDOCUMENT', 4, 5);
      var defines = index('IFCRELDEFINESBYPROPERTIES', 4, 5);
      var constraints = index('IFCRESOURCECONSTRAINTRELATIONSHIP', 3, 2);
      var external = index('IFCEXTERNALREFERENCERELATIONSHIP', 3, 2);
      var declares = index('IFCRELDECLARES', 5, 4);
      var objectives = index('IFCRELASSOCIATESCONSTRAINT', 4, 6);
      var date = function (v) { var s = text(v); return s ? s.slice(0, 10) : ''; };
      var setsOf = function (k) {
        var out = {};
        defines.of(k).forEach(function (d) {
          var a = args(d.to); var n = typeAt(d.to); var props = {};
          if (n === 'IFCPROPERTYSET') refs(a[4]).forEach(function (p) { var pa = args(p); mine(p); if (typeAt(p) === 'IFCPROPERTYSINGLEVALUE') props[pa[0]] = valueOf(pa[2]); });
          else if (n === 'IFCELEMENTQUANTITY') refs(a[5]).forEach(function (q) { var qa = args(q); mine(q); mine(kOf(qa[2])); if (/^IFCQUANTITY/.test(typeAt(q))) props[qa[0]] = valueOf(qa[3]); });
          else return;
          shared(d, refs(d.a[4])); mine(d.to);
          out[a[2] || ''] = props;
        });
        return out;
      };
      var partyOf = function (k) {
        var n = typeAt(k); var a = k >= 0 ? args(k) : [];
        if (n) mine(k);
        if (n === 'IFCPERSONANDORGANIZATION') { var p = partyOf(kOf(a[0])); var o = partyOf(kOf(a[1])); return { person: p.person, organization: o.organization }; }
        if (n === 'IFCORGANIZATION') return { person: null, organization: a[1] || '' };
        if (n !== 'IFCPERSON') return { person: null, organization: null };
        var phones = []; var emails = [];
        refs(a[7]).forEach(function (x) { if (typeAt(x) !== 'IFCTELECOMADDRESS') return; mine(x); var t = args(x); (t[3] || []).forEach(function (s) { phones.push(text(s)); }); (t[6] || []).forEach(function (s) { emails.push(text(s)); }); });
        return { person: { identification: a[0] || '', family: a[1] || '', given: a[2] || '', phones: phones.filter(Boolean), emails: emails.filter(Boolean) }, organization: null };
      };
      var roleOf = function (v) { var k = kOf(v); if (typeAt(k) !== 'IFCACTORROLE') return null; mine(k); var a = args(k); return { role: a[0] && a[0].e ? a[0].e : '', userDefined: a[1] || '' }; };
      var actorOf = function (k) { if (typeAt(k) !== 'IFCACTOR') return null; mine(k); var a = args(k); return { guid: a[0], name: a[2] || '', party: partyOf(kOf(a[5])), sets: setsOf(k) }; };
      var documentOf = function (k) {
        if (typeAt(k) !== 'IFCDOCUMENTREFERENCE') return null;
        var a = args(k); var i = kOf(a[4]); var info = null;
        mine(k);
        if (typeAt(i) === 'IFCDOCUMENTINFORMATION') { mine(i); var b = args(i); info = { identification: b[0] || '', name: b[1] || '', description: b[2] || '', lastRevision: date(b[11]), validFrom: date(b[13]), format: b[12] || '' }; }
        return { location: a[0] || '', identification: a[1] || '', name: a[2] || '', description: a[3] || '', info: info };
      };
      var approvalOf = function (k) {
        var a = args(k); var metric = null; var files = [];
        mine(k);
        constraints.of(k).forEach(function (c) {
          if (metric || typeAt(c.to) !== 'IFCMETRIC') return;
          shared(c, refs(c.a[3])); mine(c.to);
          var v = args(c.to)[9]; var u = '';
          if (v && v.r !== undefined) {
            var m = kOf(v);
            if (typeAt(m) === 'IFCMEASUREWITHUNIT') { mine(m); var ma = args(m); v = ma[0]; var uk = kOf(ma[1]); if (typeAt(uk) === 'IFCCONTEXTDEPENDENTUNIT') { mine(uk); mine(kOf(args(uk)[0])); u = args(uk)[2] || ''; } } else v = null;
          }
          var x = valueOf(v);
          metric = { value: x === null ? '' : String(x), unit: u };
        });
        external.of(k).forEach(function (e) { var d = documentOf(e.to); if (d) { shared(e, refs(e.a[3])); files.push(d); } });
        return { identifier: a[0] || '', name: a[1] || '', description: a[2] || '', time: text(a[3]) || '', status: a[4] || '', qualifier: a[6] || '', giver: partyOf(kOf(a[8])), metric: metric, files: files };
      };
      // A requirement as an objective (KPL-15): its name, words, source and qualifier, and its metrics' benchmark, value and unit.
      var objectiveOf = function (k) {
        if (typeAt(k) !== 'IFCOBJECTIVE') return null;
        mine(k);
        var a = args(k); var metrics = [];
        refs(a[7]).forEach(function (m) {
          if (typeAt(m) !== 'IFCMETRIC') return;
          mine(m);
          var ma = args(m); var v = ma[9]; var unit = '';
          if (v && v.r !== undefined) {
            var w = kOf(v); v = null;
            if (typeAt(w) === 'IFCMEASUREWITHUNIT') {
              mine(w); var wa = args(w); v = wa[0]; var uk = kOf(wa[1]);
              if (typeAt(uk) === 'IFCSIUNIT') { mine(uk); var ua = args(uk); unit = (ua[2] && ua[2].e ? ua[2].e : '') + (ua[3] && ua[3].e ? ua[3].e : ''); }
            }
          }
          metrics.push({ name: ma[0] || '', benchmark: ma[7] && ma[7].e ? ma[7].e : '', value: valueOf(v), measure: v && v.t !== undefined ? v.t : '', unit: unit });
        });
        return { name: a[0] || '', description: a[1] || '', grade: a[2] && a[2].e ? a[2].e : '', source: a[3] || '', qualifier: a[9] && a[9].e ? a[9].e : '', metrics: metrics };
      };
      var guidOf = function (k) { return k >= 0 ? args(k)[0] : null; };
      var p = args(mine(plan));
      declares.of(plan).forEach(function (r) { shared(r, refs(r.a[5])); });
      var out = { guid: p[0], name: p[2] || '', start: date(p[11]), finish: date(p[12]), sets: setsOf(plan), permit: null, approvals: [], organisation: [], tasks: [] };
      // The plan's own approvals: the committee's adoption (KPL-18).
      approvals.of(plan).forEach(function (r) { if (typeAt(r.to) === 'IFCAPPROVAL') { shared(r, refs(r.a[4])); out.approvals.push(approvalOf(r.to)); } });
      control.of(plan).forEach(function (c) { if (!out.permit && typeAt(c.to) === 'IFCPERMIT') { shared(c, refs(c.a[4])); mine(c.to); var pa = args(c.to); out.permit = { identification: pa[5] || '', name: pa[2] || '', description: pa[3] || '' }; } });
      actors.of(plan).forEach(function (r) { var x = actorOf(r.to); if (x) { shared(r, refs(r.a[4])); out.organisation.push({ actor: x, role: roleOf(r.a[7]) }); } });
      var schedules = [];
      aggregates.from(plan).forEach(function (r) { shared(r, r.related); r.related.forEach(function (s) { if (typeAt(s) === 'IFCWORKSCHEDULE') schedules.push(mine(s)); }); });
      var seen = new Set();
      var walk = function (k, parent) {
        if (seen.has(k) || typeAt(k) !== 'IFCTASK') return;
        seen.add(k); mine(k);
        var a = args(k); var tt = kOf(a[11]);
        if (typeAt(tt) === 'IFCTASKTIME') mine(tt);
        var task = { guid: a[0], name: a[2] || '', description: a[3] || '', objectType: a[4] || '', identification: a[5] || '', longDescription: a[6] || '', status: a[7] || '', workMethod: a[8] || '',
          milestone: valueOf(a[9]) === true, predefined: a[12] && a[12].e ? a[12].e : '', finish: typeAt(tt) === 'IFCTASKTIME' ? date(args(tt)[6]) : '', parent: parent, nested: false,
          elements: [], actor: null, classifications: [], documents: [], sets: setsOf(k), approvals: [], objectives: [] };
        process.from(k).forEach(function (r) { mine(r.rel); r.related.forEach(function (e) { var g = guidOf(e); if (g) task.elements.push(g); }); });
        actors.of(k).forEach(function (r) { shared(r, refs(r.a[4])); if (!task.actor) task.actor = { name: r.a[2] || '', description: r.a[3], actor: actorOf(r.to), role: roleOf(r.a[7]) }; else { actorOf(r.to); roleOf(r.a[7]); } });
        classes.of(k).forEach(function (r) {
          if (typeAt(r.to) !== 'IFCCLASSIFICATIONREFERENCE') return;
          shared(r, refs(r.a[4])); mine(r.to);
          var c = args(r.to); var s = kOf(c[3]);
          if (typeAt(s) === 'IFCCLASSIFICATION') mine(s);
          task.classifications.push({ identification: c[1] || '', name: c[2] || '', source: typeAt(s) === 'IFCCLASSIFICATION' ? args(s)[3] || '' : '' });
        });
        documents.of(k).forEach(function (r) { var d = documentOf(r.to); if (d) { shared(r, refs(r.a[4])); d.rel = r.a[2] || ''; task.documents.push(d); } });
        approvals.of(k).forEach(function (r) { if (typeAt(r.to) === 'IFCAPPROVAL') { shared(r, refs(r.a[4])); task.approvals.push(approvalOf(r.to)); } });
        objectives.of(k).forEach(function (r) { var o = objectiveOf(r.to); if (o) { shared(r, refs(r.a[4])); task.objectives.push(o); } });
        out.tasks.push(task);
        nests.from(k).forEach(function (r) { mine(r.rel); r.related.forEach(function (x) { task.nested = true; walk(x, a[0]); }); });
      };
      schedules.forEach(function (s) { control.from(s).forEach(function (r) { mine(r.rel); r.related.forEach(function (x) { walk(x, null); }); }); });
      if (withOwned) out.owned = ownedOf(f, owned, rels);
      return out;
    }

    /**
     * What of a file belongs to its control plan (controlPlanOf's walk), for writing a new control plan in its place (KPL-17): the
     * byte ranges of those entities with their GlobalIds, the STEP ids of the GlobalIds (so that the new entities keep them), and the
     * GlobalIds that something outside the plan refers to. What something outside refers to keeps the resources it refers to, so
     * that no reference is left without its entity; a rooted one is replaced only when the new plan has it again.
     */
    function ownedOf(f, owned, rels) {
      var kOfId = function (id) { var k = id < f.indexOf.length ? f.indexOf[id] : -1; return k === undefined ? -1 : k; };
      var refsIn = function (k) {
        var b = f.b; var out = []; var inStr = false;
        for (var i = f.starts[k]; i < f.ends[k]; i++) {
          var c = b[i];
          if (c === 39) { inStr = !inStr; continue; }
          if (inStr || c !== 35) continue;
          var id = 0;
          while ((c = b[i + 1]) >= 48 && c <= 57) { id = id * 10 + c - 48; i++; }
          var j = kOfId(id); if (j >= 0) out.push(j);
        }
        return out;
      };
      var rooted = function (k) { var at = f.starts[k]; return f.b[at + 1] === 39 && f.b[at + 24] === 39; };
      // A relationship is the plan's only when all it relates is the plan's.
      rels.forEach(function (r) { if (r.related.every(function (x) { return owned.has(x); })) owned.add(r.rel); });
      var keep = new Set(); var referenced = new Set(); var queue = [];
      var hold = function (j) {
        if (!owned.has(j)) return;
        if (rooted(j)) { if (!referenced.has(j)) { referenced.add(j); queue.push(j); } }
        else if (!keep.has(j)) { keep.add(j); queue.push(j); }
      };
      for (var k = 0; k < f.count; k++) if (!owned.has(k)) refsIn(k).forEach(hold);
      while (queue.length) refsIn(queue.pop()).forEach(function (j) { if (owned.has(j) && !rooted(j)) hold(j); });
      var ranges = []; var ids = {}; var refd = [];
      owned.forEach(function (j) {
        if (keep.has(j)) return;
        var from = f.starts[j]; while (from > 0 && f.b[from] !== 35) from--;
        var to = f.ends[j] + 1; while (to < f.b.length && (f.b[to] === 10 || f.b[to] === 13)) to++;
        var g = rooted(j) ? String.fromCharCode.apply(null, f.b.subarray(f.starts[j] + 2, f.starts[j] + 24)) : null;
        ranges.push([from, to, g]);
        if (g) { ids[g] = f.ids[j]; if (referenced.has(j)) refd.push(g); }
      });
      ranges.sort(function (x, y) { return x[0] - y[0]; });
      return { ranges: ranges, ids: ids, referenced: refd };
    }

    // ---- the IFC graph in the browser (IB-07) --------------------------------------------------------------------------------
    // The graph IFC-DB keeps in a server's database, worked out here from IFClite's schema tables (vendor ifc-lite-validate, whose
    // classic script goes first in this worker's source when it makes a graph): every instance that is not geometry becomes a node
    // with its class and all its supertypes as labels, every reference a relationship named after its attribute in upper case with
    // underscores (with `position`), every inverse attribute a relationship the other way. A reference to geometry, which stays
    // out, keeps its STEP id in `<attribute>__step`. An IfcOwnerHistory is linked from the IfcProject only.
    function snakeOf(name) { return String(name).replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toUpperCase(); }
    /** Per class name in upper case: its name, supertypes, attributes in STEP order and inverse attributes [name, class, attribute number]. */
    function schemaClasses(meta) {
      var by = {}; var out = {};
      meta.entities.forEach(function (e) { by[e.name.toUpperCase()] = e; });
      var get = function (key) {
        if (out[key]) return out[key];
        var e = by[key];
        if (!e) return null;
        var sup = e.supertype ? get(String(e.supertype).toUpperCase()) : null;
        out[key] = { name: e.name, up: sup ? [sup.name].concat(sup.up) : [], attrs: (sup ? sup.attrs : []).concat(e.attributes.map(function (a) { return a.name; })),
          inv: (sup ? sup.inv : []).concat((e.inverse || []).map(function (v) { return [v.name, v.entity, v.forAttribute]; })) };
        return out[key];
      };
      Object.keys(by).forEach(get);
      Object.keys(out).forEach(function (key) {
        out[key].inv = out[key].inv.map(function (d) { var of = out[String(d[1]).toUpperCase()]; return [snakeOf(d[0]), d[1], of ? of.attrs.indexOf(d[2]) : -1]; });
      });
      return out;
    }
    /** A literal as the graph keeps it: {value, type?} (a typed value carries its type); a list of plain values stays a list, a list of lists JSON text. */
    function graphLiteral(v) {
      if (v === null || v === undefined) return null;
      if (Array.isArray(v)) {
        var items = v.map(graphLiteral);
        if (items.some(function (x) { return x === null; })) return null;
        var plain = items.every(function (x) { return !x.type && (typeof x.value === 'number' || typeof x.value === 'string' || typeof x.value === 'boolean'); });
        if (plain) return { value: items.map(function (x) { return x.value; }) };
        var nested = items.every(function (x) { return x.json; });
        if (nested) return { value: JSON.stringify(items.map(function (x) { return JSON.parse(x.value); })), json: true };
        return { value: JSON.stringify({ $json: items.map(function (x) { return x.type ? { type: x.type, value: x.value } : x.value; }) }), json: true, tagged: true };
      }
      if (typeof v !== 'object') return { value: v };
      if (v.r !== undefined) return null;
      if (v.e !== undefined) return { value: v.e === 'T' ? true : v.e === 'F' ? false : v.e };
      if (v.t !== undefined) {
        var inner = v.v;
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) inner = inner.e === undefined ? null : inner.e === 'T' ? true : inner.e === 'F' ? false : inner.e;
        return inner === null || inner === undefined ? null : { value: inner, type: v.t };
      }
      return null;
    }
    /** The references in a value: [{ref, position}] with the index in a list, [row, column] in a list of lists. */
    function graphRefs(v) {
      if (v && !Array.isArray(v) && typeof v === 'object' && v.r !== undefined) return [{ ref: v.r, position: 0 }];
      if (!Array.isArray(v)) return [];
      var out = [];
      v.forEach(function (item, i) {
        if (item && !Array.isArray(item) && typeof item === 'object' && item.r !== undefined) out.push({ ref: item.r, position: i });
        else if (Array.isArray(item)) item.forEach(function (sub, j) { if (sub && typeof sub === 'object' && sub.r !== undefined) out.push({ ref: sub.r, position: [i, j] }); });
      });
      return out;
    }
    /** The graph of a file: {schema, fileSchema, nodes: [{id, labels, props}], edges: [{source, target, type, props}], lines, skipped, unknown}. */
    function graphOf(f, meta, options, report) {
      var classes = schemaClasses(meta);
      var fileSchema = headerFacts(f).schema;
      var geometry = {};
      (options.geometry || []).forEach(function (g) { geometry[g] = true; });
      var modelId = String(options.modelId || 'model');
      var classOf = function (k) { return classes[f.typeNames[f.types[k]]] || null; };
      var isGeometry = function (c) { return geometry[c.name] || c.up.some(function (u) { return geometry[u]; }); };
      var kept = new Uint8Array(f.count); var unknown = 0; var skipped = 0; var total = 0;
      for (var k = 0; k < f.count; k++) {
        var c = classOf(k);
        if (!c) { unknown++; skipped++; } else if (isGeometry(c)) skipped++; else { kept[k] = 1; total++; }
      }
      var keptId = function (id) { var j = id < f.indexOf.length ? f.indexOf[id] : -1; return j !== undefined && j >= 0 && kept[j] === 1; };
      var nodes = []; var edges = []; var forward = [];
      var nodeId = function (x) { return modelId + ':' + x; };
      var done = 0;
      for (var i = 0; i < f.count; i++) {
        if (!kept[i]) continue;
        var cls = classOf(i); var sid = f.ids[i];
        var props = { id: nodeId(sid), model_id: modelId, step_id: sid, ifc_class: cls.name };
        var args = argsOf(f, i);
        for (var a = 0; a < args.length && a < cls.attrs.length; a++) {
          var attr = cls.attrs[a]; var v = args[a];
          var refs = graphRefs(v);
          if (refs.length) {
            if (attr === 'OwnerHistory' && cls.name !== 'IfcProject') continue;
            var blocked = [];
            for (var x = 0; x < refs.length; x++) {
              if (keptId(refs[x].ref)) { edges.push({ source: nodeId(sid), target: nodeId(refs[x].ref), type: snakeOf(attr), props: { position: refs[x].position } }); forward.push([i, a, refs[x].ref]); }
              else blocked.push(refs[x].ref);
            }
            if (blocked.length) props[attr + '__step'] = Array.isArray(v) ? blocked : blocked[0];
            continue;
          }
          var lit = graphLiteral(v);
          if (!lit || lit.value === null || lit.value === undefined) continue;
          props[attr] = lit.value;
          if (lit.type) props[attr + '__type'] = lit.type;
          if (lit.tagged) props[attr + '__type'] = '$json';
        }
        nodes.push({ id: nodeId(sid), labels: ['Entity', cls.name].concat(cls.up), props: props });
        if (++done % 20000 === 0) report({ phase: 'graph', done: done, total: total });
      }
      // Inverse attributes: a reference from a (attribute number n) to b is b's inverse when b's class names a's class (or a
      // supertype of it) and that attribute number; the relationship runs from b to a, without a position.
      var memo = {};
      forward.forEach(function (fw) {
        var A = classOf(fw[0]); var B = classOf(f.indexOf[fw[2]]);
        var key = B.name + ':' + fw[1] + ':' + A.name;
        var names = memo[key];
        if (!names) {
          var family = [A.name].concat(A.up);
          names = memo[key] = B.inv.filter(function (d) { return d[2] === fw[1] && family.indexOf(d[1]) >= 0; }).map(function (d) { return d[0]; });
        }
        for (var n = 0; n < names.length; n++) edges.push({ source: nodeId(fw[2]), target: nodeId(f.ids[fw[0]]), type: names[n], props: {} });
      });
      report({ phase: 'graph', done: total, total: total });
      return { schema: String(meta.typePrefix || meta.name), fileSchema: fileSchema, nodes: nodes, edges: edges, lines: f.count, skipped: skipped, unknown: unknown };
    }

    // ---- the schema's rules without Python -----------------------------------------------------------------------------------------
    // IFClite's validation (the same classic script) tries the file against every rule of its EXPRESS schema and reports in the
    // categories of IfcOpenShell's validation (schema, simpletype_rule, entity_rule, unique_rule, global_rule, header,
    // evaluation_error). `rules: false` keeps to the schema itself and the header. A finding gets its instance's GlobalId when it has one.
    var VALIDATE_MAX = 20000;
    function validateOf(V, buffer, options) {
      var b = new Uint8Array(buffer);
      var f = scan(b, function () {});
      var text = new TextDecoder('utf-8').decode(b);
      return V.validateStepText(text, options.rules === false ? { categories: ['schema', 'header'] } : {}).then(function (rep) {
        var guidOf = function (id) {
          var k = id === undefined || id === null ? undefined : f.indexOf[id];
          if (k === undefined) return null;
          var g = argsOf(f, k)[0];
          return typeof g === 'string' && /^[0-9A-Za-z_$]{22}$/.test(g) ? g : null;
        };
        var findings = rep.findings.slice(0, VALIDATE_MAX).map(function (x) {
          return { category: x.category, rule: x.rule || null, id: x.instance === undefined ? null : x.instance, entity: x.entity || null,
            guid: guidOf(x.instance), attribute: x.attribute || null, message: String(x.message || '').slice(0, 1000) };
        });
        return { schema: rep.schema, schemaNote: rep.schemaNote || null, identifiers: rep.schemaIdentifiers || [], valid: !!rep.valid,
          total: rep.findings.length, findings: findings, instances: rep.stats ? rep.stats.instances : 0 };
      });
    }

    var parts = null;
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      try {
        var report = function (p) { self.postMessage({ id: msg.id, progress: p }); };
        if (msg.type === 'summary') {
          self.postMessage({ id: msg.id, ok: true, result: summaryOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'plan') {
          self.postMessage({ id: msg.id, ok: true, result: planOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'terrain') {
          self.postMessage({ id: msg.id, ok: true, result: terrainOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'climate') {
          self.postMessage({ id: msg.id, ok: true, result: climateOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'idcheck') {
          self.postMessage({ id: msg.id, ok: true, result: idCheckOf(scan(new Uint8Array(msg.before), report), scan(new Uint8Array(msg.after), report), Number(msg.floor) || 0) });
        } else if (msg.type === 'guard') {
          var guarded = guardedOf(scan(new Uint8Array(msg.bytes), report), Math.floor(Number(msg.floor) || 0), !!msg.always);
          self.postMessage({ id: msg.id, ok: true, result: { bytes: guarded ? guarded.buffer : null } }, guarded ? [guarded.buffer] : []);
        } else if (msg.type === 'types') {
          self.postMessage({ id: msg.id, ok: true, result: typesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'templates') {
          self.postMessage({ id: msg.id, ok: true, result: templatesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'structures') {
          self.postMessage({ id: msg.id, ok: true, result: structuresOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'anchors') {
          self.postMessage({ id: msg.id, ok: true, result: anchorsOf(scan(new Uint8Array(msg.bytes), report), msg.guids) });
        } else if (msg.type === 'controlplan') {
          self.postMessage({ id: msg.id, ok: true, result: controlPlanOf(scan(new Uint8Array(msg.bytes), report), msg.guid, !!msg.owned) });
        } else if (msg.type === 'classes') {
          self.postMessage({ id: msg.id, ok: true, result: classesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'personal') {
          self.postMessage({ id: msg.id, ok: true, result: personalOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'graph' || msg.type === 'validate') {
          var V = self.IfcLiteValidate;
          if (!V) throw new Error("IFClite's validation is not loaded in this worker");
          var done = function (result) { self.postMessage({ id: msg.id, ok: true, result: result }); };
          var failed = function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); };
          (msg.type === 'graph'
            ? V.loadSchema(msg.release).then(function (schema) { return graphOf(scan(new Uint8Array(msg.bytes), function () {}), schema.meta, msg.options || {}, report); })
            : Promise.resolve().then(function () { return validateOf(V, msg.bytes, msg.options || {}); })).then(done, failed);
        } else if (msg.type === 'tables') {
          var t = tablesOf(scan(new Uint8Array(msg.bytes), report), report);
          parts = { queue: [['elements', t.elements], ['properties', t.properties], ['quantities', t.quantities], ['entities', t.entities]], at: 0, summary: t.summary };
          self.postMessage({ id: msg.id, summary: t.summary, tables: true });
        } else if (msg.type === 'next') {
          // One chunk per request: the page writes it to SQLite before it asks for the next.
          while (parts && parts.queue.length && parts.at >= parts.queue[0][1].length) { parts.queue.shift(); parts.at = 0; }
          if (!parts || !parts.queue.length) { parts = null; self.postMessage({ id: msg.id, ok: true, result: { done: true } }); return; }
          var head = parts.queue[0];
          var rows = head[1].slice(parts.at, parts.at + 5000);
          parts.at += rows.length;
          self.postMessage({ id: msg.id, ok: true, result: { table: head[0], rows: rows } });
        }
      } catch (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); }
    };
    self.postMessage({ ready: true });
  }

  D.define('data/ifc-step', [], () => {
    let worker = null; let ready = null; let seq = 0;
    const pending = new Map();
    function ensureWorker() {
      if (worker) return ready;
      worker = D.workers.create({ namespace: 'ifc-step', source: D.workers.functionSource(dataspatiumIfcStepWorker), name: 'ifc-step' });
      ready = new Promise((resolve) => {
        worker.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.ready) { resolve(true); return; }
          const p = pending.get(msg.id);
          if (!p) return;
          if (msg.progress !== undefined) { if (p.onProgress) p.onProgress(msg.progress); return; }
          pending.delete(msg.id);
          if (msg.tables) p.resolve(msg);
          else if (msg.ok) p.resolve(msg.result);
          else p.reject(msg.error === 'notifc' ? new Error(D.t('model.err.notifc')) : new Error(msg.error));
        };
        worker.onerror = (ev) => { for (const p of pending.values()) p.reject(new Error(String((ev && ev.message) || 'IFC reader'))); pending.clear(); stop(); };
      });
      return ready;
    }
    function stop() { if (worker) { worker.terminate(); worker = null; ready = null; } }
    function call(msg, onProgress, transfer) {
      return ensureWorker().then(() => new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject, onProgress });
        worker.postMessage(Object.assign({ id }, msg), transfer || []);
      }));
    }

    /**
     * The facts of an IFC file, for the import step.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     */
    async function summary(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'summary', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The tables of an IFC file, delivered chunk by chunk so that a large model never sits in the page twice.
     * @param {Uint8Array} bytes
     * @param {{onRows: (table: 'elements'|'properties'|'quantities'|'entities', rows: any[][]) => Promise<void>, onProgress?: (share: number) => void}} options
     * @returns {Promise<any>} the summary
     */
    async function tables(bytes, options) {
      const copy = bytes.slice().buffer;
      const head = await call({ type: 'tables', bytes: copy }, options.onProgress, [copy]);
      try {
        for (;;) {
          const part = await call({ type: 'next' });
          if (part.done) break;
          await options.onRows(part.table, part.rows);
        }
      } finally { stop(); }
      return head.summary;
    }
    /**
     * The facts the climate declaration reads from the file, one row per element: [id, predefined, typePredefined, materials
     * ({kind, items: [name, thickness m, fraction, item category, material category, material id][]}), overall [height, width] m,
     * extruded volume m³, clipped, geometry ('none'|'extrusion'|'other'), parent element id, has parts, openings, host element id
     * (the element a door or window fills an opening in)]; and the materials' properties, [material id, set, name, value] (the
     * mass density in the file's values, taken as kg/m³). The worker stays for the next call.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{elements: any[][], materialProps: any[][]}>}
     */
    async function climate(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'climate', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * Every storey's plan, for the plan view (viz/ol-storey): {storeys: [{id, name, elevation, frame: {origin, angle}, axes: [{id,
     * guid, type, name, pts}], outlines: [{id, guid, type, name, from: 'footprint'|'body', rings}], grids: [{id, tag, pts}], fills:
     * [{id, guid, type, name, tag, width, operation, origin, angle}] (the doors and windows with their frames, for the drawings), unread:
     * {type: count}}]}, the points in metres in the storey's plane, the storeys from the lowest; a grid's axes (IfcGridAxis) are on
     * its storey, or on every storey when it stands on the building or the site. The worker stays for the next call.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{storeys: any[]}>}
     */
    async function plan(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'plan', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The model's terrains (IfcGeographicElement TERRAIN), for Modellera's Terräng from another model (K5): {terrains: [{id, name,
     * points: [x, y, z, …], triangles: [i, j, k, …]}], unread}, the points in metres in the model's world (its placements, before
     * any map conversion), the triangles from its face sets (polygons fanned), `unread` the items of a 'Body' it could not read.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{terrains: Array<{id: number, name: string|null, points: number[], triangles: number[]}>, unread: number}>}
     */
    async function terrains(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'terrain', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * What in an IFC file can be personal data (the review before sharing, data/share-scan): `persons` and `organizations` (with
     * addresses) as {id, label}, `owner` {count, users, applications} for the owner histories whose user is a person, `header` the
     * FILE_NAME author, organisation and authorisation, `actors` (IfcOccupant, and IfcActor that names a person) as {id, type, label}, and `texts`, the
     * strings in Name, Description and properties that may hold an e-mail address or an identity number. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{persons: any[], organizations: any[], owner: {count: number, users: string[], applications: string[]}, header: string[], actors: any[], texts: string[]}>}
     */
    async function personal(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'personal', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The file with the STEP id guard of `floor` written in when its own highest id and its guards' are below it (decision F70 d),
     * or null when it needs none; with `always` (decision F193 a) a guard of the highest id unless the file already ends on one. The
     * worker stays. @param {Uint8Array} bytes @param {number} floor @param {{always?: boolean}} [options]
     * @returns {Promise<Uint8Array|null>}
     */
    async function withGuard(bytes, floor, options = {}) {
      const copy = bytes.slice().buffer;
      const r = await call({ type: 'guard', bytes: copy, floor: Math.floor(Number(floor) || 0), always: !!options.always }, null, [copy]);
      return r && r.bytes ? new Uint8Array(r.bytes) : null;
    }
    /**
     * What a changed file does to a model's STEP ids, compared with its file before and the highest id it has had (idCheckOf in the
     * worker): {floor, topAfter, guardLost, added, removed, reused: [{id, type}], reusedCount, regid: [{id, type, before, after}],
     * regidCount}. The worker stays. @param {Uint8Array} before @param {Uint8Array} after @param {number} known @returns {Promise<any>}
     */
    async function idCheck(before, after, known) {
      const a = before.slice().buffer; const b = after.slice().buffer;
      return call({ type: 'idcheck', before: a, after: b, floor: Number(known) || 0 }, null, [a, b]);
    }
    /**
     * The classification systems and classes of an IFC file (classesOf in the worker), for a library of classes: {systems: [{id,
     * name, edition, source, uri}], classes: [{id, code, name, uri, parent, system}]}. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{systems: any[], classes: any[]}>}
     */
    async function classes(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'classes', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The types of an IFC file (typesOf in the worker), for a library of types: {types: [{guid, name, ifcClass, predefinedType,
     * description, origin}]}, origin the library a type was taken from ({library, version}) or null. The worker stays. @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{types: any[]}>}
     */
    async function types(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'types', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The property set templates of an IFC file's own (templatesOf in the worker): {templates: [{guid, name, description,
     * templateType, applicable, properties: [{name, description, measure, values}]}]}. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options] @returns {Promise<{templates: any[]}>}
     */
    async function templates(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'templates', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * The model's structures for the Struktur view (structuresOf in the worker; data/model-structure makes the trees): {schema, nodes:
     * {key: {c, n, g?, p?, z?, x?, s?, ref?}}, structures: {id: [[parent, child, note?]]}, present: [{id, nodes, elements}]}, a key a
     * STEP id or a string for a node IFC has no entity for. The worker stays.
     * @param {Uint8Array} bytes @param {{onProgress?: (share: number) => void}} [options]
     * @returns {Promise<{schema: string, nodes: Object<string, any>, structures: Object<string, any[][]>, present: {id: string, nodes: number, elements: number}[]}>}
     */
    async function structures(bytes, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'structures', bytes: copy }, options.onProgress, [copy]);
    }
    /**
     * What a writer needs to add entities to an IFC file (anchorsOf in the worker): {schema, maxId, project, found: {GlobalId: STEP
     * id}} for the given GlobalIds. The worker stays. @param {Uint8Array} bytes @param {string[]} guids
     * @returns {Promise<{schema: string, maxId: number, project: number|null, found: Object<string, number>}>}
     */
    async function anchors(bytes, guids) {
      const copy = bytes.slice().buffer;
      return call({ type: 'anchors', bytes: copy, guids: (guids || []).map(String) }, null, [copy]);
    }
    /**
     * The control plan in an IFC file (controlPlanOf in the worker), in IFC's terms, or null: the IfcWorkPlan with the given
     * GlobalId, else the first whose ObjectType is ControlPlan; with `owned`, also what of the file is the plan's ({ranges: [[from, to,
     * GlobalId|null]], ids: {GlobalId: STEP id}, referenced: [GlobalId]}). The worker stays. @param {Uint8Array} bytes @param {string} [guid]
     * @param {{owned?: boolean}} [options] @returns {Promise<any>}
     */
    async function controlPlan(bytes, guid, options = {}) {
      const copy = bytes.slice().buffer;
      return call({ type: 'controlplan', bytes: copy, guid: guid ? String(guid) : '', owned: !!options.owned }, null, [copy]);
    }
    /** The release of IFClite's tables (vendor ifc-lite-validate) for the graph, by the start of a file's schema name; IFC 4.3's also for IFC4X1 and IFC4X2, as web-ifc did. */
    const GRAPH_SCHEMAS = [['IFC2X3', 'IFC2X3'], ['IFC4X', 'IFC4X3'], ['IFC4', 'IFC4']];
    /** A file's FILE_SCHEMA name in upper case, and whether it is a STEP file at all. @param {Uint8Array} bytes */
    function fileSchemaOf(bytes) {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
      return { name: ((/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(head) || [])[1] || '').toUpperCase(), step: /ISO-10303-21/.test(head.slice(0, 2048)) };
    }
    /**
     * One job in a worker of its own whose source begins with IFClite's validation (its classic script, 3.6 MB, with the tables
     * and rules of the three schemas), so that the reader's worker stays small; the worker ends with the job.
     * @param {string} type @param {Uint8Array} bytes @param {object} fields @param {((p: any) => void)|undefined} onProgress @param {string} name
     */
    async function withValidation(type, bytes, fields, onProgress, name) {
      const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + D.workers.functionSource(dataspatiumIfcStepWorker);
      const own = D.workers.create({ namespace: 'ifc-step', source, name });
      try {
        return await new Promise((resolve, reject) => {
          const copy = bytes.slice().buffer;
          own.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) { own.postMessage(Object.assign({ id: 1, type, bytes: copy }, fields), [copy]); return; }
            if (msg.progress !== undefined) { if (onProgress) onProgress(msg.progress); return; }
            if (msg.ok) resolve(msg.result);
            else reject(msg.error === 'notifc' ? new Error(D.t('model.err.notifc')) : new Error(msg.error));
          };
          own.onerror = (ev) => reject(new Error(String((ev && ev.message) || name)));
        });
      } finally { own.terminate(); }
    }
    /**
     * The IFC graph of a file as IFC-DB keeps it in a server's database (IB-07), from IFClite's schema tables for the file's schema
     * (IFC2X3, IFC4 or IFC 4.3): nodes with all their labels and properties, and relationships both ways.
     * @param {Uint8Array} bytes
     * @param {{modelId?: string, geometry?: string[], onProgress?: (p: {phase: string, done: number, total: number}) => void}} [options]
     *   `geometry`: the classes left out with their subclasses (data/ifc-graph GEOMETRY_LABELS)
     * @returns {Promise<{schema: string, fileSchema: string, nodes: any[], edges: any[], lines: number, skipped: number, unknown: number}>}
     */
    async function graph(bytes, options = {}) {
      const file = fileSchemaOf(bytes);
      const release = GRAPH_SCHEMAS.find((x) => file.name.startsWith(x[0]));
      if (!release) throw new Error(D.t(file.step ? 'model.graph.err.schema' : 'model.err.notifc', { schema: file.name || '?' }));
      return withValidation('graph', bytes, { release: release[1], options: { modelId: options.modelId || '', geometry: options.geometry || [] } }, options.onProgress, 'ifc-graph');
    }
    /**
     * A model's file tried against its EXPRESS schema with IFClite's validation, without Python: every WHERE, UNIQUE, INVERSE and
     * global rule of IFC2X3, IFC4 or IFC 4.3 (IFC4X3_ADD1 and ADD2 too) and the schema itself (types, counts, mandatory attributes,
     * GlobalIds). Another schema gives `schema: 'unsupported'` with one finding. At most 20 000 findings are returned; `total` counts all.
     * @param {Uint8Array} bytes @param {{rules?: boolean}} [options] `rules: false` keeps to the schema itself and the header
     * @returns {Promise<{schema: string, schemaNote: string|null, identifiers: string[], valid: boolean, total: number, instances: number,
     *   findings: {category: string, rule: string|null, id: number|null, entity: string|null, guid: string|null, attribute: string|null, message: string}[]}>}
     */
    async function validate(bytes, options = {}) {
      if (!fileSchemaOf(bytes).step) throw new Error(D.t('model.err.notifc'));
      return withValidation('validate', bytes, { options: { rules: options.rules !== false } }, undefined, 'ifc-validate');
    }
    /** IFC's alphabet for a GlobalId: 128 bits in 22 characters, the first carrying two of them. */
    const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    /** A new GlobalId from 128 random bits. @returns {string} */
    function newGlobalId() {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      let n = 0n;
      for (const x of b) n = (n << 8n) | BigInt(x);
      let s = '';
      for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; }
      return s;
    }
    /**
     * A GlobalId as the UUID it compresses (lower case, with dashes), or null when it is not 22 of IFC's characters.
     * @param {string} g @returns {string|null}
     */
    function uuidOf(g) {
      const s = String(g || '');
      if (!/^[0-3][0-9A-Za-z_$]{21}$/.test(s)) return null;
      let n = 0n;
      for (const ch of s) n = (n << 6n) | BigInt(B64.indexOf(ch));
      const hex = n.toString(16).padStart(32, '0');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    /** 128 bits as IFC's 22 characters. @param {bigint} n */
    function compress(n) {
      let s = '';
      for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; }
      return s;
    }
    /**
     * The same GlobalId for the same key wherever and whenever it is made (F526 a): a UUID's own 128 bits, as IFC compresses a UUID,
     * else 128 bits mixed from the key's characters (four FNV-1a lanes with different starts, each finished with MurmurHash3's fmix32).
     * Not a secret: only so that two exports of the same thing name it the same. @param {string} key @returns {string}
     */
    function globalIdOf(key) {
      const k = String(key);
      const hex = k.replace(/-/g, '');
      if (/^[0-9a-f]{32}$/i.test(hex) && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return compress(BigInt('0x' + hex));
      const lanes = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
      for (let i = 0; i < k.length; i++) {
        const c = k.charCodeAt(i);
        for (let j = 0; j < 4; j++) lanes[j] = Math.imul(lanes[j] ^ c ^ (j * 0x5bd1), 0x01000193) >>> 0;
      }
      const fmix = (h) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
      let n = 0n;
      for (let j = 0; j < 4; j++) n = (n << 32n) | BigInt(fmix((lanes[j] + Math.imul(lanes[(j + 1) % 4], j + 1)) >>> 0));
      return compress(n);
    }
    /**
     * A STEP string: quotes doubled, a backslash doubled, and every character beyond printable ASCII written as \X2\…\X0\ (UTF-16).
     * @param {any} v @param {number} [max] the most characters kept @returns {string}
     */
    function stepString(v, max = 2000) {
      let out = '';
      for (const ch of Array.from(String(v === null || v === undefined ? '' : v)).slice(0, max)) {
        const c = ch.codePointAt(0) || 0;
        if (c === 39) out += "''";
        else if (c === 92) out += '\\\\';
        else if (c >= 32 && c <= 126) out += ch;
        else if (c < 32) out += ' ';
        else {
          let hex = '';
          for (let i = 0; i < ch.length; i++) hex += ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
          out += '\\X2\\' + hex + '\\X0\\';
        }
      }
      return `'${out}'`;
    }
    return { summary, tables, climate, plan, terrains, personal, classes, types, templates, structures, anchors, controlPlan, graph, validate, withGuard, idCheck, stop, newGlobalId, globalIdOf, uuidOf, stepString };
  });
})();
