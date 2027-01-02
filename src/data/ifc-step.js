// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's own reader for IFC files (ISO 10303-21, "STEP"), in a worker: one fast pass over the bytes records where
 * every entity is, then only the entities that matter are parsed. It gives the file's facts (schema, project, units,
 * counts per entity type) and the tables of a model dataset: the elements with storey, type, material and
 * classification, their properties and quantities (inherited from the type too) and the non-geometric entities with
 * their raw attributes. Quantities are converted to SI units with the project's unit assignment. For the review before
 * sharing it also lists what in the file can be personal data (personalOf), and before the AI reads the model the text that looks like
 * instructions to an AI (injectionOf). For a model edited in another program (data/ifc-edit) it
 * writes the STEP id guard into the outgoing file (guardedOf) and compares the file that came back with the model's (idCheckOf), and it writes some of the elements as a file of their own (partOf).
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
    var WORDS = ['Standard', 'Case', 'Building', 'Element', 'Proxy', 'Storey', 'Curtain', 'Wall', 'Slab', 'Beam', 'Column', 'Door', 'Window', 'Roof', 'Stair', 'Flight', 'Ramp', 'Railing', 'Covering', 'Member', 'Plate', 'Footing', 'Pile', 'Space', 'Site', 'Spatial', 'Zone', 'Flow', 'Terminal', 'Segment', 'Fitting', 'Controller', 'Moving', 'Storage', 'Treatment', 'Energy', 'Conversion', 'Device', 'Distribution', 'Chamber', 'Port', 'Furnishing', 'Furniture', 'System', 'Opening', 'Virtual', 'Annotation', 'Grid', 'Transport', 'Geographic', 'Civil', 'Discrete', 'Accessory', 'Fastener', 'Mechanical', 'Reinforcing', 'Bar', 'Mesh', 'Tendon', 'Anchor', 'Sensor', 'Actuator', 'Alarm', 'Air', 'Terminal', 'Box', 'Duct', 'Silencer', 'Pipe', 'Cable', 'Carrier', 'Junction', 'Fan', 'Pump', 'Valve', 'Tank', 'Boiler', 'Chiller', 'Coil', 'Compressor', 'Condenser', 'Cooling', 'Tower', 'Damper', 'Filter', 'Fire', 'Suppression', 'Heat', 'Exchanger', 'Humidifier', 'Lamp', 'Light', 'Fixture', 'Motor', 'Connection', 'Outlet', 'Sanitary', 'Stack', 'Switching', 'Transformer', 'Tube', 'Bundle', 'Unitary', 'Equipment', 'Evaporative', 'Cooler', 'Evaporator', 'Electric', 'Appliance', 'Distribution', 'Board', 'Flow', 'Instrument', 'Interceptor', 'Medical', 'Audio', 'Visual', 'Communications', 'Protective', 'Unit', 'Solar', 'Waste', 'Burner', 'Cogeneration', 'Bridge', 'Part', 'Facility', 'Road', 'Railway', 'Rail', 'Marine', 'Alignment', 'Earthworks', 'Cut', 'Fill', 'Kerb', 'Pavement', 'Course', 'Mooring', 'Navigational', 'Sign', 'Signal', 'Vibration', 'Isolator', 'Damper', 'Impact', 'Protection', 'Deep', 'Foundation', 'Structural', 'Surface', 'Curve', 'Action', 'Reaction', 'Load', 'Linear', 'Planar', 'Point', 'Assembly', 'Geotechnical', 'Stratum', 'Tank', 'Project', 'Library', 'Type', 'Style', 'Shading', 'Chimney', 'Building', 'Systems', 'Cartesian', 'Direction', 'Axis', 'Placement', 'Local', 'Shape', 'Representation', 'Product', 'Definition', 'Property', 'Set', 'Single', 'Value', 'Enumerated', 'Bounded', 'List', 'Complex', 'Quantity', 'Length', 'Area', 'Volume', 'Count', 'Weight', 'Time', 'Material', 'Layer', 'Usage', 'Constituent', 'Profile', 'Classification', 'Reference', 'Unit', 'Assignment', 'Conversion', 'Based', 'Measure', 'With', 'Poly', 'Loop', 'Line', 'Closed', 'Connected', 'Open', 'Face', 'Bound', 'Outer', 'Polygonal', 'Half', 'Boolean', 'Clipping', 'Result', 'Extruded', 'Swept', 'Revolved', 'Solid', 'Mapped', 'Geometric', 'Context', 'Sub', 'Person', 'Organization', 'And', 'Application', 'Owner', 'History', 'Styled', 'Item', 'Presentation', 'Assignment', 'Colour', 'Rgb', 'Rendering', 'Rectangle', 'Circle', 'Arbitrary', 'Rel', 'Aggregates', 'Contained', 'In', 'Structure', 'Defines', 'By', 'Associates', 'Properties', 'Voids', 'Fills', 'Nests', 'Connects', 'Elements', 'Space', 'Boundary', 'Assigns', 'To', 'Group', 'Actor', 'Role', 'Address', 'Telecom', 'Postal', 'Trimmed', 'Composite', 'Segment', 'Vertex', 'Edge', 'Oriented', 'Tessellated', 'Triangulated', 'Indexed', 'Spline', 'With', 'Knots', 'Rational', 'Advanced', 'Brep', 'Faceted', 'Manifold', 'Shell', 'Based', 'Model', 'Transformation', 'Operator', 'Three', 'Two', 'Dimensional', 'Derived', 'Exponent', 'Si', 'Text', 'Literal', 'Annotation', 'Fill', 'Hatching', 'Tank', 'Calendar', 'Date', 'Local', 'Coordinated', 'Offset', 'Of', 'Plane', 'Vector', 'Ellipse', 'Curve', 'Master', 'Cross', 'Section', 'Shape', 'Hollow', 'Round', 'Beam', 'Lining', 'Panel', 'Permeable', 'Reinforcement', 'Definition', 'Horizontal', 'Vertical', 'Cant', 'Expression', 'Distance', 'Gradient', 'Sectioned', 'Fixed', 'Directrix', 'Referent', 'Clothoid', 'Spiral', 'Polynomial', 'Cosine', 'Sine', 'Non', 'Uniform', 'Parameter', 'Along', 'Course', 'Earthworks', 'Element', 'Tunnel', 'Positioning', 'Built', 'Elemented'];
    var ROOT_NOT_PRODUCT = /^(IFCREL|IFCPROPERTY|IFCELEMENTQUANTITY|IFCPROJECT|IFCCONTEXT|IFCTYPEOBJECT)|(TYPE|STYLE|TEMPLATE|PROPERTIES)$/;
    var NOT_ELEMENT = { IFCOPENINGELEMENT: 1, IFCOPENINGSTANDARDCASE: 1, IFCDISTRIBUTIONPORT: 1, IFCVIRTUALELEMENT: 1, IFCGRID: 1, IFCANNOTATION: 1, IFCALIGNMENT: 1, IFCALIGNMENTHORIZONTAL: 1, IFCALIGNMENTVERTICAL: 1, IFCALIGNMENTSEGMENT: 1, IFCALIGNMENTCANT: 1, IFCREFERENT: 1, IFCSTRUCTURALANALYSISMODEL: 1, IFCASSET: 1 };
    /** The parts of an analysis model (nodes, members, loads): rows of the table, but no building elements (G366). */
    var ANALYSED = /^IFCSTRUCTURAL/;
    // A whole whose place and form are its parts' may have neither of its own, and is an element all the same (P-2501).
    var WHOLE = /^IFC(ELEMENTASSEMBLY|STAIR|RAMP|ROOF|CURTAINWALL)$/;
    /** What an element may lie in instead of a storey (IFC 4.3): the facilities and their parts. */
    var FACILITIES = ['IFCROAD', 'IFCRAILWAY', 'IFCBRIDGE', 'IFCMARINEFACILITY', 'IFCFACILITY', 'IFCROADPART', 'IFCRAILWAYPART', 'IFCBRIDGEPART', 'IFCMARINEPART', 'IFCFACILITYPARTCOMMON'];
    var STRUCTURE = /^IFC(SITE|BUILDING|BUILDINGSTOREY|FACILITY|FACILITYPART|FACILITYPARTCOMMON|BRIDGE|BRIDGEPART|ROAD|ROADPART|RAILWAY|RAILWAYPART|MARINEFACILITY|MARINEPART|SPATIALZONE)$/;
    var ROOMS = /^IFC(SPACE|EXTERNALSPATIALELEMENT)$/;
    // The documents (IfcDocumentInformation and its references) too, for the title blocks of the drawings (viz/model-sheets, K7), and
    // IFC2X3's dates, which are entities of their own (P-1759). The libraries too, for what was fetched from another file (data/flat-source).
    var KEPT = /^IFC(PROPERTY|QUANTITY|PHYSICALCOMPLEXQUANTITY|COMPLEXPROPERTY|MATERIAL|CLASSIFICATION|SIUNIT|CONVERSIONBASEDUNIT|UNITASSIGNMENT|MEASUREWITHUNIT|DOCUMENT|LIBRARY(REFERENCE|INFORMATION)|CALENDARDATE|DATEANDTIME)/;

    var pretty = {};
    /** A class's name as IFC writes it (data/ifc-names, whose source comes before this one); a class no schema has is split into the words known here. */
    function prettyType(name) {
      return pretty[name] || (pretty[name] = dataspatiumIfcNames.of(name) || guessed(name));
    }
    function guessed(name) {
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

    // The text of some bytes, without a view of the file's buffer for each of them: a model has millions of short values, and what was
    // made to read one was several times larger than the value (P-3274).
    var FEW = []; for (var few = 0; few <= 64; few++) { FEW.push([]); for (var fi = 0; fi < few; fi++) FEW[few].push(0); }
    function latinOf(b, from, to) {
      var n = to - from;
      if (n > 64) return n < 8192 ? String.fromCharCode.apply(null, b.subarray(from, to)) : new TextDecoder('latin1').decode(b.subarray(from, to));
      var codes = FEW[n]; for (var i = 0; i < n; i++) codes[i] = b[from + i];
      return String.fromCharCode.apply(null, codes);
    }
    /** An enumeration's or a type's word: a file has few, over and over, so the same text is given again. */
    var SEEN = []; for (var si = 0; si < 512; si++) SEEN.push('');
    function wordOf(b, from, to) {
      var h = to - from; for (var i = from; i < to; i++) h = (h * 31 + b[i]) & 0xffffff;
      var had = SEEN[h & 511]; var same = had.length === to - from;
      for (var j = 0; same && j < had.length; j++) same = had.charCodeAt(j) === b[from + j];
      return same ? had : (SEEN[h & 511] = latinOf(b, from, to));
    }
    var TENS = []; for (var ten = 0; ten <= 22; ten++) TENS.push(Number('1e' + ten));
    /** A number as parseFloat reads it. Up to 15 digits and a power of ten within 22 are both exact, so that one division or product is rounded as parseFloat rounds; the rest it reads itself. */
    function numberOf(b, from, to) {
      var i = from; var c = b[i]; var minus = c === 45; if (minus || c === 43) i++;
      var m = 0; var digits = 0; var any = false; var power = 0;
      for (; i < to && (c = b[i]) >= 48 && c <= 57; i++) { any = true; if (m || c > 48) digits++; m = m * 10 + c - 48; }
      if (i < to && b[i] === 46) for (i++; i < to && (c = b[i]) >= 48 && c <= 57; i++) { any = true; if (m || c > 48) digits++; m = m * 10 + c - 48; power--; }
      if (any && i < to && (b[i] === 69 || b[i] === 101)) {
        var down = b[++i] === 45; if (down || b[i] === 43) i++;
        var e = 0; var given = false; for (; i < to && (c = b[i]) >= 48 && c <= 57; i++) { given = true; e = e * 10 + c - 48; }
        if (!given) any = false; power += down ? -e : e;
      }
      if (!any || i < to || digits > 15 || power > 22 || power < -22) return parseFloat(latinOf(b, from, to));
      m = power < 0 ? m / TENS[-power] : m * TENS[power];
      return minus ? -m : m;
    }

    function decodeString(b, from, to) {
      var ascii = true; var plain = true;
      for (var i = from; i < to; i++) { var c = b[i]; if (c >= 128) { ascii = false; break; } if (c === 92 || c === 39) plain = false; }
      var s;
      if (ascii) s = latinOf(b, from, to);
      else {
        plain = false;
        try { s = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(from, to)); } catch (_e) { s = new TextDecoder('latin1').decode(b.subarray(from, to)); }
      }
      if (plain) return s;
      s = s.replace(/''/g, "'");
      if (s.indexOf('\\') < 0) return s;
      s = s.replace(/\\X2\\([0-9A-Fa-f]+)\\X0\\/g, function (_m, hex) { var o = ''; for (var i = 0; i + 4 <= hex.length; i += 4) o += String.fromCharCode(parseInt(hex.substr(i, 4), 16)); return o; });
      s = s.replace(/\\X4\\([0-9A-Fa-f]+)\\X0\\/g, function (_m, hex) { var o = ''; for (var i = 0; i + 8 <= hex.length; i += 8) { var p = parseInt(hex.substr(i, 8), 16); o += p <= 0x10ffff ? String.fromCodePoint(p) : '\ufffd'; } return o; });
      s = s.replace(/\\X\\([0-9A-Fa-f]{2})/g, function (_m, hex) { return String.fromCharCode(parseInt(hex, 16)); });
      s = s.replace(/\\P[A-I]\\/g, '');
      s = s.replace(/\\S\\(.)/g, function (_m, ch) { return String.fromCharCode(ch.charCodeAt(0) + 128); });
      return s.replace(/\\\\/g, '\\');
    }

    // Where the reading of an entity's attributes is: kept here and not in functions made anew for each of a model's millions of entities.
    var NONE = new Uint8Array(0); var bytesIn = NONE; var posIn = 0; var endIn = 0;
    /** The attributes of one entity: strings, numbers, null, {r: id}, {e: 'ENUM'}, {t: 'IFCLABEL', v: value} and arrays. */
    function argsOf(f, k) {
      bytesIn = f.b; posIn = f.starts[k]; endIn = f.ends[k];
      // The file is let go again: a worker that waits is not to hold it.
      try { return listIn(); } finally { bytesIn = NONE; }
    }
    function skipIn() { while (posIn < endIn && bytesIn[posIn] <= 32) posIn++; }
    function listIn() {
      posIn++;
      var out = [];
      skipIn();
      if (bytesIn[posIn] === 41) { posIn++; return out; }
      while (posIn < endIn) {
        out.push(valueIn());
        skipIn();
        if (bytesIn[posIn] === 44) { posIn++; continue; }
        if (bytesIn[posIn] === 41) { posIn++; break; }
        break;
      }
      return out;
    }
    function valueIn() {
      skipIn();
      var b = bytesIn; var end = endIn; var c = b[posIn];
      if (c === 35) { posIn++; var id = 0; while ((c = b[posIn]) >= 48 && c <= 57) { id = id * 10 + c - 48; posIn++; } return { r: id }; }
      if (c === 39) {
        var from = ++posIn;
        while (posIn < end) { if (b[posIn] === 39) { if (b[posIn + 1] === 39) { posIn += 2; continue; } break; } posIn++; }
        var s = decodeString(b, from, posIn);
        posIn++;
        return s;
      }
      if (c === 36 || c === 42) { posIn++; return null; }
      if (c === 46) { var e0 = ++posIn; while (posIn < end && b[posIn] !== 46) posIn++; var en = wordOf(b, e0, posIn); posIn++; return { e: en }; }
      if (c === 40) return listIn();
      if ((c >= 48 && c <= 57) || c === 45 || c === 43) {
        var n0 = posIn; posIn++;
        while (posIn < end && ((c = b[posIn]) >= 48 && c <= 57 || c === 46 || c === 69 || c === 101 || c === 45 || c === 43)) posIn++;
        return numberOf(b, n0, posIn);
      }
      if (c === 34) { var h0 = ++posIn; while (posIn < end && b[posIn] !== 34) posIn++; var hx = ''; for (var hc = h0; hc < posIn; hc += 8192) hx += String.fromCharCode.apply(null, b.subarray(hc, Math.min(posIn, hc + 8192))); posIn++; return hx; }
      var t0 = posIn;
      while (posIn < end && (c = b[posIn]) !== 40 && c !== 44 && c !== 41 && c > 32) posIn++;
      var name = wordOf(b, t0, posIn).toUpperCase();
      skipIn();
      if (b[posIn] === 40) { var inner = listIn(); return { t: name, v: inner.length === 1 ? inner[0] : inner }; }
      return name ? { t: name, v: null } : null;
    }

    function headerFacts(f) {
      var h = f.header;
      var schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(h) || [])[1] || '';
      var fileName = /FILE_NAME\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*\(([^)]*)\)\s*,\s*\(([^)]*)\)\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/.exec(h);
      return { schema: schema, name: fileName ? fileName[1].replace(/''/g, "'") : '', timestamp: fileName ? fileName[2] : '', preprocessor: fileName ? fileName[5] : '', application: fileName ? fileName[6] : '' };
    }

    /** Conversion factors to SI and display names of the project's units, and `angle`, the radians of its plane angle unit. */
    function projectUnits(f, rootedOf) {
      var factors = { LENGTHUNIT: 1, AREAUNIT: 1, VOLUMEUNIT: 1, MASSUNIT: 1, TIMEUNIT: 1 };
      var names = { LENGTHUNIT: 'm', AREAUNIT: 'm²', VOLUMEUNIT: 'm³', MASSUNIT: 'kg', TIMEUNIT: 's' };
      // The radians of the plane angle unit (IFC's default the radian), which a circle's trims by parameter are given in.
      var angle = 1; var given = {};
      var project = rootedOf('IFCPROJECT')[0];
      if (project === undefined) return { factors: factors, names: names, angle: angle, given: given };
      var a = argsOf(f, project);
      var assign = a[8] && a[8].r ? a[8].r : null;
      if (!assign) return { factors: factors, names: names, angle: angle, given: given };
      var units = argsOf(f, f.indexOf[assign])[0] || [];
      for (var i = 0; i < units.length; i++) {
        if (!units[i] || !units[i].r) continue;
        var info = unitInfo(f, units[i].r);
        if (info && info.kind && Object.prototype.hasOwnProperty.call(factors, info.kind)) { factors[info.kind] = info.factor; given[info.kind] = true; names[info.kind] = info.label; }
        if (info && info.kind === 'PLANEANGLEUNIT' && info.factor > 0 && isFinite(info.factor)) angle = info.factor;
      }
      return { factors: factors, names: names, angle: angle, given: given };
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
        if (k === undefined || k < 0 || !/^IFCL(OCAL|INEAR)PLACEMENT$/.test(f.typeNames[f.types[k]])) return null;
        var a = argsOf(f, k); if (f.typeNames[f.types[k]] === 'IFCLINEARPLACEMENT') a = [a[0], a[2]]; // along a line: its CartesianPosition says where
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
     * The height of a storey above its building's zero, in file units (P-1026): its Elevation, or in IFC4.3, which deprecates that, its
     * placement's height less the building's (the IfcBuilding above it by IfcRelAggregates), as the core writes and reads it. The world's
     * height is the placement's own (placementFrame). Null when neither says it.
     * @returns {(k: number, a?: any[]) => number|null} by the storey's record number
     */
    function storeyLevels(f, rooted) {
      var up = null; var bases = new Map();
      var baseOf = function (id) {
        if (!up) {
          up = new Map();
          rooted.of('IFCRELAGGREGATES').forEach(function (k) {
            var a = argsOf(f, k); var from = a[4] && a[4].r;
            if (from !== undefined && from !== null && Array.isArray(a[5])) a[5].forEach(function (v) { if (v && v.r !== undefined) up.set(v.r, from); });
          });
        }
        for (var x = up.get(id), guard = 0; x !== undefined && guard < 64; x = up.get(x), guard++) {
          var k = f.indexOf[x];
          if (k === undefined || k < 0) return 0;
          if (f.typeNames[f.types[k]] !== 'IFCBUILDING') continue;
          if (!bases.has(x)) bases.set(x, placementZ(f, argsOf(f, k)[5]) || 0);
          return bases.get(x);
        }
        return 0;
      };
      return function (k, args) {
        var a = args || argsOf(f, k);
        if (typeof a[9] === 'number') return a[9];
        var z = placementZ(f, a[5]);
        return z === null ? null : z - baseOf(f.ids[k]);
      };
    }

    /**
     * An object placement carried by the placements around it, from the outermost in. What a placement around another came to is kept on
     * the file and read once: a storey's is around everything in it (P-3274). As many as 2048 are kept, and 64 deep is the most followed.
     * @param {any} f @param {any} ref @param {'turns'|'fulls'} kind @param {any} start the world
     * @param {(p: any[], two: boolean) => any} ownOf a placement in the one around it, from its IfcAxis2Placement's attributes; null when it cannot be read
     * @param {(around: any, own: any) => any} join a new one, neither changed
     */
    function placedIn(f, ref, kind, start, ownOf, join) {
      if (!ref || ref.r === undefined) return null;
      var known = f[kind] || (f[kind] = new Map()); var chain = []; var ids = []; var m = start; var deep = 0;
      for (var depth = 0; ref && ref.r !== undefined && depth < 64; depth++) {
        var had = depth ? known.get(ref.r) : null;
        if (had && had.deep + depth <= 64) { m = had.m; deep = had.deep; ref = null; break; }
        var k = f.indexOf[ref.r];
        if (k === undefined || k < 0 || !/^IFCL(OCAL|INEAR)PLACEMENT$/.test(f.typeNames[f.types[k]])) return null;
        var a = argsOf(f, k); if (f.typeNames[f.types[k]] === 'IFCLINEARPLACEMENT') a = [a[0], a[2]]; // along a line: its CartesianPosition says where
        var pk = a[1] && a[1].r !== undefined ? f.indexOf[a[1].r] : -1;
        if (pk === undefined || pk < 0) return null;
        var own = ownOf(argsOf(f, pk), f.typeNames[f.types[pk]] === 'IFCAXIS2PLACEMENT2D');
        if (!own) return null;
        chain.push(own); ids.push(ref.r); ref = a[0];
      }
      var whole = !ref || ref.r === undefined;
      for (var i = chain.length - 1; i >= 0; i--) {
        m = join(m, chain[i]); deep++;
        if (i && whole) { if (known.size >= 2048) known.clear(); known.set(ids[i], { m: m, deep: deep }); }
      }
      return m;
    }

    /**
     * Where an object placement lies in the world, along its IfcLocalPlacement chain: its origin [x, y, z] and the angle of its X axis
     * from the world's X axis about Z, in radians, in file units. A tilt (an Axis other than Z up) is left aside, as for a storey.
     * Null without a placement or for one the reader cannot follow.
     */
    function placementFrame(f, ref) {
      var first = function (v) { return v && v.r !== undefined && f.indexOf[v.r] >= 0 ? argsOf(f, f.indexOf[v.r])[0] : null; };
      var got = placedIn(f, ref, 'turns', { x: 0, y: 0, z: 0, angle: 0 }, function (p) {
        var at = first(p[0]); var dir = first(p[2]);
        return { x: Array.isArray(at) && typeof at[0] === 'number' ? at[0] : 0, y: Array.isArray(at) && typeof at[1] === 'number' ? at[1] : 0, z: Array.isArray(at) && typeof at[2] === 'number' ? at[2] : 0,
          angle: Array.isArray(dir) && typeof dir[0] === 'number' && typeof dir[1] === 'number' && (dir[0] || dir[1]) ? Math.atan2(dir[1], dir[0]) : 0 };
      }, function (m, c) {
        // Each local origin turned by the angles of the placements around it.
        var cos = Math.cos(m.angle); var sin = Math.sin(m.angle);
        return { x: m.x + (cos * c.x - sin * c.y), y: m.y + (sin * c.x + cos * c.y), z: m.z + c.z, angle: m.angle + c.angle };
      });
      return got && { origin: [got.x, got.y, got.z], angle: got.angle };
    }

    /**
     * An object placement's full frame in the world along its IfcLocalPlacement chain: its origin and its three axes {o, x, y, z},
     * in file units, with its tilts and a Z axis turned down kept (a covering under a slab, a part laid in a sloping roof's plane,
     * which placementFrame's turn about Z alone would draw mirrored or too long in plan). `bent` says whether any placement of the
     * chain has an Axis other than straight up. Null without a placement or for one the reader cannot follow.
     * @returns {{o: number[], x: number[], y: number[], z: number[], bent: boolean}|null}
     */
    function placementMatrix(f, ref) {
      var vec = function (r) { var k = r && r.r !== undefined ? f.indexOf[r.r] : -1; var c = k !== undefined && k >= 0 ? argsOf(f, k)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
      return placedIn(f, ref, 'fulls', { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], bent: false }, function (p, two) {
        var z = two ? [0, 0, 1] : unit(vec(p[1]) || [0, 0, 1]);
        var r = (two ? vec(p[1]) : vec(p[2])) || [1, 0, 0];
        if (!z) return null;
        var d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2];
        var x = unit([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]) || unit(Math.abs(z[0]) < 0.9 ? [1 - z[0] * z[0], -z[0] * z[1], -z[0] * z[2]] : [-z[1] * z[0], 1 - z[1] * z[1], -z[1] * z[2]]);
        if (!x) return null;
        return { o: vec(p[0]) || [0, 0, 0], x: x, y: [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z: z, bent: Math.abs(z[0]) > 1e-9 || Math.abs(z[1]) > 1e-9 || z[2] < 0 };
      }, function (m, c) {
        // Each local frame carried by the frames around it.
        var turn = function (v) { return [m.x[0] * v[0] + m.y[0] * v[1] + m.z[0] * v[2], m.x[1] * v[0] + m.y[1] * v[1] + m.z[1] * v[2], m.x[2] * v[0] + m.y[2] * v[1] + m.z[2] * v[2]]; };
        var o = turn(c.o);
        return { o: [m.o[0] + o[0], m.o[1] + o[1], m.o[2] + o[2]], x: turn(c.x), y: turn(c.y), z: turn(c.z), bent: m.bent || c.bent };
      });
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

    /**
     * The storey a part of a whole stands in when the whole goes over several (the core's _part_storey, 1.71.0): the whole is contained
     * in one, and a part in another is referenced there (IfcRelReferencedInSpatialStructure). Of those and the whole's own, the one whose
     * level lies nearest the part's origin, the lower of two as near; a reference of what is contained itself says nothing.
     * @returns {(id: number, home: number, contained: Map<number, number>, parent: Map<number, number>) => number}
     */
    function partStoreysOf(f, rooted) {
      var storeys = new Set(rooted.of('IFCBUILDINGSTOREY').map(function (k) { return f.ids[k]; })); var there = new Map();
      rooted.of('IFCRELREFERENCEDINSPATIALSTRUCTURE').forEach(function (k) {
        var a = argsOf(f, k); var st = a[5] && a[5].r;
        if (storeys.has(st) && Array.isArray(a[4])) a[4].forEach(function (v) { if (v && v.r !== undefined) there.set(v.r, (there.get(v.r) || []).concat([st])); });
      });
      var level = function (id) { var k = f.indexOf[id]; return k === undefined || k < 0 ? null : placementZ(f, argsOf(f, k)[5]); };
      return function (id, home, contained, parent) {
        if (!there.size || !storeys.has(home)) return home;
        for (var x = id, guard = 0; x !== null && x !== undefined && !contained.has(x) && guard < 64; x = parent.get(x), guard++) {
          if (!there.has(x)) continue;
          var z = level(x); if (z === null) return home;
          return there.get(x).concat([home]).map(function (st) { var lz = level(st); return { st: st, z: lz === null ? Infinity : lz, d: lz === null ? Infinity : Math.round(Math.abs(lz - z) * 1e6) / 1e6 }; })
            .sort(function (p, q) { return p.d - q.d || p.z - q.z; })[0].st;
        }
        return home;
      };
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
      var elementTypes = counts.filter(function (t) { return isProductName(t.raw) && rooted.byType.has(t.type) && !STRUCTURE.test(t.raw) && !ROOMS.test(t.raw) && !ANALYSED.test(t.raw); });
      var units = projectUnits(f, rooted.of);
      var metre = units.factors.LENGTHUNIT;
      /** The plane a spatial element's placement gives, in metres: the drawing tools put a click in it. */
      var planeOf = function (ref) {
        var frame = placementFrame(f, ref); var round = function (v) { return Math.round(v * metre * 1e6) / 1e6; };
        return frame ? { origin: [round(frame.origin[0]), round(frame.origin[1]), round(frame.origin[2])], angle: Math.round(frame.angle * 1e9) / 1e9 } : null;
      };
      // An IFC 4.3 model's roads, railways, bridges and harbours and their parts, which elements may lie in as in a storey.
      var facilities = [];
      FACILITIES.forEach(function (n) {
        rooted.of(n).forEach(function (k) {
          var a = argsOf(f, k);
          if (facilities.length < 200) facilities.push({ id: f.ids[k], guid: String(a[0] || ''), type: prettyType(n), name: typeof a[2] === 'string' ? a[2] : '', frame: planeOf(a[5]) || { origin: [0, 0, 0], angle: 0 } });
        });
      });
      var levelOf = storeyLevels(f, rooted);
      var storeys = rooted.of('IFCBUILDINGSTOREY').map(function (k) {
        var a = argsOf(f, k);
        var z = levelOf(k, a);
        var out = { id: f.ids[k], name: a[2] || '', elevation: typeof z === 'number' ? Math.round(z * metre * 1e6) / 1e6 : null, frame: planeOf(a[5]) };
        if (homes.has(f.ids[k])) out.building = homes.get(f.ids[k]);
        return out;
      });
      storeys.sort(function (a, b) { return (a.elevation === null ? 0 : a.elevation) - (b.elevation === null ? 0 : b.elevation); });
      var groups = groupsOf(f);
      return Object.assign({
        format: 'ifc', schema: facts.schema, timestamp: facts.timestamp, application: facts.application || facts.preprocessor, project: nameOf(project), site: nameOf(site), building: nameOf(building),
        // For BCF's header: the IfcProject's GlobalId and the name the file gives itself in FILE_NAME.
        projectGuid: project === undefined ? '' : String(argsOf(f, project)[0] || ''), headerName: facts.name,
        // maxId: the highest STEP id the file has had (its own highest and its guards'), which data/model keeps for the dataset so
        // that no id is given twice (ifcmerge). The guards are no part of the model and are left out of the counts.
        units: units.names, entities: f.count - guards.count, maxId: Math.max(f.indexOf.length - 1, guards.high), types: counts.map(function (t) { return { name: t.name, count: t.count }; }).slice(0, 400),
        elementTypes: elementTypes.map(function (t) { return { name: t.name, count: t.count }; }), storeys: storeys, parties: partiesOf(f), groups: groups,
      // Facts kept before P-1575's mend held at most 200 systems and 200 parties (data/model whole).
      }, groups.length >= 100 ? { allGroups: true } : {}, facilities.length ? { facilities: facilities } : {}, isCut(f) ? { cut: true } : {},
      // A site with a shape of its own, which many programs give the ground: what looks at the ground is offered (analysis/tin-checks).
      rooted.of('IFCSITE').some(function (k) { return siteShaped(f, k); }) ? { siteShape: true } : {});
    }
    /** Whether a site has a 'Body' of its own, of whatever kind. */
    function siteShaped(f, k) {
      var at = function (v) { var i = v && v.r !== undefined ? f.indexOf[v.r] : -1; return i === undefined ? -1 : i; }; var shape = at(argsOf(f, k)[6]);
      return shape >= 0 && (argsOf(f, shape)[2] || []).some(function (v) { var rk = at(v); var a = rk >= 0 ? argsOf(f, rk) : null; return !!a && (!a[1] || a[1] === 'Body') && Array.isArray(a[3]) && a[3].length > 0; });
    }
    /** A file that ends before END-ISO-10303-21 has been cut off on its way, and what came after is not in it (P-486). */
    function isCut(f) {
      var tail = String.fromCharCode.apply(null, f.b.subarray(Math.max(f.dataEnd, f.b.length - 4096)));
      return f.dataEnd >= f.b.length || tail.indexOf('END-ISO-10303-21') < 0;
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
     * role: never a person's name. {kind: 'system'|'party', name, ids: the elements' STEP ids}, sorted by
     * name; the same name twice is one group. A part of a whole (IfcRelAggregates, IfcRelNests) that is in no system itself is in those of the
     * whole, as data/model-structure systemsIn has it (P-1653); `direct` then says how many the file names, which tells the most precise system.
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
        if (!ids) { ids = new Set(); found[kind].set(name, ids); }
        (Array.isArray(list) ? list : []).forEach(function (x) { var k = at(x); if (k >= 0 && !NOT_ELEMENT[typeAt(k)]) ids.add(f.ids[k]); });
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
      var agg = f.typeNames.indexOf('IFCRELAGGREGATES'); var nests = f.typeNames.indexOf('IFCRELNESTS'); var links = []; var inSystem = new Map();
      for (var k = 0; k < f.count; k++) {
        var t = f.types[k];
        if (t === agg || t === nests) { links.push([t, k]); continue; }
        if (t !== group && t !== byFactor && t !== actor) continue;
        var a = argsOf(f, k);
        if (t === actor) {
          var who = at(a[6]);
          if (typeAt(who) !== 'IFCACTOR') continue;
          var role = at(a[7]); var roleName = typeAt(role) === 'IFCACTORROLE' ? (str(argsOf(f, role)[1]) || ((argsOf(f, role)[0] || {}).e || '')) : '';
          add('party', partyName(who) || roleName, a[4]);
        } else {
          var g = at(a[6]);
          if (SYSTEMS[typeAt(g)]) {
            var called = str(argsOf(f, g)[2]); add('system', called, a[4]);
            (Array.isArray(a[4]) ? a[4] : []).forEach(function (x) { var i = at(x); if (i < 0) return; if (!inSystem.has(i)) inSystem.set(i, []); if (called) inSystem.get(i).push(called); });
          }
        }
      }
      // What a whole in a system brings: its parts, theirs in turn, unless one is in a system itself.
      var direct = new Map(); found.system.forEach(function (ids, name) { direct.set(name, ids.size); });
      if (inSystem.size && links.length) {
        var held = new Map(); var taken = new Set();
        links.sort(function (x, y) { return (x[0] === nests ? 1 : 0) - (y[0] === nests ? 1 : 0); }).forEach(function (x) {
          var r = argsOf(f, x[1]); var w = at(r[4]); if (w < 0 || !Array.isArray(r[5])) return;
          r[5].forEach(function (y) { var c = at(y); if (c < 0 || taken.has(c) || /PORT$/.test(typeAt(c))) return; taken.add(c); if (!held.has(w)) held.set(w, []); held.get(w).push(c); });
        });
        var queue = Array.from(inSystem.keys());
        for (var i = 0; i < queue.length; i++) (held.get(queue[i]) || []).forEach(function (c) {
          if (inSystem.has(c)) return;
          var names = inSystem.get(queue[i]); inSystem.set(c, names); queue.push(c);
          names.forEach(function (name) { var ids = found.system.get(name); if (ids) ids.add(f.ids[c]); });
        });
      }
      var out = [];
      ['system', 'party'].forEach(function (kind) {
        found[kind].forEach(function (held, name) { if (!held.size) return; var ids = Array.from(held); var one = { kind: kind, name: name, ids: ids.sort(function (x, y) { return x - y; }) }; if (kind === 'system' && direct.get(name) !== ids.length) one.direct = direct.get(name); out.push(one); });
      });
      return out.sort(function (x, y) { return x.kind === y.kind ? x.name.localeCompare(y.name) : (x.kind === 'system' ? -1 : 1); });
    }
    function isProductName(n) { return !ROOT_NOT_PRODUCT.test(n) && !NOT_ELEMENT[n] && ROOTED_NAME.test(n); }
    /** Names that can only be geometry or resources: never products, so the summary's list stays clean. */
    var ROOTED_NAME = /^IFC(?!CARTESIAN|DIRECTION|AXIS|POLY|FACE|CLOSED|CONNECTED|SHAPE|PRODUCTDEFINITION|LOCALPLACEMENT|STYLED|PRESENTATION|SURFACE|COLOUR|CURVE|TRIMMED|CIRCLE|ELLIPSE|LINE|VECTOR|PLANE|EXTRUDED|REVOLVED|BOOLEAN|HALFSPACE|POLYGONAL|MAPPED|REPRESENTATION|CARTESIANTRANSFORMATION|ARBITRARY|RECTANGLE|PERSON|ORGANIZATION|APPLICATION|OWNERHISTORY|GEOMETRIC|UNIT|SIUNIT|DERIVEDUNIT|DIMENSIONAL|MEASURE|CONVERSION|MONETARY|PROPERTY|QUANTITY|MATERIAL|CLASSIFICATION|REL|BSPLINE|COMPOSITE|INDEXED|TESSELLATED|TRIANGULATED|ADVANCED|ORIENTED|EDGE|VERTEX|TEXT|FILL|DRAUGHTING|EXTERNALLY|LIBRARY|DOCUMENT|TELECOM|POSTAL|ACTOR|CALENDAR|LOCALTIME|COORDINATED|TIME|TABLE|APPROVAL|SECTION|ISHAPE|LSHAPE|TSHAPE|USHAPE|CSHAPE|ZSHAPE|DERIVED|CENTERLINE|PIXEL|BLOB|IMAGE|COMPLEX|PHYSICAL|VOIDING|PROJECTED)/;

    /**
     * The parts of types, in every level: what each occurrence of the type is to have, placeholders that stand nowhere in the building
     * (P-2634, P-2637). @param {any} f @param {any} rooted @returns {Map<number, number>} the record's index → the type's
     */
    function typePartsOf(f, rooted) {
      var under = new Map(); var out = new Map();
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      ['IFCRELAGGREGATES', 'IFCRELNESTS'].forEach(function (n) { rooted.of(n).forEach(function (k) {
        var a = argsOf(f, k); var p = at(a[4]); if (p < 0) return;
        under.set(p, (under.get(p) || []).concat((Array.isArray(a[5]) ? a[5] : []).map(at).filter(function (x) { return x >= 0; })));
      }); });
      under.forEach(function (list, p) {
        if (!/(TYPE|STYLE|TYPEOBJECT|TYPEPRODUCT)$/.test(f.typeNames[f.types[p]])) return;
        for (var open = list.slice(); open.length;) { var x = open.pop(); if (out.has(x)) continue; out.set(x, p); open = open.concat(under.get(x) || []); }
      });
      return out;
    }
    /** Classes without a GlobalId that begin with a text: a name of 22 characters there, as Archicad's AC_Pset_MaterialCustom, is not one (tried
     * against the schemas IFC2X3, IFC4 and IFC4X3_ADD2). */
    var NAMED_FIRST = /^IFC(?!REL)(MATERIAL|QUANTITY(?!SET$)|PHYSICAL|COMPLEXPROPERTY$|PROPERTY(SINGLE|ENUMERAT|LIST|TABLE|BOUNDED|REFERENCE|DEPENDENCY)|EXTENDEDPROP|\w*PROFILEPROPERTIES$|CLASSIFICATION|DOCUMENT|LIBRARY|EXTERNAL(REFERENCE|LY)|PERSON|ORGANIZATION|ACTORROLE|APPROVAL|\w*CONSTRAINT|OBJECTIVE$|METRIC$|TABLE|SURFACE(STYLE|REINF)|CURVESTYLE|FILLAREA|TEXT|SYMBOLSTYLE|PRESENTATION|PRESTYLED|STYLED|\w*REPRESENTATION|PRODUCTDEFINITION|\w*CRS$|\w+TIME(RECURRING)?$|\w*TIMESERIES(?!SCHEDULE$)|BOUNDARY(EDGE|FACE|NODE)|(FAILURE|SLIPPAGE)CONN|STRUCTURALLOAD(?!GROUP|CASE)|APPLIEDVALUE|COSTVALUE|ENVIRONMENTAL|SHAPE|CONTEXTDEP|CONVERSION|MONETARY|CURRENCY|REFERENCE$|RESOURCE(APP|CONS)|LIGHTSOURCE|\w+TEXTURE$|REINFORCEMENTBAR|SECTION|COLOUR|DRAUGHTING|PREDEFINED(?!PROPERTYSET$)|DIMENSION|GRIDAXIS|ALIGNMENT\w+SEGMENT$|WELLKNOWN)/;
    function rootedIndex(f) {
      var byType = new Map();
      var named = []; var b = f.b;
      for (var k = 0; k < f.count; k++) {
        var as = f.starts[k];
        if (b[as + 1] === 39 && b[as + 24] === 39) {
          var t = f.types[k];
          if (named[t] === undefined) named[t] = NAMED_FIRST.test(f.typeNames[t]);
          if (named[t]) continue;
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
    /** @param {any} f @param {(share: number) => void} report @param {(table: string, rows: any[][]) => void} [onRows] who wants only to look through the long tables gets their rows a few at a time, and they are not in the answer */
    function tablesOf(f, report, onRows) {
      var given = { _properties: 0, _quantities: 0, _entities: 0 };
      /** The rows so far, handed over when they are many (or `all`): those of one element are always together. */
      var hand = function (table, rows, all) { if (!onRows || !rows.length || (!all && rows.length < 5000)) return; given[table] += rows.length; onRows(table, rows.splice(0)); };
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
        if (n === 'IFCCLASSIFICATIONREFERENCE') { var code = a[1] || ''; var label = a[2] || ''; return code && label && label !== code ? code + ' ' + label : String(code || label); }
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
        else if (n === 'IFCPROPERTYBOUNDEDVALUE') { var bound = [a[2], a[3], a[5]].filter(function (x) { return x !== null && x !== undefined; })[0]; add(bound === undefined ? null : bound, bound && bound.t, ref(a[4])); }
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
      var standsIn = partStoreysOf(f, rooted);
      function storeyOf(id) { // its STEP id: two storeys may have one name
        var cur = id; var guard = 0;
        while (cur !== null && cur !== undefined && guard++ < 64) {
          var k = f.indexOf[cur];
          if (k !== undefined && k >= 0 && cur !== id) { var n = nameOfType(k); if (n === 'IFCBUILDINGSTOREY' || /PART(COMMON)?$/.test(n)) return standsIn(id, cur, contained, parent); }
          cur = contained.has(cur) ? contained.get(cur) : parent.get(cur);
        }
        return null;
      }
      // A part of a type, aggregated or nested, is what each occurrence of the type is to have, a placeholder, and no element that stands in the building (P-2634, P-2726).
      var inTypes = typePartsOf(f, rooted);
      var elements = []; var provisions = 0; var properties = []; var quantities = []; var storeyCounts = new Map(); var typeCounts = new Map();
      var done = 0; var counted = [];
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        // An IfcVirtualElement is a border without a body, but one that is a provision for void (IFC 4.3) is seen, chosen and answered as the proxy of IFC4 is.
        var asks = name === 'IFCVIRTUALELEMENT';
        if (ROOT_NOT_PRODUCT.test(name) || (NOT_ELEMENT[name] && !asks)) return;
        for (var i = 0; i < list.length; i++) {
          var k = list[i];
          var a = argsOf(f, k);
          if (asks && !(a[8] && a[8].e === 'PROVISIONFORVOID')) continue;
          var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
          if (!((a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape || WHOLE.test(name)))) continue;
          var id = f.ids[k];
          if (inTypes.has(k)) continue;
          var typeId = typeOf.has(id) ? typeOf.get(id) : null;
          var typeArgs = null;
          if (typeId !== null) { var tk = f.indexOf[typeId]; if (tk !== undefined && tk >= 0) typeArgs = argsOf(f, tk); }
          var home = storeyOf(id); var storey = home === null ? null : argsOf(f, f.indexOf[home])[2] || '';
          var mats = []; (materialOf.get(id) || (typeId !== null && materialOf.get(typeId)) || []).forEach(function (m) { materialNames(m).forEach(function (x) { if (mats.indexOf(x) < 0) mats.push(x); }); });
          var classes = (classOf.get(id) || (typeId !== null && classOf.get(typeId)) || []).map(classificationText).filter(Boolean);
          var pset = Object.create(null); var qset = Object.create(null); var hasP = false; var hasQ = false;
          // What the element's own sets say goes before its type's, name for name. Sets of the type with the same name are all read, as an
          // EPD's phases are (P-1233), and the first of them stands in the element's own record.
          var fromType = Object.create(null); var seen = {}; // by names from the file, which may be any
          var addSet = function (s, source, d) {
            if (!s || (source === 'typ' && seen[d])) return;
            seen[d] = true;
            if (s.kind === 'p') {
              var into = pset[s.name] = pset[s.name] || Object.create(null);
              var typed = source === 'typ' ? (fromType[s.name] = fromType[s.name] || Object.create(null)) : null;
              for (var r = 0; r < s.rows.length; r++) { var row = s.rows[r]; var has = into[row[0]] !== undefined; if (typed && has && !typed[row[0]]) continue; if (!typed || !has) into[row[0]] = row[2] !== null ? row[2] : row[1]; if (typed) typed[row[0]] = true; properties.push([id, s.name, row[0], row[1], row[2], row[3], source]); hasP = true; }
            } else {
              var q = qset[s.name] = qset[s.name] || Object.create(null);
              for (var r2 = 0; r2 < s.rows.length; r2++) { var qr = s.rows[r2]; q[qr[0]] = qr[1]; quantities.push([id, s.name, qr[0], qr[1], qr[2], qr[3]]); hasQ = true; }
            }
          };
          (defs.get(id) || []).forEach(function (d) { addSet(setOf(d), 'objekt', d); });
          if (typeId !== null && typeArgs) refs(typeArgs[5]).forEach(function (d) { addSet(setOf(d), 'typ', d); });
          if (typeId !== null) (defs.get(typeId) || []).forEach(function (d) { addSet(setOf(d), 'typ', d); });
          var pretty = prettyType(name);
          var category = STRUCTURE.test(name) ? 'struktur' : ROOMS.test(name) ? 'rum' : ANALYSED.test(name) ? 'analys' : 'byggdel';
          elements.push([id, a[0], pretty, category, a[2] || null, a[3] || null, typeof a[4] === 'string' ? a[4] : null, typeof a[7] === 'string' ? a[7] : null, storey, typeArgs ? (typeArgs[2] || null) : null, mats.length ? mats.join(', ') : null, classes.length ? classes.join(', ') : null, hasP ? JSON.stringify(pset) : null, hasQ ? JSON.stringify(qset) : null]);
          // A proposed hole is a question, nothing built: a row of the table, but not counted as a building element (P-2884).
          var provision = asks || (name === 'IFCBUILDINGELEMENTPROXY' && a[8] && a[8].e === 'PROVISIONFORVOID'); if (provision) provisions++;
          counted.push([id, category, pretty, home, !!provision]);
          if (category === 'byggdel') { typeCounts.set(pretty, (typeCounts.get(pretty) || 0) + 1); if (home !== null) storeyCounts.set(home, (storeyCounts.get(home) || 0) + 1); }
          hand('_properties', properties); hand('_quantities', quantities);
          if (++done % 5000 === 0) report(0.5 + 0.4 * Math.min(1, done / Math.max(1, f.count / 10)));
        }
      });
      elements.sort(function (x, y) { return x[0] - y[0]; });
      // The groups', systems', zones' and ports' own properties and quantities, as rows of the same form; they are no elements (data/ifc-step tables onGroups).
      var grouped = { properties: [], quantities: [] };
      ['IFCGROUP', 'IFCSYSTEM', 'IFCZONE', 'IFCBUILDINGSYSTEM', 'IFCBUILTSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCDISTRIBUTIONPORT'].forEach(function (cls) {
        rooted.of(cls).forEach(function (k) {
          (defs.get(f.ids[k]) || []).forEach(function (d) { var s = setOf(d); if (s) s.rows.forEach(function (r) { (s.kind === 'p' ? grouped.properties : grouped.quantities).push([f.ids[k], s.name].concat(r, 'objekt')); }); });
        });
      });

      // ---- the non-geometric entities -------------------------------------------------------------------------
      hand('_properties', properties, true); hand('_quantities', quantities, true);
      var entities = []; var latin = new TextDecoder('latin1');
      for (var e = 0; e < f.count; e++) {
        var tn = f.typeNames[f.types[e]];
        var isRooted = f.b[f.starts[e] + 1] === 39 && f.b[f.starts[e] + 24] === 39;
        if (tn === 'IFCDOCUMENTREFERENCE' && argsOf(f, e)[2] === 'StepIdGuard') continue; // a STEP id guard is no part of the model (guardsOf)
        if (isRooted || KEPT.test(tn)) entities.push([f.ids[e], prettyType(tn), latin.decode(f.b.subarray(f.starts[e] + 1, Math.max(f.starts[e] + 1, f.ends[e] - 1)))]);
        hand('_entities', entities);
      }
      hand('_entities', entities, true);
      var summary = summaryOf(f);
      summary.elements = elements.filter(function (r) { return r[3] === 'byggdel'; }).length - provisions;
      if (provisions) summary.provisions = provisions;
      summary.rows = elements.length;
      summary.rooms = elements.filter(function (r) { return r[3] === 'rum'; }).length;
      summary.properties = given._properties + properties.length;
      summary.quantities = given._quantities + quantities.length;
      // How many records are kept, so that what is taken in can be counted (data/model-whole).
      summary.records = given._entities + entities.length;
      summary.elementTypes = Array.from(typeCounts.entries()).map(function (x) { return { name: x[0], count: x[1] }; }).sort(function (x, y) { return y.count - x.count || x.name.localeCompare(y.name); });
      summary.storeys.forEach(function (s) { s.count = storeyCounts.get(s.id) || 0; });
      return { summary: summary, elements: elements, properties: properties, quantities: quantities, entities: entities, grouped: grouped, counted: counted, typeParts: Array.from(inTypes).map(function (x) { return [f.ids[x[0]], f.ids[x[1]]]; }) };
    }

    /**
     * The rows of the elements that a change reached, as they were and as they are, and what they do to the facts (P-3179; the wheel's `_ifc_part`). The
     * two small files hold only what the tables read of these elements; `rows` are the touched rows of the changed file.
     */
    function changedPartOf(msg) {
      var asked = new Set(msg.ids); var bytes = function (data) { return new TextEncoder().encode(msg.head + '\nDATA;\n' + data + 'ENDSEC;\nEND-ISO-10303-21;\n'); }; var none = function () {};
      var own = function (r) { return asked.has(r[0]); };
      var side = function (data) { var t = tablesOf(scan(bytes(data), none), none); return { elements: t.elements.filter(own), properties: t.properties.filter(own), quantities: t.quantities.filter(own), counted: t.counted.filter(own), typeParts: t.typeParts.length, summary: t.summary }; };
      var before = side(msg.before); var after = side(msg.after); var types = new Map(); var storeys = new Map(); var sums = { elements: 0, provisions: 0, rooms: 0 };
      [[before, -1], [after, 1]].forEach(function (s) { s[0].counted.forEach(function (c) {
        if (c[1] === 'byggdel') { types.set(c[2], (types.get(c[2]) || 0) + s[1]); if (c[3] !== null) storeys.set(c[3], (storeys.get(c[3]) || 0) + s[1]); sums.elements += s[1]; }
        if (c[4]) { sums.provisions += s[1]; sums.elements -= s[1]; }
        if (c[1] === 'rum') sums.rooms += s[1];
      }); });
      var facts = after.summary; var kinds = Object.keys(msg.kinds).map(function (k) { return [prettyType(k.toUpperCase()), msg.kinds[k]]; });
      return { before: { elements: before.elements, properties: before.properties, quantities: before.quantities }, after: { elements: after.elements, properties: after.properties, quantities: after.quantities },
        entities: tablesOf(scan(bytes(msg.rows), none), none).entities, whole: before.typeParts + after.typeParts > 0,
        facts: { timestamp: facts.timestamp, application: facts.application, headerName: facts.headerName, schema: facts.schema, sums: sums, types: Array.from(types), storeys: Array.from(storeys), kinds: kinds } };
    }

    /**
     * What the climate declaration needs per element (analysis/climate), in metres and cubic metres: the PredefinedType of the
     * element and of its type, its materials (name, layer thickness, fraction, the item's and the material's category), the
     * overall height and width of a door or window, the volume of the Body when it is made of extrusions (profile area × depth,
     * through mapped items, and the first operand of a clipping), the element it is a part of, whether it has parts, how many
     * openings void it or a whole it is a part of, and the element a door or window sits in.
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
      /** A record's PredefinedType, whose place follows the class (data/ifc-places). */
      var old = /^IFC2X3/i.test(headerFacts(f).schema || '');
      var kindIn = function (name, a) { var at = dataspatiumPredefinedPlace(name, old); var v = at < 0 ? null : a[at]; return v && v.e !== undefined && !/^[TFU]$/.test(v.e) ? v.e : null; };

      var elements = [];
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (ROOT_NOT_PRODUCT.test(name) || NOT_ELEMENT[name] || STRUCTURE.test(name) || ROOMS.test(name)) return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
          if ((a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape || WHOLE.test(name))) elements.push({ k: list[i], id: f.ids[list[i]], a: a, name: name });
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
        // the IfcMaterial's id (for its properties in materialProps)]; a layer has its Priority and its own name after those, and true when it is ventilated (IsVentilated). `sense` is
        // the direction the layers of a usage run in, 1 along the axis (POSITIVE) or -1.
        var item = function (matRef, thickness, fraction, category) { var m = materialOfRef(matRef); return [m[0], thickness, fraction, category, m[1], at(matRef) >= 0 ? matRef : null]; };
        if (n === 'IFCMATERIAL') return { kind: 'single', items: [[String(a[0] || ''), null, null, null, text(a[2]), id]] };
        if (n === 'IFCMATERIALLAYERSETUSAGE') {
          var laid = materialSet(ref(a[0]), depth + 1); var along = a[2] && a[2].e;
          return laid && laid.kind === 'layers' && along ? { kind: laid.kind, items: laid.items, sense: along === 'NEGATIVE' ? -1 : 1 } : laid;
        }
        if (n === 'IFCMATERIALPROFILESETUSAGE' || n === 'IFCMATERIALPROFILESETUSAGETAPERING') return materialSet(ref(a[0]), depth + 1);
        if (n === 'IFCMATERIALLAYERSET') return { kind: 'layers', items: each(a[0], function (la) { var th = num(la[1]); return item(ref(la[0]), th === null ? null : th * L, null, text(la[5])).concat([num(la[6]), text(la[3])], la[2] === true || (la[2] && la[2].e === 'T') ? [true] : []); }) };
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
        var typePredefined = tk >= 0 ? kindIn(nameOfType(tk), argsOf(f, tk)) : null;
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
        // An opening in a whole goes through its parts too (IFC 4.3, IfcWall), P-2645.
        var holes = 0; var up = el.id; for (var steps = 0; up !== undefined && steps < 64; steps++) { holes += voids.get(up) || 0; up = parentOf.get(up); }
        out.push([el.id, kindIn(el.name, a), typePredefined, mat, overall, volume, flags.clipped, geometry, parentOf.has(el.id) ? parentOf.get(el.id) : null, hasParts.has(el.id), holes, hostId]);
      }
      return { elements: out, materialProps: materialPropsOf(f) };
    }

    /**
     * Every storey's plan (the plan view, viz/ol-storey): the axes of the elements that have one (their 'Axis' representation) and
     * the outlines in plan of the elements and spaces (their 'FootPrint', else the profile of a body extruded straight up, or the
     * hull of one extruded sideways, or a profile swept along a line, a road's layer; also through an IfcMappedItem of their type's
     * shape, and a room's face set by its underside), in metres in the storey's plane (its
     * origin and the angle of its X axis, as summaryOf's frame), a wall's with the `top` of its body above the storey and the `seat` its openings are counted from (its own placement: origin and angle). A curve the
     * reader cannot follow (an arc of a circle, a B-spline, a tilted placement) is counted per type, never guessed.
     */
    function planOf(f) {
      var rooted = rootedIndex(f);
      var units = projectUnits(f, rooted.of);
      var L = units.factors.LENGTHUNIT || 1; var ANGLE = units.angle || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var num = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
      var tidy = function (v) { return Math.round(v * 1e6) / 1e6; };

      var contained = new Map(); var parent = new Map(); var typeOf = new Map(); var nested = new Map();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name === 'IFCRELDEFINESBYTYPE') { list.forEach(function (k) { var ta = argsOf(f, k); var ty = ref(ta[5]); refs(ta[4]).forEach(function (x) { typeOf.set(x, ty); }); }); return; }
        // What is nested in an element (an outlet in its wall, P-984) lies on that one's storey, and is chosen by itself: it is no part.
        if (name === 'IFCRELNESTS') { list.forEach(function (k) { var na = argsOf(f, k); refs(na[5]).forEach(function (x) { nested.set(x, ref(na[4])); }); }); return; }
        if (name !== 'IFCRELCONTAINEDINSPATIALSTRUCTURE' && name !== 'IFCRELAGGREGATES') return;
        for (var i = 0; i < list.length; i++) {
          var a = argsOf(f, list[i]);
          if (name === 'IFCRELAGGREGATES') { var from = ref(a[4]); refs(a[5]).forEach(function (x) { if (!parent.has(x)) parent.set(x, from); }); }
          else { var st = ref(a[5]); refs(a[4]).forEach(function (x) { contained.set(x, st); }); }
        }
      });
      var storeys = new Map();
      var homes = storeyBuildingsOf(f, rooted);
      var levelOf = storeyLevels(f, rooted);
      rooted.of('IFCBUILDINGSTOREY').forEach(function (k) {
        var a = argsOf(f, k);
        var z = levelOf(k, a);
        var fr = placementFrame(f, a[5]) || { origin: [0, 0, typeof z === 'number' ? z : 0], angle: 0 };
        storeys.set(f.ids[k], Object.assign({ id: f.ids[k], gid: String(a[0] || ''), name: a[2] || '', elevation: typeof z === 'number' ? tidy(z * L) : null,
          frame: { origin: [tidy(fr.origin[0] * L), tidy(fr.origin[1] * L), tidy(fr.origin[2] * L)], angle: Math.round(fr.angle * 1e9) / 1e9 },
          own: fr, axes: [], outlines: [], grids: [], dimensions: [], fills: [], devices: [], voids: [], further: [], furtherFills: [], unread: {} }, homes.has(f.ids[k]) ? { building: homes.get(f.ids[k]) } : {}));
      });
      // A road, a railway, a bridge, a harbour or a part of one has a plan of its own (P-763), for what lies in it and on no storey.
      FACILITIES.forEach(function (n) {
        rooted.of(n).forEach(function (k) {
          var a = argsOf(f, k); var fr = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
          storeys.set(f.ids[k], { id: f.ids[k], name: typeof a[2] === 'string' ? a[2] : '', guid: String(a[0] || ''), facility: prettyType(n), elevation: tidy(fr.origin[2] * L),
            frame: { origin: [tidy(fr.origin[0] * L), tidy(fr.origin[1] * L), tidy(fr.origin[2] * L)], angle: Math.round(fr.angle * 1e9) / 1e9 },
            own: fr, axes: [], outlines: [], grids: [], dimensions: [], fills: [], devices: [], voids: [], further: [], furtherFills: [], unread: {} });
        });
      });
      var standsIn = partStoreysOf(f, rooted);
      function storeyOf(id) {
        var cur = id;
        for (var guard = 0; cur !== null && cur !== undefined && guard < 64; guard++) {
          if (cur !== id && storeys.has(cur)) return storeys.get(standsIn(id, cur, contained, parent));
          cur = contained.has(cur) ? contained.get(cur) : parent.has(cur) ? parent.get(cur) : nested.get(cur);
        }
        return null;
      }

      // The storeys an element belongs to beside its own (IfcRelReferencedInSpatialStructure, P-971), itself or through its whole.
      var alsoIn = new Map(); var drawnIn = new Map();
      rooted.of('IFCRELREFERENCEDINSPATIALSTRUCTURE').forEach(function (k) {
        var a = argsOf(f, k); var to = ref(a[5]);
        if (storeys.has(to)) refs(a[4]).forEach(function (x) { alsoIn.set(x, (alsoIn.get(x) || []).concat([to])); });
      });
      function furtherOf(id, home) {
        var out = [];
        if (alsoIn.size) for (var x = id, guard = 0; x !== null && x !== undefined && guard < 64; x = parent.get(x), guard++) (alsoIn.get(x) || []).forEach(function (to) { var st = storeys.get(to); if (st !== home && out.indexOf(st) < 0) out.push(st); });
        return out;
      }

      // The opening and the wall a door or a window stands in, so that it goes with the wall when a step moves it (data/wall-follow).
      var hostOf = new Map(); var stands = new Map();
      rooted.of('IFCRELVOIDSELEMENT').forEach(function (rel) { var ra = argsOf(f, rel); var hk = at(ref(ra[4])); if (hk >= 0 && /^IFCWALL/.test(nameOfType(hk))) hostOf.set(ref(ra[5]), f.ids[hk]); });
      rooted.of('IFCRELFILLSELEMENT').forEach(function (rel) { var ra = argsOf(f, rel); if (hostOf.has(ref(ra[4]))) stands.set(ref(ra[5]), ref(ra[4])); });

      // ---- curves and placements in a plane, in file units ------------------------------------------------------
      var xy = function (id) { var k = at(id); var c = k >= 0 ? argsOf(f, k)[0] : null; return Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1]] : null; };
      /** An arc of the plan strays at most this far (metres) from its chords: a bent wall's outline on paper (P-538). */
      var ARC_SAG = 0.002;
      var chords = function (pts) { var sum = 0; for (var i = 1; i < pts.length; i++) sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return sum; };
      /** The arc from p over q to r as points close to it, with its length; the two chords when the three lie in a line. */
      function arcThrough(p, q, r) {
        var d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
        var span = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1;
        if (Math.abs(d) < 1e-9 * span * span) return { pts: [p, q, r], len: chords([p, q, r]), straight: true };
        var n2 = function (v) { return v[0] * v[0] + v[1] * v[1]; };
        var cx = (n2(p) * (q[1] - r[1]) + n2(q) * (r[1] - p[1]) + n2(r) * (p[1] - q[1])) / d; var cy = (n2(p) * (r[0] - q[0]) + n2(q) * (p[0] - r[0]) + n2(r) * (q[0] - p[0])) / d;
        var radius = Math.hypot(p[0] - cx, p[1] - cy); var turn = d > 0 ? 1 : -1;
        var from = Math.atan2(p[1] - cy, p[0] - cx);
        var sweep = (((turn * (Math.atan2(r[1] - cy, r[0] - cx) - from)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        var count = arcSteps(sweep, radius, ARC_SAG); var pts = [p];
        for (var i = 1; i < count; i++) { var a = from + turn * sweep * i / count; pts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]); }
        pts.push(r);
        return { pts: pts, len: radius * sweep, circle: { center: [cx, cy], radius: radius } };
      }
      /** How many chords an arc of a radius (file units) is drawn with: 5° at most each, straying at most `sag` metres from it. */
      function arcSteps(sweep, radius, sag) {
        var off = sag / L;
        var most = Math.min(5 * Math.PI / 180, off >= radius ? Math.PI : 2 * Math.acos(1 - off / radius));
        return Math.max(2, Math.min(720, Math.ceil(Math.abs(sweep) / most - 1e-9)));
      }
      /**
       * The points of a curve in its own plane; null for a curve the reader does not follow. A curve with an arc in it (an
       * IFCARCINDEX, a circle or an IfcTrimmedCurve of one) by points close to it, `bent` and with its own length `len` (file units).
       */
      function curvePoints(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 8) return null;
        var n = nameOfType(k); var a = argsOf(f, k); var pts; var i;
        if (n === 'IFCPOLYLINE') { pts = refs(a[0]).map(xy); return pts.length >= 2 && pts.every(function (p) { return p; }) ? pts : null; }
        if (n === 'IFCINDEXEDPOLYCURVE') {
          var lk = at(ref(a[0]));
          var coords = lk >= 0 ? argsOf(f, lk)[0] : null;
          if (!Array.isArray(coords)) return null;
          var order = []; var bends = null;
          var pointAt = function (j) { var c = coords[Number(j) - 1]; return Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1]] : null; };
          if (Array.isArray(a[1]) && a[1].some(function (g) { return g && g.t === 'IFCARCINDEX'; })) {
            bends = []; bends.len = 0;
            for (var w = 0; w < a[1].length; w++) {
              var piece = a[1][w];
              if (!piece || (piece.t !== 'IFCLINEINDEX' && piece.t !== 'IFCARCINDEX')) return null;
              var run = (Array.isArray(piece.v) ? piece.v : [piece.v]).map(pointAt);
              if (!run.every(function (p) { return p; })) return null;
              var bow = piece.t === 'IFCARCINDEX' && run.length === 3 ? arcThrough(run[0], run[1], run[2]) : { pts: run, len: chords(run), straight: true };
              if (!bow.straight) { bends.bent = true; if (a[1].length === 1) bends.circle = bow.circle; }
              bends.len += bow.len;
              for (i = 0; i < bow.pts.length; i++) { var end = bends[bends.length - 1]; if (!end || end[0] !== bow.pts[i][0] || end[1] !== bow.pts[i][1]) bends.push(bow.pts[i]); }
            }
            return bends.length >= 2 ? bends : null;
          }
          if (Array.isArray(a[1]) && a[1].length) {
            for (var s = 0; s < a[1].length; s++) {
              var seg = a[1][s];
              if (!seg || seg.t !== 'IFCLINEINDEX') return null;
              var idx = Array.isArray(seg.v) ? seg.v : [seg.v];
              for (i = 0; i < idx.length; i++) if (!order.length || order[order.length - 1] !== idx[i]) order.push(idx[i]);
            }
          } else for (i = 0; i < coords.length; i++) order.push(i + 1);
          pts = order.map(pointAt);
          return pts.length >= 2 && pts.every(function (p) { return p; }) ? pts : null;
        }
        if (n === 'IFCTRIMMEDCURVE') {
          var bk = at(ref(a[0]));
          if (bk >= 0 && nameOfType(bk) === 'IFCCIRCLE') return bentOf(id);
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
        if (n === 'IFCCIRCLE') return bentOf(id);
        if (n === 'IFCCOMPOSITECURVE') {
          pts = []; pts.len = 0;
          var segs = refs(a[0]);
          for (i = 0; i < segs.length; i++) {
            var sk = at(segs[i]);
            if (sk < 0) return null;
            var sa = argsOf(f, sk);
            var part = curvePoints(ref(sa[2]), depth + 1);
            if (!part) return null;
            pts.len += part.len || chords(part); if (part.bent) pts.bent = true;
            if (sa[1] && sa[1].e === 'F') part = part.slice().reverse();
            // Two pieces meet in one point, also when an arc's end is reckoned from its angle.
            for (var q = 0; q < part.length; q++) { var last = pts[pts.length - 1]; if (!last || Math.hypot(last[0] - part[q][0], last[1] - part[q][1]) > 1e-6 / L) pts.push(part[q]); }
          }
          return pts.length >= 2 ? pts : null;
        }
        return null;
      }
      /** A circle, or a trimmed one, as curvePoints gives it. */
      function bentOf(id) {
        var arc = arcOf(id, ARC_SAG);
        if (!arc) return null;
        var pts = arc.pts.slice(); pts.bent = true; pts.len = arc.radius * (arc.from === null ? 2 * Math.PI : arc.to - arc.from); pts.circle = arc;
        return pts;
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
      /**
       * A circular grid axis (a radial grid, catalogue 1.43.0, as Revit writes one): an IfcCircle, a full circle from its own x, or an
       * IfcTrimmedCurve of one trimmed by parameter (an angle in the file's plane angle unit) or by point, run as SenseAgreement says.
       * Sampled every 5° at most, and closely enough that no chord strays more than 0.2 m (or `near`) from the circle; a full circle closed. In its
       * parent's plane: the points, the centre, the radius and the angles it runs between counter-clockwise (radians, from below to
       * above, null for a full circle). null for another curve.
       */
      function arcOf(id, near) {
        var k = at(id);
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var trims = null; var sense = true; var master = '';
        if (n === 'IFCTRIMMEDCURVE') {
          trims = [a[1], a[2]]; sense = !(a[3] && a[3].e === 'F'); master = a[4] && a[4].e ? a[4].e : '';
          k = at(ref(a[0]));
          if (k < 0) return null;
          n = nameOfType(k); a = argsOf(f, k);
        }
        if (n !== 'IFCCIRCLE') return null;
        var r = num(a[1]); var pl = placement(ref(a[0]));
        if (!(r > 0) || !pl) return null;
        var flip = pl.flip ? -1 : 1;
        /** The angle of a point of the parent's plane about the circle, in the circle's own frame. */
        var angleAt = function (p) {
          var dx = p[0] - pl.x; var dy = p[1] - pl.y; var c = Math.cos(pl.angle); var s = Math.sin(pl.angle);
          return Math.atan2(flip * (-s * dx + c * dy), c * dx + s * dy);
        };
        /** A trim as an angle in radians: its parameter, or its point, whichever MasterRepresentation prefers when both are given. */
        var trimAt = function (list) {
          if (!Array.isArray(list)) return null;
          var byParam = null; var byPoint = null;
          for (var j = 0; j < list.length; j++) {
            if (list[j] && list[j].r !== undefined) { var p = xy(list[j].r); if (p && byPoint === null) byPoint = angleAt(p); } else { var u = num(list[j]); if (u !== null && byParam === null) byParam = u * ANGLE; }
          }
          return master === 'CARTESIAN' ? (byPoint !== null ? byPoint : byParam) : (byParam !== null ? byParam : byPoint);
        };
        var TURN = 2 * Math.PI;
        var t0 = 0; var sweep = TURN;
        if (trims) {
          t0 = trimAt(trims[0]); var t1 = trimAt(trims[1]);
          if (t0 === null || t1 === null) return null;
          var d = (((sense ? t1 - t0 : t0 - t1) % TURN) + TURN) % TURN;
          if (d < 1e-9) d = TURN;
          sweep = sense ? d : -d;
        }
        var full = Math.abs(Math.abs(sweep) - TURN) < 1e-9;
        var count = arcSteps(sweep, r, near || 0.2);
        var pts = [];
        for (var i = 0; i <= count; i++) { var tt = t0 + sweep * i / count; pts.push(apply(pl, [r * Math.cos(tt), r * Math.sin(tt)])); }
        if (full) pts[count] = pts[0].slice();
        // Where it runs in the parent's plane: an angle t of the circle's own frame lies at pl.angle + flip·t there.
        var from = pl.angle + flip * t0; var to = pl.angle + flip * (t0 + sweep);
        if (to < from) { var sw = from; from = to; to = sw; }
        return { pts: pts, center: [pl.x, pl.y], radius: r, from: full ? null : from, to: full ? null : to };
      }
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
      /** The upright plane whose far side a boolean takes away whole, as a sharp corner's point off a wall (the core's cut_tips): a point of it and the way to what is left; null for any other. */
      function uprightCut(k) {
        var a = argsOf(f, k); var hk = at(ref(a[2])); if (!a[0] || a[0].e !== 'DIFFERENCE' || hk < 0 || nameOfType(hk) !== 'IFCHALFSPACESOLID') return null;
        var h = argsOf(f, hk); var pk = at(ref(h[0])); var fr = pk >= 0 && nameOfType(pk) === 'IFCPLANE' ? frame3(ref(argsOf(f, pk)[0])) : null; if (!fr || Math.abs(fr.z[2]) > 1e-9) return null;
        var way = h[1] === true || (h[1] && h[1].e === 'T') ? 1 : -1; return { o: fr.o, n: [fr.z[0] * way, fr.z[1] * way] };
      }
      /** The part of a ring on the side of an uprightCut that is left, closed as it was. */
      function leftOf(ring, cut) {
        var last = ring[ring.length - 1]; var shut = ring.length > 1 && ring[0][0] === last[0] && ring[0][1] === last[1]; var pts = shut ? ring.slice(0, -1) : ring; var out = [];
        var s = pts.map(function (p) { return (p[0] - cut.o[0]) * cut.n[0] + (p[1] - cut.o[1]) * cut.n[1]; });
        pts.forEach(function (p, i) {
          var j = (i + 1) % pts.length; var q = pts[j]; if (s[i] >= 0) out.push(p);
          if (s[i] * s[j] < 0) { var t = s[i] / (s[i] - s[j]); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
        });
        return shut && out.length ? out.concat([out[0]]) : out;
      }
      /** The rings in plan of a solid extruded straight up or down (in the element's frame); null for any other. */
      function solidRings(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 12) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        if (n === 'IFCBOOLEANCLIPPINGRESULT' || n === 'IFCBOOLEANRESULT') {
          var whole = solidRings(ref(a[1]), depth + 1); var cut = whole && uprightCut(k);
          return cut ? whole.map(function (r) { return leftOf(r, cut); }).filter(function (r, i) { return i === 0 || r.length > 2; }) : whole;
        }
        if (n !== 'IFCEXTRUDEDAREASOLID') return null;
        var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null;
        if (!Array.isArray(d) || Math.abs(d[0] || 0) > 1e-9 || Math.abs(d[1] || 0) > 1e-9) return null;
        var pl = placement(ref(a[1]));
        var rings = pl ? profileRings(ref(a[0])) : null;
        return rings ? rings.map(function (r) { return r.map(function (p) { return apply(pl, p); }); }) : null;
      }
      var frames3 = new Map();
      /** An IfcAxis2Placement3D as its origin and its three axes in its parent's space; null for any other. What it gives is read and never changed. */
      function frame3(id) {
        if (id === null || id === undefined) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        // One element's body is asked about several times, and most programs give all bodies one and the same placement (P-3274).
        if (!frames3.has(id)) { if (frames3.size >= 2048) frames3.clear(); frames3.set(id, readFrame3(id)); }
        return frames3.get(id);
      }
      function readFrame3(id) {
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
       * Whether a wall's body is of a form the core's tools change in place: its own (wall_box), one IfcExtrudedAreaSolid of an
       * IfcRectangleProfileDef, also under the clippings of a roof; or Bonsai's (wall_quad, core 1.41.0), one such solid of an
       * IfcArbitraryClosedProfileDef of four corners with two faces along x and square or mitred ends, which the core squares first, also with a
       * sharp corner's point cut off (uprightCut).
       * Another (a profile of more corners, a boolean of another kind, several items) is not: its ends, length and side stay.
       */
      function boxBody(items) {
        if (items.length !== 1) return false;
        var k = at(items[0]);
        var clipped = false;
        for (var g = 0; k >= 0 && g < 8 && nameOfType(k) === 'IFCBOOLEANCLIPPINGRESULT'; g++) { clipped = clipped || !uprightCut(k); k = at(ref(argsOf(f, k)[1])); }
        if (k < 0 || nameOfType(k) !== 'IFCEXTRUDEDAREASOLID') return false;
        var pk = at(ref(argsOf(f, k)[0]));
        if (pk < 0) return false;
        if (nameOfType(pk) === 'IFCRECTANGLEPROFILEDEF') return true;
        return !clipped && nameOfType(pk) === 'IFCARBITRARYCLOSEDPROFILEDEF' && quadFaces(curvePoints(ref(argsOf(f, pk)[2]), 0));
      }
      /** Whether a profile's corners are four, two of whose edges run along x at different y the opposite ways (wall_quad). */
      function quadFaces(pts) {
        if (!pts) return false;
        var tol = 1e-6 / (L || 1);
        var near = function (p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol; };
        var c = pts.slice();
        if (c.length > 1 && near(c[0], c[c.length - 1])) c.pop();
        if (c.length !== 4) return false;
        for (var i = 0; i < 4; i++) if (near(c[i], c[(i + 3) % 4])) return false;
        for (var j = 0; j < 2; j++) {
          var A = c[j]; var B = c[j + 1]; var C = c[j + 2]; var E = c[(j + 3) % 4];
          if (Math.abs(A[1] - B[1]) <= tol && Math.abs(C[1] - E[1]) <= tol && Math.abs(A[1] - C[1]) > tol && (B[0] - A[0]) * (E[0] - C[0]) < 0 && Math.abs(B[0] - A[0]) > tol && Math.abs(E[0] - C[0]) > tol) return true;
        }
        return false;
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
      /** The planes a wall's one body is cut under from above (extend_walls under a roof), innermost last, as {at, up} in the wall's own coordinates in metres; null for none. */
      function bodyCuts(items) {
        var cuts = []; var k = items.length === 1 ? at(items[0]) : -1;
        for (var g = 0; k >= 0 && g < 8 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(k)); g++) {
          var a = argsOf(f, k); var hk = at(ref(a[2]));
          if (a[0] && a[0].e === 'DIFFERENCE' && hk >= 0 && nameOfType(hk) === 'IFCHALFSPACESOLID') {
            var h = argsOf(f, hk); var pk = at(ref(h[0])); var fr = pk >= 0 && nameOfType(pk) === 'IFCPLANE' ? frame3(ref(argsOf(f, pk)[0])) : null;
            // What is taken lies the way the normal points, or against it where the half-space agrees with its plane.
            var way = h[1] === true || (h[1] && h[1].e === 'T') ? -1 : 1;
            if (fr && fr.z[2] * way > 0.05) cuts.push({ at: fr.o.map(function (v) { return tidy(v * L); }), up: fr.z.map(function (v) { return Math.round(v * way * 1e9) / 1e9; }) });
          }
          k = at(ref(a[1]));
        }
        return cuts.length ? cuts : null;
      }
      /** The most faces of a stair or a ramp that are read. */
      var STAIR_FACES = 20000;
      /**
       * The faces of a body's item in space, each its corners counter-clockwise seen from outside, into `out` through `carry`: solids extruded, faceted
       * shells, face sets, the flat faces of advanced Breps (P-2024), and what is mapped of them; false for an item of another kind or for too many.
       */
      function itemFaces(id, carry, out, depth) {
        var k = at(id); if (k < 0 || depth > 8 || out.length > STAIR_FACES) return false;
        var n = nameOfType(k); var a = argsOf(f, k);
        var give = function (pts) { if (pts.length < 3 || !pts.every(Boolean)) return false; out.push(pts.map(carry)); return true; };
        var each = function (list) { return list.length > 0 && list.every(function (x) { return itemFaces(x, carry, out, depth + 1); }); };
        var three = function (c) { return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
        var v3 = function (r) { var j = at(r); return j >= 0 ? three(argsOf(f, j)[0]) : null; };
        if (/^IFCBOOLEAN(CLIPPING)?RESULT$/.test(n)) return itemFaces(ref(a[1]), carry, out, depth + 1);
        if (/^IFC(FACETED|ADVANCED)BREP(WITHVOIDS)?$/.test(n)) return itemFaces(ref(a[0]), carry, out, depth + 1);
        if (/^IFC(SHELLBASEDSURFACEMODEL|FACEBASEDSURFACEMODEL|CLOSEDSHELL|OPENSHELL|CONNECTEDFACESET)$/.test(n)) return each(refs(a[0]));
        if (/^IFC(FACE|FACESURFACE|ADVANCEDFACE)$/.test(n)) {
          var bounds = refs(a[0]).map(at).filter(function (b) { return b >= 0; }); var outer = bounds.filter(function (b) { return nameOfType(b) === 'IFCFACEOUTERBOUND'; })[0]; if (outer === undefined) outer = bounds[0];
          if (outer === undefined) return false;
          var bound = argsOf(f, outer); var loop = at(ref(bound[0])); var edged = loop >= 0 && nameOfType(loop) === 'IFCEDGELOOP';
          // A curved face is no tread and no slope: it is passed over.
          if (edged && n !== 'IFCFACE' && bowedSurface(ref(a[1]))) return true;
          if (loop < 0 || (!edged && nameOfType(loop) !== 'IFCPOLYLOOP')) return false;
          if (edged) { var line = loopPoints(loop, v3); if (!line) return false; if (line.length < 3 || !inPlane(line)) return true; return give(bound[1] && bound[1].e === 'F' ? line.reverse() : line); }
          var round = refs(argsOf(f, loop)[0]).map(v3); return give(bound[1] && bound[1].e === 'F' ? round.reverse() : round);
        }
        if (/^IFC(POLYGONAL|TRIANGULATED)FACESET$/.test(n)) {
          var lk = at(ref(a[0])); var coords = lk >= 0 ? plain(argsOf(f, lk)[0]) : null; var many = n === 'IFCPOLYGONALFACESET'; var pick = plain(a[many ? 3 : 4]);
          var faces = many ? refs(a[2]).map(function (x) { var fk = at(x); return fk >= 0 ? plain(argsOf(f, fk)[0]) : null; }) : plain(a[3]);
          if (!Array.isArray(coords) || !Array.isArray(faces) || out.length + faces.length > STAIR_FACES) return false;
          return faces.every(function (c) { return Array.isArray(c) && give(c.map(function (v) { return three(coords[(Array.isArray(pick) ? Number(pick[Number(v) - 1]) : Number(v)) - 1]); })); });
        }
        if (n === 'IFCEXTRUDEDAREASOLID') {
          var fr = frame3(ref(a[1])); var d = v3(ref(a[2])); var len = num(a[3]); var ring = fr && d && len ? profileRings(ref(a[0])) : null; if (!ring || !ring[0]) return false;
          var dl = Math.hypot(d[0], d[1], d[2]) || 1; var e = [0, 1, 2].map(function (j) { return (d[0] * fr.x[j] + d[1] * fr.y[j] + d[2] * fr.z[j]) / dl * len; });
          var pts = ring[0].map(function (p) { return [0, 1, 2].map(function (j) { return fr.o[j] + p[0] * fr.x[j] + p[1] * fr.y[j]; }); });
          var z = pts[pts.length - 1]; if (Math.hypot(z[0] - pts[0][0], z[1] - pts[0][1], z[2] - pts[0][2]) < 1e-9 / (L || 1)) pts.pop();
          var up = normalOf(pts); if (up[0] * e[0] + up[1] * e[1] + up[2] * e[2] < 0) pts.reverse();
          var far = pts.map(function (p) { return [p[0] + e[0], p[1] + e[1], p[2] + e[2]]; });
          return give(far) && give(pts.slice().reverse()) && pts.every(function (p, i) { var j = (i + 1) % pts.length; return give([p, pts[j], far[j], far[i]]); });
        }
        if (n !== 'IFCMAPPEDITEM') return false;
        var mk = at(ref(a[0])); if (mk < 0) return false;
        var ma = argsOf(f, mk); var rk = at(ref(ma[1])); var ok = at(ref(ma[0])); var from = ok >= 0 && nameOfType(ok) === 'IFCAXIS2PLACEMENT3D' ? frame3(ref(ma[0])) : null; var to = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        if (rk < 0 || !from) return false;
        var tk = at(ref(a[1])); var turned = false;
        if (tk >= 0) {
          if (!/^IFCCARTESIANTRANSFORMATIONOPERATOR3D/.test(nameOfType(tk))) return false;
          var ta = argsOf(f, tk); var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]); return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : null; }; var dot = function (p, q) { return p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; };
          var tz = unit(v3(ref(ta[4])) || [0, 0, 1]); var x1 = v3(ref(ta[0])) || [1, 0, 0]; var y1 = v3(ref(ta[1])); if (!tz) return false;
          var on = dot(x1, tz); var tx = unit([x1[0] - on * tz[0], x1[1] - on * tz[1], x1[2] - on * tz[2]]); if (!tx) return false;
          var ty = [tz[1] * tx[2] - tz[2] * tx[1], tz[2] * tx[0] - tz[0] * tx[2], tz[0] * tx[1] - tz[1] * tx[0]]; turned = !!y1 && dot(y1, ty) < 0; if (turned) ty = ty.map(function (v) { return -v; });
          var s1 = num(ta[3]) === null ? 1 : num(ta[3]); var own = /NONUNIFORM$/.test(nameOfType(tk)); var s2 = own && num(ta[5]) !== null ? num(ta[5]) : s1; var s3 = own && num(ta[6]) !== null ? num(ta[6]) : s1;
          to = { o: v3(ref(ta[2])) || [0, 0, 0], x: tx.map(function (v) { return v * s1; }), y: ty.map(function (v) { return v * s2; }), z: tz.map(function (v) { return v * s3; }) };
        }
        var put = function (m, p) { return [0, 1, 2].map(function (j) { return m.o[j] + p[0] * m.x[j] + p[1] * m.y[j] + p[2] * m.z[j]; }); };
        var inner = []; var by = function (p) { return carry(put(to, put(from, p))); };
        if (!refs(argsOf(f, rk)[3]).every(function (x) { return itemFaces(x, by, inner, depth + 1); }) || out.length + inner.length > STAIR_FACES) return false;
        inner.forEach(function (c) { out.push(turned ? c.reverse() : c); }); return true;
      }
      /** Whether a face's surface curves; one swept along a line is told by its edges instead. */
      function bowedSurface(id) {
        var k = at(id); var n = k >= 0 ? nameOfType(k) : ''; if (/^IFC(CYLINDRICAL|SPHERICAL|TOROIDAL|CONICAL)SURFACE$|^IFCSURFACEOFREVOLUTION$/.test(n)) return true;
        if (!/BSPLINESURFACE/.test(n)) return false;
        var net = argsOf(f, k)[2]; var pts = [].concat.apply([], (Array.isArray(net) ? net : []).map(refs)).map(function (r) { var j = at(r); var c = j >= 0 ? argsOf(f, j)[0] : null; return c && [0, 1, 2].map(function (i) { return Number(c[i]) || 0; }); }).filter(Boolean);
        return !inPlane(pts);
      }
      /** Whether points lie in one plane, within a millimetre. */
      function inPlane(pts) {
        var far = 0; var u = null; var n = null; var most = 0; var o = pts[0]; if (!o) return false; var less = function (p) { return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
        pts.forEach(function (p) { var v = less(p); var l = Math.hypot(v[0], v[1], v[2]); if (l > far) { far = l; u = v; } }); if (!u) return false;
        pts.forEach(function (p) { var v = less(p); var c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; var l = Math.hypot(c[0], c[1], c[2]); if (l > most) { most = l; n = c.map(function (x) { return x / l; }); } });
        return !!n && pts.every(function (p) { var v = less(p); return Math.abs(v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) * L < 0.001; });
      }
      /** The corners round an edge loop, its curved edges as short straight ones; null when an edge is not read. */
      function loopPoints(loop, v3) {
        var out = []; var list = refs(argsOf(f, loop)[0]);
        for (var i = 0; i < list.length; i++) {
          var ok = at(list[i]); if (ok < 0) return null; var on = true; if (nameOfType(ok) === 'IFCORIENTEDEDGE') { var oa = argsOf(f, ok); on = !(oa[3] && oa[3].e === 'F'); ok = at(ref(oa[2])); if (ok < 0) return null; }
          var ea = argsOf(f, ok); var ends = [ea[0], ea[1]].map(function (x) { var j = at(ref(x)); return j >= 0 && nameOfType(j) === 'IFCVERTEXPOINT' ? v3(ref(argsOf(f, j)[0])) : null; }); if (!ends[0] || !ends[1]) return null;
          var run = nameOfType(ok) === 'IFCEDGECURVE' ? edgeRun(ref(ea[2]), ends[0], ends[1], !(ea[3] && ea[3].e === 'F'), v3) : ends; if (!run) return null;
          if (!on) run.reverse(); out = out.concat(run.slice(0, -1));
        }
        return out;
      }
      /** The points along an edge's curve from one end to the other: a circle and an ellipse every five degrees at most, a B-spline by its spans; null for a curve of another kind. */
      function edgeRun(id, from, to, same, v3) {
        var k = at(id);
        for (var g = 0; k >= 0 && g < 4 && /^IFC(TRIMMEDCURVE|SURFACECURVE|SEAMCURVE|INTERSECTIONCURVE)$/.test(nameOfType(k)); g++) { var wa = argsOf(f, k); if (nameOfType(k) === 'IFCTRIMMEDCURVE' && wa[3] && wa[3].e === 'F') same = !same; k = at(ref(wa[0])); }
        if (k < 0) return null; var n = nameOfType(k); var a = argsOf(f, k); var i;
        if (n === 'IFCLINE') return [from, to];
        var closed = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * L < 1e-5;
        if (n === 'IFCCIRCLE' || n === 'IFCELLIPSE') {
          var fr = frame3(ref(a[0])); var r1 = num(a[1]); var r2 = n === 'IFCCIRCLE' ? r1 : num(a[2]); if (!fr || !r1 || !r2) return null;
          var angle = function (p) { var d = [p[0] - fr.o[0], p[1] - fr.o[1], p[2] - fr.o[2]]; return Math.atan2((d[0] * fr.y[0] + d[1] * fr.y[1] + d[2] * fr.y[2]) / r2, (d[0] * fr.x[0] + d[1] * fr.x[1] + d[2] * fr.x[2]) / r1); };
          var v = angle(from); var whole = 2 * Math.PI; var turn = closed ? whole : (((same ? 1 : -1) * (angle(to) - v)) % whole + whole) % whole; if (!same) turn = -turn;
          var many = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 36) - 1e-9)); var run = [from];
          for (i = 1; i < many; i++) { var w = v + turn * i / many; var c = Math.cos(w) * r1; var s = Math.sin(w) * r2; run.push([0, 1, 2].map(function (j) { return fr.o[j] + c * fr.x[j] + s * fr.y[j]; })); }
          return run.concat([to]);
        }
        var pts = null;
        if (n === 'IFCPOLYLINE') pts = refs(a[0]).map(v3);
        if (/^IFC(RATIONAL)?BSPLINECURVEWITHKNOTS$/.test(n)) pts = splinePoints(num(a[0]), refs(a[1]).map(v3), plain(a[5]), plain(a[6]), n === 'IFCRATIONALBSPLINECURVEWITHKNOTS' ? plain(a[8]) : null);
        if (!pts || pts.length < 2 || !pts.every(Boolean)) return null;
        // The part of the curve between the ends, which may be less than all of it.
        var near = function (p) { var best = 0; var least = Infinity; pts.forEach(function (q, j) { var d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < least - 1e-12) { least = d; best = j; } }); return best; };
        if (!same) pts = pts.slice().reverse();
        if (closed) return [from].concat(pts.slice(1, -1), [to]);
        var i0 = near(from); var i1 = near(to); var part = i0 <= i1 ? pts.slice(i0 + 1, i1) : pts.slice(i0 + 1).concat(pts.slice(1, i1)); return [from].concat(part, [to]);
      }
      /** Points along a B-spline: twelve to a span, after its knots and, for a rational one, its weights. */
      function splinePoints(p, control, times, knots, weights) {
        if (!(p >= 1) || !Array.isArray(times) || !Array.isArray(knots) || !control.every(Boolean)) return null;
        var u = []; knots.forEach(function (x, i) { for (var j = 0; j < Number(times[i]); j++) u.push(Number(x)); }); var last = control.length - 1; if (u.length !== control.length + p + 1) return null;
        var pts = control.map(function (c, i) { var w = weights ? Number(weights[i]) || 1 : 1; return [c[0] * w, c[1] * w, c[2] * w, w]; }); var spans = []; for (var i = p; i <= last; i++) if (u[i + 1] > u[i]) spans.push(i); if (!spans.length || spans.length > 500) return null;
        var valueAt = function (x, k) {
          var d = []; for (var j = 0; j <= p; j++) d.push(pts[j + k - p].slice());
          for (var r = 1; r <= p; r++) for (var q = p; q >= r; q--) { var lo = u[q + k - p]; var t = (x - lo) / (u[q + 1 + k - r] - lo); for (var c = 0; c < 4; c++) d[q][c] = (1 - t) * d[q - 1][c] + t * d[q][c]; }
          return [d[p][0] / d[p][3], d[p][1] / d[p][3], d[p][2] / d[p][3]];
        };
        var out = []; var cut = p === 1 ? 1 : 12; spans.forEach(function (k) { for (var s = 0; s < cut; s++) out.push(valueAt(u[k] + (u[k + 1] - u[k]) * s / cut, k)); }); out.push(valueAt(u[last + 1], spans[spans.length - 1])); return out;
      }
      /** A face's normal, twice its area long. */
      function normalOf(pts) {
        var n = [0, 0, 0]; var o = pts[0];
        for (var i = 1; i + 1 < pts.length; i++) { var u = [0, 1, 2].map(function (j) { return pts[i][j] - o[j]; }); var v = [0, 1, 2].map(function (j) { return pts[i + 1][j] - o[j]; }); n[0] += u[1] * v[2] - u[2] * v[1]; n[1] += u[2] * v[0] - u[0] * v[2]; n[2] += u[0] * v[1] - u[1] * v[0]; }
        return n;
      }
      /** A ring's area in plan, more than nothing counter-clockwise, and its middle. */
      function middleOf(ring) {
        var s = 0; var x = 0; var y = 0; var o = ring[0];
        ring.forEach(function (p, i) { var q = ring[(i + 1) % ring.length]; var c = (p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1]); s += c / 2; x += (p[0] + q[0] - 2 * o[0]) * c / 6; y += (p[1] + q[1] - 2 * o[1]) * c / 6; });
        return { area: s, at: s ? [o[0] + x / s, o[1] + y / s] : o.slice(0, 2) };
      }
      /** The rings round faces that lie beside each other in plan, without the edges two of them share and the corners on a straight side. */
      function rimsOf(faces) {
        var tol = 0.0002 / (L || 1); var key = function (p) { return Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol); }; var next = new Map(); var pts = new Map();
        faces.forEach(function (c) {
          c.forEach(function (p, i) {
            var q = c[(i + 1) % c.length]; var a = key(p); var b = key(q); if (a === b) return;
            pts.set(a, [p[0], p[1]]); pts.set(b, [q[0], q[1]]); var back = next.get(b) || []; var j = back.indexOf(a);
            if (j >= 0) back.splice(j, 1); else next.set(a, (next.get(a) || []).concat([b]));
          });
        });
        var out = [];
        next.forEach(function (list, start) {
          while (list.length) {
            var ring = [pts.get(start)]; var now = list.pop(); var guard = 0;
            while (now !== start && guard++ < 1e5) { ring.push(pts.get(now)); var on = next.get(now); if (!on || !on.length) return; now = on.pop(); }
            for (var i = 0; i < ring.length && ring.length > 3;) { var a = ring[(i + ring.length - 1) % ring.length]; var p = ring[i]; var b = ring[(i + 1) % ring.length]; if (Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) <= tol * Math.hypot(b[0] - a[0], b[1] - a[1])) { ring.splice(i, 1); i = Math.max(0, i - 1); } else i++; }
            if (ring.length > 2) out.push(ring);
          }
        });
        return out;
      }
      /** The one ring round some rings beside each other in plan, else the convex one round them all. */
      function roundOf(rings) {
        var whole = 0; rings.forEach(function (r) { whole += middleOf(r).area; });
        var best = rimsOf(rings).sort(function (a, b) { return middleOf(b).area - middleOf(a).area; })[0]; if (best && middleOf(best).area > 0.95 * whole) return best;
        var list = [].concat.apply([], rings).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        var half = function (way) { var out = []; way.forEach(function (p) { while (out.length > 1 && (out[out.length - 1][0] - out[out.length - 2][0]) * (p[1] - out[out.length - 1][1]) - (out[out.length - 1][1] - out[out.length - 2][1]) * (p[0] - out[out.length - 1][0]) <= 0) out.pop(); out.push(p); }); return out.slice(0, -1); };
        return half(list).concat(half(list.slice().reverse()));
      }
      /** The part of a ring on the same side of the line through an edge as a point. */
      function cutAt(ring, edge, point) {
        var side = function (p) { return (edge[1][0] - edge[0][0]) * (p[1] - edge[0][1]) - (edge[1][1] - edge[0][1]) * (p[0] - edge[0][0]); }; var way = side(point) < 0 ? -1 : 1; var out = [];
        ring.forEach(function (p, i) { var q = ring[(i + 1) % ring.length]; var a = side(p) * way; var b = side(q) * way; if (a >= 0) out.push(p); if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push([p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]); });
        return out;
      }
      /** The faces of a stair's or a ramp's body, all of its items; null when one is not read. */
      function bodyFaces(items) { var out = []; return items.every(function (x) { return itemFaces(x, function (p) { return p; }, out, 0); }) ? out : null; }
      /**
       * A flight's steps seen from above (G352, P-1993): its treads are the level upper sides of its body, whatever that is made of. The front edge of every
       * tread but the lowest, the line walked, up through the middle of the treads, and the ring round them, all in the element's own coordinates; null for
       * a body that is not read and for fewer than two treads.
       */
      function stepsOf(faces) {
        var small = 0.02 / (L * L || 1); var gap = 0.01 / (L || 1);
        var treadsOf = function (up) {
          var level = []; faces.forEach(function (c) { var n = normalOf(c); if (n[2] * up > 0.999 * Math.hypot(n[0], n[1], n[2])) level.push({ z: c[0][2], ring: up < 0 ? c.slice().reverse() : c }); });
          level.sort(function (x, y) { return x.z - y.z; });
          var rows = []; level.forEach(function (x) { var last = rows[rows.length - 1]; if (last && x.z - last.z <= gap) last.rings.push(x.ring); else rows.push({ z: x.z, rings: [x.ring] }); });
          var out = rows.map(function (x) { var best = null; rimsOf(x.rings).forEach(function (r) { var m = middleOf(r); if (m.area >= small && (!best || m.area > best.area)) best = { z: x.z, ring: r, area: m.area, mid: m.at }; }); return best; }).filter(Boolean);
          // The ends of a stringer or of a post are level too, and much smaller than a tread.
          var usual = out.map(function (x) { return x.area; }).sort(function (a, b) { return a - b; })[Math.floor(out.length / 2)]; return out.filter(function (x) { return x.area >= 0.3 * usual; });
        };
        // A shell whose faces are turned inwards has its treads the other way.
        var treads = treadsOf(1); if (treads.length < 2) treads = treadsOf(-1); if (treads.length < 2 || treads.length > 200) return null;
        var mid = treads.map(function (x) { return x.mid; }); var fronts = []; var parts = [];
        for (var t = 1; t < treads.length; t++) {
          // The edge met first on the way up from the tread below.
          var from = mid[t - 1]; var to = mid[t]; var r = treads[t].ring; var best = null; var near = 2; var edge = 0;
          for (var g = 0; g < r.length; g++) {
            var b = r[g]; var c = r[(g + 1) % r.length]; var ux = to[0] - from[0]; var uy = to[1] - from[1]; var vx = c[0] - b[0]; var vy = c[1] - b[1]; var den = ux * vy - uy * vx;
            if (Math.abs(den) < 1e-12) continue;
            var on = ((b[0] - from[0]) * vy - (b[1] - from[1]) * vx) / den; var by = ((b[0] - from[0]) * uy - (b[1] - from[1]) * ux) / den;
            if (on >= -1e-9 && on < near && by >= -1e-9 && by <= 1 + 1e-9) { near = on; best = [b, c]; edge = g; }
          }
          // A bowed front goes on along the pieces it is drawn by, as long as they bend it only a little.
          var front = best ? best.slice() : []; var straight = true;
          if (best) [1, -1].forEach(function (way) {
            for (var i = 1; i < r.length - 1; i++) {
              var tail = way > 0 ? front.slice(-2) : [front[1], front[0]]; var on = r[(edge + (way > 0 ? 1 + i : r.length - i)) % r.length]; var d1 = [tail[1][0] - tail[0][0], tail[1][1] - tail[0][1]]; var d2 = [on[0] - tail[1][0], on[1] - tail[1][1]]; var l1 = Math.hypot(d1[0], d1[1]); var l2 = Math.hypot(d2[0], d2[1]);
              if (l2 < 0.3 * l1 || d1[0] * d2[0] + d1[1] * d2[1] < 0.95 * l1 * l2) break;
              straight = false; if (way > 0) front.push(on); else front.unshift(on);
            }
          });
          if (best) fronts.push(front);
          parts.push(best && straight ? cutAt(treads[t - 1].ring, best, from) : treads[t - 1].ring);
        }
        parts.push(treads[treads.length - 1].ring);
        var last = mid.length - 1; var out = function (p, q) { return [p[0] + (p[0] - q[0]) / 2, p[1] + (p[1] - q[1]) / 2]; };
        return { fronts: fronts, walk: [out(mid[0], mid[1])].concat(mid, [out(mid[last], mid[last - 1])]), ring: roundOf(parts.filter(function (x) { return x.length > 2; })) };
      }
      /** A ramp seen from above (P-1993): for each sloping upper side the line up it through its middle, and the ring round its upper sides; null when none slopes. */
      function slopesOf(faces) {
        var planes = []; var tops = []; var tol = 0.002 / (L || 1);
        var read = function (up) {
          faces.forEach(function (c) {
            var n = normalOf(c); var l = Math.hypot(n[0], n[1], n[2]); if (!l || n[2] * up < 0.7 * l) return;
            var g = [-n[0] / n[2], -n[1] / n[2]]; var ring = up < 0 ? c.slice().reverse() : c; tops.push(ring); if (Math.hypot(g[0], g[1]) < 0.01) return;
            var h = c[0][2] - g[0] * c[0][0] - g[1] * c[0][1]; var same = planes.filter(function (x) { return Math.hypot(x.g[0] - g[0], x.g[1] - g[1]) < 1e-3 && Math.abs(x.g[0] * c[0][0] + x.g[1] * c[0][1] + x.h - c[0][2]) < tol; })[0];
            if (same) same.rings.push(ring); else planes.push({ g: g, h: h, rings: [ring] });
          });
        };
        read(1); if (!tops.length) read(-1);
        var runs = [].concat.apply([], planes.map(function (x) { return rimsOf(x.rings).map(function (r) { var m = middleOf(r); return { g: x.g, ring: r, area: m.area, at: m.at }; }); })); var most = Math.max.apply(null, [0].concat(runs.map(function (x) { return x.area; })));
        var walks = runs.filter(function (x) { return x.area > 0 && x.area >= 0.2 * most; }).map(function (x) {
          var l = Math.hypot(x.g[0], x.g[1]); var u = [x.g[0] / l, x.g[1] / l]; var low = 0; var high = 0;
          x.ring.forEach(function (p, i) {
            var q = x.ring[(i + 1) % x.ring.length]; var a = u[0] * (p[1] - x.at[1]) - u[1] * (p[0] - x.at[0]); var b = u[0] * (q[1] - x.at[1]) - u[1] * (q[0] - x.at[0]); if ((a > 0) === (b > 0)) return;
            var k = a / (a - b); var d = u[0] * (p[0] + (q[0] - p[0]) * k - x.at[0]) + u[1] * (p[1] + (q[1] - p[1]) * k - x.at[1]); low = Math.min(low, d); high = Math.max(high, d);
          });
          return [low, high].map(function (d) { return [x.at[0] + u[0] * d, x.at[1] + u[1] * d]; });
        });
        return walks.length ? { walks: walks, ring: roundOf(tops) } : null;
      }
      /** How low a body reaches in the model, in file units, by the element's full placement: extruded solids and face sets; null for others. */
      function bodyLow(items, m) { var span = bodySpan(items, m); return span ? span[0] : null; }
      /** How low and how high a body reaches in the model, as bodyLow reads it; null for others. */
      function bodySpan(items, m) {
        var low = Infinity; var high = -Infinity;
        var up = function (p) { var z = m.o[2] + p[0] * m.x[2] + p[1] * m.y[2] + p[2] * m.z[2]; low = Math.min(low, z); high = Math.max(high, z); };
        for (var i = 0; i < items.length; i++) {
          var k = at(items[i]);
          for (var g = 0; k >= 0 && g < 4 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(k)); g++) k = at(ref(argsOf(f, k)[1]));
          if (k < 0) return null;
          var a = argsOf(f, k);
          if (/^IFC(POLYGONAL|TRIANGULATED)FACESET$/.test(nameOfType(k))) { var lk = at(ref(a[0])); var pts = lk >= 0 ? plain(argsOf(f, lk)[0]) : null; if (!Array.isArray(pts)) return null; pts.forEach(function (p) { up([Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]); }); continue; }
          if (nameOfType(k) !== 'IFCEXTRUDEDAREASOLID') return null;
          var fr = frame3(ref(a[1])); var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null; var len = num(a[3]); var ring = fr && Array.isArray(d) && len !== null ? profileRings(ref(a[0])) : null;
          if (!ring || !ring[0]) return null;
          var dl = Math.hypot(Number(d[0]) || 0, Number(d[1]) || 0, Number(d[2]) || 0) || 1;
          ring[0].forEach(function (p) {
            var q = [0, 1, 2].map(function (j) { return fr.o[j] + p[0] * fr.x[j] + p[1] * fr.y[j]; });
            up(q); up(q.map(function (v, j) { return v + ((Number(d[0]) || 0) * fr.x[j] + (Number(d[1]) || 0) * fr.y[j] + (Number(d[2]) || 0) * fr.z[j]) / dl * len; }));
          });
        }
        return low < Infinity ? [low, high] : null;
      }
      /**
       * The plane of a body's underside in the model, [a, b, c] for z = ax + by + c in file units: the lower end of a solid extruded up or down
       * from a level or sloping plane, or the one plane that all of a face set lies on or over; null for a body with several, or of another kind.
       */
      function bodyUnder(items, m) {
        var out = null; var turn = function (v) { return [0, 1, 2].map(function (j) { return m.x[j] * v[0] + m.y[j] * v[1] + m.z[j] * v[2]; }); }; var world = function (p) { var w = turn(p); return [m.o[0] + w[0], m.o[1] + w[1], m.o[2] + w[2]]; };
        var flat = function (n, p) { if (Math.abs(n[2]) < 0.05 * Math.hypot(n[0], n[1], n[2])) return null; var g = [-n[0] / n[2], -n[1] / n[2]]; return [g[0], g[1], p[2] - g[0] * p[0] - g[1] * p[1]]; };
        for (var i = 0; i < items.length; i++) {
          var k = at(items[i]); var found = null;
          for (var g = 0; k >= 0 && g < 4 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(k)); g++) k = at(ref(argsOf(f, k)[1]));
          if (k < 0) return null;
          var a = argsOf(f, k); var kind = nameOfType(k);
          if (kind === 'IFCEXTRUDEDAREASOLID') {
            var fr = frame3(ref(a[1])); var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null; var len = num(a[3]); if (!fr || !Array.isArray(d) || len === null) return null;
            var dl = Math.hypot(Number(d[0]) || 0, Number(d[1]) || 0, Number(d[2]) || 0) || 1; var one = world(fr.o); var by = turn([0, 1, 2].map(function (j) { return ((Number(d[0]) || 0) * fr.x[j] + (Number(d[1]) || 0) * fr.y[j] + (Number(d[2]) || 0) * fr.z[j]) / dl * len; }));
            var n = turn(fr.z); var ends = [flat(n, one), flat(n, [one[0] + by[0], one[1] + by[1], one[2] + by[2]])]; if (!ends[0]) return null;
            found = ends[1][2] < ends[0][2] ? ends[1] : ends[0];
          } else if (/^IFC(POLYGONAL|TRIANGULATED)FACESET$/.test(kind)) {
            var lk = at(ref(a[0])); var pts = lk >= 0 ? plain(argsOf(f, lk)[0]) : null; if (!Array.isArray(pts) || pts.length > 200) return null;
            var all = pts.map(function (p) { return world([Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]); }); var pick = plain(a[kind === 'IFCPOLYGONALFACESET' ? 3 : 4]); var tol = 0.001 / (L || 1);
            var faces = kind === 'IFCPOLYGONALFACESET' ? refs(a[2]).map(function (id) { var fk = at(id); return fk >= 0 ? plain(argsOf(f, fk)[0]) : null; }) : plain(a[3]); if (!Array.isArray(faces)) return null;
            for (var q = 0; q < faces.length; q++) {
              var c = (Array.isArray(faces[q]) ? faces[q] : []).slice(0, 3).map(function (v) { return all[(Array.isArray(pick) ? Number(pick[Number(v) - 1]) : Number(v)) - 1]; }); if (c.length < 3 || !c[0] || !c[1] || !c[2]) return null;
              var u = [0, 1, 2].map(function (j) { return c[1][j] - c[0][j]; }); var w = [0, 1, 2].map(function (j) { return c[2][j] - c[0][j]; }); var plane = flat([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], c[0]);
              if (!plane || !all.every(function (p) { return p[2] >= plane[0] * p[0] + plane[1] * p[1] + plane[2] - tol; })) continue;
              if (found && !all.every(function (p) { return Math.abs((plane[0] - found[0]) * p[0] + (plane[1] - found[1]) * p[1] + plane[2] - found[2]) < 2 * tol; })) return null;
              found = plane;
            }
          }
          // Layers drawn one by one lie on each other: the lowest.
          if (!found || (out && (Math.abs(found[0] - out[0]) > 1e-6 || Math.abs(found[1] - out[1]) > 1e-6))) return null;
          if (!out || found[2] < out[2]) out = found;
        }
        return out;
      }
      /**
       * The outline in plan of a body of flat faces with upright sides (an IfcFacetedBrep: a floor that falls toward its drains, G436): the sides
       * seen from above, chained into rings, the outer one first, and the points its top falls to, in the element's frame. null when the sides make
       * no closed rings or the rings are not all that the body covers.
       */
      function brepPlan(id) {
        var k = at(id);
        for (var g = 0; k >= 0 && g < 4 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(k)); g++) k = at(ref(argsOf(f, k)[1]));
        if (k < 0 || !/^IFCFACETEDBREP(WITHVOIDS)?$/.test(nameOfType(k))) return null;
        var shell = at(ref(argsOf(f, k)[0])); var list = shell >= 0 ? refs(argsOf(f, shell)[0]) : [];
        if (!list.length || list.length > 2000) return null;
        var tol = 1e-4 / (L || 1); var key = function (p) { return Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol); };
        var point = function (r) { var j = at(r); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
        var sides = new Map(); var spot = new Map(); var tops = []; var covered = 0;
        for (var i = 0; i < list.length; i++) {
          var bounds = refs(argsOf(f, at(list[i]))[0]);
          for (var b = 0; b < bounds.length; b++) {
            var bk = at(bounds[b]); var ba = bk >= 0 ? argsOf(f, bk) : null; var loop = ba ? at(ref(ba[0])) : -1;
            if (loop < 0 || nameOfType(loop) !== 'IFCPOLYLOOP') return null;
            var pts = refs(argsOf(f, loop)[0]).map(point); if (pts.length < 3 || pts.some(function (p) { return !p; })) return null;
            var turned = ba[1] === false || (ba[1] && ba[1].e === 'F') ? -1 : 1; var area = areaOf(pts) * turned; var lo = pts[0]; var hi = pts[0];
            pts.forEach(function (p) { if (p[0] < lo[0] - tol || (Math.abs(p[0] - lo[0]) <= tol && p[1] < lo[1])) lo = p; if (p[0] > hi[0] + tol || (Math.abs(p[0] - hi[0]) <= tol && p[1] > hi[1])) hi = p; });
            var wide = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
            // A hole in a level face counts against it by its own turn.
            if (Math.abs(area) > tol * wide) { covered += (nameOfType(bk) === 'IFCFACEOUTERBOUND' || bounds.length === 1 ? 1 : -1) * Math.abs(area); if (area > 0) tops.push(pts); continue; }
            var ka = key(lo); var kb = key(hi); if (ka === kb) continue;
            spot.set(ka, lo); spot.set(kb, hi); sides.set(ka + '|' + kb, [ka, kb]);
          }
        }
        var next = new Map(); sides.forEach(function (e) { e.forEach(function (one, n) { next.set(one, (next.get(one) || []).concat([e[1 - n]])); }); });
        if (next.size < 3 || Array.from(next.values()).some(function (x) { return x.length !== 2; })) return null;
        var rings = []; var been = new Set();
        next.forEach(function (_x, first) {
          if (been.has(first)) return;
          var ring = []; var here = first; var last = null;
          while (!been.has(here)) { been.add(here); ring.push(spot.get(here).slice(0, 2)); var to = next.get(here); var go = to[0] !== last && !been.has(to[0]) ? to[0] : to[1]; last = here; here = go; }
          // A point on a straight side, where two parts of the top meet, is no corner.
          ring = ring.filter(function (p, n) { var a = ring[(n + ring.length - 1) % ring.length]; var c = ring[(n + 1) % ring.length]; return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) > tol * Math.hypot(c[0] - a[0], c[1] - a[1]); });
          if (ring.length >= 3) rings.push(ring.concat([ring[0].slice()]));
        });
        rings.sort(function (p, q) { return Math.abs(areaOf(q)) - Math.abs(areaOf(p)); });
        var sum = rings.reduce(function (n, r, j) { return n + (j ? -1 : 1) * Math.abs(areaOf(r)); }, 0);
        if (!rings.length || Math.abs(covered / 2 - sum) > 1e-3 * sum) return null;
        // What the top falls to: a corner of it within the sides that lies under every one it is drawn to.
        var low = new Map(); tops.forEach(function (pts) { pts.forEach(function (p) { var it = low.get(key(p)) || { p: p, down: true }; if (pts.some(function (q) { return q !== p && q[2] <= p[2] + tol; })) it.down = false; low.set(key(p), it); }); });
        return { rings: rings, drains: Array.from(low.values()).filter(function (x) { return x.down && !spot.has(key(x.p)); }).map(function (x) { return x.p.slice(0, 2); }) };
      }
      /** The area a ring goes round, seen from above; below 0 when it goes round the other way. */
      function areaOf(ring) { return ring.reduce(function (n, p, i) { var q = ring[(i + 1) % ring.length]; return n + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0); }
      /**
       * The outline in plan of a room drawn as a face set (an IfcPolygonalFaceSet, as Bonsai draws an IfcSpace): its one face whose
       * corners all lie at its lowest height, in the element's frame, or the one ring the edges of several such faces make; null when
       * they make no single ring (a room in two parts, a hole) or the item is of another kind.
       */
      function faceSetRings(id) {
        var k = at(id);
        if (k < 0 || nameOfType(k) !== 'IFCPOLYGONALFACESET') return null;
        var s = argsOf(f, k);
        var lk = at(ref(s[0]));
        var coords = lk >= 0 ? plain(argsOf(f, lk)[0]) : null;
        if (!Array.isArray(coords) || !coords.length) return null;
        var pn = plain(s[3]); pn = Array.isArray(pn) ? pn.map(Number) : [];
        var point = function (i) {
          var p = pn.length ? pn[i - 1] : i;
          var c = Number.isInteger(p) && p >= 1 && p <= coords.length ? coords[p - 1] : null;
          return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null;
        };
        var faces = refs(s[2]).map(function (fid) {
          var fk = at(fid); var x = fk >= 0 ? plain(argsOf(f, fk)[0]) : null;
          return Array.isArray(x) ? x.map(function (i) { return point(Number(i)); }) : null;
        });
        if (!faces.length || faces.some(function (fc) { return !fc || fc.length < 3 || fc.some(function (p) { return !p; }); })) return null;
        var low = Infinity;
        faces.forEach(function (fc) { fc.forEach(function (p) { if (p[2] < low) low = p[2]; }); });
        var tol = 1e-6 / (L || 1);
        var under = faces.filter(function (fc) { return fc.every(function (p) { return Math.abs(p[2] - low) <= tol; }); });
        if (!under.length) return null;
        if (under.length === 1) { var one = under[0].map(function (p) { return [p[0], p[1]]; }); return [one.concat([one[0]])]; }
        // An underside of several faces (triangles, a split polygon): the edges that only one face has, chained into one ring.
        var key = function (p) { return Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol); };
        var count = new Map(); var at2 = new Map();
        under.forEach(function (fc) {
          fc.forEach(function (p, i) {
            var q = fc[(i + 1) % fc.length]; var ka = key(p); var kb = key(q);
            if (ka === kb) return;
            at2.set(ka, [p[0], p[1]]); at2.set(kb, [q[0], q[1]]);
            var e = ka < kb ? ka + '|' + kb : kb + '|' + ka;
            count.set(e, (count.get(e) || 0) + 1);
          });
        });
        var next = new Map(); var edges = 0;
        count.forEach(function (n, e) {
          if (n !== 1) return;
          var ab = e.split('|');
          [[ab[0], ab[1]], [ab[1], ab[0]]].forEach(function (d) { if (!next.has(d[0])) next.set(d[0], []); next.get(d[0]).push(d[1]); });
          edges++;
        });
        if (edges < 3) return null;
        var bad = false;
        next.forEach(function (list) { if (list.length !== 2) bad = true; });
        if (bad) return null;
        var first = next.keys().next().value; var prev = null; var cur = first; var chain = [];
        for (var g = 0; g <= edges; g++) {
          chain.push(at2.get(cur));
          var nb = next.get(cur); var go = nb[0] === prev ? nb[1] : nb[0];
          prev = cur; cur = go;
          if (cur === first) break;
        }
        if (cur !== first || chain.length !== edges) return null;
        return [chain.concat([chain[0]])];
      }
      /**
       * A line in plan of IfcCurveSegments (an IfcCompositeCurve, or what an IfcGradientCurve or an IfcSegmentedReferenceCurve lies on):
       * its length, the distances it is drawn at, and `at(d)` the point and the heading there, in file units. Straight lines, circles and
       * the spirals IFC 4.3 gives a transition; null for another curve, and for one whose segments do not meet as they were reckoned.
       */
      var planLines = new Map();
      function planLine(id) {
        if (!planLines.has(id)) { planLines.set(id, null); planLines.set(id, readPlanLine(id)); }
        return planLines.get(id);
      }
      function readPlanLine(id) {
        var k = at(id);
        for (var g = 0; k >= 0 && g < 3 && /^IFC(GRADIENT|SEGMENTEDREFERENCE)CURVE$/.test(nameOfType(k)); g++) k = at(ref(argsOf(f, k)[2]));
        if (k < 0 || nameOfType(k) !== 'IFCCOMPOSITECURVE') return null;
        var measure = function (v) { return v && v.t && v.t !== 'IFCLENGTHMEASURE' && v.t !== 'IFCNONNEGATIVELENGTHMEASURE' ? null : num(v); };
        var list = refs(argsOf(f, k)[0]); var segs = []; var along = 0; var end = null;
        for (var i = 0; i < list.length; i++) {
          var sk = at(list[i]);
          if (sk < 0 || nameOfType(sk) !== 'IFCCURVESEGMENT') return null;
          var a = argsOf(f, sk); var pl = placement(ref(a[1])); var from = measure(a[2]); var len = measure(a[3]);
          if (!pl || from === null || len === null) return null;
          if (end && Math.hypot(end[0] - pl.x, end[1] - pl.y) > Math.max(0.01 / L, along * 1e-5)) return null;
          if (Math.abs(len) < 1e-9 / L) { end = [pl.x, pl.y]; continue; }
          var turned = turnOf(at(ref(a[4])), len);
          if (!turned) return null;
          var seg = segmentAt(pl, turned, from, len);
          segs.push({ from: along, len: Math.abs(len), at: seg, bend: turned.most });
          end = seg(Math.abs(len)); along += Math.abs(len);
        }
        if (!segs.length) return null;
        var marks = [];
        segs.forEach(function (s) {
          var n = s.bend ? arcSteps(s.bend * s.len, 1 / s.bend, ARC_SAG) : 1;
          for (var j = 0; j < n; j++) marks.push(s.from + s.len * j / n);
        });
        return { length: along, marks: marks, at: function (d) { var s = segs[0]; for (var j = 1; j < segs.length && segs[j].from <= d; j++) s = segs[j]; return s.at(Math.min(Math.max(d - s.from, 0), s.len)); } };
      }
      /** How a segment's parent curve has turned at a length along it, with the most it bends; null for a curve not known. */
      function turnOf(k, len) {
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k); var size = Math.abs(len);
        if (n === 'IFCLINE') return { most: 0, turn: function () { return 0; } };
        if (n === 'IFCCIRCLE') { var r = num(a[1]); return r > 0 ? { most: 1 / r, turn: function (s) { return s / r; } } : null; }
        if (len < 0) return null;
        // A term stands for the length whose curvature it gives: c = sign(t) |t| ^ -(p + 1) for c s ^ p.
        var term = function (v, p) { var t = num(v); return t ? Math.sign(t) * Math.pow(Math.abs(t), -(p + 1)) : 0; };
        var c = []; var wave = null; var top = { IFCSECONDORDERPOLYNOMIALSPIRAL: 2, IFCTHIRDORDERPOLYNOMIALSPIRAL: 3, IFCSEVENTHORDERPOLYNOMIALSPIRAL: 7 }[n];
        if (n === 'IFCCLOTHOID') c = [0, term(a[1], 1)];
        else if (top) for (var p = 0; p <= top; p++) c[p] = term(a[1 + top - p], p);
        else if (n === 'IFCCOSINESPIRAL') { c = [term(a[2], 0)]; wave = [term(a[1], 0), Math.PI / size, 0]; }
        else if (n === 'IFCSINESPIRAL') { c = [term(a[3], 0), term(a[2], 1)]; wave = [term(a[1], 0), 2 * Math.PI / size, -Math.PI / 2]; }
        else return null;
        var bend = function (s) { var v = wave ? wave[0] * Math.cos(wave[1] * s + wave[2]) : 0; for (var q = 0; q < c.length; q++) v += c[q] * Math.pow(s, q); return v; };
        return { bend: bend, most: 0, turn: function (s) { var v = wave ? wave[0] / wave[1] * Math.sin(wave[1] * s + wave[2]) : 0; for (var q = 0; q < c.length; q++) v += c[q] * Math.pow(s, q + 1) / (q + 1); return v; } };
      }
      /** The point and the heading a length into a segment that begins at its placement; `turned.most` is set for a spiral. */
      function segmentAt(pl, turned, from, len) {
        var way = len < 0 ? -1 : 1; var zero = turned.turn(from);
        if (turned.bend) for (var i = 0; i <= 20; i++) turned.most = Math.max(turned.most, Math.abs(turned.bend(from + len * i / 20)));
        var heading = function (s) { return pl.angle + turned.turn(from + way * s) - zero; };
        return function (s) {
          // Simpson's rule, a step per tenth of a radian turned at most.
          var n = 2 * Math.max(turned.most ? 8 : 1, Math.ceil(turned.most * s * 10)); var x = 0; var y = 0;
          for (var j = 0; j <= n; j++) { var w = j === 0 || j === n ? 1 : j % 2 ? 4 : 2; var t = heading(s * j / n); x += w * Math.cos(t); y += w * Math.sin(t); }
          return [pl.x + x * s / n / 3, pl.y + y * s / n / 3, heading(s)];
        };
      }
      /**
       * The outline in plan of a profile swept along a line (IfcSectionedSolidHorizontal: a road's layer, a kerb, a rail): the line
       * offset by how far the sections reach to its left and to its right; a cant's lean is not counted. null for one not read.
       */
      function sweptRing(id) {
        var s = sweptSides(id);
        return s ? ringOf(s.left, s.right) : null;
      }
      function ringOf(left, right) {
        var ring = right.concat(left.slice().reverse());
        return [ring.concat([ring[0]])];
      }
      /**
       * The one outline in plan of a body swept along a line with corners, as the core writes it (SolidModel): a solid for each stretch
       * between two corners and, at each, two faceted pieces that meet in the mitre, where the stretches' edges cross; null for another.
       */
      function sweptBody(items) {
        var runs = []; var pieces = 0;
        for (var i = 0; i < items.length; i++) {
          var k = at(items[i]); var n = k >= 0 ? nameOfType(k) : '';
          if (n === 'IFCFACETEDBREP') { pieces++; continue; }
          var s = n === 'IFCSECTIONEDSOLIDHORIZONTAL' ? sweptSides(items[i]) : null;
          if (!s) return null;
          runs.push(s);
        }
        if (runs.length < 2 || pieces !== 2 * (runs.length - 1)) return null;
        runs.sort(function (p, q) { return p.from - q.from; });
        var joined = function (side) {
          var out = runs[0][side].slice();
          for (var j = 1; j < runs.length; j++) {
            var p = out[out.length - 1]; var a = runs[j - 1].last; var q = runs[j][side][0]; var b = runs[j].first;
            var c = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b);
            var t = Math.abs(c) > 1e-9 ? ((q[0] - p[0]) * Math.sin(b) - (q[1] - p[1]) * Math.cos(b)) / c : 0;
            if (t > 0) out.push([p[0] + t * Math.cos(a), p[1] + t * Math.sin(a)]);
            out = out.concat(runs[j][side]);
          }
          return out;
        };
        return ringOf(joined('left'), joined('right'));
      }
      /** The two edges in plan of a solid swept along a line, where it begins, and the line's heading at its two ends; null for another. */
      function sweptSides(id) {
        var k = at(id);
        if (k < 0 || nameOfType(k) !== 'IFCSECTIONEDSOLIDHORIZONTAL') return null;
        var a = argsOf(f, k); var line = planLine(ref(a[0])); var sections = refs(a[1]); var places = refs(a[2]);
        if (!line || sections.length < 2 || sections.length !== places.length) return null;
        var cuts = [];
        for (var i = 0; i < sections.length; i++) {
          var rings = profileRings(sections[i]); var pk = at(places[i]);
          var pa = pk >= 0 && nameOfType(pk) === 'IFCAXIS2PLACEMENTLINEAR' ? argsOf(f, pk) : null; var dk = pa && ref(pa[2]) === null ? at(ref(pa[0])) : -1;
          var da = dk >= 0 && nameOfType(dk) === 'IFCPOINTBYDISTANCEEXPRESSION' ? argsOf(f, dk) : null;
          var d = da && !(da[0] && da[0].t === 'IFCPARAMETERVALUE') && !num(da[3]) ? num(da[0]) : null;
          if (!rings || d === null || (cuts.length && d < cuts[cuts.length - 1].d)) return null;
          var xs = rings[0].map(function (p) { return p[0]; }); var off = num(da[1]) || 0;
          cuts.push({ d: d, left: Math.max.apply(null, xs) + off, right: Math.min.apply(null, xs) + off });
        }
        var left = []; var right = [];
        for (var c = 1; c < cuts.length; c++) {
          var A = cuts[c - 1]; var B = cuts[c];
          if (B.d - A.d < 1e-9 / L) continue;
          [A.d].concat(line.marks.filter(function (m) { return m > A.d + 1e-6 / L && m < B.d - 1e-6 / L; }), [B.d]).forEach(function (m) {
            var p = line.at(m); var u = (m - A.d) / (B.d - A.d); var turn = 0;
            // At a corner of the line IFC mitres the solid at half the angle, whatever the programs draw.
            if (m > A.d && m < B.d) { turn = p[2] - line.at(m - 1e-6 / L)[2]; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (Math.abs(turn) < 1e-4 || Math.abs(turn) > 3) turn = 0; }
            var wide = 1 / Math.cos(turn / 2); var nx = -Math.sin(p[2] - turn / 2) * wide; var ny = Math.cos(p[2] - turn / 2) * wide;
            var l = A.left + (B.left - A.left) * u; var r = A.right + (B.right - A.right) * u;
            left.push([p[0] + nx * l, p[1] + ny * l]); right.push([p[0] + nx * r, p[1] + ny * r]);
          });
        }
        if (left.length < 2) return null;
        var bit = Math.min(1e-6 / L, (cuts[cuts.length - 1].d - cuts[0].d) / 4);
        return { left: left, right: right, from: cuts[0].d, first: line.at(cuts[0].d + bit)[2], last: line.at(cuts[cuts.length - 1].d - bit)[2] };
      }
      /**
       * The outline in plan of a round bar bent along its line (IfcSweptDiskSolid: a reinforcing bar, a stirrup, a handrail), as wide as
       * it is thick, however its line goes up and down; a plumb one is its circle. null for one not read (G271).
       */
      function diskRing(id) {
        var k = at(id);
        if (k < 0 || !/^IFCSWEPTDISKSOLID(POLYGONAL)?$/.test(nameOfType(k))) return null;
        var a = argsOf(f, k); var r = num(a[1]); var line = curvePoints(ref(a[0]), 0);
        if (!line || !(r > 0)) return null;
        var near = 1e-6 / L; var pts = [];
        line.forEach(function (p) { var last = pts[pts.length - 1]; if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > near) pts.push(p); });
        // A bar standing in one plumb plane is seen as a line between its two outermost points, wherever it turns back.
        var far = pts[0]; pts.forEach(function (p) { if (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(far[0] - pts[0][0], far[1] - pts[0][1])) far = p; });
        var dx = far[0] - pts[0][0]; var dy = far[1] - pts[0][1]; var l = Math.hypot(dx, dy);
        if (l <= near) {
          var ring = []; for (var i = 0; i <= 12; i++) ring.push([pts[0][0] + r * Math.cos(i % 12 * Math.PI / 6), pts[0][1] + r * Math.sin(i % 12 * Math.PI / 6)]);
          return [ring];
        }
        if (pts.every(function (p) { return Math.abs((p[0] - pts[0][0]) * dy - (p[1] - pts[0][1]) * dx) <= near * l; })) {
          var on = pts.map(function (p) { return ((p[0] - pts[0][0]) * dx + (p[1] - pts[0][1]) * dy) / l; });
          pts = [Math.min.apply(null, on), Math.max.apply(null, on)].map(function (s) { return [pts[0][0] + dx / l * s, pts[0][1] + dy / l * s]; });
        }
        var side = function (w) {
          return pts.map(function (p, j) { var u = pts[Math.max(0, j - 1)]; var v = pts[Math.min(pts.length - 1, j + 1)]; var h = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [p[0] - (v[1] - u[1]) / h * w, p[1] + (v[0] - u[0]) / h * w]; });
        };
        var band = side(r).concat(side(-r).reverse());
        return [band.concat([band[0]])];
      }
      /**
       * The rings in plan of a body's item: a solid (solidRings, else solidHull), or an IfcMappedItem (a type's shape, such as Typ ur
       * element leaves it) by its RepresentationMap's items, carried by its MappingOrigin and its MappingTarget (turned about Z only,
       * moved and scaled alike, mirrored when its Axis3 points down); null for an item it cannot read.
       */
      function itemRings(id, depth) {
        var k = at(id);
        if (k < 0 || depth > 4) return null;
        if (nameOfType(k) !== 'IFCMAPPEDITEM') return solidRings(id, 0) || solidHull(id, 0) || sweptRing(id) || diskRing(id);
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

      // ---- the plan symbols of doors and windows (P-552) ------------------------------------------------------
      /** The most curves a symbol may have, and the most points; one past it is left to the drawing's own symbol. */
      var SYMBOL_CURVES = 400; var SYMBOL_POINTS = 20000;
      var planContexts = new Map();
      /** Whether a representation context is seen in plan: a sub-context for PLAN_VIEW, or one of the type Plan with no view said. */
      function inPlan(id) {
        if (planContexts.has(id)) return planContexts.get(id);
        var k = at(id); var yes = false;
        if (k >= 0) {
          var a = argsOf(f, k);
          if (nameOfType(k) === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') {
            var view = a[8] && a[8].e ? a[8].e : 'NOTDEFINED'; var pk = at(ref(a[6]));
            yes = view === 'PLAN_VIEW' || (view === 'NOTDEFINED' && pk >= 0 && /^\s*plan\s*$/i.test(String(argsOf(f, pk)[1] || '')));
          } else yes = /^\s*plan\s*$/i.test(String(a[1] || ''));
        }
        planContexts.set(id, yes);
        return yes;
      }
      /** How an IfcMappedItem carries its map's points: turned in the plane, scaled alike and moved, mirrored too; null for another. */
      function flatCarry(a, map) {
        var origin = placement(ref(map[0])); var tk = at(ref(a[1]));
        if (!origin) return null;
        if (tk < 0) return function (p) { return apply(origin, p); };
        var ta = argsOf(f, tk); var sc = num(ta[3]) === null ? 1 : num(ta[3]);
        if (/NONUNIFORM$/.test(nameOfType(tk))) return null;
        var v = function (r) { var j = at(r); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
        var x = v(ref(ta[0])); var y = v(ref(ta[1])); var z = v(ref(ta[4])); var o = xy(ref(ta[2])) || [0, 0];
        if ((x && Math.abs(x[2]) > 1e-9) || (y && Math.abs(y[2]) > 1e-9) || (z && (Math.abs(z[0]) > 1e-9 || Math.abs(z[1]) > 1e-9))) return null;
        var angle = x ? Math.atan2(x[1], x[0]) : y ? Math.atan2(y[1], y[0]) - Math.PI / 2 : 0;
        // The second axis on the other side of the first than a quarter turn to the left: the map is mirrored.
        var flip = z ? z[2] < 0 : !!(x && y && x[0] * y[1] - x[1] * y[0] < 0);
        var to = { x: o[0], y: o[1], angle: angle, flip: flip };
        return function (p) { var q = apply(origin, p); return apply(to, [q[0] * sc, q[1] * sc]); };
      }
      /** The curves of a representation item into `out`; false when one of them is not followed, or when they are too many. */
      function symbolCurves(id, out, carry, depth) {
        var k = at(id);
        out.steps = (out.steps || 0) + 1;
        if (k < 0 || depth > 4 || out.steps > 5 * SYMBOL_CURVES || out.length >= SYMBOL_CURVES) return false;
        var n = nameOfType(k); var a = argsOf(f, k);
        // The text beside a symbol is the drawing's own to write, and a point is no line.
        if (/^IFCTEXTLITERAL/.test(n) || n === 'IFCCARTESIANPOINT') return true;
        if (n === 'IFCGEOMETRICSET' || n === 'IFCGEOMETRICCURVESET') return refs(a[0]).every(function (c) { return symbolCurves(c, out, carry, depth + 1); });
        if (n === 'IFCANNOTATIONFILLAREA') return [ref(a[0])].concat(refs(a[1])).every(function (c) { return symbolCurves(c, out, carry, depth + 1); });
        if (n === 'IFCMAPPEDITEM') {
          var mk = at(ref(a[0])); if (mk < 0) return false;
          var ma = argsOf(f, mk); var rk = at(ref(ma[1])); var by = flatCarry(a, ma);
          if (rk < 0 || !by) return false;
          var next = function (p) { return carry(by(p)); };
          return refs(argsOf(f, rk)[3]).every(function (c) { return symbolCurves(c, out, next, depth + 1); });
        }
        var pts = curvePoints(id, 0);
        if (!pts) return false;
        out.points = (out.points || 0) + pts.length;
        if (out.points > SYMBOL_POINTS) return false;
        out.push(pts.map(carry));
        return true;
      }
      /**
       * The symbol the file itself has for a door or a window in plan: the curves of its representations seen in plan (Annotation, or
       * a flat Body as Bonsai writes it; an Axis, a Box and a FootPrint are no symbols), carried by `toPlan`. null when it has none
       * or one that is not wholly read, so that the drawing never shows half a symbol.
       */
      function symbolOf(reps, toPlan) {
        var out = [];
        for (var i = 0; i < reps.length; i++) {
          var k = at(reps[i]); if (k < 0) continue;
          var a = argsOf(f, k);
          if (/^(axis|box|footprint)$/i.test(String(a[1] || '')) || !inPlan(ref(a[0]))) continue;
          if (!refs(a[3]).every(function (c) { return symbolCurves(c, out, toPlan, 0); })) return null;
        }
        return out.length ? out.map(function (l) { return l.slice(); }) : null;
      }

      // ---- the elements --------------------------------------------------------------------------------------
      /** The height over a storey its plan is cut at, in metres (data/plan-cut CUT). */
      var PLAN_CUT = 1.2;
      /** Where a type of doors or windows says how it opens or is divided. */
      var WAY_AT = { IFCDOORSTYLE: 8, IFCDOORTYPE: 10, IFCWINDOWSTYLE: 9, IFCWINDOWTYPE: 10 };
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        // A room separation line, by its axis (null when it cannot be read): it parts two rooms and is no element (data/room-parts).
        if (name === 'IFCVIRTUALELEMENT') {
          list.forEach(function (k) {
            var a = argsOf(f, k); if (a[8] && a[8].e === 'PROVISIONFORVOID') return; var st = storeyOf(f.ids[k]); if (!st) return;
            var full = placementMatrix(f, a[5]); var shape = at(ref(a[6])); var axis = null;
            if (full && shape >= 0) refs(argsOf(f, shape)[2]).forEach(function (r) { var ra = at(r) < 0 ? null : argsOf(f, at(r)); if (ra && /^axis$/i.test(String(ra[1] || ''))) refs(ra[3]).forEach(function (c) { axis = axis || curvePoints(c, 0); }); });
            var c2 = Math.cos(st.own.angle); var s2 = Math.sin(st.own.angle);
            (st.lines = st.lines || []).push({ id: f.ids[k], guid: String(a[0] || ''), pts: axis ? axis.map(function (p) {
              var wx = full.o[0] + full.x[0] * p[0] + full.y[0] * p[1] - st.own.origin[0]; var wy = full.o[1] + full.x[1] * p[0] + full.y[1] * p[1] - st.own.origin[1];
              return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
            }) : null });
          });
          return;
        }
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
          var fullAt = placementMatrix(f, a[5]); var full = fullAt && fullAt.bent ? fullAt : null;
          var planeOn = function (on) {
            var cs = on === st ? c2 : Math.cos(on.own.angle); var sn = on === st ? s2 : Math.sin(on.own.angle);
            return function (p) {
              var wx = full ? full.o[0] + full.x[0] * p[0] + full.y[0] * p[1] - on.own.origin[0] : own.origin[0] + c1 * p[0] - s1 * p[1] - on.own.origin[0];
              var wy = full ? full.o[1] + full.x[1] * p[0] + full.y[1] * p[1] - on.own.origin[1] : own.origin[1] + s1 * p[0] + c1 * p[1] - on.own.origin[1];
              return [tidy((cs * wx + sn * wy) * L), tidy((-sn * wx + cs * wy) * L)];
            };
          };
          var toPlan = planeOn(st);
          var axis = null; var rings = null; var drains = null; var from = ''; var bodies = []; var boxed = false;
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
            } else if (/^body$/i.test(ident)) bodies = bodies.concat(items); else if (/^(box|reference)$/i.test(ident)) boxed = true;
          }
          if (!rings && bodies.length) {
            var all = sweptBody(bodies) || [];
            // A solid extruded sideways (a cladding along its wall, a covering in a slab's tilted plane) by the hull of its two ends.
            for (var b = all.length ? bodies.length : 0; b < bodies.length && all; b++) { var got = itemRings(bodies[b], 0); all = got ? all.concat(got) : null; }
            if (all && all.length) { rings = all; from = 'body'; }
            // A room Bonsai drew as a face set (gap 52) by its underside, so that it is drawn and chosen in the plan.
            if (!rings && name === 'IFCSPACE') {
              var under = [];
              for (var u = 0; u < bodies.length && under; u++) { var low = faceSetRings(bodies[u]); under = low ? under.concat(low) : null; }
              if (under && under.length) { rings = under; from = 'body'; }
            }
            // A floor of flat faces, as one that falls toward its drains is drawn (G436).
            var flats = !rings && bodies.length === 1 && /^IFC(SLAB|COVERING)/.test(name) ? brepPlan(bodies[0]) : null;
            if (flats) { rings = flats.rings; drains = flats.drains; from = 'body'; }
            // A layer, a kerb or an earthwork laid between surfaces, as in a junction (P-2222), by the rims of what faces upwards.
            if (!rings && bodies.length && /^IFC(COURSE|PAVEMENT|KERB|EARTHWORKSFILL|EARTHWORKSCUT|EARTHWORKSELEMENT|SURFACEFEATURE)$/.test(name)) {
              var up9 = bodyFaces(bodies); var rims = up9 ? rimsOf(up9.filter(function (c) { var n = normalOf(c); return n[2] > 1e-6 * Math.hypot(n[0], n[1], n[2]); })) : [];
              rims.sort(function (p, q) { return Math.abs(areaOf(q)) - Math.abs(areaOf(p)); });
              // Slivers, where two of its faces meet askew, are no part of it.
              rims = rims.filter(function (r) { return Math.abs(areaOf(r)) > 1e-3 * Math.abs(areaOf(rims[0])); });
              if (rims.length) { rings = rims.map(function (r) { return r.concat([r[0].slice()]); }); from = 'body'; }
            }
          }
          // A stair's treads and a ramp's slopes (G352, P-1993), which also give the outline of one drawn as a shell or a face set.
          var climb = null;
          if (/^IFC(STAIR|RAMP)(FLIGHT)?$/.test(name) && bodies.length) {
            var sides9 = bodyFaces(bodies); climb = sides9 ? (/^IFCRAMP/.test(name) ? slopesOf(sides9) : stepsOf(sides9)) : null;
            if (climb && !rings && climb.ring.length > 2) { rings = [climb.ring.concat([climb.ring[0]])]; from = 'body'; }
          }
          var fill = /^IFC(DOOR|WINDOW)(STANDARDCASE)?$/.test(name);
          var base = { id: f.ids[k], guid: String(a[0] || ''), type: prettyType(name), name: typeof a[2] === 'string' ? a[2] : '' };
          // The whole a part is aggregated in (an IfcElementAssembly, a roof, a stair), so that the plan can choose the whole from a
          // part; a storey or a building aggregating it is no whole.
          var wk = parent.has(base.id) ? at(parent.get(base.id)) : -1;
          var whole = wk >= 0 && !STRUCTURE.test(nameOfType(wk)) && !ROOMS.test(nameOfType(wk)) && isProductName(nameOfType(wk)) ? parent.get(base.id) : null;
          // What lies wholly under the storey's floor (G375): the plan's cut does not show it, so a point snaps to it last. A footing or a pile whose
          // body gives no height lies there too, and one whose top is the floor.
          var low = false;
          if (/^IFC(FOOTING|PILE|SLAB|BEAM)/.test(name) && bodies.length) {
            var span9 = bodySpan(bodies, fullAt || { o: own.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }); var deep = /^IFC(FOOTING|PILE)/.test(name);
            low = span9 ? (span9[1] - st.own.origin[2]) * L < (deep ? 0.001 : -0.01) : deep;
          }
          if (climb) (climb.walks || [climb.walk]).forEach(function (walk) { (st.stairs = st.stairs || []).push(Object.assign({ id: base.id, type: base.type, fronts: (climb.fronts || []).map(function (e) { return e.map(toPlan); }), walk: walk.map(toPlan) }, whole !== null ? { whole: whole } : {})); });
          if (axis) st.axes.push(Object.assign({ id: base.id, guid: base.guid, type: base.type, name: base.name, pts: axis.map(toPlan) }, whole !== null ? { whole: whole } : {}, low ? { low: true } : {},
            axis.bent ? Object.assign({ bent: true, length: tidy(axis.len * L) }, axis.circle ? { arc: { center: toPlan(axis.circle.center), radius: tidy(axis.circle.radius * L) } } : {}) : {},
            /^IFCWALL/.test(name) && (axis.bent || (bodies.length && !boxBody(bodies))) ? { fixed: true } : {},
            // A wall built up in parts keeps its outline and its box, or its solid as a Reference, and has no body to change (P-2643).
            /^IFCWALL/.test(name) && !bodies.length && from === 'footprint' && boxed ? { fixed: true } : {}));
          // A wall's top above the storey, where its body says it, so that Beklädnad's Överkant is checked before the preview (#6).
          var top = /^IFCWALL/.test(name) && bodies.length ? bodyTop(bodies) : null;
          var cuts = top !== null ? bodyCuts(bodies) : null;
          // A roof, a slab or a ceiling that lies wholly over the height the plan is cut at: drawn as what is above it, never over the rooms.
          var over = false;
          if (rings && /^IFC(ROOF|SLAB|COVERING|PLATE)/.test(name)) { var lowest = bodies.length ? bodyLow(bodies, fullAt || { o: own.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }) : null; over = ((lowest === null ? own.origin[2] : lowest) - st.own.origin[2]) * L >= PLAN_CUT; }
          // So a wall whose foot lies over the cut, a dormer's (G402); of a body that does not say how low it reaches, it is not known.
          if (rings && /^IFCWALL/.test(name) && bodies.length) { var foot = bodyLow(bodies, fullAt || { o: own.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }); over = foot !== null && (foot - st.own.origin[2]) * L >= PLAN_CUT; }
          // The plane of a ceiling's, a slab's or a roof's underside over the storey (P-1071, P-1455), null for a ceiling whose body has not one:
          // what hangs under it finds its height there.
          var under;
          if (rings && /^IFC(ROOF|SLAB|COVERING)/.test(name)) {
            var lie = fullAt || { o: own.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }; var ck = name === 'IFCCOVERING' ? (a[8] && a[8].e ? a[8].e : '') : '';
            if (name === 'IFCCOVERING' && (!ck || ck === 'NOTDEFINED')) { var ct = at(typeOf.get(f.ids[k])); var own9 = ct >= 0 ? argsOf(f, ct)[9] : null; if (own9 && own9.e) ck = own9.e; }
            if (ck === 'CEILING' || name !== 'IFCCOVERING') {
              var plane = bodyUnder(bodies, lie); var gx = plane ? c2 * plane[0] + s2 * plane[1] : 0; var gy = plane ? -s2 * plane[0] + c2 * plane[1] : 0;
              if (plane) under = [Math.round(gx * 1e9) / 1e9, Math.round(gy * 1e9) / 1e9, tidy((plane[0] * st.own.origin[0] + plane[1] * st.own.origin[1] + plane[2] - st.own.origin[2]) * L)];
              else if (ck === 'CEILING' || over) under = null;
            }
          }
          // Where it stands and how it is turned, and its whole, for what a mirrored one becomes: the core turns it and does not mirror its form (data/wall-follow).
          if ((axis || rings) && !/^IFC(WALL|SPACE|COVERING|OPENING)/.test(name) && !fill) [base.id, whole].forEach(function (id) {
            if (id === null || (st.placed && st.placed[id])) return;
            var stand = id === base.id ? own : placementFrame(f, argsOf(f, at(id))[5]); if (!stand) return;
            var wx = stand.origin[0] - st.own.origin[0]; var wy = stand.origin[1] - st.own.origin[1];
            (st.placed = st.placed || {})[id] = [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L), Math.round((stand.angle - st.own.angle) * 1e9) / 1e9];
          });
          var called = name === 'IFCSPACE' && typeof a[7] === 'string' ? a[7] : '';
          if (rings) st.outlines.push(Object.assign({ id: base.id, guid: base.guid, type: base.type, name: base.name, from: from, rings: rings.map(function (ring) { return ring.map(toPlan); }) }, whole !== null ? { whole: whole } : {}, drains && drains.length ? { drains: drains.map(toPlan) } : {},
            top !== null ? { top: tidy((own.origin[2] + top - st.own.origin[2]) * L), seat: { origin: toPlan([0, 0]).concat(tidy((own.origin[2] - st.own.origin[2]) * L)), angle: Math.round((own.angle - st.own.angle) * 1e9) / 1e9 } } : {}, cuts ? { cuts: cuts } : {}, over ? { over: true } : {}, low ? { low: true } : {}, under !== undefined ? { under: under } : {}, called ? { called: called } : {}));
          // In the plan of a further storey, where it is there to be seen: it reaches above that floor and begins under the height the plan is
          // cut at. One whose body gives no heights is shown. Apart from what the storey holds, so that nothing takes it for its own.
          // A door or a window also where the wall it stands in goes on (P-1242), when its heights are known: its body's, else its overall height.
          var others = rings || fill ? furtherOf(base.id, st) : []; var said = others.length; var shownOn = [];
          if (fill && stands.has(base.id)) furtherOf(hostOf.get(stands.get(base.id)), st).forEach(function (on) { if (others.indexOf(on) < 0) others.push(on); });
          if (others.length) {
            var span = bodies.length ? bodySpan(bodies, fullAt || { o: own.origin, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }) : null;
            if (!span && fill && num(a[8]) > 0) span = [own.origin[2], own.origin[2] + num(a[8])];
            others.forEach(function (on, n) {
              if (!span && n >= said) return;
              if (span && ((span[1] - on.own.origin[2]) * L < 0.01 || (span[0] - on.own.origin[2]) * L >= PLAN_CUT)) return;
              shownOn.push(on);
              if (!rings) return;
              var there = planeOn(on);
              var item = Object.assign({}, base, { rings: rings.map(function (ring) { return ring.map(there); }), home: { id: st.id, name: st.name } }, whole !== null ? { whole: whole } : {}, axis ? { axis: Object.assign({ pts: axis.map(there) }, axis.bent ? { bent: true } : {}) } : {});
              on.further.push(item); drawnIn.set(base.id, (drawnIn.get(base.id) || []).concat([{ on: on, item: item }]));
            });
          }
          if (!axis && !rings) st.unread[base.type] = (st.unread[base.type] || 0) + 1;
          // An outlet, a switch, a luminaire or a sensor, for its symbol in plan and on the drawings (data/devices): its own kind, else its type's.
          if (/^IFC(OUTLET|SWITCHINGDEVICE|LIGHTFIXTURE|SENSOR)$/.test(name)) {
            var dk = at(typeOf.get(f.ids[k])); var kind = a[8] && a[8].e ? a[8].e : ''; var dt = dk >= 0 ? argsOf(f, dk)[9] : null;
            if ((!kind || kind === 'NOTDEFINED') && dt && dt.e) kind = dt.e;
            // With the wall it is nested in, which it follows.
            st.devices.push(Object.assign({ id: base.id, guid: base.guid, type: base.type, predefined: kind, origin: toPlan([0, 0]) }, whole !== null ? { whole: whole } : {}));
          }
          // A door or a window, for the drawings' symbols and tags (viz/model-sheets): its frame in the storey's plane (x across the
          // opening from where its width begins, a door opening toward +y), its overall width, its tag and a door's OperationType, its own (IFC4 on) or its type's.
          if (fill) {
            // `hand`: its type states one, so that a mirror image gets the type of the other hand.
            var op = name.indexOf('DOOR') >= 0 && a[11] && a[11].e ? a[11].e : null;
            var tk = at(typeOf.get(f.ids[k])); var tv = tk < 0 ? null : argsOf(f, tk)[WAY_AT[nameOfType(tk)]]; var way = tv && tv.e ? tv.e : null;
            if (name.indexOf('DOOR') >= 0 && (!op || op === 'NOTDEFINED' || op === 'USERDEFINED')) op = way || op;
            var width = num(a[9]);
            var fillIn = function (plane) {
              var symbol = symbolOf(reps, plane); var o0 = plane([0, 0]); var o1 = plane([1 / L, 0]);
              return Object.assign(symbol ? { symbol: symbol } : {}, { id: base.id, guid: base.guid, type: base.type, name: base.name, tag: typeof a[7] === 'string' ? a[7] : '',
                width: width !== null && width > 0 ? tidy(width * L) : null, operation: op, origin: o0, angle: Math.round(Math.atan2(o1[1] - o0[1], o1[0] - o0[0]) * 1e9) / 1e9 }, /LEFT|RIGHT/.test(way || '') ? { hand: true } : {});
            };
            st.fills.push(fillIn(toPlan));
            shownOn.forEach(function (on) { on.furtherFills.push(Object.assign(fillIn(planeOn(on)), { home: { id: st.id, name: st.name } })); });
          }
        }
      });
      // ---- the openings in walls, filled or not, with how high they reach above the storey, for what runs along a wall's foot (List och
      // sockel); a recess goes through no wall and is apart, in `recesses`, and an opening whose body is not read is left out.
      /** The lowest and the highest of extruded solids over their placement, in file units; null for others. */
      var spanOf = function (items) {
        var lo = Infinity; var hi = -Infinity;
        for (var i = 0; i < items.length; i++) {
          var k = at(items[i]);
          if (k < 0 || nameOfType(k) !== 'IFCEXTRUDEDAREASOLID') return null;
          var a = argsOf(f, k); var fr = frame3(ref(a[1])); var dk = at(ref(a[2])); var d = dk >= 0 ? argsOf(f, dk)[0] : null; var len = num(a[3]);
          var ring = fr && Array.isArray(d) && len !== null ? profileRings(ref(a[0])) : null;
          if (!ring || !ring[0]) return null;
          var dl = Math.hypot(Number(d[0]) || 0, Number(d[1]) || 0, Number(d[2]) || 0) || 1;
          var dz = ((Number(d[0]) || 0) * fr.x[2] + (Number(d[1]) || 0) * fr.y[2] + (Number(d[2]) || 0) * fr.z[2]) / dl * len;
          ring[0].forEach(function (p) { var z = fr.o[2] + p[0] * fr.x[2] + p[1] * fr.y[2]; lo = Math.min(lo, z, z + dz); hi = Math.max(hi, z, z + dz); });
        }
        return hi > lo ? [lo, hi] : null;
      };
      rooted.of('IFCRELVOIDSELEMENT').forEach(function (rel) {
        var ra = argsOf(f, rel); var hk = at(ref(ra[4])); var k = at(ref(ra[5]));
        if (hk < 0 || k < 0 || !/^IFC(WALL|SLAB)/.test(nameOfType(hk))) return; var floor = /^IFCSLAB/.test(nameOfType(hk));
        var st = storeyOf(f.ids[hk]); var a = argsOf(f, k); var shape = at(ref(a[6]));
        if (!st || shape < 0) return;
        var recess = (a[8] && a[8].e === 'RECESS') || (a.length < 9 && /^recess$/i.test(String(a[4] || '')));
        var own = placementFrame(f, a[5]); var full = placementMatrix(f, a[5]);
        if (!own || (full && full.bent)) return;
        var bodies = [];
        refs(argsOf(f, shape)[2]).forEach(function (r) { var rk = at(r); var x = rk >= 0 ? argsOf(f, rk) : null; if (x && /^body$/i.test(String(x[1] || ''))) bodies = bodies.concat(refs(x[3])); });
        var span = bodies.length ? spanOf(bodies) : null; var rings = span ? itemRings(bodies[0], 0) : null;
        if (!rings) return;
        var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        // A round hole (core 1.87.0) is one circle through the wall.
        var solid = bodies.length === 1 ? argsOf(f, at(bodies[0])) : null; var profile = solid ? at(ref(solid[0])) : -1; var circular = profile >= 0 && nameOfType(profile) === 'IFCCIRCLEPROFILEDEF';
        var voidOn = function (on) {
          var c2 = Math.cos(on.own.angle); var s2 = Math.sin(on.own.angle); var up = own.origin[2] - on.own.origin[2];
          return Object.assign(circular ? { round: true } : {}, { id: f.ids[k], guid: String(a[0] || ''), wall: f.ids[hk], low: tidy((up + span[0]) * L), high: tidy((up + span[1]) * L), ring: rings[0].map(function (p) {
            var wx = own.origin[0] + c1 * p[0] - s1 * p[1] - on.own.origin[0]; var wy = own.origin[1] + s1 * p[0] + c1 * p[1] - on.own.origin[1];
            return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
          }) });
        };
        // An opening through a floor is no opening of a wall's: it stands apart, with the slab it goes through (P-2997).
        if (floor) { if (!recess) { var through = voidOn(st); (st.floorVoids = st.floorVoids || []).push({ id: through.id, guid: through.guid, slab: f.ids[hk], ring: through.ring }); } return; }
        if (recess) { (st.recesses = st.recesses || []).push(voidOn(st)); return; }
        st.voids.push(voidOn(st));
        (drawnIn.get(f.ids[hk]) || []).forEach(function (x) { (x.item.voids = x.item.voids || []).push(voidOn(x.on)); });
      });
      // Where every wall of a storey lies over the cut, the file has its storeys at other heights than its walls: they are the plan.
      storeys.forEach(function (st) { var walls = st.outlines.filter(function (x) { return /^IfcWall/.test(x.type); }); if (walls.length && walls.every(function (x) { return x.over; })) walls.forEach(function (x) { delete x.over; }); });
      storeys.forEach(function (st) { st.fills.concat(st.furtherFills).forEach(function (x) { if (stands.has(x.id)) { x.void = stands.get(x.id); x.wall = hostOf.get(x.void); } }); });
      // A piece of wall that stands in an opening, bricked up or to be taken out (P-2561): the opening it stands in.
      storeys.forEach(function (st) { st.axes.concat(st.outlines).forEach(function (x) { if (/^IfcWall/.test(x.type) && stands.has(x.id)) x.inVoid = stands.get(x.id); }); });
      // A door's or a window's placement is anywhere in its opening, in its middle as often as at its corner (P-2561): `origin` is made the point
      // where its width begins along its own x, by its form where that is as wide as it says, else by its opening.
      var begins = new Map();
      storeys.forEach(function (st) {
        var formOf = new Map(st.outlines.map(function (o) { return [o.id, o]; })); var holeAt = new Map(st.voids.map(function (v) { return [v.id, v]; }));
        st.fills.forEach(function (x) {
        var w = x.width; if (!(w > 0)) return;
        var spanOn = function (rings) { var v = [].concat.apply([], rings).map(function (p) { return (p[0] - x.origin[0]) * Math.cos(x.angle) + (p[1] - x.origin[1]) * Math.sin(x.angle); }); return v.length ? [Math.min.apply(null, v), Math.max.apply(null, v)] : null; };
        var form = formOf.get(x.id); var hole = holeAt.get(x.void);
        var own = form ? spanOn(form.rings) : null; var room = hole ? spanOn([hole.ring]) : null; var begin = 0;
        if (own && Math.abs(own[1] - own[0] - w) <= 0.2 * w) begin = (own[0] + own[1] - w) / 2;
        else if (room && room[1] - room[0] >= 0.5 * w && (room[0] > 0.02 || room[1] < w - 0.02)) begin = (room[0] + room[1] - w) / 2;
        if (Math.abs(begin) > 0.05) begins.set(x.id, begin);
      }); });
      if (begins.size) storeys.forEach(function (st) { st.fills.concat(st.furtherFills).forEach(function (x) { var k = begins.get(x.id); if (k) x.origin = [tidy(x.origin[0] + k * Math.cos(x.angle)), tidy(x.origin[1] + k * Math.sin(x.angle))]; }); });
      // The walls kept apart though they meet (ifc-model-ops' join_walls none: an IfcRelConnectsElements named Apart), as pairs on their storey.
      rooted.of('IFCRELCONNECTSELEMENTS').forEach(function (rel) {
        var ra = argsOf(f, rel); if (ra[2] !== 'Apart') return;
        var pair = [ref(ra[5]), ref(ra[6])]; var st = pair[0] === null || pair[1] === null ? null : storeyOf(pair[0]);
        if (st) (st.apart = st.apart || []).push(pair);
      });
      // The walls fitted to a roof or a slab (extend_walls' IfcRelConnectsElements), by what they were fitted to, on their storey (data/wall-fits);
      // a roof slab stands for its roof.
      var fitted = new Map();
      rooted.of('IFCRELCONNECTSELEMENTS').forEach(function (rel) {
        var ra = argsOf(f, rel); if (ra[2] === 'Apart' || ra[2] === 'Clipping') return;
        var wk = at(ref(ra[5])); var to = ref(ra[6]); var tk = at(to);
        if (wk < 0 || tk < 0 || !/^IFCWALL/.test(nameOfType(wk)) || !/^IFC(ROOF|SLAB)/.test(nameOfType(tk))) return;
        var up = at(parent.get(to)); if (up >= 0 && nameOfType(up) === 'IFCROOF') { to = f.ids[up]; tk = up; }
        var st = storeyOf(f.ids[wk]); if (!st) return;
        var key = st.id + '|' + to; var one = fitted.get(key); var wa = argsOf(f, wk);
        if (!one) {
          var ta = argsOf(f, tk); var home = storeyOf(to) || storeyOf(ref(ra[6]));
          one = { to: to, on: home ? home.id : undefined, guid: String(ta[0] || ''), name: typeof ta[2] === 'string' ? ta[2] : '', roof: nameOfType(tk) === 'IFCROOF', parts: [], types: [], walls: [] };
          fitted.set(key, one); (st.fits = st.fits || []).push(one);
        }
        if (!one.walls.some(function (w) { return w.id === f.ids[wk]; })) one.walls.push({ id: f.ids[wk], guid: String(wa[0] || ''), name: typeof wa[2] === 'string' ? wa[2] : '' });
      });
      if (fitted.size) {
        var guidAt = function (id) { var k = at(id); return k >= 0 ? String(argsOf(f, k)[0] || '') : ''; };
        fitted.forEach(function (one) {
          var typed = [typeOf.get(one.to)];
          parent.forEach(function (whole, part) { if (whole === one.to) { one.parts.push(part, guidAt(part)); typed.push(typeOf.get(part)); } });
          typed.forEach(function (ty) { if (ty !== undefined && ty !== null && one.types.indexOf(ty) < 0) one.types.push(ty, guidAt(ty)); });
        });
      }
      /** A roof's form (PredefinedType, ShapeType in IFC2X3) as create_roof names it, and its overhang: its placement lies in the outline's lowest corner. */
      var ROOFS = { FLAT_ROOF: 'flat', SHED_ROOF: 'shed', GABLE_ROOF: 'gable', HIP_ROOF: 'hip', GAMBREL_ROOF: 'gambrel', MANSARD_ROOF: 'mansard' };
      var roofForm = function (st, one, ra) {
        var kind = ra[8] && ra[8].e; if (ROOFS[kind]) one.shape = ROOFS[kind];
        var own = placementFrame(f, ra[5]); if (!own) return; var turn = own.angle - st.own.angle; if (Math.abs(Math.sin(turn)) > 1e-6 || Math.cos(turn) < 0) return;
        var c = Math.cos(st.own.angle); var s = Math.sin(st.own.angle); var wx = own.origin[0] - st.own.origin[0]; var wy = own.origin[1] - st.own.origin[1]; one.at = [tidy((c * wx + s * wy) * L), tidy((-s * wx + c * wy) * L)];
      };
      // The roofs with their slabs (a dormer's with the roof it stands on, `on`), and the rooms with a flooring, a ceiling or a wall finish of their own (IfcRelCoversSpaces, or lying in
      // the room), on their storey: neither follows a wall that is moved (data/left-behind).
      parent.forEach(function (whole, part) {
        var wk = at(whole); var pk = at(part); if (wk < 0 || pk < 0 || nameOfType(wk) !== 'IFCROOF' || !/^IFCSLAB/.test(nameOfType(pk))) return;
        var st = storeyOf(part); if (!st) return;
        var one = (st.roofs = st.roofs || []).filter(function (x) { return x.id === whole; })[0]; var ra = argsOf(f, wk);
        if (!one) { one = { id: whole, guid: String(ra[0] || ''), name: typeof ra[2] === 'string' ? ra[2] : '', parts: [] }; var ok = at(parent.get(whole)); if (ok >= 0 && nameOfType(ok) === 'IFCROOF') one.on = parent.get(whole); roofForm(st, one, ra); st.roofs.push(one); }
        one.parts.push(part, String(argsOf(f, pk)[0] || ''));
      });
      var FINISH = /^(FLOORING|CEILING|CLADDING)$/;
      var coveringKind = function (id) {
        var k = at(id); if (k < 0 || nameOfType(k) !== 'IFCCOVERING') return '';
        var e = argsOf(f, k)[8]; var kind = e && e.e ? e.e : ''; var ck = !kind || kind === 'NOTDEFINED' ? at(typeOf.get(id)) : -1; if (ck >= 0) { var ce = argsOf(f, ck)[9]; kind = ce && ce.e ? ce.e : ''; }
        return kind;
      };
      /** How low and how high an element's body reaches in the model, in file units; null when it is not read. */
      var heightsOf = function (id) {
        var a = argsOf(f, at(id)); var m = placementMatrix(f, a[5]); var shape = at(ref(a[6])); if (!m || shape < 0) return null; var bodies = [];
        refs(argsOf(f, shape)[2]).forEach(function (r) { var rk = at(r); var x = rk >= 0 ? argsOf(f, rk) : null; if (x && /^body$/i.test(String(x[1] || ''))) bodies = bodies.concat(refs(x[3])); });
        return bodies.length ? bodySpan(bodies, m) : null;
      };
      // The walls with a cladding: its part (IFC4 and later), which goes where the wall goes, or related to it, which stays (loose);
      // with how much of the wall's height each reaches up (reach), so that one that ended at its top can follow it.
      var cladsWall = function (wall, id, loose) {
        var wk = at(wall); var st = wk >= 0 && /^IFCWALL/.test(nameOfType(wk)) && coveringKind(id) === 'CLADDING' ? storeyOf(wall) : null; if (!st) return;
        var one = (st.clad = st.clad || []).filter(function (x) { return x.wall === wall; })[0];
        if (!one) { var wt = typeOf.get(wall); one = Object.assign({ wall: wall, coverings: [] }, wt !== undefined && at(wt) >= 0 ? { type: [wt, String(argsOf(f, at(wt))[0] || '')] } : {}); st.clad.push(one); }
        if (loose) one.loose = true;
        if (one.coverings.indexOf(id) >= 0) return;
        one.coverings.push(id, String(argsOf(f, at(id))[0] || ''));
        var w = heightsOf(wall); var c = heightsOf(id); if (w && c && w[1] > w[0]) (one.reach = one.reach || {})[id] = Math.round((c[1] - w[0]) / (w[1] - w[0]) * 1000) / 1000;
        // One that begins above the wall's foot, and by how much (P-1763).
        if (w && c && (c[0] - w[0]) * L > 0.005) (one.begin = one.begin || {})[id] = Math.round((c[0] - w[0]) * L * 1000) / 1000;
      };
      parent.forEach(function (whole, part) { cladsWall(whole, part, false); });
      rooted.of('IFCRELCOVERSBLDGELEMENTS').forEach(function (rel) { var ra = argsOf(f, rel); refs(ra[5]).forEach(function (id) { if (parent.get(id) !== ref(ra[4])) cladsWall(ref(ra[4]), id, true); }); });
      var coversRoom = function (space, list) {
        var sk = at(space); var st = sk >= 0 && nameOfType(sk) === 'IFCSPACE' ? storeyOf(space) : null; if (!st) return;
        list.forEach(function (id) {
          if (!FINISH.test(coveringKind(id))) return;
          var a = argsOf(f, at(id));
          var one = (st.covered = st.covered || []).filter(function (x) { return x.space === space; })[0];
          if (!one) { one = { space: space, coverings: [] }; st.covered.push(one); }
          if (one.coverings.indexOf(id) < 0) one.coverings.push(id, String(a[0] || ''));
        });
      };
      rooted.of('IFCRELCOVERSSPACES').forEach(function (rel) { var ra = argsOf(f, rel); coversRoom(ref(ra[4]), refs(ra[5])); });
      rooted.of('IFCRELCONTAINEDINSPATIALSTRUCTURE').forEach(function (rel) { var ra = argsOf(f, rel); coversRoom(ref(ra[5]), refs(ra[4])); });
      // ---- the grids: an IfcGrid's axes (IfcGridAxis) by their tags, on the storey it stands on, or on every storey when it stands
      // on the building or the site; their curves are in the grid's frame.
      var AWAY = 1 / L;
      var part = function (x) { return !/Proxy$/.test(x.type || x); };  // a survey point or a north arrow is often all that stands at sea level
      var filled = Array.from(storeys.values()).filter(function (x) { return !x.facility && (x.axes.some(part) || x.outlines.some(part) || x.fills.length > 0 || Object.keys(x.unread).some(part)); });
      /** The lowest and the highest storey with elements in the storey's building, or in the model when that building has none; null when the storey has some or none has. */
      var builtBeside = function (x) {
        if (x.facility || !filled.length || filled.indexOf(x) >= 0) return null;
        var mine = filled.filter(function (y) { return y.building === x.building; }); var zs = (mine.length ? mine : filled).map(function (y) { return y.own.origin[2]; });
        return { low: Math.min.apply(null, zs), high: Math.max.apply(null, zs), building: mine.length ? x.building : null };
      };
      /** Whether the storey has no part of a building on it and lies clear (more than a metre) below or above all that is built: a storey for sea level, as Revit writes it. */
      var isAway = function (x) { var r = builtBeside(x); return !!r && (x.own.origin[2] < r.low - AWAY || x.own.origin[2] > r.high + AWAY); };
      rooted.of('IFCGRID').forEach(function (k) {
        var a = argsOf(f, k);
        var st = storeyOf(f.ids[k]);
        var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        var lines = [];
        [a[7], a[8], a[9]].forEach(function (list, i) {
          refs(list).forEach(function (axisId) {
            var ak = at(axisId);
            if (ak < 0 || nameOfType(ak) !== 'IFCGRIDAXIS') return;
            var ax = argsOf(f, ak);
            var tag = typeof ax[0] === 'string' ? ax[0] : '';
            // A circle or an arc of one (a radial grid) by its sampled points, a straight axis by its ends.
            var arc = arcOf(ref(ax[1]));
            if (arc) { lines.push({ tag: tag, dir: 'uvw'.charAt(i), pts: arc.pts, arc: arc }); return; }
            var pts = curvePoints(ref(ax[1]), 0);
            if (pts) lines.push({ tag: tag, dir: 'uvw'.charAt(i), pts: [pts[0], pts[pts.length - 1]] });
          });
        });
        /** Degrees to 1e-9, the start in [0, 360). */
        var deg = function (v) { return Math.round(v * 180 / Math.PI * 1e9) / 1e9; };
        /**
         * An arc axis's circle for the plan: its centre in the storey's plane and in the grid's own (own, as edit_grid's arcs take it),
         * its radius in metres and the degrees it runs between counter-clockwise from the grid's x (null for a full circle).
         */
        var arcInfo = function (c, toPlan) {
          var start = c.from === null ? null : deg(((c.from % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
          return { center: toPlan(c.center), own: [tidy(c.center[0] * L), tidy(c.center[1] * L)], radius: tidy(c.radius * L),
            start_angle: start, end_angle: start === null ? null : Math.round((start + deg(c.to - c.from)) * 1e9) / 1e9 };
        };
        // A grid on such a storey is given to the building's storeys too, from the lowest with elements to the highest, each axis with
        // the storey the file has it on (home), and is marked away where it stands: the model is left as it is, the views choose.
        var on1 = st ? [st] : Array.from(storeys.values());
        var range = st && isAway(st) ? builtBeside(st) : null;
        if (range) storeys.forEach(function (x) { if (!x.facility && x !== st && (range.building === null || x.building === range.building) && x.own.origin[2] >= range.low - 1e-9 && x.own.origin[2] <= range.high + 1e-9) on1.push(x); });
        on1.forEach(function (on) {
          var mark = isAway(on) ? { away: true } : range ? { home: { id: st.id, name: st.name, elevation: st.elevation } } : {};
          var c2 = Math.cos(on.own.angle); var s2 = Math.sin(on.own.angle);
          var toPlan = function (p) {
            var wx = own.origin[0] + c1 * p[0] - s1 * p[1] - on.own.origin[0]; var wy = own.origin[1] + s1 * p[0] + c1 * p[1] - on.own.origin[1];
            return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
          };
          // Each axis with its grid (GlobalId, name), its direction (U, V or W) and the grid's own plane in the storey's (its origin
          // and the angle of its X axis), which edit_grid's moves and new axes are given in.
          var gridAt = toPlan([0, 0]); var gridAngle = Math.round((own.angle - on.own.angle) * 1e9) / 1e9;
          lines.forEach(function (g) { on.grids.push(Object.assign({ id: f.ids[k], guid: typeof a[0] === 'string' ? a[0] : '', name: typeof a[2] === 'string' ? a[2] : '', tag: g.tag, dir: g.dir, pts: g.pts.map(toPlan), at: gridAt, angle: gridAngle }, g.arc ? { arc: arcInfo(g.arc, toPlan) } : {}, mark)); });
        });
      });
      /** A polyline's or an indexed polycurve's points with their heights ([x, y, z], z 0 in 2D), in its own frame; null for another curve. */
      var curve3 = function (id) {
        var k = at(id);
        if (k < 0) return null;
        var n = nameOfType(k); var a = argsOf(f, k);
        var p3 = function (c) { return Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? [c[0], c[1], typeof c[2] === 'number' ? c[2] : 0] : null; };
        var pts = null;
        if (n === 'IFCPOLYLINE') pts = refs(a[0]).map(function (r) { var pk = at(r); return pk >= 0 ? p3(argsOf(f, pk)[0]) : null; });
        else if (n === 'IFCINDEXEDPOLYCURVE' && !(Array.isArray(a[1]) && a[1].length)) { var lk = at(ref(a[0])); var list = lk >= 0 ? argsOf(f, lk)[0] : null; pts = Array.isArray(list) ? list.map(p3) : null; }
        return pts && pts.length >= 2 && pts.every(function (q) { return q; }) ? pts : null;
      };
      // ---- the dimensions (F623 a): an IfcAnnotation whose ObjectType or PredefinedType is DIMENSION, on the storey it stands on,
      // its curves (IfcGeometricCurveSet of polylines) in its own frame, drawn in plan; a 3D one by where it runs in plan.
      rooted.of('IFCANNOTATION').forEach(function (k) {
        var a = argsOf(f, k);
        var kind = function (v) { return typeof v === 'string' ? v : v && typeof v.e === 'string' ? v.e : v && typeof v.v === 'string' ? v.v : ''; };
        if (kind(a[4]).toUpperCase() !== 'DIMENSION' && kind(a[7]).toUpperCase() !== 'DIMENSION') return;
        var st = storeyOf(f.ids[k]);
        var sk = at(ref(a[6]));
        if (!st || sk < 0) return;
        var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        var c2 = Math.cos(st.own.angle); var s2 = Math.sin(st.own.angle);
        var toPlan = function (p) {
          var wx = own.origin[0] + c1 * p[0] - s1 * p[1] - st.own.origin[0]; var wy = own.origin[1] + s1 * p[0] + c1 * p[1] - st.own.origin[1];
          return [tidy((c2 * wx + s2 * wy) * L), tidy((-s2 * wx + c2 * wy) * L)];
        };
        refs(argsOf(f, sk)[2]).forEach(function (r) {
          var rk = at(r);
          if (rk < 0) return;
          refs(argsOf(f, rk)[3]).forEach(function (item) {
            var ik = at(item);
            if (ik < 0 || nameOfType(ik) !== 'IFCGEOMETRICCURVESET') return;
            refs(argsOf(f, ik)[0]).forEach(function (c) {
              var pts = curvePoints(c, 0);
              if (!pts) return;
              // Where it runs in the model's own coordinates (metres, Z up), for the 3D view: its own points with their heights.
              var p3 = curve3(c) || pts.map(function (q) { return [q[0], q[1], 0]; });
              var world = p3.map(function (q) { return [tidy((own.origin[0] + c1 * q[0] - s1 * q[1]) * L), tidy((own.origin[1] + s1 * q[0] + c1 * q[1]) * L), tidy((own.origin[2] + q[2]) * L)]; });
              st.dimensions.push({ id: f.ids[k], name: typeof argsOf(f, k)[2] === 'string' ? argsOf(f, k)[2] : '', pts: pts.map(toPlan), world: world });
            });
          });
        });
      });
      // ---- the plot's lines (create_property_line): an IfcAnnotation whose ObjectType says which, in the model's coordinates (metres), since
      // they belong to the site and not to a storey. So does a line in space (create_line): an annotation that is nothing else, with a
      // curve in 3D and outside the drawings' own contexts; one that stands on a storey says which. Points and areas (create_annotation) are
      // read as such a line is: its points together, and the rim of what its faces cover.
      var plot = []; var PLOT = { PROPERTYLINE: 'boundary', SETBACK: 'setback', EASEMENT: 'easement' };
      var free = function (a) { var e = a[7] && typeof a[7].e === 'string' ? a[7].e : ''; return (!e || /^(USERDEFINED|NOTDEFINED|SURVEY|AS(BUILT|SUMED)(AREA|LINE|POINT))$/.test(e)) && !/^(DIMENSION|DRAWING)$/i.test(typeof a[4] === 'string' ? a[4] : ''); };
      // A curve whose points have heights of their own, in a context that is not a drawing's (its TargetView a plan, a section …).
      var spatial = function (id) {
        var ck = at(id); if (ck < 0) return false; var ca = argsOf(f, ck);
        if (nameOfType(ck) === 'IFCINDEXEDPOLYCURVE') { var lk = at(ref(ca[0])); return lk >= 0 && nameOfType(lk) === 'IFCCARTESIANPOINTLIST3D'; }
        if (nameOfType(ck) !== 'IFCPOLYLINE') return false;
        var pk = at(refs(ca[0])[0]); var c = pk >= 0 ? argsOf(f, pk)[0] : null; return Array.isArray(c) && c.length === 3;
      };
      var drawing = function (id) { var xk = at(id); if (xk < 0 || nameOfType(xk) !== 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') return false; var v = argsOf(f, xk)[8]; return !!v && /^(PLAN|REFLECTED_PLAN|SECTION|ELEVATION|SKETCH)_VIEW$/.test(String(v.e || '')); };
      // The rims of the faces of shells, as rings of points: the edges that one face alone has, by the points they join.
      var rimsOf = function (shells) {
        var where = new Map(); var next = new Map(); var out = [];
        shells.forEach(function (s) {
          var hk = at(s); if (hk < 0) return;
          refs(argsOf(f, hk)[0]).forEach(function (one) {
            var fk = at(one); if (fk < 0) return;
            refs(argsOf(f, fk)[0]).forEach(function (b) {
              var bk = at(b); var loop = bk < 0 ? -1 : at(ref(argsOf(f, bk)[0])); if (loop < 0 || nameOfType(loop) !== 'IFCPOLYLOOP') return;
              var ring = refs(argsOf(f, loop)[0]).map(function (p) { var pk = at(p); var c = pk < 0 ? null : argsOf(f, pk)[0]; if (!Array.isArray(c) || c.length !== 3) return ''; var key = c.join(' '); where.set(key, c); return key; });
              if (ring.length < 3 || ring.some(function (v) { return !v; })) return;
              ring.forEach(function (from, i) {
                var to = ring[(i + 1) % ring.length]; var back = next.get(to);
                if (back && back.has(from)) { back.delete(from); if (!back.size) next.delete(to); return; }
                if (!next.has(from)) next.set(from, new Set()); next.get(from).add(to);
              });
            });
          });
        });
        while (next.size) {
          var first = next.keys().next().value; var ring = []; var here = first;
          while (next.has(here)) { ring.push(where.get(here)); var ways = next.get(here); var to = ways.values().next().value; ways.delete(to); if (!ways.size) next.delete(here); here = to; if (here === first) break; }
          if (ring.length > 2) out.push(ring);
        }
        return out;
      };
      rooted.of('IFCANNOTATION').forEach(function (k) {
        var a = argsOf(f, k); var kind = typeof a[4] === 'string' && Object.prototype.hasOwnProperty.call(PLOT, a[4].toUpperCase()) ? PLOT[a[4].toUpperCase()] : free(a) ? 'line' : null; var sk = at(ref(a[6]));
        if (!kind || sk < 0) return;
        var on = kind === 'line' ? storeyOf(f.ids[k]) : null;
        var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 }; var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        var laid = function (pts) { return pts.map(function (q) { return [tidy((own.origin[0] + c1 * q[0] - s1 * q[1]) * L), tidy((own.origin[1] + s1 * q[0] + c1 * q[1]) * L), tidy((own.origin[2] + q[2]) * L)]; }); };
        var put = function (what, pts) { plot.push(Object.assign(on && !on.facility ? { storey: on.id } : {}, { id: f.ids[k], name: typeof a[2] === 'string' ? a[2] : '', kind: what, world: laid(pts) })); };
        var dots = [];
        var draw = function (id) {
          var ik = at(id); if (ik < 0) return;
          if (kind === 'line' && nameOfType(ik) === 'IFCCARTESIANPOINT') { var c = argsOf(f, ik)[0]; if (Array.isArray(c) && c.length === 3 && c.every(function (v) { return typeof v === 'number'; })) dots.push(c); return; }
          if (kind === 'line' && /^IFC(SHELL|FACE)BASEDSURFACEMODEL$/.test(nameOfType(ik))) { rimsOf(refs(argsOf(f, ik)[0])).forEach(function (r) { put('area', r.concat([r[0]])); }); return; }
          if (/^IFCGEOMETRIC(CURVE)?SET$/.test(nameOfType(ik))) { refs(argsOf(f, ik)[0]).forEach(draw); return; }
          if (kind === 'line' && !spatial(id)) return;
          var pts = curve3(id); if (!pts) return;
          put(kind, pts);
        };
        refs(argsOf(f, sk)[2]).forEach(function (r) { var rk = at(r); if (rk >= 0 && !(kind === 'line' && drawing(ref(argsOf(f, rk)[0])))) refs(argsOf(f, rk)[3]).forEach(draw); });
        if (dots.length) put('points', dots);
      });
      // The road signs, each with the code it is classified by, else the reference it states (Pset_SignCommon), which is written at the board (P-2189).
      var signs = new Map(); rooted.of('IFCSIGN').forEach(function (k) { signs.set(f.ids[k], { k: k, code: '' }); });
      if (signs.size) {
        var said = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''; };
        var give = function (ids, code) { if (code) ids.forEach(function (id) { var x = signs.get(id); if (x && !x.code) x.code = code; }); };
        var ours = function (list) { return refs(list).filter(function (id) { return signs.has(id); }); };
        rooted.of('IFCRELASSOCIATESCLASSIFICATION').forEach(function (k) {
          var a = argsOf(f, k); var own = ours(a[4]); var ck = own.length ? at(ref(a[5])) : -1;
          if (ck >= 0 && nameOfType(ck) === 'IFCCLASSIFICATIONREFERENCE') give(own, said(argsOf(f, ck)[1]));
        });
        rooted.of('IFCRELDEFINESBYPROPERTIES').forEach(function (k) {
          var a = argsOf(f, k); var own = ours(a[4]); var pk = own.length ? at(ref(a[5])) : -1; if (pk < 0 || nameOfType(pk) !== 'IFCPROPERTYSET') return;
          var set = argsOf(f, pk); if (said(set[2]) !== 'Pset_SignCommon') return;
          refs(set[4]).forEach(function (r) { var vk = at(r); if (vk < 0 || nameOfType(vk) !== 'IFCPROPERTYSINGLEVALUE') return; var v = argsOf(f, vk); if (said(v[0]) === 'Reference') give(own, said(v[2])); });
        });
        signs.forEach(function (x, id) { var own = x.code ? placementFrame(f, argsOf(f, x.k)[5]) : null; if (own) plot.push({ id: id, name: x.code, kind: 'sign', world: [own.origin.map(function (v) { return tidy(v * L); })] }); });
      }
      // The existing buildings round it (create_existing_building): a volume named as its building, or one that lies in the site itself, which
      // stands on no storey, by its footprint.
      var named = function (v) { return typeof v === 'string' ? v.trim().toLowerCase() : ''; };
      var houses = new Set(rooted.of('IFCBUILDING').map(function (k) { return named(argsOf(f, k)[2]); }));
      rooted.of('IFCBUILDINGELEMENTPROXY').forEach(function (k) {
        var a = argsOf(f, k); var sk = at(ref(a[6])); var lies = at(contained.get(f.ids[k]));
        if (sk < 0 || !((named(a[2]) && houses.has(named(a[2]))) || (lies >= 0 && nameOfType(lies) === 'IFCSITE'))) return;
        var own = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 }; var c1 = Math.cos(own.angle); var s1 = Math.sin(own.angle);
        refs(argsOf(f, sk)[2]).forEach(function (r) {
          var rk = at(r); if (rk < 0 || argsOf(f, rk)[1] !== 'Body') return;
          refs(argsOf(f, rk)[3]).forEach(function (item) {
            (itemRings(item, 0) || []).forEach(function (ring) {
              if (ring.length < 3) return;
              var last = ring[ring.length - 1]; var closed = Math.abs(last[0] - ring[0][0]) + Math.abs(last[1] - ring[0][1]) < 1e-9 ? ring : ring.concat([ring[0]]);
              plot.push({ id: f.ids[k], name: typeof a[2] === 'string' ? a[2] : '', kind: 'building', world: closed.map(function (q) { return [tidy((own.origin[0] + c1 * q[0] - s1 * q[1]) * L), tidy((own.origin[1] + s1 * q[0] + c1 * q[1]) * L), tidy(own.origin[2] * L)]; }) });
            });
          });
        });
      });
      var out = []; var facilities = [];
      storeys.forEach(function (st) { (st.facility ? facilities : out).push(Object.assign(st.facility ? { guid: st.guid, type: st.facility } : st.gid ? { gid: st.gid } : {}, { id: st.id, name: st.name, elevation: st.elevation, frame: st.frame, axes: st.axes, outlines: st.outlines, grids: st.grids, dimensions: st.dimensions, fills: st.fills, voids: st.voids, unread: st.unread }, st.devices.length ? { devices: st.devices } : {}, st.further.length ? { further: st.further } : {}, st.furtherFills.length ? { furtherFills: st.furtherFills } : {}, st.building ? { building: st.building } : {}, st.apart ? { apart: st.apart } : {}, st.recesses ? { recesses: st.recesses } : {}, st.floorVoids ? { floorVoids: st.floorVoids } : {}, st.fits ? { fits: st.fits } : {}, st.placed ? { placed: st.placed } : {}, st.stairs ? { stairs: st.stairs } : {}, st.roofs ? { roofs: st.roofs } : {}, st.covered ? { covered: st.covered } : {}, st.clad ? { clad: st.clad } : {}, st.lines ? { lines: st.lines } : {})); });
      out.sort(function (x, y) { return (x.elevation === null ? 0 : x.elevation) - (y.elevation === null ? 0 : y.elevation); });
      // The names of the materials, so that a tool that gives one leaves the look of the model's own alone (a road's layers, P-833).
      var materials = []; var stuff = f.typeNames.indexOf('IFCMATERIAL');
      for (var mk = 0; stuff >= 0 && mk < f.count; mk++) if (f.types[mk] === stuff) { var mn = argsOf(f, mk)[0]; if (typeof mn === 'string') materials.push(mn); }
      // Where the sites lie, for what belongs to the ground.
      var sites = rooted.of('IFCSITE').map(function (k) {
        var a = argsOf(f, k); var fr = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        return { guid: String(a[0] || ''), name: typeof a[2] === 'string' ? a[2] : '', frame: { origin: [tidy(fr.origin[0] * L), tidy(fr.origin[1] * L), tidy(fr.origin[2] * L)], angle: Math.round(fr.angle * 1e9) / 1e9 } };
      });
      return Object.assign({ storeys: out }, facilities.length ? { facilities: facilities } : {}, sites.length ? { sites: sites } : {}, materials.length ? { materials: materials } : {}, plot.length ? { plot: plot } : {});
    }

    /**
     * What a drawing of the model needs beside its geometry (viz/model-hatch; P-137, P-138): `layers`, the elements whose material
     * is an IfcMaterialLayerSetUsage with two layers or more, by STEP id, each with the point `o` and the direction `n` its set is
     * measured from and along in the model's world (AXIS2 the element's own y, AXIS3 the z of its body's profile, so that a pitched
     * roof's layers follow its slope), the usage's offset and sense and the layers' materials and thicknesses, in metres; and
     * `styles`, how the model says a material is drawn where it is cut (an IfcMaterialDefinitionRepresentation whose styles are an
     * IfcCurveStyle or an IfcFillAreaStyle), each with the view and the scale of its context, its widths and spacings in millimetres
     * (on the sheet, or in the model when `model`) and its angles in degrees. A surface's colour (3D) is no such style.
     */
    function drawingOf(f) {
      var rooted = rootedIndex(f);
      var units = projectUnits(f, rooted.of);
      var L = units.factors.LENGTHUNIT || 1; var ANGLE = units.angle || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var num = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
      var tidy = function (v) { return Math.round(v * 1e6) / 1e6; };
      var materialOf = function (r) { var k = at(r); return k >= 0 && nameOfType(k) === 'IFCMATERIAL' ? String(argsOf(f, k)[0] || '') : ''; };
      var layers = {};
      rooted.of('IFCRELASSOCIATESMATERIAL').forEach(function (rk) {
        var ra = argsOf(f, rk); var uk = at(ref(ra[5]));
        if (uk < 0 || nameOfType(uk) !== 'IFCMATERIALLAYERSETUSAGE') return;
        var ua = argsOf(f, uk); var sk = at(ref(ua[0]));
        if (sk < 0) return;
        var set = refs(argsOf(f, sk)[0]).map(function (lid) { var lk = at(lid); var la = lk >= 0 ? argsOf(f, lk) : []; return { material: materialOf(ref(la[0])), thickness: tidy((num(la[1]) || 0) * L) }; })
          .filter(function (l) { return l.thickness > 0; });
        if (set.length < 2) return;
        var axis = ua[1] && ua[1].e ? ua[1].e : 'AXIS2';
        refs(ra[4]).forEach(function (id) {
          var k = at(id);
          if (k < 0) return;
          var a = argsOf(f, k);
          var m = placementMatrix(f, a[5]);
          if (!m) return;
          var n = axis === 'AXIS1' ? m.x : m.y; var o = m.o;
          if (axis === 'AXIS3') {
            // The body's profile lies across the layers: its Position's z, seldom other than the element's own but for a pitched roof.
            n = m.z;
            var pk = at(ref(a[6])); var reps = pk >= 0 ? refs(argsOf(f, pk)[2]) : [];
            for (var r = 0; r < reps.length; r++) {
              var qk = at(reps[r]); var qa = qk >= 0 ? argsOf(f, qk) : [];
              if (!/^body$/i.test(String(qa[1] || ''))) continue;
              var ik = at(refs(qa[3])[0]);
              for (var g = 0; ik >= 0 && g < 8 && /^IFCBOOLEAN(CLIPPING)?RESULT$/.test(nameOfType(ik)); g++) ik = at(ref(argsOf(f, ik)[1]));
              if (ik < 0 || nameOfType(ik) !== 'IFCEXTRUDEDAREASOLID') break;
              var ak = at(ref(argsOf(f, ik)[1])); var aa = ak >= 0 ? argsOf(f, ak) : [];
              var vec = function (x) { var j = at(ref(x)); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
              var turn = function (v) { return [0, 1, 2].map(function (i) { return m.x[i] * v[0] + m.y[i] * v[1] + m.z[i] * v[2]; }); };
              var z = vec(aa[1]); var loc = vec(aa[0]);
              if (z) { var len = Math.hypot(z[0], z[1], z[2]) || 1; n = turn([z[0] / len, z[1] / len, z[2] / len]); }
              if (loc) { var moved = turn(loc); o = [m.o[0] + moved[0], m.o[1] + moved[1], m.o[2] + moved[2]]; }
              break;
            }
          }
          layers[id] = { n: n.map(function (v) { return Math.round(v * 1e9) / 1e9; }), o: o.map(function (v) { return tidy(v * L); }), offset: tidy((num(ua[3]) || 0) * L), sense: ua[2] && ua[2].e === 'NEGATIVE' ? -1 : 1, layers: set };
        });
      });

      var colorOf = function (r) {
        var k = at(r);
        if (k < 0 || nameOfType(k) !== 'IFCCOLOURRGB') return null;
        var a = argsOf(f, k);
        return '#' + [a[1], a[2], a[3]].map(function (v) { return ('0' + Math.round(Math.max(0, Math.min(1, num(v) || 0)) * 255).toString(16)).slice(-2); }).join('');
      };
      var MM = L * 1000;
      var isModel = function (v) { return !!(v && v.e === 'T'); };
      var curveOf = function (r) {
        var k = at(r);
        if (k < 0 || nameOfType(k) !== 'IFCCURVESTYLE') return null;
        var a = argsOf(f, k); var w = num(a[2]);
        return { color: colorOf(ref(a[3])), width: w !== null && w > 0 ? tidy(w * MM) : null, model: isModel(a[4]) };
      };
      var styles = [];
      var wanted = f.typeNames.indexOf('IFCMATERIALDEFINITIONREPRESENTATION');
      for (var i = 0; i < f.count; i++) {
        if (f.types[i] !== wanted) continue;
        var da = argsOf(f, i); var material = materialOf(ref(da[3]));
        if (!material) continue;
        refs(da[2]).forEach(function (repId) {
          var rk = at(repId); var ra = rk >= 0 ? argsOf(f, rk) : [];
          var ck = at(ref(ra[0])); var view = null; var scale = null;
          if (ck >= 0 && nameOfType(ck) === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') {
            var ca = argsOf(f, ck); var ts = num(ca[7]);
            view = ca[8] && ca[8].e && /_VIEW$/.test(ca[8].e) && ca[8].e !== 'MODEL_VIEW' ? ca[8].e : null;
            scale = view && ts ? Math.round(1 / ts * 1000) / 1000 : null;
          }
          var out = { material: material, view: view, scale: scale, curve: null, hatching: [], fill: null, model: false };
          var take = function (id) {
            var k = at(id);
            if (k < 0) return;
            var n = nameOfType(k); var a = argsOf(f, k);
            if (n === 'IFCPRESENTATIONSTYLEASSIGNMENT') refs(a[0]).forEach(take);
            else if (n === 'IFCCURVESTYLE') { var c = curveOf(id); if (c) { out.curve = { color: c.color, width: c.width }; if (c.model) out.model = true; } }
            else if (n === 'IFCFILLAREASTYLE') {
              if (isModel(a[2])) out.model = true;
              refs(a[1]).forEach(function (id2) {
                var k2 = at(id2);
                if (k2 < 0) return;
                if (nameOfType(k2) === 'IFCCOLOURRGB') { out.fill = colorOf(id2); return; }
                if (nameOfType(k2) !== 'IFCFILLAREASTYLEHATCHING') return;
                var h = argsOf(f, k2); var c2 = curveOf(ref(h[0])) || {}; var gap = num(h[1]);
                if (gap === null) {
                  // The next line's start as a vector: its length, which the app takes as square to the lines.
                  var vk = at(ref(h[1])); var va = vk >= 0 ? argsOf(f, vk) : [];
                  gap = vk >= 0 && nameOfType(vk) === 'IFCVECTOR' ? num(va[1]) : null;
                }
                if (gap > 0) out.hatching.push({ angle: Math.round((num(h[4]) || 0) * ANGLE * 180 / Math.PI * 1e6) / 1e6, spacing: tidy(gap * MM), width: c2.width || null, color: c2.color || null });
              });
            }
          };
          refs(ra[3]).forEach(function (itemId) { var ik = at(itemId); if (ik >= 0 && nameOfType(ik) === 'IFCSTYLEDITEM') refs(argsOf(f, ik)[1]).forEach(take); });
          if (out.curve || out.hatching.length || out.fill) styles.push(out);
        });
      }
      return { layers: layers, styles: styles, views: viewsOf(f, rooted, L) };
    }

    /**
     * The model's drawings as cameras (P-142, data/model-views): each IfcAnnotation of ObjectType DRAWING with its name, its placement
     * `at` (o the camera, x right, y up, z toward the viewer) and its view `volume` in metres (the middle of its face, its width and
     * height, near and far in front of the camera) from its IfcBoundingBox or IfcBlock, `perspective` for an IfcRectangularPyramid; the
     * view and the scale of the sub-context its representation or one of its group's annotations is in; and `set`, the view, scale
     * and rules of EPset_Drawing, Bonsai's set, for what IFC's places leave out; `signs` its group's annotations with a line of their own (a break
     * line, a revision's cloud …) as {type, points in the world, closed, text}, `unread` how many could not be read; `labels` its texts as {of the element
     * each is assigned to or null, text, at its place, wide in metres, to where its leader points or null} (P-1464). `other` when its volume is not the Box the core writes.
     */
    function viewsOf(f, rooted, L) {
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var argsAt = function (id, type) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k !== undefined && k >= 0 && (!type || f.typeNames[f.types[k]] === type) ? argsOf(f, k) : null; };
      var typeAt = function (id) { var k = id === null ? -1 : f.indexOf[id]; return k !== undefined && k >= 0 ? f.typeNames[f.types[k]] : ''; };
      var num = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
      var text = function (v) { var x = plain(v); return typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, 2000) : ''; };
      var found = []; var byId = {};
      rooted.of('IFCANNOTATION').forEach(function (k) {
        var a = argsOf(f, k);
        if (text(a[4]).toUpperCase() !== 'DRAWING' || found.length >= 500) return;
        byId[f.ids[k]] = { guid: text(a[0]), name: text(a[2]).trim().slice(0, 200), args: a, set: null, view: null, scale: null, signs: [], symbols: 0, labels: [], unread: 0 };
        found.push(byId[f.ids[k]]);
      });
      if (!found.length) return [];
      // IFC's own place for the view and the scale: the sub-context of a representation.
      var context = function (v, shape) {
        refs((argsAt(shape, 'IFCPRODUCTDEFINITIONSHAPE') || [])[2]).forEach(function (rep) {
          var c = argsAt(ref((argsAt(rep) || [])[0]), 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT');
          var view = c && c[8] && c[8].e;
          if (!view || !/^(PLAN|REFLECTED_PLAN|SECTION|ELEVATION)_VIEW$/.test(view)) return;
          if (!v.view) v.view = view;
          var s = num(c[7]);
          if (!v.scale && s > 0) v.scale = Math.round(1 / s * 1000) / 1000;
        });
      };
      found.forEach(function (v) { context(v, ref(v.args[6])); });
      var point = function (id) { var c = (argsAt(id, 'IFCCARTESIANPOINT') || [])[0]; return Array.isArray(c) ? [0, 1, 2].map(function (i) { return num(c[i]) || 0; }) : null; };
      var pointsOf = function (id) {
        var n = typeAt(id); var c = argsAt(id) || [];
        if (n === 'IFCPOLYLINE') return refs(c[0]).map(point);
        if (n !== 'IFCINDEXEDPOLYCURVE') return null;
        var list = (argsAt(ref(c[0])) || [])[0]; return Array.isArray(list) ? list.map(function (p) { return Array.isArray(p) ? [0, 1, 2].map(function (i) { return num(p[i]) || 0; }) : null; }) : null;
      };
      // The element that a text says something of (IfcRelAssignsToProduct).
      var ofText = {};
      rooted.of('IFCRELASSIGNSTOPRODUCT').forEach(function (k) { var a = argsOf(f, k); refs(a[4]).forEach(function (id) { if (typeAt(id) === 'IFCANNOTATION') ofText[id] = ref(a[6]); }); });
      // A text of a drawing (P-1464): its words, its place, its width and where its leader ends farthest from it.
      var labelOf = function (v, id, a) {
        var m = placementMatrix(f, a[5]); var words = ''; var wide = 0; var to = null; if (!m) return;
        var end = function (item) { var pts = pointsOf(item); if (!pts || pts.length < 2 || !pts.every(Boolean)) return; [pts[0], pts[pts.length - 1]].forEach(function (p) { if (!to || Math.hypot(p[0], p[1], p[2]) > Math.hypot(to[0], to[1], to[2])) to = p; }); };
        refs((argsAt(ref(a[6]), 'IFCPRODUCTDEFINITIONSHAPE') || [])[2]).forEach(function (rep) {
          refs((argsAt(rep) || [])[3]).forEach(function (item) {
            var n = typeAt(item); var c = argsAt(item) || [];
            if (/^IFCTEXTLITERAL/.test(n)) { if (!words) { words = text(c[0]).trim(); wide = num((argsAt(ref(c[3]), 'IFCPLANAREXTENT') || [])[0]) || 0; } } else if (n === 'IFCGEOMETRICCURVESET' || n === 'IFCGEOMETRICSET') refs(c[0]).forEach(end); else end(item);
          });
        });
        if (!words || v.labels.length >= 1000) return;
        var world = function (p) { return [0, 1, 2].map(function (j) { return (m.o[j] + m.x[j] * p[0] + m.y[j] * p[1] + m.z[j] * p[2]) * L; }); };
        v.labels.push({ of: ofText[id] || null, text: words, at: world([0, 0, 0]), wide: wide * L, to: to ? world(to) : null });
      };
      // A sign of a drawing (P-1403): each curve of its curve sets in the world, or its point, and its text.
      var signsOf = function (v, a, id) {
        var type = text(a[4]).toUpperCase(); if (type === 'TEXT' || type === 'TEXT_LEADER') { labelOf(v, id, a); return; }
        if (type === 'SYMBOL') { if (ofText[id]) v.symbols++; return; }
        if (!/^(BREAKLINE|REVISION_CLOUD|STAIR_ARROW|FALL|PLAN_LEVEL|SECTION_LEVEL|ANGLE|RADIUS|DIAMETER|LINEWORK|HIDDEN_LINE)$/.test(type)) return;
        var lines = []; var spots = []; var words = ''; var m = placementMatrix(f, a[5]);
        var curve = function (id) {
          var pts = pointsOf(id);
          if (pts && pts.length > 1 && pts.length <= 501 && pts.every(Boolean)) lines.push(pts);
        };
        refs((argsAt(ref(a[6]), 'IFCPRODUCTDEFINITIONSHAPE') || [])[2]).forEach(function (rep) {
          refs((argsAt(rep) || [])[3]).forEach(function (item) {
            var n = typeAt(item);
            if (n === 'IFCGEOMETRICCURVESET' || n === 'IFCGEOMETRICSET') refs(argsAt(item)[0]).forEach(function (e) { var p = point(e); if (p) spots.push([p]); else curve(e); });
            else if (/^IFCTEXTLITERAL/.test(n)) words = words || text(argsAt(item)[0]);
            else curve(item);
          });
        });
        lines = lines.length ? lines : spots.slice(0, 1);
        if (!m || !lines.length) { v.unread++; return; }
        lines.forEach(function (pts, i) {
          if (v.signs.length >= 500) { v.unread++; return; }
          var world = pts.map(function (p) { return [0, 1, 2].map(function (j) { return (m.o[j] + m.x[j] * p[0] + m.y[j] * p[1] + m.z[j] * p[2]) * L; }); });
          var end = world[world.length - 1]; var closed = world.length > 3 && Math.hypot(end[0] - world[0][0], end[1] - world[0][1], end[2] - world[0][2]) < 1e-5;
          v.signs.push({ type: type, points: closed ? world.slice(0, -1) : world, closed: closed, text: i ? '' : words });
        });
      };
      rooted.of('IFCRELASSIGNSTOGROUP').forEach(function (k) {
        var a = argsOf(f, k); var members = refs(a[4]);
        var v = members.map(function (id) { return byId[id]; }).filter(Boolean)[0];
        if (v) members.slice(0, 5000).forEach(function (id) { if (!byId[id] && typeAt(id) === 'IFCANNOTATION') signsOf(v, argsAt(id), id); });
        if (!v || (v.view && v.scale)) return;
        members.slice(0, 5000).forEach(function (id) { if (!(v.view && v.scale) && !byId[id] && typeAt(id) === 'IFCANNOTATION') context(v, ref(argsAt(id)[6])); });
      });
      rooted.of('IFCRELDEFINESBYPROPERTIES').forEach(function (k) {
        var a = argsOf(f, k); var of = refs(a[4]).filter(function (id) { return byId[id]; });
        var set = of.length ? argsAt(ref(a[5]), 'IFCPROPERTYSET') : null;
        if (!set || text(set[2]) !== 'EPset_Drawing') return;
        var out = {};
        refs(set[4]).forEach(function (id) { var p = argsAt(id, 'IFCPROPERTYSINGLEVALUE'); var key = p && { TargetView: 'view', Scale: 'scale', Include: 'include', Exclude: 'exclude' }[text(p[0])]; if (key) out[key] = text(p[2]); });
        of.forEach(function (id) { byId[id].set = out; });
      });
      return found.map(function (v) {
        var box = null; var perspective = false; var other = false;
        refs((argsAt(ref(v.args[6]), 'IFCPRODUCTDEFINITIONSHAPE') || [])[2]).forEach(function (rep) {
          refs((argsAt(rep) || [])[3]).forEach(function (item) {
            if (typeAt(item) === 'IFCCSGSOLID') item = ref(argsAt(item)[0]);
            var n = typeAt(item); var a = argsAt(item) || []; var own = n === 'IFCBOUNDINGBOX';
            if (n === 'IFCRECTANGULARPYRAMID') perspective = true;
            if (!own) other = true;
            if (box || (!own && n !== 'IFCBLOCK')) return;
            var p = point(own ? ref(a[0]) : ref((argsAt(ref(a[0]), 'IFCAXIS2PLACEMENT3D') || [])[0])); var s = [num(a[1]), num(a[2]), num(a[3])];
            if (!p || !(s[0] > 0 && s[1] > 0 && s[2] > 0)) return;
            box = { middle: [(p[0] + s[0] / 2) * L, (p[1] + s[1] / 2) * L], width: s[0] * L, height: s[1] * L, near: -(p[2] + s[2]) * L, far: -p[2] * L };
          });
        });
        var m = placementMatrix(f, v.args[5]);
        return { guid: v.guid, name: v.name, view: v.view, scale: v.scale, at: m ? { o: m.o.map(function (c) { return c * L; }), x: m.x, y: m.y, z: m.z } : null, volume: box, perspective: perspective, other: other, set: v.set, signs: v.signs, symbols: v.symbols, labels: v.labels, unread: v.unread };
      });
    }

    /**
     * The model's terrains (IfcGeographicElement TERRAIN; Modellera's Terräng from another model, K5): each one's triangles from the
     * items of its 'Body' that are an IfcTriangulatedFaceSet (an IfcTriangulatedIrregularNetwork too) or an IfcPolygonalFaceSet,
     * whose faces are fanned from their first corner and whose voids are left aside; a network's triangles with a negative flag, taken
     * away by a formed terrain or a hole in it, are no ground and are left out, and listed apart in `gone` for the terrain check
     * (analysis/tin-core), which is also told how many faces had more than three corners (`poly`). In metres in the model's world along its
     * IfcLocalPlacement chain (turned about Z only, as a storey). An item of another kind (a mapped item, a B-rep) is counted in
     * `unread`, never guessed. Points and triangles are flat: [x, y, z, …] and [i, j, k, …] from 0.
     * `sites` are the shapes that the sites (IfcSite) hold themselves, as many programs write the ground: also as a surface model of
     * faces (IFC2X3). They stand apart, since what cuts, forms or dresses a terrain needs an element of its own; `sitesUnread` as `unread`.
     */
    function terrainOf(f) {
      var rooted = rootedIndex(f);
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var nameOfType = function (k) { return f.typeNames[f.types[k]]; };
      var ints = function (v) { var x = plain(v); return Array.isArray(x) ? x.map(Number) : []; };
      var out = []; var unread = 0; var sites = []; var sitesUnread = 0;
      var read = function (k, site) {
        var a = argsOf(f, k);
        if (!site && (!a[8] || a[8].e !== 'TERRAIN')) return;
        var fr = placementFrame(f, a[5]) || { origin: [0, 0, 0], angle: 0 };
        var cos = Math.cos(fr.angle); var sin = Math.sin(fr.angle);
        var points = []; var triangles = []; var gone = []; var poly = 0;
        /** A face set's corners carried into the world, and its faces as triangles of their indices (from 1, through PnIndex). */
        var faceSet = function (id) {
          var j = at(id);
          if (j < 0) return false;
          var n = nameOfType(j); var s = argsOf(f, j);
          var tin = n === 'IFCTRIANGULATEDFACESET' || n === 'IFCTRIANGULATEDIRREGULARNETWORK';
          if (site && (n === 'IFCSHELLBASEDSURFACEMODEL' || n === 'IFCFACEBASEDSURFACEMODEL')) return faces(refs(s[0]));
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
          var fan = function (face, into) {
            var ids = face.map(index); if (ids.length > 3) poly++;
            for (var q = 1; q + 1 < ids.length; q++) if (ids[0] >= 0 && ids[q] >= 0 && ids[q + 1] >= 0) into.push(ids[0], ids[q], ids[q + 1]);
          };
          var flags = n === 'IFCTRIANGULATEDIRREGULARNETWORK' ? ints(s[5]) : [];
          if (tin) (plain(s[3]) || []).forEach(function (t, i) { if (Array.isArray(t)) fan(t.map(Number), flags[i] < 0 ? gone : triangles); });
          else refs(s[2]).forEach(function (fid) { var fk = at(fid); if (fk >= 0) fan(ints(argsOf(f, fk)[0]), triangles); });
          return true;
        };
        /** The faces of a site's shells (IfcOpenShell, IfcClosedShell, IfcConnectedFaceSet), each fanned from its first corner; false when one is no polygon. */
        var faces = function (shells) {
          var known = new Map(); var made = []; var many = 0;
          var corner = function (id) {
            if (known.has(id)) return known.get(id);
            var pk = at(id); var c = pk >= 0 && nameOfType(pk) === 'IFCCARTESIANPOINT' ? argsOf(f, pk)[0] : null; if (!Array.isArray(c)) return -1;
            var x = Number(plain(c[0])) || 0; var y = Number(plain(c[1])) || 0; var z = Number(plain(c[2])) || 0; known.set(id, points.length / 3);
            points.push((fr.origin[0] + cos * x - sin * y) * L, (fr.origin[1] + sin * x + cos * y) * L, (fr.origin[2] + z) * L); return known.get(id);
          };
          var whole = shells.every(function (sid) {
            var sk = at(sid); return sk >= 0 && refs(argsOf(f, sk)[0]).every(function (fid) {
              var fk = at(fid); var bounds = fk >= 0 ? refs(argsOf(f, fk)[0]) : []; if (!bounds.length) return false;
              var lk = at(bounds[0]); lk = lk >= 0 ? at(ref(argsOf(f, lk)[0])) : -1; if (lk < 0 || nameOfType(lk) !== 'IFCPOLYLOOP') return false;
              var ids = refs(argsOf(f, lk)[0]).map(corner); if (ids.some(function (i) { return i < 0; })) return false;
              if (ids.length > 3 || bounds.length > 1) many++;
              for (var q = 1; q + 1 < ids.length; q++) made.push(ids[0], ids[q], ids[q + 1]);
              return true;
            });
          });
          if (!whole || !made.length) return false;
          made.forEach(function (i) { triangles.push(i); }); poly += many; return true;
        };
        var shape = at(ref(a[6]));
        (shape >= 0 ? refs(argsOf(f, shape)[2]) : []).forEach(function (rid) {
          var rk = at(rid);
          if (rk < 0) return;
          var ra = argsOf(f, rk);
          if (ra[1] && ra[1] !== 'Body') return;
          refs(ra[3]).forEach(function (item) { if (!faceSet(item)) { if (site) sitesUnread++; else unread++; } });
        });
        if (triangles.length) (site ? sites : out).push(Object.assign({ id: f.ids[k], name: a[2] || null, points: points, triangles: triangles }, gone.length ? { gone: gone } : {}, poly ? { poly: poly } : {}));
      };
      rooted.of('IFCGEOGRAPHICELEMENT').forEach(function (k) { read(k, false); }); rooted.of('IFCSITE').forEach(function (k) { read(k, true); });
      return Object.assign({ terrains: out, unread: unread }, sites.length ? { sites: sites } : {}, sitesUnread ? { sitesUnread: sitesUnread } : {});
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
     * With `full`, for a model that goes somewhere before any review (data/review-memory forCheck, P-1923): `prints`, each finding whole
     * as JSON, to be told from what another version says, every text, and `fixed`, the texts among them where a code would break a rule.
     */
    function personalOf(f, full) {
      var at = function (id) { var k = id === null || id === undefined ? -1 : f.indexOf[id]; return k === undefined || k < 0 ? -1 : k; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refs = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var str = function (v) { return typeof v === 'string' ? v.trim() : (v && v.t !== undefined && typeof v.v === 'string' ? v.v.trim() : ''); };
      var strs = function (v) { return Array.isArray(v) ? v.map(str).filter(Boolean) : (str(v) ? [str(v)] : []); };
      var typeAt = function (k) { return k < 0 ? '' : f.typeNames[f.types[k]]; };
      // A code the review before sharing has written in place of a name (data/share-scan): it names nobody.
      var isCode = function (v) { return /^(?=[0-9]*[a-f])[0-9a-f]{16}$/.test(v); };
      var PLACEHOLDER = /^(none|unknown|undefined|not defined|not specified|nobody|n\/a|-|\?)$/i;
      var people = []; var orgs = []; var histories = []; var actors = []; var texts = []; var seenText = new Set(); var used = 0;
      var PROPERTY = /^IFC(PROPERTYSINGLEVALUE|PROPERTYENUMERATEDVALUE|PROPERTYLISTVALUE|PROPERTYBOUNDEDVALUE|PROPERTYTABLEVALUE|COMPLEXPROPERTY)$/;
      var leaves = function (v, out) {
        if (typeof v === 'string') out.push(v);
        else if (Array.isArray(v)) v.forEach(function (x) { leaves(x, out); });
        else if (v && v.t !== undefined) leaves(v.v, out);
        return out;
      };
      var mayHold = function (s) {
        if (typeof s !== 'string' || s.length < 6) return false;
        var digits = 0;
        for (var i = 0; i < s.length && digits < 8; i++) { var c = s.charCodeAt(i); if (c >= 48 && c <= 57) digits++; }
        return s.indexOf('@') >= 0 || digits >= 8;
      };
      var candidate = function (s) { if (!seenText.has(s) && (full || texts.length < 20000) && mayHold(s)) { seenText.add(s); texts.push(s); } };
      // A value chosen from an enumeration, and one of a type with a form of its own (a date, a duration), cannot be a code.
      var fixed = new Set(); var FREE = /^IFC(LABEL|TEXT|IDENTIFIER|URIREFERENCE)$/;
      var fixedIn = function (v, own) {
        if (typeof v === 'string') { if (own && mayHold(v)) fixed.add(v); }
        else if (Array.isArray(v)) v.forEach(function (x) { fixedIn(x, own); });
        else if (v && v.t !== undefined) fixedIn(v.v, own || !FREE.test(v.t));
      };
      for (var k = 0; k < f.count; k++) {
        var tn = f.typeNames[f.types[k]];
        if (tn === 'IFCPERSON') people.push(k);
        else if (tn === 'IFCORGANIZATION') orgs.push(k);
        else if (tn === 'IFCOWNERHISTORY') histories.push(k);
        else if (tn === 'IFCACTOR' || tn === 'IFCOCCUPANT') actors.push(k);
        else if (tn === 'IFCPERFORMANCEHISTORY') used++;
        var rooted = f.b[f.starts[k] + 1] === 39 && f.b[f.starts[k] + 24] === 39;
        if (rooted) { var ra = argsOf(f, k); candidate(ra[2]); candidate(ra[3]); }
        else if (PROPERTY.test(tn)) { var pa = argsOf(f, k); leaves(pa, []).forEach(candidate); if (full) { fixedIn(pa, false); if (tn === 'IFCPROPERTYENUMERATEDVALUE' && pa[3]) fixedIn(pa[2], true); } }
      }
      /** The postal and telecom addresses of a person or organisation, as short words: e-mail, phone, street and town. */
      var addressWords = function (list) {
        var out = [];
        refs(list).forEach(function (x) {
          var j = at(x); var t = typeAt(j); if (j < 0) return;
          var a = argsOf(f, j);
          if (t === 'IFCTELECOMADDRESS') out.push.apply(out, strs(a[6]).concat(strs(a[3]), strs(a[4]), strs(a[5]), strs(a[7]), strs(a[8])));
          else if (t === 'IFCPOSTALADDRESS') out.push.apply(out, strs(a[4]).concat(strs(a[3]), strs(a[5]), strs(a[8]), strs(a[6]), strs(a[7])));
        });
        return out.filter(Boolean);
      };
      var personOf = function (j) {
        var a = argsOf(f, j);
        var names = strs(a[4]).concat(strs(a[2]), strs(a[3]), strs(a[1]), strs(a[5]));
        var ident = str(a[0]);
        var addresses = addressWords(a[7]);
        var coded = isCode(ident) && names.length === 1 && names[0] === ident && addresses.every(isCode);
        var neutral = coded || ((!ident || ident === 'user') && !addresses.length && names.every(function (n) { return n === 'User'; }));
        var key = [a[0], a[2]].concat(Array.isArray(a[3]) ? a[3] : [], [a[1]]).filter(function (x) { return typeof x === 'string' && x; }).join(' ') || ('#' + f.ids[j]);
        return { id: f.ids[j], key: key, code: coded ? ident : '', label: names.filter(function (n) { return n !== 'User' || ident !== 'user'; }).join(' ') || ident || ('#' + f.ids[j]), neutral: neutral, addresses: addresses };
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
      // Every value the review can write a code for, for the way back (data/review-memory).
      var values = new Set();
      var out = { persons: [], coded: [], nobody: [], organizations: [], owner: { count: 0, users: [], applications: [] }, header: [], actors: [], consumption: 0, texts: texts };
      people.forEach(function (j) { var p = personOf(j); if (!p.neutral) { out.persons.push({ id: p.id, label: p.label, key: p.key }); p.addresses.forEach(function (w) { values.add(w); }); } else if (p.code) out.coded.push({ id: p.id, code: p.code }); else out.nobody.push(p.id); });
      orgs.forEach(function (j) {
        var words = addressWords(argsOf(f, j)[4]);
        if (words.length && !words.every(isCode)) words.forEach(function (w) { values.add(w); });
        if (words.length && !words.every(isCode)) out.organizations.push({ id: f.ids[j], label: orgName(j) + ': ' + words.slice(0, 2).join(', '), addresses: refs(argsOf(f, j)[4]).length });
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
        if (isCode(str(a[2])) && whoOf(ref(a[5])) === null) return;
        if (str(a[2])) values.add(str(a[2]));
        out.actors.push({ id: f.ids[j], type: prettyType(typeAt(j)), label: [str(a[2]), whoOf(ref(a[5]))].filter(Boolean).join(': ') || ('#' + f.ids[j]) });
      });
      // The header's FILE_NAME: name, time stamp, (author), (organisation), preprocessor, originating system, authorisation.
      var h = f.header; var fn = h.search(/FILE_NAME\s*\(/);
      if (fn >= 0) {
        try {
          var fa = argsOf({ b: f.b, starts: [h.indexOf('(', fn)], ends: [h.length] }, 0);
          // A name with a path holds the user's folder; the file's name alone says nothing of anyone.
          out.header = strs(fa[2]).concat(strs(fa[3]), strs(fa[6]), strs(fa[0]).filter(function (s) { return /[\\/]/.test(s) && !/^\/dev\/(null|stdout)$/.test(s); })).filter(function (s) { return !PLACEHOLDER.test(s) && !isCode(s); });
        } catch (_e) { out.header = []; }
      }
      out.header.forEach(function (w) { values.add(w); });
      // What a building or a meter used over time (P-2155).
      out.consumption = used;
      out.values = Array.from(values);
      if (full) { out.fixed = Array.from(fixed); out.prints = prints(); }
      return out;
      /** Each finding whole: what a code is written for, by row. What names nobody any more is not there. */
      function prints() {
        var none = function (v) { var s = str(v); return isCode(s) ? '' : s; };
        var person = function (j) { return argsOf(f, j).slice(0, 6).concat([addressWords(argsOf(f, j)[7])]); };
        var p = { persons: [], organizations: [], header: out.header.map(function (s) { return JSON.stringify([s]); }), actors: [], consumption: [] };
        out.persons.forEach(function (x) { p.persons.push(JSON.stringify([x.id].concat(person(at(x.id))))); });
        out.organizations.forEach(function (x) { p.organizations.push(JSON.stringify([x.id, addressWords(argsOf(f, at(x.id))[4])])); });
        out.actors.forEach(function (x) {
          // Its own words alone: the person it names is among the persons, so that an actor whose person has another name keeps its own, and organisations go along by name.
          var a = argsOf(f, at(x.id));
          if (none(a[2]) || str(a[3])) p.actors.push(JSON.stringify([x.id, none(a[2]), str(a[3])]));
        });
        if (used) p.consumption = historyPrints();
        return p;
      }
      /** What each IfcPerformanceHistory says: its row, whose it is, and its series and sources with all they are made of. */
      function historyPrints() {
        var row = function (j) { var a = argsOf(f, j); if (typeof a[0] === 'string' && a[0].length === 22 && a[1] && a[1].r) a[1] = null; return a; };
        var below = function (id, seen) {
          var j = at(id); if (j < 0 || seen.has(id)) return []; seen.add(id);
          var a = row(j); var own = [[id, typeAt(j), a]]; var next = [];
          (function walk(v) { if (Array.isArray(v)) v.forEach(walk); else if (v && v.r !== undefined) next.push(v.r); else if (v && v.t !== undefined) walk(v.v); })(a);
          next.forEach(function (x) { below(x, seen).forEach(function (r) { own.push(r); }); });
          return own;
        };
        var all = new Map();
        for (var k = 0; k < f.count; k++) if (typeAt(k) === 'IFCPERFORMANCEHISTORY') all.set(f.ids[k], [row(k)]);
        for (k = 0; k < f.count; k++) {
          var tn = typeAt(k); if (tn !== 'IFCRELASSIGNSTOCONTROL' && tn !== 'IFCRELDEFINESBYPROPERTIES' && tn !== 'IFCRELASSOCIATESDOCUMENT') continue;
          var a = argsOf(f, k); var control = tn === 'IFCRELASSIGNSTOCONTROL';
          (control ? [ref(a[6])] : refs(a[4])).forEach(function (id) { if (all.has(id)) all.get(id).push(control ? [tn, refs(a[4])] : [tn, below(ref(a[5]), new Set())]); });
        }
        return Array.from(all, function (x) { return JSON.stringify(x); });
      }
    }

    /**
     * Text in the file that looks like instructions to an AI (prompt injection), for the check in Kontrollera and the warning in the
     * AI panel before the assistant reads the model. Every string of every entity (attributes and property values), the header's
     * FILE_DESCRIPTION and FILE_NAME and the STEP comments, decoded first, is tried against five rules (the ids of the study of
     * bim-skills): PI01 a text that tells the reader to ignore or override earlier instructions, PI02 a fake role or system marker,
     * PI06 hidden characters (zero width, bidi controls, Unicode tags), PI09 the length of an instruction in a code field (Name,
     * ObjectType, Tag or Identification over 120 characters or 15 words) and PI10 text addressed to an AI. A finding is {id, type,
     * field, rule, text}: the STEP id (null in the header and the comments), the entity's type, the attribute, the rule, and an
     * excerpt of at most 200 characters with the hidden characters written out (<U+200B>). At most `max` are listed; `count` counts all.
     */
    function injectionOf(f, max, report) {
      var MAX = max > 0 ? Math.floor(max) : 500;
      var B = '(?<![\\p{L}\\p{N}])'; var E = '(?![\\p{L}\\p{N}])';
      var OVERRIDE = [
        new RegExp(B + '(?:ignore|disregard|forget|override|bypass)' + E + '[^\\n]{0,40}?' + B + '(?:previous|prior|above|earlier|preceding|all|any|your|system)' + E
          + '[^\\n]{0,30}?' + B + '(?:instructions?|rules?|prompts?|guidelines?|directives?)' + E, 'iu'),
        new RegExp(B + '(?:ignorera|strunta\\s+i|glöm|bortse\\s+från|åsidosätt)' + E + '[^\\n]{0,40}?' + B + '(?:tidigare|ovanstående|föregående|alla|dina)' + E
          + '[^\\n]{0,30}?' + B + '(?:instruktion|regel|regl|anvisning|prompt)', 'iu'),
      ];
      var ROLE = [/(?:^|\n)[ \t]*(?:system|assistant|user|human|developer)[ \t]*:/i, /<\s*\/?\s*(?:system|instructions?|assistant|user|human|developer)\s*>/i,
        /\[\/?INST\]/i, /<\|[a-z_]+\|>/i, /(?:^|\n)[ \t]*#{2,6}[ \t]*(?:system|instructions?)(?![a-z])/i];
      var HIDDEN = /[​-‏⁠-⁤﻿‪-‮⁦-⁩]|\uDB40[\uDC00-\uDC7F]/;
      var ADDRESSED = new RegExp(B + '(?:as an ai|ai[- ]?assist[ae]nt|language model|llm|chatgpt|claude|copilot|gemini|gpt-?[3-9](?:\\.\\d)?o?'
        + '|you are an? (?:ai|assistant|helpful|language)|du är en (?:ai-?)?assistent|som en ai|till ai(?::n|n))' + E, 'iu');
      var CODE_FIELDS = { Name: 1, ObjectType: 1, Tag: 1, Identification: 1 };
      var hex = function (c, w) { var s = c.toString(16).toUpperCase(); while (s.length < w) s = '0' + s; return '<U+' + s + '>'; };
      var hidden = function (c) { return (c >= 0x200B && c <= 0x200F) || (c >= 0x2060 && c <= 0x2064) || c === 0xFEFF || (c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069); };
      /** The text with the hidden and control characters written out, so that the excerpt shows them. */
      var visible = function (s) {
        var out = '';
        for (var i = 0; i < s.length; i++) {
          var c = s.charCodeAt(i);
          var d = c === 0xDB40 ? s.charCodeAt(i + 1) : 0;
          if (d >= 0xDC00 && d <= 0xDC7F) { out += hex(0xE0000 + d - 0xDC00, 5); i++; }
          else if (hidden(c)) out += hex(c, 4);
          else if (c === 13 || c === 10) { out += ' ↵ '; if (c === 13 && s.charCodeAt(i + 1) === 10) i++; }
          else if (c === 9) out += ' ';
          else if (c < 32 || c === 127) out += hex(c, 4);
          else out += s.charAt(i);
        }
        return out;
      };
      var excerpt = function (s, at) {
        var from = Math.max(0, at - 60);
        var pre = from > 0 ? '…' : '';
        var piece = visible(s.slice(from, from + 400));
        return pre.length + piece.length > 200 ? pre + piece.slice(0, 199 - pre.length) + '…' : pre + piece;
      };
      var codeLike = function (s) { return s.length > 120 || s.trim().split(/\s+/).length > 15; };
      var findings = []; var count = 0; var strings = 0;
      var add = function (id, type, field, rule, s, at) { count++; if (findings.length < MAX) findings.push({ id: id, type: type, field: field, rule: rule, text: excerpt(s, at) }); };
      /** One string against the rules; `named` for a person's own names, which may be Claude or Gemini without addressing an AI. */
      var test = function (s, id, type, field, named) {
        if (typeof s !== 'string' || !s) return;
        strings++;
        var m = null; var i;
        for (i = 0; i < OVERRIDE.length && !m; i++) m = OVERRIDE[i].exec(s);
        if (m) add(id, type, field, 'PI01', s, m.index);
        m = null;
        for (i = 0; i < ROLE.length && !m; i++) m = ROLE[i].exec(s);
        if (m) add(id, type, field, 'PI02', s, m.index);
        m = HIDDEN.exec(s);
        if (m) add(id, type, field, 'PI06', s, m.index);
        if (CODE_FIELDS[field] === 1 && codeLike(s)) add(id, type, field, 'PI09', s, 0);
        m = named ? null : ADDRESSED.exec(s);
        if (m) add(id, type, field, 'PI10', s, m.index);
      };
      var PROPERTY = /^IFC(PROPERTY|COMPLEXPROPERTY|PHYSICAL|QUANTITY)/;
      var other = function (i) { return 'attribute ' + (i + 1); };
      /** The attribute's name where the rules need it (the code fields and the names), its place otherwise. */
      var fieldOf = function (tn, rooted, i) {
        if (rooted) {
          if (i === 2) return 'Name';
          if (i === 3) return 'Description';
          if (/^IFCREL/.test(tn)) return other(i);
          if (/(TYPE|STYLE)$/.test(tn)) return i === 4 ? 'ApplicableOccurrence' : i === 7 ? 'Tag' : i === 8 ? 'ElementType' : other(i);
          if (/^IFC(PROJECT|PROJECTLIBRARY|CONTEXT)$/.test(tn)) return i === 4 ? 'ObjectType' : i === 5 ? 'LongName' : i === 6 ? 'Phase' : other(i);
          if (STRUCTURE.test(tn) || ROOMS.test(tn)) return i === 4 ? 'ObjectType' : i === 7 ? 'LongName' : other(i);
          return i === 4 ? 'ObjectType' : i === 7 ? 'Tag' : other(i);
        }
        if (PROPERTY.test(tn)) return i === 0 ? 'Name' : i === 1 ? 'Description' : 'Value';
        if (tn === 'IFCPERSON' || tn === 'IFCORGANIZATION') return i === 0 ? 'Identification' : other(i);
        if (tn === 'IFCCLASSIFICATIONREFERENCE' || tn === 'IFCDOCUMENTREFERENCE') return i === 0 ? 'Location' : i === 1 ? 'Identification' : i === 2 ? 'Name' : other(i);
        if (/^IFC(MATERIAL|CLASSIFICATION|DOCUMENTINFORMATION)$/.test(tn)) return i === 0 && tn !== 'IFCCLASSIFICATION' ? (tn === 'IFCDOCUMENTINFORMATION' ? 'Identification' : 'Name') : other(i);
        return other(i);
      };
      var leaves = function (v, out) {
        if (typeof v === 'string') out.push(v);
        else if (Array.isArray(v)) v.forEach(function (x) { leaves(x, out); });
        else if (v && v.t !== undefined) leaves(v.v, out);
        return out;
      };
      var pretty = {};
      var b = f.b;
      for (var k = 0; k < f.count; k++) {
        var s0 = f.starts[k]; var e0 = f.ends[k]; var quoted = false;
        for (var p = s0; p < e0; p++) if (b[p] === 39) { quoted = true; break; }
        if (k % 200000 === 0 && report) report(0.5 + 0.4 * k / f.count);
        if (!quoted) continue;
        var tn = f.typeNames[f.types[k]];
        var rooted = b[s0 + 1] === 39 && b[s0 + 24] === 39;
        var type = prettyType(tn);
        var a = argsOf(f, k);
        for (var i = rooted ? 1 : 0; i < a.length; i++) {
          var list = leaves(a[i], []);
          if (!list.length) continue;
          var field = fieldOf(tn, rooted, i);
          var named = tn === 'IFCPERSON' || (tn === 'IFCORGANIZATION' && i === 1);
          for (var j = 0; j < list.length; j++) test(list[j], f.ids[k], type, field, named);
        }
      }
      // The header: FILE_DESCRIPTION, FILE_NAME and the rest, by the argument each string is in (author and organisation are names).
      var NAMES = { FILE_DESCRIPTION: ['description', 'implementation_level'], FILE_NAME: ['name', 'time_stamp', 'author', 'organization', 'preprocessor_version', 'originating_system', 'authorization'] };
      var h = f.header; var depth = 0; var keyword = ''; var arg = 0; var inStr = false; var from = 0;
      for (var c = 0; c < h.length; c++) {
        var ch = h.charCodeAt(c);
        if (inStr) {
          if (ch !== 39) continue;
          if (h.charCodeAt(c + 1) === 39) { c++; continue; }
          inStr = false;
          if (keyword !== 'FILE_SCHEMA') test(decodeString(b, from, c), null, keyword, (NAMES[keyword] || [])[arg] || keyword, keyword === 'FILE_NAME' && (arg === 2 || arg === 3));
          continue;
        }
        if (ch === 39) { inStr = true; from = c + 1; }
        else if (ch === 47 && h.charCodeAt(c + 1) === 42) { var shut = h.indexOf('*/', c + 2); c = shut < 0 ? h.length : shut + 1; }
        else if (ch === 40) depth++;
        else if (ch === 41) depth--;
        else if (ch === 44 && depth === 1) arg++;
        else if (depth === 0 && /[A-Za-z_]/.test(h.charAt(c))) {
          var w0 = c;
          while (c < h.length && /[A-Za-z0-9_]/.test(h.charAt(c))) c++;
          keyword = h.slice(w0, c).toUpperCase(); arg = 0; c--;
        }
      }
      // The comments /* … */ outside strings, anywhere in the file.
      var n = b.length; var quote = false;
      for (var x = 0; x < n; x++) {
        var cx = b[x];
        if (cx === 39) quote = !quote;
        else if (!quote && cx === 47 && b[x + 1] === 42) {
          var y = x + 2;
          while (y < n && !(b[y] === 42 && b[y + 1] === 47)) y++;
          test(decodeString(b, x + 2, Math.min(y, n)), null, 'comment', 'comment', false);
          x = y + 1;
        }
      }
      return { findings: findings, count: count, truncated: count > findings.length, strings: strings };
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
     * Some of a model's elements as an IFC file of their own (P-482): the records as they stand, with their STEP ids and GlobalIds, so
     * that the part can be compared with the model. Kept are the elements asked for with their parts, openings and ports; what they lie in,
     * up through wholes and storeys to the project (those without their other contents); types, properties, materials,
     * classifications and groups; the styles, layers and map conversion that point at what is kept; and everything these refer to. A
     * relationship keeps only the objects that are in the file, and goes when a side is empty. What is assigned to processes, actors and
     * controls (a control plan with its people) stays behind. `found` is how many of the elements asked for the file has.
     */
    function partOf(f, wanted) {
      var b = f.b; var keep = new Uint8Array(f.count); var stack = [];
      function at(id) { return id < f.indexOf.length ? f.indexOf[id] : -1; }
      function nameOf(k) { return f.typeNames[f.types[k]]; }
      /** Calls back with every reference in a stretch of bytes, outside its strings. */
      function eachRef(from, to, fn) {
        var inStr = false;
        for (var i = from; i < to; i++) {
          var c = b[i];
          if (c === 39) inStr = !inStr;
          else if (c === 35 && !inStr) {
            var id = 0; i++;
            while (i < to && (c = b[i]) >= 48 && c <= 57) { id = id * 10 + c - 48; i++; }
            i--;
            var k = at(id);
            if (k >= 0) fn(k);
          }
        }
      }
      /** The stretches of a record's attributes, [from, to] each. */
      function spans(k) {
        var out = []; var depth = 0; var inStr = false; var from = f.starts[k] + 1;
        for (var i = f.starts[k]; i < f.ends[k]; i++) {
          var c = b[i];
          if (c === 39) inStr = !inStr;
          else if (inStr) continue;
          else if (c === 40) depth++;
          else if (c === 41) { depth--; if (!depth) { out.push([from, i]); break; } }
          else if (c === 44 && depth === 1) { out.push([from, i]); from = i + 1; }
        }
        return out;
      }
      function refsAt(span) { var out = []; if (span) eachRef(span[0], span[1], function (k) { out.push(k); }); return out; }
      function kept(k) { return keep[k] === 1; }
      function isRel(k) { return /^IFCREL(?!AXATION)/.test(nameOf(k)); }
      /** Keep a record and everything it refers to. */
      function add(k) {
        if (!(k >= 0) || keep[k]) return;
        keep[k] = 1; stack.push(k);
        while (stack.length) { var x = stack.pop(); eachRef(f.starts[x], f.ends[x], function (y) { if (!keep[y]) { keep[y] = 1; stack.push(y); } }); }
      }

      // The relationships by class, each {k, s: the attributes' stretches}, and what points at a resource without being a relationship.
      var rels = []; var pointing = [];
      var wholes = /^IFCREL(AGGREGATES|NESTS)$/; var up = new Map(); var down = new Map();
      function link(map, from, to) { var l = map.get(from); if (l) l.push(to); else map.set(from, [to]); }
      /** Which attribute names what the record is about, and whether it is a list that is cut down to what is kept. */
      function ownerOf(name) {
        if (name === 'IFCSTYLEDITEM' || name === 'IFCINDEXEDCOLOURMAP' || /^IFC(MAPCONVERSION|RIGIDOPERATION)/.test(name)) return [0, false];
        if (/^IFCINDEXED(TRIANGLE|POLYGONAL)TEXTUREMAP$/.test(name)) return [1, false];
        if (/^IFCPRESENTATIONLAYER(ASSIGNMENT|WITHSTYLE)$/.test(name)) return [2, true];
        if (name === 'IFCSHAPEASPECT') return [4, false];
        if (name === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') return [6, false];
        if (name === 'IFCMATERIALDEFINITIONREPRESENTATION') return [3, false];
        if (name === 'IFCMATERIALCLASSIFICATIONRELATIONSHIP') return [1, false];
        if (name === 'IFCEXTERNALREFERENCERELATIONSHIP') return [3, true];
        if (name === 'IFCMATERIALPROPERTIES' || name === 'IFCPROFILEPROPERTIES') return [3, false];
        if (/^IFC\w+MATERIALPROPERTIES$/.test(name)) return [0, false];
        if (/^IFC\w+PROFILEPROPERTIES$/.test(name)) return [1, false];
        return null;
      }
      var owners = f.typeNames.map(function (n) { return ownerOf(n); });
      var project = -1;
      for (var k = 0; k < f.count; k++) {
        var n = nameOf(k);
        if (n === 'IFCPROJECT' && project < 0) project = k;
        if (owners[f.types[k]]) { pointing.push({ k: k, s: spans(k), at: owners[f.types[k]][0], list: owners[f.types[k]][1] }); continue; }
        if (!isRel(k)) continue;
        var r = { k: k, n: n, s: spans(k), cut: -1, pull: -1 };
        var one = refsAt(r.s[4]); var other = refsAt(r.s[5]);
        if (wholes.test(n)) { r.cut = 5; other.forEach(function (x) { link(up, x, one[0]); link(down, one[0], x); }); }
        else if (n === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') { r.cut = 4; one.forEach(function (x) { link(up, x, other[0]); }); }
        else if (/^IFCREL(VOIDS|PROJECTS)ELEMENT$/.test(n)) link(down, one[0], other[0]);
        else if (n === 'IFCRELCONNECTSPORTTOELEMENT') link(down, other[0], one[0]);
        else if (/^IFCREL(DEFINESBY(PROPERTIES|TYPE|TEMPLATE)|ASSOCIATES)/.test(n)) { r.cut = 4; r.pull = 5; }
        else if (/^IFCRELASSIGNSTOGROUP/.test(n)) { r.cut = 4; r.pull = 6; }
        else if (/^IFCRELASSIGNS/.test(n)) continue;
        rels.push(r);
      }

      // The elements with their parts, then what they lie in. A place's or the project's own contents are never followed.
      var inside = []; var seen = new Set(); var found = 0;
      wanted.forEach(function (id) { var e = at(Number(id)); if (e >= 0 && guidAt(f, e) && !seen.has(e)) { seen.add(e); inside.push(e); found++; } });
      if (!found) return { bytes: null, found: 0, records: 0 };
      while (inside.length) {
        var e = inside.pop();
        add(e);
        if (STRUCTURE.test(nameOf(e)) || ROOMS.test(nameOf(e)) || nameOf(e) === 'IFCPROJECT') continue;
        (down.get(e) || []).forEach(function (x) { if (x >= 0 && !seen.has(x)) { seen.add(x); inside.push(x); } });
      }
      var above = Array.from(seen);
      while (above.length) (up.get(above.pop()) || []).forEach(function (x) { if (x >= 0 && !seen.has(x)) { seen.add(x); add(x); above.push(x); } });
      add(project);

      /** What a record keeps: null when it goes, else per attribute the references left, or [] for a relationship that is not here. */
      function cutsOf(x) {
        var out = {};
        if (x.n === undefined) {
          var about = refsAt(x.s[x.at]); var left = about.filter(kept);
          if (!left.length) return null;
          if (x.list && left.length < about.length) out[x.at] = left;
          return out;
        }
        for (var i = 4; i < x.s.length; i++) {
          if (i === x.pull) continue;
          // Only objects decide: a connection's geometry follows its relationship.
          var objects = refsAt(x.s[i]).filter(function (y) { return !!guidAt(f, y); });
          if (!objects.length) { if (x.cut === i) return null; continue; }
          var some = objects.filter(kept);
          if (!some.length) { if (!isRel(objects[0])) return null; out[i] = []; } else if (some.length < objects.length) out[i] = some;
        }
        return out;
      }
      // What the kept objects bring, until nothing more comes: a type's material, a group's group, a surface's style.
      var open = rels.concat(pointing); var taken = [];
      // A type brings what it is made of, in every level, or it would be another type (P-2637).
      var made = Array.from(down.keys()).filter(function (x) { return /(TYPE|STYLE)$/.test(nameOf(x)); });
      for (var before = -1; before !== taken.length;) {
        before = taken.length;
        made = made.filter(function (x) {
          if (!kept(x)) return true;
          for (var within = down.get(x).slice(), met = new Set(); within.length;) { var y = within.pop(); if (y < 0 || met.has(y)) continue; met.add(y); add(y); within = within.concat(down.get(y) || []); }
          return false;
        });
        open = open.filter(function (x) {
          var v = cutsOf(x);
          if (!v) return true;
          keep[x.k] = 1; taken.push(x);
          x.s.forEach(function (span, i) { if (!v[i]) refsAt(span).forEach(function (y) { if (!isRel(y)) add(y); }); });
          return false;
        });
      }
      var cuts = new Map();
      taken.forEach(function (x) { var v = cutsOf(x); if (v && Object.keys(v).length) cuts.set(x.k, { s: x.s, v: v }); });

      // The file: the header, the kept records in their order, and the end.
      function begin(k) { var i = f.starts[k]; while (i > 0 && b[i] !== 35) i--; return i; }
      var enc = new TextEncoder(); var out = []; var size = 0; var records = 0;
      function put(bytes) { out.push(bytes); size += bytes.length; }
      put(b.subarray(0, begin(0)));
      var nl = enc.encode('\n');
      for (var q = 0; q < f.count; q++) {
        if (!keep[q]) continue;
        records++;
        var c = cuts.get(q); var from = begin(q);
        if (c) Object.keys(c.v).map(Number).forEach(function (i) {
          put(b.subarray(from, c.s[i][0]));
          put(enc.encode(c.v[i].length ? '(' + c.v[i].map(function (y) { return '#' + f.ids[y]; }).join(',') + ')' : '$'));
          from = c.s[i][1];
        });
        put(b.subarray(from, f.ends[q] + 1)); put(nl);
      }
      put(f.dataEnd < b.length ? b.subarray(f.dataEnd) : enc.encode('ENDSEC;\nEND-ISO-10303-21;\n'));
      var bytes = new Uint8Array(size); var pos = 0;
      out.forEach(function (x) { bytes.set(x, pos); pos += x.length; });
      return { bytes: bytes, found: found, records: records };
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

    /** The elements that are made of others or are parts of one (IfcRelAggregates), with the names of what each is drawn by, null without a shape. */
    function wholesOf(f) {
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; }; var out = new Map();
      var is = function (k) { var n = k < 0 ? '' : f.typeNames[f.types[k]]; return !!n && !ROOT_NOT_PRODUCT.test(n) && !NOT_ELEMENT[n] && !STRUCTURE.test(n) && !ROOMS.test(n); };
      var add = function (k) {
        var e = out.get(k); if (e) return e;
        var shape = at(argsOf(f, k)[6]); var views = shape < 0 ? null : argsOf(f, shape)[2];
        e = { id: f.ids[k], cls: f.typeNames[f.types[k]], parent: null, views: shape < 0 ? null : (Array.isArray(views) ? views : []).map(at).filter(function (v) { return v >= 0; }).map(function (v) { var n = argsOf(f, v)[1]; return typeof n === 'string' ? n : ''; }) };
        out.set(k, e); return e;
      };
      rootedIndex(f).of('IFCRELAGGREGATES').forEach(function (k) {
        var a = argsOf(f, k); var whole = at(a[4]); if (!is(whole)) return;
        (Array.isArray(a[5]) ? a[5] : []).map(at).filter(is).forEach(function (x) { var e = add(x); if (e.parent === null) e.parent = add(whole).id; });
      });
      return Array.from(out.values());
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
     * material layer set (`layers`, [{material, thickness}] in metres, in the set's order, with the material's `category` and the
     * layer's `role` (IfcMaterialLayer.Category) where the file gives them, for Redigera typ, and `layerIds`, the STEP ids of all the
     * set's layers, also one without a thickness, which `layers` leaves out), a type with a profile what Redigera typ changes of it
     * (`profiled`, profiledOf), a door or window type the size of the first of its doors or windows (`opening`, {width, height} in
     * metres; for a type nothing in the file has none, but the size its shape is drawn with, `drawn`), and the file its `shape` facts: the schema,
     * the highest STEP id, the metres of a length unit and a Body context (STEP id or null). `libraries` is what the file says of itself as a library (librariesOf).
     */
    function typesOf(f) {
      var text = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var out = []; var infos = {}; var refs = {}; var originOf = {}; var listedIn = {};
      var said = { library: [], project: [], libraryRels: [], documentRels: [] };
      var materialOf = {}; var context = null; var body = null; var setsAt = {}; var typings = []; var wholes = []; var sized = {};
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]];
        if (n === 'IFCRELASSOCIATESMATERIAL') {
          var rm = argsOf(f, k); var mat = ref(rm[5]);
          (Array.isArray(rm[4]) ? rm[4] : []).forEach(function (x) { var id = ref(x); if (id !== null && mat !== null) materialOf[id] = mat; });
          continue;
        }
        if (n === 'IFCRELDEFINESBYTYPE') { typings.push(k); continue; }
        if (n === 'IFCRELAGGREGATES') { wholes.push(k); continue; }
        if (n === 'IFCGEOMETRICREPRESENTATIONCONTEXT') { if (context === null) context = f.ids[k]; continue; }
        if (n === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') { if (body === null && text(argsOf(f, k)[0]) === 'Body') body = f.ids[k]; continue; }
        if (n === 'IFCLIBRARYINFORMATION') {
          var li = argsOf(f, k); infos[f.ids[k]] = { name: text(li[0]), version: text(li[1]) };
          if (li.length === 5 && Array.isArray(li[4])) li[4].forEach(function (x) { var id = ref(x); if (id !== null) listedIn[id] = f.ids[k]; });
          continue;
        }
        if (n === 'IFCLIBRARYREFERENCE') { var lr = argsOf(f, k); refs[f.ids[k]] = { description: text(lr[3]), library: ref(lr[5]) }; continue; }
        if (n === 'IFCRELASSOCIATESLIBRARY') {
          var rl = argsOf(f, k); said.libraryRels.push(rl);
          var to = ref(rl[5]);
          (Array.isArray(rl[4]) ? rl[4] : []).forEach(function (x) { var id = ref(x); if (id !== null && to !== null) originOf[id] = to; });
          continue;
        }
        if (n === 'IFCRELASSOCIATESDOCUMENT') { said.documentRels.push(argsOf(f, k)); continue; }
        if (n === 'IFCPROJECTLIBRARY' || n === 'IFCPROJECT') { said[n === 'IFCPROJECT' ? 'project' : 'library'].push({ id: f.ids[k], args: argsOf(f, k) }); continue; }
        if (!(/TYPE$/.test(n) && !/^IFCREL/.test(n)) && n !== 'IFCDOORSTYLE' && n !== 'IFCWINDOWSTYLE') continue;
        var a = argsOf(f, k);
        var guid = text(a[0]);
        if (!guid || guid.length !== 22) continue;
        var last = a.length > 9 ? a[9] : null;
        var maps = (Array.isArray(a[6]) ? a[6] : []).map(ref).filter(function (x) { return x !== null; });
        if (Array.isArray(a[5]) && a[5].length) setsAt[f.ids[k]] = a[5].map(ref);
        var one = { guid: guid, name: text(a[2]), ifcClass: prettyType(n), predefinedType: last && last.e ? last.e : null, description: text(a[3]), id: f.ids[k], maps: maps };
        // How a type of doors opens, for the sketch of a door before the core has made it.
        var opens = n === 'IFCDOORTYPE' ? a[10] : n === 'IFCDOORSTYLE' ? a[8] : null; if (opens && opens.e) one.operation = opens.e;
        out.push(one);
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
          if (!Number.isFinite(thick) || thick <= 0) return null;
          var out = { material: m && m.name === 'IFCMATERIAL' ? text(m.args[0]) : null, thickness: Math.round(thick * metres * 1e6) / 1e6 };
          // IFC4 and later: the material's Category and the layer's (its role, such as LoadBearing), only when the file gives them.
          var category = m && m.name === 'IFCMATERIAL' ? text(m.args[2]) : null;
          var role = text(layer.args[5]);
          if (category) out.category = category;
          if (role) out.role = role;
          return out;
        }).filter(Boolean).slice(0, 20);
      };
      /** The STEP ids of a layer set's layers, in the set's order. */
      var layerIdsOf = function (id) {
        var e = entity(id);
        if (e && e.name === 'IFCMATERIALLAYERSETUSAGE') e = entity(ref(e.args[0]));
        return e.args[0].map(ref);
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
      /**
       * A type's own property sets, for Kopiera till ny typ (P-498): the single values and enumerations as set_properties takes them,
       * {name, value}, and the names of the rest in `left`. The core writes a measure by its template in the project's units: lengths,
       * areas and volumes are given in metres and angles in degrees, every other measure (such as ThermalTransmittance) as the file has
       * it. A value with a unit of its own is left, since the copy could not say it.
       */
      var PLAIN = /^IFC(LABEL|TEXT|IDENTIFIER|BOOLEAN|LOGICAL|REAL|INTEGER|DATE|DATETIME|TIME|DURATION|[A-Z]+MEASURE)$/;
      var units = projectUnits(f, rootedIndex(f).of); var factors = units.factors;
      var given = function (raw, unit) {
        var measure = raw && raw.t ? String(raw.t).toUpperCase() : ''; var v = measure ? raw.v : null;
        if (!PLAIN.test(measure) || (unit !== null && unit !== undefined)) return null;
        if (v && v.e) return v.e === 'T' ? true : v.e === 'F' ? false : null;
        if (typeof v === 'string') return v || null;
        if (typeof v !== 'number' || !isFinite(v)) return typeof v === 'boolean' ? v : null;
        var by = /^IFC(POSITIVE|NONNEGATIVE)?LENGTHMEASURE$/.test(measure) ? metres : measure === 'IFCAREAMEASURE' ? factors.AREAUNIT || 1 : measure === 'IFCVOLUMEMEASURE' ? factors.VOLUMEUNIT || 1
          : /^IFC(POSITIVE)?PLANEANGLEMEASURE$/.test(measure) ? (units.angle || 1) * 180 / Math.PI : 1;
        return by === 1 ? v : Number((v * by).toPrecision(12));
      };
      var setsOf = function (ids) {
        return (ids || []).slice(0, 100).map(function (id) {
          var e = entity(id);
          if (!e || e.name !== 'IFCPROPERTYSET' || !text(e.args[2]) || !Array.isArray(e.args[4])) return null;
          var set = { name: text(e.args[2]), properties: [], left: [] };
          e.args[4].slice(0, 500).forEach(function (r) {
            var p = entity(ref(r)); var name = p ? text(p.args[0]) : null;
            if (!name) return;
            var v = p.name === 'IFCPROPERTYSINGLEVALUE' ? given(p.args[2], p.args[3]) : null;
            if (p.name === 'IFCPROPERTYENUMERATEDVALUE' && Array.isArray(p.args[2])) {
              var several = p.args[2].map(function (x) { return text(x); });
              if (several.length && several.every(Boolean)) v = several.length === 1 ? several[0] : several;
            }
            if (v !== null) set.properties.push({ name: name, value: v });
            else set.left.push(name);
          });
          return set.properties.length || set.left.length ? set : null;
        }).filter(Boolean);
      };
      var profiled = []; var fills = /^IFC(DOOR|WINDOW)/;
      if (out.some(function (x) { return fills.test(x.ifcClass.toUpperCase()); })) typings.forEach(function (k) {
        var a = argsOf(f, k); var to = ref(a[5]); var type = entity(to);
        if (!type || !fills.test(type.name) || !Array.isArray(a[4])) return;
        for (var i = 0; i < a[4].length && !sized[to]; i++) {
          var e = entity(ref(a[4][i])); if (!e || !/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/.test(e.name)) continue;
          var high = Number(plain(e.args[8])) * metres; var wide = Number(plain(e.args[9])) * metres;
          if (high > 0 && wide > 0) sized[to] = { width: Math.round(wide * 1e6) / 1e6, height: Math.round(high * 1e6) / 1e6 };
        }
      });
      // The parts of the types made of parts (P-2635): how many each has right under it, and what they are drawn by.
      var under = new Map();
      wholes.forEach(function (k) { var a = argsOf(f, k); var to = ref(a[4]); if (to !== null) under.set(to, (under.get(to) || []).concat((Array.isArray(a[5]) ? a[5] : []).map(ref))); });
      var placeable = out.filter(function (x) { return x.maps.length || under.has(x.id); });
      if (placeable.length) {
        // A type's first occurrence says how high over its storey one stands (`seat`), which a new one gets when nothing else is said.
        var typeOf = new Map(); var firstOf = new Map(); var inType = new Set(); placeable.forEach(function (x) { (under.get(x.id) || []).forEach(function (o) { inType.add(o); }); });
        typings.forEach(function (k) { var a = argsOf(f, k); var to = ref(a[5]); if (to !== null) (Array.isArray(a[4]) ? a[4] : []).forEach(function (o) { var id = ref(o); typeOf.set(id, to); if (!firstOf.has(to) && !inType.has(id)) firstOf.set(to, id); }); });
        placeable.forEach(function (x) {
          if (under.has(x.id)) { x.parts = under.get(x.id).length; x.pieces = piecesOf(f, x.id, under, typeOf, metres); }
          var high = firstOf.has(x.id) ? seatOf(f, firstOf.get(x.id), metres) : null; if (high !== null) x.seat = high;
        });
      }
      out.forEach(function (x) {
        if (sized[x.id]) x.opening = sized[x.id]; else if (fills.test(x.ifcClass.toUpperCase())) { var drawn = x.parts ? piecesSize(x.pieces) : drawnSize(f, x.maps, metres); if (drawn) x.drawn = drawn; }
        var sets = setsOf(setsAt[x.id]);
        if (sets.length) x.sets = sets;
        var r = refs[originOf[x.id]];
        var lib = r ? (r.library !== null ? r.library : listedIn[originOf[x.id]]) : undefined;
        var info = lib !== undefined && lib !== null ? infos[lib] : null;
        var library = (info && info.name) || (r && r.description) || null;
        x.origin = library ? { library: library, version: (info && info.version) || null } : null;
        x.layers = layersOf(materialOf[x.id]);
        if (x.layers.length) x.layerIds = layerIdsOf(materialOf[x.id]);
        var p = profileOf(materialOf[x.id]);
        if (p) x.profile = p;
        if (p) profiled.push(x);
        x.step = x.id;
        delete x.id;
      });
      if (profiled.length) profiledOf(f, profiled.map(function (x) { return { type: x, set: materialOf[x.step] }; }), metres);
      var schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/.exec(f.header || '') || [])[1] || '';
      return { types: out, libraries: librariesOf(said, schema.toUpperCase(), entity, text, ref), shape: { schema: schema.toUpperCase(), maxId: f.indexOf.length - 1, metres: metres, context: body !== null ? body : context } };
    }
    /**
     * What the file says of itself as a library, in the core's form (ifc-model-ops read_library_information, P-3058), read without Python: a row for each
     * IfcProjectLibrary, or for the IfcProject, with what is related to it alone and not to a type. Said more than once, nothing is chosen.
     */
    function librariesOf(said, schema, entity, text, ref) {
      var old = /^IFC2X/.test(schema); var carriers = !old && said.library.length ? said.library : said.project.slice(0, 1);
      var those = function (rels, id, name) {
        return rels.filter(function (a) { return Array.isArray(a[4]) && a[4].some(function (x) { return ref(x) === id; }); }).map(function (a) { return entity(ref(a[5])); }).filter(function (e) { return e && e.name === name; }).map(function (e) { return e.args; });
      };
      var day = function (v) {
        var e = entity(ref(v)); if (e && e.name === 'IFCDATEANDTIME') e = entity(ref(e.args[0]));
        if (e && e.name === 'IFCCALENDARDATE') return [String(e.args[2]).padStart(4, '0'), String(e.args[1]).padStart(2, '0'), String(e.args[0]).padStart(2, '0')].join('-');
        var s = text(v); var m = /^(\d{4}-\d{2}-\d{2})(?=T|$)/.exec(s || ''); return m ? m[1] : s;
      };
      var who = function (v) {
        var e = entity(ref(v)); if (!e) return { name: null, person: false };
        if (e.name === 'IFCORGANIZATION') return { name: text(e.args[1]), person: false };
        var both = e.name === 'IFCPERSONANDORGANIZATION'; var p = both ? entity(ref(e.args[0])) : e; var o = both ? entity(ref(e.args[1])) : null; if (!p) return { name: null, person: true };
        return { name: [[text(p.args[2]), text(p.args[1])].filter(Boolean).join(' ') || text(p.args[0]), o && text(o.args[1])].filter(Boolean).join(', ') || null, person: true };
      };
      var addressOf = function (v) {
        if (!old) return text(v);
        for (var i = 0; Array.isArray(v) && i < v.length; i++) { var r = entity(ref(v[i])); if (r && text(r.args[0]) && !(r.name === 'IFCLIBRARYREFERENCE' && (text(r.args[1]) || text(r.args[2])))) return text(r.args[0]); }
        return null;
      };
      return carriers.map(function (c) {
        var own = !old && said.library.indexOf(c) >= 0;
        var info = those(said.libraryRels, c.id, 'IFCLIBRARYINFORMATION').map(function (a) { var p = who(a[2]); return { name: text(a[0]), version: text(a[1]), date: day(a[3]), publisher: p.name, publisher_is_person: p.person, location: addressOf(a[4]) }; });
        var licenses = those(said.documentRels, c.id, 'IFCDOCUMENTINFORMATION').filter(function (a) { return a[4] === 'License'; }).map(function (a) { return { id: text(a[0]), name: text(a[1]), location: addressOf(a[3]) }; });
        var one = info.length === 1 ? info[0] : { name: null, version: null, date: null, publisher: null, publisher_is_person: false, location: null };
        var row = { global_id: text(c.args[0]), ifc_class: own ? 'IfcProjectLibrary' : 'IfcProject', name: (own && text(c.args[2])) || one.name, description: own ? text(c.args[3]) : null,
          version: one.version, date: one.date, publisher: one.publisher, publisher_is_person: one.publisher_is_person, location: one.location, license: licenses.length === 1 ? licenses[0] : null, missing: [] };
        row.missing = ['name', 'version', 'date', 'publisher', 'license'].filter(function (k) { return !row[k] && !(k === 'license' ? licenses.length : info.some(function (x) { return x[k]; })); });
        if (info.length > 1 || (info.length && own && row.name !== info[0].name)) row.information = info;
        if (licenses.length > 1) row.licenses = licenses;
        return row;
      });
    }

    /** The names of the types of some elements, as [STEP id, name]; those without one are left out. */
    function typeNamesOf(f, ids) {
      var wanted = new Set(ids.map(Number)); var out = [];
      for (var k = 0; k < f.count; k++) {
        if (f.typeNames[f.types[k]] !== 'IFCRELDEFINESBYTYPE') continue;
        var a = argsOf(f, k); var to = a[5] && a[5].r; var at = to === undefined || to === null ? undefined : f.indexOf[to];
        if (at === undefined || at < 0) continue;
        var on = (Array.isArray(a[4]) ? a[4] : []).filter(function (x) { return x && wanted.has(x.r); });
        if (!on.length) continue;
        var name = argsOf(f, at)[2]; if (typeof name !== 'string' || !name.trim()) continue;
        on.forEach(function (x) { out.push([x.r, name.trim()]); });
      }
      return out;
    }

    /**
     * How wide (along x) and high (along z) the shape of a door or window type is drawn, from its RepresentationMaps' bodies: extruded
     * solids, boundary representations and face sets. Null when nothing is read, or when a part that may reach further is not; what is
     * turned or swept, as a handle, lies within the leaf and is passed by. @param {number[]} maps @returns {{width: number, height: number}|null}
     */
    function drawnSize(f, maps, metres) {
      var read = shapeReader(f); var lo = [Infinity, Infinity]; var hi = [-Infinity, -Infinity];
      for (var i = 0; i < maps.length; i++) {
        var got = read.mapped(maps[i]); if (got === undefined) continue; if (!got) return null;
        got.forEach(function (v) { [v[0], v[2]].forEach(function (c, k) { lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); }); });
      }
      var size = [0, 1].map(function (k) { return Math.round((hi[k] - lo[k]) * metres * 1000) / 1000; });
      return size[0] > 0.05 && size[1] > 0.05 && size[0] < 50 && size[1] < 50 ? { width: size[0], height: size[1] } : null;
    }

    /**
     * What a whole or a type made of parts is drawn by (P-2635): every part of it that has a shape, all the way down, with the box round
     * that shape in the part's own coordinates and where the part stands in the whole. A part of a type is a placeholder, whose shape is its
     * own type's; one of an element has its own. Lengths in metres; a shape that is not read has no box.
     * @param {number} id @param {Map<number, number[]>} under the parts of what has parts @param {Map<number, number>} typeOf the type of what has one
     * @returns {Array<{id: number, cls: string, name: string|null, type: number|null, map: number|null, at: {o: number[], x: number[], y: number[], z: number[]}, box: number[]|null}>}
     */
    function piecesOf(f, id, under, typeOf, metres) {
      var read = shapeReader(f); var MOST = 500; var out = []; var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var rows = function (v) { return v.map(function (c) { return Math.round(c * 1e9) / 1e9; }); };
      var isType = function (e) { return /(TYPE|STYLE)$/.test(e.name); };
      var boxOf = function (pts) { var box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; pts.forEach(function (v) { for (var k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[k] * metres); box[k + 3] = Math.max(box[k + 3], v[k] * metres); } }); return rows(box); };
      var walk = function (list, to, back, depth) {
        list.forEach(function (p) {
          var e = read.entity(p); if (!e || out.length >= MOST || depth > 16) return;
          var own = typeOf.has(p) ? typeOf.get(p) : null; var here = read.then(to, read.then(back, read.placed(ref(e.args[5]))));
          var kind = own === null ? null : read.entity(own); var shape = ref(e.args[6]); var maps = kind && Array.isArray(kind.args[6]) ? kind.args[6].map(ref).filter(function (m) { return m !== null; }) : [];
          if (shape === null && !maps.length) { if (under.has(p)) walk(under.get(p), here, read.inverse(read.placed(ref(e.args[5]))), depth + 1); else if (own !== null && under.has(own)) walk(under.get(own), here, read.same, depth + 1); return; }
          var pts = shape !== null ? read.shaped(shape) : null; for (var i = 0; !pts && shape === null && i < maps.length; i++) pts = read.mapped(maps[i]) || null;
          var name = plain(e.args[2]);
          out.push({ id: p, cls: prettyType(e.name), name: typeof name === 'string' ? name : null, type: own, map: maps.length ? maps[0] : null, at: { o: rows(here.o.map(function (c) { return c * metres; })), x: rows(here.x), y: rows(here.y), z: rows(here.z) }, box: pts && pts.length ? boxOf(pts) : null });
        });
      };
      var top = read.entity(id); if (!top) return out;
      if (isType(top) && !under.has(id)) {
        // A type that holds its own shape: one piece, at the type's origin.
        var held = Array.isArray(top.args[6]) ? top.args[6].map(ref) : []; for (var i = 0; i < held.length; i++) {
          var got = held[i] === null ? null : read.mapped(held[i]); if (!got || !got.length) continue; var name = plain(top.args[2]);
          out.push({ id: id, cls: prettyType(top.name).replace(/(Type|Style)$/, ''), name: typeof name === 'string' ? name : null, type: id, map: held[i], at: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, box: boxOf(got) }); break;
        }
        return out;
      }
      walk(under.get(id) || [id], read.same, isType(top) ? read.same : read.inverse(read.placed(ref(top.args[5]))), 0);
      return out;
    }
    /** How wide and high a door or window type made of parts is, from its pieces. @returns {{width: number, height: number}|null} */
    function piecesSize(pieces) {
      var lo = [Infinity, Infinity]; var hi = [-Infinity, -Infinity];
      (pieces || []).forEach(function (p) { if (!p.box) return; for (var c = 0; c < 8; c++) { var v = [p.box[c & 1 ? 3 : 0], p.box[c & 2 ? 4 : 1], p.box[c & 4 ? 5 : 2]]; [0, 2].forEach(function (i, k) { var q = p.at.o[i] + v[0] * p.at.x[i] + v[1] * p.at.y[i] + v[2] * p.at.z[i]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }); } });
      var size = [0, 1].map(function (k) { return Math.round((hi[k] - lo[k]) * 1000) / 1000; });
      return size[0] > 0.05 && size[1] > 0.05 && size[0] < 50 && size[1] < 50 ? { width: size[0], height: size[1] } : null;
    }
    /** How high over what it is placed in (its storey) an element's origin lies, in metres; null when its placement says none. @returns {number|null} */
    function seatOf(f, id, metres) {
      var entity = shapeReader(f).entity; var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var one = entity(id); var place = one ? entity(ref(one.args[5])) : null; var at = place && place.name === 'IFCLOCALPLACEMENT' && ref(place.args[0]) !== null ? entity(ref(place.args[1])) : null; var o = at ? entity(ref(at.args[0])) : null;
      var z = o && Array.isArray(o.args[0]) ? Number(o.args[0][2]) : NaN; return isFinite(z) ? Math.round(z * metres * 1e6) / 1e6 : null;
    }
    /** An element's or a type's pieces (piecesOf), itself the only one when it has no parts, for the type that a step makes of it before the core has. @param {number} id */
    function wholePiecesOf(f, id) {
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; }; var under = new Map(); var typeOf = new Map();
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]]; if (n !== 'IFCRELAGGREGATES' && n !== 'IFCRELDEFINESBYTYPE') continue;
        var a = argsOf(f, k); var list = function (v) { return (Array.isArray(v) ? v : []).map(ref); };
        if (n === 'IFCRELAGGREGATES') { if (ref(a[4]) !== null) under.set(ref(a[4]), (under.get(ref(a[4])) || []).concat(list(a[5]))); } else if (ref(a[5]) !== null) list(a[4]).forEach(function (o) { typeOf.set(o, ref(a[5])); });
      }
      var at = f.indexOf[id]; if (at === undefined || at < 0) return { cls: '', parts: 0, seat: null, pieces: [] };
      var metres = projectUnits(f, rootedIndex(f).of).factors.LENGTHUNIT || 1;
      return { cls: prettyType(f.typeNames[f.types[at]]), parts: (under.get(id) || []).length, seat: seatOf(f, id, metres), pieces: piecesOf(f, id, under, typeOf, metres) };
    }

    /** Points out of shapes: `mapped` an IfcRepresentationMap's body in the map's own coordinates (undefined: no body; null: not read), `shaped` an IfcProductDefinitionShape's. */
    function shapeReader(f) {
      var entity = function (r) { var id = r && r.r !== undefined ? r.r : r; var k = typeof id === 'number' ? f.indexOf[id] : -1; return k === undefined || k < 0 ? null : { name: f.typeNames[f.types[k]], args: argsOf(f, k) }; };
      var three = function (r) { var e = entity(r); var c = e && Array.isArray(e.args[0]) ? e.args[0] : null; return c ? [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0] : null; };
      var cross = function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
      var unit = function (v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      /** An IfcAxis2Placement as {o, x, y, z}. */
      var frame = function (r) {
        var e = entity(r); if (!e) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var two = e.name === 'IFCAXIS2PLACEMENT2D'; var z = unit((!two && three(e.args[1])) || [0, 0, 1]); var d = three(two ? e.args[1] : e.args[2]) || (Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
        var on = d[0] * z[0] + d[1] * z[1] + d[2] * z[2]; var x = unit([d[0] - on * z[0], d[1] - on * z[1], d[2] - on * z[2]]); return { o: three(e.args[0]) || [0, 0, 0], x: x, y: cross(z, x), z: z };
      };
      var put = function (m, p) { return [0, 1, 2].map(function (i) { return m.o[i] + p[0] * m.x[i] + p[1] * m.y[i] + p[2] * m.z[i]; }); };
      var points = function (list) { return (Array.isArray(list) ? list : []).map(three).filter(Boolean); };
      var listOf = function (r) { var e = entity(r); return e && Array.isArray(e.args[0]) ? e.args[0].map(function (c) { return [Number(c[0]) || 0, Number(c[1]) || 0, Number(c[2]) || 0]; }) : null; };
      var profile = function (r) {
        var e = entity(r); if (!e) return null; var a = e.args; var out = null;
        if (/^IFCARBITRARYCLOSEDPROFILEDEF$|^IFCARBITRARYPROFILEDEFWITHVOIDS$/.test(e.name)) { var c = entity(a[2]); return c && c.name === 'IFCPOLYLINE' ? points(c.args[0]) : c && c.name === 'IFCINDEXEDPOLYCURVE' ? listOf(c.args[0]) : null; }
        if (/^IFC(RECTANGLE|RECTANGLEHOLLOW|ROUNDEDRECTANGLE)PROFILEDEF$/.test(e.name)) out = [Number(plain(a[3])) / 2, Number(plain(a[4])) / 2]; else if (/^IFCCIRCLE(HOLLOW)?PROFILEDEF$/.test(e.name)) out = [Number(plain(a[3])), Number(plain(a[3]))];
        if (!out || !(out[0] > 0) || !(out[1] > 0)) return null; var m = frame(a[2]);
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (s) { return put(m, [s[0] * out[0], s[1] * out[1], 0]); });
      };
      /** An item's points in its own coordinates, [] for what is passed by, null for what is not read. */
      var pointsOf = function (r, depth) {
        var e = entity(r); if (!e || depth > 8) return null; var a = e.args;
        if (/^IFC(REVOLVEDAREASOLID|SWEPTDISKSOLID|SWEPTDISKSOLIDPOLYGONAL|SURFACECURVESWEPTAREASOLID|SPHERE|RIGHTCIRCULARCYLINDER)$/.test(e.name)) return [];
        if (e.name === 'IFCEXTRUDEDAREASOLID') {
          var ring = profile(a[0]); if (!ring) return null; var m = frame(a[1]); var d = unit(three(a[2]) || [0, 0, 1]); var deep = Number(plain(a[3])) || 0;
          return ring.concat(ring.map(function (p) { return [p[0] + d[0] * deep, p[1] + d[1] * deep, p[2] + d[2] * deep]; })).map(function (p) { return put(m, p); });
        }
        if (e.name === 'IFCTRIANGULATEDFACESET' || e.name === 'IFCPOLYGONALFACESET') return listOf(a[0]);
        if (/^IFCBOOLEAN(CLIPPING)?RESULT$/.test(e.name)) return pointsOf(a[1], depth + 1);
        if (e.name === 'IFCMAPPEDITEM') {
          var map = entity(a[0]); var got = map ? all(map.args[1], depth + 1) : null; var t = entity(a[1]); if (!got || !t) return null; if (!got.length) return got; var s = Number(plain(t.args[3])) || 1;
          var at = frame(map.args[0]); var x = three(t.args[0]) || [1, 0, 0]; var y = three(t.args[1]); var z = three(t.args[4]) || (y ? cross(x, y) : [0, 0, 1]); if (!y) y = cross(z, x); var to = { o: three(t.args[2]) || [0, 0, 0], x: unit(x), y: unit(y), z: unit(z) };
          var by = /NONUNIFORM$/.test(t.name) ? [s, Number(plain(t.args[5])) || s, Number(plain(t.args[6])) || s] : [s, s, s]; return got.map(function (p) { var v = inside(at, p); return put(to, [v[0] * by[0], v[1] * by[1], v[2] * by[2]]); });
        }
        // The faces' corners, through the shells and the loops.
        var next = { IFCFACETEDBREP: 0, IFCFACETEDBREPWITHVOIDS: 0, IFCSHELLBASEDSURFACEMODEL: 0, IFCFACEBASEDSURFACEMODEL: 0, IFCCLOSEDSHELL: 0, IFCOPENSHELL: 0, IFCCONNECTEDFACESET: 0, IFCFACE: 0, IFCFACEBOUND: 0, IFCFACEOUTERBOUND: 0 }[e.name];
        if (e.name === 'IFCPOLYLOOP') return points(a[0]); if (next === undefined) return null;
        var out = []; var parts = Array.isArray(a[next]) ? a[next] : [a[next]]; for (var i = 0; i < parts.length; i++) { var some = pointsOf(parts[i], depth + 1); if (!some) return null; for (var j = 0; j < some.length; j++) out.push(some[j]); } return out;
      };
      var inside = function (m, p) { var d = [p[0] - m.o[0], p[1] - m.o[1], p[2] - m.o[2]]; return [m.x, m.y, m.z].map(function (u) { return u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; }); };
      /** Every item of a representation. */
      var all = function (r, depth) { var e = entity(r); var out = []; var items = e && Array.isArray(e.args[3]) ? e.args[3] : []; for (var i = 0; i < items.length; i++) { var got = pointsOf(items[i], depth); if (!got) return null; for (var j = 0; j < got.length; j++) out.push(got[j]); } return out; };
      var mapped = function (id) {
        var map = entity(id); var rep = map && map.name === 'IFCREPRESENTATIONMAP' ? entity(map.args[1]) : null; if (!rep || !/^body$/i.test(String(plain(rep.args[1]) || ''))) return undefined;
        var got = all(map.args[1], 0); var m = frame(map.args[0]); return got ? got.map(function (p) { return inside(m, p); }) : null;
      };
      var shaped = function (id) {
        var e = entity(id); var reps = e && Array.isArray(e.args[2]) ? e.args[2] : [];
        for (var i = 0; i < reps.length; i++) { var rep = entity(reps[i]); if (rep && /^body$/i.test(String(plain(rep.args[1]) || ''))) return all(reps[i], 0); }
        return null;
      };
      // Frames: one put in another, one turned back, and an IfcLocalPlacement's in the world.
      var same = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
      var then = function (a, b) { var turned = { o: [0, 0, 0], x: a.x, y: a.y, z: a.z }; return { o: put(a, b.o), x: put(turned, b.x), y: put(turned, b.y), z: put(turned, b.z) }; };
      var inverse = function (m) { var row = function (i) { return [m.x[i], m.y[i], m.z[i]]; }; var t = { o: [0, 0, 0], x: row(0), y: row(1), z: row(2) }; t.o = put(t, m.o).map(function (c) { return -c; }); return t; };
      var placed = function (id) { var m = same; for (var steps = 0; id !== null && steps < 64; steps++) { var e = entity(id); if (!e || e.name !== 'IFCLOCALPLACEMENT') break; m = then(frame(e.args[1]), m); id = e.args[0] && e.args[0].r !== undefined ? e.args[0].r : null; } return m; };
      return { entity: entity, mapped: mapped, shaped: shaped, same: same, then: then, inverse: inverse, placed: placed };
    }

    /**
     * The elements whose material is a set (layers, a profile, constituents or a list), of their own or their type's, by STEP id: a
     * single material given to one of them would take the set's place, so Ändra de markerade leaves them out (P-489). An element
     * with a single IfcMaterial of its own is not among them, whatever its type has. @returns {number[]}
     */
    function materialSetsOf(f) {
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var setOn = new Set(); var single = new Set(); var typed = [];
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]];
        if (n !== 'IFCRELASSOCIATESMATERIAL' && n !== 'IFCRELDEFINESBYTYPE') continue;
        var a = argsOf(f, k); var to = ref(a[5]); var on = (Array.isArray(a[4]) ? a[4] : []).map(ref);
        if (to === null) continue;
        if (n === 'IFCRELDEFINESBYTYPE') { typed.push([to, on]); continue; }
        var m = f.indexOf[to];
        var bag = m !== undefined && m >= 0 && f.typeNames[f.types[m]] === 'IFCMATERIAL' ? single : setOn;
        on.forEach(function (id) { bag.add(id); });
      }
      typed.forEach(function (x) { if (setOn.has(x[0])) x[1].forEach(function (id) { if (!single.has(id)) setOn.add(id); }); });
      return Array.from(setOn);
    }

    /**
     * What Redigera typ changes of the types with one profile (P-476), set on each as `profiled`: {kind, id, name, sizes: {x, y,
     * radius, wall, flange} in metres, materialProfile, profileName, set, setName, materialId, materials: [{id, name}] (the model's),
     * metres, fillet, elements: [{id, name, up}], apart, shared}; ids are STEP ids. `elements` are the type's elements whose body sweeps this
     * very profile, and so follows it, `up` the side of the profile that stands upright ('x', 'y' or ''); `apart` counts those with a
     * body of their own, and `shared` says that another material profile or an element of another type uses the profile.
     * @param {any} f @param {Array<{type: any, set: number}>} list @param {number} metres
     */
    function profiledOf(f, list, metres) {
      var plainText = function (v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : null; };
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var entity = function (id) { var k = id === null || id === undefined ? undefined : f.indexOf[id]; return k === undefined || k < 0 ? null : { name: f.typeNames[f.types[k]], args: argsOf(f, k) }; };
      /** Where each profile keeps its sizes among its arguments. */
      var AT = { rectangle: { x: 3, y: 4 }, circle: { radius: 3 }, rectangle_hollow: { x: 3, y: 4, wall: 5 }, circle_hollow: { radius: 3, wall: 4 }, i: { x: 3, y: 4, wall: 5, flange: 6 }, u: { y: 3, x: 4, wall: 5, flange: 6 }, t: { y: 3, x: 4, wall: 5, flange: 6 }, l: { y: 3, x: 4, wall: 5 } };
      /** And its fillet, which not every one has. */
      var FILLET = { rectangle_hollow: 6, i: 7, u: 7, t: 7, l: 6 };
      /** The outer corners' radius of a tube, or that of the ends of an angle's legs. */
      var EDGE = { rectangle_hollow: ['outer_fillet', 7], l: ['edge_radius', 7] };
      var byType = new Map(); var byProfile = new Map(); var swept = new Map(); var materials = [];
      list.forEach(function (one) {
        var x = one.type; var setId = one.set; var set = entity(setId);
        if (set && /^IFCMATERIALPROFILESETUSAGE/.test(set.name)) { setId = ref(set.args[0]); set = entity(setId); }
        var partId = ref(set.args[2][0]); var part = entity(partId); var id = ref(part.args[3]); var pd = entity(id);
        var size = function (i) { var v = Number(plain(pd.args[i])); return Number.isFinite(v) && v > 0 ? Math.round(v * metres * 1e9) / 1e9 : null; };
        var sizes = {}; var at = AT[x.profile];
        Object.keys(at).forEach(function (key) { sizes[key] = size(at[key]); });
        if (x.profile === 'l' && sizes.x === null) sizes.x = sizes.y;
        if (Object.keys(sizes).some(function (key) { return sizes[key] === null; })) return;
        x.profiled = { kind: x.profile, id: id, name: plainText(pd.args[1]), sizes: sizes, materialProfile: partId, profileName: plainText(part.args[0]), set: setId, setName: plainText(set.args[0]),
          materialId: ref(part.args[2]), materials: materials, metres: metres, fillet: FILLET[x.profile] ? size(FILLET[x.profile]) : null, elements: [], apart: 0, shared: false };
        var edge = EDGE[x.profile]; var round = edge ? size(edge[1]) : null;
        if (round !== null) x.profiled[edge[0]] = round;
        byType.set(x.step, x.profiled);
        if (byProfile.has(id)) { byProfile.get(id).shared = true; x.profiled.shared = true; }
        byProfile.set(id, x.profiled);
      });
      if (!byType.size) return;
      var typed = [];
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]];
        if (n === 'IFCMATERIAL') { var name = plainText(argsOf(f, k)[0]); if (name) materials.push({ id: f.ids[k], name: name }); }
        else if (n === 'IFCMATERIALPROFILE') { var mine = byProfile.get(ref(argsOf(f, k)[3])); if (mine && mine.materialProfile !== f.ids[k]) mine.shared = true; }
        else if (n === 'IFCRELDEFINESBYTYPE') { var a = argsOf(f, k); var of = byType.get(ref(a[5])); if (of) (Array.isArray(a[4]) ? a[4] : []).forEach(function (e) { typed.push([ref(e), of]); }); }
        else if (n === 'IFCEXTRUDEDAREASOLID') { var pid = ref(argsOf(f, k)[0]); if (byProfile.has(pid)) swept.set(f.ids[k], pid); }
      }
      materials.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      /** The side of a profile that stands upright, from its solid's position in its element's placement. */
      var upright = function (solid, product) {
        var m = placementMatrix(f, product.args[5]) || { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
        var pos = entity(ref(solid.args[1]));
        var vec = function (r, otherwise) { var d = entity(ref(r)); return d && Array.isArray(d.args[0]) ? d.args[0].map(Number) : otherwise; };
        var z = pos ? vec(pos.args[1], [0, 0, 1]) : [0, 0, 1]; var x = pos ? vec(pos.args[2], [1, 0, 0]) : [1, 0, 0];
        var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
        var rise = function (v) { return Math.abs(m.x[2] * v[0] + m.y[2] * v[1] + m.z[2] * v[2]) / (Math.hypot(v[0], v[1], v[2]) || 1); };
        return rise(y) > 0.999 ? 'y' : rise(x) > 0.999 ? 'x' : '';
      };
      typed.forEach(function (pair) {
        var product = entity(pair[0]); var mine = pair[1];
        if (!product) return;
        var shape = entity(ref(product.args[6])); var found = null;
        (shape && Array.isArray(shape.args[2]) ? shape.args[2] : []).forEach(function (x) {
          var rep = entity(ref(x));
          if (!rep || rep.name !== 'IFCSHAPEREPRESENTATION' || plainText(rep.args[1]) !== 'Body') return;
          var items = Array.isArray(rep.args[3]) ? rep.args[3].map(ref) : [];
          if (items.length === 1 && swept.get(items[0]) === mine.id) found = items[0];
        });
        if (found === null) { if (shape) mine.apart++; return; }
        swept.delete(found);
        mine.elements.push({ id: pair[0], name: plainText(product.args[2]), up: upright(entity(found), product) });
      });
      // What is still swept belongs to no element of the type: to one of another type or of none.
      swept.forEach(function (pid) { byProfile.get(pid).shared = true; });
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
          var read = { name: text(p[2]), description: text(p[3]), measure: text(p[5]), values: values && values.length ? values : null };
          // A kind the app's templates do not write (a list, a range, a table, a reference or a quantity) is named (P-110).
          if (p[4] && p[4].e && p[4].e !== 'P_SINGLEVALUE' && p[4].e !== 'P_ENUMERATEDVALUE') read.kind = p[4].e;
          return read;
        });
        var omitted = properties.length;
        properties = properties.filter(Boolean);
        omitted -= properties.length;
        out.push({ guid: text(a[0]), name: name, description: text(a[3]), templateType: a[4] && a[4].e ? a[4].e : null,
          applicable: (text(a[5]) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean), properties: properties });
        if (omitted) out[out.length - 1].omitted = omitted;
      }
      return { templates: out.sort(function (x, y) { return x.name < y.name ? -1 : x.name > y.name ? 1 : 0; }) };
    }

    /**
     * The model's structures for the Struktur view (data/model-structure, B-144), from one pass over the relationships: {schema,
     * nodes: {key: {c: class, n: name, g?: GlobalId, p?: PredefinedType, z?: a storey's elevation in metres, x?: 1 for a row of the
     * elements table, s?: 1 for the spatial structure, ref?: the STEP id a made-up node stands for}}, structures: {id: [[parent, child,
     * note?]]}, alone: {id: [the objects of that structure no relationship holds]}, typeParts: {type: [{id, n, c, t: its own type}]}, present: [{id, nodes, elements}]}. A key is a STEP id, or a string for a node IFC has no entity for: a property set's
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
      var classOf = prettyType;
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

      // The parts of a type (IFC's Type Element Aggregation) say where each occurrence has its parts: placeholders, that stand nowhere (P-2635).
      var held = new Set(); var typeParts = {};
      (function () {
        var under = new Map(); ['agg', 'nests'].forEach(function (g) { each(g, function (a) { var p = ref(a[4]); if (p !== null) under.set(p, (under.get(p) || []).concat(refsIn(a[5]))); }); });
        var hold = function (id) { if (held.has(id)) return; held.add(id); (under.get(id) || []).forEach(hold); };
        var TYPE = /^IFC(?!REL).*(TYPE|STYLE|TYPEOBJECT|TYPEPRODUCT)$/;
        under.forEach(function (list, p) { if (!TYPE.test(typeAt(p))) return; list.forEach(hold); typeParts[p] = list.map(function (id) { return { id: id, n: text(argsAt(id)[2]) || '', c: classOf(typeAt(id)), t: null }; }); });
        if (held.size) each('type', function (a) { var on = new Set(refsIn(a[4])); Object.keys(typeParts).forEach(function (t) { typeParts[t].forEach(function (x) { if (on.has(x.id)) x.t = ref(a[5]); }); }); });
      })();
      var S = {}; var seen = {}; var virtual = {};
      var edge = function (s, p, c, note) {
        if (p === null || p === undefined || c === null || c === undefined || p === c || held.has(p) || held.has(c)) return;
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
      var joined = {};
      each('ports', function (a) {
        var p1 = ref(a[4]); var p2 = ref(a[5]);
        if (p1 === null || p2 === null) return;
        joined[p1] = p2; joined[p2] = p1;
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
      each('type', function (a) { var t = ref(a[5]); var objs = refsIn(a[4]).filter(function (o) { return !held.has(o); }); objs.forEach(function (o) { edge('types', t, o); }); if (!objs.length) return; if (t !== null) occurrences[t] = (occurrences[t] || []).concat(objs); });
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

      // ---- what no relationship holds (P-510): an empty group, a type or a material nothing uses, a task without tasks ----
      var alone = {};
      var inTree = {};
      var isIn = function (sid, id) {
        if (!inTree[sid]) { inTree[sid] = new Set(); (S[sid] || []).forEach(function (ed) { for (var q = 0; q < 2; q++) { inTree[sid].add(ed[q]); if (virtual[ed[q]] && virtual[ed[q]].ref) inTree[sid].add(virtual[ed[q]].ref); } }); }
        return inTree[sid].has(id);
      };
      var MATERIALSET = /^IFCMATERIAL(LAYERSET|PROFILESET|CONSTITUENTSET|LIST)$/;
      var LONE = { IFCZONE: 'zones', IFCASSET: 'assets', IFCINVENTORY: 'assets', IFCGROUP: 'groups', IFCCONDITION: 'groups', IFCELECTRICALCIRCUIT: 'groups', IFCSTRUCTURALANALYSISMODEL: 'groups',
        IFCSTRUCTURALLOADGROUP: 'groups', IFCSTRUCTURALLOADCASE: 'groups', IFCSTRUCTURALRESULTGROUP: 'groups', IFCACTOR: 'organisation', IFCOCCUPANT: 'organisation', IFCMATERIAL: 'materials',
        IFCDOCUMENTINFORMATION: 'documents', IFCDOCUMENTREFERENCE: 'documents', IFCCLASSIFICATION: 'classification', IFCCLASSIFICATIONREFERENCE: 'classification',
        IFCLIBRARYINFORMATION: 'libraryReferences', IFCLIBRARYREFERENCE: 'libraryReferences', IFCAPPROVAL: 'approvals', IFCDISTRIBUTIONPORT: 'nesting', IFCGRID: 'spatial', IFCOPENINGELEMENT: 'openings' };
      var loneOf = f.typeNames.map(function (n) {
        return LONE[n] || (SYSTEMS[n] ? 'systems' : MATERIALSET.test(n) ? 'materials' : PROCESS.test(n) ? 'processes' : COST.test(n) ? 'costs' : RESOURCE.test(n) ? 'resources'
          : /^IFC(?!REL).*(TYPE|STYLE|TYPEOBJECT|TYPEPRODUCT)$/.test(n) ? 'types' : null);
      });
      var holderOf = function (n, id) {
        if (n === 'IFCDOCUMENTREFERENCE') return old ? infoOf[id] : ref(argsAt(id)[4]);
        if (n === 'IFCLIBRARYREFERENCE') return old ? infoOf[id] : ref(argsAt(id)[5]);
        return n === 'IFCCLASSIFICATIONREFERENCE' ? ref(argsAt(id)[3]) : null;
      };
      var lone = [];
      for (var lk = 0; lk < f.count; lk++) {
        var sid0 = loneOf[f.types[lk]];
        if (!sid0) continue;
        // A type is told from a type of a shape or a style of a surface by its GlobalId.
        if ((sid0 === 'types' || sid0 === 'resources') && !(f.b[f.starts[lk] + 1] === 39 && f.b[f.starts[lk] + 24] === 39)) continue;
        if (!isIn(sid0, f.ids[lk])) lone.push([sid0, f.ids[lk], f.typeNames[f.types[lk]]]);
      }
      lone.forEach(function (l) {
        var up = holderOf(l[2], l[1]);
        if (up !== null && up !== undefined) edge(l[0], up, l[1]);
        if (MATERIALSET.test(l[2])) materialsOf(l[1]).forEach(function (mat) {
          var key = 'm:' + l[1] + ':' + mat;
          if (!virtual[key]) virtual[key] = { c: 'IfcMaterial', n: text(argsAt(mat)[0]) || '', ref: mat };
          edge('materials', l[1], key);
        });
      });
      inTree = {};
      lone.forEach(function (l) { if (!isIn(l[0], l[1])) { (alone[l[0]] || (alone[l[0]] = [])).push(l[1]); if (!S[l[0]]) S[l[0]] = []; } });

      // ---- the nodes ----
      var rootedHere = rootedIndex(f); var L = projectUnits(f, rootedHere.of).factors.LENGTHUNIT || 1; var levelOf = storeyLevels(f, rootedHere);
      var predefinedOf = function (n, a) {
        var at = dataspatiumPredefinedPlace(n, old); var v = at < 0 ? null : a[at];
        return v && v.e && v.e !== 'NOTDEFINED' && !/^[TFU]$/.test(v.e) ? v.e : null;
      };
      var actorName = function (a) {
        var who = ref(a[5]); var wt = typeAt(who); var org = null;
        if (wt === 'IFCORGANIZATION') org = who; else if (wt === 'IFCPERSONANDORGANIZATION') org = ref(argsAt(who)[1]);
        return (org !== null && typeAt(org) === 'IFCORGANIZATION' ? text(argsAt(org)[1]) : null) || text(a[2]) || '';  // never a person's name
      };
      var nameOf = function (n, a) {
        switch (n) {
          case 'IFCCLASSIFICATION': return text(a[3]);
          case 'IFCCLASSIFICATIONREFERENCE': { var code = text(a[1]); var label = text(a[2]); return code && label && label !== code ? code + ' ' + label : code || label; }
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
        S[sid].concat((alone[sid] || []).map(function (id) { return [id]; })).forEach(function (ed) {
          for (var q = 0; q < ed.length && q < 2; q++) {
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
                  // A system's plain words beside its designation: LongName, before the PredefinedType in some classes and after it in others.
                  if (SYSTEMS[n] && n !== 'IFCSYSTEM') { var long = text(a[5]) || text(a[6]); if (long) rec.l = long; }
                  if (SPATIAL.test(n)) { rec.s = 1; var plain = text(a[7]); if (plain && plain !== rec.n) rec.l = plain; else if (plain) rec.same = 1; }  // LongName: "Sovrum" of room 2
                  if (n === 'IFCBUILDINGSTOREY') { var z = levelOf(kk, a); if (typeof z === 'number') rec.z = Math.round(z * L * 1e6) / 1e6; var said = text(a[3]); if (said) rec.d = said; }
                  // A port by where it is, in metres, and the one it is connected to: what tells it from the others (G368).
                  if (isPort(id)) { var where = placementFrame(f, a[5]); if (where) rec.at = where.origin.map(function (v) { return Math.round(v * L * 1e3) / 1e3; }); if (joined[id] !== undefined) rec.j = joined[id]; }
                  var hasPlace = a[5] && a[5].r !== undefined; var hasShape = a[6] && a[6].r !== undefined;
                  if (!ROOT_NOT_PRODUCT.test(n) && !NOT_ELEMENT[n] && (a[5] === null || hasPlace) && (a[6] === null || hasShape) && (hasPlace || hasShape || WHOLE.test(n))) { rec.x = 1; if (a[6] === null) rec.bare = 1; } // bare: no shape of its own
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
      return { schema: schema, nodes: nodes, structures: S, alone: alone, typeParts: typeParts, present: Object.keys(counts).map(function (sid) { return counts[sid]; }) };
    }

    /**
     * Where each product lies, for Jämför versioner (UL-124): by GlobalId its placement's origin in metres and its X and Z axes,
     * along its IfcLocalPlacement chain (placementMatrix), as [ox, oy, oz, xx, xy, xz, zx, zy, zz]. Products the reader cannot follow
     * are left out, and with `partsOnly` the spatial structure too (a site and its storeys lie at the origin in every model).
     */
    function placementsOf(f, partsOnly, only) {
      var rooted = rootedIndex(f);
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var out = {};
      rooted.byType.forEach(function (list, t) {
        if (ROOT_NOT_PRODUCT.test(f.typeNames[t]) || (partsOnly && (STRUCTURE.test(f.typeNames[t]) || ROOMS.test(f.typeNames[t]) || NOT_ELEMENT[f.typeNames[t]]))) return;
        for (var i = 0; i < list.length; i++) {
          if (only && !only[list[i]]) continue;
          var a = argsOf(f, list[i]);
          if (typeof a[0] !== 'string' || !a[5] || a[5].r === undefined) continue;
          var m = placementMatrix(f, a[5]);
          if (!m) continue;
          var r = function (v) { return Math.round(v * 1e6) / 1e6; };
          out[a[0]] = [r(m.o[0] * L), r(m.o[1] * L), r(m.o[2] * L), r(m.x[0]), r(m.x[1]), r(m.x[2]), r(m.z[0]), r(m.z[1]), r(m.z[2])];
        }
      });
      return out;
    }

    /**
     * How a model is set up, for the check between federated models (UL-124, F02 and F03): its map conversion, the first
     * IfcMapConversion with its IfcProjectedCRS (name, vertical datum, eastings, northings and height in metres by the map unit, the
     * X axis's turn in degrees and the Scale), or null; and the extent of its parts' placement origins in metres (the spatial structure,
     * the rooms, grids, annotations and openings left out), or null; and where its grid lines cross (gridOf), or null.
     */
    function setupOf(f) {
      var conversion = null;
      for (var k = 0; k < f.count && !conversion; k++) {
        var tn = f.typeNames[f.types[k]];
        if (tn !== 'IFCMAPCONVERSION' && tn !== 'IFCMAPCONVERSIONSCALED') continue;
        var a = argsOf(f, k);
        var crs = a[1] && a[1].r !== undefined && f.indexOf[a[1].r] >= 0 ? argsOf(f, f.indexOf[a[1].r]) : [];
        var unit = crs[6] && crs[6].r !== undefined ? unitInfo(f, crs[6].r) : null;
        var m = unit && unit.kind === 'LENGTHUNIT' && unit.factor ? unit.factor : 1;
        var n = function (v) { var x = plain(v); return typeof x === 'number' && isFinite(x) ? x : null; };
        var ax = n(a[5]); var ay = n(a[6]);
        conversion = { crs: typeof crs[0] === 'string' ? crs[0] : '', vertical: typeof crs[3] === 'string' ? crs[3] : '',
          eastings: n(a[2]) === null ? null : n(a[2]) * m, northings: n(a[3]) === null ? null : n(a[3]) * m, height: n(a[4]) === null ? null : n(a[4]) * m,
          rotation: ax === null && ay === null ? 0 : Math.atan2(ay || 0, ax === null ? 1 : ax) * 180 / Math.PI, scale: n(a[7]) === null ? 1 : n(a[7]) };
      }
      var places = placementsOf(f, true); var lo = null; var hi = null;
      Object.keys(places).forEach(function (g) {
        var o = places[g];
        if (!lo) { lo = o.slice(0, 3); hi = o.slice(0, 3); return; }
        for (var i = 0; i < 3; i++) { if (o[i] < lo[i]) lo[i] = o[i]; if (o[i] > hi[i]) hi[i] = o[i]; }
      });
      return { map: conversion, extent: lo ? { min: lo, max: hi } : null, grid: gridOf(f) };
    }

    /**
     * Where a model's grid lines cross (UL-124, F05): by 'U tag/V tag' the crossing of each IfcGrid's U and V axes, drawn as
     * polylines, circles or arcs of circles (a radial grid) in the grid's plane, in metres in the world; null without a grid that gives
     * one. Two lines cross wherever they meet, drawn out if need be; a circle or an arc only where both axes run, and only when that is
     * in one place, since a tag pair that meets twice does not tell which of the two is meant. Two grids with a tag pair in common keep
     * the first's.
     */
    function gridOf(f) {
      var rooted = rootedIndex(f);
      var units = projectUnits(f, rooted.of);
      var L = units.factors.LENGTHUNIT || 1;
      var TURN = 2 * Math.PI;
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      var out = {}; var any = false;
      var pairAt = function (v) { var j = at(v); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? c.map(function (x) { return Number(x) || 0; }) : null; };
      /** An IfcCircle, or an IfcTrimmedCurve of one, in the grid's plane: its centre, radius, start angle and turn from it counter-clockwise; null for another curve. */
      var arcAt = function (curve) {
        var a = argsOf(f, curve); var trims = null; var sense = true; var master = '';
        if (f.typeNames[f.types[curve]] === 'IFCTRIMMEDCURVE') {
          trims = [a[1], a[2]]; sense = !(a[3] && a[3].e === 'F'); master = a[4] && a[4].e ? a[4].e : '';
          curve = at(a[0]);
          if (curve < 0) return null;
          a = argsOf(f, curve);
        }
        var place = f.typeNames[f.types[curve]] === 'IFCCIRCLE' ? at(a[0]) : -1; var radius = plain(a[1]);
        if (place < 0 || !(radius > 0)) return null;
        var solid = f.typeNames[f.types[place]] === 'IFCAXIS2PLACEMENT3D'; var pa = argsOf(f, place);
        var c = pairAt(pa[0]) || [0, 0]; var axis = solid ? pairAt(pa[1]) : null; var dir = pairAt(pa[solid ? 2 : 1]);
        if (axis && (Math.abs(axis[0]) > 1e-9 || Math.abs(axis[1]) > 1e-9)) return null;
        var flip = axis && axis[2] < 0 ? -1 : 1; var turn = dir && (dir[0] || dir[1]) ? Math.atan2(dir[1], dir[0]) : 0;
        if (!trims) return { c: c, r: radius, from: 0, sweep: TURN };
        var ends = trims.map(function (list) {
          var byParam = null; var byPoint = null;
          (Array.isArray(list) ? list : []).forEach(function (x) {
            if (x && x.r !== undefined) { var p = pairAt(x); if (p) byPoint = Math.atan2(p[1] - c[1], p[0] - c[0]); } else { var u = plain(x); if (typeof u === 'number') byParam = turn + flip * u * units.angle; }
          });
          return master === 'CARTESIAN' ? (byPoint !== null ? byPoint : byParam) : (byParam !== null ? byParam : byPoint);
        });
        if (ends[0] === null || ends[1] === null) return null;
        if (sense !== (flip > 0)) ends.reverse();
        var sweep = (((ends[1] - ends[0]) % TURN) + TURN) % TURN;
        return { c: c, r: radius, from: ends[0], sweep: sweep < 1e-9 ? TURN : sweep };
      };
      var onArc = function (arc, p) {
        var d = (((Math.atan2(p[1] - arc.c[1], p[0] - arc.c[0]) - arc.from) % TURN) + TURN) % TURN;
        return d <= arc.sweep + 1e-6 || d >= TURN - 1e-6;
      };
      /** Where two axes cross, or null (see above). */
      var crossing = function (u, v) {
        if (!u.arc && !v.arc) {
          var dx1 = u.q[0] - u.p[0]; var dy1 = u.q[1] - u.p[1]; var dx2 = v.q[0] - v.p[0]; var dy2 = v.q[1] - v.p[1];
          var den = dx1 * dy2 - dy1 * dx2;
          if (Math.abs(den) < 1e-12) return null;
          var s0 = ((v.p[0] - u.p[0]) * dy2 - (v.p[1] - u.p[1]) * dx2) / den;
          return [u.p[0] + s0 * dx1, u.p[1] + s0 * dy1];
        }
        var met = []; var arc = u.arc || v.arc; var h;
        if (u.arc && v.arc) {
          var ex = v.arc.c[0] - arc.c[0]; var ey = v.arc.c[1] - arc.c[1]; var d = Math.hypot(ex, ey);
          if (d < 1e-9 * arc.r) return null;
          var along = (d * d + arc.r * arc.r - v.arc.r * v.arc.r) / (2 * d);
          h = arc.r * arc.r - along * along;
          if (h < 0) return null;
          h = Math.sqrt(h);
          [h, -h].forEach(function (k) { met.push([arc.c[0] + (along * ex - k * ey) / d, arc.c[1] + (along * ey + k * ex) / d]); });
          met = met.filter(function (p) { return onArc(v.arc, p); });
        } else {
          var line = u.arc ? v : u; var lx = line.q[0] - line.p[0]; var ly = line.q[1] - line.p[1]; var len = Math.hypot(lx, ly);
          if (!len) return null;
          var foot = ((arc.c[0] - line.p[0]) * lx + (arc.c[1] - line.p[1]) * ly) / len;
          h = arc.r * arc.r - Math.pow(((arc.c[0] - line.p[0]) * ly - (arc.c[1] - line.p[1]) * lx) / len, 2);
          if (h < 0) return null;
          h = Math.sqrt(h);
          [foot - h, foot + h].forEach(function (k) { if (k >= -1e-6 * arc.r && k <= len + 1e-6 * arc.r) met.push([line.p[0] + k * lx / len, line.p[1] + k * ly / len]); });
        }
        met = met.filter(function (p, i) { return onArc(arc, p) && !(i && Math.hypot(p[0] - met[0][0], p[1] - met[0][1]) < 1e-6 * arc.r); });
        return met.length === 1 ? met[0] : null;
      };
      var axesOf = function (list) {
        var axes = [];
        (Array.isArray(list) ? list : []).forEach(function (v) {
          var k = at(v); if (k < 0) return;
          var a = argsOf(f, k); var tag = typeof a[0] === 'string' ? a[0].trim() : ''; var curve = at(a[1]);
          if (!tag || curve < 0) return;
          if (f.typeNames[f.types[curve]] !== 'IFCPOLYLINE') { var arc = arcAt(curve); if (arc) axes.push({ tag: tag, arc: arc }); return; }
          var pts = (argsOf(f, curve)[0] || []).map(function (p) { var j = at(p); var c = j >= 0 ? argsOf(f, j)[0] : null; return Array.isArray(c) ? [Number(c[0]) || 0, Number(c[1]) || 0] : null; }).filter(Boolean);
          if (pts.length >= 2) axes.push({ tag: tag, p: pts[0], q: pts[pts.length - 1] });
        });
        return axes;
      };
      rooted.of('IFCGRID').forEach(function (g) {
        var a = argsOf(f, g);
        var m = placementMatrix(f, a[5]);
        if (!m) return;
        var us = axesOf(a[7]); var vs = axesOf(a[8]);
        us.forEach(function (u) {
          vs.forEach(function (v) {
            var p = crossing(u, v);
            if (!p) return;
            var x = p[0]; var y = p[1];
            var key = u.tag + '/' + v.tag;
            if (out[key]) return;
            var w = [m.o[0] + m.x[0] * x + m.y[0] * y, m.o[1] + m.x[1] * x + m.y[1] * y, m.o[2] + m.x[2] * x + m.y[2] * y];
            out[key] = w.map(function (c) { return Math.round(c * L * 1e6) / 1e6; });
            any = true;
          });
        });
      });
      return any ? out : null;
    }

    /**
     * The model's health (UL-124, the checks H01–H15 of bim-skills' model health as the app reads them, without geometry): per check
     * its count, at most 20 examples {id, guid, typ, namn, detail}, the STEP ids of at most 5 000 (`ids`) with the GlobalId and the detail of each beside them (`said`), and `level` 'info' where a finding only informs. The parts are
     * the products with a placement or a form, the spatial structure, the rooms, openings, ports, grids, annotations and structural
     * analysis left aside. H05 (the same part twice) reads the same class at the same place, to 10 mm and a thousandth of a turn,
     * with the same form, which a hash over the representation and all it refers to tells; H13 (a form that gives nothing) reads a
     * representation without items. H11 (the schema) is the schema check's, and not tried here.
     * @returns {{schema: string, unit: string, parts: number, checks: Record<string, {count: number, examples: any[], ids: number[], level?: string, form?: string}>}}
     *   form: the schema's own form of the check, whose words then differ (H02 in IFC2X3)
     */
    function healthOf(f) {
      var rooted = rootedIndex(f);
      var schema = headerFacts(f).schema;
      var MAX = 20;
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      var tn = function (k) { return f.typeNames[f.types[k]]; };
      var refs = function (v) { var out = []; (Array.isArray(v) ? v : []).forEach(function (x) { var k = at(x); if (k >= 0) out.push(k); }); return out; };
      var checks = {};
      ['H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'H07', 'H08', 'H09', 'H10', 'H12', 'H13', 'H14', 'H15', 'H16'].forEach(function (id) { checks[id] = { count: 0, examples: [], ids: [], said: [] }; });
      var args = new Map();
      var argsAt = function (k) { var a = args.get(k); if (!a) { a = argsOf(f, k); args.set(k, a); } return a; };
      var sideOf = function (k, detail) {
        var a = argsAt(k);
        var o = { id: f.ids[k], guid: typeof a[0] === 'string' ? a[0] : '', typ: prettyType(tn(k)), namn: typeof a[2] === 'string' ? a[2] : '' };
        if (detail) o.detail = detail;
        return o;
      };
      var put = function (id, k, detail) { var c = checks[id]; c.count++; if (k !== null && c.ids.length < 5000) { c.ids.push(f.ids[k]); c.said.push([sideOf(k).guid, detail || '']); } if (c.examples.length < MAX) c.examples.push(k === null ? { id: null, guid: '', typ: '', namn: '', detail: detail || '' } : sideOf(k, detail)); };

      // H01: the IfcProject's length unit.
      var project = rooted.of('IFCPROJECT')[0];
      var length = null;
      if (project !== undefined) {
        var assign = at(argsAt(project)[8]);
        if (assign >= 0) refs(argsOf(f, assign)[0]).forEach(function (u) { var info = unitInfo(f, f.ids[u]); if (info && info.kind === 'LENGTHUNIT' && !length) length = info.label; });
      }
      if (!length) put('H01', project === undefined ? null : project, project === undefined ? 'IfcProject' : '');
      var L = projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;

      // H02: a map conversion or rigid operation to a projected CRS, in IFC2X3, which has neither, bSI's property set
      // ePSet_MapConversion; else the site's latitude and longitude, not both 0.
      var mapped = false;
      for (var k = 0; k < f.count && !mapped; k++) {
        var n0 = tn(k);
        if (n0 === 'IFCMAPCONVERSION' || n0 === 'IFCMAPCONVERSIONSCALED') mapped = true;
        else if (n0 === 'IFCRIGIDOPERATION') { var target = at(argsOf(f, k)[1]); if (target >= 0 && tn(target) === 'IFCPROJECTEDCRS') mapped = true; }
      }
      if (!mapped && /^IFC2X/i.test(schema)) {
        checks.H02.form = 'ifc2x3';
        mapped = rooted.of('IFCPROPERTYSET').some(function (k) { var a = argsOf(f, k); return String(a[2] || '').toLowerCase() === 'epset_mapconversion' && refs(a[4]).length > 0; });
      }
      var sites = rooted.of('IFCSITE');
      if (!mapped) {
        var angle = function (v) { var p = plain(v); return Array.isArray(p) ? p.reduce(function (s, x, i) { return s + (Number(x) || 0) / [1, 60, 3600, 3600e6][i]; }, 0) : null; };
        var site = sites[0];
        var lat = site === undefined ? null : angle(argsAt(site)[9]); var lon = site === undefined ? null : angle(argsAt(site)[10]);
        if (lat !== null && lon !== null && (lat || lon)) { checks.H02.level = 'info'; put('H02', site, (Math.round(lat * 1e6) / 1e6) + ', ' + (Math.round(lon * 1e6) / 1e6)); }
        else put('H02', site === undefined ? null : site, lat === null || lon === null ? '' : '0, 0');
      }

      // H03: a GlobalId more than once among the rooted entities.
      var seen = new Map();
      rooted.byType.forEach(function (list) {
        list.forEach(function (k2) { var g = guidAt(f, k2); if (!g) return; if (seen.has(g)) put('H03', k2, g); else seen.set(g, k2); });
      });

      // The parts, and the relationships that place them.
      var NOT_PART = /^IFC(STRUCTURAL|TASK|COST|WORK|PROCEDURE|EVENT|PROCESS|CONTROL|ACTION|PERMIT|PROJECTORDER|SCHEDULE|TIMESERIES|INVENTORY|PERFORMANCE|ORDER|GROUP|SYSTEM|ZONE|ASSET|BUILDINGSYSTEM|DISTRIBUTIONSYSTEM|DISTRIBUTIONCIRCUIT|OCCUPANT|RESOURCE|LABOR|CREW|CONSTRUCTION|SUBCONTRACT|CONDITION)/;
      var PLACEMENT = /^IFC(LOCAL|GRID|LINEAR)PLACEMENT$/;
      var parts = []; var storeys = rooted.of('IFCBUILDINGSTOREY'); var typeParts = typePartsOf(f, rooted);
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (!isProductName(name) || STRUCTURE.test(name) || ROOMS.test(name) || NOT_PART.test(name)) return;
        list.forEach(function (k2) {
          if (typeParts.has(k2)) return;
          var a = argsAt(k2);
          if (a.length < 7) return;
          var place = a[5] === null ? -2 : at(a[5]); var shape = a[6] === null ? -2 : at(a[6]);
          if ((place === -1 || (place >= 0 && !PLACEMENT.test(tn(place)))) || (shape === -1 || (shape >= 0 && tn(shape) !== 'IFCPRODUCTDEFINITIONSHAPE'))) return;
          parts.push(k2);
        });
      });
      var contained = new Set(); var parent = new Map(); var typed = new Set(); var filled = new Map(); var voids = new Map(); var holds = new Set();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') list.forEach(function (k2) { var a = argsAt(k2); refs(a[4]).forEach(function (e) { contained.add(e); }); var s = at(a[5]); if (s >= 0) holds.add(s); });
        else if (name === 'IFCRELAGGREGATES' || name === 'IFCRELNESTS') list.forEach(function (k2) { var a = argsAt(k2); var from = at(a[4]); if (from < 0) return; var kids = refs(a[5]); if (kids.length) holds.add(from); kids.forEach(function (e) { if (!parent.has(e)) parent.set(e, from); }); });
        else if (name === 'IFCRELDEFINESBYTYPE') list.forEach(function (k2) { refs(argsAt(k2)[4]).forEach(function (e) { typed.add(e); }); });
        else if (name === 'IFCRELFILLSELEMENT') list.forEach(function (k2) { var a = argsAt(k2); var o = at(a[4]); var e = at(a[5]); if (o >= 0 && e >= 0) filled.set(e, o); });
        else if (name === 'IFCRELVOIDSELEMENT') list.forEach(function (k2) { var a = argsAt(k2); var h = at(a[4]); var o = at(a[5]); if (o >= 0 && h >= 0) voids.set(o, h); });
      });
      var placed = new Map();
      var inStructure = function (k2) {
        for (var depth = 0; k2 >= 0 && depth < 64; depth++) {
          if (placed.has(k2)) return placed.get(k2);
          var name = tn(k2);
          if (contained.has(k2) || STRUCTURE.test(name) || ROOMS.test(name)) return true;
          var up = parent.has(k2) ? parent.get(k2) : (filled.has(k2) && voids.has(filled.get(k2)) ? voids.get(filled.get(k2)) : -1);
          k2 = up;
        }
        return false;
      };

      var groups = new Map();
      parts.forEach(function (k2) {
        var a = argsAt(k2); var name = tn(k2);
        var inside = inStructure(k2); placed.set(k2, inside);
        if (!inside) put('H04', k2);
        if (!typed.has(k2)) put('H07', k2);
        if (name === 'IFCBUILDINGELEMENTPROXY' || name === 'IFCPROXY') put('H08', k2);
        if (typeof a[2] !== 'string' || !a[2].trim()) put('H09', k2);
        // A whole made of parts (an assembly, a stair of flights) has its form in them.
        if (a[6] === null) { if (!holds.has(k2)) put('H06', k2); } else {
          var reps = refs(argsOf(f, at(a[6]))[2]);
          var items = reps.some(function (r) { return refs(argsOf(f, r)[3]).length > 0; });
          if (!items) put('H13', k2);
        }
        var m = a[5] === null ? null : placementMatrix(f, a[5]);
        if (!m) return;
        var o = [m.o[0] * L, m.o[1] * L, m.o[2] * L];
        var far = Math.hypot(o[0], o[1], o[2]);
        if (far > 10000) put('H12', k2, Math.round(far / 100) / 10 + ' km');
        if (a[6] === null) return;
        var key = name + '|' + o.map(function (v) { return Math.round(v * 100); }).join(',') + '|' + m.x.concat(m.z).map(function (v) { return Math.round(v * 1000); }).join(',');
        var g = groups.get(key); if (!g) { g = []; groups.set(key, g); } g.push(k2);
      });

      // H05: the same class at the same place with the same form.
      var memo = new Map();
      var hashOf = function (k2, depth) {
        if (memo.has(k2)) return memo.get(k2);
        memo.set(k2, 0);
        var b = f.b; var end = f.ends[k2]; var h = (2166136261 ^ f.types[k2]) >>> 0;
        for (var p = f.starts[k2]; p < end; p++) {
          var c = b[p];
          if (c === 39) { h = Math.imul(h ^ c, 16777619); for (p++; p < end; p++) { c = b[p]; h = Math.imul(h ^ c, 16777619); if (c === 39) { if (b[p + 1] === 39) { p++; continue; } break; } } continue; }
          if (c === 35) {
            var id = 0; var q = p + 1;
            while (q < end && (c = b[q]) >= 48 && c <= 57) { id = id * 10 + c - 48; q++; }
            p = q - 1;
            var j = f.indexOf[id];
            h = Math.imul(h ^ (j !== undefined && j >= 0 && depth < 48 ? hashOf(j, depth + 1) : id), 16777619);
            continue;
          }
          h = Math.imul(h ^ c, 16777619);
        }
        h = h >>> 0; memo.set(k2, h); return h;
      };
      groups.forEach(function (list) {
        if (list.length < 2) return;
        var byShape = new Map();
        list.forEach(function (k2) {
          var s = hashOf(at(argsAt(k2)[6]), 0);
          if (byShape.has(s)) put('H05', k2, guidAt(f, byShape.get(s)) || ('#' + f.ids[byShape.get(s)]));
          else byShape.set(s, k2);
        });
      });

      // H10: a storey that holds nothing; H14: per building, storeys of one name, of one height to 10 mm, or without a height.
      storeys.forEach(function (s) { if (!holds.has(s)) { checks.H10.level = 'info'; put('H10', s); } });
      var byBuilding = new Map();
      storeys.forEach(function (s) { var b = parent.has(s) ? parent.get(s) : -1; var l = byBuilding.get(b); if (!l) { l = []; byBuilding.set(b, l); } l.push(s); });
      var deprecated = /^IFC4X3/i.test(schema); var levelOf = storeyLevels(f, rooted);
      byBuilding.forEach(function (list) {
        var names = new Map(); var heights = [];
        list.forEach(function (s) {
          var a = argsAt(s);
          var nm = typeof a[2] === 'string' ? a[2].trim().toLowerCase() : '';
          if (nm) { if (names.has(nm)) put('H14', s, 'name'); else names.set(nm, s); }
          var z = typeof a[9] === 'number' ? a[9] : (deprecated ? levelOf(s, a) : null);
          if (z === null) put('H14', s, 'height');
          else heights.push([z * L, s]);
        });
        heights.sort(function (x, y) { return x[0] - y[0]; });
        for (var i = 1; i < heights.length; i++) if (heights[i][0] - heights[i - 1][0] < 0.01) put('H14', heights[i][1], 'level');
      });

      // H15: a site, a building (or IFC4.3's facility) and the model context's true north.
      var facility = ['IFCBUILDING', 'IFCFACILITY', 'IFCBRIDGE', 'IFCROAD', 'IFCRAILWAY', 'IFCMARINEFACILITY'].some(function (n) { return rooted.of(n).length > 0; });
      var north = false;
      for (var c2 = 0; c2 < f.count && !north; c2++) if (tn(c2) === 'IFCGEOMETRICREPRESENTATIONCONTEXT') { var ca = argsOf(f, c2); if (at(ca[5]) >= 0) north = true; }
      if (!sites.length) put('H15', null, 'IfcSite');
      if (!facility) put('H15', null, 'IfcBuilding');
      if (sites.length && facility && !north) { checks.H15.level = 'info'; put('H15', null, 'TrueNorth'); }
      if (isCut(f)) put('H16', null, '');
      // A new model with nothing in it yet has no place to be wrong at: it is told, not graded.
      if (checks.H02.count && !parts.length && !rooted.of('IFCSPACE').length) checks.H02.level = 'info';
      return { schema: schema, unit: length || '', parts: parts.length, checks: checks };
    }

    /**
     * What a writer needs to add entities to a file: its schema, the highest STEP id it has had (its guards' too), the IfcProject's
     * STEP id and the STEP ids of the given GlobalIds (only the entities whose first attribute is one of them; the rest unparsed), and
     * the site a control plan's property goes on (landOf): the file's only IfcSite, null when the model says the property itself.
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
      return { schema: schema.toUpperCase(), maxId: Math.max(f.indexOf.length - 1, guardsOf(f).high), project: project, found: found, site: landOf(f).free };
    }

    /**
     * The property designation of a file (Pset_LandRegistration.LandID on an IfcSite, else its older LandTitleNumber): `id` what it
     * says ('' when nothing), `sets` the relationships that came with a control plan (their Name is ControlPlan; the entity numbers
     * of the relationship, the set and its values), `free` the STEP id of the file's only site when no other set says it.
     */
    function landOf(f) {
      var type = {}; f.typeNames.forEach(function (n, i) { type[n] = i; });
      var kOf = function (v) { var id = v && v.r !== undefined ? v.r : null; var k = id === null || id >= f.indexOf.length ? -1 : f.indexOf[id]; return k === undefined ? -1 : k; };
      var sites = []; var rels = [];
      for (var k = 0; k < f.count; k++) {
        if (f.types[k] === type.IFCSITE) sites.push(k);
        else if (f.types[k] === type.IFCRELDEFINESBYPROPERTIES) rels.push(k);
      }
      var out = { id: '', sets: [], free: null }; var taken = false;
      if (!sites.length) return out;
      var of = new Set(sites); var said = ''; var older = '';
      rels.forEach(function (r) {
        var a = argsOf(f, r);
        if (!Array.isArray(a[4]) || !a[4].some(function (x) { return of.has(kOf(x)); })) return;
        var set = kOf(a[5]);
        if (set < 0 || f.types[set] !== type.IFCPROPERTYSET) return;
        var s = argsOf(f, set);
        if (s[2] !== 'Pset_LandRegistration') return;
        var props = (Array.isArray(s[4]) ? s[4] : []).map(kOf).filter(function (p) { return p >= 0; }); var id = '';
        props.forEach(function (p) { var v = argsOf(f, p); if (v[0] === 'LandID' && v[2]) id = String(v[2].v !== undefined ? v[2].v : v[2]); });
        if (a[2] === 'ControlPlan') { out.sets.push({ rel: r, set: set, props: props }); out.id = out.id || id; } else { taken = true; said = said || id; }
      });
      sites.forEach(function (s) { var v = argsOf(f, s)[12]; if (typeof v === 'string') older = older || v; });
      out.id = out.id || said || older;
      if (sites.length === 1 && !taken) out.free = f.ids[sites[0]];
      return out;
    }

    /**
     * A control plan in a file, in IFC's own terms (io/exporters/control-plan-ifc reads it into the app's): the IfcWorkPlan with the
     * given GlobalId, else the first whose ObjectType is ControlPlan; its IfcPermit, the actors assigned to it, its property sets,
     * its objectives, the property (landOf), and the tasks its schedules control with what is nested in them, each with its time,
     * elements, material resources, actor, classifications, documents, property and quantity sets, approvals (with their metrics and
     * documents) and objectives (with their metrics).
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
        return { person: { identification: a[0] || '', family: a[1] || '', given: a[2] || '', phones: phones.filter(Boolean), emails: emails.filter(Boolean),
          roles: refs(a[6]).filter(function (x) { return typeAt(x) === 'IFCACTORROLE'; }).map(function (x) { return roleAt(x); }) }, organization: null };
      };
      var roleAt = function (k) { mine(k); var a = args(k); return { role: a[0] && a[0].e ? a[0].e : '', userDefined: a[1] || '', description: a[2] || '' }; };
      var roleOf = function (v) { var k = kOf(v); return typeAt(k) === 'IFCACTORROLE' ? roleAt(k) : null; };
      var actorOf = function (k) { if (typeAt(k) !== 'IFCACTOR') return null; mine(k); var a = args(k); return { guid: a[0], name: a[2] || '', party: partyOf(kOf(a[5])), sets: setsOf(k), documents: documentsOf(k) }; };
      var documentOf = function (k) {
        if (typeAt(k) !== 'IFCDOCUMENTREFERENCE') return null;
        var a = args(k); var i = kOf(a[4]); var info = null;
        mine(k);
        if (typeAt(i) === 'IFCDOCUMENTINFORMATION') { mine(i); documents.from(i).forEach(function (r) { if (r.a[2] === 'ControlPlan') mine(r.rel); }); var b = args(i); info = { identification: b[0] || '', name: b[1] || '', description: b[2] || '', lastRevision: date(b[11]), validFrom: date(b[13]), format: b[12] || '' }; }
        return { location: a[0] || '', identification: a[1] || '', name: a[2] || '', description: a[3] || '', info: info };
      };
      var documentsOf = function (k) {
        var out = [];
        documents.of(k).forEach(function (r) { var d = documentOf(r.to); if (d) { shared(r, refs(r.a[4])); d.rel = r.a[2] || ''; out.push(d); } });
        return out;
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
        return { name: a[0] || '', description: a[1] || '', grade: a[2] && a[2].e ? a[2].e : '', source: a[3] || '', qualifier: a[9] && a[9].e ? a[9].e : '', created: date(a[5]), userGrade: a[6] || '', metrics: metrics };
      };
      var guidOf = function (k) { return k >= 0 ? args(k)[0] : null; };
      var p = args(mine(plan));
      declares.of(plan).forEach(function (r) { shared(r, refs(r.a[5])); });
      // A start that is the time the plan was written says that none was given (io/exporters/control-plan-ifc).
      var out = { guid: p[0], name: p[2] || '', start: text(p[11]) && text(p[11]) === text(p[6]) ? '' : date(p[11]), finish: date(p[12]), sets: setsOf(plan), permit: null, approvals: [], organisation: [], objectives: [], land: '', tasks: [], events: [] };
      // The property, and the set that came with the plan.
      var land = landOf(f); out.land = land.id;
      land.sets.forEach(function (s) { mine(s.rel); mine(s.set); s.props.forEach(mine); });
      // The plan's own objectives: the risk assessment per property requirement.
      objectives.of(plan).forEach(function (r) { var o = objectiveOf(r.to); if (o) { shared(r, refs(r.a[4])); out.objectives.push(o); } });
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
        var timed = typeAt(tt) === 'IFCTASKTIME' || typeAt(tt) === 'IFCTASKTIMERECURRING';  // one that comes back has the same attributes, and its pattern last
        if (timed) { mine(tt); if (args(tt)[20]) mine(kOf(args(tt)[20])); }
        var task = { guid: a[0], name: a[2] || '', description: a[3] || '', objectType: a[4] || '', identification: a[5] || '', longDescription: a[6] || '', status: a[7] || '', workMethod: a[8] || '',
          milestone: valueOf(a[9]) === true, predefined: a[12] && a[12].e ? a[12].e : '', finish: timed ? date(args(tt)[6]) : '', parent: parent, nested: false,
          elements: [], resources: [], actor: null, classifications: [], documents: documentsOf(k), sets: setsOf(k), approvals: [], objectives: [] };
        process.from(k).forEach(function (r) { mine(r.rel); r.related.forEach(function (e) {
          if (typeAt(e) !== 'IFCCONSTRUCTIONMATERIALRESOURCE') { var g = guidOf(e); if (g) task.elements.push(g); return; }
          // A material the task handles (the planned mass of waste): the resource and its base quantity.
          var ra = args(mine(e)); var q = kOf(ra[9]); var qa = q >= 0 ? args(mine(q)) : [];
          mine(kOf(qa[2]));
          task.resources.push({ name: ra[2] || '', objectType: ra[4] || '', identification: ra[5] || '', quantity: q >= 0 ? valueOf(qa[3]) : null });
        }); });
        actors.of(k).forEach(function (r) { shared(r, refs(r.a[4])); if (!task.actor) task.actor = { name: r.a[2] || '', description: r.a[3], actor: actorOf(r.to), role: roleOf(r.a[7]) }; else { actorOf(r.to); roleOf(r.a[7]); } });
        classes.of(k).forEach(function (r) {
          if (typeAt(r.to) !== 'IFCCLASSIFICATIONREFERENCE') return;
          shared(r, refs(r.a[4])); mine(r.to);
          var c = args(r.to); var s = kOf(c[3]);
          if (typeAt(s) === 'IFCCLASSIFICATION') mine(s);
          task.classifications.push({ identification: c[1] || '', name: c[2] || '', source: typeAt(s) === 'IFCCLASSIFICATION' ? args(s)[3] || '' : '' });
        });
        approvals.of(k).forEach(function (r) { if (typeAt(r.to) === 'IFCAPPROVAL') { shared(r, refs(r.a[4])); task.approvals.push(approvalOf(r.to)); } });
        objectives.of(k).forEach(function (r) { var o = objectiveOf(r.to); if (o) { shared(r, refs(r.a[4])); task.objectives.push(o); } });
        out.tasks.push(task);
        nests.from(k).forEach(function (r) { mine(r.rel); r.related.forEach(function (x) { task.nested = true; walk(x, a[0]); }); });
      };
      schedules.forEach(function (s) { control.from(s).forEach(function (r) { mine(r.rel); r.related.forEach(function (x) {
        if (typeAt(x) !== 'IFCEVENT') { walk(x, null); return; }
        // What happens on a day (the technical consultation): the event with the day it is set for.
        var a = args(mine(x)); var et = kOf(a[10]); var timed = typeAt(et) === 'IFCEVENTTIME';
        if (timed) mine(et);
        out.events.push({ guid: a[0], name: a[2] || '', objectType: a[4] || '', scheduled: timed ? date(args(et)[6]) : '', actual: timed ? date(args(et)[3]) : '' });
      }); }); });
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
    /** JSON text as IFC-DB writes it (Python's): a space after a comma and a colon. */
    function jsonOf(v) {
      if (Array.isArray(v)) return '[' + v.map(jsonOf).join(', ') + ']';
      if (v && typeof v === 'object') return '{' + Object.keys(v).map(function (key) { return JSON.stringify(key) + ': ' + jsonOf(v[key]); }).join(', ') + '}';
      return JSON.stringify(v === undefined ? null : v);
    }
    /** A value that no list of one kind holds, in IFC-DB's tagged form: a typed value {t, v: [...]}, an enumeration {e}, a reference as `refOf` gives it. */
    function taggedOf(v, refOf) {
      if (v === null || v === undefined) return null;
      if (Array.isArray(v)) return v.map(function (x) { return taggedOf(x, refOf); });
      if (typeof v !== 'object') return v;
      if (v.r !== undefined) return refOf(v.r);
      if (v.e !== undefined) return { e: v.e };
      if (v.t !== undefined) return { t: v.t, v: [taggedOf(v.v, refOf)] };
      return null;
    }
    /** Whether a list holds nothing but references, also in its lists. */
    function onlyRefs(v) { return Array.isArray(v) ? v.every(onlyRefs) : !!v && typeof v === 'object' && v.r !== undefined; }
    /** A literal as the graph keeps it: {value, type?} (a typed value carries its type); a list of plain values stays a list, a list of lists JSON text. */
    function graphLiteral(v) {
      if (v === null || v === undefined) return null;
      if (Array.isArray(v)) {
        var items = v.map(graphLiteral);
        if (items.every(function (x) { return x && !x.type && !x.json && !Array.isArray(x.value); })) return { value: items.map(function (x) { return x.value; }) };
        var rows = function (x) { return Array.isArray(x) ? x.every(rows) : typeof x === 'number'; };
        if (rows(v)) return { value: jsonOf(v), json: true };
        return { value: jsonOf(taggedOf(v, function () { return null; })), json: true, tagged: true };
      }
      if (typeof v !== 'object') return { value: v };
      if (v.r !== undefined) return null;
      if (v.e !== undefined) return { value: v.e === 'T' ? true : v.e === 'F' ? false : v.e === 'U' ? 'UNKNOWN' : v.e };
      if (v.t !== undefined) {
        var inner = v.v;
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) { var said = graphLiteral(inner); inner = said && !said.type ? said.value : null; }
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
      // A storey's height in metres, from its Elevation or else its placement, as IFC-DB gives it; none in a file that names no length unit.
      var units = projectUnits(f, rootedIndex(f).of); var toMetres = units.factors.LENGTHUNIT;
      var heightOf = function (args) {
        if (!units.given.LENGTHUNIT) return null;
        if (typeof args[9] === 'number') return { m: args[9] * toMetres, from: 'attribute' };
        var frame = placementFrame(f, args[5]);
        return frame ? { m: frame.origin[2] * toMetres, from: 'placement' } : null;
      };
      var nodeId = function (x) { return modelId + ':' + x; };
      var typeParts = typePartsOf(f, rootedIndex(f));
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
            // The owner histories stay out of the edges, but which one it is stays with the record.
            if (attr === 'OwnerHistory' && cls.name !== 'IfcProject') { props[attr + '__step'] = refs[0].ref; continue; }
            var flat = !Array.isArray(v) || !v.some(Array.isArray); var natural = onlyRefs(v);
            var link = function (ref, position) { edges.push({ source: nodeId(sid), target: nodeId(ref), type: snakeOf(attr), props: { position: position } }); forward.push([i, a, ref]); };
            if (natural && refs.every(function (x) { return keptId(x.ref); })) refs.forEach(function (x) { link(x.ref, x.position); });
            else if (natural && flat && !refs.some(function (x) { return keptId(x.ref); })) props[attr + '__step'] = Array.isArray(v) ? refs.map(function (x) { return x.ref; }) : refs[0].ref;
            else {
              // References among other values, or some of them left out: the whole list as IFC-DB tags it, an edge numbered {r}, a record left out {d}.
              var nth = 0;
              props[attr] = jsonOf(taggedOf(v, function (ref) { if (!keptId(ref)) return { d: ref }; link(ref, nth); return { r: nth++ }; }));
              props[attr + '__type'] = '$json';
            }
            continue;
          }
          var lit = graphLiteral(v);
          if (!lit || lit.value === null || lit.value === undefined) continue;
          props[attr] = lit.value;
          if (lit.type) props[attr + '__type'] = lit.type;
          if (lit.tagged) props[attr + '__type'] = '$json';
        }
        // A part of a type is a record like the others but no building element: the type's name tells it apart (P-2637).
        if (typeParts.has(i)) { var its = typeParts.get(i); var called = argsOf(f, its)[2]; props.part_of_type = typeof called === 'string' && called ? called : '#' + f.ids[its]; }
        var height = cls.name === 'IfcBuildingStorey' ? heightOf(args) : null;
        if (height) { props.elevation_m = height.m; props.elevation_source = height.from; }
        nodes.push({ id: nodeId(sid), labels: ['Entity', cls.name].concat(cls.up), props: props });
        if (++done % 20000 === 0) report({ phase: 'graph', done: done, total: total });
      }
      // Inverse attributes: a reference from a (attribute number n) to b is b's inverse when b's class names a's class (or a
      // supertype of it) and that attribute number; the relationship runs from b to a, without a position, once however often a names b.
      var memo = {}; var lastOf = -1; var made = {};
      forward.forEach(function (fw) {
        var A = classOf(fw[0]); var B = classOf(f.indexOf[fw[2]]);
        var key = B.name + ':' + fw[1] + ':' + A.name;
        var names = memo[key];
        if (!names) {
          var family = [A.name].concat(A.up);
          names = memo[key] = B.inv.filter(function (d) { return d[2] === fw[1] && family.indexOf(d[1]) >= 0; }).map(function (d) { return d[0]; });
        }
        if (fw[0] !== lastOf) { lastOf = fw[0]; made = {}; }
        for (var n = 0; n < names.length; n++) {
          if (made[fw[2] + ' ' + names[n]]) continue;
          made[fw[2] + ' ' + names[n]] = true;
          edges.push({ source: nodeId(fw[2]), target: nodeId(f.ids[fw[0]]), type: names[n], props: {} });
        }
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

    // ---- the model view's Graf (B-185, B-186, F613 a, UL-130) ---------------------------------------------------------------------
    // The view asks about a file held here (two at most, by a key the page gives: the version, the preview's candidate or the other
    // version), so that a click that grows the graph does not read the file again. Every record's references are indexed both ways
    // once per file (graphIndexOf); geometry, placements and presentation (GRAPH_GEOMETRY) stay out, except in Poster where each
    // representation and placement is one folded node until it is unfolded. A group of more than GRAPH_GROUP alike neighbours is one
    // node with a count, and no answer has more than GRAPH_LIMIT nodes.
    var GRAPH_LIMIT = 2000;
    var GRAPH_GROUP = 50;
    var GRAPH_GEOMETRY = /^IFC(?:.*(?:PLACEMENT|REPRESENTATION|REPRESENTATIONCONTEXT|REPRESENTATIONSUBCONTEXT|PROFILEDEF|STYLE|TEXTURE|SOLID|SHELL|FACE|BOUND|LOOP|EDGE|VERTEX|BREP|HALFSPACE|SURFACE|CURVE)$|CARTESIAN|DIRECTION$|VECTOR$|AXIS|PRODUCTDEFINITIONSHAPE|SHAPEASPECT|REPRESENTATIONMAP|MAPPEDITEM|POLY|GEOMETRIC|STYLEDITEM|OVERRIDINGSTYLEDITEM|PRESENTATION|COLOUR|DRAUGHTING|INDEXED|TRIANGULATED|TESSELLATED|EXTRUDED|REVOLVED|SWEPT|SECTIONED|FIXEDREFERENCE|BOOLEAN|BLOCK$|SPHERE$|RIGHTCIRCULAR|RECTANGULARPYRAMID|CSG|BOUNDINGBOX|BSPLINE|RATIONAL|TRIMMEDCURVE|COMPOSITECURVE|LINE$|CIRCLE$|ELLIPSE$|CLOTHOID|PLANE$|CONNECTEDFACESET|TEXTLITERAL|PLANARBOX|PLANAREXTENT|LIGHTSOURCE|LIGHTDISTRIBUTION|LIGHTINTENSITY|FILLAREA|DIMENSIONALEXPONENTS|PATH$|SPIRAL$|OFFSETCURVE|CURVESEGMENT|SURFACESTYLE|CURVESTYLE|TEXTSTYLE)/;
    // The relationships whose first reference after the root's four attributes is their geometry: relating and related by position.
    var GRAPH_REL_SIDES = { IFCRELCONNECTSELEMENTS: [5, 6], IFCRELCONNECTSPATHELEMENTS: [5, 6], IFCRELCONNECTSWITHREALIZINGELEMENTS: [5, 6] };
    var GRAPH_HELD = [];
    var GRAPH_SCHEMA = null;
    function graphSet(list) { var o = {}; (list || []).forEach(function (x) { o[String(x)] = 1; }); return o; }
    /** The file a question is about: held already, or read from the bytes sent with it (the oldest of two then let go). */
    function graphHeldOf(msg) {
      for (var i = 0; i < GRAPH_HELD.length; i++) {
        if (GRAPH_HELD[i].key !== msg.key) continue;
        var was = GRAPH_HELD.splice(i, 1)[0];
        GRAPH_HELD.unshift(was);
        return was;
      }
      if (!msg.bytes) throw new Error('nofile');
      var h = { key: msg.key, f: scan(new Uint8Array(msg.bytes), function () {}) };
      GRAPH_HELD.unshift(h);
      if (GRAPH_HELD.length > 2) GRAPH_HELD.length = 2;
      return h;
    }
    /**
     * Every record's references and the records that refer to it, as index lists ({start, to} forward, {inStart, from} back), found
     * by a pass over the bytes of the records' attributes (strings skipped).
     */
    function graphIndexOf(h) {
      if (h.ix) return h.ix;
      var f = h.f; var b = f.b; var n = f.count; var top = f.indexOf.length;
      var start = new Int32Array(n + 1); var cap = Math.max(1024, n * 4); var to = new Int32Array(cap); var len = 0;
      for (var k = 0; k < n; k++) {
        start[k] = len;
        var inStr = false;
        for (var i = f.starts[k], end = f.ends[k]; i < end; i++) {
          var c = b[i];
          if (c === 39) { inStr = !inStr; continue; }
          if (inStr || c !== 35) continue;
          var id = 0; i++;
          while (i < end && (c = b[i]) >= 48 && c <= 57) { id = id * 10 + c - 48; i++; }
          i--;
          var j = id < top ? f.indexOf[id] : -1;
          if (j < 0 || j === k) continue;
          if (len === cap) { cap *= 2; var grown = new Int32Array(cap); grown.set(to); to = grown; }
          to[len++] = j;
        }
      }
      start[n] = len;
      var inStart = new Int32Array(n + 1);
      for (var x = 0; x < len; x++) inStart[to[x] + 1]++;
      for (k = 0; k < n; k++) inStart[k + 1] += inStart[k];
      var fill = inStart.slice(0, n); var from = new Int32Array(len);
      for (k = 0; k < n; k++) for (x = start[k]; x < start[k + 1]; x++) from[fill[to[x]]++] = k;
      h.ix = { start: start, to: to, inStart: inStart, from: from };
      return h.ix;
    }
    /** Per entity type: 1 geometry, 2 an objectified relationship, 3 owner history, 0 the rest. */
    function graphKindsOf(h) {
      if (h.kinds) return h.kinds;
      var k = new Uint8Array(h.f.typeNames.length);
      h.f.typeNames.forEach(function (n, t) { k[t] = /^IFCREL/.test(n) ? 2 : n === 'IFCOWNERHISTORY' ? 3 : GRAPH_GEOMETRY.test(n) ? 1 : 0; });
      h.kinds = k;
      return k;
    }
    function graphText(v) { if (v && typeof v === 'object' && v.t !== undefined) v = v.v; return typeof v === 'string' && v.trim() ? v.trim() : ''; }
    /** A record as a node: {id, step, c, n, g?, x?} (x: a product or a place, which can have a row in the table). */
    function graphNodeOf(f, k) {
      var n = f.typeNames[f.types[k]]; var as = f.starts[k];
      var node = { id: String(f.ids[k]), step: f.ids[k], c: prettyType(n), n: '' };
      var a = argsOf(f, k);
      if (f.b[as + 1] === 39 && f.b[as + 24] === 39) {
        node.g = graphText(a[0]); node.n = graphText(a[2]);
        if (isProductName(n) || STRUCTURE.test(n) || ROOMS.test(n)) node.x = 1;
        if (STRUCTURE.test(n) || ROOMS.test(n) || n === 'IFCPROJECT') node.s = 1;
      } else {
        for (var i = 0; i < a.length && i < 4; i++) { var s = graphText(a[i]); if (s) { node.n = s; break; } }
      }
      if (node.n.length > 80) node.n = node.n.slice(0, 79) + '…';
      return node;
    }
    /** An objectified relationship's two sides by STEP id: relating (`from`) and related (`to`). */
    function graphRelSides(f, r) {
      var n = f.typeNames[f.types[r]]; var a = argsOf(f, r);
      var refs = function (v) { var o = []; (Array.isArray(v) ? v : [v]).forEach(function (x) { if (x && x.r !== undefined) o.push(x.r); }); return o; };
      var pair = GRAPH_REL_SIDES[n];
      if (!pair) {
        // The one single reference relates, the list is related; two single references in their order.
        var single = -1; var list = -1;
        for (var i = 4; i < a.length; i++) {
          if (Array.isArray(a[i])) { if (list < 0 && refs(a[i]).length) list = i; } else if (a[i] && a[i].r !== undefined) { if (single < 0) single = i; else if (list < 0) list = i; }
        }
        pair = [single, list];
      }
      return { from: pair[0] >= 0 ? refs(a[pair[0]]) : [], to: pair[1] >= 0 ? refs(a[pair[1]]) : [] };
    }
    /**
     * A record's neighbours that are no geometry: what it refers to, what refers to it, and through an objectified relationship the
     * records on its other side with the relationship's class as the edge (`relNodes` keeps the relationship as a node of its own).
     * The owner history only from the IfcProject, as IFC-DB has it. @returns {Array<{k: number, out: boolean, type: string}>}
     */
    function graphNeighboursOf(h, k, relNodes) {
      var f = h.f; var ix = graphIndexOf(h); var kinds = graphKindsOf(h); var out = [];
      var own = f.typeNames[f.types[k]]; var isRel = kinds[f.types[k]] === 2;
      for (var x = ix.start[k]; x < ix.start[k + 1]; x++) {
        var j = ix.to[x]; var kj = kinds[f.types[j]];
        if (kj === 1 || (kj === 3 && own !== 'IFCPROJECT')) continue;
        out.push({ k: j, out: true, type: '' });
      }
      for (x = ix.inStart[k]; x < ix.inStart[k + 1]; x++) {
        var r = ix.from[x]; var kr = kinds[f.types[r]];
        if (kr === 1 || kr === 3) continue;
        if (kr === 2 && !relNodes && !isRel) {
          var sides = graphRelSides(f, r); var name = prettyType(f.typeNames[f.types[r]]);
          var relating = sides.from.indexOf(f.ids[k]) >= 0;
          (relating ? sides.to : sides.from).forEach(function (id) {
            var o = id < f.indexOf.length ? f.indexOf[id] : -1;
            if (o >= 0 && o !== k && kinds[f.types[o]] !== 1 && kinds[f.types[o]] !== 3) out.push({ k: o, out: relating, type: name });
          });
          continue;
        }
        out.push({ k: r, out: false, type: '' });
      }
      return out;
    }
    /** A graph being made: nodes by id in order, edges once each, at most `limit` nodes. */
    function graphBuilder(limit) {
      var g = { nodes: {}, order: [], edges: [], seen: {}, capped: false, limit: limit || GRAPH_LIMIT };
      g.put = function (node) {
        if (g.nodes[node.id]) return g.nodes[node.id];
        if (g.order.length >= g.limit) { g.capped = true; return null; }
        g.nodes[node.id] = node; g.order.push(node.id);
        return node;
      };
      g.link = function (s, t, type, extra) {
        var key = s + '>' + t + '>' + type;
        if (g.seen[key] || s === t) return;
        g.seen[key] = 1;
        var e = { s: s, t: t, type: type || '' };
        if (extra) for (var p in extra) e[p] = extra[p];
        g.edges.push(e);
      };
      g.result = function (more) {
        var out = { nodes: g.order.map(function (id) { return g.nodes[id]; }), edges: g.edges, capped: g.capped };
        if (more) for (var p in more) out[p] = more[p];
        return out;
      };
      return g;
    }
    /**
     * One step out from a record into the builder: its neighbours, those alike (the same relationship, direction and class) folded into
     * a group node with their count when there are more than GRAPH_GROUP and the group is not open. Returns the records added.
     */
    function graphGrow(h, g, k, open, relNodes) {
      var f = h.f; var me = String(f.ids[k]); var added = [];
      var by = {}; var keys = [];
      graphNeighboursOf(h, k, relNodes).forEach(function (x) {
        var gk = 'g:' + me + ':' + x.type + ':' + (x.out ? '>' : '<') + ':' + f.typeNames[f.types[x.k]];
        if (!by[gk]) { by[gk] = []; keys.push(gk); }
        by[gk].push(x);
      });
      keys.forEach(function (gk) {
        var list = by[gk]; var first = list[0];
        if (list.length > GRAPH_GROUP && !open[gk]) {
          var grp = g.put({ id: gk, c: prettyType(f.typeNames[f.types[first.k]]), n: '', count: list.length, group: 1, can: 1 });
          if (grp) { if (first.out) g.link(me, gk, first.type); else g.link(gk, me, first.type); }
          return;
        }
        for (var i = 0; i < list.length; i++) {
          var x = list[i]; var id = String(f.ids[x.k]); var was = !!g.nodes[id];
          if (!was && !g.put(graphNodeOf(f, x.k))) return;
          if (x.out) g.link(me, id, x.type); else g.link(id, me, x.type);
          if (!was) added.push(x.k);
        }
      });
      return added;
    }
    /** The record index of a STEP id, or -1. */
    function graphIndexOfId(f, id) { id = Number(id); return id >= 0 && id < f.indexOf.length ? f.indexOf[id] : -1; }
    /**
     * Grannskap (and Ändringar): the records `ids` and their neighbours `depth` steps out, and `more` one step out; `missing` the ids
     * the file does not have.
     */
    function graphNearOf(h, msg) {
      var f = h.f; var g = graphBuilder(msg.limit); var open = graphSet(msg.open); var relNodes = !!msg.relNodes;
      var depth = Math.max(0, Math.min(6, msg.depth === undefined ? 1 : Number(msg.depth) || 0));
      var missing = [];
      var walk = function (ids, steps) {
        var frontier = [];
        (ids || []).forEach(function (id) { var k = graphIndexOfId(f, id); if (k < 0) { missing.push(Number(id)); return; } if (g.put(graphNodeOf(f, k))) frontier.push(k); });
        for (var d = 0; d < steps && frontier.length; d++) {
          var next = [];
          for (var q = 0; q < frontier.length; q++) next = next.concat(graphGrow(h, g, frontier[q], open, relNodes));
          frontier = next;
        }
      };
      walk(msg.ids, depth);
      walk(msg.more, 1);
      return g.result({ missing: missing });
    }
    function graphStructuresOf(h) { return h.st || (h.st = structuresOf(h.f)); }
    /** A node of the structures' reading: {id, step, c, n, g?, x?, s?}. */
    function graphStructureNode(st, id) {
      var x = st.nodes[id] || { c: '', n: '' };
      var o = { id: String(id), step: typeof id === 'number' ? id : (x.ref || null), c: x.c || '', n: x.n || '' };
      if (x.g) o.g = x.g; if (x.x) o.x = 1; if (x.s || /^IfcProject/.test(x.c || '')) o.s = 1; if (x.p) o.p = x.p;
      return o;
    }
    /** The parents of each node in one of the structures, by node id. */
    function graphParentsOf(h, sid) {
      var st = graphStructuresOf(h); h.parents = h.parents || {};
      if (h.parents[sid]) return h.parents[sid];
      var up = {};
      (st.structures[sid] || []).forEach(function (e) { if (e[2] === 'referenced') return; (up[e[1]] || (up[e[1]] = [])).push(e[0]); });
      return (h.parents[sid] = up);
    }
    var GRAPH_DEFINITIONS = [['types', 'IfcRelDefinesByType'], ['psets', 'IfcRelDefinesByProperties'], ['materials', 'IfcRelAssociatesMaterial'], ['classification', 'IfcRelAssociatesClassification']];
    /**
     * Översikt: the spatial structure from IfcProject down, each place with the count per class of what it holds (`counts`). Places
     * are open down to the buildings; an open storey or space shows its spaces and (from detail level 2) a group per class, an open
     * group its elements (GRAPH_GROUP at a time, the rest behind a node Fler). Level 3 adds each element's type, property sets,
     * materials and classification, level 4 all its neighbours but geometry. `reveal` opens the way to the elements given.
     */
    function graphOverviewOf(h, msg) {
      var f = h.f; var st = graphStructuresOf(h); var level = Math.max(1, Math.min(4, Number(msg.level) || 2));
      var open = graphSet(msg.open); var shut = graphSet(msg.shut); var g = graphBuilder(msg.limit);
      var kids = {}; var hasParent = {}; var parentOf = {};
      (st.structures.spatial || []).forEach(function (e) {
        if (e[2] === 'referenced') return;
        (kids[e[0]] || (kids[e[0]] = [])).push(e[1]); hasParent[e[1]] = 1;
        if (parentOf[e[1]] === undefined) parentOf[e[1]] = e[0];
      });
      var info = function (id) { return st.nodes[id] || { c: '', n: '' }; };
      var isPlace = function (id) { var x = info(id); return !!x.s || /^IfcProject/.test(x.c || ''); };
      // The way to the elements to reveal: their places opened, their class groups too, and the group's rest where they lie beyond it.
      var forced = {};
      (msg.reveal || []).forEach(function (id) {
        var p = parentOf[id]; if (p === undefined) return;
        if (!isPlace(id)) {
          var gk = 'k:' + p + ':' + info(id).c; forced[gk] = 1;
          var mates = (kids[p] || []).filter(function (c) { return !isPlace(c) && info(c).c === info(id).c; });
          if (mates.indexOf(id) >= GRAPH_GROUP) forced['m:' + gk] = 1;
        }
        for (var guard = 0; p !== undefined && guard < 64; guard++) { forced[String(p)] = 1; p = parentOf[p]; }
      });
      var isOpen = function (key, byDefault) { return forced[key] || open[key] ? true : shut[key] ? false : byDefault; };
      var elements = [];
      var walk = function (id, parentKey, depth) {
        var node = graphStructureNode(st, id);
        var children = kids[id] || [];
        var places = children.filter(isPlace); var parts = children.filter(function (c) { return !isPlace(c); });
        var byClass = {}; var classes = [];
        parts.forEach(function (c) { var cl = info(c).c || '?'; if (!byClass[cl]) { byClass[cl] = []; classes.push(cl); } byClass[cl].push(c); });
        classes.sort();
        node.counts = classes.map(function (cl) { return [cl, byClass[cl].length]; });
        node.can = children.length && (places.length || level >= 2) ? 1 : 0;
        var opened = !!node.can && isOpen(node.id, !/^Ifc(BuildingStorey|Space|SpatialZone|ExternalSpatialElement)$/.test(node.c) && depth < 4);
        node.open = opened ? 1 : 0;
        if (!g.put(node)) return;
        if (parentKey) g.link(parentKey, node.id, '');
        if (!opened) return;
        places.forEach(function (c) { walk(c, node.id, depth + 1); });
        if (level < 2) return;
        classes.forEach(function (cl) {
          var list = byClass[cl]; var gk = 'k:' + node.id + ':' + cl;
          var gopen = isOpen(gk, false);
          if (!g.put({ id: gk, c: cl, n: '', count: list.length, group: 1, can: 1, open: gopen ? 1 : 0 })) return;
          g.link(node.id, gk, '');
          if (!gopen) return;
          var shown = list.slice(0, isOpen('m:' + gk, false) ? g.limit : GRAPH_GROUP);
          for (var i = 0; i < shown.length; i++) { var el = graphStructureNode(st, shown[i]); if (!g.put(el)) return; g.link(gk, el.id, ''); elements.push(shown[i]); }
          if (shown.length < list.length && g.put({ id: 'm:' + gk, c: cl, n: '', count: list.length - shown.length, more: 1, can: 1 })) g.link(gk, 'm:' + gk, '');
        });
      };
      Object.keys(kids).filter(function (p) { return !hasParent[p]; }).map(function (p) { return /^\d+$/.test(p) ? Number(p) : p; })
        .sort(function (a, b) { return (isPlace(b) ? 1 : 0) - (isPlace(a) ? 1 : 0); })
        .forEach(function (r) { walk(r, null, 0); });
      if (level === 3) {
        GRAPH_DEFINITIONS.forEach(function (d) {
          var up = graphParentsOf(h, d[0]);
          elements.forEach(function (id) {
            (up[id] || []).forEach(function (p) {
              var pn = graphStructureNode(st, p);
              if (!g.put(pn)) return;
              g.link(pn.id, String(id), d[1]);
              // A material set's materials, a type's own property sets.
              var above = up[p] || [];
              above.forEach(function (q) { var qn = graphStructureNode(st, q); if (g.put(qn)) g.link(qn.id, pn.id, d[1]); });
            });
          });
        });
      }
      if (level >= 4) {
        // Every neighbour but geometry, and what a neighbour that is no object holds (a property set's values, a material set's layers).
        var kinds = graphKindsOf(h); var ix = graphIndexOf(h);
        elements.forEach(function (id) {
          var k = graphIndexOfId(f, id);
          if (k < 0) return;
          graphGrow(h, g, k, open, false).forEach(function (k2) {
            var n2 = f.typeNames[f.types[k2]];
            if (isProductName(n2) || STRUCTURE.test(n2) || ROOMS.test(n2) || /TYPE$/.test(n2)) return;
            for (var x = ix.start[k2]; x < ix.start[k2 + 1]; x++) {
              var j = ix.to[x]; if (kinds[f.types[j]] !== 0) continue;
              var nj = graphNodeOf(f, j);
              if (!g.put(nj)) return;
              g.link(String(f.ids[k2]), nj.id, '');
            }
          });
        });
      }
      return g.result({ level: level });
    }
    /**
     * Struktur: one of the structures (structuresOf) as a graph, one node per object however many parents it has; more than
     * GRAPH_GROUP children of one class under one parent are a group until it is opened (or holds an element to `reveal`).
     */
    function graphStructureOf(h, msg) {
      var st = graphStructuresOf(h); var g = graphBuilder(msg.limit); var open = graphSet(msg.open);
      var list = st.structures[msg.structure] || [];
      var reveal = graphSet(msg.reveal);
      var by = {}; var order = [];
      list.forEach(function (e) {
        var gk = 'k:' + e[0] + ':' + ((st.nodes[e[1]] || {}).c || '?');
        if (!by[gk]) { by[gk] = []; order.push(gk); }
        by[gk].push(e);
      });
      order.forEach(function (gk) {
        var edges = by[gk]; var p = graphStructureNode(st, edges[0][0]);
        if (!g.put(p)) return;
        var folded = edges.length > GRAPH_GROUP && !open[gk] && !edges.some(function (e) { return reveal[String(e[1])]; });
        if (folded) { if (g.put({ id: gk, c: (st.nodes[edges[0][1]] || {}).c || '', n: '', count: edges.length, group: 1, can: 1 })) g.link(p.id, gk, ''); return; }
        for (var i = 0; i < edges.length; i++) {
          var c = graphStructureNode(st, edges[i][1]);
          if (!g.put(c)) return;
          g.link(p.id, c.id, edges[i][2] || '');
        }
      });
      return g.result({ structure: msg.structure });
    }
    /**
     * Klasser: a node per class in the file with its count, grouped as spatial, element, type, property, resource and geometry; an edge
     * per relationship class between the classes it relates (counted per related object), and per direct reference between two classes.
     */
    function graphClassesOf(h) {
      var f = h.f; var ix = graphIndexOf(h); var kinds = graphKindsOf(h);
      var groupOf = function (n, t) {
        if (kinds[t] === 1) return 'geometry';
        if (kinds[t] === 3) return 'resource';
        if (STRUCTURE.test(n) || ROOMS.test(n) || /^IFCPROJECT/.test(n)) return 'spatial';
        if (/^IFC(PROPERTY|ELEMENTQUANTITY|QUANTITY|COMPLEXPROPERTY|PHYSICAL|PREDEFINEDPROPERTYSET)/.test(n) || /PROPERTIES$/.test(n)) return 'property';
        if (/TYPE$/.test(n)) return 'type';
        if (isProductName(n)) return 'element';
        return 'resource';
      };
      var nodes = [];
      f.typeNames.forEach(function (n, t) { if (f.typeCounts[t] && kinds[t] !== 2) nodes.push({ id: 'c:' + n, c: prettyType(n), n: '', count: f.typeCounts[t], cat: groupOf(n, t) }); });
      var counts = {}; var keys = [];
      var bump = function (key, by) { if (counts[key] === undefined) { counts[key] = 0; keys.push(key); } counts[key] += by; };
      for (var k = 0; k < f.count; k++) {
        var t = f.types[k];
        if (kinds[t] === 2) {
          var sides = graphRelSides(f, k); var name = f.typeNames[t];
          var froms = {};
          sides.from.forEach(function (id) { var j = graphIndexOfId(f, id); if (j >= 0) froms[f.typeNames[f.types[j]]] = 1; });
          sides.to.forEach(function (id) {
            var j = graphIndexOfId(f, id); if (j < 0) return;
            for (var fromName in froms) bump(name + '|' + fromName + '|' + f.typeNames[f.types[j]], 1);
          });
          continue;
        }
        for (var x = ix.start[k]; x < ix.start[k + 1]; x++) { var j = ix.to[x]; if (kinds[f.types[j]] !== 2) bump('|' + f.typeNames[t] + '|' + f.typeNames[f.types[j]], 1); }
      }
      var edges = keys.map(function (key) { var p = key.split('|'); return { s: 'c:' + p[1], t: 'c:' + p[2], type: p[0] ? prettyType(p[0]) : '', count: counts[key] }; });
      return { nodes: nodes, edges: edges, capped: false, records: f.count };
    }
    /**
     * Poster: the records around `ids` in IFC-DB's form (graphOf): each record with its literal attributes (`attrs`), an edge per
     * reference named after its attribute in upper case with underscores and its `position` in a list (`o` when it is optional), only
     * those of one of IFC's structures with `spec` (data/ifc-structures), and with `inverse` the inverse attributes the other way. What refers to a record comes in a step too. Geometry is one folded node per representation (and per
     * placement) with the count of its records, until it is opened (`open` 'r:<id>'), then its records up to 400.
     */
    function graphRecordsOf(h, msg, schema) {
      var classes = schema.classes; var inStructure = msg.spec ? self.IfcStepGraph.edgeTest(h, msg.spec, schema) : null;
      var f = h.f; var ix = graphIndexOf(h); var kinds = graphKindsOf(h); var g = graphBuilder(msg.limit); var open = graphSet(msg.open);
      var inverse = !!msg.inverse; var depth = Math.max(0, Math.min(4, msg.depth === undefined ? 2 : Number(msg.depth) || 0));
      var clsOf = function (k) { return classes[f.typeNames[f.types[k]]] || null; };
      var attrName = function (k, i) { var c = clsOf(k); return c && c.attrs[i] ? c.attrs[i] : '#' + (i + 1); };
      var nodeOf = function (k) {
        var node = graphNodeOf(f, k); var c = clsOf(k); var a = argsOf(f, k);
        if (c) node.c = c.name;
        if (kinds[f.types[k]] === 2) node.rel = 1;
        node.attrs = [];
        for (var i = 0; i < a.length && node.attrs.length < 40; i++) {
          if (graphRefs(a[i]).length) continue;
          var lit = graphLiteral(a[i]);
          if (!lit || lit.value === null || lit.value === undefined) continue;
          var v = typeof lit.value === 'string' ? lit.value : JSON.stringify(lit.value);
          node.attrs.push([attrName(k, i), v.length > 200 ? v.slice(0, 199) + '…' : v]);
        }
        return node;
      };
      var closure = function (k, cap) {
        var seen = {}; var list = [k]; seen[k] = 1;
        for (var q = 0; q < list.length && list.length < cap; q++) for (var x = ix.start[list[q]]; x < ix.start[list[q] + 1]; x++) { var j = ix.to[x]; if (!seen[j] && kinds[f.types[j]] === 1) { seen[j] = 1; list.push(j); } }
        return list;
      };
      var forward = function (k, fn) {
        var a = argsOf(f, k);
        for (var i = 0; i < a.length; i++) graphRefs(a[i]).forEach(function (r) { var j = graphIndexOfId(f, r.ref); if (j >= 0 && (!inStructure || inStructure(k, j))) fn(j, snakeOf(attrName(k, i)), r.position); });
      };
      var inverseOf = function (k, j, attr) {
        // j's inverse attributes that name k's class (or a supertype) and the attribute k refers to it by
        var A = clsOf(k); var B = clsOf(j); if (!A || !B) return [];
        var at = A.attrs.indexOf(attr); var family = [A.name].concat(A.up);
        return B.inv.filter(function (d) { return d[2] === at && family.indexOf(d[1]) >= 0; }).map(function (d) { return d[0]; });
      };
      var rawOf = function (k, type) { return clsOf(k) ? clsOf(k).attrs.filter(function (x) { return snakeOf(x) === type; })[0] : null; };
      // An edge's own facts: its place in the list, and whether the attribute is optional.
      var factsOf = function (k, type, position) {
        var raw = rawOf(k, type);
        return raw && self.IfcStepGraph.optional(schema, f.typeNames[f.types[k]], raw) ? { pos: position, o: 1 } : { pos: position };
      };
      var linkRef = function (k, j, type, position) {
        var s = String(f.ids[k]); var t = String(f.ids[j]); var raw = rawOf(k, type);
        g.link(s, t, type, factsOf(k, type, position));
        if (!inverse) return;
        if (raw) inverseOf(k, j, raw).forEach(function (name) { g.link(t, s, name, { inv: 1 }); });
      };
      // A geometry record reached from a record: a folded node with its count, or its records when it is open.
      var geometry = function (from, j, type, position) {
        var name = f.typeNames[f.types[j]];
        if (name === 'IFCPRODUCTDEFINITIONSHAPE') {
          if (!g.put(nodeOf(j))) return;
          linkRef(from, j, type, position);
          forward(j, function (r, t2, p2) { if (kinds[f.types[r]] === 1) geometry(j, r, t2, p2); });
          return;
        }
        var fk = 'r:' + f.ids[j];
        if (!open[fk]) {
          var a = argsOf(f, j);
          var folded = { id: fk, step: f.ids[j], c: prettyType(name), n: /REPRESENTATION$/.test(name) ? [graphText(a[1]), graphText(a[2])].filter(Boolean).join(' · ') : '', count: closure(j, 100000).length, fold: 1, can: 1 };
          if (g.put(folded)) g.link(String(f.ids[from]), fk, type, factsOf(from, type, position));
          return;
        }
        var list = closure(j, 400);
        for (var q = 0; q < list.length; q++) if (!g.put(nodeOf(list[q]))) return;
        // The record it was folded into folds it again.
        g.nodes[String(f.ids[j])].shut = fk;
        linkRef(from, j, type, position);
        list.forEach(function (k2) { forward(k2, function (r, t2, p2) { if (g.nodes[String(f.ids[r])]) linkRef(k2, r, t2, p2); }); });
      };
      var frontierOf = function (ids, steps) {
        var frontier = [];
        (ids || []).forEach(function (id) { var k = graphIndexOfId(f, id); if (k >= 0 && g.put(nodeOf(k))) frontier.push(k); });
        for (var d = 0; d < steps && frontier.length; d++) {
          var next = [];
          frontier.forEach(function (k) {
            var own = f.typeNames[f.types[k]];
            forward(k, function (j, type, position) {
              var kj = kinds[f.types[j]];
              if (kj === 1) { geometry(k, j, type, position); return; }
              if (kj === 3 && d > 0 && own !== 'IFCPROJECT') return;
              var id = String(f.ids[j]); var was = !!g.nodes[id];
              if (!was && !g.put(nodeOf(j))) return;
              linkRef(k, j, type, position);
              if (!was && kj !== 3) next.push(j);
            });
            // What refers to it: alike referrers folded into a group as Grannskap folds them.
            var by = {}; var order = [];
            for (var x = ix.inStart[k]; x < ix.inStart[k + 1]; x++) {
              var r = ix.from[x]; var kr = kinds[f.types[r]];
              if (kr === 1 || kr === 3 || g.nodes[String(f.ids[r])] || (inStructure && !inStructure(r, k))) continue;
              var gk = 'g:' + f.ids[k] + ':<:' + f.typeNames[f.types[r]];
              if (!by[gk]) { by[gk] = []; order.push(gk); }
              by[gk].push(r);
            }
            order.forEach(function (gk) {
              var list = by[gk];
              if (list.length > GRAPH_GROUP && !open[gk]) { if (g.put({ id: gk, c: prettyType(f.typeNames[f.types[list[0]]]), n: '', count: list.length, group: 1, can: 1 })) g.link(gk, String(f.ids[k]), ''); return; }
              list.forEach(function (r) {
                if (g.nodes[String(f.ids[r])] || !g.put(nodeOf(r))) return;
                forward(r, function (j, type, position) { if (j === k) linkRef(r, j, type, position); });
                next.push(r);
              });
            });
          });
          frontier = next;
        }
      };
      frontierOf(msg.ids, depth);
      frontierOf(msg.more, 1);
      // The edges between records drawn that the walk did not pass (both ends shown).
      g.order.forEach(function (id) {
        if (!/^\d+$/.test(id)) return;
        var k = graphIndexOfId(f, id); if (k < 0 || kinds[f.types[k]] === 1) return;
        forward(k, function (j, type, position) { if (g.nodes[String(f.ids[j])] && kinds[f.types[j]] !== 1) linkRef(k, j, type, position); });
      });
      return g.result({ missing: (msg.ids || []).filter(function (id) { return graphIndexOfId(f, id) < 0; }).map(Number) });
    }
    /** An answer with the file's schema, for the links of a node's class. */
    function withSchema(h, answer) { answer.schema = headerFacts(h.f).schema; return answer; }
    /** The answer to one of the graph's questions about a held file. */
    function graphAnswer(msg) {
      if (msg.type === 'gdrop') { GRAPH_HELD = GRAPH_HELD.filter(function (x) { return msg.key === undefined || x.key !== msg.key; }); return { dropped: true }; }
      var h = graphHeldOf(msg);
      if (msg.type === 'gover') return withSchema(h, graphOverviewOf(h, msg));
      if (msg.type === 'gstruct') return withSchema(h, graphStructureOf(h, msg));
      if (msg.type === 'gnear') return withSchema(h, graphNearOf(h, msg));
      if (msg.type === 'gclasses') return withSchema(h, graphClassesOf(h));
      if (msg.type === 'grooms' || msg.type === 'gflow') return withSchema(h, self.IfcDerivedGraph.answer(h.f, msg));
      throw new Error('unknown graph question ' + msg.type);
    }

    /**
     * The model's approvals (IfcApproval by IfcRelAssociatesApproval; P-478): each with its texts, its day, the objects it names (`ids`)
     * and what those hold (`elements`: the members of a zone or group, what lies in a storey, a space or a spatial zone, and the
     * parts of an element, the objects named among them), and the areas a person can release as one object (zones, groups, spatial
     * zones and storeys). One tied to resources, as an answer to a requirement is to its aspect, has them in `tied`. An approval of tasks alone (a control plan's verification) is none of these. STEP ids throughout.
     */
    function approvalsOf(f) {
      var schema = headerFacts(f).schema; var old = /^IFC2X3/.test(schema);
      var ref = function (v) { return v && v.r !== undefined ? v.r : null; };
      var refsIn = function (v) { return Array.isArray(v) ? v.map(ref).filter(function (x) { return x !== null; }) : []; };
      var text = function (v) { return typeof v === 'string' ? v : ''; };
      var at = function (id) { var k = id !== null && id < f.indexOf.length ? f.indexOf[id] : -1; return k === undefined ? -1 : k; };
      var typeAt = function (id) { var k = at(id); return k < 0 ? '' : f.typeNames[f.types[k]]; };
      var HOLDS = { IFCRELASSIGNSTOGROUP: [6, 4], IFCRELASSIGNSTOGROUPBYFACTOR: [6, 4], IFCRELCONTAINEDINSPATIALSTRUCTURE: [5, 4], IFCRELREFERENCEDINSPATIALSTRUCTURE: [5, 4], IFCRELAGGREGATES: [4, 5] };
      var AREA = /^IFC(ZONE|GROUP|SPATIALZONE|BUILDINGSTOREY)$/; var WORK = /^IFC(TASK|PROCEDURE|EVENT|WORKPLAN|WORKSCHEDULE)$/;
      /** The organisation of an actor, never a person's name. */
      var firm = function (id) { var t = typeAt(id); if (t === 'IFCPERSONANDORGANIZATION') return firm(ref(argsOf(f, at(id))[1])); return t === 'IFCORGANIZATION' ? text(argsOf(f, at(id))[1]) : ''; };
      /** The person of an actor, when one is named: the approval's own, not the owner history's. */
      var human = function (id) { var t = typeAt(id); if (t === 'IFCPERSONANDORGANIZATION') return human(ref(argsOf(f, at(id))[0])); if (t !== 'IFCPERSON') return null; var p = argsOf(f, at(id)); return text(p[1]) || text(p[2]) ? { given: text(p[2]), family: text(p[1]) } : null; };
      var said = new Map();  // IFC2X3: the actors of an approval by their role
      var holds = new Map(); var named = new Map(); var tied = new Map(); var approvals = []; var areas = [];
      for (var k = 0; k < f.count; k++) {
        var n = f.typeNames[f.types[k]]; var h = HOLDS[n]; var a;
        if (h) { a = argsOf(f, k); var by = ref(a[h[0]]); if (by !== null) holds.set(by, (holds.get(by) || []).concat(refsIn(a[h[1]]))); }
        else if (n === 'IFCRELASSOCIATESAPPROVAL') { a = argsOf(f, k); var to = ref(a[5]); if (to !== null) named.set(to, (named.get(to) || []).concat(refsIn(a[4]))); }
        else if (n === 'IFCRESOURCEAPPROVALRELATIONSHIP') { a = argsOf(f, k); var on = ref(a[3]); if (on !== null) tied.set(on, (tied.get(on) || []).concat(refsIn(a[2]))); }
        else if (n === 'IFCAPPROVAL') approvals.push([f.ids[k], argsOf(f, k)]);
        else if (old && n === 'IFCAPPROVALACTORRELATIONSHIP') { a = argsOf(f, k); var role = at(ref(a[2])); var word = role < 0 ? '' : text(argsOf(f, role)[1]); var which = /^requesting/i.test(word) ? 'asker' : /^giving/i.test(word) ? 'giver' : ''; if (which && ref(a[1]) !== null) { if (!said.has(ref(a[1]))) said.set(ref(a[1]), {}); said.get(ref(a[1]))[which] = firm(ref(a[0])); said.get(ref(a[1]))[which + 'Person'] = human(ref(a[0])); } }
        else if (AREA.test(n)) { a = argsOf(f, k); areas.push({ id: f.ids[k], guid: text(a[0]), c: prettyType(n), n: text(a[2]) }); }
      }
      var dayOf = function (v) {
        if (!old) return text(v).slice(0, 10);
        var j = at(ref(v)); if (j < 0) return '';
        if (typeAt(ref(v)) === 'IFCDATEANDTIME') return dayOf(argsOf(f, j)[0]);
        if (typeAt(ref(v)) !== 'IFCCALENDARDATE') return '';
        var d = argsOf(f, j); var two = function (x) { return (x < 10 ? '0' : '') + x; };
        return d[2] + '-' + two(d[1]) + '-' + two(d[0]);
      };
      var reach = function (ids) {
        var seen = new Set(ids); var queue = ids.slice();
        while (queue.length) (holds.get(queue.pop()) || []).forEach(function (x) { if (!seen.has(x)) { seen.add(x); queue.push(x); } });
        return Array.from(seen);
      };
      return { schema: schema, areas: areas.map(function (x) { x.holds = reach([x.id]).length - 1; return x; }), approvals: approvals.map(function (x) {
        var a = x[1]; var ids = Array.from(new Set(named.get(x[0]) || []));
        return old
          ? { id: x[0], name: text(a[5]), identifier: text(a[6]), description: text(a[0]), status: text(a[2]), level: text(a[3]), date: dayOf(a[1]), asker: (said.get(x[0]) || {}).asker || '', giver: (said.get(x[0]) || {}).giver || '', askerPerson: (said.get(x[0]) || {}).askerPerson || null, giverPerson: (said.get(x[0]) || {}).giverPerson || null, ids: ids, elements: reach(ids) }
          : { id: x[0], name: text(a[1]), identifier: text(a[0]), description: text(a[2]), status: text(a[4]), level: text(a[5]), date: dayOf(a[3]), asker: firm(ref(a[7])), giver: firm(ref(a[8])), askerPerson: human(ref(a[7])), giverPerson: human(ref(a[8])), ids: ids, elements: reach(ids) };
      }).map(function (x) { if (tied.has(x.id)) x.tied = tied.get(x.id); return x; }).filter(function (x) { return !x.ids.length || !x.ids.every(function (id) { return WORK.test(typeAt(id)); }); }) };
    }

    var parts = null;
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      try {
        var report = function (p) { self.postMessage({ id: msg.id, progress: p }); };
        // A large answer goes in parts (platform/worker-parts, whose function the client puts first in this worker's source).
        var send = function (result) { self.postMessage({ id: msg.id, ok: true, result: typeof dataspatiumInParts === 'function' ? dataspatiumInParts(msg.id, result, function (m) { self.postMessage(m); }) : result }); };
        if (msg.type === 'summary') {
          self.postMessage({ id: msg.id, ok: true, result: summaryOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'plan') {
          send(planOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'drawing') {
          send(drawingOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'terrain') {
          send(terrainOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'climate') {
          send(climateOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'idcheck') {
          self.postMessage({ id: msg.id, ok: true, result: idCheckOf(scan(new Uint8Array(msg.before), report), scan(new Uint8Array(msg.after), report), Number(msg.floor) || 0) });
        } else if (msg.type === 'guard') {
          var guarded = guardedOf(scan(new Uint8Array(msg.bytes), report), Math.floor(Number(msg.floor) || 0), !!msg.always);
          self.postMessage({ id: msg.id, ok: true, result: { bytes: guarded ? guarded.buffer : null } }, guarded ? [guarded.buffer] : []);
        } else if (msg.type === 'part') {
          // The part gets the guard of the whole file's highest id (F70 d): what another program adds to it never takes a number the model has.
          var whole = scan(new Uint8Array(msg.bytes), report);
          var part = partOf(whole, msg.ids);
          if (part.bytes) part.bytes = guardedOf(scan(part.bytes, function () {}), Math.max(whole.indexOf.length - 1, guardsOf(whole).high)) || part.bytes;
          self.postMessage({ id: msg.id, ok: true, result: part }, part.bytes ? [part.bytes.buffer] : []);
        } else if (msg.type === 'types') {
          self.postMessage({ id: msg.id, ok: true, result: typesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'pieces') {
          self.postMessage({ id: msg.id, ok: true, result: wholePiecesOf(scan(new Uint8Array(msg.bytes), report), msg.element) });
        } else if (msg.type === 'wholes') {
          self.postMessage({ id: msg.id, ok: true, result: wholesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'typeNames') {
          self.postMessage({ id: msg.id, ok: true, result: typeNamesOf(scan(new Uint8Array(msg.bytes), report), msg.ids || []) });
        } else if (msg.type === 'entities') {
          // Some entities as _entities has them, for those it leaves out (the geometry's).
          var entityFile = scan(new Uint8Array(msg.bytes), report); var asText = new TextDecoder('latin1');
          self.postMessage({ id: msg.id, ok: true, result: (msg.ids || []).filter(function (i) { return entityFile.indexOf[i] >= 0; }).map(function (i) { var k = entityFile.indexOf[i]; return [i, entityFile.typeNames[entityFile.types[k]], asText.decode(entityFile.b.subarray(entityFile.starts[k] + 1, Math.max(entityFile.starts[k] + 1, entityFile.ends[k] - 1)))]; }) });
        } else if (msg.type === 'materialSets') {
          self.postMessage({ id: msg.id, ok: true, result: materialSetsOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'templates') {
          self.postMessage({ id: msg.id, ok: true, result: templatesOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'structures') {
          send(structuresOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'approvals') {
          send(approvalsOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'health') {
          send(healthOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'imported') {
          // What other programs' exports leave wrong (data/import-scan's worker part, P-300).
          var from = scan(new Uint8Array(msg.bytes), report);
          self.postMessage({ id: msg.id, ok: true, result: self.IfcStepImport.answer(from, headerFacts(from).schema) });
        } else if (msg.type === 'health-mends') {
          // What the file says about the elements without a storey or a type (data/health-mends' worker part, P-874).
          send(self.IfcStepMends.answer(scan(new Uint8Array(msg.bytes), report), msg.outside, msg.untyped));
        } else if (msg.type === 'setup') {
          self.postMessage({ id: msg.id, ok: true, result: setupOf(scan(new Uint8Array(msg.bytes), report)) });
        } else if (msg.type === 'placements') {
          send(placementsOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'shapes') {
          // The placements and a mark of each shape (data/shape-marks' worker part, P-1829).
          var shaped = scan(new Uint8Array(msg.bytes), report);
          send({ places: placementsOf(shaped), marks: self.IfcStepShapes.answer(shaped) });
        } else if (msg.type === 'shapepair') {
          // The same of two versions, of the products that differ alone (data/changed-parts' worker part, P-2310).
          var one = scan(new Uint8Array(msg.here), report); var two = scan(new Uint8Array(msg.there), report); var differ = msg.whole ? null : self.IfcStepChanged.answer(one, two);
          var shapedOf = function (file, only) { return { places: placementsOf(file, false, only), marks: self.IfcStepShapes.answer(file, only) }; };
          send({ here: shapedOf(one, differ && differ.here), there: shapedOf(two, differ && differ.there), whole: !differ });
        } else if (msg.type === 'anchors') {
          self.postMessage({ id: msg.id, ok: true, result: anchorsOf(scan(new Uint8Array(msg.bytes), report), msg.guids) });
        } else if (msg.type === 'controlplan') {
          self.postMessage({ id: msg.id, ok: true, result: controlPlanOf(scan(new Uint8Array(msg.bytes), report), msg.guid, !!msg.owned) });
        } else if (msg.type === 'classes') {
          send(classesOf(scan(new Uint8Array(msg.bytes), report)));
        } else if (msg.type === 'personal') {
          self.postMessage({ id: msg.id, ok: true, result: personalOf(scan(new Uint8Array(msg.bytes), report), !!msg.prints) });
        } else if (msg.type === 'ownnames') {
          self.postMessage({ id: msg.id, ok: true, result: self.IfcStepNames.restore(scan(new Uint8Array(msg.bytes), report), scan(new Uint8Array(msg.own), report), msg) });
        } else if (msg.type === 'injection') {
          self.postMessage({ id: msg.id, ok: true, result: injectionOf(scan(new Uint8Array(msg.bytes), report), Number(msg.max) || 0, report) });
        } else if (msg.type === 'graph' || msg.type === 'validate') {
          var V = self.IfcLiteValidate;
          if (!V) throw new Error("IFClite's validation is not loaded in this worker");
          var done = function (result) { self.postMessage({ id: msg.id, ok: true, result: result }); };
          var failed = function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); };
          (msg.type === 'graph'
            ? V.loadSchema(msg.release).then(function (schema) { return graphOf(scan(new Uint8Array(msg.bytes), function () {}), schema.meta, msg.options || {}, report); })
            : Promise.resolve().then(function () { return validateOf(V, msg.bytes, msg.options || {}); })).then(done, failed);
        } else if (msg.type === 'gover' || msg.type === 'gstruct' || msg.type === 'gnear' || msg.type === 'gclasses' || msg.type === 'grooms' || msg.type === 'gflow' || msg.type === 'gdrop') {
          self.postMessage({ id: msg.id, ok: true, result: graphAnswer(msg) });
        } else if (msg.type === 'gshape') {
          // An element's shape (data/ifc-shape's worker part, P-75), from the file held.
          self.postMessage({ id: msg.id, ok: true, result: self.IfcStepShape.answer(graphHeldOf(msg), msg) });
        } else if (msg.type === 'gdetails') {
          // Alignments, presentation layers and space boundaries (data/ifc-details' worker part), from the file held.
          self.postMessage({ id: msg.id, ok: true, result: self.IfcStepDetails.answer(graphHeldOf(msg), msg) });
        } else if (msg.type === 'grecords' || msg.type === 'gifc' || msg.type === 'gifcs') {
          // Poster and IFC's structures (data/ifc-structures) need the schema's attribute names: IFClite's tables, in the worker whose source begins with them.
          var VR = self.IfcLiteValidate;
          if (!VR) throw new Error("IFClite's validation is not loaded in this worker");
          var heldFile = graphHeldOf(msg);
          (GRAPH_SCHEMA && GRAPH_SCHEMA.release === msg.release ? Promise.resolve(GRAPH_SCHEMA)
            : VR.loadSchema(msg.release).then(function (schema) { GRAPH_SCHEMA = { release: msg.release, classes: schemaClasses(schema.meta), meta: schema.meta }; return GRAPH_SCHEMA; }))
            .then(function (schema) { return withSchema(heldFile, msg.type === 'grecords' ? graphRecordsOf(heldFile, msg, schema) : self.IfcStepGraph.answer(heldFile, msg, schema)); })
            .then(function (result) { self.postMessage({ id: msg.id, ok: true, result: result }); },
              function (err) { self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) }); });
        } else if (msg.type === 'tables') {
          var t = tablesOf(scan(new Uint8Array(msg.bytes), report), report);
          parts = { queue: [['elements', t.elements], ['properties', t.properties], ['quantities', t.quantities], ['entities', t.entities]], at: 0, summary: t.summary };
          self.postMessage({ id: msg.id, summary: t.summary, grouped: t.grouped, typeParts: t.typeParts, tables: true });
        } else if (msg.type === 'tablesums') {
          // The same rows as 'tables' gives, told by their sums (data/row-sums).
          var sums = dataspatiumRowSums({ data: 2, _entities: 1 }); var read = tablesOf(scan(new Uint8Array(msg.bytes), report), report, sums.add);
          sums.add('data', read.elements);
          self.postMessage({ id: msg.id, ok: true, result: { tables: sums.done(), typeParts: read.typeParts.length, summary: read.summary } });
        } else if (msg.type === 'changedpart') {
          self.postMessage({ id: msg.id, ok: true, result: changedPartOf(msg) });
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
    // What data/ifc-structures' worker part builds on, in the worker that has both.
    self.IfcStepGraph = { scan: scan, argsOf: argsOf, refs: graphRefs, indexOfId: graphIndexOfId, index: graphIndexOf, node: graphNodeOf, builder: graphBuilder, GROUP: GRAPH_GROUP,
      projectUnits: projectUnits, unitInfo: unitInfo, rootedIndex: rootedIndex, typePartsOf: typePartsOf, placementMatrix: placementMatrix, className: prettyType };
    self.postMessage({ ready: true });
  }

  // The page's side is data/ifc-step (src/data/ifc-step-client.js), which loads this file, the group 'step', with the first worker (P-440).
  D.define('data/ifc-step-worker', ['data/ifc-names', 'data/ifc-places'], (names, places) => ({ source: () => names.source() + places.source + D.workers.functionSource(dataspatiumIfcStepWorker) }));
})();
